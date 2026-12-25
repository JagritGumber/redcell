// The same random React program in react-dom and in react-blood: same tree, same order of effects,
// refs, renders and handlers. Seeds are fixed; SEEDS=n and STEPS=n widen the search.
import { expect, test } from "bun:test";
import { rng } from "./lib.ts";
import { DNode, fire, installDom } from "./mini-dom.ts";
const doc = installDom();
const React = await import("react");
const DOM = await import("react-dom");
const { createRoot: domRoot } = await import("react-dom/client");
const { FakeHost } = await import("../../../packages/react-blood/src/fake-host.ts");
const { createRoot, flushSync } = await import("../../../packages/react-blood/src/index.ts");
const { Component, createContext, Fragment, memo, StrictMode, Suspense, use, useContext, useEffect, useInsertionEffect, useLayoutEffect, useState } = React;

type Kind = "div" | "text" | "num" | "frag" | "comp" | "memo" | "ctx" | "susp" | "wait" | "catch" | "boom" | "none" | "btn";
interface D { id: number; keyed: boolean; kind: Kind; v: number; kids: D[] }
type Log = string[];
const Env = createContext<Log>([]);
const Ctx = createContext(0);
const never = new Promise<number>(() => {});

const key = (d: D) => (d.keyed ? { key: `k${d.id}` } : {});
const el = (type: any, props: any, d: D, keyed = true) => React.createElement(type, { ...props, ...(keyed ? key(d) : {}) }, ...d.kids.map((k) => show(k)));
const show = (d: D): any => {
  switch (d.kind) {
    case "text": return `t${d.v}`;
    case "num": return d.v % 3 ? d.v : d.v % 2 ? "" : 0;
    case "none": return d.v % 2 ? null : false;
    case "div": return el(Div, { d }, d);
    case "frag": return el(Fragment, {}, d);
    case "ctx": return el(Ctx.Provider, { value: d.v }, d);
    case "susp": return React.createElement(Suspense, { ...key(d), fallback: React.createElement(Leaf, { n: `fallback${d.id}` }) }, ...d.kids.map(show));
    case "catch": return React.createElement(Catch, { ...key(d), v: d.v }, ...d.kids.map(show));
    default: return React.createElement({ comp: Comp, memo: Memo, wait: Wait, boom: Boom, btn: Btn }[d.kind] as any, { ...key(d), d });
  }
};
function useLog(n: string) {
  const log = useContext(Env);
  log.push(`render ${n}`);
  useInsertionEffect(() => { log.push(`ins+ ${n}`); return () => { log.push(`ins- ${n}`); }; });
  useLayoutEffect(() => { log.push(`lay+ ${n}`); return () => { log.push(`lay- ${n}`); }; });
  useEffect(() => { log.push(`eff+ ${n}`); return () => { log.push(`eff- ${n}`); }; });
  return log;
}
function Div({ d, children }: any) {
  const log = useLog(`div${d.id}`);
  return <div ref={(e: any) => { log.push(`ref ${d.id} ${e ? e.tagName : null}`); return d.v % 2 ? () => { log.push(`unref ${d.id}`); } : undefined; }}>{children}</div>;
}
function Leaf({ n }: { n: string }) { useLog(n); return <p>{n}</p>; }
function Comp({ d }: { d: D }) {
  const c = useContext(Ctx);
  const [s, set] = useState(0);
  const log = useLog(`comp${d.id}/${c}/${s}`);
  useLayoutEffect(() => { if (d.v % 5 === 0) set(d.v); }, [d.v]);
  useEffect(() => { if (d.v % 7 === 0) set((x) => x + 1); return () => { log.push(`gone ${d.id}`); }; }, [d.v]);
  return <>{`c${c}`}{s}{d.kids.map(show)}</>;
}
const Memo = memo(Comp, (a, b) => JSON.stringify(a.d) === JSON.stringify(b.d));
function Wait({ d }: { d: D }) { useLog(`wait${d.id}`); if (d.v % 2) use(never); return <span>{`w${d.id}`}{d.kids.map(show)}</span>; }
function Boom({ d }: { d: D }) { useLog(`boom${d.id}`); if (d.v % 2) throw new Error(`boom${d.id}`); return <span>{`b${d.id}`}</span>; }
class Catch extends Component<{ v: number; children?: any }, { e?: Error; v?: number }> {
  static contextType = Env;
  state: { e?: Error; v?: number } = {};
  static getDerivedStateFromError(e: Error) { return { e }; }
  static getDerivedStateFromProps(p: { v: number }, s: { v?: number }) { return p.v !== s.v ? { v: p.v, e: undefined } : null; }
  componentDidCatch(e: Error) { (this.context as Log).push(`caught ${e.message}`); }
  componentDidMount() { (this.context as Log).push("cdm"); }
  componentWillUnmount() { (this.context as Log).push("cwu"); }
  render() { return this.state.e ? <i>{this.state.e.message}</i> : this.props.children; }
}
function Btn({ d }: { d: D }) {
  const [n, set] = useState(0);
  const log = useLog(`btn${d.id}/${n}`);
  const on = (what: string) => (e: any) => {
    log.push(`${what} ${d.id} ${e.currentTarget.tagName} ${e.target.tagName}`);
    set((x) => x + 1); set((x) => x + 1);
    if (d.v % 4 === 0) e.stopPropagation();
  };
  return <div onClick={on("bubble")} onClickCapture={on("capture")}><button id={`b${d.id}`} onClick={on("click")}>{n}{d.v % 3 === 0 && <b>x</b>}tail</button></div>;
}

let ids = 0;
const KINDS: Kind[] = ["div", "div", "text", "text", "num", "frag", "comp", "comp", "memo", "ctx", "susp", "wait", "catch", "boom", "none", "btn"];
function make(r: () => number, depth: number, safe: boolean, held = false): D {
  let kind = KINDS[Math.floor(r() * KINDS.length)]!;
  if (kind === "boom" && !safe) kind = "div";
  // Suspending the whole root is left out: what still commits then depends on how long lanes have waited.
  if (kind === "wait" && !held) kind = "susp";
  const leaf = ["text", "num", "none", "btn", "boom"].includes(kind);
  const n = leaf || depth > 4 ? 0 : Math.floor(r() * 5);
  return { id: ++ids, keyed: r() < 0.6, kind, v: Math.floor(r() * 12), kids: Array.from({ length: n }, () => make(r, depth + 1, safe || kind === "catch", held || kind === "susp")) };
}
function mutate(d: D, r: () => number, depth: number, safe: boolean, held = false): D {
  const wait = held || d.kind === "susp";
  const inner = safe || d.kind === "catch";
  let kids = d.kids.map((k) => (r() < 0.5 ? mutate(k, r, depth + 1, inner, wait) : k));
  if (d.kids.length || d.kind === "div") {
    const w = r();
    if (w < 0.15) kids.splice(Math.floor(r() * (kids.length + 1)), 0, make(r, depth + 1, inner, wait));
    else if (w < 0.3) kids.splice(Math.floor(r() * kids.length), 1);
    else if (w < 0.45) kids = kids.map((k) => [r(), k] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    else if (w < 0.5) kids.reverse();
  }
  return { ...d, v: r() < 0.3 ? Math.floor(r() * 12) : d.v, kids };
}
type Shape = string | [string, Shape[]] ;
const merge = (list: Shape[]) => { const out: Shape[] = []; for (const s of list) if (s !== "") { if (typeof s === "string" && typeof out.at(-1) === "string") out[out.length - 1] += s; else out.push(s); } return out; };
const domShape = (n: DNode): Shape[] => merge(n.childNodes.filter((c) => c.nodeType !== 8).map((c): Shape => (c.nodeType === 3 ? c.nodeValue! : c.style.display === "none" ? "" : [c.nodeName === "BUTTON" ? "button" : "box", domShape(c)])));
const fakeShape = (h: InstanceType<typeof FakeHost>, n = h.root): Shape[] => merge(n.kids.map((c): Shape => (c.tag === "#text" ? c.text : (h.styles.get(c.props.s ?? -1) as any)?.hide ? "" : [c.tag, fakeShape(h, c)])));
const buttons = (d: D): number[] => [...(d.kind === "btn" ? [d.id] : []), ...d.kids.flatMap(buttons)];
const waits = (d: D): boolean => d.kind === "wait" || d.kids.some(waits);
const findDom = (n: DNode, id: string): DNode | undefined => { for (const c of n.childNodes) { const f = c.attrs.id === id ? c : findDom(c, id); if (f) return f; } };

interface Side { render(x: any, sync: boolean): void; shape(): Shape[]; click(id: string): boolean; unmount(): void; end(): void }
function dom(log: Log): Side {
  const box = doc.createElement("div"); doc.body.appendChild(box);
  const root = domRoot(box, { onCaughtError() {}, onUncaughtError(e: unknown) { log.push(`uncaught ${e}`); }, onRecoverableError() {} });
  return {
    render: (x, sync) => { if (sync) DOM.flushSync(() => root.render(x)); else root.render(x); },
    shape: () => domShape(box), unmount: () => root.unmount(), end: () => expect(box.childNodes.length).toBe(0),
    click(id) { const n = findDom(box, id); if (n) fire(n, "click"); return !!n; },
  };
}
function blood(log: Log): Side {
  const fake = new FakeHost();
  const logger = { warn() {}, error(m: string, e?: unknown) { if (m.startsWith("uncaught")) log.push(`uncaught ${e}`); } };
  const root = createRoot({ transport: fake, classNames: () => ({ style: {}, warnings: [] }), logger, errorNotice: false });
  return {
    render: (x, sync) => { if (sync) flushSync(() => root.render(x)); else root.render(x); },
    shape: () => (fake.check(), fakeShape(fake)), unmount: () => root.unmount(), end: () => expect(fake.nodes.size).toBe(0),
    click(id) { const n = fake.find((x) => x.props.k === id); if (n) fake.click(n); return !!n; },
  };
}

/** One renderer at a time: React keeps a context's value per primary renderer, and both are primary. */
async function run(seed: number, steps: number, open: (log: Log) => Side) {
  const r = rng(seed); ids = 0;
  const strict = seed % 3 === 0, sync = seed % 2 === 0;
  let d: D = { id: 0, keyed: false, kind: "div", v: 0, kids: Array.from({ length: 4 }, () => make(r, 1, false)) };
  const log: Log = [], out: unknown[] = [];
  const side = open(log);
  /** Until it has been quiet for a while. */
  const settle = async (at: string) => {
    for (let same = 0, n = -1; same < 3; n = log.length) { await new Promise((ok) => setTimeout(ok, 0)); same = log.length === n ? same + 1 : 0; }
    // React prepares the siblings of something suspended when it has time, so those renders are not in step.
    out.push({ at: `seed ${seed} ${at}`, tree: side.shape(), log: waits(d) ? log.filter((l) => !l.startsWith("render")) : [...log] });
    log.length = 0;
  };
  for (let i = 0; i < steps; i++) {
    if (i) d = mutate(d, r, 0, false);
    const x = <Env.Provider value={log}><Ctx.Provider value={-1}>{show(d)}</Ctx.Provider></Env.Provider>;
    side.render(strict ? <StrictMode>{x}</StrictMode> : x, sync);
    await settle(`step ${i}`);
    const all = buttons(d);
    if (!all.length || r() > 0.6) continue;
    const id = `b${all[Math.floor(r() * all.length)]}`;
    out.push(side.click(id));
    await settle(`step ${i} click ${id}`);
  }
  side.unmount();
  await settle("unmount");
  side.end();
  return out;
}
const SEEDS = +(process.env.SEEDS ?? 60), STEPS = +(process.env.STEPS ?? 12), FROM = +(process.env.FROM ?? 1);
const quiet = console.error; console.error = () => {};
test(`${SEEDS} random programs behave as in react-dom`, async () => { for (let s = FROM; s < FROM + SEEDS; s++) { const want = await run(s, STEPS, dom), got = await run(s, STEPS, blood); for (let i = 0; i < want.length; i++) { if (process.env.DUMP && !Bun.deepEquals(got[i], want[i])) console.log(JSON.stringify(want.slice(i - 1, i + 2)), "\n\n", JSON.stringify(got.slice(i - 1, i + 2))); expect(got[i]).toEqual(want[i]); } } console.error = quiet; }, 55_000);
