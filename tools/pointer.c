// Sends real pointer input to the Wayland compositor in $WAYLAND_DISPLAY (used on the private stage).
// Usage: pointer [move X Y | click X Y | drag X1 Y1 X2 Y2 | wheel X Y STEPS | sleep MS]...
// Prints the CLOCK_MONOTONIC nanoseconds of each button press.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <wayland-client.h>
#include "vp.h"
static struct zwlr_virtual_pointer_manager_v1 *mgr; static struct wl_display *dpy;
static struct zwlr_virtual_pointer_v1 *vp; static unsigned W = 1280, H = 720;
static void mode(void *d, struct wl_output *o, uint32_t f, int32_t w, int32_t h, int32_t r) { (void)d;(void)o;(void)r; if (f & 1) { W = w; H = h; } }
static void nop_geo(void *d, struct wl_output *o, int32_t a, int32_t b, int32_t c, int32_t e, int32_t f, const char *g, const char *h, int32_t i) {(void)d;(void)o;(void)a;(void)b;(void)c;(void)e;(void)f;(void)g;(void)h;(void)i;}
static const struct wl_output_listener ol = { .geometry = nop_geo, .mode = mode };
static void global(void *d, struct wl_registry *r, uint32_t n, const char *i, uint32_t v) {
  (void)d; (void)v;
  if (!strcmp(i, "zwlr_virtual_pointer_manager_v1")) mgr = wl_registry_bind(r, n, &zwlr_virtual_pointer_manager_v1_interface, 1);
  if (!strcmp(i, "wl_output")) wl_output_add_listener(wl_registry_bind(r, n, &wl_output_interface, 1), &ol, NULL);
}
static void gone(void *d, struct wl_registry *r, uint32_t n) { (void)d;(void)r;(void)n; }
static const struct wl_registry_listener rl = { global, gone };
static unsigned long long ns(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000000000ull + t.tv_nsec; }
static uint32_t ms(void) { return ns() / 1000000; }
static void nap(int m) { struct timespec t = { m / 1000, (m % 1000) * 1000000L }; nanosleep(&t, NULL); }
static void move(double x, double y) { zwlr_virtual_pointer_v1_motion_absolute(vp, ms(), x, y, W, H); zwlr_virtual_pointer_v1_frame(vp); wl_display_roundtrip(dpy); }
static void btn(int down) { if (down) { printf("%llu\n", ns()); fflush(stdout); } zwlr_virtual_pointer_v1_button(vp, ms(), 0x110, down); zwlr_virtual_pointer_v1_frame(vp); wl_display_roundtrip(dpy); }
int main(int c, char **v) {
  dpy = wl_display_connect(NULL); if (!dpy) return fprintf(stderr, "no display\n"), 1;
  wl_registry_add_listener(wl_display_get_registry(dpy), &rl, NULL); wl_display_roundtrip(dpy); wl_display_roundtrip(dpy);
  if (!mgr) return fprintf(stderr, "no virtual pointer support\n"), 1;
  vp = zwlr_virtual_pointer_manager_v1_create_virtual_pointer(mgr, NULL);
#define A(k) atof(v[i + k])
  for (int i = 1; i < c;) {
    if (!strcmp(v[i], "move") && i + 2 < c) { move(A(1), A(2)); i += 3; }
    else if (!strcmp(v[i], "click") && i + 2 < c) { move(A(1) + 1, A(2)); nap(8); move(A(1), A(2)); nap(16); btn(1); nap(30); btn(0); i += 3; }
    else if (!strcmp(v[i], "drag") && i + 4 < c) { move(A(1), A(2)); btn(1); for (int s = 1; s <= 20; s++) { move(A(1) + (A(3) - A(1)) * s / 20, A(2) + (A(4) - A(2)) * s / 20); nap(12); } btn(0); i += 5; }
    else if (!strcmp(v[i], "wheel") && i + 3 < c) { move(A(1), A(2)); int n = atoi(v[i + 3]); for (int s = 0; s < abs(n); s++) { zwlr_virtual_pointer_v1_axis_source(vp, 0); zwlr_virtual_pointer_v1_axis_discrete(vp, ms(), 0, wl_fixed_from_int(n > 0 ? 15 : -15), n > 0 ? 1 : -1); zwlr_virtual_pointer_v1_frame(vp); wl_display_roundtrip(dpy); nap(24); } i += 4; }
    else if (!strcmp(v[i], "sleep") && i + 1 < c) { nap(atoi(v[i + 1])); i += 2; }
    else return fprintf(stderr, "bad argument %s\n", v[i]), 2;
  }
  wl_display_roundtrip(dpy); return 0;
}
