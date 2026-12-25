// Turns the newest session of bench/raw into the tables of BENCHMARKS.md, between its two markers.
//   bun bench/report.ts [session ...]     default: for every kind of run, the newest session that has it
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COUNTERS, KILN } from "./apps.ts";

const RAW = join(import.meta.dir, "raw"), OUT = join(import.meta.dir, "../BENCHMARKS.md");
const all: any[] = existsSync(RAW) ? readdirSync(RAW).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(RAW, f), "utf8"))) : [];
const wanted = process.argv.slice(2);
const of = (kind: string) => {
  const list = all.filter((r) => r.kind === kind && (wanted.length ? wanted.includes(r.session) : !r.quick));
  const newest = list.at(-1)?.session;
  return list.filter((r) => wanted.length || r.session === newest);
};
const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : NaN; };
const quantile = (l: number[], p: number) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))] ?? NaN;
const fix = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : "-");
const name = (id: string) => [...KILN, ...COUNTERS].find((a) => a.id === id)?.name ?? id;
const table = (head: string[], rows: string[][]) => [head, head.map((_, i) => (i ? "---:" : "---")), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
const apps = (runs: any[]) => [...new Set(runs.map((r) => r.app))] as string[];

const release = (r: any) => r.presses.filter((p: any) => p.seen).map((p: any) => (p.seen - p.up) / 1e6) as number[];
const pss = (r: any) => (r.memory.pssKb + r.memory.swapPssKb) / 1024;

function compare(kind: string) {
  const ok = of(kind).filter((r) => !r.error), cold = of(`${kind}-cold`).filter((r) => !r.error), warm = of(`${kind}-warm`).filter((r) => !r.error), sizes = of("size");
  if (!ok.length) return "Not measured.";
  const mine = (l: any[], id: string) => l.filter((r) => r.app === id);
  return [
    table(["Median", ...apps(ok).map(name)], [
      ["Memory, whole process tree (PSS)", (id: string) => `${fix(median(mine(ok, id).map(pss)))} MB`],
      ["Processes", (id: string) => String(median(mine(ok, id).map((r) => r.memory.processes.length)))],
      ["GPU memory allocated", (id: string) => `${fix(median(mine(ok, id).map((r) => r.memory.gpuKb / 1024)))} MB`],
      ["Start to first visible frame, just used", (id: string) => `${fix(median(mine(warm, id).map((r) => r.marks.content)), 0)} ms`],
      ["Start to first visible frame, app files not cached", (id: string) => `${fix(median(mine(cold, id).map((r) => r.marks.content)), 0)} ms`],
      ["Mouse release to changed pixels", (id: string) => `${fix(median(mine(ok, id).flatMap(release)))} ms`],
      ["Mouse release to changed pixels, p90", (id: string) => `${fix(quantile(mine(ok, id).flatMap(release), 0.9))} ms`],
      ["Size on disk", (id: string) => { const s = mine(sizes, id)[0]; return s ? `${fix(s.bytes / 1e6)} MB` : "-"; }],
      ["Size on disk without music and covers", (id: string) => { const s = mine(sizes, id)[0]; return s ? `${fix((s.bytes - s.mediaBytes) / 1e6)} MB` : "-"; }],
      ["Packed (tar, zstd -19)", (id: string) => { const s = mine(sizes, id)[0]; return s ? `${fix(s.zstdBytes / 1e6)} MB` : "-"; }],
    ].map(([label, f]) => [label as string, ...apps(ok).map(f as (id: string) => string)])),
    "", "Every run:", "",
    table(["App", "Run", "PSS MB", "GPU MB", "Just used ms", "Not cached ms", "Release to pixels ms", "Busy before", "Noisy"],
      ok.map((r) => {
        const c = cold.find((x) => x.app === r.app && x.n === r.n);
        return [name(r.app), String(r.n), fix(pss(r)), fix(r.memory.gpuKb / 1024), fix(warm.find((x) => x.app === r.app && x.n === r.n)?.marks.content, 0), fix(c?.marks.content, 0), fix(median(release(r))), `${Math.round(r.before.busy * 100)}%`, r.noisy || c?.noisy ? "yes" : ""];
      })),
  ].join("\n");
}

function processes() {
  const first = of("race").filter((r) => !r.error && r.n === 3 || r.quick);
  return table(["App", "Process", "PSS MB", "of it private MB"], first.flatMap((r) => r.memory.processes.map((p: any) => [name(r.app), p.name, fix(p.pssKb / 1024), fix(p.ussKb / 1024)])));
}

function split() {
  const l = of("split").filter((r) => !r.error).flatMap((r) => r.split);
  if (!l.length) return "Not measured.";
  const rows: [string, string][] = [["Input to host", "inputToHost"], ["Host to Bun", "hostToBun"], ["React in Bun, to the commit written", "react"], ["Bun to host", "bunToHost"], ["Host: read, layout, draw, hand to the GPU", "layoutAndDraw"], ["To visible pixels (vsync, compositor, capture)", "toScreen"], ["**Event out to frame handed over**", "roundTrip"]];
  return `${l.length} clicks.\n\n` + table(["Step", "Median ms", "p90 ms"], rows.map(([n, k]) => [n, fix(median(l.map((x) => x[k])), 2), fix(quantile(l.map((x) => x[k]), 0.9), 2)]));
}

function cpu() {
  const l = of("cpu").filter((r) => !r.error);
  if (!l.length) return "Not measured.";
  return table(["App", "Playing, library", "frames/s", "Playing, Liked screen", "frames/s", "Paused", "frames/s"], apps(l).map((id) => {
    const m = l.filter((r) => r.app === id);
    return [name(id), ...["playing", "bare", "paused"].flatMap((k) => [`${fix(median(m.map((r) => r[k].cpuPercent)), 2)}%`, fix(median(m.map((r) => r[k].framesPerSecond)))])];
  })) + `\n\nPercent of one core, all processes, without mpv. Medians of ${Math.max(...l.map((r) => r.n))} runs.`;
}

function frozen() {
  const r = of("frozen").at(-1);
  if (!r || r.error) return "Not measured.";
  return table(["With the Bun process stopped (SIGSTOP)", "Pixels changed", "Expected", ""], r.steps.map((s: any) => [s.step, String(s.pixels), s.expected, s.ok ? "ok" : "**failed**"]));
}

const about = of("race")[0] ?? all.at(-1);
const failed = all.filter((r) => r.error && !r.quick).map((r) => `- ${r.session} ${r.kind} ${r.app} ${r.n}: ${r.error}`);
const text = [
  "## Kiln, the same React app three ways", compare("race"), "### Where the memory is (run 3)", processes(),
  "## What React costs: one button", compare("counter"), "### A click across the bridge", split(),
  "## CPU while playing and paused", cpu(), "## What works while JavaScript stands still", frozen(),
  "## Conditions", about ? `Session ${about.session}, commit ${about.commit}, ${about.cpu}, Linux ${about.kernel}, governor \`${about.governor}\`, on ${about.power}.` : "",
  failed.length ? `Failed runs:\n\n${failed.join("\n")}` : "No failed runs.",
].filter(Boolean).join("\n\n");

const A = "<!-- tables: bun bench/report.ts -->", B = "<!-- end of tables -->";
const old = existsSync(OUT) ? readFileSync(OUT, "utf8") : `# Benchmarks\n\n${A}\n${B}\n`;
if (about?.quick) console.log(text);
else { writeFileSync(OUT, `${old.slice(0, old.indexOf(A) + A.length)}\n\n${text}\n\n${old.slice(old.indexOf(B))}`); console.log(`wrote ${OUT}`); }
