// CSS conflicts are settled by stylesheet order, not by the order in the class attribute. This is
// the slice of Tailwind 4.3.5's property order we need, plus its tie-break. The conformance test
// checks it against the real `getClassOrder`.
const ORDER = [
  "position", "inset", "inset-inline", "inset-block", "top", "right", "bottom", "left", "z-index",
  "margin", "margin-inline", "margin-block", "margin-inline-start", "margin-inline-end",
  "margin-top", "margin-right", "margin-bottom", "margin-left", "display", "aspect-ratio",
  "height", "max-height", "min-height", "width", "max-width", "min-width",
  "flex", "flex-shrink", "flex-grow", "translate", "cursor", "grid-template-columns",
  "flex-direction", "align-items", "justify-content", "gap", "column-gap", "row-gap", "align-self",
  "overflow", "overflow-x", "overflow-y", "border-radius", "border-width", "border-color",
  "background-color", "background-image", "gradient-position", "gradient-from", "gradient-to", "object-fit",
  "padding", "padding-inline", "padding-block", "padding-inline-start", "padding-inline-end",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "text-align", "font-family", "font-size", "line-height", "font-weight", "letter-spacing",
  "text-overflow", "white-space", "color", "text-transform", "font-variant-numeric", "opacity",
  "box-shadow", "shadow-color", "transition-property", "transition-duration",
] as const;
export type Prop = (typeof ORDER)[number];

const INDEX = new Map<string, number>(ORDER.map((p, i) => [p, i]));
export const rank = (props: Prop[]): number[] => props.map((p) => INDEX.get(p)!);

/** First differing property decides; the rule with fewer properties comes later; then by name. */
export function compareRules(a: { rank: number[]; name: string }, b: { rank: number[]; name: string }): number {
  let i = 0;
  while (i < a.rank.length && i < b.rank.length && a.rank[i] === b.rank[i]) i++;
  const x = a.rank[i] ?? 1e9, y = b.rank[i] ?? 1e9;
  return x - y || compareNames(a.name, b.name);
}

/** Byte order, except that runs of digits compare as numbers (`p-4` before `p-10`). */
function compareNames(a: string, b: string): number {
  const digit = (c: number) => c >= 48 && c <= 57;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i), y = b.charCodeAt(i);
    if (digit(x) && digit(y)) {
      const p = /^\d+/.exec(a.slice(i))![0], q = /^\d+/.exec(b.slice(i))![0];
      if (p !== q) return +p - +q || (p < q ? -1 : 1);
      i += p.length - 1;
    } else if (x !== y) return x - y;
  }
  return a.length - b.length;
}
