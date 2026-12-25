// React Fast Refresh for modules evaluated by graph.ts, plus a guard around every component:
// a render error in fresh code must not unmount the app, so the render is suspended and undone.
import * as React from "react";
import type { HostConnection } from "@nochrome/react-blood";
// @ts-expect-error react-refresh has no types
import * as refreshRuntime from "react-refresh/runtime";

type Fn = (...args: unknown[]) => unknown;
interface Family { current: unknown }
interface Fiber {
  tag: number; type: unknown; stateNode: unknown; child: Fiber | null; sibling: Fiber | null; return: Fiber | null;
  alternate: Fiber | null; _debugNeedsRemount?: boolean;
}
interface FiberRoot { current: Fiber; containerInfo: { conn?: HostConnection } }
interface Runtime {
  register(type: unknown, id: string): void;
  setSignature(type: unknown, key: string, forceReset?: boolean, hooks?: () => unknown[]): void;
  collectCustomHooksForSignature(type: unknown): void;
  createSignatureFunctionForTransform(): (...args: unknown[]) => unknown;
  getFamilyByID(id: string): Family | undefined;
  isLikelyComponentType(type: unknown): boolean;
  injectIntoGlobalHook(target: unknown): void;
  performReactRefresh(): unknown;
}
interface Hook {
  inject(internals: { getCurrentFiber?: () => Fiber | null }): number;
  onCommitFiberRoot(id: number, root: FiberRoot, ...rest: unknown[]): void;
}

const runtime = refreshRuntime as Runtime;
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE!;
const MEMO = Symbol.for("react.memo"), FORWARD_REF = Symbol.for("react.forward_ref");

const guards = new WeakMap<Fn, Fn>();
const signatures = new WeakMap<object, [string, boolean | undefined, (() => unknown[]) | undefined]>();
const roots = new Set<FiberRoot>();
let currentFiber: () => Fiber | null = () => null;
let injected = false;
let probe: { error?: unknown; failed: boolean } | null = null;
let held: PromiseWithResolvers<void> | null = null;
let onHeld: (err: unknown) => void = () => {};

/** Called when a component throws outside a reload; the window then keeps what it shows. */
export function setErrorListener(fn: (err: unknown) => void) { onHeld = fn; }

/** Installs the DevTools hook. Must run before the first createRoot. */
export function install() {
  const g = globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: Hook; __nochromeRefresh?: boolean };
  if (g.__nochromeRefresh) return;
  g.__nochromeRefresh = true;
  runtime.injectIntoGlobalHook(g);
  const hook = g.__REACT_DEVTOOLS_GLOBAL_HOOK__!;
  const { inject, onCommitFiberRoot } = hook;
  hook.inject = function (this: Hook, renderer) {
    const id = inject.call(this, renderer);
    if (renderer.getCurrentFiber) currentFiber = renderer.getCurrentFiber;
    injected = true;
    runtime.performReactRefresh(); // activates the guards before the first render
    return id;
  };
  hook.onCommitFiberRoot = function (this: Hook, id, root, ...rest) {
    onCommitFiberRoot.call(this, id, root, ...rest);
    if (root.current.child) roots.add(root); else roots.delete(root);
  };
}

/** Host connections of all mounted roots. */
export function connections(): HostConnection[] {
  const all: HostConnection[] = [];
  for (const root of roots) {
    const conn = root.containerInfo.conn;
    if (conn?.closed) roots.delete(root); else if (conn) all.push(conn);
  }
  return all;
}

export const isComponent = (type: unknown) => runtime.isLikelyComponentType(type);

/** `$RefreshSig$` for one hook-using function. */
export function signature() {
  const sign = runtime.createSignatureFunctionForTransform();
  let type: unknown, collected = false;
  return (...args: unknown[]) => {
    if (typeof args[1] === "string") {
      type ??= args[0];
      if (typeof args[0] === "function") signatures.set(args[0], [args[1], args[2] as boolean, args[3] as () => unknown[]]);
    } else if (!collected) {
      collected = true;
      // The guard's signature must name the hooks of its own time, not those of a later reload.
      const guard = guards.get(type as Fn);
      if (guard) runtime.collectCustomHooksForSignature(guard);
    }
    return sign(...args);
  };
}

export function signHook(hook: unknown, key: string) {
  if (typeof hook === "function" && !signatures.has(hook)) runtime.setSignature(hook, key);
}

const isSuspension = (e: unknown) =>
  typeof (e as { then?: unknown } | null)?.then === "function" || (e instanceof Error && e.message.startsWith("Suspense Exception"));

function insideErrorBoundary() {
  for (let f = currentFiber()?.return; f; f = f.return) {
    if (f.tag !== 1) continue;
    if ((f.type as { getDerivedStateFromError?: unknown }).getDerivedStateFromError) return true;
    if ((f.stateNode as { componentDidCatch?: unknown } | null)?.componentDidCatch) return true;
  }
  return false;
}

function guard(raw: Fn): Fn {
  const wrapped = function (this: unknown, ...args: unknown[]) {
    // Without a dispatcher this is React calling the component only to learn its stack frame.
    if (!internals.H) return raw.apply(this, args);
    try { return raw.apply(this, args); } catch (err) {
      if (isSuspension(err)) throw err;
      if (probe) { if (!probe.failed) { probe.failed = true; probe.error = err; } }
      else if (roots.size && !insideErrorBoundary()) onHeld(err);
      else throw err;
      // React commits nothing while the root waits, so the screen and all state stay as they are.
      held ??= Promise.withResolvers<void>();
      throw held.promise;
    }
  };
  Object.defineProperty(wrapped, "name", { value: raw.name });
  Object.defineProperty(wrapped, "length", { value: raw.length });
  return wrapped;
}

function release() { held?.resolve(); held = null; }

export type Registration = [type: unknown, id: string];

function register(type: unknown, id: string, before: Map<Family, unknown>) {
  const family = runtime.getFamilyByID(id);
  if (family && !before.has(family)) before.set(family, family.current);
  runtime.register(type, id);
  if (typeof type === "function") {
    if (guards.has(type as Fn) || type.prototype?.isReactComponent) return;
    const g = guard(type as Fn);
    guards.set(type as Fn, g);
    const sig = signatures.get(type);
    if (sig) runtime.setSignature(g, ...sig);
    runtime.register(g, id);
  } else {
    const t = type as { $$typeof?: symbol; type?: unknown; render?: unknown } | null;
    if (t?.$$typeof === MEMO) register(t.type, `${id}$type`, before);
    else if (t?.$$typeof === FORWARD_REF) register(t.render, `${id}$render`, before);
  }
}

function clearRemounts(fiber: Fiber | null) {
  for (let f = fiber; f; f = f.sibling) {
    f._debugNeedsRemount = false;
    if (f.alternate) f.alternate._debugNeedsRemount = false;
    clearRemounts(f.child);
  }
}

/**
 * Swaps in new component versions and re-renders, synchronously. If one throws, everything goes back
 * to the previous versions without a commit, `undo` runs, and the error is returned.
 */
export function refresh(types: Registration[], undo: () => void): { error: unknown } | null {
  const before = new Map<Family, unknown>();
  for (const [type, id] of types) register(type, id, before);
  if (!injected) return null;
  probe = { failed: false };
  let result = probe;
  try { runtime.performReactRefresh(); } catch (error) { result = { failed: true, error }; } finally { probe = null; }
  if (result.failed) {
    for (const [family, type] of before) family.current = type;
    for (const root of roots) clearRemounts(root.current);
    undo();
  }
  release();
  return result.failed ? { error: result.error } : null;
}
