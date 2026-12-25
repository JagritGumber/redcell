import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Style } from "@redcell/protocol";
import { defaultsSource } from "../scripts/gen.ts";
import { supportedMarkdown } from "../scripts/supported.ts";
import { resetWarnings, resolve, warn } from "../src/index.ts";
import { setTheme } from "../src/index.ts";
import { TABLE } from "../src/utilities.ts";

setTheme("theme.css", await Bun.file(`${import.meta.dir}/../../../apps/player/theme.css`).text());

const INK = 0x2b1a12ff, CLAY = 0xc8451bff;

const cases: Record<string, [classes: string, style: Style][]> = {
  layout: [
    ["", {}], ["block", {}], ["hidden", { hide: 1 }], ["flex", { d: "row" }], ["flex flex-row", { d: "row" }], ["flex flex-col", { d: "col" }],
    ["grid grid-cols-3", { d: "grid", cols: 3 }], ["flex items-center justify-between", { d: "row", ai: "center", jc: "between" }],
    ["self-end", { as: "end" }], ["flex-1", { grow: 1 }], ["grow", { grow: 1 }], ["flex-1 grow-0", {}], ["shrink-0", { shrink: 0 }], ["flex-none", { shrink: 0 }],
  ],
  gap: [["flex gap-4", { d: "row", gap: 16 }], ["flex gap-2 gap-x-3", { d: "row", gap: 8, gx: 12 }], ["flex gap-2 gap-y-0", { d: "row", gap: 8, gy: 0 }], ["grid gap-[5px]", { d: "grid", gap: 5 }]],
  spacing: [
    ["p-4", { p: [16, 16, 16, 16] }], ["px-2 py-1", { p: [4, 8, 4, 8] }], ["pt-1 pr-2 pb-3 pl-4", { p: [4, 8, 12, 16] }], ["p-px", { p: [1, 1, 1, 1] }], ["p-0", {}],
    ["m-2 mt-0.5", { m: [2, 8, 8, 8] }], ["mx-[3px]", { m: [0, 3, 0, 3] }],
  ],
  size: [
    ["w-4 h-6", { w: 16, h: 24 }], ["w-full h-1/2", { wp: 100, hp: 50 }], ["w-2/3", { wp: 66.6667 }], ["size-10", { w: 40, h: 40 }], ["w-px", { w: 1 }], ["w-[37px]", { w: 37 }], ["w-[50%]", { wp: 50 }],
    ["max-w-sm min-w-0", { minw: 0, maxw: 384 }], ["min-h-10 max-h-[90px]", { minh: 40, maxh: 90 }], ["aspect-square", { sq: 1 }], ["size-4 w-auto", { h: 16 }],
  ],
  position: [["relative", { rel: 1 }], ["absolute inset-0", { abs: 1, t: 0, r_: 0, b: 0, l: 0 }], ["absolute inset-x-2 -top-1", { abs: 1, t: -4, r_: 8, l: 8 }], ["z-10", { z: 10 }], ["-z-1", { z: -1 }]],
  overflow: [["overflow-hidden", { ov: "hidden" }], ["overflow-y-auto", { sy: 1 }], ["overflow-y-auto overflow-hidden", { ov: "hidden", sy: 1 }]],
  paint: [
    ["bg-ink", { bg: INK }], ["bg-ink/50", { bg: 0x2b1a1280 }], ["bg-[#123]", { bg: 0x112233ff }], ["bg-[#11223380]/50", { bg: 0x11223340 }], ["bg-transparent", {}], ["bg-white/[0.2]", { bg: 0xffffff33 }],
    ["bg-red-500", { bg: 0xfb2c36ff }], ["bg-orange-500", { bg: 0xff6900ff }], ["bg-neutral-50", { bg: 0xfafafaff }], ["bg-amber-400", { bg: 0xffb900ff }], ["bg-stone-500", { bg: 0x79716bff }],
    ["bg-linear-to-r from-ink to-clay", { grad: { from: INK, to: CLAY, dir: "r" } }], ["bg-linear-to-b from-ink to-transparent", { grad: { from: INK, to: 0x2b1a1200, dir: "b" } }], ["from-ink", {}],
    ["border border-clay", { bw: 1, bc: CLAY }], ["border-2 text-ink", { fg: INK, bw: 2, bc: INK }], ["border-[3px]", { bw: 3 }],
    ["rounded", { r: 4 }], ["rounded-xl", { r: 12 }], ["rounded-full", { r: 9999 }], ["rounded-[7px]", { r: 7 }],
    ["shadow", { sh: { b: 3, y: 1, a: 0.1 } }], ["shadow-lg", { sh: { b: 15, y: 10, a: 0.1 } }], ["shadow-lg shadow-black/30", { sh: { b: 15, y: 10, a: 0.3 } }], ["shadow-none", {}],
    ["opacity-50", { op: 0.5 }], ["opacity-100", {}],
  ],
  text: [
    ["text-sm", { fs: 14, lr: 1.4286 }], ["text-5xl", { fs: 48, lr: 1 }], ["text-sm leading-6", { fs: 14, lh: 24 }], ["text-sm leading-tight", { fs: 14, lr: 1.25 }], ["text-sm/6", { fs: 14, lh: 24 }],
    ["text-[13px]", { fs: 13 }], ["text-[13px]/[1.2]", { fs: 13, lr: 1.2 }], ["leading-6", { lh: 24 }], ["text-clay", { fg: CLAY }],
    ["tracking-tight", { ls: -0.025 }], ["tracking-[0.2em]", { ls: 0.2 }], ["text-[10px] tracking-[1px]", { fs: 10, lsp: 1 }],
    ["font-semibold font-display", { fw: 600, ff: "display" }], ["font-normal", { fw: 400 }], ["font-extrabold font-sans", { fw: 800, ff: "sans" }], ["text-center", { ta: "center" }],
    ["truncate", { trunc: 1 }], ["whitespace-nowrap", { trunc: 1 }], ["line-clamp-2", { clamp: 2 }], ["uppercase tabular-nums", { tab: 1, up: 1 }],
  ],
  motion: [
    ["transition", { tr: 150 }], ["transition-colors duration-300", { tr: 300 }], ["duration-[0.4s] ease-out", { tr: 400 }], ["transition duration-0", {}], ["transition-none duration-300", {}],
    ["cursor-pointer select-none object-cover", { fit: "cover", cur: "pointer" }], ["group", { group: 1 }],
  ],
  states: [
    ["hover:bg-ink", { hover: { bg: INK } }], ["active:opacity-100", { active: { op: 1 } }], ["focus:border-clay", { focus: { bc: CLAY } }], ["focus-visible:border-clay focus:border-ink", { focus: { bc: CLAY } }],
    ["group-hover:text-clay", { ghover: { fg: CLAY } }], ["transition starting:opacity-0 starting:translate-y-2", { tr: 150, start: { op: 0, y: 8 } }],
  ],
  conflicts: [
    ["px-2 p-4", { p: [16, 8, 16, 8] }], ["pt-1 py-3", { p: [4, 0, 12, 0] }], ["w-4 size-8", { w: 16, h: 32 }], ["p-10 p-4", { p: [40, 40, 40, 40] }], ["bg-ink bg-clay", { bg: INK }], ["hidden flex", { hide: 1, d: undefined }],
  ],
};
for (const [family, rows] of Object.entries(cases))
  test.each(rows)(`${family}: %p`, (classes, style) => {
    expect(resolve(classes)).toEqual({ style, warnings: [] });
  });

const complaints: [string, RegExp][] = [
  ["bg-papr", /"bg-papr" is not supported: closest is "bg-paper"/],
  ["hover:bg-inc/50", /closest is "bg-ink\/50"/],
  ["itms-center", /closest is "items-center"/],
  ["ml-auto", /auto margins .* justify-between/],
  ["-mt-2", /negative margins/],
  ["w-fit", /self-start/],
  ["max-w-full", /must be px/],
  ["absolute top-1/2", /\/modifier|px/],
  ["border-b", /one-sided borders/],
  ["border-b-2", /one-sided borders/],
  ["rounded-t-lg", /corners cannot differ/],
  ["space-y-2", /gap-N/],
  ["p-1.3", /steps of 0\.25/],
  ["md:flex", /breakpoints/],
  ["hover:shadow-lg", /hover: takes/],
  ["hover:active:bg-ink", /cannot be combined/],
  ["starting:bg-ink", /starting: takes/],
  ["starting:opacity-0", /without a transition/],
  ["transition-colors starting:opacity-0", /without a transition/],
  ["translate-y-2", /only behind starting/],
  ["bg-ink!", /important/],
  ["gap-2", /without flex or grid/],
  ["relative top-1", /only work together with absolute/],
  ["block line-clamp-2", /line-clamp-\* has no effect/],
  ["shadow-md shadow-clay/20", /always black/],
  ["via-ink", /two stops/],
  ["wobble", /"wobble" is not supported: unknown class/],
  ["constructor", /unknown class/],
];
test.each(complaints)("warns: %p", (classes, message) => {
  const { warnings } = resolve(classes);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toMatch(message);
});

test("equal looks give equal JSON whatever the class order, and results are cached", () => {
  expect(JSON.stringify(resolve("p-2 bg-ink flex hover:opacity-50 active:bg-clay").style)).toBe(JSON.stringify(resolve("active:bg-clay hover:opacity-50 flex  bg-ink p-2").style));
  expect(resolve("p-2 flex")).toBe(resolve("p-2 flex"));
});

test("warn prints each distinct message once", () => {
  const spy = spyOn(console, "warn").mockImplementation(() => {});
  resetWarnings();
  warn(["a", "b", "a"]);
  warn(["b", "c"]);
  expect(spy.mock.calls.map((c) => c[0])).toEqual(["[tailwind] a", "[tailwind] b", "[tailwind] c"]);
  spy.mockRestore();
});

test("generated files are up to date (bun run gen)", () => {
  expect(readFileSync(`${import.meta.dir}/../src/defaults.ts`, "utf8")).toBe(defaultsSource());
  expect(readFileSync(`${import.meta.dir}/../SUPPORTED.md`, "utf8")).toBe(supportedMarkdown());
});

test("documented examples never warn as unsupported", () => {
  const all = TABLE.flatMap((t) => t.rows.flatMap((r) => r[1].split(" ")));
  expect(all.filter((c) => resolve(c).warnings.some((w) => w.includes("is not supported")))).toEqual([]);
});
