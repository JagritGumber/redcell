// Single hostile inputs, each against a fresh host.  bun tests/break/bridge/cases.ts [filter]
import { mkdirSync, rmSync } from "node:fs";
import { Host, TMP, enc, peak, rss } from "./lib.ts";
const nest = (n: number, tag = "box", p: any = {}) => { const o: any[] = []; for (let i = 1; i <= n; i++) o.push(["n", i, tag, p], ["a", i - 1, i]); return o; };
const cases: Record<string, (h: Host) => any> = {
  "lone surrogate in text": (h) => h.ops([["n", 1, "box", {}], ["a", 0, 1], ["t", 2, "Hi \ud83d"], ["a", 1, 2]]),
  "lone surrogate in label": (h) => h.ops([["n", 1, "box", { label: "x\ud83d" }], ["a", 0, 1]]),
  "NUL and controls": (h) => h.ops([["t", 1, "a\u0000b\u0007\r\n\t\u2028\u200d"], ["a", 0, 1]]),
  "NaN as null in style": (h) => h.ops([["s", 1, { w: NaN, h: 10 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1]]),
  "null props wp": (h) => h.ops([["n", 1, "box", { wp: NaN, s: null }], ["a", 0, 1]]),
  "fractional style numbers": (h) => h.ops([["s", 1, { fw: 450.5, clamp: 1.5, cols: 2.5 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1]]),
  "nest 100": (h) => h.ops(nest(100)),
  "nest 500": (h) => h.ops(nest(500)),
  "nest 1000": (h) => h.ops(nest(1000)),
  "nest 3000": (h) => h.ops(nest(3000)),
  "nest 10000": (h) => h.ops(nest(10000)),
  "nest 60000": (h) => h.ops(nest(60000)),
  "nest scrollers 300": (h) => h.ops([["s", 1, { sy: 1, p: [1, 1, 1, 1] }], ...nest(300, "box", { s: 1 })]),
  "json depth 100000": (h) => h.raw(`{"seq":1,"ops":${"[".repeat(1e5)}${"]".repeat(1e5)}}\n`),
  "json obj depth 1e6": (h) => h.raw(`{"a":`.repeat(1e6) + "\n"),
  "huge sizes": (h) => h.ops([["s", 1, { w: 1e300, h: 1e300, p: [1e9, 1e9, 1e9, 1e9], m: [-1e9, -1e9, -1e9, -1e9], gap: 1e9, r: 1e30, bw: 1e30, fs: 1e30, lh: 1e30, bg: 0xff00ffff, sh: { b: 1e30, y: 1e30, a: 1e30 } }], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["t", 2, "hello"], ["a", 1, 2]]),
  "huge font": (h) => h.ops([["s", 1, { fs: 5000 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["t", 2, "hello W"], ["a", 1, 2]]),
  "zero font": (h) => h.ops([["s", 1, { fs: 0, lh: 0 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["t", 2, "hello W"], ["a", 1, 2]]),
  "cols 0": (h) => h.ops([["s", 1, { d: "grid", cols: 0 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["t", 2, "x"], ["a", 1, 2]]),
  "cols 4e9": (h) => h.ops([["s", 1, { d: "grid", cols: 4294967295 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["n", 2, "box", {}], ["a", 1, 2]]),
  "cols 100000": (h) => h.ops([["s", 1, { d: "grid", cols: 100000, gap: 1 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["n", 2, "box", {}], ["a", 1, 2], ["n", 3, "box", {}], ["a", 1, 3]]),
  "clamp 4e9 fw 4e9 z 1e9": (h) => h.ops([["s", 1, { clamp: 4294967295, fw: 4294967295, z: 1e30, abs: 1 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["t", 2, "x y z"], ["a", 1, 2]]),
  "blur 1000": (h) => h.ops([["s", 1, { sh: { b: 100000, y: 1, a: 1 }, w: 50, h: 50 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1]]),
  "tr huge": (h) => h.ops([["s", 1, { tr: 1e30, w: 50, h: 50, start: { op: -5, y: 1e30 } }], ["n", 1, "box", { s: 1, k: "a" }], ["a", 0, 1]]),
  "op out of range": (h) => h.ops([["s", 1, { op: -1e30, bg: 1 }], ["n", 1, "box", { s: 1 }], ["a", 0, 1]]),
  "wp 1e30": (h) => h.ops([["n", 1, "box", { wp: 1e30, hp: 1e30 }], ["a", 0, 1], ["t", 2, "x"], ["a", 1, 2]]),
  "bad svg": (h) => h.ops([["n", 1, "svg", { svg: "<svg" }], ["n", 2, "svg", { svg: "<svg width='1e9' height='1e9' viewBox='0 0 0 0'><path d='M0 0 L1e99 nan'/></svg>" }], ["a", 0, 1], ["a", 0, 2]]),
  "svg bomb": (h) => h.ops([["s", 1, { w: 100, h: 100 }], ["n", 1, "svg", { s: 1, svg: `<svg viewBox="0 0 24 24">${"<g>".repeat(50000)}${"</g>".repeat(50000)}</svg>` }], ["a", 0, 1]]),
  "svg huge box": (h) => h.ops([["s", 1, { w: 1e6, h: 1e6 }], ["n", 1, "svg", { s: 1, svg: `<svg viewBox="0 0 24 24"><path d="M0 0L24 24L0 24Z"/></svg>` }], ["a", 0, 1]]),
  "img directory, dev zero, missing": (h) => h.ops([["s", 1, { w: 10, h: 10 }], ...["/", "/dev/zero", "/nope", "", "/proc/self/mem", "/etc/passwd"].flatMap((src, i) => [["n", i + 1, "img", { src, s: 1 }], ["a", 0, i + 1]])]),
  "img fifo": (h) => { mkdirSync(TMP, { recursive: true }); rmSync(`${TMP}/fifo`, { force: true }); Bun.spawnSync(["mkfifo", `${TMP}/fifo`]); h.ops([["s", 1, { w: 10, h: 10 }], ["n", 1, "img", { s: 1, src: `${TMP}/fifo` }], ["a", 0, 1]]); },
  "img file of 65 MB": (h) => { mkdirSync(TMP, { recursive: true }); Bun.spawnSync(["truncate", "-s", "65M", `${TMP}/big.jpg`]); h.ops([["s", 1, { w: 10, h: 10 }], ["n", 1, "img", { s: 1, src: `${TMP}/big.jpg` }], ["a", 0, 1]]); },
  "2 GB with no newline": async (h) => { const mb = new Uint8Array(1 << 20).fill(122); for (let i = 0; i < 2048; i++) { h.proc.stdin.write(mb); await h.proc.stdin.flush(); } h.raw("\n"); },
  "300000 nodes": (h) => { for (let c = 0; c < 30; c++) { const o: any[] = [["n", 1e6 + c, "box", {}]]; for (let i = 0; i < 1e4; i++) o.push(["n", c * 1e4 + i + 1, "box", {}]); h.ops(o); } },
  "100000 styles": (h) => h.ops(Array.from({ length: 1e5 }, (_, i) => ["s", i + 1, { w: i }])),
  "200 MB of text in 40 leaves": async (h) => { const t = "word ".repeat(1e6); for (let i = 1; i <= 40; i++) { h.ops([["t", i, t]]); await Bun.sleep(20); } },
  "All the visible text": (h) => { for (let i = 1; i <= 9; i++) h.ops([["t", i, "word ".repeat(2e5)], ["a", 0, i]]); },
  "All the visible short rows": (h) => { for (let c = 0; c < 9; c++) { const o: any[] = []; for (let i = 0; i < 1e4; i++) { const n = c * 2e4 + 2 * i + 1; o.push(["n", n, "box", {}], ["t", n + 1, "some words and more ".repeat(5)], ["a", n, n + 1], ["a", 0, n]); } h.ops(o); } },
  "10 MB text": (h) => h.ops([["t", 1, "word ".repeat(2e6)], ["a", 0, 1]]),
  "10 MB unbroken text": (h) => h.ops([["t", 1, "x".repeat(1e7)], ["a", 0, 1]]),
  "1 MB input value": (h) => h.ops([["n", 1, "input", { val: "x".repeat(1e6) }], ["a", 0, 1]]),
  "1 MB label+k": (h) => h.ops([["n", 1, "button", { label: "x".repeat(1e6), k: "k".repeat(1e6), on: 4294967295 }], ["a", 0, 1]]),
  "10 MB of garbage in one line": (h) => h.raw("z".repeat(1e7) + "\n"),
  "50 MB with no newline": (h) => { for (let i = 0; i < 50; i++) h.raw("z".repeat(1e6)); h.raw("\n"); },
  "broken utf8 in text": (h) => h.raw(new Uint8Array([...enc.encode(`{"seq":1,"ops":[["t",1,"a`), 0xff, 0xc0, 0x80, 0xed, 0xa0, 0x80, ...enc.encode(`b"],["a",0,1]]}\n`)])),
  "10000 tiny commits in one write": (h) => { let s = JSON.stringify({ seq: 1, ops: [["t", 1, "0"], ["a", 0, 1]] }) + "\n"; for (let i = 2; i <= 10000; i++) s += JSON.stringify({ seq: i, ops: [["t", 1, String(i)]] }) + "\n"; h.seq = 10000; h.raw(s); },
  "100000 blank lines": (h) => h.raw("\n".repeat(1e5)),
  "100000 bad ops in 1 line": (h) => h.ops(Array.from({ length: 1e5 }, (_, i) => ["r", i, i + 1])),
  "20000 bad lines": (h) => h.raw("nope\n".repeat(20000)),
  "self, cycle, double remove, root": (h) => h.ops([["n", 1, "box", {}], ["a", 0, 1], ["n", 2, "box", {}], ["a", 1, 2], ["a", 2, 1], ["a", 1, 1], ["a", 1, 0], ["r", 0, 0], ["i", 0, 1, 1], ["i", 0, 1, 2], ["r", 0, 1], ["r", 0, 1], ["r", 1, 2], ["focus", 2], ["p", 2, {}], ["p", 0, {}]]),
  "kids of input, img, svg, text": (h) => h.ops([["n", 1, "input", {}], ["n", 2, "img", {}], ["n", 3, "svg", {}], ["t", 4, ""], ["a", 0, 1], ["a", 0, 2], ["a", 0, 3], ["a", 0, 4], ["n", 5, "box", {}], ["n", 6, "box", {}], ["n", 7, "box", {}], ["n", 8, "box", {}], ["a", 1, 5], ["a", 2, 6], ["a", 3, 7], ["a", 4, 8], ["t", 4, "now text"]]),
  "focus then remove at once": (h) => { h.ops([["n", 1, "input", {}], ["a", 0, 1], ["focus", 1], ["r", 0, 1]]); h.ops([["n", 2, "input", { dis: 1 }], ["a", 0, 2], ["focus", 2]]); h.ops([["r", 0, 2]]); },
  "2nd hello": (h) => h.raw(`{"hello":{"title":"again","w":1,"h":1}}\n`),
  "seq weird": (h) => h.raw(`{"seq":-1,"ops":[]}\n{"seq":18446744073709551615,"ops":[]}\n{"seq":1e400,"ops":[]}\n{"seq":1.5,"ops":[]}\n{"ops":[],"seq":3,"seq":4}\n`),
  "20000 flat rows": (h) => { const o: any[] = []; for (let i = 0; i < 20000; i++) o.push(["n", 2 * i + 1, "box", {}], ["t", 2 * i + 2, "row " + i], ["a", 2 * i + 1, 2 * i + 2], ["a", 0, 2 * i + 1]); h.ops(o); },
};
const pick = process.argv[2];
let failed = 0;
for (const [name, run] of Object.entries(cases)) {
  if (pick && !name.includes(pick)) continue;
  const h = new Host(); await h.sync(); const pid = h.pid, r0 = rss(pid);
  const t = performance.now(); await run(h);
  if (name === "seq weird") h.seq = 10;
  let top = 0; const w = setInterval(() => { top = Math.max(top, peak(pid)); }, 25); const ok = await h.sync(25000); clearInterval(w); const ms = performance.now() - t; const r1 = rss(pid);
  const st = h.state(); const q = ok ? await h.quit() : (h.kill(), "-");
  const e = h.errs(); if (!ok || q !== 0) failed++;
  console.log(`${ok && q === 0 ? "ok  " : "FAIL"} ${name}: ${ms.toFixed(0)} ms, ${r0}->${r1} MB (peak ${Math.max(top, peak(pid))}), ${ok ? "" : st === "running" ? "HUNG (25 s)" : st} quit=${q}${e.length ? ` errs=${e.length} ${JSON.stringify(e.slice(0, 3)).slice(0, 260)}` : ""}${h.err.trim() ? ` stderr=${JSON.stringify(h.err.trim().slice(0, 300))}` : ""}`);
}
for (const f of ["fifo", "big.jpg"]) rmSync(`${TMP}/${f}`, { force: true });
console.log(`${failed} failed`); process.exit(failed ? 1 : 0);
