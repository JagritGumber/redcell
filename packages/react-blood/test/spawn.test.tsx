import { expect, test } from "bun:test";
import { join } from "node:path";
import { createRoot, flushSync, SpawnTransport } from "../src/index.ts";
import { classes } from "./util.tsx";

const FAKE = join(import.meta.dir, "../src/fake-host.ts");
const until = async (ok: () => boolean) => { for (let i = 0; i < 500 && !ok(); i++) await Bun.sleep(10); expect(ok()).toBe(true); };
const quiet = { warn() {}, error() {} };

test("a real process over real pipes: ready, commits shown, clean quit", async () => {
  const transport = new SpawnTransport([process.execPath, FAKE]);
  const root = createRoot({ transport, classNames: classes, title: "T", w: 640, h: 480 });
  flushSync(() => root.render(<p>hi</p>));
  expect(await root.host.ready).toEqual({ w: 640, h: 480, scale: 1 });
  await until(() => root.stats.shownSeq === 1);
  root.unmount();
  await until(() => root.host.closed);
});

test("a slow reader: updates wait in order and all arrive", async () => {
  // Sleeps before reading, so the 64 KB pipe fills up, then hands stdin to the fake host.
  const transport = new SpawnTransport(["/bin/sh", "-c", `sleep 0.4; exec "${process.execPath}" "${FAKE}"`]);
  const root = createRoot({ transport, classNames: classes });
  const text = "x".repeat(20_000);
  for (let i = 0; i < 100; i++) flushSync(() => root.render(<p>{`${i}${text}`}</p>));
  expect(transport.queued).toBeGreaterThan(100_000);
  await until(() => root.stats.shownSeq === 100);
  expect(transport.queued).toBe(0);
  expect(root.stats.malformed).toBe(0);
  root.unmount();
  await until(() => root.host.closed);
});

test("a host that exits early", async () => {
  const infos: unknown[] = [];
  const root = createRoot({ transport: new SpawnTransport(["/bin/sh", "-c", "exit 7"]), classNames: classes, logger: quiet });
  root.onClose((i) => { infos.push(i); });
  await until(() => infos.length > 0);
  for (let i = 0; i < 20; i++) flushSync(() => root.render(<p>{i}</p>));
  expect(infos).toEqual([{ code: 7, reason: "exit code 7" }]);
  expect(root.host.ready).rejects.toThrow("exit code 7");
});

test("a missing binary is a clear error", () => {
  expect(() => createRoot({ hostPath: "/nope/host", classNames: classes })).toThrow("cannot start the host /nope/host");
});

test("by default the process ends with the window", async () => {
  const code = `import { createRoot } from ${JSON.stringify(join(import.meta.dir, "../src/index.ts"))};
    const r = createRoot({ hostPath: "/bin/true", classNames: () => ({ style: {}, warnings: [] }) });
    r.onClose(async () => { await Bun.sleep(20); console.log("bye"); });
    setInterval(() => {}, 1000);`;
  const p = Bun.spawn([process.execPath, "-e", code], { stdout: "pipe", stderr: "ignore" });
  expect(await new Response(p.stdout).text()).toBe("bye\n");
  expect(await p.exited).toBe(0);
});

test("without classNames, packages/tailwind resolves the classes, also in a bundle", async () => {
  const dir = join(import.meta.dir, "../../../.cache/tmp/react-blood-bundle");
  const src = `import { createElement } from "react";
    import { createRoot, flushSync } from ${JSON.stringify(join(import.meta.dir, "../src/index.ts"))};
    import { FakeHost } from ${JSON.stringify(FAKE)};
    const fake = new FakeHost();
    const root = createRoot({ transport: fake });
    flushSync(() => root.render(createElement("div", { className: "flex gap-4" })));
    console.log(JSON.stringify(fake.check().style(1)));`;
  await Bun.write(join(dir, "entry.ts"), src);
  const built = await Bun.build({ entrypoints: [join(dir, "entry.ts")], outdir: join(dir, "out"), target: "bun" });
  expect(built.success).toBe(true);
  for (const file of ["entry.ts", "out/entry.js"]) {
    const p = Bun.spawn([process.execPath, join(dir, file)], { stdout: "pipe", stderr: "inherit" });
    const out = await new Response(p.stdout).text();
    expect(JSON.parse(out)).toMatchObject({ d: "row" });
  }
});
