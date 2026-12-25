// Saves a class name 20 times into a real window and measures save to shown.
//   source scripts/env.sh; scripts/stage up
//   NOCHROME_HOST=.cache/host-dev flock .cache/stage.lock scripts/stage run bun packages/dev/bench/reload.ts
import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const EDITS = Number(process.argv[2] ?? 20);
const here = import.meta.dir;
// Inside the package, so that imports resolve; ignored by name and removed at the end.
const dir = join(here, ".run");
rmSync(dir, { recursive: true, force: true });
cpSync(join(here, "fixture"), dir, { recursive: true });

const app = Bun.spawn([process.execPath, resolve(here, "../src/cli.ts"), join(dir, "entry.tsx")], { stdout: "pipe", stderr: "inherit", stdin: "ignore" });
let text = "";
let wake = () => {};
void (async () => { for await (const chunk of app.stdout) { text += new TextDecoder().decode(chunk); wake(); } })();
async function line(after: number, what: string) {
  const end = performance.now() + 10_000;
  for (;;) {
    const at = text.indexOf(what, after);
    if (at >= 0) return at;
    if (performance.now() > end || app.exitCode !== null) throw new Error(`no "${what}" in:\n${text}`);
    await new Promise<void>((done) => { wake = done; setTimeout(done, 200); });
  }
}
const stat = (pid: number) => { const f = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]!.split(" "); return (Number(f[11]) + Number(f[12])) * 10; };
const rss = (pid: number) => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))![1]) / 1024;
const show = (name: string, ms: number[]) => {
  const s = [...ms].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]!.toFixed(1);
  console.log(`${name}: median ${at(0.5)} ms, p90 ${at(0.9)} ms, min ${s[0]!.toFixed(1)}, max ${s.at(-1)!.toFixed(1)} (n=${s.length})`);
};

try {
  await line(0, "[dev] ready");
  await Bun.sleep(1500);
  const idle = stat(app.pid);
  await Bun.sleep(3000);
  console.log(`idle CPU of the Bun process over 3 s: ${stat(app.pid) - idle} ms`);
  const file = join(dir, "Card.tsx"), source = readFileSync(file, "utf8");
  const wall: number[] = [], own: number[] = [];
  const before = rss(app.pid);
  for (let i = 0; i < EDITS; i++) {
    const from = text.length;
    const next = source.replace("bg-red-200 p-2", `bg-red-${((i % 9) + 1) * 100} p-${(i % 5) + 1}`);
    const t = performance.now();
    if (i % 2) { writeFileSync(file + "~", next); renameSync(file + "~", file); } else writeFileSync(file, next);
    await line(from, " ms\n");
    wall.push(performance.now() - t);
    own.push(Number(/([\d.]+) ms\n/.exec(text.slice(from))![1]));
    await Bun.sleep(EDITS > 50 ? 30 : 250);
  }
  show("save to shown, seen from outside", wall);
  show("change event to shown, as printed", own);
  console.log(`memory of the Bun process: ${before.toFixed(0)} -> ${rss(app.pid).toFixed(0)} MB`);
  if (process.env.SHOT) await Bun.spawn(["grim", process.env.SHOT]).exited;
} finally {
  app.kill();
  rmSync(dir, { recursive: true, force: true });
}
