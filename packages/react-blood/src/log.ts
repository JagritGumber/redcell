export interface Logger {
  warn(msg: string): void;
  error(msg: string, err?: unknown): void;
}

export const consoleLogger: Logger = {
  warn: (msg) => console.warn(`[react-blood] ${msg}`),
  error: (msg, err) => (err === undefined ? console.error(`[react-blood] ${msg}`) : console.error(`[react-blood] ${msg}`, err)),
};

/** Wraps a logger so that each distinct message key is reported once. */
export class OnceLogger implements Logger {
  #seen = new Set<string>();
  constructor(private readonly base: Logger) {}
  warn(msg: string) { this.base.warn(msg); }
  error(msg: string, err?: unknown) { this.base.error(msg, err); }
  once(key: string, msg: string) {
    if (this.#seen.has(key)) return;
    this.#seen.add(key);
    this.base.warn(msg);
  }
}
