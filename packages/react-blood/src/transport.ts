import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface TransportHandlers {
  data(chunk: Uint8Array): void;
  /** Called once, when the other side is gone. `code` is null if it never ran or was killed. */
  exit(code: number | null, reason: string): void;
}

/** A byte pipe to a host. `send` must keep order and must never throw. */
export interface Transport {
  start(handlers: TransportHandlers): void;
  send(line: string): void;
  /** Deliver everything queued, then close the pipe. */
  close(): void;
  /** Characters accepted but not yet taken by the pipe. */
  readonly queued: number;
}

/** Why a window cannot open here, as far as it can be known before trying. */
export function cannotOpen(env: Record<string, string | undefined> = process.env): string | undefined {
  if (process.platform !== "linux" || process.arch !== "x64") return `redcell runs on Linux x64 only for now, and this is ${process.platform} ${process.arch}`;
  if (env.REDCELL_HEADLESS || env.WAYLAND_DISPLAY || env.WAYLAND_SOCKET || env.DISPLAY) return;
  return "there is no display here: neither WAYLAND_DISPLAY nor DISPLAY is set. redcell needs a desktop session, Wayland by preference";
}

const DRIVERS = ["/usr/share/vulkan/icd.d", "/etc/vulkan/icd.d", "/usr/local/share/vulkan/icd.d"];
const PACKAGES = "libwayland-client, libxkbcommon, libxcb, libxcb-randr, harfbuzz, fontconfig, freetype and libdbus";
/** What most likely went wrong when the host ended before its window was open. */
export function whyNoWindow(host: string, code: number | null): string | undefined {
  const { stdout, stderr } = Bun.spawnSync(["/bin/sh", "-c", 'LC_ALL=C ldd "$0" 2>&1; ldconfig -p 2>/dev/null | grep -o "libvulkan.so.1" | head -1', host]);
  const text = `${stdout}${stderr}`;
  const glibc = [...text.matchAll(/version `GLIBC_([\d.]+)' not found/g)].map((m) => m[1]);
  if (glibc.length || /musl/.test(text)) return "this host was built on a system with a newer glibc: build it here with scripts/build";
  const missing = [...text.matchAll(/^\s*(\S+) => not found/gm)].map((m) => m[1]);
  if (missing.length) return `these system libraries are missing: ${missing.join(", ")}. redcell needs ${PACKAGES}`;
  if (code === 0) return;
  if (/^\s*lib\S+ => /m.test(text) && !text.includes("libvulkan.so.1\n")) return "the Vulkan loader (libvulkan.so.1) was not found. Install it together with the Vulkan driver of your graphics card";
  const drivers = process.env.VK_DRIVER_FILES || process.env.VK_ICD_FILENAMES || DRIVERS.some((d) => { try { return readdirSync(d).some((f) => f.endsWith(".json")); } catch { return false; } });
  if (!drivers) return "no Vulkan driver was found. Install the one for your graphics card, for example mesa-vulkan-drivers";
  return "if the lines above name Vulkan or an adapter, the Vulkan driver does not work: check it with `vulkaninfo --summary`";
}

/** The host binary: explicit path, REDCELL_HOST, beside a built app, or dist/ and .cache/ upwards from here. */
export function findHost(explicit?: string): string {
  if (explicit) return resolve(explicit);
  const env = process.env.REDCELL_HOST;
  if (env) return resolve(env);
  // A release keeps the host beside the app binary.
  const beside = join(dirname(process.execPath), "host");
  if (existsSync(beside)) return beside;
  if (process.platform !== "linux" || process.arch !== "x64") throw new Error(`redcell runs on Linux x64 only for now, and this is ${process.platform} ${process.arch}`);
  const tried: string[] = [beside];
  for (const start of new Set([dirname(process.execPath), process.cwd(), import.meta.dir])) {
    for (let dir = start; ; dir = dirname(dir)) {
      for (const rel of ["dist/kiln/host", ".cache/host"]) {
        const p = join(dir, rel);
        if (existsSync(p)) return p;
        tried.push(p);
      }
      if (dirname(dir) === dir) break;
    }
  }
  throw new Error(`redcell: the program that draws the window was not found. Build it with scripts/build, or set REDCELL_HOST. Looked in:\n  ${tried.join("\n  ")}`);
}

const isPromise = (v: unknown): v is Promise<unknown> => typeof (v as Promise<unknown> | null)?.then === "function";

export class SpawnTransport implements Transport {
  #cmd: string[];
  #proc?: Bun.Subprocess<"pipe", "pipe", "inherit">;
  #queue: string[] = [];
  #queued = 0;
  #inflight = false;
  #closing = false;
  #dead = false;
  constructor(cmd: string | string[], private readonly killAfterMs = 2000) {
    this.#cmd = typeof cmd === "string" ? [cmd] : cmd;
  }

  get queued() { return this.#queued; }
  get pid() { return this.#proc?.pid; }

  start(h: TransportHandlers) {
    try {
      this.#proc = Bun.spawn(this.#cmd, { stdin: "pipe", stdout: "pipe", stderr: "inherit", env: process.env });
    } catch (err) {
      throw new Error(`redcell: cannot start the host ${this.#cmd[0]}: ${(err as Error).message}`, { cause: err });
    }
    const proc = this.#proc;
    const drained = (async () => {
      try { for await (const chunk of proc.stdout) h.data(chunk); } catch { /* the pipe broke; the exit below reports it */ }
    })();
    void proc.exited.then(async () => {
      this.#dead = true;
      this.#queue = [];
      this.#queued = 0;
      // Last words such as {"e":"closed"} may still be in the pipe; a grandchild must not hold us up.
      await Promise.race([drained, Bun.sleep(250)]);
      h.exit(proc.exitCode, proc.signalCode ? `killed by ${proc.signalCode}` : `exit code ${proc.exitCode}`);
    });
  }

  send(line: string) {
    if (this.#dead || this.#closing) return;
    this.#queue.push(line);
    this.#queued += line.length;
    this.#pump();
  }

  close() {
    if (this.#closing) return;
    this.#closing = true;
    this.#pump();
    const timer = setTimeout(() => { if (!this.#dead) this.#proc?.kill(); }, this.killAfterMs);
    void this.#proc?.exited.then(() => clearTimeout(timer));
  }

  // One write in flight at a time: while the host is slow, lines wait here and go out joined.
  #pump() {
    if (this.#inflight || this.#dead || !this.#proc) return;
    const stdin = this.#proc.stdin;
    try {
      if (!this.#queue.length) {
        if (this.#closing) { const end: unknown = stdin.end(); if (isPromise(end)) end.catch(() => {}); }
        return;
      }
      const data = this.#queue.join("");
      this.#queue = [];
      const wrote: unknown = stdin.write(data);
      const flushed: unknown = stdin.flush();
      const waits = [wrote, flushed].filter(isPromise);
      if (!waits.length) { this.#queued -= data.length; this.#pump(); return; }
      this.#inflight = true;
      Promise.all(waits).then(
        () => { this.#inflight = false; this.#queued = Math.max(0, this.#queued - data.length); this.#pump(); },
        () => this.#broken(),
      );
    } catch { this.#broken(); }
  }

  // EPIPE: the reader is gone. The exit handler reports it; a host that only closed its stdin is no use, so stop it.
  #broken() {
    this.#dead = true;
    this.#queue = [];
    this.#queued = 0;
    this.#proc?.kill();
  }
}
