// Builds the one HTML file the webview loads: minified production React and Tailwind inlined, so the
// page is a single request. Fonts are preloaded. Covers are not: that held back the first frame by
// about 90 ms and did not show them earlier.
//   bun scripts/page.ts ENTRY.tsx ENTRY.css TEMPLATE.html OUTDIR TITLE [--assets]
import { cp, mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

const [entry, css, template, out] = process.argv.slice(2, 6).map((a) => resolve(a));
const [title, flag] = process.argv.slice(6);
const assets = resolve(import.meta.dir, "../../../assets");
await rm(out!, { recursive: true, force: true });
await mkdir(out!, { recursive: true });

const js = await Bun.build({
  entrypoints: [entry!], target: "browser", format: "esm", minify: true, sourcemap: "none",
  define: { "process.env.NODE_ENV": '"production"' },
});
if (!js.success) throw new AggregateError(js.logs, "page bundle failed");
const code = (await js.outputs[0]!.text()).replaceAll("</script", "<\\/script");

let head = "", faces = "";
if (flag === "--assets") {
  const fonts: { path: string; weight: number; family: string }[] = await Bun.file(join(assets, "fonts/fonts.json")).json();
  await mkdir(join(out!, "fonts"));
  for (const f of fonts) {
    await cp(join(assets, f.path), join(out!, f.path));
    faces += `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-display:block;src:url("${f.path}")}`;
    head += `<link rel="preload" as="font" href="${f.path}" crossorigin>`;
  }
  await cp(join(assets, "covers"), join(out!, "covers"), { recursive: true });
}

const tailwind = Bun.spawnSync(["bun", "x", "--no-install", "tailwindcss", "-i", css!, "--minify"], {
  cwd: resolve(import.meta.dir, ".."), stderr: "pipe",
});
if (!tailwind.success) throw new Error(tailwind.stderr.toString());
const styles = faces + tailwind.stdout.toString();

const html = (await Bun.file(template!).text())
  .replace("<!--title-->", () => title!).replace("<!--preload-->", () => head).replace("/*css*/", () => styles).replace("/*js*/", () => code);
await Bun.write(join(out!, "index.html"), html);
console.log(`page: ${(html.length / 1024).toFixed(0)} KB html (js ${(code.length / 1024).toFixed(0)}, css ${(styles.length / 1024).toFixed(0)})`);
