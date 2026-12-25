// Every supported utility: how a class name becomes a change to the computed values in `Computed`.
import type { Style } from "../../protocol/src/index.ts";
import { parseColor, type Color } from "./color.ts";
import { rank, type Prop } from "./order.ts";
import * as T from "./theme.ts";

type Size = { px: number } | { pct: number };
export type LineHeight = { px: number } | { times: number };
type Edges<V> = { t?: V; r?: V; b?: V; l?: V };

/** The cascade's working state for one element, close to CSS computed values. */
export interface Computed {
  display?: "block" | "flex" | "grid" | "none" | "clamp"; dir?: "row" | "col"; cols?: number;
  gap?: number; gx?: number; gy?: number;
  ai?: Style["ai"]; as?: Style["as"]; jc?: Style["jc"];
  p: Edges<number>; m: Edges<number>; inset: Edges<number>;
  grow?: boolean; shrink?: boolean; w?: Size; h?: Size;
  minw?: number; maxw?: number; minh?: number; maxh?: number; square?: boolean;
  pos?: "static" | "relative" | "absolute"; z?: number;
  // "cut" is the hidden overflow that truncate and line-clamp bring along.
  ox?: "hidden" | "visible" | "cut"; oy?: "auto" | "hidden" | "visible";
  bg?: Color; fg?: Color; bc?: Color; bw?: number; r?: number; op?: number;
  gradDir?: "r" | "b"; from?: Color; to?: Color;
  shadow?: { b: number; y: number; a: number } | null; shadowColor?: Color;
  fs?: number; textLh?: LineHeight; leading?: LineHeight; fw?: number; ff?: Style["ff"]; ta?: Style["ta"];
  track?: { em: number } | { px: number };
  fit?: "fill" | "cover" | "contain";
  ellipsis?: boolean; nowrap?: boolean; clamp?: number; upper?: boolean; tabular?: boolean;
  group?: boolean; pointer?: boolean;
  animates?: "all" | "default" | "colors" | "opacity" | "transform" | "shadow" | "none"; ms?: number;
}

export interface Rule {
  rank: number[];
  apply(c: Computed): void;
  /** Set when the class also works behind hover:, active:, focus: and group-hover:. */
  paint?: ["bg" | "fg" | "bc", Color] | ["op", number];
  /** Set when the class works behind starting:. */
  start?: ["op" | "y", number];
  /** Accepted and ignored: the host has no such behaviour, or already behaves this way. */
  noop?: boolean;
  /** Only meaningful behind starting:. */
  startOnly?: boolean;
  /** Works, but not exactly as in a browser. */
  note?: string;
}
/** A rule, or why a class with a known prefix is unsupported. */
type Result = Rule | string;
type Fn = (value: string, modifier?: string) => Result;

const rule = (props: Prop[], apply: Rule["apply"], extra?: Partial<Rule>): Rule => ({ rank: rank(props), apply, ...extra });
const noop: Rule = { rank: [], apply() {}, noop: true };

/** Exact class names. */
export const statics = new Map<string, Result>();
/** Prefixes that take a value. `slash` ones understand `/modifier`. */
export const roots = new Map<string, { fn: Fn; slash?: boolean; suggest?: () => Iterable<string> }>();

// ---- values ----------------------------------------------------------------------------------

const arbitrary = (v: string) => (v[0] === "[" && v.endsWith("]") ? v.slice(1, -1) : null);
const isInt = (v: string) => /^(0|[1-9]\d*)$/.test(v);
/** Bare numbers Tailwind accepts for spacing and opacity: multiples of 0.25. */
const quarter = (v: string) => (/^(0|[1-9]\d*)(\.\d*[1-9])?$/.test(v) && (+v * 4) % 1 === 0 ? +v : null);

const SPACING = "use steps of 0.25 (1 = 4px), px, or [Npx]";
function spacing(v: string): number | null {
  const a = arbitrary(v);
  if (a !== null) return T.length(a);
  if (v === "px") return 1;
  const n = quarter(v);
  return n === null ? null : T.round(n * T.spacingUnit);
}

function alpha(modifier: string): number | null {
  const a = arbitrary(modifier);
  if (a === null) {
    const n = quarter(modifier);
    return n === null || n > 100 ? null : n / 100;
  }
  const n = a.endsWith("%") ? +a.slice(0, -1) / 100 : +a;
  return a !== "" && n >= 0 && n <= 1 ? n : null;
}

function color(v: string, modifier?: string): Color | string {
  if (v === "current" || v === "inherit") return `${v} is not available, name the color`;
  const a = arbitrary(v);
  const c = a !== null ? parseColor(a.replaceAll("_", " ")) : T.colors.get(v);
  if (!c) return a !== null ? "arbitrary colors must be [#rrggbb] or [oklch(L_C_H)]" : "unknown color";
  if (modifier === undefined) return c;
  const m = alpha(modifier);
  return m === null ? "opacity modifiers are /0 to /100, or /[0.35]" : { rgb: c.rgb, a: c.a * m };
}

function lineHeight(v: string): LineHeight | null {
  if (v === "none") return { times: 1 };
  const named = T.leading.get(v);
  if (named !== undefined) return { times: named };
  const a = arbitrary(v);
  if (a !== null && /^(\d+\.?\d*|\.\d+)$/.test(a)) return { times: +a };
  const px = spacing(v);
  return px === null || px < 0 ? null : { px };
}

// ---- registration helpers ----------------------------------------------------------------------

const fixed = (table: Record<string, Result>) => { for (const k in table) statics.set(k, table[k]!); };
const root = (name: string, fn: Fn, opts: { slash?: boolean; suggest?: () => Iterable<string> } = {}) =>
  roots.set(name, { fn, ...opts });
/** Reasons for classes that exist in Tailwind and that people will reach for. */
const refuse = (names: string[], why: string) => { for (const n of names) statics.set(n, why); };
const refuseRoot = (names: string[], why: string) => { for (const n of names) root(n, () => why, { slash: true }); };

function paint(key: "bg" | "fg" | "bc", prop: Prop, c: Color | string): Result {
  return typeof c === "string" ? c : rule([prop], (s) => { s[key] = c; }, { paint: [key, c] });
}

type Edge = "t" | "r" | "b" | "l";
/** suffix, edges, and the longhand that decides the order. s/e are left/right: text runs LTR. */
const SIDES: [string, Edge[], string][] = [
  ["", ["t", "r", "b", "l"], ""], ["x", ["l", "r"], "-inline"], ["y", ["t", "b"], "-block"],
  ["s", ["l"], "-inline-start"], ["e", ["r"], "-inline-end"],
  ["t", ["t"], "-top"], ["r", ["r"], "-right"], ["b", ["b"], "-bottom"], ["l", ["l"], "-left"],
];

// ---- layout --------------------------------------------------------------------------------------

const display = (d: Computed["display"]) => rule(["display"], (c) => { c.display = d; });
const dir = (d: "row" | "col") => rule(["flex-direction"], (c) => { c.dir = d; });
const pos = (p: Computed["pos"]) => rule(["position"], (c) => { c.pos = p; });
fixed({
  block: display("block"), flex: display("flex"), grid: display("grid"), hidden: display("none"),
  "flex-row": dir("row"), "flex-col": dir("col"), "flex-nowrap": noop,
  "flex-1": rule(["flex"], (c) => { c.grow = true; c.shrink = true; }),
  "flex-auto": rule(["flex"], (c) => { c.grow = true; c.shrink = true; }),
  "flex-initial": rule(["flex"], (c) => { c.grow = false; c.shrink = true; }),
  "flex-none": rule(["flex"], (c) => { c.grow = false; c.shrink = false; }),
  grow: rule(["flex-grow"], (c) => { c.grow = true; }), "grow-0": rule(["flex-grow"], (c) => { c.grow = false; }),
  shrink: rule(["flex-shrink"], (c) => { c.shrink = true; }), "shrink-0": rule(["flex-shrink"], (c) => { c.shrink = false; }),
  "aspect-square": rule(["aspect-ratio"], (c) => { c.square = true; }),
  "aspect-auto": rule(["aspect-ratio"], (c) => { c.square = false; }),
  static: pos("static"), relative: pos("relative"), absolute: pos("absolute"),
});
for (const v of ["start", "center", "end", "baseline", "stretch"] as const) {
  statics.set(`items-${v}`, rule(["align-items"], (c) => { c.ai = v; }));
  statics.set(`self-${v}`, rule(["align-self"], (c) => { c.as = v; }));
}
statics.set("self-auto", rule(["align-self"], (c) => { c.as = undefined; }));
for (const v of ["start", "center", "end", "between", "around", "evenly"] as const)
  statics.set(`justify-${v}`, rule(["justify-content"], (c) => { c.jc = v; }));

root("grid-cols", (v) => isInt(v) && +v > 0 ? rule(["grid-template-columns"], (c) => { c.cols = +v; }) : "use grid-cols-1, grid-cols-2, ...");
statics.set("grid-cols-none", rule(["grid-template-columns"], (c) => { c.cols = undefined; }));

for (const [name, key, prop] of [["gap", "gap", "gap"], ["gap-x", "gx", "column-gap"], ["gap-y", "gy", "row-gap"]] as const)
  root(name, (v) => {
    const px = spacing(v);
    return px === null || px < 0 ? SPACING : rule([prop], (c) => { c[key] = px; });
  });

const AUTO = "auto margins are not available; use justify-between or a grow spacer in a row, self-center or self-end in a column";
for (const [suffix, edges, longhand] of SIDES) {
  root(`p${suffix}`, (v) => {
    const px = spacing(v);
    return px === null || px < 0 ? SPACING : rule([`padding${longhand}` as Prop], (c) => { for (const e of edges) c.p[e] = px; });
  });
  root(`m${suffix}`, (v) => {
    if (v === "auto") return AUTO;
    const px = spacing(v);
    if (px === null) return SPACING;
    return px < 0 ? "negative margins are not available" : rule([`margin${longhand}` as Prop], (c) => { for (const e of edges) c.m[e] = px; });
  });
  refuseRoot([`-m${suffix}`], "negative margins are not available");
}

const POS_PX = `offsets must be px: ${SPACING}`;
for (const [name, edges] of [["inset", ["t", "r", "b", "l"]], ["inset-x", ["l", "r"]], ["inset-y", ["t", "b"]],
  ["top", ["t"]], ["right", ["r"]], ["bottom", ["b"]], ["left", ["l"]]] as [string, Edge[]][]) {
  const prop = (name === "inset-x" ? "inset-inline" : name === "inset-y" ? "inset-block" : name) as Prop;
  const make = (sign: 1 | -1): Fn => (v) => {
    const px = v === "auto" && sign > 0 ? undefined : spacing(v);
    return px === null ? POS_PX : rule([prop], (c) => { for (const e of edges) c.inset[e] = px === undefined ? px : px * sign + 0; });
  };
  root(name, make(1));
  root(`-${name}`, make(-1));
}
const zIndex = (sign: 1 | -1): Fn => (v) => {
  const n = v === "auto" && sign > 0 ? undefined : +(arbitrary(v) ?? (isInt(v) ? v : NaN));
  return n !== undefined && !Number.isInteger(n) ? "use a whole number" : rule(["z-index"], (c) => { c.z = n === undefined ? n : n * sign + 0; });
};
root("z", zIndex(1));
root("-z", zIndex(-1));

// ---- size ----------------------------------------------------------------------------------------

const SIZING = "use steps of 0.25 (1 = 4px), px, full, a fraction, [Npx] or [N%]";
function sizeValue(v: string, modifier: string | undefined, named: boolean): Size | "auto" | string {
  if (v === "auto") return "auto";
  if (v === "full" && !modifier) return { pct: 100 };
  if (["fit", "min", "max"].includes(v)) return "content sizing is not available; in a column use self-start, in a row it is the default";
  if (v === "screen" || /^[sld]v[wh]$/.test(v)) return "viewport units are not available; use full or absolute inset-0";
  if (modifier !== undefined)
    return isInt(v) && isInt(modifier) && +modifier > 0 ? { pct: T.round((+v / +modifier) * 100) } : SIZING;
  const pct = /^\[(\d+\.?\d*|\.\d+)%\]$/.exec(v);
  if (pct) return { pct: +pct[1]! };
  const px = (named ? T.containers.get(v) : undefined) ?? spacing(v);
  return px === null || px < 0 ? SIZING : { px };
}
for (const [name, keys, props] of [["w", ["w"], ["width"]], ["h", ["h"], ["height"]], ["size", ["w", "h"], ["height", "width"]]] as [string, ("w" | "h")[], Prop[]][])
  root(name, (v, m) => {
    const s = sizeValue(v, m, name === "w");
    if (typeof s === "string" && s !== "auto") return s;
    return rule(props, (c) => { for (const k of keys) c[k] = s === "auto" ? undefined : (s as Size); });
  }, { slash: true });
for (const [name, key, prop] of [["min-w", "minw", "min-width"], ["max-w", "maxw", "max-width"], ["min-h", "minh", "min-height"], ["max-h", "maxh", "max-height"]] as const)
  root(name, (v, m) => {
    const max = name.startsWith("max");
    if (v === (max ? "none" : "auto")) return rule([prop], (c) => { c[key] = undefined; });
    const s = sizeValue(v, m, name.endsWith("w"));
    if (s === "auto") return "auto is not valid here in Tailwind either";
    if (typeof s === "string") return s;
    return "pct" in s ? "minimum and maximum sizes must be px" : rule([prop], (c) => { c[key] = s.px; });
  }, { slash: true });

// ---- overflow ------------------------------------------------------------------------------------

const SCROLL = "only vertical scrolling is available: use overflow-y-auto";
fixed({
  "overflow-hidden": rule(["overflow"], (c) => { c.ox = c.oy = "hidden"; }),
  "overflow-visible": rule(["overflow"], (c) => { c.ox = c.oy = "visible"; }),
  "overflow-y-auto": rule(["overflow-y"], (c) => { c.oy = "auto"; }),
  "overflow-auto": SCROLL, "overflow-scroll": SCROLL, "overflow-x-auto": SCROLL, "overflow-x-scroll": SCROLL,
  "overflow-y-scroll": "use overflow-y-auto",
  "overflow-clip": "use overflow-hidden", "overflow-x-hidden": "use overflow-hidden", "overflow-y-hidden": "use overflow-hidden",
});

// ---- paint ---------------------------------------------------------------------------------------

const colorNames = () => T.colors.keys();
root("bg", (v, m) => paint("bg", "background-color", color(v, m)), { slash: true, suggest: colorNames });
for (const [d, name] of [["r", "to-r"], ["b", "to-b"]] as const) {
  const set = (c: Computed) => { c.gradDir = d; };
  // The v3 name emits fewer declarations in Tailwind, so it sorts after the v4 one.
  fixed({ [`bg-linear-${name}`]: rule(["background-image", "gradient-position"], set), [`bg-gradient-${name}`]: rule(["background-image"], set) });
}
for (const p of ["bg-linear", "bg-gradient"]) root(p, () => "only bg-linear-to-r and bg-linear-to-b are available");
for (const key of ["from", "to"] as const)
  root(key, (v, m) => {
    if (/^\d+%$/.test(v)) return "gradient stop positions are not available";
    const c = color(v, m);
    return typeof c === "string" ? c : rule([`gradient-${key}`], (s) => { s[key] = c; });
  }, { slash: true, suggest: colorNames });
refuseRoot(["via"], "gradients have two stops: use from- and to-");

const ONE_SIDE = "one-sided borders are not available; use border, or a 1px child such as h-px bg-ink/10";
const borderWidth = (px: number) => rule(["border-width"], (c) => { c.bw = px; });
fixed({ border: borderWidth(1), "border-solid": noop });
root("border", (v, m) => {
  const a = arbitrary(v), px = a !== null ? T.length(a) : isInt(v) ? +v : null;
  if (px !== null && px >= 0 && !m) return borderWidth(px);
  return paint("bc", "border-color", color(v, m));
}, { slash: true, suggest: colorNames });
for (const s of ["x", "y", "s", "e", "t", "r", "b", "l"]) { refuse([`border-${s}`], ONE_SIDE); refuseRoot([`border-${s}`], ONE_SIDE); }
refuse(["border-dashed", "border-dotted", "border-double"], "only solid borders are available");

const CORNERS = "corners cannot differ; use rounded-* on the whole box, and overflow-hidden on the parent";
const radius = (px: number) => rule(["border-radius"], (c) => { c.r = px; });
fixed({ rounded: radius(4), "rounded-none": radius(0), "rounded-full": radius(9999) });
root("rounded", (v) => {
  const a = arbitrary(v), px = a !== null ? T.length(a) : T.radii.get(v);
  return px === undefined || px === null || px < 0 ? "use a radius name, full or [Npx]" : radius(px);
}, { suggest: () => T.radii.keys() });
for (const s of ["t", "r", "b", "l", "s", "e", "tl", "tr", "bl", "br", "ss", "se", "es", "ee"]) { refuse([`rounded-${s}`], CORNERS); refuseRoot([`rounded-${s}`], CORNERS); }

const shadow = (s: Computed["shadow"]) => rule(["box-shadow"], (c) => { c.shadow = s; });
fixed({ shadow: shadow(T.shadows.get("sm")!), "shadow-none": shadow(null) });
root("shadow", (v, m) => {
  const named = T.shadows.get(v);
  if (named && !m) return shadow(named);
  if (arbitrary(v) !== null && v[1] !== "#") return "arbitrary shadows are not available; use shadow-2xs to shadow-2xl";
  const c = color(v, m);
  if (typeof c === "string") return c === "unknown color" ? "use a shadow size or a color" : c;
  return rule(["shadow-color"], (s) => { s.shadowColor = c; },
    c.rgb ? { note: "shadows are always black here; only its opacity is used" } : undefined);
}, { slash: true, suggest: () => [...T.shadows.keys(), ...T.colors.keys()] });

root("opacity", (v) => {
  const n = alpha(v);
  return n === null ? "use opacity-0 to opacity-100, or [0.35]"
    : rule(["opacity"], (c) => { c.op = n; }, { paint: ["op", n], start: ["op", n] });
});

// ---- text ----------------------------------------------------------------------------------------

for (const v of ["left", "center", "right"] as const) statics.set(`text-${v}`, rule(["text-align"], (c) => { c.ta = v; }));
refuse(["text-start", "text-end", "text-justify"], "use text-left, text-center or text-right");
root("text", (v, m) => {
  const a = arbitrary(v), px = a !== null ? T.length(a) : null;
  const size = px !== null ? { px } as T.TextSize : T.textSizes.get(v);
  if (!size) {
    const c = color(v, m);
    return paint("fg", "color", c === "unknown color" ? "unknown text size or color" : c);
  }
  const lh = m !== undefined ? lineHeight(m) : size.lh !== undefined ? { times: size.lh } : undefined;
  if (lh === null) return `unknown line height /${m}`;
  // With a modifier the line height is literal; without one, `leading-*` always wins over it.
  // Both sort before `leading-*`, so one slot is enough.
  return rule(lh ? ["font-size", "line-height"] : ["font-size"], (c) => { c.fs = size.px; if (lh) c.textLh = lh; });
}, { slash: true, suggest: () => [...T.textSizes.keys(), ...T.colors.keys()] });
root("leading", (v) => {
  const lh = lineHeight(v);
  return lh ? rule(["line-height"], (c) => { c.leading = lh; }) : "use a name such as tight, a spacing step, or [1.2]";
}, { suggest: () => T.leading.keys() });
root("tracking", (v) => {
  const em = T.tracking.get(v) ?? /^\[(-?(?:\d+\.?\d*|\.\d+))em\]$/.exec(v)?.[1];
  const a = arbitrary(v), px = em === undefined && a !== null ? T.length(a) : null;
  if (em === undefined && px === null) return "use a name such as tight, or [0.02em]";
  return rule(["letter-spacing"], (c) => { c.track = em !== undefined ? { em: +em } : { px: px! }; });
}, { suggest: () => T.tracking.keys() });
root("font", (v) => {
  if (T.families.has(v)) return rule(["font-family"], (c) => { c.ff = v; });
  const a = arbitrary(v), w = T.weights.get(v) ?? (a !== null && +a >= 1 && +a <= 1000 ? +a : undefined);
  return w === undefined ? "use a weight, or a family that theme.css names with --font-*" : rule(["font-weight"], (c) => { c.fw = w; });
}, { suggest: () => [...T.families.keys(), ...T.weights.keys()] });
root("line-clamp", (v) => {
  const n = +(arbitrary(v) ?? (isInt(v) ? v : NaN));
  return Number.isInteger(n) && n > 0 ? rule(["display", "overflow"], (c) => { c.display = "clamp"; c.clamp = n; c.ox = "cut"; c.oy = "hidden"; }) : "use line-clamp-1, line-clamp-2, ...";
});
fixed({
  truncate: rule(["overflow", "text-overflow", "white-space"], (c) => { c.ox = "cut"; c.oy = "hidden"; c.ellipsis = c.nowrap = true; }),
  "whitespace-nowrap": rule(["white-space"], (c) => { c.nowrap = true; }),
  "whitespace-normal": rule(["white-space"], (c) => { c.nowrap = false; }),
  uppercase: rule(["text-transform"], (c) => { c.upper = true; }),
  "tabular-nums": rule(["font-variant-numeric"], (c) => { c.tabular = true; }),
});

// ---- interaction and motion ------------------------------------------------------------------------

const animates = (a: Computed["animates"]) => rule(["transition-property"], (c) => { c.animates = a; });
const timed = (a: Computed["animates"]) => rule(["transition-property", "transition-duration"], (c) => { c.animates = a; });
fixed({
  "cursor-pointer": rule(["cursor"], (c) => { c.pointer = true; }),
  "cursor-default": rule(["cursor"], (c) => { c.pointer = false; }),
  group: rule([], (c) => { c.group = true; }),
  "select-none": noop, "outline-none": noop, antialiased: noop,
  transition: timed("default"), "transition-all": timed("all"), "transition-colors": timed("colors"),
  "transition-opacity": timed("opacity"), "transition-transform": timed("transform"),
  "transition-shadow": timed("shadow"), "transition-none": animates("none"),
});
root("duration", (v) => {
  const m = /^\[(\d+\.?\d*|\.\d+)(ms|s)\]$/.exec(v);
  const ms = m ? +m[1]! * (m[2] === "s" ? 1000 : 1) : isInt(v) ? +v : null;
  return ms === null ? "use milliseconds, such as duration-200" : rule(["transition-duration"], (c) => { c.ms = ms; });
});
fixed({ "ease-linear": noop, "ease-in": noop, "ease-out": noop, "ease-in-out": noop, "ease-initial": noop });
root("ease", (v) => (arbitrary(v) !== null ? noop : "use ease-in, ease-out, ease-in-out or ease-linear"));
for (const sign of [1, -1] as const)
  root(sign < 0 ? "-translate-y" : "translate-y", (v) => {
    const px = spacing(v);
    return px === null ? SPACING : rule(["translate"], () => {}, { start: ["y", px * sign + 0], startOnly: true });
  });

// ---- common classes with no equivalent -------------------------------------------------------------

refuse(["inline-flex"], "use flex"); refuse(["inline-block", "inline"], "use block"); refuse(["inline-grid"], "use grid");
refuse(["fixed"], "use absolute on the outermost box"); refuse(["sticky"], "sticky positioning is not available");
refuse(["invisible"], "use opacity-0 or hidden");
refuse(["flex-wrap", "flex-wrap-reverse"], "wrapping is not available; use grid grid-cols-N");
refuse(["flex-row-reverse", "flex-col-reverse"], "reverse the children instead");
refuse(["normal-case", "lowercase", "capitalize"], "only uppercase is available");
refuse(["italic", "underline", "line-through"], "this text decoration is not available");
refuseRoot(["space-x", "space-y"], "use flex with gap-N on the parent");
refuseRoot(["divide-x", "divide-y"], "use a 1px child such as h-px bg-ink/10");
refuseRoot(["ring"], "use border"); refuse(["ring"], "use border");
refuseRoot(["translate-x", "scale", "rotate", "-rotate", "-translate-x"], "transforms are not available");
refuseRoot(["basis"], "use w-N shrink-0"); refuseRoot(["delay"], "delays are not available");
refuseRoot(["col-span", "row-span"], "grid items cannot span");
refuseRoot(["place-items"], "use items-* and justify-*");
for (const v of ["fill", "cover", "contain"] as const) statics.set(`object-${v}`, rule(["object-fit"], (c) => { c.fit = v; }));
refuseRoot(["object"], "use object-cover, object-contain or object-fill");

// ---- the documented table ----------------------------------------------------------------------------

/** [title, class names, examples (also the conformance sample), what differs from a browser] */
export const TABLE: { title: string; rows: [utilities: string, examples: string, note?: string][] }[] = [
  { title: "Layout", rows: [
    ["`block` `flex` `grid` `hidden`", "block flex grid hidden"],
    ["`flex-row` `flex-col`", "flex-row flex-col"],
    ["`flex-1` `flex-auto` `flex-initial` `flex-none`", "flex-1 flex-auto flex-initial flex-none", "`flex-1` and `flex-auto` both mean grow; there is no zero basis"],
    ["`grow` `grow-0` `shrink` `shrink-0`", "grow grow-0 shrink shrink-0"],
    ["`grid-cols-N` `grid-cols-none`", "grid-cols-2 grid-cols-3 grid-cols-12 grid-cols-none", "equal columns only"],
    ["`gap-*` `gap-x-*` `gap-y-*`", "gap-0 gap-2 gap-2.5 gap-10 gap-px gap-[7px] gap-x-0 gap-x-1 gap-x-3 gap-y-4 gap-y-[1rem]", "ignored without `flex` or `grid`, as in CSS"],
    ["`items-*`", "items-start items-center items-end items-baseline items-stretch"],
    ["`self-*`", "self-start self-center self-end self-baseline self-stretch self-auto"],
    ["`justify-*`", "justify-start justify-center justify-end justify-between justify-around justify-evenly"],
    ["`relative` `absolute` `static`", "relative absolute static"],
    ["`inset-*` `inset-x-*` `inset-y-*` `top-*` `right-*` `bottom-*` `left-*`", "inset-0 inset-3 inset-x-2 inset-y-1.5 top-1 -top-2 right-4 bottom-[13px] left-0 left-px left-auto top-[-3px]", "px only, and only with `absolute`"],
    ["`z-N`", "z-0 z-10 z-50 -z-1 z-auto z-[5]"],
    ["`overflow-hidden` `overflow-visible` `overflow-y-auto`", "overflow-hidden overflow-visible overflow-y-auto"],
  ] },
  { title: "Spacing", rows: [
    ["`p-*` `px-*` `py-*` `ps-*` `pe-*` `pt-*` `pr-*` `pb-*` `pl-*`", "p-0 p-0.5 p-4 p-10 p-px p-[3px] p-[1rem] px-2 px-6 py-1 py-3.5 ps-3 pe-5 pt-1 pt-8 pr-7 pb-2 pl-9 pl-0"],
    ["`m-*` `mx-*` `my-*` `ms-*` `me-*` `mt-*` `mr-*` `mb-*` `ml-*`", "m-0 m-2 m-12 mx-3 my-1 ms-4 me-6 mt-0.5 mt-5 mr-[9px] mb-8 ml-px", "no negative or `auto` margins"],
  ] },
  { title: "Size", rows: [
    ["`w-*` `h-*` `size-*`", "w-0 w-4 w-64 w-px w-full w-1/2 w-2/3 w-[37px] w-[50%] w-sm w-auto h-3.5 h-9 h-full h-1/3 h-[2.5rem] h-auto size-4 size-10 size-full size-[18px]"],
    ["`min-w-*` `max-w-*` `min-h-*` `max-h-*`", "min-w-0 min-w-32 min-w-xs max-w-sm max-w-3xl max-w-[420px] max-w-40 max-w-none min-h-0 min-h-10 max-h-80 max-h-[333px] max-h-none", "px only, so no `max-w-full`"],
    ["`aspect-square` `aspect-auto`", "aspect-square aspect-auto"],
  ] },
  { title: "Paint", rows: [
    ["`bg-COLOR` `bg-COLOR/N`", "bg-ink bg-paper-2 bg-clay/50 bg-black/5 bg-red-500 bg-orange-600 bg-stone-950 bg-neutral-50 bg-white/[0.35] bg-transparent bg-[#123456] bg-[#abc]/25 bg-[#11223344] bg-amber-300/12.5"],
    ["`text-COLOR`", "text-ink text-ink-2/80 text-cream text-white text-amber-400 text-[#0a0b0c]"],
    ["`border-COLOR`", "border-ink/10 border-sun border-red-700 border-transparent border-[#fedcba]", "without one, the border takes the text color of the same class list"],
    ["`bg-linear-to-r` `bg-linear-to-b` with `from-COLOR` `to-COLOR`", "bg-linear-to-r bg-linear-to-b bg-gradient-to-r from-clay from-ember/60 from-transparent to-oxblood to-black/0 to-stone-200", "two stops; the host blends in sRGB, browsers in OKLab"],
    ["`border` `border-N` `border-solid`", "border border-0 border-2 border-4 border-[3px] border-solid", "all four sides together"],
    ["`rounded` `rounded-*`", "rounded rounded-none rounded-xs rounded-sm rounded-md rounded-lg rounded-xl rounded-2xl rounded-3xl rounded-4xl rounded-full rounded-[7px]", "all four corners together"],
    ["`shadow` `shadow-*` `shadow-COLOR/N`", "shadow shadow-2xs shadow-xs shadow-sm shadow-md shadow-lg shadow-xl shadow-2xl shadow-none shadow-black/30", "first layer only, no spread, always black"],
    ["`opacity-N`", "opacity-0 opacity-50 opacity-100 opacity-[0.35] opacity-2.5"],
  ] },
  { title: "Text", rows: [
    ["`text-xs` to `text-9xl`, `text-[Npx]`, `text-SIZE/LEADING`", "text-xs text-sm text-base text-lg text-xl text-2xl text-3xl text-4xl text-5xl text-6xl text-7xl text-8xl text-9xl text-[13px] text-[0.8rem] text-sm/6 text-lg/tight text-xl/none text-[11px]/[1.2] text-[15px]/[21px]", "`text-[Npx]` alone assumes the page default line height of 1.5"],
    ["`leading-*`", "leading-none leading-tight leading-snug leading-normal leading-relaxed leading-loose leading-6 leading-[1.2] leading-[19px]"],
    ["`tracking-*`", "tracking-tighter tracking-tight tracking-normal tracking-wide tracking-wider tracking-widest tracking-[0.2em] tracking-[-0.03em] tracking-[1px]"],
    ["`font-normal` to `font-black`", "font-normal font-medium font-semibold font-bold font-extrabold font-black"],
    ["`font-sans` `font-display`", "font-sans font-display"],
    ["`text-left` `text-center` `text-right`", "text-left text-center text-right"],
    ["`truncate` `whitespace-nowrap` `whitespace-normal`", "truncate whitespace-nowrap whitespace-normal", "`whitespace-nowrap` shows an ellipsis when the text does not fit"],
    ["`line-clamp-N`", "line-clamp-1 line-clamp-2 line-clamp-3", "no effect together with `block`, `flex` or `grid`, as in CSS"],
    ["`uppercase` `tabular-nums`", "uppercase tabular-nums"],
  ] },
  { title: "Interaction and motion", rows: [
    ["`group`", "group"],
    ["`cursor-pointer` `cursor-default`", "cursor-pointer cursor-default"],
    ["`transition` `transition-*`", "transition transition-all transition-colors transition-opacity transition-transform transition-shadow transition-none", "the host springs every property that can animate, whichever is named"],
    ["`duration-N`", "duration-0 duration-75 duration-300 duration-[250ms] duration-[0.4s]"],
    ["`ease-*`", "ease-linear ease-in ease-out ease-in-out ease-[cubic-bezier(0,0,1,1)]", "accepted, no effect: motion is a spring"],
    ["`select-none` `flex-nowrap` `outline-none` `antialiased`", "select-none flex-nowrap outline-none antialiased", "accepted, no effect"],
  ] },
  { title: "Variants", rows: [
    ["`hover:` `active:` `focus:` `focus-visible:` `group-hover:`", "hover:bg-paper-2 hover:text-clay hover:border-ink/40 hover:opacity-80 active:bg-clay-2 active:opacity-100 focus:border-sun focus-visible:border-clay focus:bg-white group-hover:opacity-100 group-hover:text-ink", "colors and opacity only; `focus:` and `focus-visible:` are the same state"],
    ["`starting:opacity-N` `starting:translate-y-N`", "starting:opacity-0 starting:translate-y-2 starting:-translate-y-4 starting:translate-y-[6px]", "needs a transition that covers the property, as in CSS"],
  ] },
];
