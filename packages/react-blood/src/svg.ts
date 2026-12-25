// React's camelCase SVG props to a standalone SVG document. Case-sensitive SVG names (viewBox,
// gradientUnits, ...) stay as they are; only the hyphenated ones are listed.
const HYPHENATED = new Set(
  ("accentHeight alignmentBaseline arabicForm baselineShift capHeight clipPath clipRule colorInterpolation colorInterpolationFilters " +
    "colorProfile colorRendering dominantBaseline enableBackground fillOpacity fillRule floodColor floodOpacity fontFamily fontSize " +
    "fontSizeAdjust fontStretch fontStyle fontVariant fontWeight glyphName glyphOrientationHorizontal glyphOrientationVertical " +
    "horizAdvX horizOriginX imageRendering letterSpacing lightingColor markerEnd markerMid markerStart overlinePosition " +
    "overlineThickness paintOrder panose1 pointerEvents renderingIntent shapeRendering stopColor stopOpacity strikethroughPosition " +
    "strikethroughThickness strokeDasharray strokeDashoffset strokeLinecap strokeLinejoin strokeMiterlimit strokeOpacity strokeWidth " +
    "textAnchor textDecoration textRendering transformOrigin underlinePosition underlineThickness unicodeBidi unicodeRange unitsPerEm " +
    "vAlphabetic vectorEffect vertAdvY vertOriginX vertOriginY vHanging vIdeographic vMathematical wordSpacing writingMode xHeight").split(" "),
);
const RENAMED: Record<string, string> = { xlinkHref: "xlink:href", xmlSpace: "xml:space", xmlLang: "xml:lang", xmlnsXlink: "xmlns:xlink" };
const SKIP = new Set(["children", "key", "ref", "className", "class", "style", "dangerouslySetInnerHTML", "suppressHydrationWarning", "xmlns", "role", "focusable", "tabIndex"]);
const UNITLESS = new Set(["opacity", "fillOpacity", "strokeOpacity", "stopOpacity", "floodOpacity", "fontWeight", "strokeMiterlimit", "zIndex", "order", "flexGrow"]);

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;").replace(/\n/g, "&#10;");

export const svgAttrName = (prop: string) => RENAMED[prop] ?? (HYPHENATED.has(prop) ? kebab(prop) : prop);

export interface SvgNode {
  readonly type: string;
  readonly props: Record<string, unknown>;
  readonly text: string;
  readonly hidden: boolean;
  readonly kids: readonly SvgNode[];
}

function attrs(props: Record<string, unknown>, root: boolean): string {
  let out = "";
  for (const name in props) {
    const v = props[name];
    if (v == null || SKIP.has(name) || typeof v === "function" || typeof v === "symbol") continue;
    if (/^on[A-Z]/.test(name) || name.startsWith("aria-") || name.startsWith("data-")) continue;
    out += ` ${svgAttrName(name)}="${escAttr(String(v))}"`;
  }
  // The root's className and style go to the host as layout; inside the document style is real SVG.
  if (!root && typeof props.style === "object" && props.style) {
    const css = Object.entries(props.style as Record<string, unknown>)
      .filter(([, v]) => v != null && typeof v !== "boolean" && v !== "")
      .map(([k, v]) => `${k.startsWith("--") ? k : kebab(k)}:${typeof v === "number" && v !== 0 && !UNITLESS.has(k) ? v + "px" : v}`)
      .join(";");
    if (css) out += ` style="${escAttr(css)}"`;
  }
  return out;
}

export function serializeSvg(node: SvgNode, root = true): string {
  if (node.hidden && !root) return "";
  if (node.type === "#text") return escText(node.text);
  const raw = (node.props.dangerouslySetInnerHTML as { __html?: unknown } | undefined)?.__html;
  const inner = raw != null ? String(raw) : node.kids.map((k) => serializeSvg(k, false)).join("");
  const open = `<${node.type}${root ? ' xmlns="http://www.w3.org/2000/svg"' : ""}${attrs(node.props, root)}`;
  return inner ? `${open}>${inner}</${node.type}>` : `${open}/>`;
}
