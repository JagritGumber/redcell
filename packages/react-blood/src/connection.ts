import { encode, type FromHost, type Hello, type Op } from "../../protocol/src/index.ts";
import { LineReader, parseMessage } from "./lines.ts";
import type { OnceLogger } from "./log.ts";
import type { Transport } from "./transport.ts";

export interface Stats {
  /** Lines of ops sent, i.e. commits that changed something. */
  commits: number;
  ops: number;
  /** Characters sent. */
  sent: number;
  events: number;
  /** Lines from the host that were not valid messages. */
  malformed: number;
  /** Commits dropped because the host was gone. */
  dropped: number;
  lastSeq: number;
  shownSeq: number;
  /** CLOCK_MONOTONIC ns of the last `shown`, as reported by the host. */
  shownAt: number;
  /** Time from sending the newest shown commit to hearing back that it was shown (Bun's own clock). */
  roundTripMs: number;
}

const SLOW_HOST = 64 * 1024 * 1024;

export class HostConnection {
  readonly stats: Stats = {
    commits: 0, ops: 0, sent: 0, events: 0, malformed: 0, dropped: 0, lastSeq: 0, shownSeq: 0, shownAt: 0, roundTripMs: 0,
  };
  /** Window size, known after `ready`. */
  size = { w: 0, h: 0, scale: 1 };
  /** Resolves with the window size when the window exists; rejects if the host dies first. */
  readonly ready: Promise<{ w: number; h: number; scale: number }>;
  closed = false;
  #quitting = false;
  #settle!: { ok(): void; fail(e: Error): void };
  #listeners = new Set<(m: FromHost) => void>();
  #sentAt = new Map<number, number>();
  #badLogged = 0;
  #onExit: (code: number | null, reason: string, asked: boolean) => void = () => {};

  constructor(readonly transport: Transport, private readonly log: OnceLogger) {
    this.ready = new Promise((ok, fail) => { this.#settle = { ok: () => ok(this.size), fail }; });
    this.ready.catch(() => {}); // callers who do not care must not see an unhandled rejection
  }

  start(hello: Hello, onEvent: (m: FromHost) => void, onExit: (code: number | null, reason: string, asked: boolean) => void) {
    this.#onExit = onExit;
    const reader = new LineReader((v) => this.#receive(v, onEvent), (line) => this.#bad(line));
    this.transport.start({
      data: (chunk) => reader.push(chunk),
      exit: (code, reason) => { reader.end(); this.#end(code, reason); },
    });
    this.#write(encode({ hello }));
  }

  get nextSeq() { return this.stats.lastSeq + 1; }

  /** Sends one atomic batch. Safe at any time; after close it only counts. */
  sendOps(ops: Op[]) {
    if (this.closed || this.#quitting) { this.stats.dropped++; return; }
    const seq = ++this.stats.lastSeq;
    this.stats.commits++;
    this.stats.ops += ops.length;
    this.#sentAt.set(seq, performance.now());
    if (this.#sentAt.size > 1000) this.#sentAt.delete(this.#sentAt.keys().next().value!);
    this.#write(encode({ seq, ops }));
  }

  setTitle(title: string) { this.sendOps([["title", title]]); }

  /** Every valid host message, after React has handled it. Returns the unsubscribe function. */
  onMessage(fn: (m: FromHost) => void) {
    this.#listeners.add(fn);
    return () => { this.#listeners.delete(fn); };
  }

  /** Asks the window to close and shuts the pipe. */
  quit() {
    if (this.closed || this.#quitting) return;
    this.sendOps([["quit"]]);
    this.#quitting = true;
    this.transport.close();
  }

  #write(line: string) {
    this.stats.sent += line.length;
    this.transport.send(line);
    if (this.transport.queued > SLOW_HOST) this.log.once("slow", "the host is not reading: over 64 MB of updates are waiting");
  }

  #bad(line: string) {
    this.stats.malformed++;
    if (this.#badLogged++ < 5) this.log.warn(`ignored a malformed line from the host: ${line.slice(0, 200)}`);
  }

  #receive(v: unknown, onEvent: (m: FromHost) => void) {
    const m = parseMessage(v);
    if (!m) { this.#bad(JSON.stringify(v)); return; }
    this.stats.events++;
    if (m.e === "ready") { this.size = { w: m.w, h: m.h, scale: m.scale }; this.#settle.ok(); }
    else if (m.e === "resize") this.size = { ...this.size, w: m.w, h: m.h };
    else if (m.e === "err") this.log.error(`host: ${m.msg}`);
    else if (m.e === "shown") this.#shown(m.seq, m.t);
    try { onEvent(m); } catch (err) { this.log.error(`failed to handle "${m.e}"`, err); }
    for (const fn of [...this.#listeners]) {
      try { fn(m); } catch (err) { this.log.error("a host message listener threw", err); }
    }
  }

  #shown(seq: number, t: number) {
    this.stats.shownSeq = Math.max(this.stats.shownSeq, seq);
    this.stats.shownAt = t;
    const at = this.#sentAt.get(seq);
    if (at !== undefined) this.stats.roundTripMs = performance.now() - at;
    for (const s of this.#sentAt.keys()) { if (s > seq) break; this.#sentAt.delete(s); }
  }

  #end(code: number | null, reason: string) {
    if (this.closed) return;
    this.closed = true;
    this.#settle.fail(new Error(`the host ended before its window was ready (${reason})`));
    this.#onExit(code, reason, this.#quitting);
  }
}
