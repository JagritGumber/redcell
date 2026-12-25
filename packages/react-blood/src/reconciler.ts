// The react-reconciler host config. It only translates calls; the tree and the wire live in tree.ts.
import { createContext, version, type ReactNode } from "react";
import createReconciler from "react-reconciler";
import { DefaultEventPriority, DiscreteEventPriority, NoEventPriority } from "react-reconciler/constants";
import type { AnyProps, Container, Instance } from "./tree.ts";

interface HostContext { svg: boolean }
const HTML: HostContext = { svg: false };
const SVG: HostContext = { svg: true };

let priority: number = NoEventPriority;
let eventType: string | null = null;
let eventTime = -1.1;
const noop = () => {};

const config = {
  rendererPackageName: "@redcell/react-blood",
  rendererVersion: version,
  extraDevToolsConfig: null,
  isPrimaryRenderer: true,
  warnsIfNotActing: false,
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  supportsMicrotasks: true,
  scheduleMicrotask: queueMicrotask,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  noTimeout: -1,

  getRootHostContext: () => HTML,
  getChildHostContext: (ctx: HostContext, type: string) => (type === "svg" ? SVG : type === "foreignObject" ? HTML : ctx),
  createInstance: (type: string, props: AnyProps, root: Container, ctx: HostContext, fiber: unknown) => root.create(type, props, ctx.svg, fiber),
  createTextInstance: (text: string, root: Container) => root.createText(text),
  shouldSetTextContent: () => false,
  finalizeInitialChildren: () => false,
  getPublicInstance: (inst: Instance) => inst.element,
  // Building a tree that is not on screen: no ops, see Container.place.
  appendInitialChild: (parent: Instance, child: Instance) => { parent.kids.push(child); child.parent = parent; },

  prepareForCommit: () => null,
  resetAfterCommit: (root: Container) => root.flush(),
  appendChild: (parent: Instance, child: Instance) => parent.root.place(parent, child, null),
  insertBefore: (parent: Instance, child: Instance, before: Instance) => parent.root.place(parent, child, before),
  appendChildToContainer: (root: Container, child: Instance) => root.place(root, child, null),
  insertInContainerBefore: (root: Container, child: Instance, before: Instance) => root.place(root, child, before),
  removeChild: (parent: Instance, child: Instance) => parent.root.remove(parent, child),
  removeChildFromContainer: (root: Container, child: Instance) => root.remove(root, child),
  clearContainer: (root: Container) => root.clear(),
  commitUpdate: (inst: Instance, _type: string, _old: AnyProps, props: AnyProps, fiber: unknown) => inst.root.update(inst, props, fiber),
  commitTextUpdate: (inst: Instance, _old: string, text: string) => inst.root.setText(inst, text),
  resetTextContent: noop,
  commitMount: noop,
  hideInstance: (inst: Instance) => inst.root.setHidden(inst, true),
  hideTextInstance: (inst: Instance) => inst.root.setHidden(inst, true),
  unhideInstance: (inst: Instance) => inst.root.setHidden(inst, false),
  unhideTextInstance: (inst: Instance) => inst.root.setHidden(inst, false),
  detachDeletedInstance: noop,
  preparePortalMount: noop,

  setCurrentUpdatePriority: (p: number) => { priority = p; },
  getCurrentUpdatePriority: () => priority,
  resolveUpdatePriority: () => priority || DefaultEventPriority,
  shouldAttemptEagerTransition: () => false,
  resolveEventType: () => eventType,
  resolveEventTimeStamp: () => eventTime,
  trackSchedulerEvent: noop,
  requestPostPaintCallback: noop,

  maySuspendCommit: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  preloadInstance: () => true,
  startSuspendingCommit: () => null,
  suspendInstance: noop,
  suspendOnActiveViewTransition: noop,
  waitForCommitToBeReady: () => null,
  getSuspendedCommitReason: () => null,
  NotPendingTransition: null,
  HostTransitionContext: createContext(null),
  resetFormInstance: noop,
  bindToConsole: (method: "log" | "warn" | "error", args: unknown[]) => console[method].bind(console, ...args),

  // <ViewTransition>: the host has its own springs, so the update simply applies.
  startViewTransition: (_s: unknown, _root: unknown, _types: unknown, mutate: () => void, layout: () => void, _after: () => void, spawned: () => void) => {
    mutate(); layout(); spawned();
    return null;
  },
  stopViewTransition: noop,
  addViewTransitionFinishedListener: (_t: unknown, fn: () => void) => fn(),
  createViewTransitionInstance: (name: string) => ({ name }),
  applyViewTransitionName: noop,
  restoreViewTransitionName: noop,
  cancelViewTransitionName: noop,
  cancelRootViewTransitionName: noop,
  restoreRootViewTransitionName: noop,
  measureInstance: () => null,
  measureClonedInstance: () => null,
  wasInstanceInViewport: () => false,
  hasInstanceChanged: () => false,
  hasInstanceAffectedParent: () => false,
  // <Fragment ref>: exists, does nothing.
  createFragmentInstance: () => ({}),
  updateFragmentInstanceFiber: noop,
  commitNewChildToFragmentInstance: noop,
  deleteChildFromFragmentInstance: noop,

  getInstanceFromNode: () => null,
  beforeActiveInstanceBlur: noop,
  afterActiveInstanceBlur: noop,
  prepareScopeUpdate: noop,
  getInstanceFromScope: () => null,
};

export type FiberRoot = { readonly current: unknown };
export interface ErrorInfo { componentStack?: string | null }
interface Reconciler {
  createContainer(
    root: Container, tag: 1, hydration: null, strict: boolean, concurrentDefault: null, idPrefix: string,
    onUncaught: (e: unknown, i: ErrorInfo) => void, onCaught: (e: unknown, i: ErrorInfo) => void,
    onRecoverable: (e: unknown, i: ErrorInfo) => void, onTransitionIndicator: () => void,
  ): FiberRoot;
  updateContainer(el: ReactNode, root: FiberRoot, parent: null, done: (() => void) | null): void;
  updateContainerSync(el: ReactNode, root: FiberRoot, parent: null, done: (() => void) | null): void;
  flushSyncWork(): boolean;
  flushPassiveEffects(): boolean;
  flushSyncFromReconciler<T>(fn?: () => T): T;
  injectIntoDevTools(): boolean;
}

// The published types lag behind 0.34, so the used part is typed above.
export const R = (createReconciler as unknown as (c: typeof config) => Reconciler)(config);

/** Runs `fn` as an event of the given priority. Discrete events commit before this returns. */
export function runEvent(type: string, prio: number, fn: () => void) {
  const before = [priority, eventType, eventTime] as const;
  priority = prio;
  eventType = type;
  eventTime = performance.now();
  try { fn(); } finally {
    [priority, eventType, eventTime] = before;
    if (prio === DiscreteEventPriority) R.flushSyncWork();
  }
}

let connectedTo: unknown;
/**
 * Registers this renderer with the global DevTools hook, which react-refresh needs to find mounted
 * trees. createRoot does it too, so call `injectIntoGlobalHook` from react-refresh before the first
 * createRoot; call this again if the hook appears later. True if a hook is connected.
 */
export function connectRefresh(): boolean {
  const hook = (globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown }).__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook) return false;
  if (hook !== connectedTo) { connectedTo = hook; R.injectIntoDevTools(); }
  return true;
}
