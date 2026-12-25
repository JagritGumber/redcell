// The few DOM parts react-dom needs, so that it can be the reference without a new dependency.
type Fn = (e: any) => void;
class EventTarget_ {
  ls: { type: string; fn: Fn; capture: boolean }[] = [];
  addEventListener(type: string, fn: Fn, o?: boolean | { capture?: boolean }) { this.ls.push({ type, fn, capture: typeof o === "object" ? !!o.capture : !!o }); }
  removeEventListener(type: string, fn: Fn) { this.ls = this.ls.filter((l) => l.type !== type || l.fn !== fn); }
}
export class DNode extends EventTarget_ {
  childNodes: DNode[] = []; parentNode: DNode | null = null; nodeValue: string | null = null;
  attrs: Record<string, string> = {}; namespaceURI = "http://www.w3.org/1999/xhtml";
  style: any = { display: "", setProperty(k: string, v: string) { this[k] = v; } };
  constructor(readonly nodeType: number, readonly nodeName: string, public ownerDocument: any) { super(); }
  get tagName() { return this.nodeName; }
  get localName() { return this.nodeName.toLowerCase(); }
  get firstChild(): DNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): DNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): DNode | null { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] ?? null : null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue! : this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v: string) {
    if (this.nodeType === 3) { this.nodeValue = v; return; }
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    if (v !== "") this.appendChild(this.ownerDocument.createTextNode(v));
  }
  appendChild(c: DNode) { return this.insertBefore(c, null); }
  insertBefore(c: DNode, b: DNode | null) {
    c.parentNode?.removeChild(c);
    const at = b ? this.childNodes.indexOf(b) : this.childNodes.length;
    if (at < 0) throw new Error("insertBefore: not a child");
    this.childNodes.splice(at, 0, c); c.parentNode = this; return c;
  }
  removeChild(c: DNode) { const at = this.childNodes.indexOf(c); if (at < 0) throw new Error("removeChild: not a child"); this.childNodes.splice(at, 1); c.parentNode = null; return c; }
  setAttribute(k: string, v: string) { this.attrs[k] = String(v); }
  removeAttribute(k: string) { delete this.attrs[k]; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  hasAttribute(k: string) { return k in this.attrs; }
  contains(o: DNode | null) { for (; o; o = o.parentNode) if (o === this) return true; return false; }
  getRootNode() { return this.ownerDocument; }
  focus() {}
}
export function installDom() {
  const doc: any = new DNode(9, "#document", null);
  doc.createElement = (t: string) => new DNode(1, t.toUpperCase(), doc);
  doc.createElementNS = (_: string, t: string) => new DNode(1, t, doc);
  doc.createTextNode = (s: string) => { const n = new DNode(3, "#text", doc); n.nodeValue = String(s); return n; };
  doc.createComment = (s: string) => { const n = new DNode(8, "#comment", doc); n.nodeValue = s; return n; };
  doc.documentElement = doc.createElement("html"); doc.body = doc.createElement("body");
  doc.appendChild(doc.documentElement); doc.documentElement.appendChild(doc.body);
  const win: any = new EventTarget_();
  Object.assign(win, { document: doc, HTMLIFrameElement: class {}, getSelection: () => null, navigator: { userAgent: "x" }, location: { protocol: "http:" } });
  win.window = win.top = win.self = win; doc.defaultView = win; doc.activeElement = doc.body;
  Object.assign(globalThis, { window: win, document: doc, HTMLIFrameElement: win.HTMLIFrameElement });
  return doc;
}
/** Dispatches along the DOM path, capture then bubble. */
export function fire(target: DNode, type: string) {
  const path: DNode[] = []; for (let n: DNode | null = target; n; n = n.parentNode) path.push(n);
  let stop = false;
  const e: any = { type, target, bubbles: true, cancelable: true, timeStamp: performance.now(), button: 0, buttons: 0, detail: 1, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { stop = true; } };
  (globalThis as any).window.event = e;
  for (const cap of [true, false]) for (const n of cap ? [...path].reverse() : path) { if (stop) break; for (const l of [...n.ls]) if (l.type === type && l.capture === cap) l.fn.call(n, e); }
  (globalThis as any).window.event = undefined;
}
