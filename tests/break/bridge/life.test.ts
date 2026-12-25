// Real processes: the player with the real host (no window) and mpv (no sound). Whatever dies, in
// whatever way and at whatever moment, the others go too and leave nothing behind.
import { afterEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { alive, HOST, ROOT, rng } from "./lib.ts";

const APP = join(ROOT, "apps/player/src/native.tsx");
const album = JSON.parse(readFileSync(join(ROOT, "assets/library.json"), "utf8")).albums[0].id;
const comm = (pid: number) => { try { return readFileSync(`/proc/${pid}/comm`, "utf8").trim(); } catch { return ""; } };
const kids = (pid: number): number[] => {
  const out: number[] = [];
  try { for (const t of readdirSync(`/proc/${pid}/task`)) out.push(...readFileSync(`/proc/${pid}/task/${t}/children`, "utf8").split(" ").filter(Boolean).map(Number)); } catch {}
  return out;
};
const until = async (ok: () => boolean, ms = 6000) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await Bun.sleep(5); return ok(); };
const mine = new Set<number>();
afterEach(() => { for (const p of mine) if (alive(p)) process.kill(p, "SIGKILL"); mine.clear(); });

function start(cmd: string[] = [process.execPath, APP]) {
  // setsid: its own process group, as a job in a terminal has.
  const app = Bun.spawn(["setsid", ...cmd], { stdin: "ignore", stdout: "ignore", stderr: "ignore", env: { ...process.env, NOCHROME_HOST: HOST, NOCHROME_HEADLESS: "1", KILN_NULL: "1", KILN_PLAY: album } });
  mine.add(app.pid);
  const find = (name: string) => kids(app.pid).find((p) => comm(p) === name);
  return { app, pid: app.pid, find };
}
async function ready(s: ReturnType<typeof start>) {
  expect(await until(() => !!s.find("host") && !!s.find("mpv"))).toBe(true);
  await Bun.sleep(150);
  const host = s.find("host")!, mpv = s.find("mpv")!;
  mine.add(host); mine.add(mpv);
  return { app: s.pid, host, mpv };
}
const left = (p: Record<string, number>) => Object.entries(p).filter(([, pid]) => alive(pid)).map(([n]) => n);
const sockets = (pid: number) => readdirSync(process.env.XDG_RUNTIME_DIR!).filter((f) => f.startsWith(`kiln-${pid}-`));

for (const victim of ["app", "host"] as const) for (const sig of ["SIGKILL", "SIGTERM", "SIGHUP", "SIGINT"] as const) {
  test(`${sig} to the ${victim} ends all three`, async () => {
    const p = await ready(start());
    process.kill(p[victim], sig);
    await until(() => !left(p).length);
    expect(left(p)).toEqual([]);
  }, 15_000);
}
for (const sig of ["SIGINT", "SIGHUP"] as const) test(`${sig} to the whole group, as from a terminal`, async () => {
  const p = await ready(start());
  process.kill(-p.app, sig);
  await until(() => !left(p).length);
  expect(left(p)).toEqual([]);
}, 15_000);

test("mpv killed: the window stays", async () => {
  const p = await ready(start());
  process.kill(p.mpv, "SIGKILL"); await Bun.sleep(300);
  expect(left(p)).toEqual(["app", "host"]);
}, 15_000);

test("the app killed at 12 moments while it starts", async () => {
  const r = rng(7);
  for (let i = 0; i < 12; i++) {
    const s = start(), seen = new Set<number>(), stop = Date.now() + r() * 450;
    while (Date.now() < stop) { for (const k of kids(s.pid)) { seen.add(k); mine.add(k); } await Bun.sleep(2); }
    for (const k of kids(s.pid)) { seen.add(k); mine.add(k); }
    process.kill(s.pid, "SIGKILL");
    await until(() => ![...seen].some(alive));
    expect({ i, left: [...seen].filter(alive).map(comm) }).toEqual({ i, left: [] });
  }
}, 50_000);

test("a socket name left by a killed app is removed by the next one", async () => {
  const s = start();
  await until(() => sockets(s.pid).length > 0);
  process.kill(s.pid, "SIGKILL"); await until(() => !alive(s.pid));
  const p = await ready(start());
  expect(sockets(s.pid)).toEqual([]);
  process.kill(p.app, "SIGTERM"); await until(() => !left(p).length);
}, 15_000);

test("a stopped app that is then killed, and a host that hangs", async () => {
  const a = await ready(start());
  process.kill(a.app, "SIGSTOP"); await Bun.sleep(300); process.kill(a.app, "SIGKILL");
  await until(() => !left(a).length); expect(left(a)).toEqual([]);
  const b = await ready(start());
  process.kill(b.host, "SIGSTOP"); process.kill(b.app, "SIGTERM"); await until(() => !alive(b.app));
  process.kill(b.host, "SIGCONT");
  await until(() => !left(b).length); expect(left(b)).toEqual([]);
}, 20_000);

/** An app that renders without pause, against a host that is a shell or bun one-liner. */
async function flood(host: string[]) {
  const code = `import { createRoot, SpawnTransport, flushSync } from ${JSON.stringify(join(ROOT, "packages/react-blood/src/index.ts"))};
    import { createElement as h } from "react";
    const t = new SpawnTransport(${JSON.stringify(host)});
    const root = createRoot({ transport: t, exitOnClose: true, classNames: () => ({ style: {}, warnings: [] }) });
    let closes = 0; root.onClose((i) => { closes++; console.log("closed", closes, i.code); });
    let n = 0; setInterval(() => { for (let i = 0; i < 20; i++) flushSync(() => root.render(h("p", null, "x".repeat(2000) + n++))); }, 0);`;
  const p = Bun.spawn([process.execPath, "-e", code], { stdout: "pipe", stderr: "pipe", cwd: ROOT });
  mine.add(p.pid);
  const [out, code_] = await Promise.all([new Response(p.stdout).text(), p.exited]);
  return { out: out.trim(), code: code_ };
}
const node = (js: string) => [process.execPath, "-e", js];
test("the window closes, the host dies, stdin or stdout closes, all in the middle of commits", async () => {
  const ready_ = `console.log('{"e":"ready","w":1,"h":1,"scale":1}');`;
  // Says closed and keeps reading; says closed and never reads again; dies half way through a line.
  expect(await flood(node(`${ready_} setTimeout(() => console.log('{"e":"closed"}'), 80); for await (const _ of Bun.stdin.stream()); `))).toEqual({ out: "closed 1 0", code: 0 });
  expect(await flood(node(`${ready_} setTimeout(() => console.log('{"e":"closed"}'), 80); setInterval(() => {}, 1000);`))).toEqual({ out: "closed 1 0", code: 0 });
  expect(await flood(["/bin/sh", "-c", `printf '{"e":"rea'; head -c 100000 >/dev/null; exit 3`])).toEqual({ out: "closed 1 3", code: 1 });
  expect(await flood(["/bin/sh", "-c", "exec <&-; sleep 20"])).toMatchObject({ code: 1 });
  expect(await flood(["/bin/sh", "-c", "exec >&-; head -c 300000 >/dev/null"])).toEqual({ out: "closed 1 0", code: 0 });
}, 20_000);

test("nobody reads the host's stdout: it waits, then goes on; stdout closed: it ends", async () => {
  const { stdin, stdout, pid, exited } = Bun.spawn([HOST], { stdin: "pipe", stdout: "pipe", stderr: "ignore", env: { ...process.env, NOCHROME_HEADLESS: "1" } });
  mine.add(pid);
  stdin.write('{"hello":{"title":"t","w":100,"h":100}}\n');
  for (let i = 1; i <= 6000; i++) stdin.write(`{"seq":${i},"ops":[["r",1,${i}],["r",2,${i}]]}\n`); // two errors each
  void stdin.flush();
  await Bun.sleep(1000);
  let text = "";
  const reader = stdout.getReader(), end = Date.now() + 8000, dec = new TextDecoder();
  while (!/"shown","seq":6000,/.test(text) && Date.now() < end) { const { value, done } = await reader.read(); if (done) break; text += dec.decode(value); }
  expect(text.match(/"e":"err"/g)!.length).toBe(12000);
  await reader.cancel();
  stdin.write('{"seq":6001,"ops":[]}\n'); void stdin.flush();
  expect(await Promise.race([exited, Bun.sleep(3000).then(() => "still there")])).toBe(0);
}, 15_000);
