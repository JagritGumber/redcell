// Default Tailwind theme (generated, see defaults.ts) overlaid with the design tokens in theme.css.
import tokensCss from "../theme.css" with { type: "text" };
import { parseColor, type Color } from "./color.ts";
import * as D from "./defaults.ts";

export interface TextSize { px: number; /** line-height as a multiple of the font size */ lh?: number }

/** Every `--name: value` inside `@theme` blocks. */
export function parseTheme(css: string): Map<string, string> {
  const out = new Map<string, string>();
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const block of clean.matchAll(/@theme[^{]*\{([^{}]*)\}/g))
    for (const d of block[1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) out.set(d[1]!, d[2]!.trim());
  return out;
}

/** A px or rem length (rem = 16px), or a bare 0; null for anything else. */
export function length(text: string): number | null {
  const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem)?$/.exec(text);
  if (!m || (!m[2] && +m[1]! !== 0)) return null;
  return round(+m[1]! * (m[2] === "rem" ? 16 : 1));
}

export const round = (n: number): number => Math.round(n * 1e4) / 1e4 + 0;

export const tokens = parseTheme(tokensCss);

export const colors = new Map<string, Color>(
  Object.entries<number>(D.colors).map(([name, rgb]) => [name, { rgb, a: 1 }]),
);
colors.set("transparent", { rgb: 0, a: 0 });
export const textSizes = new Map<string, TextSize>(Object.entries(D.textSizes));
export const radii = new Map<string, number>(Object.entries(D.radii));
export const containers = new Map<string, number>(Object.entries(D.containers));
export const tracking = new Map<string, number>(Object.entries(D.tracking));
export const leading = new Map<string, number>(Object.entries(D.leading));
export const weights = new Map<string, number>(Object.entries(D.weights));
export const shadows = new Map<string, { b: number; y: number; a: number }>(Object.entries(D.shadows));

for (const [key, value] of tokens) {
  const bad = () => new Error(`packages/tailwind/theme.css: cannot read ${key}: ${value}`);
  let m: RegExpExecArray | null;
  if ((m = /^--color-(.+)$/.exec(key))) {
    const c = parseColor(value);
    if (!c) throw bad();
    colors.set(m[1]!, c);
  } else if ((m = /^--radius-(.+)$/.exec(key))) {
    const px = length(value);
    if (px === null) throw bad();
    radii.set(m[1]!, px);
  } else if ((m = /^--text-(.+)--line-height$/.exec(key))) {
    const size = textSizes.get(m[1]!), px = length(value);
    if (!size || (px === null && !(+value > 0))) throw bad();
    textSizes.set(m[1]!, { px: size.px, lh: +value > 0 ? +value : px! / size.px });
  } else if ((m = /^--text-([^-]+(?:-[^-]+)*)$/.exec(key))) {
    const px = length(value);
    if (px === null) throw bad();
    textSizes.set(m[1]!, { ...textSizes.get(m[1]!), px });
  } else if (key !== "--font-sans" && key !== "--font-display") {
    throw new Error(`packages/tailwind/theme.css: ${key} is not a token the Blood build understands`);
  }
}
