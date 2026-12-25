export interface Logger {
  warn(msg: string): void;
  error(msg: string, err?: unknown): void;
}

export const consoleLogger: Logger = {
  warn: (msg) => console.warn(`[redcell] ${msg}`),
  error: (msg, err) => (err === undefined ? console.error(`[redcell] ${msg}`) : console.error(`[redcell] ${msg}`, err)),
};

/** Set by the dev server: the source position of a JSX element from the error React made there. */
let locate: ((made: Error) => string | undefined) | undefined;
export const setLocator = (fn: typeof locate) => { locate = fn; };

interface Fiber { return?: Fiber | null; type?: unknown; _debugOwner?: Fiber | null; _debugStack?: Error }
/** Where an element was written: `Row, src/Row.tsx:12:5` in dev, the component at best elsewhere. */
export function placeOf(fiber: unknown): string {
  let f = fiber as Fiber | null | undefined;
  const at = f?._debugStack && locate?.(f._debugStack);
  for (f = f?._debugOwner ?? f?.return; f; f = f.return) {
    const t = f.type as { displayName?: string; name?: string } | string | null | undefined;
    const name = typeof t === "function" ? (t as { displayName?: string; name?: string }).displayName ?? (t as { name?: string }).name : undefined;
    if (name) return at ? `${name}, ${at}` : name;
  }
  return at ?? "";
}

/** Wraps a logger so that each distinct message key is reported once. */
export class OnceLogger implements Logger {
  #seen = new Set<string>();
  /** The element being worked on; its place goes into the warnings about it. */
  fiber: unknown;
  constructor(private readonly base: Logger) {}
  warn(msg: string) { this.base.warn(msg); }
  error(msg: string, err?: unknown) { this.base.error(msg, err); }
  once(key: string, msg: string) {
    if (this.#seen.has(key)) return;
    this.#seen.add(key);
    const at = this.fiber && placeOf(this.fiber);
    this.base.warn(at ? `${msg}  (${at})` : msg);
  }
}
