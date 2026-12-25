import type { FromHost, Mods } from "../../protocol/src/index.ts";
import { type BloodElement, type Container, Instance } from "./tree.ts";

export interface EventFields {
  key?: string; code?: string;
  ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean;
  clientX?: number; clientY?: number; offsetX?: number; offsetY?: number;
  button?: number; buttons?: number; detail?: number; pointerId?: number; pointerType?: string; isPrimary?: boolean;
}

/** The common part of React's synthetic events, enough for handlers written for react-dom. */
export class BloodEvent {
  readonly bubbles = true;
  readonly cancelable = true;
  readonly isTrusted = true;
  readonly timeStamp = performance.now();
  readonly nativeEvent: EventFields & { type: string; message: FromHost; preventDefault(): void; stopPropagation(): void; stopImmediatePropagation(): void };
  currentTarget: BloodElement | null = null;
  defaultPrevented = false;
  propagationStopped = false;
  // Filled from EventFields.
  declare key: string; declare code: string;
  declare ctrlKey: boolean; declare shiftKey: boolean; declare altKey: boolean; declare metaKey: boolean;
  declare clientX: number; declare clientY: number; declare offsetX: number; declare offsetY: number;
  declare button: number; declare buttons: number; declare detail: number;
  declare pointerId: number; declare pointerType: string; declare isPrimary: boolean;

  constructor(readonly type: string, readonly target: BloodElement | null, message: FromHost, fields: EventFields) {
    const all = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...fields };
    Object.assign(this, all);
    this.nativeEvent = {
      ...all, type, message,
      preventDefault: () => this.preventDefault(),
      stopPropagation: () => this.stopPropagation(),
      stopImmediatePropagation: () => this.stopPropagation(),
    };
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.propagationStopped = true; }
  isDefaultPrevented() { return this.defaultPrevented; }
  isPropagationStopped() { return this.propagationStopped; }
  persist() {}
  getModifierState(k: string) {
    return k === "Control" ? this.ctrlKey : k === "Shift" ? this.shiftKey : k === "Alt" ? this.altKey : k === "Meta" ? this.metaKey : false;
  }
}

const MOUSE = /^on(Click|DoubleClick|Mouse|Pointer)/;
const isDisabled = (n: Instance) => !!n.props.disabled && (n.tag === "button" || n.tag === "input");

/** Capture phase, then bubble phase, over the tree as it was when the event arrived. */
function dispatch(root: Container, target: Instance, name: string, type: string, message: FromHost, fields: EventFields): BloodEvent {
  const event = new BloodEvent(type, target.element, message, fields);
  const calls: { inst: Instance; fn: (e: BloodEvent) => void }[] = [];
  const add = (inst: Instance, prop: string) => {
    const fn = inst.props[prop];
    if (typeof fn === "function" && !(MOUSE.test(prop) && isDisabled(inst))) calls.push({ inst, fn });
  };
  const path: Instance[] = [];
  for (let n: Instance | Container | null = target; n instanceof Instance; n = n.parent) path.push(n);
  for (let i = path.length - 1; i >= 0; i--) add(path[i]!, `${name}Capture`);
  for (const inst of path) add(inst, name);
  for (const { inst, fn } of calls) {
    if (event.propagationStopped) break;
    event.currentTarget = inst.element;
    // One broken handler must not stop the others or the app, as in a browser.
    try { fn(event); } catch (err) { root.log.error(`${name} handler on <${inst.type}> threw`, err); }
  }
  event.currentTarget = null;
  return event;
}

const modFields = (m: Mods | undefined): EventFields => ({ ctrlKey: !!m?.ctrl, shiftKey: !!m?.shift, altKey: !!m?.alt, metaKey: !!m?.meta });

function keyCode(key: string): string {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^\d$/.test(key)) return `Digit${key}`;
  return key === " " ? "Space" : key;
}

function submitFrom(root: Container, from: Instance, m: FromHost) {
  dispatch(root, from, "onSubmit", "submit", m, {});
}

export type KeyListener = (e: BloodEvent) => void;

/**
 * Runs the React handlers for one host message. `flush` commits what they changed and is called
 * between the steps of a compound event, so later steps see new handlers, as they would in a browser.
 */
export function deliver(root: Container, m: FromHost, keyListeners: Iterable<KeyListener>, flush: () => void): void {
  if (m.e === "key") {
    const fields: EventFields = { key: m.key, code: keyCode(m.key), ...modFields(m.mods) };
    const event = root.focused
      ? dispatch(root, root.focused, "onKeyDown", "keydown", m, fields)
      : new BloodEvent("keydown", null, m, fields);
    if (event.propagationStopped) return;
    for (const fn of [...keyListeners]) {
      try { fn(event); } catch (err) { root.log.error("onKey listener threw", err); }
    }
    return;
  }
  if (!("id" in m)) return;
  const inst = root.nodes.get(m.id);
  if (!inst) return; // removed while the event was on its way
  switch (m.e) {
    case "click": case "dbl": {
      if (isDisabled(inst)) return;
      const at = { clientX: inst.pointer.x, clientY: inst.pointer.y, offsetX: inst.pointer.x, offsetY: inst.pointer.y, button: 0, buttons: 0 };
      if (m.e === "dbl") { dispatch(root, inst, "onDoubleClick", "dblclick", m, { ...at, detail: 2 }); return; }
      const event = dispatch(root, inst, "onClick", "click", m, { ...at, detail: 1 });
      if (event.defaultPrevented || inst.type !== "button" || (inst.props.type ?? "submit") !== "submit") return;
      for (let n = inst.parent; n instanceof Instance; n = n.parent) if (n.type === "form") { flush(); submitFrom(root, n, m); return; }
      return;
    }
    case "ptr": {
      inst.rect = { x: 0, y: 0, width: m.w, height: m.h };
      inst.pointer = { x: m.x, y: m.y };
      if (m.ph === "down") root.pressed = inst;
      const held = root.pressed !== null && (m.ph === "down" || m.ph === "move");
      const fields: EventFields = {
        clientX: m.x, clientY: m.y, offsetX: m.x, offsetY: m.y, detail: 0,
        button: m.ph === "move" ? -1 : 0, buttons: held ? 1 : 0, pointerId: 1, pointerType: "mouse", isPrimary: true,
      };
      const phase = { down: "Down", move: "Move", up: "Up", cancel: "Cancel" }[m.ph];
      dispatch(root, inst, `onPointer${phase}`, `pointer${m.ph}`, m, fields);
      if (m.ph !== "cancel") dispatch(root, inst, `onMouse${phase}`, `mouse${m.ph}`, m, { ...fields, button: 0 });
      if (m.ph === "up" || m.ph === "cancel") root.pressed = null;
      return;
    }
    case "change": {
      if (!inst.isField) return;
      const inDoubt = root.userTyped(inst, m.v, m.n);
      dispatch(root, inst, "onInput", "input", m, {});
      dispatch(root, inst, "onChange", "change", m, {});
      flush();
      root.restoreValue(inst, inDoubt);
      return;
    }
    case "submit": {
      const event = dispatch(root, inst, "onKeyDown", "keydown", m, { key: "Enter", code: "Enter" });
      flush();
      if (!event.defaultPrevented && inst.live) submitFrom(root, inst, m);
      return;
    }
    case "focus":
      root.focused = inst;
      dispatch(root, inst, "onFocus", "focus", m, {});
      return;
    case "blur":
      if (root.focused === inst) root.focused = null;
      dispatch(root, inst, "onBlur", "blur", m, {});
      return;
  }
}
