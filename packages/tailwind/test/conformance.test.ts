import { beforeAll, expect, test } from "bun:test";
import { __unstable__loadDesignSystem } from "tailwindcss";
import { resolve, setTheme } from "../src/index.ts";
import { colors } from "../src/theme.ts";
import { roots, TABLE } from "../src/utilities.ts";
import { compileReal, realFacts, styleFacts } from "./real.ts";

setTheme("theme.css", await Bun.file(`${import.meta.dir}/../../../apps/player/theme.css`).text());

const samples = [...new Set(TABLE.flatMap((t) => t.rows.flatMap((r) => r[1].split(" "))))];
for (const name of colors.keys()) samples.push(`bg-${name}`, `hover:text-${name}/35`);
const IGNORED = new Set(["group"]); // emits no CSS of its own

const VALUES = ["0", "1", "1.3", "1.5", "2.25", "3.10", "01", "7", "100", "101", "px", "full", "auto", "none", "sm", "3xl", "ink", "paper-2", "red-500", "red-501", "1/2", "0/3", "1/0", "ink/50", "ink/33.3", "ink/[0.4]", "sm/6", "tight", "wide", "linear", "[5px]", "[1.5rem]", "[2]", "[#fff]", "[50%]", "[0.1em]", "[200ms]"];
const probes = [...roots.keys()].flatMap((r) => VALUES.map((v) => `${r}-${v}`));

let sheet: Awaited<ReturnType<typeof compileReal>>;
let known: Set<string>;
beforeAll(async () => {
  sheet = await compileReal([...samples, ...probes]);
  known = new Set(sheet.rules.map((r) => r.cls));
});

const differences = (list: string, sheet_ = sheet): string | null => {
  const ours = styleFacts(resolve(list).style), real = realFacts(sheet_, list);
  const bad = [...new Set([...Object.keys(ours), ...Object.keys(real)])].filter((k) => ours[k] !== real[k]);
  return bad.length ? `${list}: ` + bad.map((k) => `${k} ours=${ours[k]} real=${real[k]}`).join("; ") : null;
};
function check(lists: string[]) {
  const bad = lists.map((l) => differences(l)).filter((d) => d !== null);
  console.log(`  compared ${lists.length} class lists with tailwindcss 4.3.5, ${bad.length} differ`);
  expect(bad.slice(0, 15)).toEqual([]);
}

test("every documented class exists in real Tailwind and resolves cleanly", () => {
  expect(samples.filter((c) => !known.has(c) && !IGNORED.has(c))).toEqual([]);
});

test("each class alone and in the contexts that make it count", () => {
  check(["", "flex", "grid", "absolute", "text-lg", "border text-ink", "transition", "duration-300", "shadow-md", "bg-linear-to-b from-clay"]
    .flatMap((ctx) => samples.map((c) => `${ctx} ${c}`.trim())));
}, 60_000);

test("every pair of classes, so conflicts follow the real stylesheet order", () => {
  const base = samples.filter((c) => !/^hover:text-|^bg-[a-z]+-\d{2,3}$/.test(c));
  check(base.flatMap((a, i) => base.slice(i + 1).map((b) => `${a} ${b}`)));
}, 120_000);

test("the whole class list of Tailwind: each class means the same, or is refused by name", async () => {
  const pkg = `${import.meta.dir}/../node_modules/tailwindcss`;
  const design = await __unstable__loadDesignSystem('@import "tailwindcss";', { base: pkg,
    loadStylesheet: async (id: string) => ({ path: id, base: pkg, content: await Bun.file(id === "tailwindcss" ? `${pkg}/index.css` : id.replace("tailwindcss", pkg)).text() }) });
  const all = design.getClassList().map(([name]) => name);
  expect(all.length).toBeGreaterThan(15_000);
  const real = await compileReal([...all, "flex", "absolute"]), names = new Set(real.rules.map((r) => r.cls));
  let refused = 0;
  const wrong: string[] = [], nameless: string[] = [];
  for (const c of all) {
    // With the display and the position that some classes need to mean anything.
    const context = c.startsWith("line-clamp-") ? c : `flex absolute ${c}`;
    const { warnings } = resolve(context);
    if (warnings.length) { refused++; if (!warnings.some((w) => w.includes(`"${c}"`))) nameless.push(c); continue; }
    if (!names.has(c)) continue;
    const d = differences(context, real) ?? differences(c, real);
    if (d) wrong.push(d);
  }
  console.log(`  ${all.length} classes: ${all.length - refused} supported, ${refused} refused by name`);
  expect(nameless).toEqual([]);
  expect(wrong.slice(0, 20)).toEqual([]);
}, 60_000);

test("random class lists", () => {
  let seed = 20261225;
  const next = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  check(Array.from({ length: 6000 }, () => Array.from({ length: 3 + next(12) }, () => samples[next(samples.length)]!).join(" ")));
}, 60_000);

test("never accepts a value that real Tailwind rejects, and agrees on those it accepts", () => {
  const accepted = probes.filter((p) => resolve(p).warnings.every((w) => !w.includes("is not supported")));
  expect(accepted.filter((p) => !known.has(p))).toEqual([]);
  check(accepted.flatMap((p) => [p, `flex absolute text-base ${p}`]));
}, 60_000);
