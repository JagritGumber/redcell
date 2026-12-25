import { afterEach, expect, test } from "bun:test";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { FakeHost } from "@nochrome/react-blood/fake-host";
import { mapCount } from "../src/errors.ts";
import { type DevSession, type Reload, startDev } from "../src/session.ts";

const repo = resolve(import.meta.dir, "../../..");
const base = join(repo, ".cache/tmp/dev-test");
rmSync(base, { recursive: true, force: true });
let count = 0;
let open: DevSession | undefined;
afterEach(() => { open?.stop(); open = undefined; });

const ENTRY = `import { createRoot, flushSync } from "${repo}/packages/react-blood/src/index.ts";
import { FakeHost } from "${repo}/packages/react-blood/src/fake-host.ts";
import App from "./App.tsx";
const host = new FakeHost();
(globalThis as any).fakeHost = host;
const root = createRoot({ transport: host, logger: { warn() {}, error() {} } });
flushSync(() => root.render(<App />));
`;
const APP = `import { useState } from "react";
import { Row } from "./parts/Row.tsx";
import { Provider } from "./store.ts";
export default function App() {
  const [n, setN] = useState(0);
  const [text, setText] = useState("");
  return (
    <Provider value="ctx">
      <div id="app" className="p-4">
        <button id="add" onClick={() => setN(n + 1)}>{"n" + n}</button>
        <input id="search" value={text} onChange={(e) => setText(e.target.value)} />
        <Row />
      </div>
    </Provider>
  );
}
`;
const ROW = `import { memo, useState } from "react";
import { WIDE, label } from "../theme.ts";
import { useName } from "../store.ts";
export const Row = memo(function Row() {
  const [r, setR] = useState(0);
  const name = useName();
  return <div id="row" className={WIDE} onClick={() => setR(r + 1)}>{label + r + name}</div>;
});
`;
const FILES: Record<string, string> = {
  "entry.tsx": ENTRY, "App.tsx": APP, "parts/Row.tsx": ROW,
  "theme.ts": `export const WIDE = "w-10";\nexport const label = "row";\n`,
  "store.ts": `import { createContext, useContext } from "react";\nconst C = createContext("none");\nexport const Provider = C.Provider;\nexport const useName = () => useContext(C);\n`,
};

async function app(files: Record<string, string> = {}, wait = true) {
  const dir = join(base, String(++count));
  const put = (name: string, text: string) => { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); };
  const all = { ...FILES, ...files };
  for (const name in all) put(name, all[name]!);
  const log: string[] = [], reloads: Reload[] = [], errors: string[] = [];
  const starting = startDev(join(dir, "entry.tsx"), { log: (l) => log.push(l), onReload: (r) => reloads.push(r), onError: (t) => errors.push(t) });
  if (wait) open = await starting;
  const until = async (ok: () => unknown) => {
    for (let i = 0; i < 400 && !ok(); i++) await Bun.sleep(5);
    if (!ok()) throw new Error(`waited in vain for ${ok}\n${log.join("\n")}`);
  };
  return {
    dir, put, log, reloads, errors, starting, until,
    get host() { return (globalThis as unknown as { fakeHost: FakeHost }).fakeHost; },
    edit(name: string, from: string, to: string) { const next = all[name]!.replace(from, to); expect(next).not.toBe(all[name]!); all[name] = next; put(name, next); },
    async reload(act: () => void) { const n = reloads.length; act(); await until(() => reloads.length > n); return reloads.at(-1)!; },
    use() { this.host.click("add"); this.host.click("add"); this.host.type("search", "abc"); this.host.click("row"); this.kept(); },
    kept() { expect([this.host.text(this.host.get("add")), this.host.get("search").value, this.host.text(this.host.get("row"))]).toEqual(["n2", "abc", expect.stringContaining("row1")]); },
  };
}

test("a class name edit reaches the window and keeps all state", async () => {
  const a = await app();
  a.use();
  const id = a.host.get("row").id;
  const r = await a.reload(() => a.edit("App.tsx", "p-4", "p-8 bg-red-500/50 rounded-[7px]"));
  expect(a.host.style("app")).toMatchObject({ p: [32, 32, 32, 32], r: 7 });
  expect(r.ms).toBeGreaterThan(0);
  expect(r.files).toEqual([join(a.dir, "App.tsx")]);
  expect(a.host.get("row").id).toBe(id);
  a.kept();
});

test("constants, helpers and contexts update without losing state", async () => {
  const a = await app();
  a.use();
  await a.reload(() => a.edit("theme.ts", "w-10", "w-20"));
  expect(a.host.style("row").w).toBe(80);
  a.kept();
  await a.reload(() => a.edit("store.ts", "useContext(C)", `useContext(C) + "!"`));
  expect(a.host.text(a.host.get("row"))).toBe("row1ctx!");
  a.kept();
});

test("changed hooks reset that component only", async () => {
  const a = await app();
  a.use();
  await a.reload(() => a.edit("parts/Row.tsx", "const [r, setR] = useState(0);", "const [r, setR] = useState(5); useState(1);"));
  expect(a.host.text(a.host.get("row"))).toBe("row5ctx");
  expect(a.host.text(a.host.get("add"))).toBe("n2");
  a.host.click("row");
  await a.reload(() => a.edit("store.ts", "=> useContext(C)", "=> { const v = useContext(C); useContext(C); return v; }"));
  expect(a.host.text(a.host.get("row"))).toBe("row5ctx");
  expect(a.host.text(a.host.get("add"))).toBe("n2");
});

test("a syntax error keeps the window, names the place, and the next save recovers", async () => {
  const a = await app();
  a.use();
  const seq = a.host.batches.length;
  a.edit("App.tsx", `id="app"`, `id="app" <`);
  await a.until(() => a.errors.length);
  expect(a.errors[0]).toMatch(/App\.tsx:9:\d+\n/);
  expect(a.host.batches.length).toBe(seq);
  a.host.click("add"); a.host.click("add");
  await a.reload(() => a.edit("App.tsx", `id="app" < className="p-4"`, `id="app" className="p-6"`));
  expect(a.host.style("app").p).toEqual([24, 24, 24, 24]);
  expect(a.host.text(a.host.get("add"))).toBe("n4");
});

test("a render error keeps the window usable, also with changed hooks", async () => {
  const a = await app();
  a.use();
  const nodes = [...a.host.nodes.keys()];
  a.edit("parts/Row.tsx", "const name = useName();", "const name = useName(); useState(0);\n  (null as any).boom();");
  await a.until(() => a.errors.length);
  expect(a.errors[0]).toMatch(/Row\.tsx:7:\d+\n.*null/);
  expect([...a.host.nodes.keys()]).toEqual(nodes);
  a.kept();
  a.host.click("row");
  expect(a.host.text(a.host.get("row"))).toBe("row2ctx");
  await a.reload(() => a.edit("parts/Row.tsx", " useState(0);\n  (null as any).boom();", " void 0;"));
  expect(a.host.text(a.host.get("row"))).toBe("row2ctx");
}, 10_000);

test("an error that appears later, on a click, also keeps the window until the fix", async () => {
  const a = await app();
  a.use();
  await a.reload(() => a.edit("parts/Row.tsx", "return <div", `if (r === 2) throw new Error("two");\n  return <div`));
  a.host.click("row");
  await a.until(() => a.errors.length);
  expect(a.errors[0]).toMatch(/Row\.tsx:7:\d+\n.*two/);
  a.kept();
  await a.reload(() => a.edit("parts/Row.tsx", `if (r === 2) throw new Error("two");`, ""));
  expect(a.host.text(a.host.get("row"))).toBe("row2ctx");
});

test("a missing export and a .ts file that is not valid .tsx", async () => {
  const a = await app({ "store.ts": FILES["store.ts"]!.replace("export const useName", "const same = <T>(v: T) => <T>v;\nexport const useName").replace("=> useContext(C)", "=> same(useContext(C))") });
  a.use();
  a.edit("App.tsx", "{ Row } from", "{ Rwo as Row } from");
  await a.until(() => a.errors.length);
  expect(a.errors[0]).toMatch(/App\.tsx:12:\d+\n.*Row\.tsx has no export "Rwo"/);
  a.kept();
  a.edit("App.tsx", "{ Rwo as Row } from", "{ Row } from");
  await a.reload(() => a.edit("store.ts", "=> same(useContext(C))", "=> { useContext(C); return same(useContext(C)); }"));
  expect(a.host.text(a.host.get("row"))).toBe("row0ctx");
  expect(a.host.text(a.host.get("add"))).toBe("n2");
});

test("an error at module level is undone", async () => {
  const a = await app();
  a.use();
  a.edit("theme.ts", `"row"`, `"row"; (undefined as any).x`);
  await a.until(() => a.errors.length);
  expect(a.errors[0]).toMatch(/theme\.ts:2:\d+/);
  a.kept();
  await a.reload(() => a.edit("theme.ts", `"row"; (undefined as any).x`, `"rowrow"`));
  expect(a.host.text(a.host.get("row"))).toBe("rowrow1ctx");
});

test("rename saves, saves in steps, and a save without a change", async () => {
  const a = await app();
  a.use();
  const save = (cls: string) => a.reload(() => {
    writeFileSync(join(a.dir, "App.tsx~"), APP.replace("p-4", cls));
    renameSync(join(a.dir, "App.tsx~"), join(a.dir, "App.tsx"));
  });
  for (const n of [1, 2, 3]) { await save(`p-${n}`); expect(a.host.style("app").p![0]).toBe(n * 4); }
  const n = a.reloads.length;
  writeFileSync(join(a.dir, "App.tsx"), "");
  await Bun.sleep(12);
  writeFileSync(join(a.dir, "App.tsx"), APP.slice(0, 300));
  await Bun.sleep(12);
  writeFileSync(join(a.dir, "App.tsx"), APP.replace("p-4", "p-9"));
  await a.until(() => a.reloads.length > n);
  expect(a.errors).toEqual([]);
  expect(a.host.style("app").p![0]).toBe(36);
  a.kept();
  writeFileSync(join(a.dir, "App.tsx"), APP.replace("p-4", "p-9"));
  await Bun.sleep(120);
  expect(a.reloads.length).toBe(n + 1);
});

test("a new file in a new folder, imported before it exists; then removed again", async () => {
  const a = await app();
  a.use();
  a.edit("App.tsx", `import { Row }`, `import { Extra } from "./new/deep/Extra.tsx";\nimport { Row }`);
  a.edit("App.tsx", `<Row />`, `<Row /><Extra />`);
  await a.until(() => a.errors.length);
  expect(a.errors[0]).toContain("./new/deep/Extra.tsx");
  await a.reload(() => a.put("new/deep/Extra.tsx", `export function Extra() { return <p id="extra">hi</p>; }`));
  expect(a.host.text(a.host.get("extra"))).toBe("hi");
  a.kept();
  await a.reload(() => a.put("new/deep/Extra.tsx", `export function Extra() { return <p id="extra">ho</p>; }`));
  expect(a.host.text(a.host.get("extra"))).toBe("ho");
  await a.reload(() => { a.put("App.tsx", APP); rmSync(join(a.dir, "new"), { recursive: true }); });
  a.kept();
});

test("a change that only the entry sees asks for a restart", async () => {
  const a = await app({ "entry.tsx": ENTRY.replace("import App", `import { x } from "./setup.ts"; console.assert(x);\nimport App`), "setup.ts": "export const x = 1;" });
  a.put("setup.ts", "export const x = 2;");
  await a.until(() => a.log.some((l) => l.includes("setup.ts is used by entry.tsx itself: restart")));
  a.put("entry.tsx", ENTRY + "\n");
  await a.until(() => a.log.some((l) => l.includes("entry.tsx is used by nothing that can reload: restart")));
});

test("a broken first start waits for the fix", async () => {
  const a = await app({ "parts/Row.tsx": ROW.replace("memo(", "memo((") }, false);
  await a.until(() => a.errors.length);
  expect(a.errors[0]).toMatch(/Row\.tsx:\d+:\d+/);
  a.put("parts/Row.tsx", ROW);
  open = await a.starting;
  a.use();
});

test("a first render that throws recovers on the next save", async () => {
  const a = await app({ "parts/Row.tsx": ROW.replace("return <div", "throw 1; return <div") });
  await a.reload(() => a.put("parts/Row.tsx", ROW));
  a.use();
});

test("import cycles, default exports, classes, JSON", async () => {
  const a = await app({
    "data.json": `{"v":"one"}`,
    "Tree.tsx": `import { Leaf } from "./Leaf.tsx";\nexport default function Tree({ d }: { d: number }) { return d ? <Leaf d={d} /> : <p id="end">end</p>; }`,
    "Leaf.tsx": `import { Component } from "react";\nimport Tree from "./Tree.tsx";\nimport data from "./data.json";\nexport function Leaf({ d }: { d: number }) { return <div><Cls /><Tree d={d - 1} /></div>; }\nclass Cls extends Component { render() { return <p id="cls">{data.v}</p>; } }`,
    "App.tsx": APP.replace("<Row />", "<Row /><Tree d={2} />").replace("import { Row }", `import Tree from "./Tree.tsx";\nimport { Row }`),
  });
  a.use();
  expect(a.host.text(a.host.get("end"))).toBe("end");
  await a.reload(() => a.edit("data.json", "one", "two"));
  expect(a.host.text(a.host.get("cls"))).toBe("two");
  await a.reload(() => a.edit("Tree.tsx", ">end<", ">fin<"));
  expect(a.host.text(a.host.get("end"))).toBe("fin");
  a.kept();
});

test("200 reloads do not pile up memory", async () => {
  const a = await app();
  a.use();
  const heap = () => { Bun.gc(true); Bun.gc(true); return [process.memoryUsage().rss / 1e6, process.memoryUsage().heapUsed / 1e6] as const; };
  const run = async (n: number) => { for (let i = 0; i < n; i++) await a.reload(() => a.put("App.tsx", APP.replace("p-4", `p-${i % 12}`).replace("n + 1", `n + 1 + ${i} * 0`))); };
  await run(50);
  const before = heap();
  await run(200);
  const after = heap();
  console.log(`rss ${before[0].toFixed(0)} -> ${after[0].toFixed(0)} MB, heap ${before[1].toFixed(1)} -> ${after[1].toFixed(1)} MB, source maps ${mapCount()}`);
  expect(after[1] - before[1]).toBeLessThan(3);
  a.kept();
}, 60_000);

test("a default component under a new name, there and back", async () => {
  const side = (name: string, text: string) => `const ${name} = () => <i id="side">${text}</i>;\nexport default ${name};\n`;
  const a = await app({
    "Side.tsx": side("Side", "one"),
    "App.tsx": APP.replace("<Row />", "<Row /><Side />").replace("import { Row", `import Side from "./Side.tsx";\nimport { Row`),
  });
  a.use();
  for (const [name, text] of [["Renamed", "two"], ["Side", "three"], ["Renamed", "four"], ["Third", "five"], ["Third", "six"]] as const) {
    await a.reload(() => a.put("Side.tsx", side(name, text)));
    expect(a.host.text(a.host.get("side"))).toBe(text);
  }
  // Two trade places: the old name now belongs to a helper.
  await a.reload(() => a.put("Side.tsx", `const Third = () => <b>helper</b>;\nconst Main = () => <i id="side">main <Third /></i>;\nexport default Main;\n`));
  expect(a.host.text(a.host.get("side"))).toBe("main helper");
  a.kept();
  // The component the entry itself imports.
  await a.reload(() => a.put("App.tsx", APP.replace("function App", "function Shell").replace("p-4", "p-8")));
  a.kept();
});
