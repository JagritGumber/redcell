// The benchmark's eyes and hands on the private stage. It never asks the app anything: it looks at the
// pixels the compositor puts on the output (wlr-screencopy) and presses a virtual pointer.
//
//   firstframe exec CMD...              print CLOCK_MONOTONIC ns on fd 3 (or stderr), then exec CMD
//   firstframe watch X,Y,W,H  TX,TY,TW,TH BG FG FG_PERMILLE TIMEOUT_MS SETTLE_MS
//       capture X,Y,W,H on every output frame. Prints `ready` once it is looking, then
//       `window NS`   the first frame that differs from the empty stage
//       `content NS`  the first frame whose T rectangle has BG on >= 20% and FG on >= FG_PERMILLE/1000 of its pixels
//       `last NS`     the last frame that changed before SETTLE_MS without a change
//       `frames N MAXGAP_US`  how many captures were made, and the longest time between two
//   firstframe press X,Y,W,H HOLD_MS N PX,PY [PX,PY...]
//       press the points in turn, N times in all, at random moments. Per press: `press DOWN_NS UP_NS SEEN_NS`,
//       SEEN = first captured frame in which the rectangle changed (0 = none within 2 s)
//   firstframe count MS                 output frames with damage in MS: `damaged N`
//
// NS is the clock when the captured frame arrived here. Frames come at the refresh rate of the output
// (60 Hz), so one reading is up to 16.7 ms late plus the copy. `press` starts at a random phase, which
// makes the mean of many presses finer than one frame.
#define _GNU_SOURCE
#include <errno.h>
#include <poll.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include "sc.h"
#include "vp.h"

typedef unsigned long long u64;
typedef struct { int x, y, w, h; } Rect;
static struct wl_display *dpy; static struct wl_shm *shm; static struct wl_output *out;
static struct zwlr_screencopy_manager_v1 *cap; static struct zwlr_virtual_pointer_manager_v1 *vpm; static struct zwlr_virtual_pointer_v1 *vp;
static int outw, outh;

static u64 ns(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000000000ull + t.tv_nsec; }
static void die(const char *m) { fprintf(stderr, "firstframe: %s\n", m); exit(1); }
static Rect rect(const char *s) { Rect r; if (sscanf(s, "%d,%d,%d,%d", &r.x, &r.y, &r.w, &r.h) != 4) die("bad rectangle"); return r; }

static void o_mode(void *d, struct wl_output *o, uint32_t f, int32_t w, int32_t h, int32_t r) { (void)d;(void)o;(void)r; if (f & 1) { outw = w; outh = h; } }
static void o_geo(void *d, struct wl_output *o, int32_t a, int32_t b, int32_t c, int32_t e, int32_t f, const char *g, const char *h, int32_t i) {(void)d;(void)o;(void)a;(void)b;(void)c;(void)e;(void)f;(void)g;(void)h;(void)i;}
static const struct wl_output_listener ol = { .geometry = o_geo, .mode = o_mode };
static void global(void *d, struct wl_registry *r, uint32_t n, const char *i, uint32_t v) {
  (void)d;
  if (!strcmp(i, "wl_shm")) shm = wl_registry_bind(r, n, &wl_shm_interface, 1);
  if (!strcmp(i, "wl_output") && !out) { out = wl_registry_bind(r, n, &wl_output_interface, 1); wl_output_add_listener(out, &ol, NULL); }
  if (!strcmp(i, "zwlr_screencopy_manager_v1")) cap = wl_registry_bind(r, n, &zwlr_screencopy_manager_v1_interface, v < 3 ? v : 3);
  if (!strcmp(i, "zwlr_virtual_pointer_manager_v1")) vpm = wl_registry_bind(r, n, &zwlr_virtual_pointer_manager_v1_interface, 1);
}
static void gone(void *d, struct wl_registry *r, uint32_t n) { (void)d;(void)r;(void)n; }
static const struct wl_registry_listener rl = { global, gone };
static void open_display(void) {
  if (!(dpy = wl_display_connect(NULL))) die("no display");
  wl_registry_add_listener(wl_display_get_registry(dpy), &rl, NULL);
  wl_display_roundtrip(dpy); wl_display_roundtrip(dpy);
  if (!cap || !shm || !out || zwlr_screencopy_manager_v1_get_version(cap) < 3) die("the compositor has no wlr-screencopy v3");
}

// One capture at a time, into one buffer.
static struct { struct zwlr_screencopy_frame_v1 *f; struct wl_buffer *buf; uint8_t *px; uint32_t fmt, w, h, stride; int busy, done, failed, damage; u64 at, stamp; } C;
static void f_buffer(void *d, struct zwlr_screencopy_frame_v1 *f, uint32_t fmt, uint32_t w, uint32_t h, uint32_t st) {
  (void)d;(void)f;
  if (C.buf && (C.w != w || C.h != h || C.stride != st || C.fmt != fmt)) die("the capture changed size");
  if (C.buf) return;
  if (fmt != WL_SHM_FORMAT_XRGB8888 && fmt != WL_SHM_FORMAT_ARGB8888 && fmt != WL_SHM_FORMAT_XBGR8888 && fmt != WL_SHM_FORMAT_ABGR8888) die("unknown pixel format");
  C.fmt = fmt; C.w = w; C.h = h; C.stride = st;
  int fd = memfd_create("firstframe", 0); if (fd < 0 || ftruncate(fd, (off_t)st * h)) die("no memory");
  C.px = mmap(NULL, (size_t)st * h, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0); if (C.px == MAP_FAILED) die("no memory");
  struct wl_shm_pool *p = wl_shm_create_pool(shm, fd, st * h); C.buf = wl_shm_pool_create_buffer(p, 0, w, h, st, fmt); wl_shm_pool_destroy(p); close(fd);
}
static void f_flags(void *d, struct zwlr_screencopy_frame_v1 *f, uint32_t fl) { (void)d;(void)f; if (fl) die("the capture is upside down"); }
static void f_ready(void *d, struct zwlr_screencopy_frame_v1 *f, uint32_t hi, uint32_t lo, uint32_t n) { (void)d;(void)f; C.at = ns(); C.stamp = (((u64)hi << 32) | lo) * 1000000000ull + n; C.done = 1; }
static void f_failed(void *d, struct zwlr_screencopy_frame_v1 *f) { (void)d;(void)f; C.failed = C.done = 1; }
static void f_damage(void *d, struct zwlr_screencopy_frame_v1 *f, uint32_t x, uint32_t y, uint32_t w, uint32_t h) { (void)d;(void)f;(void)x;(void)y;(void)w;(void)h; }
static void f_dmabuf(void *d, struct zwlr_screencopy_frame_v1 *f, uint32_t a, uint32_t b, uint32_t c) { (void)d;(void)f;(void)a;(void)b;(void)c; }
static void f_bufdone(void *d, struct zwlr_screencopy_frame_v1 *f) {
  (void)d; if (!C.buf) die("no shm capture");
  if (C.damage) zwlr_screencopy_frame_v1_copy_with_damage(f, C.buf); else zwlr_screencopy_frame_v1_copy(f, C.buf);
}
static const struct zwlr_screencopy_frame_v1_listener fl = { f_buffer, f_flags, f_ready, f_failed, f_damage, f_dmabuf, f_bufdone };
static void ask(Rect r, int damage) {
  C.damage = damage; C.done = C.failed = 0; C.busy = 1;
  C.f = zwlr_screencopy_manager_v1_capture_output_region(cap, 0, out, r.x, r.y, r.w, r.h);
  zwlr_screencopy_frame_v1_add_listener(C.f, &fl, NULL);
}
/// Runs the connection until the capture is done (1) or the clock passes `until` (0).
static int run(u64 until) {
  while (!C.done) {
    while (wl_display_prepare_read(dpy)) if (wl_display_dispatch_pending(dpy) < 0) die("lost the compositor");
    if (C.done) { wl_display_cancel_read(dpy); break; }
    wl_display_flush(dpy);
    u64 now = ns(); struct timespec left = { 0, 0 };
    if (until > now) { left.tv_sec = (until - now) / 1000000000; left.tv_nsec = (until - now) % 1000000000; }
    struct pollfd p = { wl_display_get_fd(dpy), POLLIN, 0 };
    int n = ppoll(&p, 1, &left, NULL);
    if (n > 0) { if (wl_display_read_events(dpy) < 0) die("lost the compositor"); } else wl_display_cancel_read(dpy);
    if (wl_display_dispatch_pending(dpy) < 0) die("lost the compositor");
    if (n <= 0 && ns() >= until && !C.done) return 0;
  }
  zwlr_screencopy_frame_v1_destroy(C.f); C.busy = 0;
  if (C.failed) die("a capture failed");
  return 1;
}
static uint8_t *copy(void) { uint8_t *p = malloc((size_t)C.stride * C.h); memcpy(p, C.px, (size_t)C.stride * C.h); return p; }
static int apart(const uint8_t *a, const uint8_t *b) { for (int i = 0; i < 3; i++) if (abs(a[i] - b[i]) > 16) return 1; return 0; }
/// At least 6 pixels visibly different. Fewer would be noise.
static int changed(const uint8_t *was) {
  int n = 0;
  for (uint32_t y = 0; y < C.h; y++) {
    const uint8_t *a = was + (size_t)y * C.stride, *b = C.px + (size_t)y * C.stride;
    if (!memcmp(a, b, (size_t)C.w * 4)) continue;
    for (uint32_t x = 0; x < C.w; x++) if (apart(a + x * 4, b + x * 4) && ++n >= 6) return 1;
  }
  return 0;
}
static int is(const uint8_t *p, uint32_t rgb) {
  int swap = C.fmt == WL_SHM_FORMAT_XBGR8888 || C.fmt == WL_SHM_FORMAT_ABGR8888;
  int r = p[swap ? 0 : 2], g = p[1], b = p[swap ? 2 : 0];
  return abs(r - (int)(rgb >> 16 & 255)) <= 14 && abs(g - (int)(rgb >> 8 & 255)) <= 14 && abs(b - (int)(rgb & 255)) <= 14;
}
static int content(Rect r, Rect t, uint32_t bg, uint32_t fg, int permille) {
  long nb = 0, nf = 0, all = (long)t.w * t.h;
  for (int y = t.y - r.y; y < t.y - r.y + t.h; y++) for (int x = t.x - r.x; x < t.x - r.x + t.w; x++) {
    const uint8_t *p = C.px + (size_t)y * C.stride + x * 4; nb += is(p, bg); nf += is(p, fg);
  }
  return nb * 5 >= all && nf * 1000 >= all * permille;
}

static int watch(char **a) {
  Rect r = rect(a[0]), t = rect(a[1]); uint32_t bg = strtoul(a[2], NULL, 16), fg = strtoul(a[3], NULL, 16);
  if (t.x < r.x || t.y < r.y || t.x + t.w > r.x + r.w || t.y + t.h > r.y + r.h) die("the test rectangle must lie inside the first");
  int permille = atoi(a[4]); u64 settle = atoll(a[6]) * 1000000ull;
  ask(r, 0); if (!run(ns() + 3000000000ull)) die("no picture");
  uint8_t *empty = copy(), *prev = copy(); int window = 0, text = 0; long frames = 0;
  printf("ready\n"); fflush(stdout);
  u64 end = ns() + atoll(a[5]) * 1000000ull, last = 0, before = C.at, gap = 0;
  for (;;) {
    ask(r, 0); if (!run(end)) break;
    frames++; if (C.at - before > gap) gap = C.at - before; before = C.at;
    if (!window && changed(empty)) { window = 1; printf("window %llu\n", C.at); fflush(stdout); }
    if (window && !text && content(r, t, bg, fg, permille)) { text = 1; printf("content %llu\n", C.at); fflush(stdout); }
    if (window && changed(prev)) { last = C.at; memcpy(prev, C.px, (size_t)C.stride * C.h); }
    if (text && C.at - last > settle) break;
  }
  if (last) printf("last %llu\n", last);
  printf("frames %ld %llu\n", frames, gap / 1000);
  return text ? 0 : 3;
}

static void nap_to(u64 t) { struct timespec s = { t / 1000000000, t % 1000000000 }; while (clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &s, NULL) == EINTR) {} }
static void motion(double x, double y) { zwlr_virtual_pointer_v1_motion_absolute(vp, ns() / 1000000, x, y, outw, outh); zwlr_virtual_pointer_v1_frame(vp); wl_display_flush(dpy); }
static u64 button(int down) { u64 t = ns(); zwlr_virtual_pointer_v1_button(vp, t / 1000000, 0x110, down); zwlr_virtual_pointer_v1_frame(vp); wl_display_flush(dpy); return t; }

/// Captures until nothing changed for `ms`, then leaves the picture in C.px.
static void quiet(Rect r, int ms) {
  ask(r, 0); if (!run(ns() + 3000000000ull)) die("no picture");
  uint8_t *was = copy(); u64 since = ns(), give_up = since + 5000000000ull;
  while (ns() - since < (u64)ms * 1000000ull) {
    ask(r, 0); if (!run(ns() + 3000000000ull)) die("no picture");
    if (changed(was)) { since = ns(); memcpy(was, C.px, (size_t)C.stride * C.h); }
    if (ns() > give_up) die("the window never holds still");
  }
  free(was);
}
static int press(int c, char **a) {
  Rect r = rect(a[0]); int hold = atoi(a[1]), n = atoi(a[2]), points = c - 3;
  if (!vpm) die("no virtual pointer support");
  vp = zwlr_virtual_pointer_manager_v1_create_virtual_pointer(vpm, NULL); srand48(ns());
  for (int i = 0, turn = 0; i < n; i++) {
    double x, y; if (sscanf(a[3 + turn % points], "%lf,%lf", &x, &y) != 2) die("bad point");
    motion(x + 1, y); nap_to(ns() + 20000000); motion(x, y);
    quiet(r, 250);
    uint8_t *was = copy(); u64 down_at = ns() + 20000000 + (u64)(drand48() * 16700000), up_at = down_at + hold * 1000000ull, down = 0, up = 0, seen = 0;
    while (!seen && ns() < up_at + 2000000000ull) {
      if (!C.busy) ask(r, 0);
      u64 next = !down ? down_at : !up ? up_at : up_at + 2000000000ull;
      if (run(next)) { if (down && changed(was)) seen = C.at; }
      if (!down && ns() >= down_at) down = button(1);
      else if (down && !up && ns() >= up_at) up = button(0);
    }
    if (!up) { nap_to(up_at); up = button(0); }
    if (C.busy) run(ns() + 1000000000ull);
    printf("press %llu %llu %llu\n", down, up, seen); fflush(stdout);
    if (seen) turn++; // a press that did nothing is reported and tried again at the same point
    free(was);
  }
  wl_display_roundtrip(dpy); return 0;
}

static int count(int ms) {
  Rect r = { 0, 0, outw, outh }; long n = -1; u64 end = ns() + 3600000000000ull;
  ask(r, 0); if (!run(ns() + 3000000000ull)) die("no picture");
  // The first damage capture may report what happened before it; start after it or after 300 ms.
  ask(r, 1); if (run(ns() + 300000000)) ask(r, 1);
  n = 0; end = ns() + ms * 1000000ull;
  while (run(end)) { n++; ask(r, 1); }
  printf("damaged %ld\n", n); return 0;
}

int main(int c, char **v) {
  if (c > 2 && !strcmp(v[1], "exec")) {
    if (dprintf(3, "%llu\n", ns()) < 0) fprintf(stderr, "exec %llu\n", ns());
    close(3); execvp(v[2], v + 2); die(strerror(errno));
  }
  if (c < 3) die("see the top of firstframe.c");
  open_display();
  if (!strcmp(v[1], "watch") && c == 9) return watch(v + 2);
  if (!strcmp(v[1], "press") && c > 5) return press(c - 2, v + 2);
  if (!strcmp(v[1], "count")) return count(atoi(v[2]));
  die("see the top of firstframe.c");
}
