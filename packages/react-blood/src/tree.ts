// The retained tree on the React side. React may create instances and throw them away, so nothing is
// sent until an instance is placed under a parent the host already knows.
import { type Font, On, type NodeTag, type Op, type Props, type Style } from "../../protocol/src/index.ts";
import type { HostConnection } from "./connection.ts";
import type { OnceLogger } from "./log.ts";
import { ignoredProp } from "./props.ts";
import { type ClassResolver, type InlineStyle, readInline, StyleTable, parseLength } from "./style.ts";
import { serializeSvg } from "./svg.ts";

export type AnyProps = Record<string, any>;
export interface Rect { x: number; y: number; width: number; height: number }

const BOXES = new Set(
  ("div p span h1 h2 h3 h4 h5 h6 section main header footer aside nav ul ol li label form article figure figcaption " +
    "strong b em i small a dl dt dd").split(" "),
);
/** Boxes that sit side by side in a block, unless a class gives them another display. The host knows it of buttons and fields. */
const INLINE = new Set("span a label strong b em i small".split(" "));
const DISPLAY = /(^|\s)(block|flex|grid)(\s|$)/;
const POSITIONED = /(^|\s)(relative|absolute)(\s|$)/;
const classOf = (n: Instance) => (typeof n.props.className === "string" ? n.props.className : "");
/** What Tailwind leaves of the browser's own look. */
const LOOK: Record<string, Style> = { strong: { fw: 700 }, b: { fw: 700 } };
const ODD: Record<string, string> = {
  em: "<em> is drawn upright: italics are not available", i: "<i> is drawn upright: italics are not available",
  small: "<small> does not make text smaller here: give it a text size", textarea: "<textarea> is a field of one line here",
};
const OWN_TAG: Record<string, NodeTag> = { button: "button", input: "input", textarea: "input", img: "img", svg: "svg" };
const LEAVES = new Set<NodeTag>(["input", "img", "svg"]);
/** Elements that never become a node. `title` sets the window title. */
const INERT = new Set(["title", "meta", "link", "style", "script", "head"]);
const TYPED_INPUTS = new Set(["checkbox", "radio", "range", "file", "color", "date", "submit", "button", "password"]);

const BITS: Record<string, number> = {};
for (const [bit, names] of [
  [On.click, "Click"], [On.dbl, "DoubleClick"], [On.change, "Change Input"], [On.submit, "Submit"],
  [On.focus, "Focus Blur"], [On.key | On.focus, "KeyDown"],
  [On.pointer, "PointerDown PointerMove PointerUp PointerCancel MouseDown MouseMove MouseUp"],
] as const) for (const n of names.split(" ")) { BITS[`on${n}`] = bit; BITS[`on${n}Capture`] = bit; }

export class Instance {
  /** Wire id; 0 while the host does not know this node. */
  id = 0;
  parent: Instance | Container | null = null;
  kids: Instance[] = [];
  text = "";
  hidden = false;
  /** Placed under a live parent. Inert elements are live without an id. */
  live = false;
  /** JSON of the last props sent, without `val`. */
  sent = "";
  /** React's own node, asked for the place of a warning. */
  fiber: unknown;
  /** The style id in `sent`. */
  sid = 0;
  /** What the host's text field shows, as far as we know; undefined = in doubt. */
  shownValue: string | undefined = "";
  /** The number of the last user edit we heard of, repeated beside every `val`. */
  edits = 0;
  /** The last commit that wrote `val`. */
  valueSeq = 0;
  /** Last known pointer position and size, from `ptr` events. */
  rect: Rect | null = null;
  pointer = { x: 0, y: 0 };
  #element: BloodElement | null = null;
  constructor(readonly root: Container, readonly type: string, public props: AnyProps, readonly tag: NodeTag | null, readonly inSvg: boolean) {}
  get element() { return (this.#element ??= new BloodElement(this)); }
  get isField() { return this.tag === "input"; }
  get controlled() { return this.isField && this.props.value != null; }
}

/** What refs and event targets see: the small part of HTMLElement that makes sense without a DOM. */
export class BloodElement {
  readonly #inst: Instance;
  constructor(inst: Instance) { this.#inst = inst; }
  get tagName() { return this.#inst.type.toUpperCase(); }
  get nodeName() { return this.tagName; }
  get id(): string { return String(this.#inst.props.id ?? ""); }
  get className(): string { return String(this.#inst.props.className ?? ""); }
  get type(): string { return String(this.#inst.props.type ?? (this.#inst.isField ? "text" : "")); }
  get name(): string { return String(this.#inst.props.name ?? ""); }
  get disabled(): boolean { return !!this.#inst.props.disabled; }
  get isConnected() { return this.#inst.live; }
  get textContent(): string { return textOf(this.#inst); }
  get dataset(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const k in this.#inst.props) {
      if (k.startsWith("data-")) out[k.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = String(this.#inst.props[k]);
    }
    return out;
  }
  get parentElement(): BloodElement | null {
    const p = this.#inst.parent;
    return p instanceof Instance ? p.element : null;
  }
  get value(): string { return this.#inst.shownValue ?? String(this.#inst.props.value ?? ""); }
  set value(v: string) { if (this.#inst.isField) this.#inst.root.setValue(this.#inst, String(v)); }
  contains(other: unknown): boolean {
    for (let e = other instanceof BloodElement ? other : null; e; e = e.parentElement) if (e === this) return true;
    return false;
  }
  focus() { this.#inst.root.focus(this.#inst); }
  /** The wire has no way to drop focus; kept so shared code does not crash. */
  blur() { this.#inst.root.log.once("blur", "element.blur() does nothing: the host has no blur operation"); }
  select() {}
  scrollIntoView() {}
  setPointerCapture(_id?: number) {}
  releasePointerCapture(_id?: number) {}
  hasPointerCapture(_id?: number) { return this.#inst.root.pressed === this.#inst; }
  /**
   * Positions are relative to the element itself, like `clientX` of the event, so
   * `(e.clientX - rect.left) / rect.width` is the same number as in a browser. Known once the
   * element has had a pointer event.
   */
  getBoundingClientRect() {
    const r = this.#inst.rect;
    if (!r) this.#inst.root.log.once("rect", "getBoundingClientRect() is only known for an element that has had a pointer event; returning zeros");
    const { x, y, width, height } = r ?? { x: 0, y: 0, width: 0, height: 0 };
    const v = { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height };
    return { ...v, toJSON: () => v };
  }
}

export const textOf = (n: Instance): string => (n.type === "#text" ? n.text : n.kids.map(textOf).join(""));

export interface ContainerOptions {
  classNames: ClassResolver;
  resolveSrc: (src: string) => string | undefined;
}

export class Container {
  readonly id = 0;
  readonly kids: Instance[] = [];
  readonly nodes = new Map<number, Instance>();
  focused: Instance | null = null;
  pressed: Instance | null = null;
  #ops: Op[] = [];
  #dirty = new Set<Instance>();
  #focusNext: Instance | null = null;
  #lastId = 0;
  #title: string | undefined;
  #flushQueued = false;
  #notice = 0;
  #styles: StyleTable;

  constructor(readonly conn: HostConnection, readonly log: OnceLogger, private readonly opts: ContainerOptions) {
    this.#styles = new StyleTable(opts.classNames, log, (op) => this.#ops.push(op));
  }

  create(type: string, props: AnyProps, inSvg: boolean, fiber?: unknown): Instance {
    this.log.fiber = fiber;
    const inst = this.#create(type, props, inSvg);
    this.log.fiber = undefined;
    inst.fiber = fiber;
    return inst;
  }

  #create(type: string, props: AnyProps, inSvg: boolean): Instance {
    if (inSvg) return new Instance(this, type, props, null, true);
    if (INERT.has(type)) return new Instance(this, type, props, null, false);
    let tag = OWN_TAG[type];
    if (!tag) {
      tag = "box";
      if (!BOXES.has(type)) this.log.once(`tag:${type}`, `<${type}> has no native meaning here; it is drawn as a plain box`);
    }
    if (ODD[type]) this.log.once(`odd:${type}`, ODD[type]);
    if (type === "input" && TYPED_INPUTS.has(props.type)) {
      this.log.once(`input:${props.type}`, `<input type="${props.type}"> is drawn as a plain text field${props.type === "password" ? "; its text is VISIBLE" : ""}`);
    }
    if (props.dangerouslySetInnerHTML != null && tag !== "svg") this.log.once("html", "dangerouslySetInnerHTML only works on <svg>; it is ignored");
    const inst = new Instance(this, type, props, tag, false);
    if (tag === "input") inst.shownValue = String(props.value ?? props.defaultValue ?? "");
    return inst;
  }

  createText(text: string): Instance {
    const inst = new Instance(this, "#text", {}, null, false);
    inst.text = text;
    return inst;
  }

  /** Puts `child` before `before` (or last), moving it if it already has a place. */
  place(parent: Instance | Container, child: Instance, before: Instance | null) {
    if (child.parent) child.parent.kids.splice(child.parent.kids.indexOf(child), 1);
    const at = before ? parent.kids.indexOf(before) : parent.kids.length;
    if (at < 0) throw new Error("react-blood: insertBefore a node that is not a child of this parent");
    parent.kids.splice(at, 0, child);
    child.parent = parent;
    if (!takesKids(parent)) { this.touch(parent); return; }
    if (!hasNode(child)) { this.#activateInert(child); return; }
    if (!child.id) this.#materialize(child);
    let next: Instance | undefined;
    for (let i = at + 1; i < parent.kids.length; i++) if (parent.kids[i]!.id) { next = parent.kids[i]; break; }
    this.#ops.push(next ? ["i", parent.id, child.id, next.id] : ["a", parent.id, child.id]);
  }

  remove(parent: Instance | Container, child: Instance) {
    const at = parent.kids.indexOf(child);
    if (at < 0) return;
    parent.kids.splice(at, 1);
    child.parent = null;
    if (child.id) this.#ops.push(["r", parent.id, child.id]);
    else this.touch(parent);
    this.#forget(child);
  }

  clear() { while (this.kids.length) this.remove(this, this.kids.at(-1)!); }

  update(inst: Instance, props: AnyProps, fiber?: unknown) { inst.props = props; inst.fiber = fiber ?? inst.fiber; this.touch(inst); }

  setText(inst: Instance, text: string) {
    inst.text = text;
    if (inst.id) { if (!inst.hidden) this.#ops.push(["t", inst.id, text]); }
    else this.touch(inst);
  }

  setHidden(inst: Instance, hidden: boolean) {
    if (inst.hidden === hidden) return;
    inst.hidden = hidden;
    if (inst.type === "#text" && inst.id) this.#ops.push(["t", inst.id, hidden ? "" : inst.text]);
    else this.touch(inst);
  }

  /** Marks the node that carries `inst` on the wire: itself, or the svg or title around it. */
  touch(inst: Instance | Container) {
    for (let n: Instance | Container | null = inst; n instanceof Instance; n = n.parent) {
      if (n.tag || n.type === "title") { if (n.live) this.#dirty.add(n); return; }
    }
  }

  /** Sends everything collected since the last flush as one batch. */
  flush() {
    for (const inst of this.#dirty) {
      if (!inst.live) continue;
      if (inst.type === "title" && !inst.tag) {
        const t = textOf(inst);
        if (t !== this.#title) { this.#title = t; this.#ops.push(["title", t]); }
      } else this.#sync(inst);
    }
    this.#dirty.clear();
    if (this.#notice && this.kids.some((k) => k.id)) { this.#ops.push(["r", 0, this.#notice]); this.#notice = 0; }
    if (this.#focusNext?.id) this.#ops.push(["focus", this.#focusNext.id]);
    this.#focusNext = null;
    if (!this.#ops.length) return;
    const ops = this.#ops;
    this.#ops = [];
    this.conn.sendOps(ops);
    if (!this.#notice) this.#styles.reuse();
    if (this.#styles.full && !this.#notice) {
      const used = new Set<number>();
      for (const n of this.nodes.values()) if (n.sid) used.add(n.sid);
      this.#styles.sweep(used);
    }
  }

  /** The theme changed: every node gets its style again, and the host the fonts when those are new. */
  restyle(fonts?: Font[]) {
    if (fonts) this.#ops.push(["fonts", fonts]);
    this.#styles.forget();
    for (const n of this.nodes.values()) if (n.tag) this.touch(n);
    this.#flushSoon();
  }

  #flushSoon() {
    if (this.#flushQueued) return;
    this.#flushQueued = true;
    queueMicrotask(() => { this.#flushQueued = false; this.flush(); });
  }

  focus(inst: Instance) {
    if (!inst.id) return;
    this.#focusNext = inst;
    this.#flushSoon();
  }

  setValue(inst: Instance, value: string) {
    inst.shownValue = value;
    inst.sent = "";
    this.touch(inst);
    this.#flushSoon();
  }

  /** The user changed a field. */
  userTyped(inst: Instance, value: string, edit?: number) {
    if (edit !== undefined) {
      // The host drops any `val` that is older than its last edit, so this is what it shows.
      inst.edits = edit;
      inst.shownValue = value;
      return false;
    }
    // A host that does not count edits. If a write of ours was still on its way when the user typed, the host may have replaced what we
    // are being told about, so the value must be sent again whatever React decides.
    inst.shownValue = value;
    return this.conn.stats.shownSeq < inst.valueSeq;
  }

  /** After the change handlers ran: React's `value` wins over what the user typed. */
  restoreValue(inst: Instance, inDoubt: boolean) {
    if (!inst.live) return;
    if (inDoubt) inst.sent = "";
    if (inDoubt || (inst.controlled && inst.shownValue !== String(inst.props.value))) { this.touch(inst); this.flush(); }
  }

  /** Plain text over an empty window, so that a crashed app is not just a blank one. Gone at the next good commit. */
  showNotice(text: string) {
    if (this.#notice) this.#ops.push(["r", 0, this.#notice]);
    const box = ++this.#lastId, leaf = ++this.#lastId;
    const s = this.#styles.id("", { p: [24, 24, 24, 24], bg: 0x2a1512ff, fg: 0xffd9ccff, fs: 14, lh: 20 }, undefined, false);
    this.#ops.push(["n", box, "box", { s }], ["t", leaf, text], ["a", box, leaf], ["a", 0, box]);
    this.#notice = box;
    this.#flushSoon();
  }

  #activateInert(inst: Instance) {
    inst.live = true;
    this.touch(inst);
  }

  #materialize(inst: Instance) {
    inst.id = ++this.#lastId;
    inst.live = true;
    this.nodes.set(inst.id, inst);
    if (inst.type === "#text") { this.#ops.push(["t", inst.id, inst.hidden ? "" : inst.text]); return; }
    const props = this.#wire(inst);
    inst.sent = JSON.stringify(props);
    if (inst.isField) this.#addValue(inst, props);
    this.#ops.push(["n", inst.id, inst.tag!, props]);
    if (inst.props.autoFocus) this.#focusNext = inst;
    if (!takesKids(inst)) return;
    if (inst.kids.length > 1 && inst.kids.some((k) => k.type === "#text" && k.text.trim()) && inst.kids.some((k) => k.tag && INLINE.has(k.type)) && !/(^|\s)(flex|grid)(\s|$)/.test(String(inst.props.className ?? ""))) {
      this.log.fiber = inst.fiber;
      this.log.once("mixed", "text next to elements such as <b> or <a> is one line here: it does not wrap as a paragraph");
      this.log.fiber = undefined;
    }
    for (const kid of inst.kids) {
      if (POSITIONED.test(classOf(kid)) && /(^|\s)absolute(\s|$)/.test(classOf(kid)) && !POSITIONED.test(classOf(inst))) {
        this.log.fiber = kid.fiber;
        this.log.once("absolute", "an absolute element is placed against its parent here: add relative to the parent");
        this.log.fiber = undefined;
      }
      if (!hasNode(kid)) { this.#activateInert(kid); continue; }
      this.#materialize(kid);
      this.#ops.push(["a", inst.id, kid.id]);
    }
  }

  #forget(inst: Instance) {
    if (inst.id) this.nodes.delete(inst.id);
    inst.id = 0;
    inst.live = false;
    if (this.focused === inst) this.focused = null;
    if (this.pressed === inst) this.pressed = null;
    for (const kid of inst.kids) this.#forget(kid);
  }

  #sync(inst: Instance) {
    const props = this.#wire(inst);
    const json = JSON.stringify(props);
    const valueOff = inst.controlled && inst.shownValue !== String(inst.props.value);
    if (json === inst.sent && !valueOff) return;
    inst.sent = json;
    if (inst.isField) this.#addValue(inst, props);
    this.#ops.push(["p", inst.id, props]);
  }

  // `p` replaces all props, so a field always repeats its value.
  #addValue(inst: Instance, props: Props) {
    if (inst.controlled) inst.shownValue = String(inst.props.value);
    props.val = inst.shownValue ?? "";
    if (inst.edits) props.ve = inst.edits;
    inst.valueSeq = this.conn.nextSeq;
  }

  #wire(inst: Instance): Props {
    this.log.fiber = inst.fiber;
    const out = this.#props(inst);
    this.log.fiber = undefined;
    return out;
  }

  #props(inst: Instance): Props {
    const p = inst.props;
    const out: Props = {};
    const inline = p.style && typeof p.style === "object" ? readInline(p.style as InlineStyle, this.log) : undefined;
    const sized = inst.tag === "img" || inst.tag === "svg";
    const size = sized ? { w: attrLength(p.width), h: attrLength(p.height) } : undefined;
    for (const name in p) { const why = ignoredProp(inst.type, name, p[name]); if (why) this.log.once(`prop:${why}`, why); }
    const cls = typeof p.className === "string" ? p.className : "";
    const s = this.#styles.id(cls, inline?.style, size, inst.hidden, LOOK[inst.type]);
    if (INLINE.has(inst.type) && !DISPLAY.test(cls)) out.il = 1;
    if (s) out.s = s;
    inst.sid = s ?? 0;
    const on = this.#mask(inst);
    if (on) out.on = on;
    if (inst.tag === "img" && typeof p.src === "string" && p.src) {
      const src = this.opts.resolveSrc(p.src);
      if (src) out.src = src;
      else this.log.once(`src:${p.src.slice(0, 80)}`, `<img src="${p.src.slice(0, 80)}"> is not a local file; it is not drawn`);
    }
    if (inst.tag === "svg") out.svg = serializeSvg(inst);
    if (p.placeholder != null) out.ph = String(p.placeholder);
    const label = p["aria-label"] ?? p.alt ?? p.title;
    if (label != null && label !== "") out.label = String(label);
    if (p.disabled) out.dis = 1;
    const key = p["data-shared"] ?? p.id;
    if (key != null) out.k = String(key);
    if (inline?.wp !== undefined) out.wp = inline.wp;
    if (inline?.hp !== undefined) out.hp = inline.hp;
    return out;
  }

  #mask(inst: Instance): number {
    // Fields always report: `value` must win without onChange, Enter must reach a form around the
    // field, and keys go to whatever has focus.
    let on = inst.isField ? On.change | On.submit | On.focus : 0;
    for (const name in inst.props) {
      if (!/^on[A-Z]/.test(name) || typeof inst.props[name] !== "function") continue;
      const bit = BITS[name];
      if (bit) on |= bit;
      else this.log.once(`on:${name}`, `${name} never fires: the host does not send that event`);
    }
    if (inst.type === "button" && inst.props.type === "submit") on |= On.click;
    return on;
  }
}

/** `width="24"` as an attribute means pixels, unlike in CSS. */
const attrLength = (v: unknown) => parseLength(typeof v === "string" && /^\s*[\d.]+\s*$/.test(v) ? Number(v) : v)?.px;
/** Whether the host has a node for this instance (text and elements, not svg innards or <title>). */
const hasNode = (n: Instance) => n.tag !== null || n.type === "#text";
/** Whether children of this parent are sent. */
const takesKids = (p: Instance | Container) => p instanceof Container || (p.id > 0 && !LEAVES.has(p.tag!));
