// Hot reload under random saves: good ones, broken ones, half ones, deletions and renames, at any
// speed. Whenever the files are whole again the window must show them, with all state kept.
import { afterEach, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { startDev, type DevSession } from "../../../packages/dev/src/session.ts";
import type { FakeHost } from "../../../packages/react-blood/src/fake-host.ts";
import { HOST, rng, ROOT, TMP } from "./lib.ts";

const base = join(TMP, "reload"); rmSync(base, { recursive: true, force: true });
let open: DevSession | undefined; afterEach(() => { open?.stop(); });
const LIB = join(ROOT, "packages/react-blood/src");
const good: Record<string, (v: number) => string> = {
  "App.tsx": (v) => `import { useState } from "react";
import { Row } from "./parts/Row.tsx";
import Side from "./parts/Side.tsx";
export default function App() {
  const [n, setN] = useState(0);
  return <div><button id="add" onClick={() => setN(n + 1)}>{"n" + n}</button><p id="out">{"app${v} "}<Row /><Side />{" n" + n}</p></div>;
}
`,
  "parts/Row.tsx": (v) => `import { useState } from "react";
import { word } from "../words.ts";
import { ping } from "../ring/a.ts";
export function Row() { const [s] = useState(() => (globalThis as any).births = ((globalThis as any).births ?? 0) + 1); return <b title={"s" + s}>{"row${v} " + word() + " " + ping(2) + " "}</b>; }
`,
  "parts/Side.tsx": (v) => `import { KIND } from "../words.ts";
const ${v % 2 ? "Side" : "Renamed"} = () => <i>{"side${v} " + KIND + " "}</i>;
export default ${v % 2 ? "Side" : "Renamed"};
`,
  "words.ts": (v) => `export const KIND = "kind${v}";\nexport const word = () => "word${v}";\n`,
  "ring/a.ts": (v) => `import { pong } from "./b.ts";\nexport const A = "a${v}";\nexport const ping = (n: number): string => (n ? pong(n - 1) : A);\n`,
  "ring/b.ts": (v) => `import { A, ping } from "./a.ts";\nexport const pong = (n: number): string => "b${v}" + A + ping(n);\n`,
};
const text = (v: Record<string, number>, n: number) => {
  const a = `a${v["ring/a.ts"]}`, b = `b${v["ring/b.ts"]}`; // ping(2) = pong(1) = b+A+ping(1) = b+A+pong(0) = b+A+b+A+ping(0)
  return `app${v["App.tsx"]} row${v["parts/Row.tsx"]} word${v["words.ts"]} ${b}${a}${b}${a}${a} side${v["parts/Side.tsx"]} kind${v["words.ts"]}  n${n}`;
};
const SEEDS = +(process.env.SEEDS ?? 8), FROM = +(process.env.FROM ?? 1);

for (let seed = FROM; seed < FROM + SEEDS; seed++) test(`random saves, seed ${seed}`, async () => {
  const dir = join(base, String(seed)), r = rng(seed), pick = <T,>(l: T[]) => l[Math.floor(r() * l.length)]!;
  const names = Object.keys(good), v: Record<string, number> = Object.fromEntries(names.map((n) => [n, 1]));
  const put = (n: string, s: string) => { mkdirSync(dirname(join(dir, n)), { recursive: true }); writeFileSync(join(dir, n), s); };
  for (const n of names) put(n, good[n]!(1));
  put("entry.tsx", `import { createRoot, flushSync } from "${LIB}/index.ts";\nimport { FakeHost } from "${LIB}/fake-host.ts";\nimport App from "./App.tsx";
const host = new FakeHost(); (globalThis as any).fakeHost = host;
flushSync(() => createRoot({ transport: host, classNames: () => ({ style: {}, warnings: [] }), logger: { warn() {}, error() {} } }).render(<App />));\n`);
  const log: string[] = [], did: string[] = [];
  open = await startDev(join(dir, "entry.tsx"), { log: (l) => { log.push(l); } });
  const host = (globalThis as any).fakeHost as FakeHost;
  const out = () => host.text(host.get("out"));
  expect(out()).toBe(text(v, 0));
  const born = host.find((n) => !!n.props.label?.startsWith("s"))!.props.label;
  let n = 0, last = 1;
  const broken = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const f = pick(names), path = join(dir, f), src = good[f]!(v[f]!), how = Math.floor(r() * 10);
    did.push(`${f}:${how}`);
    if (how < 3) { v[f] = ++last; put(f, good[f]!(last)); broken.delete(f); }
    else if (how === 3) { put(f, src.slice(0, Math.floor(r() * src.length))); broken.add(f); }
    else if (how === 4) { put(f, `throw new Error("at load");\n${src}`); broken.add(f); }
    else if (how === 5) { put(f, src.replace(/export (const|function|default)/, "$&oops ")); broken.add(f); }
    else if (how === 6) { rmSync(path, { force: true }); broken.add(f); }
    else if (how === 7) { if (existsSync(path)) { renameSync(path, path + ".bak"); if (r() < 0.5) renameSync(path + ".bak", path); else broken.add(f); } }
    else if (how === 8) { v[f] = ++last; put(f + ".tmp", good[f]!(last)); renameSync(join(dir, f + ".tmp"), path); broken.delete(f); }
    else { put(f, src.replace(/=> \(?</, "=> { throw new Error('render') } ; const never = () => (<")); broken.add(f); }
    if (r() < 0.5) await Bun.sleep(pick([1, 5, 15, 90]));
    if (r() < 0.2) { host.click("add"); n++; }
    if (r() < 0.25 || i === 29) {
      for (const b of [...broken].sort(() => r() - 0.5)) { put(b, good[b]!(v[b]!)); if (r() < 0.5) await Bun.sleep(pick([1, 10, 80])); }
      broken.clear();
      const want = text(v, n), end = Date.now() + 2500;
      while (out() !== want && Date.now() < end) await Bun.sleep(5);
      expect({ i, did: did.slice(-8), shown: out(), log: out() === want ? [] : log.slice(-4) }).toEqual({ i, did: did.slice(-8), shown: want, log: [] });
      expect(host.find((x) => !!x.props.label?.startsWith("s"))!.props.label).toBe(born);
    }
  }
}, 30_000);

test("the player itself, on a copy, with the real host and mpv: saves while music plays", async () => {
  const dir = join(base, "player"), src = join(dir, "apps/player/src"), kid = (pid: number, name: string) => {
    for (const p of readFileSync(`/proc/${pid}/task/${pid}/children`, "utf8").split(" ").filter(Boolean)) if (readFileSync(`/proc/${p}/comm`, "utf8").trim() === name) return +p;
    return 0;
  };
  mkdirSync(dir, { recursive: true }); cpSync(join(ROOT, "apps/player"), join(dir, "apps/player"), { recursive: true, filter: (p) => !p.includes("node_modules") });
  symlinkSync(join(ROOT, "assets"), join(dir, "assets"));
  symlinkSync(join(ROOT, "apps/player/node_modules"), join(dir, "apps/player/node_modules"));
  const album = JSON.parse(readFileSync(join(ROOT, "assets/library.json"), "utf8")).albums[0].id;
  const p = Bun.spawn([process.execPath, join(ROOT, "packages/dev/src/cli.ts"), join(src, "native.tsx")], { cwd: ROOT, stdout: "pipe", stderr: "pipe", env: { ...process.env, NOCHROME_HOST: HOST, NOCHROME_HEADLESS: "1", KILN_NULL: "1", KILN_PLAY: album } });
  let out = "";
  for (const s of [p.stdout, p.stderr]) void (async () => { for await (const c of s) out += new TextDecoder().decode(c); })();
  const until = async (what: RegExp, from = 0) => { for (let i = 0; i < 800 && !what.test(out.slice(from)); i++) await Bun.sleep(10); if (!what.test(out.slice(from))) throw new Error(`no ${what} in:\n${out.slice(-3000)}`); };
  try {
    await until(/ready: save/);
    for (let i = 0; i < 200 && !(kid(p.pid, "mpv") && kid(p.pid, "host")); i++) await Bun.sleep(10);
    const before = [kid(p.pid, "host"), kid(p.pid, "mpv")];
    expect(before.every(Boolean)).toBe(true);
    for (const [name, hurt] of [["App.tsx", "export default ("], ["components/PlayerBar.tsx", "throw new Error('no');"], ["screens/LibraryScreen.tsx", null], ["lib/store.tsx", "}"]] as const) {
      const path = join(src, name), text = readFileSync(path, "utf8");
      let from = out.length;
      for (let i = 0; i < 15; i++) { writeFileSync(path, `${text}\n// ${i}\n`); if (i % 4 === 0) await Bun.sleep(8); }
      await until(/ ms|nothing on screen/, from);
      from = out.length;
      if (hurt === null) rmSync(path); else writeFileSync(path, `${text}\n${hurt}`);
      await until(/keeps the last working version/, from);
      from = out.length; writeFileSync(path, `${text}\n// fixed\n`);
      await until(/ ms|nothing on screen/, from);
    }
    expect(p.exitCode).toBe(null); expect([kid(p.pid, "host"), kid(p.pid, "mpv")]).toEqual(before);
    expect(out).not.toMatch(/restart to see|uncaught|unexpectedly/);
  } finally { p.kill(); await p.exited; }
}, 40_000);
