// Watches the files of an app and applies every save to the running window.
import { existsSync, type FSWatcher, realpathSync, watch } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { describe, short } from "./errors.ts";
import { Graph, type Update } from "./graph.ts";
import { connections, install, setErrorListener } from "./refresh.ts";

/** Quiet time that ends a save, so that truncate + write and save-all count once. */
const SETTLE = 4;
/** How long a broken state may last before it is reported: some editors save in steps. */
const GRACE = 60;
const SHOWN_TIMEOUT = 2000;

export interface Reload {
  files: string[];
  /** From the first file change event to the host's `shown`; undefined if nothing on screen changed. */
  ms: number | undefined;
}
export interface DevOptions {
  log?: (line: string) => void;
  onReload?: (r: Reload) => void;
  onError?: (text: string) => void;
}
export interface DevSession { readonly graph: Graph; stop(): void }

const TITLE = { build: "cannot compile", run: "error while loading", render: "render error" };

export async function startDev(entryPath: string, options: DevOptions = {}): Promise<DevSession> {
  const { log = (line) => console.log(line), onReload, onError } = options;
  const entry = realpathSync(resolve(entryPath));
  const graph = new Graph(entry);
  const watchers = new Map<string, FSWatcher>();
  const changed = new Set<string>();
  /** Files whose last version did not work. */
  let retry = new Set<string>();
  let first = 0, last = 0, busy = true, stopped = false, broken = "";
  let wake = () => {};

  const say = (line: string) => log(`[dev] ${line}`);
  const fail = (title: string, text: string, kept: boolean) => {
    if (text === broken) return;
    broken = text;
    say(`${title}: ${text}${kept ? "\n  The window keeps the last working version." : ""}`);
    onError?.(text);
  };

  const event = (path: string) => {
    if (stopped || (!graph.knows(path) && !broken && !graph.missing)) return;
    last = performance.now();
    if (!changed.size) first = last;
    changed.add(path);
    wake();
    if (!busy) void work();
  };

  // Folders, not files: a save by rename replaces the file.
  const watchAll = (more: string[] = []) => {
    const want = new Set([...graph.files(), ...more].map(dirname));
    if (graph.missing) {
      let dir = dirname(graph.missing);
      while (!existsSync(dir)) dir = dirname(dir);
      want.add(dir);
    }
    let grew = false;
    for (const [dir, w] of watchers) if (!want.has(dir) || !existsSync(dir)) { w.close(); watchers.delete(dir); }
    for (const dir of want) {
      if (watchers.has(dir) || !existsSync(dir)) continue;
      const w = watch(dir, (_, name) => { if (name) event(join(dir, String(name))); });
      (w as unknown as { on(event: "error", fn: () => void): void }).on("error", () => { w.close(); watchers.delete(dir); });
      watchers.set(dir, w);
      grew = true;
    }
    return grew;
  };

  const eventWithin = (ms: number) => new Promise<boolean>((done) => {
    if (changed.size) return done(true);
    const timer = setTimeout(() => { wake = () => {}; done(false); }, ms);
    wake = () => { clearTimeout(timer); wake = () => {}; done(true); };
  });
  const settle = async () => {
    for (;;) {
      const now = performance.now(), wait = Math.min(last + SETTLE, first + 25 * SETTLE) - now;
      if (wait <= 0) return;
      await Bun.sleep(Math.ceil(wait));
    }
  };

  const report = (files: string[], start: number, before: Map<object, number>) => {
    const names = files.map(short).join(", ");
    const waits = connections().filter((c) => c.stats.lastSeq > (before.get(c) ?? 0));
    if (!waits.length) { say(`${names}  applied, nothing on screen changed`); onReload?.({ files, ms: undefined }); return; }
    let open = waits.length;
    for (const conn of waits) {
      const seq = conn.stats.lastSeq;
      const end = (ms: number | undefined) => {
        clearTimeout(timer);
        off();
        if (--open) return;
        say(ms === undefined ? `${names}  applied, but the window did not confirm it` : `${names}  ${ms.toFixed(1)} ms`);
        onReload?.({ files, ms });
      };
      const timer = setTimeout(() => end(undefined), SHOWN_TIMEOUT);
      const off = conn.onMessage((m) => { if (m.e === "shown" && m.seq >= seq) end(performance.now() - start); });
      if (conn.stats.shownSeq >= seq) end(performance.now() - start);
    }
  };

  /** Applies changes until there are none left. */
  const work = async () => {
    busy = true;
    const failed = new Set<string>();
    let start = 0;
    try {
      while (changed.size && !stopped) {
        start ||= first;
        await settle();
        const batch = new Set([...changed, ...failed, ...retry]);
        changed.clear();
        const before = new Map(connections().map((c) => [c as object, c.stats.lastSeq]));
        const result = await graph.update(batch);
        if (stopped) return;
        const grew = watchAll();
        if (result.kind === "failed") {
          // Now, not after the wait: the source map goes away with the code that failed.
          const text = describe(result.error, result.file);
          for (const p of batch) if (graph.knows(p)) failed.add(p);
          if (grew && graph.missing && existsSync(graph.missing)) changed.add(graph.missing);
          if (await eventWithin(GRACE)) continue;
          fail(TITLE[result.what], text, true);
          retry = failed;
          return;
        }
        failed.clear();
        retry = new Set();
        await Promise.resolve(); // the commit is flushed in a microtask
        settled(result, start, before);
        start = 0;
      }
    } finally { busy = false; }
    if (changed.size && !stopped) void work();
  };

  const settled = (result: Exclude<Update, { kind: "failed" }>, start: number, before: Map<object, number>) => {
    const was = broken;
    broken = "";
    if (result.kind === "same") { if (was) say("back to the last working version"); return; }
    if (result.files.length) report(result.files, start, before);
    for (const path of result.restart) say(`${short(path)} is used by ${path === entry ? "nothing that can reload" : `${basename(entry)} itself`}: restart to see the change there`);
  };

  install();
  setErrorListener((err) => fail(TITLE.render, describe(err, entry), true));
  const stop = () => {
    stopped = true;
    wake();
    for (const w of watchers.values()) w.close();
    watchers.clear();
  };

  // The first load. Until it works there is no window, so wait for a fix.
  for (;;) {
    let error: { title: string; text: string; file?: string } | undefined;
    changed.clear();
    try {
      await graph.scanEntry();
      const r = await graph.load();
      if (r.kind === "failed") error = { title: TITLE[r.what], text: describe(r.error, r.file), file: r.file };
    } catch (err) { error = { title: TITLE.build, text: describe(err, entry) }; }
    if (!error) break;
    watchAll([...graph.roots, ...(error.file ? [error.file] : [])]);
    fail(error.title, error.text, false);
    await new Promise<void>((done) => { wake = done; });
    wake = () => {};
    if (stopped) return { graph, stop };
    await settle();
  }
  broken = "";
  watchAll();

  // The entry itself loads as usual, except that it gets our instances of the reloadable files.
  if (graph.roots.length) {
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    Bun.plugin({
      name: "nochrome-dev",
      setup(b) {
        b.onLoad({ filter: new RegExp(`^(${graph.roots.map(escape).join("|")})$`) }, ({ path }) => ({ loader: "object", exports: graph.modules.get(path)!.exports }));
      },
    });
  }
  try { await import(entry); } catch (err) { stop(); throw err; }
  busy = false;
  if (changed.size) void work();
  return { graph, stop };
}
