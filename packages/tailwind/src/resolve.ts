import type { Style, StatePaint } from "@nochrome/protocol";
import { pack, type Color } from "./color.ts";
import { compareRules } from "./order.ts";
import { round } from "./theme.ts";
import { roots, statics, type Computed, type LineHeight, type Rule } from "./utilities.ts";

export interface Resolved { style: Style; warnings: string[] }

/** Variant name to the state it paints. Array order is Tailwind's stylesheet order. */
const VARIANTS = ["group-hover", "hover", "focus", "focus-visible", "active", "starting"] as const;
type Variant = (typeof VARIANTS)[number];
const STATE = { "group-hover": "ghover", hover: "hover", focus: "focus", "focus-visible": "focus", active: "active" } as const;

type Hit = { rule: Rule; rank: number[]; name: string; variant?: Variant };
type Parsed = { hit?: Hit; warning?: string };

const CACHE_LIMIT = 4096;
const cached = <V>(cache: Map<string, V>, key: string, make: () => V): V => {
  let v = cache.get(key);
  if (v === undefined) {
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(key, (v = make()));
  }
  return v;
};
const lists = new Map<string, Resolved>(), tokens = new Map<string, Parsed>();

/**
 * Turns a class list into the host's `Style`. Conflicts follow Tailwind's stylesheet order, not the
 * order written. Results are cached and shared: do not mutate them.
 */
export const resolve = (className: string): Resolved => cached(lists, className, () => resolveList(className));

function resolveList(className: string): Resolved {
  const warnings: string[] = [], base: Hit[] = [], states: Hit[] = [];
  for (const token of new Set(className.split(/\s+/))) {
    if (!token) continue;
    const { hit, warning } = cached(tokens, token, () => parse(token));
    if (warning) warnings.push(warning);
    if (hit && !hit.rule.noop) (hit.variant ? states : base).push(hit);
  }
  base.sort(compareRules);
  const c: Computed = { p: {}, m: {}, inset: {} };
  for (const h of base) h.rule.apply(c);
  const style = lower(c, warnings);

  states.sort((a, b) => VARIANTS.indexOf(a.variant!) - VARIANTS.indexOf(b.variant!) || compareRules(a, b));
  for (const { rule, variant, name } of states) {
    if (variant === "starting") {
      const [key, value] = rule.start!;
      if (!style.tr || !covers(c.animates, key)) warnings.push(`"${name}" has no effect without a transition that covers it: add transition or transition-all.`);
      else (style.start ??= {})[key] = value;
    } else {
      const paint: StatePaint = (style[STATE[variant!]] ??= {});
      const [key, value] = rule.paint!;
      paint[key] = typeof value === "number" ? value : pack(value);
    }
  }
  return { style, warnings };
}

const covers = (a: Computed["animates"], key: "op" | "y") =>
  a === undefined || a === "all" || a === "default" || a === (key === "op" ? "opacity" : "transform");

// ---- one class -----------------------------------------------------------------------------------

function parse(token: string): Parsed {
  const parts = split(token, ":"), base = parts.pop()!;
  const no = (why: string): Parsed => ({ warning: `"${token}" is not supported: ${why}.` });
  if (base.startsWith("!") || base.endsWith("!")) return no("!important is not available");
  if (parts.length > 1) return no("variants cannot be combined");
  const prefix = parts[0], variant = VARIANTS.find((v) => v === prefix);
  if (prefix !== undefined && !variant) {
    if (/^(sm|md|lg|xl|2xl|max-.+|min-.+)$/.test(prefix)) return no("there are no breakpoints, use the window size in React");
    if (prefix === "disabled") return no("choose the classes in React from the disabled prop");
    return no(`unknown variant "${prefix}:", use hover, active, focus, focus-visible, group-hover or starting`);
  }

  const found = lookup(base);
  if (typeof found === "string") return no(found);
  if (found === null) {
    const near = closest(base);
    return no(near ? `closest is "${variant ? variant + ":" : ""}${near}"` : "unknown class");
  }
  if (!found.noop) {
    if (variant === "starting" && !found.start) return no("starting: takes opacity-N and translate-y-N only");
    if (variant && variant !== "starting" && !found.paint) return no(`${variant}: takes bg-, text- and border- colors and opacity-N only`);
    if (!variant && found.startOnly) return no("translate-y works only behind starting:");
  }
  return {
    hit: { rule: found, rank: found.rank, name: token, variant },
    warning: found.note && `"${token}": ${found.note}.`,
  };
}

/** The rule, the reason it is unsupported, or null when the class is unknown. */
function lookup(base: string): Rule | string | null {
  const exact = statics.get(base);
  if (exact) return exact;
  const [body, modifier, extra] = split(base, "/");
  if (extra !== undefined || body === undefined) return null;
  // Longest known prefix first: `border-t-2` is `border-t` + `2`, never `border` + `t-2`.
  const open = body.indexOf("[");
  for (let i = open < 0 ? body.lastIndexOf("-") : open - 1; i > 0; i = body.lastIndexOf("-", i - 1)) {
    if (body[i] !== "-") return null;
    const root = roots.get(body.slice(0, i));
    if (!root) continue;
    const value = body.slice(i + 1);
    if (!value) return null;
    if (modifier !== undefined && !root.slash) return "it takes no /modifier";
    const got = root.fn(value, modifier);
    if (typeof got !== "string") return got;
    const near = root.suggest && value[0] !== "[" && nearest(value, root.suggest());
    return near ? `closest is "${body.slice(0, i + 1)}${near}${modifier !== undefined ? "/" + modifier : ""}"` : got;
  }
  return null;
}

/** Splits outside `[...]`. */
function split(text: string, on: string): string[] {
  if (!text.includes(on)) return [text];
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "[") depth++;
    else if (ch === "]") depth--;
    else if (ch === on && depth === 0) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out;
}

// ---- suggestions (only runs for unknown classes) ---------------------------------------------------

function closest(base: string): string | null {
  const works = [...statics].filter(([, r]) => typeof r !== "string").map(([name]) => name);
  const whole = nearest(base, works);
  if (whole) return whole;
  const dash = base.lastIndexOf("-");
  if (dash < 1) return null;
  const prefix = nearest(base.slice(0, dash), roots.keys());
  if (!prefix) return null;
  const fixed = prefix + base.slice(dash);
  return typeof lookup(fixed) === "object" && lookup(fixed) ? fixed : null;
}

function nearest(text: string, options: Iterable<string>): string | null {
  let best: string | null = null, limit = Math.min(2, Math.floor(text.length / 3)) + 1;
  for (const o of options) {
    const d = distance(text, o);
    if (d < limit) { best = o; limit = d; }
  }
  return best;
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

// ---- computed values to the wire style ---------------------------------------------------------------

/** Keys are written in one fixed order and defaults are left out, so equal looks give equal JSON. */
function lower(c: Computed, warnings: string[]): Style {
  const s: Style = {};
  const flex = c.display === "flex", grid = c.display === "grid";
  if (flex) s.d = c.dir ?? "row";
  if (grid) { s.d = "grid"; if (c.cols) s.cols = c.cols; }
  if (c.display === "none") s.hide = 1;
  if (flex || grid) {
    if (c.gap) s.gap = c.gap;
    if (c.gx !== undefined && c.gx !== (c.gap ?? 0)) s.gx = c.gx;
    if (c.gy !== undefined && c.gy !== (c.gap ?? 0)) s.gy = c.gy;
    if (c.ai) s.ai = c.ai;
    if (c.jc) s.jc = c.jc;
  } else if (c.display !== "none" && (c.gap || c.gx || c.gy || c.ai || c.jc || c.dir)) {
    warnings.push("gap, items-*, justify-* and flex-row/flex-col have no effect without flex or grid.");
  }
  if (c.as) s.as = c.as;
  const p = edges(c.p), m = edges(c.m);
  if (p) s.p = p;
  if (m) s.m = m;
  if (c.grow) s.grow = 1;
  if (c.shrink === false) s.shrink = 0;

  if (c.w) "px" in c.w ? (s.w = c.w.px) : (s.wp = c.w.pct);
  if (c.h) "px" in c.h ? (s.h = c.h.px) : (s.hp = c.h.pct);
  if (c.minw !== undefined) s.minw = c.minw;
  if (c.maxw !== undefined) s.maxw = c.maxw;
  if (c.minh !== undefined) s.minh = c.minh;
  if (c.maxh !== undefined) s.maxh = c.maxh;
  if (c.square) s.sq = 1;

  const { t, r, b, l } = c.inset;
  if (c.pos === "relative") s.rel = 1;
  if (c.pos === "absolute") {
    s.abs = 1;
    if (t !== undefined) s.t = t;
    if (r !== undefined) s.r_ = r;
    if (b !== undefined) s.b = b;
    if (l !== undefined) s.l = l;
  } else if (t ?? r ?? b ?? l) warnings.push("inset-*, top-*, right-*, bottom-* and left-* only work together with absolute.");
  if (c.z !== undefined) s.z = c.z;

  if (c.ox === "hidden") s.ov = "hidden";
  if (c.oy === "auto") s.sy = 1;

  if (c.bg && c.bg.a > 0) s.bg = pack(c.bg);
  if (c.fg) s.fg = pack(c.fg);
  if (c.gradDir && (c.from || c.to)) s.grad = gradient(c.from, c.to, c.gradDir);
  if (c.bw) s.bw = c.bw;
  // Tailwind v4 borders default to currentColor. An inherited text color is the host's to apply.
  const bc = c.bc ?? (c.bw ? c.fg : undefined);
  if (bc) s.bc = pack(bc);
  if (c.r) s.r = c.r;
  if (c.op !== undefined && c.op !== 1) s.op = c.op;
  if (c.shadow) {
    const a = c.shadowColor ? c.shadowColor.a : c.shadow.a;
    if (a > 0) s.sh = { b: c.shadow.b, y: c.shadow.y, a };
  }

  if (c.fs !== undefined) s.fs = c.fs;
  const lh = c.leading ?? c.textLh ?? (c.fs !== undefined ? { times: 1.5 } : undefined);
  if (lh) s.lh = lineHeight(lh, c, warnings);
  if (c.fw) s.fw = c.fw;
  if (c.ff) s.ff = c.ff;
  if (c.ta) s.ta = c.ta;
  // The wire has no "nowrap", so a lone whitespace-nowrap truncates: same line, but it can end in an ellipsis.
  if (c.nowrap) s.trunc = 1;
  if (c.clamp) {
    if (c.display === "clamp") s.clamp = c.clamp;
    else warnings.push("line-clamp-* has no effect together with block, flex, grid or hidden on the same element.");
  }
  if (c.tabular) s.tab = 1;
  if (c.track) s.ls = "em" in c.track ? c.track.em : round(c.track.px / (c.fs ?? 16));
  if (c.upper) s.up = 1;
  if (c.group) s.group = 1;
  if (c.pointer) s.cur = "pointer";
  // `duration-*` alone animates too: the CSS initial transition-property is `all`.
  const ms = c.animates === "none" ? 0 : c.ms ?? (c.animates ? 150 : 0);
  if (ms) s.tr = ms;
  return s;
}

function edges(e: Computed["p"]): [number, number, number, number] | null {
  return e.t || e.r || e.b || e.l ? [e.t ?? 0, e.r ?? 0, e.b ?? 0, e.l ?? 0] : null;
}

/** CSS blends premultiplied, so a clear stop shows its neighbour's color fading out. */
function gradient(from: Color | undefined, to: Color | undefined, dir: "r" | "b"): NonNullable<Style["grad"]> {
  const clear = { rgb: 0, a: 0 };
  let a = from ?? clear, b = to ?? clear;
  if (a.a === 0) a = { rgb: b.rgb, a: 0 };
  else if (b.a === 0) b = { rgb: a.rgb, a: 0 };
  return { from: pack(a), to: pack(b), dir };
}

function lineHeight(lh: LineHeight, c: Computed, warnings: string[]): number {
  if ("px" in lh) return lh.px;
  if (c.fs === undefined) warnings.push("leading-* as a multiple needs a text size in the same class list; 16px is assumed.");
  return round(lh.times * (c.fs ?? 16));
}
