import type { FromHost } from "../../protocol/src/index.ts";

/**
 * Bytes to JSON values, one per line. Unlike the plain decoder in the protocol package, one bad line
 * is reported and skipped instead of throwing away its neighbours.
 */
export class LineReader {
  #dec = new TextDecoder();
  #tail = "";
  constructor(private readonly onValue: (v: unknown) => void, private readonly onBad: (line: string) => void) {}

  push(chunk: Uint8Array) {
    const parts = (this.#tail + this.#dec.decode(chunk, { stream: true })).split("\n");
    this.#tail = parts.pop()!;
    for (const line of parts) this.#line(line);
  }

  /** The stream ended; a last line without a newline is still a line. */
  end() {
    const line = this.#tail + this.#dec.decode();
    this.#tail = "";
    this.#line(line);
  }

  #line(line: string) {
    if (!line.trim()) return;
    let v: unknown;
    try { v = JSON.parse(line); } catch { this.onBad(line); return; }
    this.onValue(v);
  }
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const PHASES = new Set(["down", "move", "up", "cancel"]);

/** Checks the shape of a host message; null if it is not one we know. */
export function parseMessage(v: unknown): FromHost | null {
  if (typeof v !== "object" || v === null) return null;
  const m = v as Record<string, unknown>;
  switch (m.e) {
    case "ready": return num(m.w) && num(m.h) && num(m.scale) ? (v as FromHost) : null;
    case "resize": return num(m.w) && num(m.h) ? (v as FromHost) : null;
    case "click": case "dbl": case "submit": case "focus": case "blur": return num(m.id) ? (v as FromHost) : null;
    case "ptr":
      return num(m.id) && PHASES.has(m.ph as string) && num(m.x) && num(m.y) && num(m.w) && num(m.h) ? (v as FromHost) : null;
    case "change": return num(m.id) && typeof m.v === "string" && (m.n === undefined || num(m.n)) ? (v as FromHost) : null;
    case "key": return typeof m.key === "string" ? (v as FromHost) : null;
    case "boxes": return Array.isArray(m.b) ? (v as FromHost) : null;
    case "shown": return num(m.seq) && num(m.t) ? (v as FromHost) : null;
    case "err": return typeof m.msg === "string" ? (v as FromHost) : null;
    case "closed": return v as FromHost;
    default: return null;
  }
}
