// Runs one app on the private stage inside its own systemd scope, watches it and drives it.
import { existsSync, readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { type App, type Look, ROOT } from "./apps.ts";
import { members, stat } from "./proc.ts";

export const BIN = join(ROOT, ".cache/bench/bin");
const EYE = join(BIN, "firstframe");
const STAGE = join(ROOT, "scripts/stage");
export const OUTPUT = { w: 1600, h: 1000 };
const uid = process.getuid!();

/** Only what a login gives. This terminal's own variables (NODE_OPTIONS, ELECTRON_*) must not reach the apps. */
export const ENV: Record<string, string> = {
  HOME: process.env.HOME!, USER: process.env.USER!, LOGNAME: process.env.USER!, SHELL: "/bin/bash", LANG: process.env.LANG ?? "C.UTF-8",
  // mpv is a stand-in that adds --ao=null: nothing is heard, all else is real.
  PATH: `${join(ROOT, ".cache/bench/path")}:/usr/local/bin:/usr/bin:/bin`,
  XDG_SESSION_TYPE: "wayland", XDG_RUNTIME_DIR: `/run/user/${uid}`, DBUS_SESSION_BUS_ADDRESS: `unix:path=/run/user/${uid}/bus`,
};
export async function prepare() {
  await mkdir(join(ROOT, ".cache/bench/path"), { recursive: true });
  await Bun.write(join(ROOT, ".cache/bench/path/mpv"), '#!/bin/sh\nexec /usr/bin/mpv "$@" --ao=null\n');
  Bun.spawnSync(["chmod", "+x", join(ROOT, ".cache/bench/path/mpv")]);
  if (!existsSync(EYE)) throw new Error("run `bun bench/run.ts build` first");
  if (Bun.spawnSync([STAGE, "up"]).exitCode) throw new Error("the stage did not start");
}

export async function onStage(...cmd: string[]): Promise<string> {
  const p = Bun.spawn([STAGE, "run", ...cmd], { stdout: "pipe", stderr: "pipe", env: ENV });
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  if (await p.exited) throw new Error(`${cmd[0]!.split("/").pop()} ${cmd[1] ?? ""}: ${err.trim() || `exit ${p.exitCode}`}`);
  return out;
}

interface Client { class: string; title: string; pid: number; at: [number, number]; size: [number, number]; xwayland: boolean }
export const windows = async (): Promise<Client[]> => JSON.parse(await onStage("hyprctl", "clients", "-j"));

export interface Marks {
  /** exec to: the window's first pixels, the known text, the last change (covers in place). In ms. */
  window: number; content: number; settled: number;
  captures: number; longestGapMs: number;
}

export type Rect = [number, number, number, number];
let serial = 0;

export class Run {
  marks!: Marks;
  window!: Client;
  stdout = "";
  stderr = "";
  private constructor(readonly app: App, readonly look: Look, readonly unit: string, readonly cgroup: string, readonly proc: Bun.Subprocess) {}

  /** Starts the app and returns once its picture is complete. */
  static async start(app: App, look: Look, env: Record<string, string> = {}): Promise<Run> {
    if ((await windows()).length) throw new Error("there is already a window on the stage");
    const x = (OUTPUT.w - look.w) / 2, y = (OUTPUT.h - look.h) / 2, t = look.test;
    const eye = Bun.spawn([STAGE, "run", EYE, "watch", [x, y, look.w, look.h].join(), [x + t[0], y + t[1], t[2], t[3]].join(), look.bg, look.fg, String(look.permille), "20000", "700"],
      { stdout: "pipe", stderr: "pipe", env: ENV });
    const lines = lineReader(eye.stdout);
    if (await lines.next() !== "ready") throw new Error(`the capture client failed: ${await new Response(eye.stderr).text()}`);

    const unit = `ncbench-${process.pid}-${++serial}`;
    // The stage script and the shell in front of the app run before the clock starts: `firstframe exec`
    // notes the time and becomes the app's own start command.
    // Every contender gets the same scope with the same memory cap; NC_CAPPED keeps scripts/cap from nesting another.
    const proc = Bun.spawn(["systemd-run", "--user", "--scope", "--quiet", "--collect", "-p", "MemoryMax=3G", "-p", "MemorySwapMax=0", `--unit=${unit}`, "--", ...app.stage, EYE, "exec", ...app.cmd],
      { stdin: "ignore", stdout: "pipe", stderr: "pipe", env: { ...ENV, NC_CAPPED: "3G", ...app.env, ...env } });
    const run = new Run(app, look, unit, `/sys/fs/cgroup/user.slice/user-${uid}.slice/user@${uid}.service/app.slice/${unit}.scope`, proc);
    void (async () => { for await (const c of proc.stdout as ReadableStream<Uint8Array>) run.stdout += Buffer.from(c); })();
    void (async () => { for await (const c of proc.stderr as ReadableStream<Uint8Array>) run.stderr += Buffer.from(c); })();
    try {
      const at: Record<string, number[]> = {};
      for (let l = await lines.next(); l; l = await lines.next()) { const [k, ...v] = l.split(" "); at[k!] = v.map(Number); }
      const began = Number(/^exec (\d+)$/m.exec(run.stderr)?.[1]);
      if (!began) throw new Error(`the app did not start: ${run.stderr.slice(-400)}`);
      if (!at.content) throw new Error(`no content within 20 s. ${run.stderr.slice(-400)}`);
      const ms = (ns: number) => Math.round((ns - began) / 1e4) / 100;
      run.marks = { window: ms(at.window![0]!), content: ms(at.content[0]!), settled: ms(at.last![0]!), captures: at.frames![0]!, longestGapMs: at.frames![1]! / 1000 };
      const list = await windows();
      if (list.length !== 1) throw new Error(`expected one window, found ${list.length}`);
      run.window = list[0]!;
      const w = run.window;
      if (w.at[0] !== x || w.at[1] !== y || w.size[0] !== look.w || w.size[1] !== look.h) throw new Error(`the window is ${w.size.join("x")} at ${w.at.join()}, not ${look.w}x${look.h} at ${x},${y}`);
      if (!run.pids().includes(w.pid)) throw new Error(`the window belongs to process ${w.pid}, which is not in the scope`);
      return run;
    } catch (e) { await run.stop(); throw e; }
  }

  pids() { return members(this.cgroup).filter((p) => { const s = stat(p); return s && s.state !== "Z"; }); }
  rect(r: Rect): Rect { return [this.window.at[0] + r[0], this.window.at[1] + r[1], r[2], r[3]]; }
  /** CPU time of everything that ever ran in the scope, in microseconds. */
  cpuUs() { return Number(/^usage_usec (\d+)/.exec(readFileSync(`${this.cgroup}/cpu.stat`, "utf8"))![1]); }

  /** Clicks with a real pointer; times in ms. `null` = the picture did not change within 2 s. */
  async press(times: number, hold = 30): Promise<{ down: number; up: number; seen: number }[]> {
    const pts = this.look.press.map((p) => this.rect([...p, 0, 0]).slice(0, 2).join());
    const out = await onStage(EYE, "press", this.rect(this.look.test).join(), String(hold), String(times), ...pts);
    return [...out.matchAll(/^press (\d+) (\d+) (\d+)$/gm)].map((m) => ({ down: Number(m[1]), up: Number(m[2]), seen: Number(m[3]) }));
  }
  /** Output frames with damage per second. The app is the only window, so they are its frames. */
  async frames(seconds: number) {
    return Number(/damaged (\d+)/.exec(await onStage(EYE, "count", String(seconds * 1000)))![1]) / seconds;
  }
  pointer(...args: (string | number)[]) { return onStage(join(ROOT, ".cache/tools/pointer"), ...args.map(String)); }
  click(x: number, y: number) { const [a, b] = this.rect([x, y, 0, 0]); return this.pointer("click", a, b); }
  /** Pointer away from every window, so nothing is hovered. */
  away() { return this.pointer("move", OUTPUT.w - 4, OUTPUT.h - 4); }
  /** The pixels of a part of the window. */
  async shot(r: Rect): Promise<Buffer> {
    const [x, y, w, h] = this.rect(r);
    const p = Bun.spawn([STAGE, "run", "grim", "-t", "ppm", "-g", `${x},${y} ${w}x${h}`, "-"], { stdout: "pipe", stderr: "pipe", env: ENV });
    return Buffer.from(await new Response(p.stdout).arrayBuffer());
  }
  async png(file: string) { const [x, y, w, h] = this.rect([0, 0, this.look.w, this.look.h]); await onStage("grim", "-g", `${x},${y} ${w}x${h}`, file); }

  async stop() {
    const all = members(this.cgroup);
    for (const p of all) try { process.kill(p, "SIGCONT"); process.kill(p, "SIGTERM"); } catch { /* gone */ }
    for (let i = 0; i < 30 && this.pids().length; i++) await Bun.sleep(100);
    for (const p of this.pids()) try { process.kill(p, "SIGKILL"); } catch { /* gone */ }
    for (let i = 0; i < 50 && (await windows()).length; i++) await Bun.sleep(100);
    await this.away();
  }
}

/** Pixels that differ visibly between two pictures of the same size. */
export function differing(a: Buffer, b: Buffer): number {
  const start = (p: Buffer) => { let i = 0; for (let n = 0; n < 3; i++) if (p[i] === 10) n++; return i; };
  if (a.length !== b.length) throw new Error("pictures of different sizes");
  let n = 0;
  for (let i = start(a); i + 2 < a.length; i += 3) if (Math.abs(a[i]! - b[i]!) > 16 || Math.abs(a[i + 1]! - b[i + 1]!) > 16 || Math.abs(a[i + 2]! - b[i + 2]!) > 16) n++;
  return n;
}

function lineReader(s: ReadableStream<Uint8Array>) {
  const r = s.getReader(); let buf = "";
  return { async next(): Promise<string> {
    for (;;) {
      const i = buf.indexOf("\n");
      if (i >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); return l; }
      const { done, value } = await r.read();
      if (done) return "";
      buf += Buffer.from(value);
    }
  } };
}
