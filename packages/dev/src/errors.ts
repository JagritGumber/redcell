// Turns errors from builds and from evaluated modules into text with the place in the source.
import { readFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { relative } from "node:path";

interface Entry { path: string; json: string; shift: number; map?: SourceMap }
const maps = new Map<string, Entry>();
// A map lives as long as the code it belongs to.
const gone = new FinalizationRegistry<string>((url) => { maps.delete(url); });

export function rememberMap(code: object, url: string, path: string, json: string, shift: number) {
  maps.set(url, { path, json, shift });
  gone.register(code, url);
}
export const mapCount = () => maps.size;

export const short = (path: string) => { const r = relative(process.cwd(), path); return r.startsWith("..") ? path : r; };

const FRAME = /(\/[^\s():]+\?v=\d+):(\d+):(\d+)/g;

function original(url: string, line: number, column: number) {
  const m = maps.get(url);
  if (!m) return undefined;
  m.map ??= new SourceMap(JSON.parse(m.json));
  const e = m.map.findEntry(line - 1 - m.shift, column - 1) as { originalLine?: number; originalColumn?: number };
  return e.originalLine === undefined ? undefined : { path: m.path, line: e.originalLine + 1, column: (e.originalColumn ?? 0) + 1 };
}

/** A stack trace that names source lines, without the frames of React and of this tool. */
export function sourceStack(err: Error): string[] {
  const out: string[] = [];
  for (const line of (err.stack ?? "").split("\n")) {
    const at = /^\s*at /.test(line);
    if (!at) continue;
    const mapped = line.replace(FRAME, (all, url: string, l: string, c: string) => {
      const o = original(url, +l, +c);
      return o ? `${short(o.path)}:${o.line}:${o.column}` : all;
    });
    if (mapped !== line) out.push(mapped.trim().replace("at anonymous (", "at ("));
  }
  return out;
}

/** The first source place in a stack: `src/Row.tsx:12:5`. */
export const placeIn = (err: Error) => /\(?([^\s()]+:\d+:\d+)\)?$/.exec(sourceStack(err)[0] ?? "")?.[1];

function excerpt(text: string, column: number) {
  const pad = text.length - text.trimStart().length;
  return `    ${text.trim()}\n    ${" ".repeat(Math.max(0, column - 1 - pad))}^`;
}

function lineOf(path: string, line: number) { try { return readFileSync(path, "utf8").split("\n")[line - 1]; } catch { return undefined; } }

function buildText(m: BuildMessage) {
  const p = m.position;
  if (!p) return m.message;
  return `${short(p.file.replace(/^file:/, ""))}:${p.line}:${p.column}\n  ${m.message}\n${excerpt(p.lineText, p.column)}`;
}

export function describe(err: unknown, file: string): string {
  if (err instanceof AggregateError && err.errors.length) return (err.errors as BuildMessage[]).slice(0, 5).map(buildText).join("\n");
  if (err && typeof err === "object" && "position" in err) return buildText(err as BuildMessage);
  if (!(err instanceof Error)) return `${short(file)}\n  ${String(err)}`;
  const stack = sourceStack(err);
  const at = /\(?([^\s()]+):(\d+):(\d+)\)?$/.exec(stack[0] ?? "");
  if (!at) return `${short(file)}\n  ${err.name}: ${err.message}`;
  const text = lineOf(at[1]!, +at[2]!);
  return [`${at[1]}:${at[2]}:${at[3]}`, `  ${err.name}: ${err.message}`, ...(text ? [excerpt(text, +at[3]!)] : []), ...stack.slice(1, 6).map((s) => `    ${s}`)].join("\n");
}
