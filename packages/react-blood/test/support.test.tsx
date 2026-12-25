// Nothing may be ignored in silence: every prop React knows and every HTML element works, is a hint
// without a visible effect, or is named in a warning.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { HINTS, USED } from "../src/props.ts";
import { FakeHost } from "../src/fake-host.ts";
import { createRoot, flushSync } from "../src/index.ts";

/** Renders one element and returns the warnings. */
function complaints(el: React.ReactNode): string[] {
  const said: string[] = [];
  const root = createRoot({ transport: new FakeHost(), exitOnClose: false, logger: { warn: (m) => { said.push(m); }, error: (m) => { said.push(m); } } });
  flushSync(() => root.render(el));
  root.unmount();
  return said;
}

const dom = readFileSync(new URL("../../../node_modules/react-dom/cjs/react-dom-client.development.js", import.meta.url), "utf8");
const table = dom.slice(dom.indexOf("possibleStandardNames = {"));
const PROPS = [...new Set([...table.slice(0, table.indexOf("}")).matchAll(/: "([\w:-]+)"/g)].map((m) => m[1]!))];
/** SVG attributes go into the SVG document as they are. */
const svg = new Set(PROPS.filter((p) => /^(xlink|xml|xmlns|fe|stroke|fill|font[A-Z]|glyph|clip|marker|kerning|horiz|vert|v[A-Z]|unicode|underline|overline|strike|text[A-Z]|cap|x[A-Z\d]|y[A-Z\d]|[a-z]\d?$|d[xy]$|[crf][xyr]$)/.test(p) || /[a-z][A-Z]\w*(Units|Scale|Angle|Length|Deviation|Constant|Exponent|Transform|Offset|Count|Dur|Alpha|Filters?|Rendering|Interpolation\w*|Baseline|Mode|Behavior)$/.test(p)));
const REACT_ONLY = new Set(["children", "dangerouslySetInnerHTML", "style", "defaultChecked", "innerHTML"]);

test("every prop of React DOM works, is a listed hint, or warns", () => {
  expect(PROPS.length).toBeGreaterThan(400);
  const silent: string[] = [];
  for (const name of PROPS) {
    if (svg.has(name) || REACT_ONLY.has(name) || HINTS.has(name) || USED.has(name)) continue;
    if (!complaints(<div {...{ [name]: "1" }} />).some((c) => c.includes(name))) silent.push(name);
  }
  expect(silent).toEqual([]);
});

test("a prop on an element where it means nothing warns too", () => {
  expect(complaints(createElement("div", { src: "/x.png" } as object))[0]).toContain("src on <div> does nothing here");
  expect(complaints(<a href="https://example.org">x</a>)[0]).toContain("open links in onClick");
  expect(complaints(<button type="button" disabled aria-label="x" data-x="1" tabIndex={undefined} hidden={false}>x</button>)).toEqual([]);
});

const FULL = "div p span h1 h2 h3 h4 h5 h6 section main header footer aside nav ul ol li label form article figure figcaption strong b a dl dt dd button input img svg".split(" ");
const HTML = ("abbr address area article aside audio b base bdi bdo blockquote br canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed " +
  "fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr i iframe img input ins kbd label legend li main map mark menu meter nav object ol optgroup option output p " +
  "picture pre progress q rp rt ruby s samp search section select small source span strong sub summary sup svg table tbody td template textarea tfoot th thead time tr track u ul var video wbr").split(" ");

test("every HTML element is drawn as itself or warns", () => {
  const silent = HTML.filter((tag) => !FULL.includes(tag) && !complaints(createElement(tag)).length);
  expect(silent).toEqual([]);
  expect(FULL.filter((tag) => complaints(createElement(tag)).length)).toEqual([]);
});

test("strong is bold unless a class says otherwise, and inline elements are marked", () => {
  const host = new FakeHost();
  const root = createRoot({ transport: host, exitOnClose: false });
  flushSync(() => root.render(<p><strong>a</strong><span className="flex">b</span></p>));
  const nodes = [...host.nodes.values()];
  const p = nodes.find((n) => n.kids.length === 2)!;
  expect(p.kids.map((k) => k.props.il)).toEqual([1, undefined]);
  expect(host.batches.flatMap((b) => b.ops).filter((o) => o[0] === "s").map((o) => (o[2] as { fw?: number }).fw)).toContain(700);
  root.unmount();
});
