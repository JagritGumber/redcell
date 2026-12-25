// React features and hostile use that the random comparison in semantics.test.tsx does not reach.
import { expect, test } from "bun:test";
import { Component, lazy, StrictMode, Suspense, startTransition, use, useEffect, useId, useImperativeHandle, useLayoutEffect, useOptimistic, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { FakeHost } from "../../../packages/react-blood/src/fake-host.ts";
import { createRoot, flushSync, type Transport, type TransportHandlers } from "../../../packages/react-blood/src/index.ts";
import { rng } from "./lib.ts";

const none = () => ({ style: {}, warnings: [] });
function mount(el: ReactNode, transport: Transport & { fake?: FakeHost } = new FakeHost()) {
  const fake = transport.fake ?? (transport as FakeHost), logs: string[] = [];
  const root = createRoot({ transport, classNames: none, logger: { warn: (m) => { logs.push(m); }, error: (m, e) => { logs.push(`${m} ${e ?? ""}`); } } });
  flushSync(() => root.render(el));
  return { fake, root, logs };
}

/** A host with a wire that takes its time in both directions. `step` delivers one message. */
class Laggy implements Transport {
  fake = new FakeHost(); down: string[] = []; up: Uint8Array[] = []; #h!: TransportHandlers;
  get queued() { return 0; }
  start(h: TransportHandlers) { this.#h = h; this.fake.start({ data: (c) => { this.up.push(c); }, exit: h.exit }); }
  send(line: string) { this.down.push(line); }
  close() { this.fake.close(); }
  step(up: boolean) { if (up) { const m = this.up.shift(); if (m) this.#h.data(m); } else { const m = this.down.shift(); if (m) this.fake.send(m); } }
}

test("controlled fields: any filter, any delay, any crossing on the wire ends with both sides equal", async () => {
  const filters: Record<string, (next: string, old: string) => string> = {
    same: (s) => s, upper: (s) => s.toUpperCase(), noDigits: (s) => s.replace(/\d/g, ""), refuse: (_, old) => old,
    max: (s) => s.slice(0, 5), clear: (s) => (s.length > 4 ? "" : s), pad: (s) => s.trim() + " ",
  };
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed), name = Object.keys(filters)[seed % 7]!, f = filters[name]!, late = seed % 5 === 0;
    let value = "", set!: (s: string | ((o: string) => string)) => void;
    function App() {
      const [v, setV] = useState("");
      value = v; set = setV;
      return <input id="i" value={v} onChange={(e: any) => { const s = e.target.value; if (late) setTimeout(() => setV((o) => f(s, o)), 0); else setV((o) => f(s, o)); }} />;
    }
    const wire = new Laggy(), { fake, root } = mount(<App />, wire);
    while (wire.down.length || wire.up.length) { wire.step(false); wire.step(true); }
    for (let i = 0; i < 40; i++) {
      const w = r();
      if (w < 0.35) { const n = fake.get("i"); fake.type(n, r() < 0.2 ? n.value.slice(0, -1) : n.value + "ab1é 👍"[Math.floor(r() * 5)]); }
      else if (w < 0.42) flushSync(() => set(`p${i}`));
      else if (w < 0.7) wire.step(false);
      else if (w < 0.97) wire.step(true);
      else await Bun.sleep(1);
    }
    for (let quiet = 0; quiet < 3; quiet++) { await Bun.sleep(late ? 2 : 0); while (wire.down.length || wire.up.length) { wire.step(false); wire.step(true); quiet = 0; } }
    expect({ seed, name, late, shown: fake.get("i").value }).toEqual({ seed, name, late, shown: value });
    root.unmount();
  }
}, 30_000);

test("text survives the wire: emoji, accents, joiners, controls, half a surrogate pair", () => {
  for (const s of ["é e\u0301 👩‍👩‍👧 𝕏 العربية", "\u0000\u0007\u2028\r\n\\\"", "cut 👍".slice(0, -1)]) {
    const { fake } = mount(<p title={s}>{s}</p>);
    expect(fake.text()).toBe(s);
  }
});

test("unmounting the root, or the pressed node, from inside its own event", async () => {
  const gone: string[] = [];
  function Row() { useEffect(() => () => { gone.push("row"); }, []); return <span>r</span>; }
  let root: ReturnType<typeof createRoot>;
  const a = mount(<div onClick={() => { gone.push("outer"); }}><button id="b" onClick={() => root.unmount()}><Row /></button></div>);
  root = a.root; a.fake.click("b"); await Bun.sleep(5);
  expect(gone).toEqual(["row", "outer"]); expect(a.logs).toEqual([]); expect(a.fake.nodes.size).toBe(0);
  function Drag() { const [on, set] = useState(true); return <div id="p" onPointerUp={() => {}}>{on ? <b id="x" onPointerDown={() => flushSync(() => set(false))}>x</b> : "gone"}</div>; }
  const c = mount(<Drag />), id = c.fake.get("x").id;
  c.fake.pointer("x", "down", 1, 1);
  c.fake.emit({ e: "ptr", id, ph: "up", x: 1, y: 1, w: 1, h: 1 });
  expect(c.fake.check().text()).toBe("gone"); expect(c.logs).toEqual([]);
});

test("batching: updates in one handler, in a timer and in effects cost one commit each", async () => {
  function App() { const [a, sa] = useState(0), [b, sb] = useState(0); useEffect(() => { if (a === 1) { sa(2); sb(2); } }, [a]); return <button id="b" onClick={() => { sa(1); sb(1); setTimeout(() => { sa(5); sb(5); }, 5); }}>{`${a}${b}`}</button>; }
  const { fake } = mount(<App />); const n = fake.batches.length;
  fake.click("b"); await Bun.sleep(30);
  expect(fake.text()).toBe("55"); expect(fake.batches.length - n).toBe(3);
});

test("a class error boundary around a crash in an effect, a handle, and a nested failure", async () => {
  class Catch extends Component<{ children: ReactNode; name: string }, { e?: Error }> { state: { e?: Error } = {}; static getDerivedStateFromError(e: Error) { return { e }; } render() { return this.state.e ? `${this.props.name}:${this.state.e.message}` : this.props.children; } }
  const Bad = () => { useEffect(() => { throw new Error("eff"); }, []); return <p>bad</p>; };
  const Worse = () => { useLayoutEffect(() => { throw new Error("lay"); }, []); return <p>worse</p>; };
  const { fake, root } = mount(<><Catch name="a"><Bad /></Catch><Catch name="b"><Worse /></Catch><p>ok</p></>);
  await Bun.sleep(5);
  expect(fake.check().text()).toBe("a:effb:layok"); root.unmount();
});

test("lazy, transitions, optimistic state, external stores, useId, imperative handles, StrictMode", async () => {
  let load!: (m: any) => void;
  const Late = lazy(() => new Promise<{ default: () => ReactNode }>((ok) => { load = ok; }));
  let store = 0; const subs = new Set<() => void>();
  let go!: () => void, handle: any;
  function Child({ ref }: any) { useImperativeHandle(ref, () => ({ hi: 1 })); return <span id={useId()} />; }
  function App() {
    const [page, set] = useState(0), [opt, setOpt] = useOptimistic(page), r = useRef(null);
    const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => store);
    useEffect(() => { handle = r.current; });
    go = () => startTransition(async () => { setOpt(9); await Bun.sleep(10); startTransition(() => set(1)); });
    return <div><Child ref={r} /><p id="o">{`${opt}/${s}`}</p><Suspense fallback="…">{page ? <Late /> : "home"}</Suspense></div>;
  }
  const { fake } = mount(<StrictMode><App /></StrictMode>);
  expect(handle).toEqual({ hi: 1 });
  go(); await Bun.sleep(3); expect(fake.text()).toBe("9/0home");
  store = 3; for (const f of subs) f(); await Bun.sleep(0); expect(fake.text()).toContain("/3");
  await Bun.sleep(40); expect(fake.text()).toBe("9/3home"); // the transition waits for the lazy page
  load({ default: () => "page" }); await Bun.sleep(20);
  expect(fake.check().text()).toBe("1/3page");
});

test("5,000 rows: shuffle, filter and clear stay correct and quick", () => {
  const Rows = ({ list }: { list: number[] }) => <ul>{list.map((i) => <li key={i}>{i},</li>)}</ul>;
  let list = Array.from({ length: 5000 }, (_, i) => i); const { fake, root } = mount(<Rows list={list} />), r = rng(4);
  const t = performance.now();
  for (const next of [[...list].reverse(), list.map((i) => [r(), i] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]), list.filter((i) => i % 2), []]) {
    list = next; flushSync(() => root.render(<Rows list={list} />)); expect(fake.text()).toBe(list.map((i) => `${i},`).join(""));
  }
  expect(performance.now() - t).toBeLessThan(5000); expect(fake.check().nodes.size).toBe(1);
});
