#!/usr/bin/env bun
// A host without a window. It applies ops to a tree and checks the contract strictly.
//   In process:  createRoot({ transport: new FakeHost() })
//   As a binary: REDCELL_HOST=packages/react-blood/src/fake-host.ts (speaks JSON lines on stdio)
import { isAbsolute } from "node:path";
import { encode, type Font, type FromHost, type Hello, type Mods, type NodeTag, On, type Op, type Props, type Style } from "../../protocol/src/index.ts";
import { LineReader } from "./lines.ts";
import type { Transport, TransportHandlers } from "./transport.ts";

export interface FakeNode {
  id: number;
  tag: NodeTag | "#text";
  props: Props;
  text: string;
  /** What a text field shows; differs from props.val after typing. */
  value: string;
  /** How often the user changed `value`. */
  edits: number;
  parent: FakeNode | null;
  kids: FakeNode[];
}

/** The tree without ids, for comparing with an expected value. */
export type Shape = string | { tag: NodeTag; props?: Omit<Props, "s"> & { style?: Style }; kids?: Shape[] };

const TAGS = new Set<string>(["box", "text", "button", "input", "img", "svg"]);
const LEAF = new Set<string>(["#text", "input", "img", "svg"]);
const PROP_TYPES: Record<keyof Props, "number" | "string"> = {
  s: "number", on: "number", src: "string", svg: "string", val: "string", ve: "number", ph: "string", label: "string",
  dis: "number", il: "number", k: "string", wp: "number", hp: "number",
};
const ALL_ON = Object.values(On).reduce((a, b) => a | b, 0);

export type Target = number | FakeNode | string;

export class FakeHost implements Transport {
  readonly queued = 0;
  hello: Hello | null = null;
  /** Raw lines as received, for tests about traffic. */
  readonly lines: string[] = [];
  readonly batches: { seq: number; ops: Op[] }[] = [];
  readonly styles = new Map<number, Style>();
  readonly nodes = new Map<number, FakeNode>();
  readonly root: FakeNode = { id: 0, tag: "box", props: {}, text: "", value: "", edits: 0, parent: null, kids: [] };
  /** Every broken rule. check() throws if there are any, and so do all helpers. */
  readonly violations: string[] = [];
  title = "";
  fonts: Font[] = [];
  focused: FakeNode | null = null;
  quit = false;
  /** Send `shown` for each commit right away. Turn off to test a slow host; then call ack(). */
  autoAck = true;
  #handlers: TransportHandlers | null = null;
  #freed = new Set<number>();
  #seq = 0;
  #gone = false;
  #reader = new LineReader((v) => this.#line(v), (line) => this.#bad(`malformed line: ${line.slice(0, 120)}`));

  // Transport

  start(handlers: TransportHandlers) { this.#handlers = handlers; }
  send(line: string) {
    if (this.#gone) return;
    if (!line.endsWith("\n") || line.indexOf("\n") !== line.length - 1) this.#bad("a message must be exactly one line");
    this.lines.push(line);
    this.#reader.push(new TextEncoder().encode(line));
  }
  close() { queueMicrotask(() => this.exit(0)); }

  // Applying

  #bad(msg: string) { this.violations.push(msg); }

  #line(v: unknown) {
    const m = v as { hello?: Hello; seq?: number; ops?: Op[] };
    if (m?.hello) {
      if (this.hello) this.#bad("hello sent twice");
      this.hello = m.hello;
      this.title = m.hello.title;
      this.fonts = m.hello.fonts ?? [];
      this.emit({ e: "ready", w: m.hello.w, h: m.hello.h, scale: 1 });
      return;
    }
    if (typeof m?.seq !== "number" || !Array.isArray(m.ops)) { this.#bad(`not a commit: ${JSON.stringify(v).slice(0, 120)}`); return; }
    if (!this.hello) this.#bad("a commit came before hello");
    if (this.quit) this.#bad(`commit ${m.seq} came after quit`);
    if (m.seq !== this.#seq + 1) this.#bad(`seq ${m.seq} after ${this.#seq}`);
    if (!m.ops.length) this.#bad(`commit ${m.seq} is empty`);
    this.#seq = m.seq;
    this.batches.push({ seq: m.seq, ops: m.ops });
    for (const op of m.ops) this.#apply(op);
    for (const n of this.nodes.values()) if (!n.parent) this.#bad(`node ${n.id} was created but never placed (commit ${m.seq})`);
    if (this.autoAck) this.ack();
  }

  #get(id: number, op: Op): FakeNode | null {
    const n = id === 0 && op[0] !== "p" ? this.root : this.nodes.get(id);
    if (!n) this.#bad(`${JSON.stringify(op).slice(0, 120)}: ${this.#freed.has(id) ? "freed" : "unknown"} id ${id}`);
    return n ?? null;
  }

  #create(id: number, tag: FakeNode["tag"], op: Op): FakeNode | null {
    if (!Number.isInteger(id) || id <= 0) { this.#bad(`bad id ${id}`); return null; }
    if (this.nodes.has(id) || this.#freed.has(id)) { this.#bad(`${op[0]}: id ${id} was used before`); return null; }
    const n: FakeNode = { id, tag, props: {}, text: "", value: "", edits: 0, parent: null, kids: [] };
    this.nodes.set(id, n);
    return n;
  }

  #props(n: FakeNode, p: Props) {
    for (const [k, v] of Object.entries(p)) {
      const want = PROP_TYPES[k as keyof Props];
      if (!want) this.#bad(`node ${n.id}: unknown prop ${k}`);
      else if (typeof v !== want) this.#bad(`node ${n.id}: prop ${k} is a ${typeof v}`);
    }
    if (p.s !== undefined && !this.styles.has(p.s)) this.#bad(`node ${n.id}: style ${p.s} used before it was defined`);
    if (p.on !== undefined && (p.on & ~ALL_ON || p.on <= 0)) this.#bad(`node ${n.id}: bad handler mask ${p.on}`);
    for (const k of ["wp", "hp"] as const) if (p[k] !== undefined && !(p[k]! >= 0 && p[k]! <= 100)) this.#bad(`node ${n.id}: ${k} ${p[k]} is outside 0..100`);
    if (p.src !== undefined && !isAbsolute(p.src)) this.#bad(`node ${n.id}: src is not absolute: ${p.src}`);
    if (p.svg !== undefined && (n.tag !== "svg" || !p.svg.startsWith("<svg"))) this.#bad(`node ${n.id}: bad svg prop`);
    n.props = p;
    if (p.val !== undefined && (p.ve ?? 0) >= n.edits) n.value = p.val;
  }

  #apply(op: Op) {
    switch (op[0]) {
      case "n": {
        if (!TAGS.has(op[2])) this.#bad(`unknown tag ${op[2]}`);
        const n = this.#create(op[1], op[2], op);
        if (n) this.#props(n, op[3]);
        return;
      }
      case "p": {
        const n = this.#get(op[1], op);
        if (n?.tag === "#text") this.#bad(`props for text leaf ${n.id}`);
        else if (n) this.#props(n, op[2]);
        return;
      }
      case "t": {
        const old = this.nodes.get(op[1]);
        if (old && old.tag !== "#text") { this.#bad(`text for element ${old.id}`); return; }
        const n = old ?? this.#create(op[1], "#text", op);
        if (typeof op[2] !== "string") this.#bad(`text of ${op[1]} is not a string`);
        if (n) n.text = op[2];
        return;
      }
      case "a": case "i": {
        const parent = this.#get(op[1], op), child = this.#get(op[2], op);
        if (!parent || !child) return;
        if (LEAF.has(parent.tag)) { this.#bad(`${parent.tag} ${parent.id} cannot have children`); return; }
        for (let p: FakeNode | null = parent; p; p = p.parent) if (p === child) { this.#bad(`${child.id} would contain itself`); return; }
        let before: FakeNode | null = null;
        if (op[0] === "i") {
          before = this.#get(op[3], op);
          if (!before) return;
          if (before.parent !== parent || before === child) { this.#bad(`insert before ${op[3]}, which is not another child of ${parent.id}`); return; }
        }
        if (child.parent) child.parent.kids.splice(child.parent.kids.indexOf(child), 1);
        parent.kids.splice(before ? parent.kids.indexOf(before) : parent.kids.length, 0, child);
        child.parent = parent;
        return;
      }
      case "r": {
        const parent = this.#get(op[1], op), child = this.#get(op[2], op);
        if (!parent || !child) return;
        if (child.parent !== parent) { this.#bad(`remove: ${child.id} is not a child of ${parent.id}`); return; }
        parent.kids.splice(parent.kids.indexOf(child), 1);
        this.#free(child);
        return;
      }
      case "s":
        if (this.styles.has(op[1]) && [...this.nodes.values()].some((n) => n.props.s === op[1])) this.#bad(`style ${op[1]} redefined while in use`);
        this.styles.set(op[1], op[2]);
        return;
      case "title": this.title = op[1]; return;
      case "boxes": this.emit({ e: "boxes", b: [] }); return;
      case "fonts": this.fonts = op[1]; return;
      case "focus": {
        const n = this.#get(op[1], op);
        if (n) this.focus(n);
        return;
      }
      case "quit": this.quit = true; return;
      default: this.#bad(`unknown op ${JSON.stringify(op)}`);
    }
  }

  #free(n: FakeNode) {
    this.nodes.delete(n.id);
    this.#freed.add(n.id);
    if (this.focused === n) this.focused = null;
    n.parent = null;
    for (const k of n.kids) this.#free(k);
  }

  // Looking

  /** Throws if any rule of the contract was broken so far. */
  check() {
    if (this.violations.length) throw new Error(`contract violations:\n  ${this.violations.join("\n  ")}`);
    return this;
  }

  text(n: FakeNode = this.root): string { return n.tag === "#text" ? n.text : n.kids.map((k) => this.text(k)).join(""); }

  /** First node in document order that passes. */
  find(test: (n: FakeNode) => boolean, from: FakeNode = this.root): FakeNode | undefined {
    for (const k of from.kids) {
      const hit = test(k) ? k : this.find(test, k);
      if (hit) return hit;
    }
    return undefined;
  }

  /** By node, wire id, or string: the `id` prop, the accessible label, then the innermost element with exactly that text. */
  get(t: Target): FakeNode {
    this.check();
    if (typeof t === "object") return t;
    const n = typeof t === "number" ? this.nodes.get(t)
      : this.find((x) => x.props.k === t) ?? this.find((x) => x.props.label === t)
        ?? this.find((x) => x.tag !== "#text" && this.text(x) === t && !x.kids.some((k) => k.tag !== "#text" && this.text(k) === t));
    if (!n) throw new Error(`no node ${JSON.stringify(t)} in\n${this.print()}`);
    return n;
  }

  style(t: Target): Style { const s = this.get(t).props.s; return s === undefined ? {} : this.styles.get(s)!; }

  shape(n: FakeNode = this.root): Shape[] {
    this.check();
    return n.kids.map((k): Shape => {
      if (k.tag === "#text") return k.text;
      const { s, ...rest } = k.props;
      const props = { ...rest, ...(s === undefined ? {} : { style: this.styles.get(s)! }) };
      return { tag: k.tag, ...(Object.keys(props).length ? { props } : {}), ...(k.kids.length ? { kids: this.shape(k) } : {}) };
    });
  }

  print(n: FakeNode = this.root, indent = ""): string {
    return n.kids.map((k) => {
      if (k.tag === "#text") return `${indent}${JSON.stringify(k.text)}`;
      const props = Object.entries(k.props).map(([key, v]) => ` ${key}=${JSON.stringify(v)}`).join("");
      const kids = this.print(k, indent + "  ");
      return `${indent}<${k.tag}#${k.id}${props}>${kids && "\n" + kids}`;
    }).join("\n");
  }

  // Events

  emit(m: FromHost) { this.raw(encode(m)); }
  /** Sends bytes as they are, for malformed input. */
  raw(text: string) { if (!this.#gone) this.#handlers?.data(new TextEncoder().encode(text)); }
  ack(seq = this.#seq) { this.emit({ e: "shown", seq, t: Bun.nanoseconds() }); }

  // The nearest node at or above that listens; nothing gets through a disabled button.
  #route(t: Target, bit: number): FakeNode | null {
    for (let n: FakeNode | null = this.get(t); n; n = n.parent) {
      if (n.props.dis) return null;
      if ((n.props.on ?? 0) & bit) return n;
    }
    return null;
  }

  /** Returns whether some node took the click. */
  click(t: Target): boolean {
    const n = this.#route(t, On.click);
    if (n) this.emit({ e: "click", id: n.id });
    return !!n;
  }
  dblclick(t: Target): boolean {
    this.click(t); this.click(t);
    const n = this.#route(t, On.dbl);
    if (n) this.emit({ e: "dbl", id: n.id });
    return !!n;
  }
  pointer(t: Target, ph: "down" | "move" | "up" | "cancel", x: number, y: number, w = 100, h = 20): boolean {
    const n = this.#route(t, On.pointer);
    if (n) this.emit({ e: "ptr", id: n.id, ph, x, y, w, h });
    return !!n;
  }
  /** Replaces the text of a field, as if typed or pasted. */
  type(t: Target, value: string) {
    const n = this.#field(t);
    this.focus(n);
    n.value = value;
    n.edits++;
    if ((n.props.on ?? 0) & On.change) this.emit({ e: "change", id: n.id, v: value, n: n.edits });
  }
  enter(t: Target) {
    const n = this.#field(t);
    if ((n.props.on ?? 0) & On.submit) this.emit({ e: "submit", id: n.id });
  }
  focus(t: Target) {
    const n = typeof t === "object" ? t : this.get(t);
    if (this.focused === n) return;
    this.blur();
    this.focused = n;
    if ((n.props.on ?? 0) & On.focus) this.emit({ e: "focus", id: n.id });
  }
  blur() {
    const n = this.focused;
    this.focused = null;
    if (n && (n.props.on ?? 0) & On.focus) this.emit({ e: "blur", id: n.id });
  }
  key(key: string, mods?: Mods) { this.emit({ e: "key", key, mods: { ctrl: false, shift: false, alt: false, meta: false, ...mods } }); }
  resize(w: number, h: number) { this.emit({ e: "resize", w, h }); }
  /** The user closes the window. */
  closeWindow() { this.emit({ e: "closed" }); }
  /** The process ends. */
  exit(code: number | null, reason = `exit code ${code}`) {
    if (this.#gone) return;
    this.#gone = true;
    this.#handlers?.exit(code, reason);
  }
  #field(t: Target): FakeNode {
    const n = this.get(t);
    if (n.tag !== "input") throw new Error(`node ${n.id} is a ${n.tag}, not an input`);
    if (n.props.dis) throw new Error(`input ${n.id} is disabled`);
    return n;
  }
}

if (import.meta.main) {
  const host = new FakeHost();
  let seen = 0;
  host.start({ data: (b) => { process.stdout.write(b); }, exit: () => {} });
  const lines = new LineReader((v) => {
    host.send(JSON.stringify(v) + "\n");
    for (; seen < host.violations.length; seen++) console.error(`[fake-host] ${host.violations[seen]}`);
    if (process.env.FAKE_HOST_PRINT) console.error(`${host.print()}\n`);
    if (host.quit) process.exit(host.violations.length ? 1 : 0);
  }, (line) => { console.error(`[fake-host] malformed: ${line.slice(0, 200)}`); });
  for await (const chunk of Bun.stdin.stream()) lines.push(chunk);
  process.exit(host.violations.length ? 1 : 0);
}
