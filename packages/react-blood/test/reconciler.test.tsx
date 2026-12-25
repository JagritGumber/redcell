import { afterEach, expect, spyOn, test } from "bun:test";
import { Fragment, type ReactNode, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { On } from "../../protocol/src/index.ts";
import type { Shape } from "../src/fake-host.ts";
import { connectRefresh, flushSync } from "../src/index.ts";
import { classes, mount, tick } from "./util.tsx";

test("hello comes first, then one batch with the whole tree", () => {
  const { fake } = mount(<div className="flex"><p>Hi {3}</p><button onClick={() => {}}>Go</button></div>, { title: "T", w: 800, h: 600 });
  expect(JSON.parse(fake.lines[0]!)).toEqual({ hello: { title: "T", w: 800, h: 600 } });
  expect(fake.batches).toHaveLength(1);
  expect(fake.batches[0]).toEqual({
    seq: 1,
    ops: [
      ["s", 1, { d: "row" }],
      ["n", 1, "box", { s: 1 }],
      ["n", 2, "box", {}], ["t", 3, "Hi "], ["a", 2, 3], ["t", 4, "3"], ["a", 2, 4], ["a", 1, 2],
      ["n", 5, "button", { on: On.click }], ["t", 6, "Go"], ["a", 5, 6], ["a", 1, 5],
      ["a", 0, 1],
    ],
  });
  fake.check();
});

test("an update sends only what changed", () => {
  const view = (n: number, cls = "w-4") => <div className={cls} onClick={() => n}><p>{n}</p></div>;
  const { fake, render, last } = mount(view(1));
  render(view(2));
  expect(last()).toEqual([["t", 3, "2"]]);
  const before = fake.lines.length;
  render(view(2)); // new function, same everything else
  expect(fake.lines.length).toBe(before);
  render(view(2, "w-8"));
  expect(last()).toEqual([["s", 2, { w: 32 }], ["p", 1, { s: 2, on: On.click }]]);
  render(view(2, "w-4"));
  expect(last()).toEqual([["p", 1, { s: 1, on: On.click }]]);
  render(<div className="w-4"><p>2</p></div>);
  expect(last()).toEqual([["p", 1, { s: 1 }]]);
});

test("styles are interned by class list and warnings are logged once", () => {
  let calls = 0;
  const classNames = (c: string) => { calls++; return classes(c); };
  const { fake, ops, logs } = mount(
    <div>{Array.from({ length: 50 }, (_, i) => <p key={i} className={i % 2 ? "w-4 zap" : "  w-4   zap "}>x</p>)}</div>, { classNames });
  expect(ops().filter((o) => o[0] === "s")).toEqual([["s", 1, { w: 16 }]]);
  expect(calls).toBe(1);
  expect(logs).toEqual(["unknown class zap"]);
  fake.check();
});

test("inline percentages go per node, pixels become a style, the rest warns", () => {
  const view = (pct: number) => <div className="w-full" style={{ width: `${pct}%`, height: 8 }} />;
  const { render, last, ops, logs } = mount(view(37));
  expect(ops()).toEqual([["s", 1, { wp: 100, h: 8 }], ["n", 1, "box", { s: 1, wp: 37 }], ["a", 0, 1]]);
  render(view(37.51234));
  expect(last()).toEqual([["p", 1, { s: 1, wp: 37.512 }]]);
  render(view(140));
  expect(last()).toEqual([["p", 1, { s: 1, wp: 100 }]]);
  render(<div style={{ width: "2rem", backgroundColor: "#fa0", color: "rgba(255, 255, 255, .5)", transform: "scale(2)" }} />);
  expect(last()).toEqual([["s", 2, { w: 32, bg: 0xffaa00ff, fg: 0xffffff80 }], ["p", 1, { s: 2 }]]);
  expect(logs).toHaveLength(1);
  expect(logs[0]).toContain("transform");
});

test("img, input and button props", () => {
  const { fake } = mount(
    <><img src="/a/b.png" alt="Cover" width={40} height={40} /><input placeholder="Search" defaultValue="x" aria-label="Find" /><button disabled id="b">No</button></>);
  expect(fake.shape()).toEqual([
    { tag: "img", props: { style: { w: 40, h: 40 }, src: "/a/b.png", label: "Cover" } },
    { tag: "input", props: { on: On.change | On.submit | On.focus, ph: "Search", label: "Find", val: "x" } },
    { tag: "button", props: { dis: 1, k: "b" }, kids: ["No"] },
  ]);
});

test("data-shared is the node's stable key, before id", () => {
  const { fake } = mount(<div id="a"><img src="/x.png" alt="" id="b" data-shared="now/1" /></div>);
  expect(fake.shape()).toMatchObject([{ props: { k: "a" }, kids: [{ tag: "img", props: { k: "now/1", src: "/x.png" } }] }]);
});

test("removing frees the subtree once, and ids are never reused", () => {
  const { fake, render, last } = mount(<div><p key="a"><h2>1</h2></p><p key="b">2</p></div>);
  render(<div><p key="b">2</p></div>);
  expect(last()).toEqual([["r", 1, 2]]);
  expect([...fake.nodes.keys()]).toEqual([1, 5, 6]);
  render(<div><p key="a"><h2>1</h2></p><p key="b">2</p></div>);
  expect(last()).toEqual([["n", 7, "box", {}], ["n", 8, "box", {}], ["t", 9, "1"], ["a", 8, 9], ["a", 7, 8], ["i", 1, 7, 5]]);
  fake.check();
});

test("a keyed swap moves nodes instead of making new ones", () => {
  const list = (s: string) => <ul>{[...s].map((c) => <li key={c}>{c}</li>)}</ul>;
  const { fake, render, last } = mount(list("abcd"));
  const ids = new Map([..."abcd"].map((c) => [c, fake.get(c).id]));
  render(list("dabc"));
  expect(last().every((o) => o[0] === "a" || o[0] === "i")).toBe(true);
  expect(fake.text()).toBe("dabc");
  for (const [c, id] of ids) expect(fake.get(c).id).toBe(id);
});

test("random keyed reorders, inserts, removals and edits match the expected tree", () => {
  let seed = 12345;
  const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  interface M { key: number; kind: "box" | "text" | "pair" | "title"; cls: number; label: string; kids: M[] }
  let next = 0;
  const make = (depth: number): M => ({
    key: next++, kind: (["box", "box", "box", "text", "pair", "title"] as const)[rnd(6)]!, cls: rnd(5), label: `t${rnd(1000)}`,
    kids: depth ? Array.from({ length: rnd(5) }, () => make(depth - 1)) : [],
  });
  const mutate = (list: M[], depth: number): M[] => {
    let out = list.filter(() => rnd(6) !== 0).map((m): M => ({
      ...m, cls: rnd(4) ? m.cls : rnd(5), label: rnd(4) ? m.label : `t${rnd(1000)}`, kids: depth ? mutate(m.kids, depth - 1) : m.kids,
    }));
    for (let i = rnd(4); i > 0; i--) out.splice(rnd(out.length + 1), 0, make(depth));
    if (rnd(2)) for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; }
    else if (out.length) out = [...out.slice(rnd(out.length)), ...out].filter((m, i, a) => a.indexOf(m) === i);
    return out;
  };
  const el = (m: M): ReactNode =>
    m.kind === "text" ? <Fragment key={m.key}>{m.label}</Fragment>
      : m.kind === "title" ? <title key={m.key}>{m.label}</title>
        : m.kind === "pair" ? <Fragment key={m.key}><button>{m.label}</button>{m.kids.map(el)}</Fragment>
          : <div key={m.key} className={`w-${m.cls + 1}`}>{m.label}{m.kids.map(el)}</div>;
  const shape = (m: M): Shape[] =>
    m.kind === "text" ? [m.label] : m.kind === "title" ? []
      : m.kind === "pair" ? [{ tag: "button", kids: [m.label] }, ...m.kids.flatMap(shape)]
        : [{ tag: "box", props: { style: { w: (m.cls + 1) * 4 } }, kids: [m.label, ...m.kids.flatMap(shape)] }];

  let model = Array.from({ length: 6 }, () => make(2));
  const { fake, render } = mount(<>{model.map(el)}</>);
  let ops = 0;
  for (let round = 0; round < 400; round++) {
    model = mutate(model, 2).slice(0, 25);
    render(<>{model.map(el)}</>);
    expect(fake.shape()).toEqual(model.flatMap(shape));
  }
  for (const b of fake.batches) ops += b.ops.length;
  expect(ops).toBeGreaterThan(5000);
}, 30_000);

test("Suspense hides and shows the same nodes", async () => {
  let release!: () => void;
  let ready = true;
  const gate = new Promise<void>((r) => { release = () => { ready = true; r(); }; });
  function Lazy() { if (!ready) throw gate; return <p>loaded</p>; }
  const view = (n: number) => <Suspense fallback={<p>wait</p>}><div className="w-4">{n}</div>bare<Lazy /></Suspense>;
  const { fake, render } = mount(view(1));
  const id = fake.get("1").id;
  ready = false;
  render(view(2));
  expect(fake.style(id)).toEqual({ w: 16, hide: 1 });
  expect(fake.text()).not.toContain("bare");
  expect(fake.text()).toContain("wait");
  release();
  for (let i = 0; i < 100 && fake.text().includes("wait"); i++) await Bun.sleep(10); // React throttles reveals
  expect(fake.style(id)).toEqual({ w: 16 });
  expect(fake.text()).toBe("2bareloaded");
  fake.check();
});

test("svg becomes one document and changes inside it resend it", () => {
  const icon = (d: string, on: boolean) => (
    <svg viewBox="0 0 24 24" width={24} height="24" className="w-8" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-label="Play" onClick={() => {}}>
      <defs><linearGradient id="g" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fff" style={{ stopOpacity: 0.5 }} /></linearGradient></defs>
      <path d={d} fillRule="evenodd" data-x="1" />{on && <text textAnchor="middle">{'<"&'}</text>}
    </svg>
  );
  const { fake, render, last } = mount(icon("M0 0", false));
  const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
    '<defs><linearGradient id="g" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" style="stop-opacity:0.5"/></linearGradient></defs>';
  expect(fake.shape()).toEqual([{ tag: "svg", props: { style: { w: 32, h: 24 }, on: On.click, label: "Play", svg: `${open}<path d="M0 0" fill-rule="evenodd"/></svg>` } }]);
  render(icon("M1 1", true));
  expect(last()).toHaveLength(1);
  expect(fake.get("Play").props.svg).toBe(`${open}<path d="M1 1" fill-rule="evenodd"/><text text-anchor="middle">&lt;"&amp;</text></svg>`);
  render(icon("M1 1", false));
  expect(fake.get("Play").props.svg).toBe(`${open}<path d="M1 1" fill-rule="evenodd"/></svg>`);
  const lines = fake.lines.length;
  render(icon("M1 1", false));
  expect(fake.lines.length).toBe(lines);
});

test("<title> sets the window title and takes no space", () => {
  const { fake, render } = mount(<div><title>One</title>x</div>);
  expect(fake.title).toBe("One");
  render(<div><title>{`Two`}</title>x</div>);
  expect(fake.title).toBe("Two");
  expect(fake.shape()).toEqual([{ tag: "box", kids: ["x"] }]);
});

test("refs focus nodes, also from layout effects and autoFocus", async () => {
  function App() {
    const ref = useRef<HTMLInputElement>(null);
    useLayoutEffect(() => ref.current!.focus(), []);
    return <input ref={ref} />;
  }
  const a = mount(<App />);
  await tick();
  expect(a.last()).toEqual([["focus", 1]]);
  const b = mount(<div><input autoFocus /></div>);
  expect(b.last().at(-1)).toEqual(["focus", 2]);
});

test("a commit without visible changes sends nothing; passive effects run", async () => {
  let ran = 0;
  function App() {
    const [, set] = useState(0);
    useEffect(() => { ran++; if (ran < 4) set(ran); });
    return <p>same</p>;
  }
  const { fake } = mount(<App />);
  // Four chained passive effects; how long the scheduler takes depends on machine load.
  for (let i = 0; i < 200 && ran < 4; i++) await tick();
  await tick();
  expect(ran).toBe(4);
  expect(fake.batches).toHaveLength(1);
});

test("an uncaught render error leaves a message in the window and the next render recovers", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  function Bad(): ReactNode { throw new Error("kaput"); }
  const { fake, render, logs, root } = mount(<p>fine</p>);
  render(<div><Bad /></div>);
  await tick();
  expect(fake.text()).toContain("kaput");
  expect(logs.join()).toContain("uncaught error");
  expect(root.host.closed).toBe(false);
  render(<p>back</p>);
  expect(fake.shape()).toEqual([{ tag: "box", kids: ["back"] }]);
  quiet.mockRestore();
});

test("unmount cleans up, empties the tree and quits; later work is harmless", async () => {
  const log: string[] = [];
  let set!: (n: number) => void;
  function App() {
    const [n, s] = useState(0);
    set = s;
    useEffect(() => () => { log.push("cleanup"); }, []);
    return <p>{n}</p>;
  }
  const { fake, root } = mount(<App />);
  await tick();
  root.unmount();
  expect(log).toEqual(["cleanup"]);
  expect(fake.root.kids).toEqual([]);
  expect(fake.quit).toBe(true);
  set(3);
  root.unmount();
  await tick();
  expect(() => root.render(null)).toThrow("unmounted");
  fake.check();
});

const g = globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown };
afterEach(() => { delete g.__REACT_DEVTOOLS_GLOBAL_HOOK__; });

test("the renderer registers with the hook that react-refresh installs", () => {
  expect(connectRefresh()).toBe(false);
  const injected: Record<string, unknown>[] = [];
  const roots: unknown[] = [];
  g.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, checkDCE() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    inject: (i: Record<string, unknown>) => injected.push(i),
    onCommitFiberRoot: (_id: number, root: unknown) => { roots.push(root); },
  };
  const { render } = mount(<p>1</p>);
  flushSync(() => {});
  render(<p>2</p>);
  expect(injected).toHaveLength(1);
  expect(typeof injected[0]!.scheduleRefresh).toBe("function");
  expect(typeof injected[0]!.setRefreshHandler).toBe("function");
  expect(roots.length).toBeGreaterThanOrEqual(2);
});

test("styles that change with every render do not pile up", () => {
  const view = (n: number) => <div className="flex"><p style={{ width: n / 7 }}>a</p><p style={{ width: -1 - (n % 3) }}>b</p></div>;
  const { fake, render } = mount(view(1));
  for (let n = 2; n <= 10_000; n++) render(view(n)); // the fake host fails if a style in use is defined again
  expect(fake.styles.size).toBeLessThan(4200);
  const [a, b] = fake.root.kids[0]!.kids;
  expect(fake.styles.get(a!.props.s!)).toEqual({ w: 10_000 / 7 });
  expect(fake.styles.get(b!.props.s!)).toEqual({ w: -2 });
  expect(fake.styles.get(fake.root.kids[0]!.props.s!)!.d).toBe("row");
});
