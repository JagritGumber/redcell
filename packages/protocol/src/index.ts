// The wire contract between React (Bun) and the Blood host. See docs/CONTRACT.md.
export type NodeTag = "box" | "text" | "button" | "input" | "img" | "svg";
export type Rgba = number; // 0xRRGGBBAA, unsigned

export interface StatePaint { bg?: Rgba; fg?: Rgba; bc?: Rgba; op?: number }

export interface Style {
  d?: "row" | "col" | "grid"; cols?: number; gap?: number; gx?: number; gy?: number;
  ai?: "start" | "center" | "end" | "baseline" | "stretch";
  as?: "start" | "center" | "end" | "baseline" | "stretch";
  jc?: "start" | "center" | "end" | "between" | "around" | "evenly";
  p?: [number, number, number, number]; m?: [number, number, number, number];
  grow?: 1; shrink?: 0 | 1; hide?: 1;
  w?: number; h?: number; wp?: number; hp?: number;
  minw?: number; maxw?: number; minh?: number; maxh?: number; sq?: 1;
  rel?: 1; abs?: 1; t?: number; r_?: number; b?: number; l?: number; z?: number;
  ov?: "hidden"; sy?: 1; /** object-fit; stretched without it */ fit?: "cover" | "contain";
  bg?: Rgba; fg?: Rgba; grad?: { from: Rgba; to: Rgba; dir: "r" | "b" };
  bw?: number; bc?: Rgba; r?: number; op?: number; sh?: { b: number; y: number; a: number };
  fs?: number; /** Line height in px, or as a multiple of the size. */ lh?: number; lr?: number; fw?: number; /** A `face` of `hello.fonts`. */ ff?: string; ta?: "left" | "center" | "right";
  trunc?: 1; clamp?: number; tab?: 1; /** Letter spacing in em, or in px. */ ls?: number; lsp?: number; up?: 1;
  hover?: StatePaint; active?: StatePaint; focus?: StatePaint; ghover?: StatePaint; group?: 1; cur?: "pointer";
  tr?: number; start?: { op?: number; y?: number };
}

export const On = { click: 1, pointer: 2, change: 4, submit: 8, focus: 16, key: 32, dbl: 64 } as const;

export interface Props {
  s?: number; on?: number; src?: string; svg?: string; val?: string; ph?: string;
  /** The `n` of the last `change` seen when `val` was written; the host ignores a `val` older than its last edit. Absent = 0. */
  ve?: number; label?: string;
  dis?: 1; /** an inline element without a display class */ il?: 1; k?: string; wp?: number; hp?: number;
}

export type Op =
  | ["n", number, NodeTag, Props] | ["p", number, Props] | ["t", number, string]
  | ["a", number, number] | ["i", number, number, number] | ["r", number, number]
  | ["s", number, Style] | ["title", string] | ["focus", number] | ["fonts", Font[]]
  /** Asks for a `boxes` event once this commit is shown. For tests. */
  | ["boxes"] | ["quit"];

/** A font file, or installed families separated by commas, for the weights from `weight` to `to`. */
export interface Font { face: string; path: string; weight: number; to?: number }

export interface Hello {
  title: string; w: number; h: number; minW?: number; minH?: number; bg?: Rgba;
  fonts?: Font[];
}
export type ToHost = { hello: Hello } | { seq: number; ops: Op[] };

export interface Mods { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean }
export type FromHost =
  | { e: "ready"; w: number; h: number; scale: number }
  | { e: "click" | "dbl" | "submit" | "focus" | "blur"; id: number }
  | { e: "ptr"; id: number; ph: "down" | "move" | "up" | "cancel"; x: number; y: number; w: number; h: number }
  | { e: "change"; id: number; v: string; n?: number }
  | { e: "key"; key: string; mods?: Mods }
  | { e: "resize"; w: number; h: number }
  | { e: "shown"; seq: number; t: number }
  | { e: "boxes"; b: [id: number, x: number, y: number, w: number, h: number][] }
  | { e: "err"; msg: string }
  | { e: "closed" };

export const encode = (m: ToHost | FromHost): string => JSON.stringify(m) + "\n";

/** Splits a byte stream into JSON lines; keeps the unfinished tail between calls. */
export class LineDecoder<T> {
  #dec = new TextDecoder(); #tail = "";
  push(chunk: Uint8Array): T[] {
    const parts = (this.#tail + this.#dec.decode(chunk, { stream: true })).split("\n");
    this.#tail = parts.pop()!;
    return parts.filter(Boolean).map((l) => JSON.parse(l) as T);
  }
}
