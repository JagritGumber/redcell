import { expect, test } from "bun:test";
import { type ReactNode, useState } from "react";
import { On } from "../../protocol/src/index.ts";
import { mount, tick } from "./util.tsx";

test("a click bubbles through React, captures first, and stops when asked", () => {
  const log: string[] = [];
  const view = (stop: boolean): ReactNode => (
    <div id="outer" onClick={(e) => { log.push(`outer ${e.currentTarget.id} < ${(e.target as HTMLElement).id}`); }} onClickCapture={() => { log.push("capture"); }}>
      <section><button id="inner" onClick={(e) => { log.push(`inner ${e.type}`); if (stop) e.stopPropagation(); }}><span id="deep">Go</span></button></section>
    </div>
  );
  const { fake, render } = mount(view(false));
  expect(fake.click("deep")).toBe(true);
  expect(log.splice(0)).toEqual(["capture", "inner click", "outer outer < inner"]);
  render(view(true));
  fake.click("deep");
  expect(log).toEqual(["capture", "inner click"]);
});

test("state set in a click is on the wire before the event is done", () => {
  function App() {
    const [n, set] = useState(0);
    return <button id="b" onClick={() => { set((c) => c + 1); set((c) => c + 1); }}>{n}</button>;
  }
  const { fake, last, root } = mount(<App />);
  fake.click("b");
  expect(last()).toEqual([["t", 2, "2"]]);
  fake.click("b");
  expect(fake.batches).toHaveLength(3);
  expect(root.stats.commits).toBe(3);
  expect(root.stats.shownSeq).toBe(3);
});

test("a throwing handler is logged and does not stop the parent", () => {
  let outer = 0;
  const { fake, logs } = mount(<div onClick={() => { outer++; }}><button id="b" onClick={() => { throw new Error("oops"); }}>x</button></div>);
  fake.click("b");
  expect(outer).toBe(1);
  expect(logs.join()).toContain("oops");
});

test("disabled buttons and removed nodes get nothing", () => {
  let n = 0;
  const { fake, render } = mount(<div onClick={() => { n++; }}><button id="b" disabled onClick={() => { n++; }}>x</button></div>);
  fake.raw(`{"e":"click","id":${fake.get("b").id}}\n`);
  render(null);
  fake.raw('{"e":"click","id":1}\n{"e":"click","id":999}\n');
  expect(n).toBe(0);
});

test("the usual seek bar code gives the browser's answer", async () => {
  const seen: number[] = [];
  let ref: HTMLDivElement | null = null;
  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seen.push((e.clientX - rect.left) / rect.width);
  };
  function Bar() {
    const [, set] = useState(0);
    return (
      <div id="bar" ref={(el) => { ref = el; }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seek(e); set(1); }}
        onPointerMove={(e) => { if (e.buttons & 1) seek(e); }} onPointerUp={(e) => { seek(e); seen.push(e.buttons); }} />
    );
  }
  const { fake } = mount(<Bar />);
  expect(fake.get("bar").props.on).toBe(On.pointer);
  fake.pointer("bar", "move", 10, 2, 400, 8); // hover: no button held
  fake.pointer("bar", "down", 100, 2, 400, 8);
  fake.pointer("bar", "move", 300, 2, 400, 8);
  fake.pointer("bar", "up", 400, 2, 400, 8);
  expect(seen).toEqual([0.25, 0.75, 1, 0]);
  expect(ref!.getBoundingClientRect().width).toBe(400);
});

test("moves update state without a synchronous commit per event", async () => {
  function Bar() {
    const [x, set] = useState(0);
    return <div id="bar" onPointerMove={(e) => set(e.clientX)}>{x}</div>;
  }
  const { fake } = mount(<Bar />);
  for (let i = 1; i <= 20; i++) fake.pointer("bar", "move", i, 0);
  await tick();
  expect(fake.text()).toBe("20");
  expect(fake.batches.length).toBeLessThan(5);
});

test("controlled input: accepted text is not echoed, changed and rejected text is sent back", () => {
  function Field({ map }: { map: (v: string) => string }) {
    const [v, set] = useState("");
    return <input id="f" value={v} onChange={(e) => { expect(e.currentTarget.value).toBe(e.target.value); set(map(e.target.value)); }} />;
  }
  const a = mount(<Field map={(v) => v} />);
  a.fake.type("f", "hey");
  expect(a.fake.batches).toHaveLength(1);
  const b = mount(<Field map={(v) => v.toUpperCase()} />);
  b.fake.type("f", "hey");
  expect(b.fake.get("f").value).toBe("HEY");
  const c = mount(<Field map={() => ""} />);
  c.fake.type("f", "hey");
  expect(c.fake.get("f").value).toBe("");
  expect(c.last()).toEqual([["p", 1, { on: On.change | On.submit | On.focus, k: "f", val: "", ve: 1 }]]);
  const d = mount(<input id="f" value="fixed" readOnly />);
  d.fake.type("f", "nope");
  expect(d.fake.get("f").value).toBe("fixed");
});

test("uncontrolled input keeps what the user typed when other props change", () => {
  const { fake, render } = mount(<input id="f" defaultValue="a" placeholder="1" />);
  fake.type("f", "abc");
  render(<input id="f" defaultValue="a" placeholder="2" />);
  expect(fake.get("f").props).toMatchObject({ ph: "2", val: "abc" });
});

test("typing that crosses one of our writes on the wire still ends up the same on both sides", () => {
  function Field() {
    const [v, set] = useState("");
    return <><input id="f" value={v} placeholder={v.length > 1 ? "long" : "short"} onChange={(e) => set(e.target.value)} /><p id="out">{v}</p></>;
  }
  const { fake } = mount(<Field />);
  fake.autoAck = false;
  fake.type("f", "ab"); // makes a `p` with val "ab" (placeholder changed)
  expect(fake.get("f").value).toBe("ab");
  // The host reports "abc", typed before it read that `p`, which then overwrote the field with "ab".
  fake.raw(`{"e":"change","id":${fake.get("f").id},"v":"abc"}\n`);
  expect(fake.text(fake.get("out"))).toBe("abc");
  expect(fake.get("f").value).toBe("abc");
});

test("an answer to an old edit does not undo newer typing", () => {
  function Field() {
    const [v, set] = useState("");
    return <><input id="f" value={v} onChange={(e) => set(e.target.value.toUpperCase())} /><p id="out">{v}</p></>;
  }
  const { fake } = mount(<Field />);
  const f = fake.get("f");
  // Three keys were pressed before React heard of the first.
  Object.assign(f, { value: "abc", edits: 3 });
  for (const [n, v] of [[1, "a"], [2, "ab"]] as const) {
    fake.emit({ e: "change", id: f.id, v, n });
    expect(f.props).toMatchObject({ val: v.toUpperCase(), ve: n });
    expect(f.value).toBe("abc");
  }
  fake.emit({ e: "change", id: f.id, v: "abc", n: 3 });
  expect(f.value).toBe("ABC");
  expect(fake.text(fake.get("out"))).toBe("ABC");
});

test("Enter in a field: keydown first, then submit up to the form", () => {
  const log: string[] = [];
  const view = (block: boolean) => (
    <form onSubmit={(e) => { e.preventDefault(); log.push(`submit ${e.currentTarget.tagName}`); }}>
      <input id="f" onKeyDown={(e) => { log.push(e.key); if (block) e.preventDefault(); }} />
      <button id="go" type="submit">Go</button>
    </form>
  );
  const { fake, render } = mount(view(false));
  fake.enter("f");
  expect(log.splice(0)).toEqual(["Enter", "submit FORM"]);
  fake.click("go");
  expect(log.splice(0)).toEqual(["submit FORM"]);
  render(view(true));
  fake.enter("f");
  expect(log).toEqual(["Enter"]);
});

test("focus and blur bubble; keys go to the focused node, then to onKey", () => {
  const log: string[] = [];
  const { fake, root } = mount(
    <div onFocus={() => { log.push("focus"); }} onBlur={() => { log.push("blur"); }} onKeyDown={(e) => { log.push(`div ${e.key}`); if (e.key === "Escape") e.stopPropagation(); }}>
      <input id="f" />
    </div>);
  const off = root.onKey((e) => { log.push(`window ${e.ctrlKey ? "ctrl+" : ""}${e.key} ${e.code}`); });
  fake.key("k", { ctrl: true });
  fake.focus("f");
  fake.key("a");
  fake.key("Escape");
  fake.blur();
  fake.key(" ");
  off();
  fake.key("x");
  expect(log).toEqual(["window ctrl+k KeyK", "focus", "div a", "window a KeyA", "div Escape", "blur", "window   Space"]);
});

test("double click", () => {
  const log: string[] = [];
  const { fake } = mount(<div id="row" onClick={() => { log.push("click"); }} onDoubleClick={(e) => { log.push(e.type); }} />);
  fake.dblclick("row");
  expect(log).toEqual(["click", "click", "dblclick"]);
});

test("closing the window tells onClose once; malformed lines are survived", async () => {
  const closed: unknown[] = [];
  const { fake, root, logs } = mount(<p>x</p>);
  root.onClose((i) => { closed.push(i); });
  fake.raw("garbage\n[1]\n");
  expect(root.stats.malformed).toBe(2);
  expect(logs).toHaveLength(2);
  fake.closeWindow();
  await tick();
  expect(closed).toEqual([{ code: 0, reason: "window closed" }]);
  expect(root.host.closed).toBe(true);
});

test("a host that dies: onClose, a clear log, and writes afterwards do nothing", async () => {
  let info: unknown;
  const { fake, root, render, logs } = mount(<p>x</p>);
  root.onClose((i) => { info = i; });
  fake.exit(null, "killed by SIGSEGV");
  expect(info).toEqual({ code: null, reason: "killed by SIGSEGV" });
  expect(logs.join()).toContain("SIGSEGV");
  render(<p>y</p>);
  expect(root.stats.dropped).toBe(1);
});
