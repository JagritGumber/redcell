// Reads the part of a theme.css that means something here: `@theme`, variables on `:root`, `@font-face`.
// Everything else is named in a warning with its line, never dropped in silence.

export interface FontFace { family: string; /** As written in `url()`. */ src: string; weight: number; to: number }
export interface Sheet {
  /** Tokens from `@theme`, in order. `--color-*: initial` clears a namespace. */
  theme: [name: string, value: string][];
  /** Variables on `:root`, which tokens may name with `var()`. */
  root: Map<string, string>;
  fonts: FontFace[];
  imports: { spec: string; line: number }[];
  warnings: { line: number; text: string }[];
}

interface Block { head: string; body: string; line: number; bodyLine: number }

/** Top-level statements: `head { body }`, or `head;` with no body. Strings and comments may hold braces. */
export function blocks(css: string, firstLine = 1): (Block & { open: boolean })[] {
  const out: (Block & { open: boolean })[] = [];
  let line = firstLine, start = 0, startLine = line, head = "", headLine = line, bodyLine = line, depth = 0;
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "\n") line++;
    else if (ch === '"' || ch === "'") { for (i++; i < clean.length && clean[i] !== ch; i++) if (clean[i] === "\\") i++; }
    else if (ch === "(" && /\burl$/i.test(clean.slice(Math.max(0, i - 4), i))) {
      const end = clean.indexOf(")", i);
      if (end > 0) i = end;
    } else if (ch === "{") {
      if (!depth++) { head = clean.slice(start, i).trim(); headLine = startLine; start = i + 1; bodyLine = line; }
    } else if (ch === "}") {
      if (depth && !--depth) { out.push({ head, body: clean.slice(start, i), line: headLine, bodyLine, open: true }); start = i + 1; startLine = line; }
    } else if (ch === ";" && !depth) {
      out.push({ head: clean.slice(start, i).trim(), body: "", line: startLine, bodyLine: line, open: false });
      start = i + 1; startLine = line;
    }
    if (!depth && !clean.slice(start, i + 1).trim()) startLine = line;
  }
  const rest = clean.slice(start).trim();
  if (rest) out.push({ head: depth ? head : rest, body: "", line: startLine, bodyLine: line, open: false });
  return out;
}

const declarations = (body: string): [string, string][] =>
  blocks(body).flatMap((b) => {
    const at = b.head.indexOf(":");
    return b.open || at < 1 ? [] : [[b.head.slice(0, at).trim(), b.head.slice(at + 1).trim()] as [string, string]];
  });

const unquote = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, "$2");
const WEIGHTS: Record<string, number> = { normal: 400, bold: 700 };

function fontFace(body: string): FontFace | string {
  const d = new Map(declarations(body));
  const family = unquote(d.get("font-family") ?? "");
  if (!family) return "@font-face needs a font-family";
  if (/italic|oblique/.test(d.get("font-style") ?? "")) return `the italic of "${family}" is not used: italics are not available`;
  // Files split by script: the one with the letters A to Z is the one to load.
  const range = d.get("unicode-range");
  if (range && !range.split(",").some((r) => {
    const m = /^U\+([\da-f?]+)(?:-([\da-f]+))?$/i.exec(r.trim());
    return m && parseInt(m[1]!.replaceAll("?", "0"), 16) <= 0x41 && parseInt(m[2] ?? m[1]!.replaceAll("?", "f"), 16) >= 0x5a;
  })) return "";
  const urls = [...(d.get("src") ?? "").matchAll(/url\(\s*("[^"]*"|'[^']*'|[^)]*)\s*\)/g)].map((m) => unquote(m[1]!));
  const file = urls.find((u) => /\.(ttf|otf|woff2)([?#].*)?$/i.test(u)) ?? urls.find((u) => /\.woff([?#].*)?$/i.test(u));
  if (!file) return `"${family}" needs a src: url() with a ttf, otf, woff2 or woff file`;
  if (/^(https?:)?\/\//.test(file)) return `"${family}" is on the web; download the file and name it here`;
  const [a = 400, b = a] = (d.get("font-weight") ?? "400").split(/\s+/).map((w) => WEIGHTS[w] ?? Number(w));
  if (!(a >= 1 && b <= 1000)) return `"${family}" has a font-weight that is not a number`;
  return { family, src: file.replace(/[?#].*$/, ""), weight: Math.min(a, b), to: Math.max(a, b) };
}

export function readSheet(css: string): Sheet {
  const out: Sheet = { theme: [], root: new Map(), fonts: [], imports: [], warnings: [] };
  for (const b of blocks(css)) {
    const warn = (text: string) => out.warnings.push({ line: b.line, text });
    if (/^@charset\b/.test(b.head)) continue;
    const at = /^@import\s+(?:url\(\s*)?("[^"]*"|'[^']*'|[^\s)]+)/.exec(b.head);
    if (at) {
      const spec = unquote(at[1]!);
      if (spec !== "tailwindcss" && !spec.startsWith("tailwindcss/")) out.imports.push({ spec, line: b.line });
    } else if (/^@theme\b/.test(b.head)) {
      for (const inner of blocks(b.body, b.bodyLine)) {
        const colon = inner.head.indexOf(":");
        if (inner.open) { if (!/^@keyframes\b/.test(inner.head)) out.warnings.push({ line: inner.line, text: `"${inner.head}" inside @theme is ignored` }); }
        else if (inner.head.startsWith("--") && colon > 0) out.theme.push([inner.head.slice(0, colon).trim(), inner.head.slice(colon + 1).trim()]);
        else out.warnings.push({ line: inner.line, text: `"${inner.head}" is not a theme token` });
      }
    } else if (/^(:root|:host|html)(\s*,\s*(:root|:host|html))*$/.test(b.head) && b.open) {
      for (const [name, value] of declarations(b.body)) {
        if (name.startsWith("--")) out.root.set(name, value);
        else warn(`"${name}" on ${b.head} is ignored: style the outermost element instead`);
      }
    } else if (b.head === "@font-face") {
      const f = fontFace(b.body);
      if (typeof f !== "string") out.fonts.push(f);
      else if (f) warn(f);
    } else warn(`"${b.head.replace(/\s+/g, " ").slice(0, 60)}" is ignored: only @theme, :root variables and @font-face are read`);
  }
  return out;
}
