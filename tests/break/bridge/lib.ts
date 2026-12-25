// Talks to the real host without React. NOCHROME_HOST picks the binary (default dist/kiln/host).
import { join, resolve } from "node:path";
import { basename } from "node:path";
import { readFileSync } from "node:fs";
export const ROOT = resolve(import.meta.dir, "../../..");
export const HOST = process.env.NOCHROME_HOST ?? join(ROOT, "dist/kiln/host");
export const TMP = join(ROOT, ".cache/break");
export const rss = (pid: number) => { try { return Math.round(+/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))![1]! / 1024); } catch { return -1; } };
export const peak = (pid: number) => { try { return Math.round(+/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))![1]! / 1024); } catch { return -1; } };
export const alive = (pid: number) => { try { return !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, "utf8")); } catch { return false; } };
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const enc = new TextEncoder();
export class Host {
  events: any[] = []; seq = 0; err = "";
  proc: Bun.Subprocess<"pipe", "pipe", "pipe">;
  constructor(env: Record<string, string> = {}, hello: any = { title: "t", w: 400, h: 300 }) {
    // Every host gets its own 1 GB scope and a time limit: a runaway one dies alone.
    this.proc = Bun.spawn([join(ROOT, "scripts/cap"), "1G", "nice", "-n10", HOST], { stdin: "pipe", stdout: "pipe", stderr: "pipe", env: { ...process.env, NC_CAPPED: "", NOCHROME_HEADLESS: "1", ...env } });
    const { stdout, stderr } = this.proc;
    (async () => { let tail = ""; const d = new TextDecoder(); try { for await (const c of stdout) { const p = (tail + d.decode(c, { stream: true })).split("\n"); tail = p.pop()!; for (const l of p) { try { this.events.push(JSON.parse(l)); } catch { this.events.push({ e: "BADJSON", l }); } } } } catch {} })();
    (async () => { this.err = await new Response(stderr).text(); })();
    if (hello) this.raw(JSON.stringify({ hello }) + "\n");
  }
  /** The host itself: the wrappers above it (`timeout`) stay as its parents. */
  get pid(): number {
    let at = this.proc.pid;
    for (;;) {
      let kid = 0;
      try { kid = parseInt(readFileSync(`/proc/${at}/task/${at}/children`, "utf8")); } catch {}
      if (!kid) return at;
      at = kid;
      try { if (readFileSync(`/proc/${at}/comm`, "utf8").trim() === basename(HOST).slice(0, 15)) return at; } catch {}
    }
  }
  kill() { const it = this.pid; try { process.kill(it, 9); } catch {} if (it !== this.proc.pid) this.proc.kill(9); }
  raw(b: string | Uint8Array) { try { const r: any = this.proc.stdin.write(b); r?.catch?.(() => {}); const f: any = this.proc.stdin.flush(); f?.catch?.(() => {}); } catch {} }
  ops(ops: any[]) { this.raw(JSON.stringify({ seq: ++this.seq, ops }) + "\n"); return this.seq; }
  /** Sends an empty commit and waits until it was shown. False = dead or hung. */
  async sync(ms = 20000) {
    const s = this.ops([]); const end = Date.now() + ms;
    while (Date.now() < end) { if (this.events.some((e) => e.e === "shown" && e.seq >= s)) return true; if (this.proc.exitCode !== null || this.proc.signalCode) return false; await Bun.sleep(3); }
    return false;
  }
  errs() { return this.events.filter((e) => e.e === "err").map((e) => e.msg); }
  state() { return this.proc.signalCode ? `KILLED ${this.proc.signalCode}` : this.proc.exitCode !== null ? `exit ${this.proc.exitCode}` : "running"; }
  async quit() { try { this.proc.stdin.end(); } catch {} const r = await Promise.race([this.proc.exited, Bun.sleep(5000).then(() => "HUNG at quit")]); if (r === "HUNG at quit") this.kill(); await Bun.sleep(20); return this.proc.signalCode ?? r; }
}
