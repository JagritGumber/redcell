import type { Op, Rgba, Style } from "../../protocol/src/index.ts";
import type { OnceLogger } from "./log.ts";

export type ClassResolver = (className: string) => { style: Style; warnings: string[] };
export type InlineStyle = Record<string, unknown>;

const NAMED: Record<string, Rgba> = { transparent: 0, white: 0xffffffff, black: 0x000000ff };

/** A CSS color to 0xRRGGBBAA; hex, rgb()/rgba() and a few names. */
export function parseColor(v: unknown): Rgba | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim().toLowerCase();
  if (s in NAMED) return NAMED[s];
  const hex = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    if (full.length === 6) return parseInt(full + "ff", 16);
    return full.length === 8 ? parseInt(full, 16) : undefined;
  }
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(s);
  if (!m) return undefined;
  const byte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const a = m[4] === undefined ? 1 : +m[4] / (m[5] ? 100 : 1);
  return ((byte(+m[1]!) << 24) | (byte(+m[2]!) << 16) | (byte(+m[3]!) << 8) | byte(a * 255)) >>> 0;
}

/** A length as `{px}` or `{pct}`. */
export function parseLength(v: unknown): { px?: number; pct?: number } | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? { px: v } : undefined;
  if (typeof v !== "string") return undefined;
  const m = /^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)(px|rem|%)?\s*$/i.exec(v);
  if (!m) return undefined;
  const n = +m[1]!;
  if (m[2] === "%") return { pct: n };
  if (m[2] === "rem") return { px: n * 16 };
  return m[2] || n === 0 ? { px: n } : undefined;
}

const PX: Record<string, keyof Style> = {
  width: "w", height: "h", minWidth: "minw", maxWidth: "maxw", minHeight: "minh", maxHeight: "maxh",
  top: "t", right: "r_", bottom: "b", left: "l", borderRadius: "r", borderWidth: "bw", fontSize: "fs", gap: "gap",
};
const COLOR: Record<string, keyof Style> = { color: "fg", backgroundColor: "bg", background: "bg", borderColor: "bc" };
const percent = (n: number) => Math.round(Math.max(0, Math.min(100, n)) * 1000) / 1000;

export interface Inline { style: Style; wp?: number; hp?: number }

/** The part of `style={{...}}` the wire can carry. Percent sizes are per node, the rest is a style. */
export function readInline(css: InlineStyle, log: OnceLogger): Inline {
  const style: Record<string, unknown> = {};
  const out: Inline = { style: style as Style };
  for (const name in css) {
    const v = css[name];
    if (v == null || v === "" || typeof v === "boolean") continue;
    if (name in PX) {
      const len = parseLength(v);
      if (len?.pct !== undefined && name === "width") { out.wp = percent(len.pct); continue; }
      if (len?.pct !== undefined && name === "height") { out.hp = percent(len.pct); continue; }
      if (len?.px !== undefined) { style[PX[name]!] = len.px; continue; }
    } else if (name in COLOR) {
      const c = parseColor(v);
      if (c !== undefined) { style[COLOR[name]!] = c; continue; }
    } else if (name === "opacity" && Number.isFinite(Number(v))) { style.op = Math.max(0, Math.min(1, Number(v))); continue; }
    else if (name === "zIndex" && Number.isFinite(Number(v))) { style.z = Number(v); continue; }
    else if (name === "display" && v === "none") { style.hide = 1; continue; }
    log.once(`inline:${name}`, `style={{ ${name}: ${JSON.stringify(v)} }} is not supported here; it is ignored`);
  }
  return out;
}

const MANY = 1000;
/** Ids given out before the unused ones are taken back. The host holds 65,536. */
const SWEEP = 4096;

/**
 * Gives every distinct (class list, inline px style, hidden) a style id and sends each once. Pixel values
 * that change with every render make a new style each time, so ids nobody uses any more are given out again.
 */
export class StyleTable {
  #classes = new Map<string, Style>();
  #ids = new Map<string, number>();
  #free: number[] = [];
  #last = 0;
  #sweepAt = SWEEP;
  constructor(private readonly resolve: ClassResolver, private readonly log: OnceLogger, private readonly emit: (op: Op) => void) {}

  /** `size` is the width/height attribute of img and svg: it applies unless a class or style sets that axis. */
  id(className: string, inline: Style | undefined, size: { w?: number; h?: number } | undefined, hidden: boolean): number | undefined {
    const cls = className.trim().replace(/\s+/g, " ");
    const inlineKey = inline && Object.keys(inline).length ? JSON.stringify(inline) : "";
    const sizeKey = size && (size.w !== undefined || size.h !== undefined) ? `${size.w}x${size.h}` : "";
    if (!cls && !inlineKey && !sizeKey && !hidden) return undefined;
    const key = `${cls}|${inlineKey}|${sizeKey}|${hidden ? 1 : 0}`;
    const known = this.#ids.get(key);
    if (known) return known;

    const style: Style = { ...this.#class(cls) };
    if (sizeKey) {
      if (size!.w !== undefined && style.w === undefined && style.wp === undefined) style.w = size!.w;
      if (size!.h !== undefined && style.h === undefined && style.hp === undefined) style.h = size!.h;
    }
    if (inlineKey) {
      if (inline!.w !== undefined) delete style.wp;
      if (inline!.h !== undefined) delete style.hp;
      if (inline!.gap !== undefined) { delete style.gx; delete style.gy; }
      if (inline!.bg !== undefined) delete style.grad;
      Object.assign(style, inline);
    }
    if (hidden) style.hide = 1;
    const sid = this.#free.pop() ?? ++this.#last;
    this.#ids.set(key, sid);
    if (sid === MANY) this.log.warn(`${MANY} distinct styles so far. Pixel values in style={{}} that change often should be percentages.`);
    this.emit(["s", sid, style]);
    return sid;
  }

  get full() { return this.#ids.size >= this.#sweepAt; }

  /** Takes back every id not in `used`. Only right after a commit was sent, when no node waits for one. */
  sweep(used: Set<number>) {
    for (const [key, sid] of this.#ids) if (!used.has(sid)) { this.#ids.delete(key); this.#free.push(sid); }
    this.#classes.clear();
    this.#sweepAt = Math.max(SWEEP, this.#ids.size * 2);
  }

  #class(cls: string): Style {
    if (!cls) return {};
    let style = this.#classes.get(cls);
    if (!style) {
      try {
        const r = this.resolve(cls);
        style = r.style;
        for (const w of r.warnings) this.log.once(`class:${w}`, w);
      } catch (err) {
        this.log.error(`could not resolve className "${cls}"`, err);
        style = {};
      }
      this.#classes.set(cls, style);
    }
    return style;
  }
}

// An import, not require(): Bun's require() does not load the `type: "text"` import inside that package.
// A failure is kept and reported on first use, so that roots with their own resolver do not need it.
const tailwind: { resolve?: ClassResolver; error?: unknown } = await import("../../tailwind/src/index.ts").then(
  (m) => ({ resolve: m.resolve as ClassResolver }),
  (error: unknown) => ({ error }),
);

/** The resolver of `packages/tailwind`. */
export function defaultClassNames(log: OnceLogger): ClassResolver {
  return tailwind.resolve ?? (() => {
    log.once("tailwind", `packages/tailwind could not be loaded, so className has no effect: ${tailwind.error}`);
    return { style: {}, warnings: [] };
  });
}
