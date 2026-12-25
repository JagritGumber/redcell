import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type EngineEvent =
  | { type: "loaded" }
  | { type: "position"; position: number }
  | { type: "duration"; duration: number }
  | { type: "ended" }
  /** The current file is no longer loaded: it failed, or mpv went away. */
  | { type: "error"; message: string };

export interface Engine {
  load(file: string, opts?: { paused?: boolean; start?: number }): void;
  play(): void;
  pause(): void;
  /** Unloads the file and releases the audio device. */
  stop(): void;
  seek(seconds: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  on(fn: (e: EngineEvent) => void): () => void;
  dispose(): void;
}

export interface EngineOptions {
  /** mpv binary. Default "mpv". */
  mpv?: string;
  /** Extra mpv flags, e.g. ["--ao=null"] in tests. */
  args?: string[];
  clientName?: string;
  /** Minimum gap between position events. Default 240 ms (about 4 per second). */
  positionInterval?: number;
  startTimeout?: number;
}

export interface MpvEngine extends Engine {
  /** mpv's pid, or undefined while it has not been started. */
  readonly pid: number | undefined;
  readonly position: number;
  readonly duration: number;
}

const FLAGS = [
  "--no-config", "--idle=yes", "--no-video", "--no-terminal", "--audio-display=no", "--sid=no",
  // No scripts, no helpers, nothing that looks at neighbouring files.
  "--load-scripts=no", "--load-stats-overlay=no", "--load-console=no", "--load-select=no",
  "--load-positioning=no", "--load-commands=no", "--load-context-menu=no", "--load-auto-profiles=no",
  "--osc=no", "--ytdl=no", "--autoload-files=no", "--input-default-bindings=no", "--media-controls=no",
  // Local files: no read-ahead cache worth the memory.
  "--cache=no", "--demuxer-max-bytes=1MiB", "--demuxer-max-back-bytes=0", "--stream-buffer-size=64KiB",
];

interface Reply { error: string; data?: any }
type Msg = Partial<Reply> & { event?: string; name?: string; request_id?: number; reason?: string; playlist_entry_id?: number; file_error?: string };

const finite = (n: number, fallback = 0) => (Number.isFinite(n) ? n : fallback);

/** A parent killed before mpv answered leaves its socket name behind. Clear those of dead processes. */
function removeStaleSockets(dir: string) {
  try {
    for (const f of readdirSync(dir)) {
      const pid = /^kiln-(\d+)-[0-9a-f]{12}\.sock$/.exec(f)?.[1];
      if (!pid) continue;
      try { process.kill(Number(pid), 0); }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "ESRCH") rmSync(join(dir, f), { force: true }); }
    }
  } catch { /* only tidying */ }
}

export function createEngine(opts: EngineOptions = {}): MpvEngine {
  const interval = opts.positionInterval ?? 240;
  const listeners = new Set<(e: EngineEvent) => void>();
  const emit = (e: EngineEvent) => { for (const fn of [...listeners]) fn(e); };

  // What we want mpv to be doing. Applied in one go when mpv connects.
  let file: string | null = null;
  let start = 0, paused = false, volume = 1, muted = false;
  // What it is doing.
  let position = 0, duration = 0, lastEmit = 0;
  let disposed = false;
  let mpv: { child: ChildProcess; sock: Socket | null; close(): void } | null = null;
  let reqId = 0;
  const replies = new Map<number, (r: Reply) => void>();
  // Events of an older file can arrive after the reply to a newer loadfile, so match by entry id.
  let loadsInFlight = 0;
  let wantedEntry = -1, startedEntry = -1;
  let loaded = false;
  let seeksInFlight = 0, seeking = false; // hide pre-seek positions until playback restarts

  function command(cmd: unknown[], done?: (r: Reply) => void) {
    if (!mpv?.sock) return;
    const id = ++reqId;
    if (done) replies.set(id, done);
    mpv.sock.write(JSON.stringify({ command: cmd, request_id: id }) + "\n");
  }

  function sendLoad() {
    loadsInFlight++;
    loaded = seeking = false;
    if (paused) command(["set_property", "pause", true]);
    command(["loadfile", file, "replace", -1, start > 0 ? `start=${start}` : ""], (r) => {
      loadsInFlight--;
      wantedEntry = r.data?.playlist_entry_id ?? -1;
      if (r.error !== "success" && loadsInFlight === 0) fail(`could not load file: ${r.error}`);
    });
    // After loadfile, so the previous track is not heard again for a moment.
    if (!paused) command(["set_property", "pause", false]);
  }

  function fail(message: string) {
    if (file === null) return;
    file = null;
    loaded = seeking = false;
    emit({ type: "error", message });
  }

  function flushPosition(force = false) {
    const now = performance.now();
    if (!force && now - lastEmit < interval) return;
    lastEmit = now;
    emit({ type: "position", position });
  }

  function onMessage(m: Msg) {
    if (m.event === undefined) {
      const done = replies.get(m.request_id ?? -1);
      replies.delete(m.request_id ?? -1);
      done?.(m as Reply);
      return;
    }
    if (m.event === "start-file") startedEntry = m.playlist_entry_id ?? -1;
    if (loadsInFlight > 0 || file === null || (m.playlist_entry_id ?? startedEntry) !== wantedEntry) return;
    switch (m.event) {
      case "file-loaded":
        loaded = true;
        lastEmit = 0;
        emit({ type: "loaded" });
        break;
      case "playback-restart":
        if (seeksInFlight === 0) { seeking = false; lastEmit = 0; }
        break;
      case "end-file":
        if (m.reason === "eof") {
          file = null;
          loaded = false;
          emit({ type: "ended" });
        } else if (m.reason === "error") {
          fail(m.file_error ?? "playback failed");
        }
        break;
      case "property-change":
        if (!loaded || typeof m.data !== "number") break;
        if (m.name === "duration") {
          duration = m.data;
          emit({ type: "duration", duration });
        } else if (m.name === "time-pos" && !seeking) {
          position = Math.max(0, m.data);
          flushPosition(paused);
        }
    }
  }

  function ensureStarted() {
    if (mpv || disposed) return;
    let dir = process.env.XDG_RUNTIME_DIR;
    let ownDir: string | null = null;
    const name = `kiln-${process.pid}-${randomBytes(6).toString("hex")}.sock`;
    if (!dir || Buffer.byteLength(join(dir, name)) > 107) dir = ownDir = mkdtempSync(join(tmpdir(), "kiln-"));
    if (!ownDir) removeStaleSockets(dir);
    const path = join(dir, name);
    if (Buffer.byteLength(path) > 107) {
      rmSync(ownDir!, { recursive: true, force: true });
      fail(`socket path is too long: ${path}`);
      return;
    }
    const removeSocket = () => { try { rmSync(ownDir ?? path, { recursive: true, force: true }); } catch {} };

    // fd 3 is the lifeline. mpv quits when that connection closes, and the kernel closes our end
    // however this process dies, SIGKILL included.
    const child = spawn(opts.mpv ?? "mpv", [
      ...FLAGS,
      `--audio-client-name=${opts.clientName ?? "Kiln"}`,
      `--volume=${volume * 100}`, `--mute=${muted ? "yes" : "no"}`,
      `--input-ipc-server=${path}`, "--input-ipc-client=fd://3",
      ...(opts.args ?? []),
    ], { stdio: ["ignore", "ignore", "ignore", "pipe"], env: { ...process.env, MALLOC_ARENA_MAX: "1" } });
    const lifeline = child.stdio[3] as Socket | undefined;
    lifeline?.on("error", () => {});
    lifeline?.resume();
    lifeline?.write('{"command":["disable_event","all"]}\n');

    let retry: ReturnType<typeof setTimeout> | undefined;
    const deadline = performance.now() + (opts.startTimeout ?? 10_000);
    const self = {
      child, sock: null as Socket | null,
      close() {
        clearTimeout(retry);
        removeSocket();
        self.sock?.destroy();
        lifeline?.destroy();
        child.kill();
        if (mpv === self) mpv = null;
      },
    };
    mpv = self;

    const lost = (message: string) => {
      if (mpv !== self) return;
      self.close();
      replies.clear();
      loadsInFlight = seeksInFlight = 0;
      fail(message);
    };
    child.on("error", (e: NodeJS.ErrnoException) => lost(e.code === "ENOENT" ? "mpv is not installed" : `mpv could not start: ${e.message}`));
    child.on("exit", (code, signal) => lost(`mpv stopped unexpectedly (${signal ?? `code ${code}`})`));

    // Short-lived retry while mpv creates its socket; no timer once connected.
    const attempt = () => {
      if (mpv !== self) return;
      const sock = connect(path);
      const onError = () => {
        sock.destroy();
        if (performance.now() > deadline) lost("mpv did not answer");
        else retry = setTimeout(attempt, 10);
      };
      sock.once("error", onError);
      sock.once("connect", () => {
        if (mpv !== self) return void sock.destroy();
        removeSocket(); // connected: the name is not needed again, so nothing can be left behind
        sock.off("error", onError);
        sock.on("error", () => {});
        sock.on("close", () => lost("lost the connection to mpv"));
        sock.setEncoding("utf8");
        let tail = "";
        sock.on("data", (chunk) => {
          const lines = (tail + chunk).split("\n");
          tail = lines.pop()!;
          for (const line of lines) if (line && mpv === self) onMessage(JSON.parse(line));
        });
        self.sock = sock;
        command(["set_property", "volume", volume * 100]);
        command(["set_property", "mute", muted]);
        command(["observe_property", 1, "duration"]);
        command(["observe_property", 2, "time-pos"]);
        if (file !== null) sendLoad();
      });
    };
    attempt();
  }

  return {
    get pid() { return mpv?.child.pid; },
    get position() { return position; },
    get duration() { return duration; },
    load(next, o = {}) {
      if (disposed) return;
      file = next;
      start = Math.max(0, finite(o.start ?? 0));
      paused = o.paused ?? false;
      position = start;
      duration = 0;
      loaded = false;
      if (mpv?.sock) sendLoad();
      else ensureStarted();
    },
    play() {
      paused = false;
      command(["set_property", "pause", false]);
    },
    pause() {
      if (loaded && !paused) flushPosition(true);
      paused = true;
      command(["set_property", "pause", true]);
    },
    stop() {
      file = null;
      loaded = seeking = false;
      position = duration = 0;
      command(["stop"]);
    },
    seek(seconds) {
      if (file === null) return;
      position = Math.max(0, finite(seconds));
      if (!loaded) {
        // Not open yet: open it at the new place instead.
        start = position;
        if (mpv?.sock) sendLoad();
        return;
      }
      seeking = true;
      seeksInFlight++;
      command(["seek", position, "absolute+exact"], (r) => {
        seeksInFlight--;
        if (r.error !== "success" && seeksInFlight === 0) seeking = false;
      });
    },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, finite(v, volume)));
      command(["set_property", "volume", volume * 100]);
    },
    setMuted(m) {
      muted = m;
      command(["set_property", "mute", m]);
    },
    on(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    dispose() {
      disposed = true;
      file = null;
      listeners.clear();
      replies.clear();
      mpv?.close();
    },
  };
}
