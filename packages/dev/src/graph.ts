// The reloadable modules of an app. Each file is compiled on its own by Bun.build and evaluated as a
// function, so a save re-runs that file and, unless it only exports components, the files that use it.
import { existsSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import * as React from "react";
import { isComponent, refresh, type Registration, signHook, signature } from "./refresh.ts";
import { rememberMap, short } from "./errors.ts";

type Exports = Record<string, unknown>;
type Context = React.Context<unknown> & { _currentValue: unknown; _currentValue2: unknown };

interface Compiled {
  run: Fn;
  /** Import path as written to the file it means. */
  names: Map<string, string>;
  /** Imported files that are reloadable, and imports shared with the entry. */
  local: Set<string>;
  shared: Set<string>;
  /** Other files compiled in, such as JSON. */
  assets: Set<string>;
  /** Set if Bun could not sign the hooks in this file: then any edit of it resets their users. */
  hookKey?: string;
}
type Fn = (...args: unknown[]) => void;
interface Module { path: string; compiled: Compiled; exports: Exports; contexts: Context[]; ran: boolean }

export type Update =
  | { kind: "same" }
  | { kind: "done"; files: string[]; restart: string[] }
  | { kind: "failed"; what: "build" | "run" | "render"; file: string; error: unknown };

const SCRIPT = /\.[cm]?[jt]sx?$/;
const FILE_URL = /\.(png|jpe?g|gif|webp|avif|svg|ico|ttf|otf|woff2?|mp3|ogg|opus|flac|wav)$/i;
const EXTENSIONS = ["", ".tsx", ".ts", ".jsx", ".js", ".mts", ".mjs", ".json"];

const packages = resolve(import.meta.dir, "../..");
// One instance each, shared between the entry and all reloads.
const SHARED = ["react-blood", "tailwind", "audio", "protocol", "dev/src"].map((p) => join(packages, p) + sep);
const isShared = (path: string) => path.includes(`${sep}node_modules${sep}`) || SHARED.some((p) => path.startsWith(p));

const isFile = (p: string) => { try { return statSync(p).isFile(); } catch { return false; } };

export class MissingImport extends Error {
  constructor(readonly target: string, spec: string) { super(`Cannot find "${spec}"`); }
}

/** Own lookup for relative paths, because Bun caches folder listings and would miss new files. */
function find(spec: string, from: string): string {
  if (!/^\.{0,2}\//.test(spec)) return Bun.resolveSync(spec, from);
  const base = resolve(from, spec);
  for (const ext of EXTENSIONS) if (isFile(base + ext)) return realpathSync(base + ext);
  for (const ext of EXTENSIONS.slice(1)) if (isFile(join(base, "index" + ext))) return realpathSync(join(base, "index" + ext));
  throw new MissingImport(base, spec);
}

const hashFile = async (path: string) => Bun.hash(await Bun.file(path).bytes());

let generation = 0;

async function compile(path: string, source: string): Promise<Compiled> {
  if (!/\.[cm]?ts$/.test(path)) return build(path, source, path.endsWith("x") ? (path.endsWith("jsx") ? "jsx" : "tsx") : "jsx");
  // Bun signs hooks only in JSX files. Most .ts files are valid .tsx; `<T>x` casts and `<T>() =>` are not.
  return build(path, source, "tsx").catch(async () => ({ ...(await build(path, source, "ts")), hookKey: String(Bun.hash(source)) }));
}

async function build(path: string, source: string, loader: "tsx" | "ts" | "jsx"): Promise<Compiled> {
  const names = new Map<string, string>(), local = new Set<string>(), shared = new Set<string>(), assets = new Set<string>();
  let missing: MissingImport | undefined;
  const built = await Bun.build({
    entrypoints: [path], format: "cjs", target: "bun", sourcemap: "external", reactFastRefresh: true,
    plugins: [{
      name: "nochrome-dev",
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path: spec, kind }) => {
          if (kind.startsWith("entry-point")) return { path };
          let target: string;
          try { target = find(spec, dirname(path)); } catch (err) {
            if (err instanceof MissingImport) missing ??= err;
            throw err;
          }
          if (!target.startsWith(sep) || isShared(target)) shared.add(target);
          else if (SCRIPT.test(target)) local.add(target);
          else { assets.add(target); return { path: target }; }
          names.set(spec, target);
          return { path: spec, external: true };
        });
        b.onLoad({ filter: SCRIPT }, () => ({ contents: source, loader }));
        b.onLoad({ filter: FILE_URL }, (a) => ({ contents: `export default ${JSON.stringify(a.path)}`, loader: "js" }));
      },
    }],
  }).catch((err) => { throw missing ?? err; });

  let code = await built.outputs.find((o) => o.kind === "entry-point")!.text();
  code = code.slice(code.indexOf("\n") + 1) // the "@bun-cjs" line
    // Bun 1.4.0 declares `export default function X` with hooks twice, as const and as var.
    .replace(/^const (\w+)(?= = _s\d*\(function \1\()/gm, "var   $1");
  for (const dep of names.keys()) code = code.replaceAll(`import(${JSON.stringify(dep)})`, `$load$(${JSON.stringify(dep)})`);
  const url = `${path}?v=${++generation}`;
  const run = new Function("$RefreshReg$", "$RefreshSig$", "$load$", "exports", "require", "module", "__filename", "__dirname",
    `return ${code.trimStart().replace(/\)\s*(\/\/# debugId=.*\s*)?$/, ")")}.apply(this, [exports, require, module, __filename, __dirname]);\n//# sourceURL=${url}`) as Fn;
  // Two lines for the function header, less the line cut off above.
  const map = await built.outputs.find((o) => o.kind === "sourcemap")?.text();
  if (map) rememberMap(run, url, path, map, 1);
  return { run, names, local, shared, assets };
}

/** What an importer sees: always the newest exports, also through an import cycle. */
function liveView(module: Module): Exports {
  const read = (key: string | symbol) => {
    if (key === "__esModule") return true;
    if (key in module.exports || !module.ran || typeof key === "symbol" || key === "then") return module.exports[key as string];
    throw new SyntaxError(`${short(module.path)} has no export "${key}"`);
  };
  const view = Object.create(new Proxy({}, { get: (_, key) => read(key), has: (_, key) => key in module.exports })) as Exports;
  for (const key of Object.keys(module.exports)) Object.defineProperty(view, key, { get: () => read(key), enumerable: true });
  return view;
}

// React rejects a wrong element type outside of any component, where it would take the whole app down.
const checked = new WeakMap<object, Exports>();
function checkedJsx(ns: Exports): Exports {
  let out = checked.get(ns);
  if (out) return out;
  out = {};
  for (const name of ["jsxDEV", "jsx", "jsxs"]) {
    const make = ns[name] as ((type: unknown, ...rest: unknown[]) => unknown) | undefined;
    if (make) out[name] = (type: unknown, ...rest: unknown[]) => {
      if (type == null || (typeof type === "object" && !("$$typeof" in type))) throw new TypeError(`an element type is ${type === undefined ? "undefined" : JSON.stringify(type)}; is it exported?`);
      return make(type, ...rest);
    };
  }
  checked.set(ns, out);
  return out;
}

function sharedView(ns: Exports, replace: Exports = {}): Exports {
  const view: Exports = {};
  for (const key of Object.keys(ns)) Object.defineProperty(view, key, { get: () => (key in replace ? replace[key] : ns[key]), enumerable: true });
  return Object.defineProperty(view, "__esModule", { value: true });
}

const onlyComponents = (e: Exports) => Object.keys(e).length > 0 && Object.values(e).every(isComponent);
/** The refresh id a component goes by. The first one counts, as in react-refresh. */
const idOf = new WeakMap<object, string>();
/** Whether an importer that keeps the old exports would miss the new ones. */
const moved = (a: Exports, b: Exports) => Object.keys(a).some((k) => isComponent(a[k]) && isComponent(b[k]) && idOf.get(a[k] as object) !== idOf.get(b[k] as object));
const sameKeys = (a: Exports, b: Exports) => Object.keys(a).sort().join() === Object.keys(b).sort().join();

export class Graph {
  readonly modules = new Map<string, Module>();
  /** Files the entry imports. */
  readonly roots: string[] = [];
  /** A path that an import needs and that does not exist. */
  missing: string | undefined;
  #shared = new Map<string, Exports>();
  #hashes = new Map<string, number | bigint>();

  constructor(readonly entry: string) {}

  knows(path: string) { return path === this.entry || this.#hashes.has(path); }
  files() { return [this.entry, ...this.#hashes.keys()]; }

  /** Finds what the entry imports. Files of ours become reloadable, the rest loads as usual. */
  async scanEntry() {
    const source = await Bun.file(this.entry).text();
    const loader = this.entry.endsWith("x") ? "tsx" : "ts";
    this.roots.length = 0;
    for (const { path } of new Bun.Transpiler({ loader }).scanImports(source)) {
      if (!/^\.{0,2}\//.test(path)) continue;
      let target: string;
      try { target = find(path, dirname(this.entry)); } catch (err) { this.missing = (err as MissingImport).target; throw err; }
      if (SCRIPT.test(target) && !isShared(target) && !this.roots.includes(target)) this.roots.push(target);
    }
  }

  async load(): Promise<Update> { return this.update(this.roots); }

  /** Applies the current content of `paths`. Either everything takes effect or nothing does. */
  async update(paths: Iterable<string>): Promise<Update> {
    this.missing = undefined;
    const staged = new Map<string, Compiled>();
    const hashes = new Map<string, number | bigint>();
    const files: string[] = [];
    const restart: string[] = [];
    const queue: string[] = [];

    for (const path of new Set(paths)) {
      if (path === this.entry) { restart.push(path); continue; }
      if (!this.modules.has(path) && !this.#hashes.has(path) && !this.roots.includes(path)) continue;
      const hash = existsSync(path) ? await hashFile(path).catch(() => -1) : -1;
      if (hash === this.#hashes.get(path)) continue;
      files.push(path);
      if (SCRIPT.test(path)) queue.push(path);
      else {
        hashes.set(path, hash);
        for (const m of this.modules.values()) if (m.compiled.assets.has(path)) queue.push(m.path);
      }
    }
    if (!files.length) return restart.length ? { kind: "done", files: [], restart } : { kind: "same" };

    let file = "";
    try {
      while (queue.length) {
        file = queue.pop()!;
        if (staged.has(file)) continue;
        const bytes = await Bun.file(file).bytes().catch((err) => {
          // A file that is gone is fine once nothing imports it.
          if (this.modules.has(file)) return null;
          throw err;
        });
        if (!bytes) continue;
        const source = new TextDecoder().decode(bytes);
        // Usually the first half of a save.
        if (!source.trim() && this.modules.has(file)) throw new Error("The file is empty");
        const compiled = await compile(file, source);
        staged.set(file, compiled);
        hashes.set(file, Bun.hash(bytes));
        for (const a of compiled.assets) if (!hashes.has(a)) hashes.set(a, await hashFile(a));
        for (const dep of compiled.shared) if (!this.#shared.has(dep)) this.#shared.set(dep, (await import(dep)) as Exports);
        for (const dep of compiled.local) if (!this.modules.has(dep) && !staged.has(dep)) queue.push(dep);
      }
      for (const path of files) {
        if (!SCRIPT.test(path) || staged.has(path)) continue;
        const user = [...this.modules.keys()].find((p) => (staged.get(p) ?? this.modules.get(p)!.compiled).local.has(path));
        if (user || this.roots.includes(path)) { this.missing = file = path; throw new Error(`The file is gone, but ${user ?? this.entry} imports it`); }
      }
    } catch (error) {
      if (error instanceof MissingImport) this.missing = error.target;
      return { kind: "failed", what: "build", file, error };
    }
    return this.#apply(files, staged, hashes, restart);
  }

  // Synchronous from here on, so no event can see a half-applied state.
  #apply(files: string[], staged: Map<string, Compiled>, hashes: Map<string, number | bigint>, restart: string[]): Update {
    const compiledOf = (path: string) => staged.get(path) ?? this.modules.get(path)?.compiled;
    const order: string[] = [];
    const importers = new Map<string, string[]>();
    const seen = new Set<string>();
    const visit = (path: string) => {
      if (seen.has(path)) return;
      seen.add(path);
      for (const dep of compiledOf(path)?.local ?? []) {
        importers.set(dep, [...(importers.get(dep) ?? []), path]);
        visit(dep);
      }
      order.push(path);
    };
    this.roots.forEach(visit);

    const saved = new Map<string, Module | undefined>();
    const undo = () => {
      for (const [path, old] of saved) if (old) Object.assign(this.modules.get(path)!, old); else this.modules.delete(path);
    };
    for (const path of order) {
      if (this.modules.has(path)) continue;
      saved.set(path, undefined);
      this.modules.set(path, { path, compiled: compiledOf(path)!, exports: {}, contexts: [], ran: false });
    }
    const types: Registration[] = [];
    const defaults: [Context, unknown][] = [];
    const dirty = new Set(staged.keys());
    // Dependencies come first. A second pass is only needed when a change runs around an import cycle.
    for (let pass = 0; pass < 2 && dirty.size; pass++) {
      for (const path of order) {
        if (!dirty.delete(path)) continue;
        const module = this.modules.get(path)!;
        const before = module.ran ? module.exports : undefined;
        if (!saved.has(path)) saved.set(path, { ...module });
        module.compiled = compiledOf(path)!;
        try { this.#name(module, before ?? {}, this.#run(module, defaults), types); } catch (error) {
          undo();
          return { kind: "failed", what: "run", file: path, error };
        }
        if (!before || pass) continue;
        const contained = onlyComponents(before) && onlyComponents(module.exports) && !moved(before, module.exports);
        if (!contained || !sameKeys(before, module.exports)) for (const i of importers.get(path) ?? []) dirty.add(i);
        if (!contained && this.roots.includes(path) && !restart.includes(path)) restart.push(path);
      }
    }

    const failed = refresh(types, undo);
    if (failed) return { kind: "failed", what: "render", file: files[0]!, error: failed.error };

    for (const [context, value] of defaults) context._currentValue = context._currentValue2 = value;
    for (const [path, hash] of hashes) this.#hashes.set(path, hash);
    for (const path of this.modules.keys()) if (!seen.has(path)) this.modules.delete(path);
    const used = new Set(this.modules.keys());
    for (const m of this.modules.values()) for (const a of m.compiled.assets) used.add(a);
    for (const path of this.#hashes.keys()) if (!used.has(path)) this.#hashes.delete(path);
    return { kind: "done", files, restart };
  }

  /** Names the components of a module that just ran. `before` must not be seen by #run: the code it runs keeps its scope alive. */
  #name({ path, exports }: Module, before: Exports, own: Registration[], types: Registration[]) {
    const exported = Object.entries(exports).filter(([, value]) => isComponent(value));
    // Importers know an export, not its name in the file: under a new name it is still the same component,
    // unless another one has the old name now.
    const renamed = exported.flatMap(([key, value]): Registration[] => {
      const id = isComponent(before[key]) ? idOf.get(before[key] as object) : undefined;
      return id && !own.some(([type, other]) => other === id && type !== value) ? [[value, id]] : [];
    });
    for (const r of [...renamed, ...own, ...exported.map(([key, value]): Registration => [value, `${path}#export:${key}`])]) {
      types.push(r);
      if (!idOf.has(r[0] as object)) idOf.set(r[0] as object, r[1]);
    }
  }

  #run(module: Module, defaults: [Context, unknown][]): Registration[] {
    const { path, compiled, contexts: known } = module;
    const own: Registration[] = [];
    const contexts: Context[] = [];
    // A context keeps its identity, or every provider below which the app lives would remount.
    const createContext = (value: unknown) => {
      const old = known[contexts.length];
      const context = old ?? (React.createContext(value) as Context);
      if (old) defaults.push([old, value]);
      contexts.push(context);
      return context;
    };
    const require = (spec: string) => {
      const dep = compiled.names.get(spec) ?? spec;
      const own = this.modules.get(dep);
      if (own) return liveView(own);
      const ns = this.#shared.get(dep);
      if (!ns) throw new Error(`Cannot find "${spec}"`);
      if (ns.jsxDEV || ns.jsxs) return sharedView(ns, checkedJsx(ns));
      if (ns.createContext !== React.createContext) return sharedView(ns);
      return sharedView(ns, { createContext, default: Object.create(ns.default as object, { createContext: { value: createContext } }) });
    };
    const box = { exports: {} as Exports };
    compiled.run.call(undefined,
      (type: unknown, id: string) => { if (isComponent(type)) own.push([type, `${path}#${id}`]); },
      signature, async (dep: string) => require(dep), box.exports, require, box, path, dirname(path));
    module.exports = box.exports;
    module.ran = true;
    module.contexts = contexts;
    for (const [key, value] of Object.entries(box.exports)) if (compiled.hookKey && /^use[A-Z]/.test(key)) signHook(value, compiled.hookKey);
    return own;
  }
}
