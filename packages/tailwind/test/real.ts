// Real Tailwind 4.3.5 as the reference: compiles classes, runs the CSS cascade over the rules, and
// reads off the facts a `Style` also expresses. Shares no code with src/ on purpose.
import { readFileSync } from "node:fs";
import type { Style } from "@redcell/protocol";
import { compile } from "tailwindcss";

type Decl = [prop: string, value: string];
interface Sheet { rules: { cls: string; state: string; decls: Decl[] }[]; vars: Map<string, string> }

export async function compileReal(classes: Iterable<string>): Promise<Sheet> {
  const pkg = `${import.meta.dir}/../node_modules/tailwindcss`;
  const tokens = readFileSync(`${import.meta.dir}/../../../apps/player/theme.css`, "utf8");
  const compiler = await compile(`@import "tailwindcss/theme.css" layer(theme);\n@import "tailwindcss/utilities.css" layer(utilities);\n${tokens}`, {
    base: pkg,
    loadStylesheet: async (id: string) => ({ path: id, base: pkg, content: readFileSync(id.replace("tailwindcss", pkg), "utf8") }),
  });
  const sheet: Sheet = { rules: [], vars: new Map() };
  walk(compiler.build([...classes]), [], sheet);
  return sheet;
}

/** Minimal nested-CSS reader for Tailwind's own output. */
function walk(css: string, context: string[], sheet: Sheet): void {
  let start = 0;
  const decls: Decl[] = [];
  const top = context.findLast((c) => !c.startsWith("@"));
  let rule: Sheet["rules"][number] | undefined;
  if (top && top !== ":root, :host") {
    const names = [...top.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1]!.replace(/\\(.)/g, "$1"));
    const cls = names.at(-1);
    if (cls) sheet.rules.push((rule = { cls, state: stateOf(context), decls }));
  }
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "\\") { i++; continue; }
    if (ch === "/" && css[i + 1] === "*") { i = css.indexOf("*/", i) + 1; start = i + 1; continue; }
    if (ch === ";") {
      const text = css.slice(start, i), colon = text.indexOf(":");
      if (colon > 0 && !text.trim().startsWith("@")) decls.push([text.slice(0, colon).trim(), text.slice(colon + 1).trim()]);
      start = i + 1;
    } else if (ch === "{") {
      let depth = 1, j = i + 1;
      for (; depth; j++) { if (css[j] === "\\") j++; else if (css[j] === "{") depth++; else if (css[j] === "}") depth--; }
      const head = css.slice(start, i).trim();
      if (!/^@(property|keyframes|layer properties)/.test(head)) walk(css.slice(i + 1, j - 1), [...context, head], sheet);
      i = j - 1; start = j;
    }
  }
  if (top === ":root, :host") for (const [k, v] of decls) sheet.vars.set(k, v);
  if (rule && !decls.length) sheet.rules.splice(sheet.rules.indexOf(rule), 1);
}

function stateOf(context: string[]): string {
  const all = context.join(" ");
  if (all.includes("@starting-style")) return "start";
  if (all.includes(".group)")) return "ghover";
  return all.includes(":hover") ? "hover" : all.includes(":focus-visible") || all.includes(":focus") ? "focus" : all.includes(":active") ? "active" : "";
}

// ---- values ------------------------------------------------------------------------------------------

const INITIAL: Record<string, string> = { "--tw-gradient-from": "#0000", "--tw-gradient-to": "#0000", "--tw-gradient-from-position": "0%", "--tw-gradient-to-position": "100%", "--tw-shadow-alpha": "100%", "--tw-translate-x": "0", "--tw-translate-y": "0" };

function substitute(value: string, css: Map<string, string>, vars: Map<string, string>): string | null {
  for (let guard = 0; guard < 50; guard++) {
    const at = value.lastIndexOf("var(");
    if (at < 0) return value;
    let depth = 1, j = at + 4;
    for (; depth; j++) { if (value[j] === "(") depth++; else if (value[j] === ")") depth--; }
    const inner = value.slice(at + 4, j - 1), comma = inner.indexOf(",");
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    const got = css.get(name) ?? INITIAL[name] ?? vars.get(name) ?? (comma < 0 ? null : inner.slice(comma + 1).trim());
    if (got === null) return null;
    value = value.slice(0, at) + got + value.slice(j);
  }
  throw new Error(`cyclic: ${value}`);
}

const r3 = (n: number) => Math.round(n * 1e3) / 1e3 + 0;
const r4 = (n: number) => Math.round(n * 1e4) / 1e4 + 0;

/** px, percent or a bare number, with calc() worked out. */
function measure(value: string): { px?: number; pct?: number; n?: number } {
  const text = value.replaceAll("calc", "").replaceAll("infinity", "1e9");
  const unit = /\d(rem|px)/.test(text) ? "px" : /\d%/.test(text) ? "pct" : "n";
  const sum = text.replace(/([\d.]+)rem/g, "($1*16)").replace(/(\d)(px|%)/g, "$1");
  if (!/^[\d.\s()+*/e-]+$/.test(sum)) throw new Error(`cannot measure ${value}`);
  return { [unit]: r4(Math.min(9999, Number(new Function(`return ${sum}`)()))) };
}

/** Two ambers and two yellows lie outside sRGB. Bun.color reduces their chroma; browsers clip channels. */
const CLIPPED: Record<number, number> = { 0xfcbb00: 0xffb900, 0xf99c00: 0xfe9a00, 0xfac800: 0xfdc700, 0xedb200: 0xf0b100 };

function color(value: string): { rgb: number; a: number } {
  const mix = /^color-mix\(in oklab, (.+) ([\d.]+)%, transparent\)$/.exec(value);
  if (mix) { const c = color(mix[1]!); return { rgb: c.rgb, a: (c.a * +mix[2]!) / 100 }; }
  if (value === "transparent") return { rgb: 0, a: 0 };
  const black = /^rgb\(0 0 0 \/ ([\d.]+)\)$/.exec(value);
  if (black) return { rgb: 0, a: +black[1]! };
  const c = Bun.color(value, "{rgba}");
  if (!c) throw new Error(`cannot read color ${value}`);
  const rgb = c.r * 65536 + c.g * 256 + c.b;
  return { rgb: CLIPPED[rgb] ?? rgb, a: c.a };
}
const packed = (c: { rgb: number; a: number }) => c.rgb.toString(16).padStart(6, "0") + "/" + Math.round(c.a * 255);

// ---- facts ---------------------------------------------------------------------------------------------

export type Facts = Record<string, unknown>;
const EDGES = { "": ["top", "right", "bottom", "left"], "-inline": ["left", "right"], "-block": ["top", "bottom"], "-inline-start": ["left"], "-inline-end": ["right"] } as const;

type Rule = Sheet["rules"][number];
const indexes = new WeakMap<Sheet, Map<string, [at: number, rule: Rule][]>>();
/** The rules for these classes, in the order of the stylesheet. */
function rulesOf(sheet: Sheet, has: Set<string>): Rule[] {
  let index = indexes.get(sheet);
  if (!index) {
    indexes.set(sheet, (index = new Map()));
    sheet.rules.forEach((r, i) => { const l = index!.get(r.cls); if (l) l.push([i, r]); else index!.set(r.cls, [[i, r]]); });
  }
  return [...has].flatMap((c) => index.get(c) ?? []).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

export function realFacts(sheet: Sheet, list: string): Facts {
  const has = new Set(list.split(/\s+/));
  const states: Record<string, Map<string, string>> = {};
  for (const rule of rulesOf(sheet, has)) {
    const css = (states[rule.state] ??= new Map());
    for (const [prop, value] of rule.decls) {
      const box = /^(padding|margin|inset)(|-inline|-block|-inline-start|-inline-end)$/.exec(prop);
      if (box) for (const e of EDGES[box[2] as keyof typeof EDGES]) css.set(box[1] === "inset" ? e : `${box[1]}-${e}`, value);
      else if (prop === "gap") { css.set("row-gap", value); css.set("column-gap", value); }
      else if (prop === "overflow") { css.set("overflow-x", value); css.set("overflow-y", value); }
      else if (prop === "flex") {
        css.set("flex-grow", { "1": "1", auto: "1", none: "0", "0 auto": "0" }[value]!);
        css.set("flex-shrink", value === "none" ? "0" : "1");
      } else css.set(prop, value);
    }
  }
  const css = states[""] ?? new Map<string, string>();
  const get = (p: string, from = css) => { const v = from.get(p); return v === undefined ? undefined : substitute(v, from, sheet.vars) ?? undefined; };
  const px = (p: string) => { const v = get(p); return v === undefined || v === "auto" || v === "none" ? undefined : measure(v); };
  const paint = (p: string, from = css) => { const v = get(p, from); return v === undefined ? undefined : packed(color(v)); };

  const f: Facts = {};
  const display = get("display"), inner = display === "flex" || display === "grid";
  f.display = display === "flex" ? (get("flex-direction") === "column" ? "col" : "row") : display === "grid" || display === "none" ? display : undefined;
  if (display === "grid") { const m = /^repeat\((\d+), minmax\(0, 1fr\)\)$/.exec(get("grid-template-columns") ?? ""); f.cols = m ? +m[1]! : undefined; }
  if (inner) {
    f.gaps = [px("column-gap")?.px ?? 0, px("row-gap")?.px ?? 0].join();
    f.ai = get("align-items")?.replace("flex-", ""); f.jc = get("justify-content")?.replace("flex-", "").replace("space-", "");
  }
  const self = get("align-self"); f.as = self === "auto" ? undefined : self?.replace("flex-", "");
  for (const box of ["padding", "margin"]) f[box] = EDGES[""].map((e) => px(`${box}-${e}`)?.px ?? 0).join();
  f.grow = get("flex-grow") === "1"; f.shrink = get("flex-shrink") !== "0";
  for (const p of ["width", "height", "min-width", "max-width", "min-height", "max-height"]) { const m = px(p); f[p] = m && (m.pct !== undefined ? `${r3(m.pct)}%` : m.px ?? m.n); }
  f.square = get("aspect-ratio") === "1 / 1";
  const pos = get("position"); f.pos = pos === "static" ? undefined : pos;
  if (pos === "absolute") for (const e of EDGES[""]) f[e] = px(e)?.px;
  const z = px("z-index"); f.z = z?.n;
  // truncate and line-clamp carry their own overflow; `ov` stands for overflow-hidden alone.
  const lastOverflow = rulesOf(sheet, has).filter((r) => r.state === "" && r.decls.some(([p]) => p === "overflow")).at(-1);
  f.hidden = lastOverflow?.cls === "overflow-hidden"; f.scroll = get("overflow-y") === "auto";
  const bg = paint("background-color"); f.bg = bg?.endsWith("/0") ? undefined : bg;
  const color_ = paint("color"); f.fg = color_;
  if (get("background-image")) {
    const from = color(get("--tw-gradient-from") ?? "#0000"), to = color(get("--tw-gradient-to") ?? "#0000");
    // Premultiplied blending: a clear stop has no color of its own.
    if (from.a === 0) from.rgb = to.rgb; else if (to.a === 0) to.rgb = from.rgb;
    f.grad = `${get("--tw-gradient-position")!.replace(" in oklab", "")} ${packed(from)} ${packed(to)}`;
  }
  const bw = px("border-width"); f.bw = bw?.px ?? 0;
  f.bc = paint("border-color") ?? (f.bw ? color_ : undefined);
  f.r = (({ px, n }) => px ?? n ?? 0)(px("border-radius") ?? {});
  const op = px("opacity"); f.op = op ? r4(op.pct !== undefined ? op.pct / 100 : op.n!) : 1;
  const shadow = get("--tw-shadow");
  if (shadow) {
    const m = /^0 (\d+)px(?: (\d+)px)?(?: -?\d+(?:px)?)? (rgb\([^)]*\)|color-mix\(.*?transparent\)|#\w+|transparent)(?:,|$)/.exec(shadow.replace(/color-mix\(in oklab, (color-mix\([^()]*\)|[^,()]+) 100%, transparent\)/g, "$1"));
    if (m) { const a = color(m[3]!).a; if (a > 0) f.shadow = `${m[1]} ${m[2] ?? 0} ${r3(a)}`; }
    else if (shadow !== "0 0 #0000") throw new Error(`cannot read shadow ${shadow}`);
  }
  const fs = px("font-size")?.px; f.fs = fs;
  const lh = px("line-height"); f.lh = lh && (lh.px ?? `x${r3(evalNumber(get("line-height")!))}`);
  f.fit = get("object-fit") === "fill" ? undefined : get("object-fit");
  f.fw = px("font-weight")?.n;
  const ff = css.get("font-family"); f.ff = ff && /--font-(\w+)/.exec(ff)![1];
  f.ta = get("text-align");
  f.trunc = get("white-space") === "nowrap";
  f.clamp = display === "-webkit-box" ? +get("-webkit-line-clamp")! : undefined;
  f.tab = get("font-variant-numeric")?.includes("tabular-nums") ?? false;
  const ls = get("letter-spacing"); f.ls = /\dem$/.test(ls ?? "") ? +ls!.slice(0, -2) : ls && `${measure(ls).px ?? 0}px`;
  f.up = get("text-transform") === "uppercase"; f.pointer = get("cursor") === "pointer";
  const time = get("transition-duration"); f.tr = get("transition-property") === "none" || !time ? 0 : parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
  for (const s of ["ghover", "hover", "focus", "active"]) {
    const from = states[s];
    if (!from) continue;
    const o = from.get("opacity");
    f[s] = [paint("background-color", from), paint("color", from), paint("border-color", from), o && r4(parseFloat(o) / (o.endsWith("%") ? 100 : 1))].join();
  }
  const start = states.start, named = get("transition-property"), moves = (p: string) => !!f.tr && (named === undefined || named === "all" || named.includes(p));
  if (start) {
    const o = moves("opacity") ? start.get("opacity") : undefined, y = moves("translate") ? get("--tw-translate-y", start) : undefined;
    if (o !== undefined || y !== undefined) f.start = [o && parseFloat(o) / 100, y && measure(y).px].join();
  }
  return tidy(f);
}

const evalNumber = (v: string) => Number(new Function(`return ${v.replaceAll("calc", "")}`)());
const tidy = (f: Facts): Facts => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));

export function styleFacts(s: Style): Facts {
  const hex = (c: number | undefined) => (c === undefined ? undefined : packed({ rgb: Math.floor(c / 256), a: (c % 256) / 255 }));
  const f: Facts = {
    display: s.hide ? "none" : s.d, cols: s.cols, as: s.as, padding: (s.p ?? [0, 0, 0, 0]).join(), margin: (s.m ?? [0, 0, 0, 0]).join(),
    grow: s.grow === 1, shrink: s.shrink !== 0,
    width: s.wp !== undefined ? `${r3(s.wp)}%` : s.w, height: s.hp !== undefined ? `${r3(s.hp)}%` : s.h,
    "min-width": s.minw, "max-width": s.maxw, "min-height": s.minh, "max-height": s.maxh, square: s.sq === 1,
    pos: s.abs ? "absolute" : s.rel ? "relative" : undefined, top: s.t, right: s.r_, bottom: s.b, left: s.l, z: s.z,
    hidden: s.ov === "hidden", scroll: s.sy === 1, bg: hex(s.bg), fg: hex(s.fg), bw: s.bw ?? 0, bc: hex(s.bc), r: s.r ?? 0, op: s.op ?? 1,
    grad: s.grad && `to ${{ r: "right", b: "bottom" }[s.grad.dir]} ${hex(s.grad.from)} ${hex(s.grad.to)}`,
    shadow: s.sh && `${s.sh.y} ${s.sh.b} ${r3(s.sh.a)}`, fs: s.fs, lh: s.lh ?? (s.lr && `x${r3(s.lr)}`), fit: s.fit, fw: s.fw, ff: s.ff, ta: s.ta,
    trunc: s.trunc === 1, clamp: s.clamp, tab: s.tab === 1, ls: s.lsp !== undefined ? `${s.lsp}px` : s.ls === undefined ? undefined : r3(s.ls), up: s.up === 1, pointer: s.cur === "pointer", tr: s.tr ?? 0,
    start: s.start && [s.start.op, s.start.y].join(),
  };
  if (s.d) { f.gaps = [s.gx ?? s.gap ?? 0, s.gy ?? s.gap ?? 0].join(); f.ai = s.ai; f.jc = s.jc; }
  for (const k of ["ghover", "hover", "focus", "active"] as const) { const p = s[k]; if (p) f[k] = [hex(p.bg), hex(p.fg), hex(p.bc), p.op].join(); }
  return tidy(f);
}
