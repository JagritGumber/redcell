// The theme in force: Tailwind's default one (generated, see defaults.ts), overlaid with the theme.css
// files given to `setTheme`. The maps are filled again when a file changes, so read them at the time of use.
import { parseColor, type Color } from "./color.ts";
import { readSheet, type FontFace, type Sheet } from "./css.ts";
import * as D from "./defaults.ts";

export interface TextSize { px: number; /** line-height as a multiple of the font size */ lh?: number }
/** A font for the host: a file, or a list of installed families. */
export interface Font { face: string; path: string; weight: number; to: number }

/** A px or rem length (rem = 16px), or a bare 0; null for anything else. */
export function length(text: string): number | null {
  const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem)?$/.exec(text);
  if (!m || (!m[2] && +m[1]! !== 0)) return null;
  return round(+m[1]! * (m[2] === "rem" ? 16 : 1));
}

export const round = (n: number): number => Math.round(n * 1e4) / 1e4 + 0;

type Shadow = { b: number; y: number; a: number };
export const colors = new Map<string, Color>();
export const textSizes = new Map<string, TextSize>();
export const radii = new Map<string, number>();
export const containers = new Map<string, number>();
export const tracking = new Map<string, number>();
export const leading = new Map<string, number>();
export const weights = new Map<string, number>();
export const shadows = new Map<string, Shadow>();
/** Family lists by the name behind `font-`. */
export const families = new Map<string, string>();
export let spacingUnit = 4;

const DEFAULT_FAMILIES = {
  sans: "ui-sans-serif, system-ui, sans-serif", serif: "ui-serif, Georgia, Cambria, serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
};

function reset() {
  const fill = <V>(map: Map<string, V>, from: Record<string, V>) => { map.clear(); for (const k in from) map.set(k, from[k]!); };
  colors.clear();
  for (const [name, rgb] of Object.entries<number>(D.colors)) colors.set(name, { rgb, a: 1 });
  colors.set("transparent", { rgb: 0, a: 0 });
  fill(textSizes, D.textSizes); fill(radii, D.radii); fill(containers, D.containers); fill(tracking, D.tracking);
  fill(leading, D.leading); fill(weights, D.weights); fill(shadows, D.shadows); fill(families, DEFAULT_FAMILIES);
  spacingUnit = 4;
}
reset();

/** `0 4px 6px -1px rgb(0 0 0 / 0.1), ...`: the first layer, since the host draws one. */
export function shadow(value: string): Shadow | null {
  const m = /^0(?:px)? (-?[\d.]+)px(?: ([\d.]+)px)?(?: -?[\d.]+(?:px)?)? (.+?)(?:,\s*0|$)/.exec(value);
  const c = m && parseColor(m[3]!);
  return c ? { b: +(m[2] ?? 0), y: +m[1]!, a: c.a } : null;
}

const NAMESPACES: [prefix: string, map: Map<string, unknown>, read: (v: string) => unknown][] = [
  ["--color-", colors, parseColor], ["--radius-", radii, length], ["--container-", containers, length],
  ["--tracking-", tracking, (v) => (/^-?[\d.]+em$/.test(v) ? parseFloat(v) : length(v) === 0 ? 0 : null)],
  ["--leading-", leading, (v) => (+v > 0 ? +v : null)], ["--font-weight-", weights, (v) => (+v >= 1 && +v <= 1000 ? +v : null)],
  ["--shadow-", shadows, shadow], ["--text-", textSizes, () => null], ["--font-", families, (v) => v || null],
];
/** Real namespaces of Tailwind for things that do not exist here. */
const UNUSED = /^--(breakpoint|ease|animate|blur|perspective|aspect|inset-shadow|drop-shadow|text-shadow|default|spacing-)/;

interface Source { file: string; sheet: Sheet; /** url() to an absolute path. */ files: Record<string, string> }
const sources = new Map<string, Source>();
const listeners = new Set<() => void>();
let problems: string[] = [];

const changed = () => { apply(); for (const fn of [...listeners]) fn(); };
/** Replaces the theme that came from `file`. Returns what in it was not understood, one line each. */
export function setTheme(file: string, css: string, files: Record<string, string> = {}): string[] {
  sources.set(file, { file, sheet: readSheet(css), files });
  changed();
  return problems.filter((p) => p.startsWith(`${file}:`));
}
export function dropTheme(file: string) { if (sources.delete(file)) changed(); }
export function clearTheme() { sources.clear(); changed(); }
/** Hears of every change of the theme. */
export const onTheme = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const themeProblems = () => problems;

function apply() {
  reset();
  problems = [];
  const all = [...sources.values()];
  const root = new Map(all.flatMap((s) => [...s.sheet.root]));
  const tokens = new Map(all.flatMap((s) => s.sheet.theme));
  const vars = (value: string, depth = 0): string => {
    if (depth > 20) return value;
    const next = value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (whole, name: string, other?: string) =>
      tokens.get(name) ?? root.get(name) ?? defaultOf(name) ?? other ?? whole);
    return next === value ? value : vars(next, depth + 1);
  };
  for (const { file, sheet } of all) {
    for (const w of sheet.warnings) problems.push(`${file}:${w.line}: ${w.text}`);
    for (const [name, raw] of sheet.theme) {
      const problem = token(name, vars(raw));
      if (problem) problems.push(`${file}: ${name}: ${raw}: ${problem}`);
    }
  }
}

const hex = (c: Color) => `#${c.rgb.toString(16).padStart(6, "0")}${Math.round(c.a * 255).toString(16).padStart(2, "0")}`;
function defaultOf(name: string): string | undefined {
  const c = name.startsWith("--color-") ? colors.get(name.slice(8)) : undefined;
  return c ? hex(c) : name.startsWith("--font-") ? families.get(name.slice(7)) : undefined;
}

function token(name: string, value: string): string | undefined {
  if (value === "initial") {
    const clear = name === "--*" ? NAMESPACES : NAMESPACES.filter(([p]) => `${p}*` === name);
    for (const [, map] of clear) map.clear();
    if (clear.length) return;
    for (const [p, map] of NAMESPACES) if (name.startsWith(p) && map.delete(name.slice(p.length))) return;
    return UNUSED.test(name) ? undefined : "nothing to clear";
  }
  if (name === "--spacing") {
    const px = length(value);
    if (px === null || px <= 0) return "a px or rem length is needed";
    spacingUnit = px;
    return;
  }
  const size = /^--text-(.+?)(?:--(line-height|letter-spacing|font-weight))?$/.exec(name);
  if (size) {
    const key = size[1]!, known = textSizes.get(key);
    if (size[2] === undefined) {
      const px = length(value);
      if (px === null) return "a px or rem length is needed";
      textSizes.set(key, { px, ...(known?.lh !== undefined && { lh: known.lh }) });
      return;
    }
    if (size[2] !== "line-height") return "only the line height can come with a text size";
    const calc = /^calc\(\s*([\d.]+)(?:rem)?\s*\/\s*([\d.]+)(?:rem)?\s*\)$/.exec(value), px = length(value);
    const lh = calc ? +calc[1]! / +calc[2]! : +value > 0 ? +value : known && px ? px / known.px : null;
    if (!known || lh === null) return "a number is needed, after the size itself";
    textSizes.set(key, { px: known.px, lh });
    return;
  }
  for (const [prefix, map, read] of NAMESPACES) {
    if (!name.startsWith(prefix) || (prefix === "--font-" && name.startsWith("--font-weight-"))) continue;
    const key = name.slice(prefix.length);
    if (key.includes("--")) return "this part is not used here";
    const got = read(value);
    if (got === null) return prefix === "--color-" ? "not a color that can be read" : "this value cannot be read";
    map.set(key, got);
    return;
  }
  return UNUSED.test(name) ? "this kind of token has no use here" : undefined; // the app's own variable
}

const GENERIC: Record<string, string> = {
  "ui-sans-serif": "sans-serif", "system-ui": "sans-serif", "-apple-system": "sans-serif", "ui-serif": "serif", "ui-monospace": "monospace",
  "ui-rounded": "sans-serif", "sans-serif": "sans-serif", serif: "serif", monospace: "monospace",
};

/** What the host must load for the families of the theme. */
export function themeFonts(): Font[] {
  const faces = [...sources.values()].flatMap((s) => s.sheet.fonts.map((f): FontFace => ({ ...f, src: s.files[f.src] ?? f.src })));
  return [...families].flatMap(([face, list]) => {
    const names = list.split(",").map((n) => n.trim().replace(/^(["'])(.*)\1$/, "$2")).filter(Boolean);
    const own = names.map((n) => faces.filter((f) => f.family.toLowerCase() === n.toLowerCase())).find((f) => f.length);
    if (own) return own.map((f) => ({ face, path: f.src, weight: f.weight, to: f.to }));
    const system = [...new Set(names.map((n) => GENERIC[n] ?? n))].filter((n) => !/emoji|symbol/i.test(n));
    const last = system.findIndex((n) => Object.values(GENERIC).includes(n));
    const path = (last < 0 ? [...system, "sans-serif"] : system.slice(0, last + 1)).join(",");
    return [{ face, path, weight: 1, to: 1000 }];
  });
}
