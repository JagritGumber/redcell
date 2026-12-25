// Random UI work against the real host for SECS seconds, watching the memory of both processes.
//   NC_TIMEOUT=330 bun tests/break/bridge/churn.tsx        fails if either grows by more than 25 MB after a third of the time
//   STYLES=1 ...  gives every commit a new pixel width, to see what never-ending styles cost
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import { createRoot, flushSync, SpawnTransport } from "../../../packages/react-blood/src/index.ts";
import { HOST, rng, ROOT, rss } from "./lib.ts";
const SECS = +(process.env.SECS ?? 240), r = rng(11), N = (n: number) => Math.floor(r() * n);
process.env.NOCHROME_HEADLESS = "1";
const t = new SpawnTransport([HOST]);
let errors = 0;
process.on("exit", (c) => console.log("bun exits", c));
const root = createRoot({ transport: t, w: 800, h: 600, logger: { warn: () => {}, error: (m) => { if (errors++ < 5) console.error(m); } } });
root.host.onMessage((m) => { if (m.e === "closed" || m.e === "err") console.log("host says", JSON.stringify(m)); });
root.onClose((i) => { console.log("onClose", i, "after", commits, "commits, queued", t.queued); });
const covers = join(ROOT, "assets/covers"), pics = readdirSync(covers).filter((f) => /\.(png|jpe?g|webp)$/.test(f)).map((f) => join(covers, f));
const cls = ["flex gap-2 p-2", "p-4 bg-black rounded-lg", "text-sm font-bold hover:bg-white transition-colors duration-200", "grid grid-cols-3 gap-4", "relative overflow-hidden h-20", "flex-1 truncate"];
function Row({ id, v }: { id: number; v: number }) {
  const [n, set] = useState(0), ref = useRef<any>(null);
  useEffect(() => { if (v % 4 === 0) set(v); if (v % 31 === 0) ref.current?.focus(); }, [v]);
  return <li className={cls[(id + v) % cls.length]} data-shared={`r${id}`} style={process.env.STYLES ? { width: made++ / 7 } : { width: `${v % 100}%` }}>
    {v % 3 ? <img src={pics[v % pics.length]} className="w-10 h-10" /> : <svg viewBox="0 0 24 24" className="w-6 h-6"><path d={`M0 0L${v % 24} 24`} stroke="currentColor" /></svg>}
    <span>{`row ${id} é👍 ${v} `}{n}</span>{v % 5 === 0 && <input ref={ref} value={`v${v}`} onChange={() => {}} />}<button onClick={() => {}}>{"b" + n}</button>
  </li>;
}
let made = 0, next = 0, rows = Array.from({ length: 40 }, () => ({ id: next++, v: 0 }));
const start = Date.now(), log: { s: number; bun: number; host: number }[] = [];
let commits = 0, mark = 0;
while (Date.now() - start < SECS * 1000) {
  const w = N(10);
  if (w < 3) rows = rows.map((x) => (N(6) ? x : { ...x, v: N(1000) }));
  else if (w < 5) rows = rows.toSpliced(N(rows.length), N(4), ...Array.from({ length: N(4) }, () => ({ id: next++, v: N(1000) })));
  else if (w < 7) rows = [...rows].sort(() => r() - 0.5);
  else if (w === 7 && !N(20)) rows = [];
  if (rows.length < 20) rows = [...rows, ...Array.from({ length: 30 }, () => ({ id: next++, v: N(1000) }))];
  if (rows.length > 80) rows = rows.slice(20);
  flushSync(() => root.render(<ul className="overflow-y-auto h-full">{rows.map((x) => <Row key={x.id} {...x} />)}</ul>)); commits++;
  await Bun.sleep(4);
  while (t.queued > 1e6) await Bun.sleep(5);
  if (root.host.closed) { console.log("HOST DIED"); await Bun.sleep(500); process.exit(1); }
  if (Date.now() - start > mark * 1000) { mark += SECS / 12; const m = { s: Math.round((Date.now() - start) / 1000), bun: rss(process.pid), host: rss(t.pid!) }; log.push(m); console.log(JSON.stringify(m), commits, "commits, lag", root.stats.lastSeq - root.stats.shownSeq, "styles", made); }
}
const third = log[4]!, last = log.at(-1)!, bad = last.bun - third.bun > 25 || last.host - third.host > 25 || errors > 0;
console.log(bad ? "FAIL" : "ok", { errors });
root.unmount(); await Bun.sleep(300); process.exit(bad ? 1 : 0);
