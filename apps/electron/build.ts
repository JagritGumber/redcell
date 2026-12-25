// Production builds of Kiln and the counter -> dist/electron.   bun build.ts [kiln|counter]
// The page (JS and CSS) comes from apps/electrobun/scripts/page.ts, so both web versions ship the same one.
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { packager } from "@electron/packager";

const here = import.meta.dir, root = resolve(here, "../.."), out = join(root, "dist/electron");
const { devDependencies } = await Bun.file(join(here, "package.json")).json();

async function bundle(entry: string, outdir: string, name: string, format: "esm" | "cjs") {
  const r = await Bun.build({
    entrypoints: [entry], outdir, target: "node", format, minify: true, external: ["electron"], naming: name,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!r.success) throw new AggregateError(r.logs, `bundling ${entry} failed`);
}

async function page(entry: string, css: string, template: string, dir: string, title: string, ...flags: string[]) {
  const p = Bun.spawnSync(["bun", join(root, "apps/electrobun/scripts/page.ts"), entry, css, template, dir, title, ...flags], { stdio: ["ignore", "inherit", "inherit"] });
  if (!p.success) throw new Error("the page did not build");
  const html = await Bun.file(join(dir, "index.html")).text();
  if (!html.includes(`<title>${title}</title>`) || html.includes("@font-face") !== flags.includes("--assets")) throw new Error("page.ts changed its arguments; adapt this call");
}

async function pack(name: string, dir: string, extraResource: string[]) {
  await Bun.write(join(dir, "package.json"), JSON.stringify({ name: name.toLowerCase(), productName: name, version: "1.0.0", type: "module", main: "main.js" }));
  // What `electron-packager` does by default: the whole runtime, all locales, the app in app.asar.
  await packager({
    dir, out, name, executableName: name, platform: "linux", arch: "x64", asar: true, overwrite: true, prune: false,
    electronVersion: devDependencies.electron, extraResource, tmpdir: join(root, ".cache/tmp/packager"),
    download: { cacheRoot: join(root, ".cache/electron") },
  });
  console.log(`${name}: ${(await readdir(join(out, `${name}-linux-x64`))).length} entries in dist/electron/${name}-linux-x64`);
}

async function kiln() {
  const dir = join(here, "stage/kiln");
  await rm(dir, { recursive: true, force: true });
  await page(join(here, "src/page.tsx"), join(here, "src/page.css"), join(here, "src/page.html"), join(dir, "page"), "Kiln", "--assets");
  await bundle(join(here, "src/main.ts"), dir, "main.js", "esm");
  await bundle(join(here, "src/preload.ts"), dir, "preload.cjs", "cjs");
  // mpv has to open the music, and it cannot read inside an asar.
  await pack("Kiln", dir, [join(root, "assets/library.json"), join(root, "assets/music")]);
}

async function counter() {
  const dir = join(here, "stage/counter");
  await rm(dir, { recursive: true, force: true });
  await page(join(root, "apps/electrobun/counter/page.tsx"), join(root, "apps/electrobun/counter/page.css"), join(here, "src/page.html"), join(dir, "page"), "Counter");
  await bundle(join(here, "counter/main.ts"), dir, "main.js", "esm");
  await pack("Counter", dir, []);
}

await mkdir(out, { recursive: true });
const only = process.argv[2];
if (only !== "counter") await kiln();
if (only !== "kiln") await counter();
