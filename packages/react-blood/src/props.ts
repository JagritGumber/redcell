// What becomes of each prop. Everything that is in none of these lists is named in a warning.

/** Props that do something, on the elements where they mean something. */
export const USED = new Set(("className style src width height placeholder aria-label alt title disabled id value defaultValue autoFocus type " +
  "children key ref dangerouslySetInnerHTML data-shared name").split(" "));
/** Hints whose absence nobody can see: accepted in silence. */
export const HINTS = new Set(("role lang nonce suppressHydrationWarning suppressContentEditableWarning loading decoding fetchPriority autoComplete autoCorrect " +
  "autoCapitalize autoSave spellCheck inputMode enterKeyHint draggable translate slot is about datatype inlist prefix property resource typeof vocab " +
  "itemID itemProp itemRef itemScope itemType part exportparts results security unselectable").split(" "));
const FIELD = new Set(["value", "defaultValue", "placeholder"]), SIZED = new Set(["width", "height"]), IMAGE = new Set(["src", "alt"]);
const WHY: Record<string, string> = {
  href: "open links in onClick, for example with Bun.spawn([\"xdg-open\", url])",
  htmlFor: "a click on the label does not reach the field",
  tabIndex: "the order of focus is the order on the page",
  checked: "draw your own checkbox with a button",
  readOnly: "use disabled, or show the text in a div",
  hidden: "use className=\"hidden\"",
};

/** Whether `name` has no effect on this element and nobody would know. Undefined when all is well. */
export function ignoredProp(type: string, name: string, value: unknown): string | undefined {
  if (type === "svg" && name !== "href") return; // goes into the SVG document
  if (value == null || value === false || /^on[A-Z]/.test(name) || HINTS.has(name)) return;
  if (name.startsWith("data-") || (name.startsWith("aria-") && name !== "aria-hidden") || name === "aria-hidden") return;
  const field = type === "input" || type === "textarea", picture = type === "img";
  const works = USED.has(name) && (FIELD.has(name) ? field || (name === "value" && type === "button") : SIZED.has(name) ? picture || type === "svg"
    : IMAGE.has(name) ? picture : name === "type" ? field || type === "button" : name === "disabled" ? field || type === "button" : true);
  if (works) return;
  return `${name} on <${type}> does nothing here${WHY[name] ? `: ${WHY[name]}` : ""}`;
}
