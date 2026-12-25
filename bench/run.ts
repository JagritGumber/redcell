// The benchmark.   bun bench/run.ts build | race | counter | cpu | frozen | size | all   [options]
//   --quick        1 run, short waits: a smoke test of the harness, not a result
//   --runs N       runs per app (default 5)
//   --only a,b     app ids, for example nochrome,electron
//   --wait MIN     wait this long for the locks and for a quiet machine (default 0: refuse at once)
//   --force        measure on a busy machine anyway; every run is marked as noisy
// Raw results go to bench/raw/, one JSON file per run. `bun bench/report.ts` turns them into tables.
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { type App, built, COUNTER_LOOK, COUNTERS, KILN, KILN_LOOK, type Look, ROOT } from "./apps.ts";
import { busy, gpu, label, machine, members, memory, read, stat, systemFiles, ticksPerSecond } from "./proc.ts";
import { BIN, differing, ENV, onStage, prepare, type Rect, Run } from "./stage.ts";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => { const i = args.indexOf(`--${n}`); return i < 0 ? undefined : args[i + 1]; };
const what = args.find((a, i) => !a.startsWith("--") && !["--runs", "--only", "--wait"].includes(args[i - 1] ?? "")) ?? "";
const quick = flag("quick"), force = flag("force");
const RUNS = Number(value("runs") ?? (quick ? 1 : 5));
const IDLE = quick ? 4 : 30, CPU = quick ? 4 : 20, PRESSES = quick ? 4 : 20, SETTLE = quick ? 1 : 3;
const WAIT = Number(value("wait") ?? 0) * 60;
const COMMANDS = ["build", "race", "counter", "cpu", "frozen", "size", "all"];
if (!COMMANDS.includes(what) || !Number.isInteger(RUNS) || RUNS < 1 || !Number.isFinite(WAIT)) {
  console.error((await Bun.file(import.meta.path).text()).split("\nimport")[0]);
  process.exit(2);
}

if (what === "build") {
  for (const cmd of ["scripts/build", "bench/build.sh", "apps/electrobun/build.sh", "apps/electron/build.sh"]) {
    for (const only of cmd.endsWith("electrobun/build.sh") ? ["kiln", "counter"] : [""]) {
      console.log(`== ${cmd} ${only}`);
      if (Bun.spawnSync([join(ROOT, cmd), ...(only ? [only] : [])], { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] }).exitCode) process.exit(1);
    }
  }
  process.exit(0);
}

// Hold both locks for the whole session: this process starts itself again below `flock`. -o keeps the
// lock files closed in everything that is measured.
if (!process.env.NCBENCH_LOCKED) {
  const wait = WAIT ? ["-w", String(WAIT)] : ["-n"];
  const lock = (f: string) => ["flock", "-o", "-E", "75", ...wait, join(ROOT, ".cache", f)];
  const p = Bun.spawnSync([...lock("stage.lock"), ...lock("heavy.lock"), process.execPath, import.meta.path, ...args],
    { stdio: ["inherit", "inherit", "inherit"], env: { ...process.env, NCBENCH_LOCKED: "1" } });
  if (p.exitCode === 75) console.error("refused: another agent holds .cache/stage.lock or .cache/heavy.lock (--wait MIN to queue)");
  process.exit(p.exitCode ?? 1);
}

// ---- machine state

const LIMIT = { busy: 0.15, load1: 4, availableMb: 2500 };
async function state() { return { ...machine(), busy: Math.round((await busy(1000)) * 1000) / 1000 }; }
type State = Awaited<ReturnType<typeof state>>;
const loud = (s: State) => s.busy > LIMIT.busy || s.load1 > LIMIT.load1 || s.availableMb < LIMIT.availableMb;
const say = (s: State) => `${Math.round(s.busy * 100)}% busy, load ${s.load1}, ${s.availableMb} MB free`;
async function calm(patience: number): Promise<State> {
  const end = Date.now() + patience * 1000;
  for (;;) { const s = await state(); if (!loud(s) || Date.now() >= end) return s; await Bun.sleep(3000); }
}
const first = await calm(WAIT);
if (loud(first) && !force) {
  console.error(`refused: the machine is not quiet (${say(first)}; limits ${LIMIT.busy * 100}% busy, load ${LIMIT.load1}, ${LIMIT.availableMb} MB free). --wait MIN or --force.`);
  process.exit(75);
}

await prepare();
const RAW = join(import.meta.dir, "raw");
await mkdir(RAW, { recursive: true });
const session = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
const commit = Bun.spawnSync(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"]).stdout.toString().trim();
const about = {
  session, quick, commit, runs: RUNS,
  kernel: read("/proc/sys/kernel/osrelease")!.trim(), cpu: /model name\s*: (.*)/.exec(read("/proc/cpuinfo")!)?.[1],
  governor: read("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor")?.trim(), power: readdirSync("/sys/class/power_supply").some((n) => read(`/sys/class/power_supply/${n}/online`)?.trim() === "1") ? "mains" : "battery",
};
const save = (kind: string, app: string, n: number, data: object) =>
  Bun.write(join(RAW, `${session}-${kind}-${app}-${n}.json`), JSON.stringify({ kind, app, n, ...about, ...data }, null, 1) + "\n");

const only = value("only")?.split(",");
const pick = (all: App[]) => all.filter((a) => {
  if (only && !only.includes(a.id)) return false;
  if (!built(a)) { console.log(`skipped ${a.id}: not built (${a.build})`); return false; }
  return true;
});

const failures: string[] = [];
/** A B C A B C. A failed run is reported and kept as a file, and never replaced silently. */
async function interleave(kind: string, apps: App[], rounds: number, one: (a: App, n: number) => Promise<object>) {
  for (let n = 1; n <= rounds; n++) for (const a of apps) {
    const before = await calm(force ? 0 : 60);
    try {
      const data = await one(a, n);
      const after = machine();
      await save(kind, a.id, n, { before, after, noisy: loud(before), ...data });
      console.log(`${kind} ${n}/${rounds} ${a.id.padEnd(18)} ${summary(data)}${loud(before) ? `  [noisy: ${say(before)}]` : ""}`);
    } catch (e) {
      const error = (e as Error).message;
      failures.push(`${kind} ${a.id} ${n}: ${error}`);
      await save(kind, a.id, n, { before, noisy: loud(before), error });
      console.log(`${kind} ${n}/${rounds} ${a.id.padEnd(18)} FAILED: ${error}`);
    }
  }
}
const mb = (kb: number) => `${(kb / 1024).toFixed(1)} MB`;
const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : NaN; };
function summary(d: any): string {
  const out: string[] = [];
  if (d.marks) out.push(`first frame ${d.marks.content.toFixed(0)} ms`);
  if (d.memory) out.push(`PSS ${mb(d.memory.pssKb + d.memory.swapPssKb)} + GPU ${mb(d.memory.gpuKb)} in ${d.memory.processes.length} processes`);
  if (d.presses) out.push(`release to pixels ${median(d.presses.filter((p: any) => p.seen).map((p: any) => (p.seen - p.up) / 1e6)).toFixed(1)} ms, ${d.presses.filter((p: any) => !p.seen).length} missed`);
  if (d.cache) out.push(`cached ${mb(d.cache.beforeKb)} -> ${mb(d.cache.afterKb)}`);
  if (d.playing) out.push(`playing ${d.playing.cpuPercent.toFixed(2)}% ${d.playing.framesPerSecond} fps, without the moving bars ${d.bare.cpuPercent.toFixed(2)}% ${d.bare.framesPerSecond} fps, paused ${d.paused.cpuPercent.toFixed(2)}% ${d.paused.framesPerSecond} fps`);
  if (d.split) out.push(`${d.split.length} clicks split`);
  return out.join(", ");
}

// ---- parts of a run

function takeMemory(run: Run, app: App) {
  const pids = run.pids();
  const processes = memory(pids);
  const sum = (k: "pssKb" | "swapPssKb" | "ussKb" | "gpuKb") => processes.reduce((n, p) => n + p[k], 0);
  const cgroup = Number(read(`${run.cgroup}/memory.current`) ?? 0);
  return {
    pssKb: sum("pssKb"), swapPssKb: sum("swapPssKb"), ussKb: sum("ussKb"), gpuKb: sum("gpuKb"), cgroupKb: Math.round(cgroup / 1024),
    processes, outside: outside(new Set(pids)), system: systemFiles(pids, app.files),
  };
}
/** Helpers on the stage's own D-Bus and its X server. Shared and not started by the app itself, so listed, never added. */
function outside(inside: Set<number>) {
  const mine = `XDG_RUNTIME_DIR=/run/user/${process.getuid!()}/nc`;
  const pids = readdirSync("/proc").filter((n) => /^\d+$/.test(n)).map(Number)
    .filter((p) => !inside.has(p) && read(`/proc/${p}/environ`)?.split("\0").includes(mine) && !/^(Hyprland|kwin_wayland|firstframe)/.test(label(p)));
  return memory(pids).map((p) => ({ name: p.name, pssKb: p.pssKb }));
}

const files = (paths: string[]): string[] => paths.flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files([join(p, d.name)]) : d.isFile() ? [join(p, d.name)] : [])) : [p]));
function evict(app: App) {
  const p = Bun.spawnSync([join(BIN, "evict"), ...files(app.files)]);
  const [beforeKb, afterKb] = p.stdout.toString().trim().split(" ").map(Number);
  return { beforeKb: beforeKb!, afterKb: afterKb! };
}

/** Starts each app once without keeping the numbers: fills the page cache and shows early that it works. */
async function warmUp(apps: App[], look: Look, env = {}): Promise<App[]> {
  const good: App[] = [];
  for (const a of apps) {
    try { const r = await Run.start(a, look, env); await Bun.sleep(500); await r.stop(); good.push(a); }
    catch (e) { failures.push(`${a.id} does not start: ${(e as Error).message}`); console.log(`left out ${a.id}: ${(e as Error).message}`); }
  }
  return good;
}

/** Memory, warm and cold start, and press latency. The same for Kiln and the counter. */
async function startAndMemory(kind: string, all: App[], look: Look, env = {}) {
  const apps = await warmUp(pick(all), look, env);
  await interleave(kind, apps, RUNS, async (a) => {
    const run = await Run.start(a, look, env);
    try {
      await run.away();
      await Bun.sleep(IDLE * 1000);
      const mem = takeMemory(run, a);
      const presses = await run.press(PRESSES);
      return { marks: run.marks, idleSeconds: IDLE, memory: mem, presses, xwayland: run.window.xwayland };
    } finally { await run.stop(); }
  });
  // A start right after another start of the same app, so that its files are in memory.
  await interleave(`${kind}-warm`, apps, RUNS, async (a) => {
    await (await Run.start(a, look, env)).stop();
    const run = await Run.start(a, look, env);
    await run.stop();
    return { marks: run.marks };
  });
  await interleave(`${kind}-cold`, apps, RUNS, async (a) => {
    const cache = evict(a);
    const run = await Run.start(a, look, env);
    await run.stop();
    return { marks: run.marks, cache };
  });
}

const DEMO = { KILN_DEMO: "1", KILN_SILENT: "1" };
const race = () => startAndMemory("race", KILN, KILN_LOOK, DEMO);

async function counter() {
  await startAndMemory("counter", COUNTERS, COUNTER_LOOK);
  // Where a click through the bridge spends its time. A separate program, see bench/counter/timed.tsx.
  const base = pick(COUNTERS).find((a) => a.id === "counter-nochrome");
  if (!base) return;
  const timed: App = { ...base, id: "split-nochrome", cmd: [join(BIN, "timed")], env: { NOCHROME_HOST: join(base.files[0]!, "host") } };
  await interleave("split", [timed], quick ? 1 : 3, async (a) => {
    const run = await Run.start(a, COUNTER_LOOK);
    try {
      const presses = await run.press(quick ? 5 : 40);
      await Bun.sleep(200);
      const inside = run.stdout.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
      const split = presses.filter((p) => p.seen).flatMap((p) => {
        const c = inside.find((i) => i.hostOut > p.down && i.shown < p.seen + 1e8 && i.hostOut < p.seen);
        if (!c) return [];
        const chain = [p.up, c.hostOut, c.bunGot, c.bunSent, c.hostIn, c.shown, p.seen];
        if (chain.some((t) => !Number.isFinite(t))) return [];
        const ms = (i: number) => (chain[i + 1]! - chain[i]!) / 1e6;
        return [{ inputToHost: ms(0), hostToBun: ms(1), react: ms(2), bunToHost: ms(3), layoutAndDraw: ms(4), toScreen: ms(5), roundTrip: (c.shown - c.hostOut) / 1e6 }];
      });
      if (!split.length) throw new Error(`no click could be followed (${inside.length} reported). ${run.stderr.slice(-300)}`);
      return { split, pressed: presses.length };
    } finally { await run.stop(); }
  });
}

// ---- CPU

async function spend(run: Run, seconds: number) {
  const take = () => {
    const pids = run.pids(), g = gpu(pids);
    return { at: performance.now(), us: run.cpuUs(), procs: new Map(pids.map((p) => [p, { name: label(p), ticks: stat(p)?.ticks ?? 0 }])), gpuNs: [...g.values()].reduce((n, x) => n + x.renderNs, 0) };
  };
  const a = take(); await Bun.sleep(seconds * 1000); const b = take();
  const wall = (b.at - a.at) / 1000;
  const processes = [...b.procs].map(([pid, p]) => ({ pid, name: p.name, cpuSeconds: (p.ticks - (a.procs.get(pid)?.ticks ?? 0)) / ticksPerSecond }));
  const mpv = processes.filter((p) => p.name === "mpv").reduce((n, p) => n + p.cpuSeconds, 0);
  const total = (b.us - a.us) / 1e6;
  return {
    seconds: wall, cpuSeconds: total - mpv, mpvSeconds: mpv, cpuPercent: ((total - mpv) / wall) * 100, gpuPercent: ((b.gpuNs - a.gpuNs) / 1e9 / wall) * 100,
    processes, framesPerSecond: await run.frames(5),
  };
}
async function cpu() {
  const env = {}; // the real engine; `mpv` on the PATH plays into nothing
  const apps = await warmUp(pick(KILN), KILN_LOOK, env);
  await interleave("cpu", apps, RUNS, async (a, n) => {
    const run = await Run.start(a, KILN_LOOK, env);
    try {
      await run.click(340, 357); // the big sleeve: play
      await run.away();
      await Bun.sleep(SETTLE * 1000);
      const mpvs = () => run.pids().filter((p) => label(p) === "mpv").length;
      if (mpvs() !== 1) throw new Error(`playing should have one mpv, there are ${mpvs()}`);
      const bar: Rect = [0, 704, 1240, 96];
      const t1 = await run.shot(bar); await Bun.sleep(1200);
      if (!differing(t1, await run.shot(bar))) throw new Error("the progress bar does not move, so nothing plays");
      if (n === 1) await run.png(join(RAW, `${session}-cpu-${a.id}-playing.png`));
      const playing = await spend(run, CPU);
      // The Liked screen shows no dancing bars: what is left is the progress bar and the clock.
      await run.click(48, 316);
      await run.away();
      await Bun.sleep(SETTLE * 1000);
      const bare = await spend(run, CPU);
      await run.click(620, 756); // the round button in the bar: pause
      await run.away();
      await Bun.sleep(SETTLE * 1000);
      const p1 = await run.shot(bar); await Bun.sleep(1200);
      if (differing(p1, await run.shot(bar))) throw new Error("the bar still moves after pause");
      const paused = await spend(run, CPU);
      return { playing, bare, paused };
    } finally { await run.stop(); }
  });
}

// ---- what works while JavaScript stands still

async function frozen() {
  const app = pick(KILN).find((a) => a.id === "nochrome");
  if (!app) return;
  await interleave("frozen", [app], 1, async () => {
    const run = await Run.start(app, KILN_LOOK, DEMO);
    const js = run.pids().find((p) => label(p) === "kiln");
    try {
      if (!js) throw new Error("no process called kiln");
      const steps: { step: string; expected: string; pixels: number; ok: boolean }[] = [];
      let k = 0, held: Promise<unknown> = Promise.resolve();
      const all: Rect = [0, 0, 1240, 800];
      const keep = () => run.png(join(RAW, `${session}-frozen-${++k}.png`));
      const step = async (name: string, area: Rect, act: () => Promise<unknown>, expectChange = true, wait = 600) => {
        const a = await run.shot(area); await act(); await Bun.sleep(wait); const pixels = differing(a, await run.shot(area));
        steps.push({ step: name, expected: expectChange ? "changes" : "stays", pixels, ok: expectChange ? pixels > 20 : pixels === 0 });
        await keep();
      };
      await run.away(); await Bun.sleep(500);
      process.kill(js, "SIGSTOP");
      const stopped = () => stat(js)?.state === "T";
      const [x, y] = run.window.at;
      const field: Rect = [900, 50, 330, 60], shelf: Rect = [130, 150, 1090, 540];
      await keep();
      // A new virtual pointer needs a move and a moment before the window hears it.
      await step("hover over a sleeve", [430, 440, 110, 110], async () => {
        // The hover ends when the pointer goes away, so it stays past the picture.
        held = run.pointer("move", x + 470, y + 480, "sleep", 300, "move", x + 472, y + 480, "sleep", 2000);
        await Bun.sleep(700);
      });
      await held; await Bun.sleep(800); // the sleeve fades back
      // The control: this needs React, so nothing but the button's own look may change.
      await step("click on Liked (needs React)", shelf, () => run.click(48, 316), false, 1500);
      await step("focus the search field", field, () => run.click(1060, 80));
      await step("type vesper", field, () => onStage("wtype", "-d", "40", "vesper"));
      await step("wheel over the shelf", shelf, () => run.pointer("move", x + 700, y + 498, "sleep", 300, "wheel", x + 700, y + 500, 5));
      await step("wheel back", shelf, () => run.pointer("move", x + 700, y + 498, "sleep", 300, "wheel", x + 700, y + 500, -8));
      const still = stopped();
      if (!still) throw new Error("the Bun process was not stopped all the time");
      await step("let JavaScript run again", all, async () => process.kill(js, "SIGCONT"), true, 1500);
      return { stopped: label(js), steps, ok: steps.every((s) => s.ok) };
    } finally { if (js) try { process.kill(js, "SIGCONT"); } catch { /* gone */ } await run.stop(); }
  });
  const last = readdirSync(RAW).filter((f) => f.startsWith(`${session}-frozen-nochrome`)).pop();
  if (last) for (const s of (await Bun.file(join(RAW, last)).json()).steps ?? []) console.log(`  ${s.ok ? "ok    " : "FAILED"} ${s.step}: ${s.pixels} pixels changed, expected: ${s.expected}`);
}

// ---- size

async function size() {
  for (const a of [...pick(KILN), ...pick(COUNTERS)]) {
    const list = files(a.files);
    const bytes = list.reduce((n, f) => n + statSync(f).size, 0);
    const media = list.filter((f) => /\/(music|covers)\//.test(f)).reduce((n, f) => n + statSync(f).size, 0);
    const parts = Object.entries(Object.groupBy(list, (f) => relative(ROOT, f).split("/").slice(0, 4).join("/")))
      .map(([part, l]) => ({ part, bytes: l!.reduce((n, f) => n + statSync(f).size, 0) })).sort((x, y) => y.bytes - x.bytes).slice(0, 8);
    const tar = Bun.spawnSync(["bash", "-c", `tar -C "$0" --sort=name --owner=0 --group=0 -cf - "$@" | zstd ${quick ? "-3" : "-19"} -T0 | wc -c`, ROOT, ...a.files.map((f) => relative(ROOT, f))], { env: ENV });
    const zstdBytes = Number(tar.stdout.toString());
    if (!zstdBytes) throw new Error(`could not pack ${a.id}: ${tar.stderr}`);
    const packages = a.id.includes("electrobun") ? systemPackages(["webkit2gtk-4.1", "gtk3", "libsoup3", "gst-plugins-base-libs"]) : [];
    await save("size", a.id, 1, { bytes, mediaBytes: media, files: list.length, zstdBytes, zstdLevel: quick ? 3 : 19, parts, systemPackages: packages });
    console.log(`size ${a.id.padEnd(18)} ${(bytes / 1e6).toFixed(1)} MB on disk (${(media / 1e6).toFixed(1)} MB of it music and covers), ${(zstdBytes / 1e6).toFixed(1)} MB as tar.zst${packages.length ? `, plus from the system ${packages.map((p) => `${p.name} ${p.installed}`).join(", ")}` : ""}`);
  }
}
function systemPackages(names: string[]) {
  return names.flatMap((name) => {
    const p = Bun.spawnSync(["pacman", "-Qi", name], { env: { ...ENV, LANG: "C", LC_ALL: "C" } });
    const s = p.stdout.toString();
    return p.exitCode ? [] : [{ name, version: /^Version\s*: (.*)$/m.exec(s)?.[1], installed: /^Installed Size\s*: (.*)$/m.exec(s)?.[1] }];
  });
}

// ----

process.on("SIGINT", () => { for (const p of stray()) process.kill(p, "SIGKILL"); process.exit(130); });
const stray = () => { const base = `/sys/fs/cgroup/user.slice/user-${process.getuid!()}.slice/user@${process.getuid!()}.service/app.slice`; return existsSync(base) ? readdirSync(base).filter((d) => d.startsWith(`ncbench-${process.pid}-`)).flatMap((d) => members(join(base, d))) : []; };

console.log(`session ${session}, ${say(first)}${loud(first) ? " (NOISY, --force)" : ""}`);
const jobs = { race, counter, cpu, frozen, size };
for (const [name, job] of Object.entries(jobs)) if (what === "all" || what === name) {
  try { await job(); } catch (e) { failures.push(`${name}: ${(e as Error).stack}`); }
}
if (failures.length) console.log(`\n${failures.length} failed:\n${failures.map((f) => `  ${f}`).join("\n")}`);
await Bun.spawn([process.execPath, join(import.meta.dir, "report.ts")], { stdio: ["ignore", "inherit", "inherit"] }).exited;
process.exit(failures.length ? 1 : 0);
