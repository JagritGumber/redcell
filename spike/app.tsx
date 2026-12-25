// Phase 0 proof: real React state in Bun, drawn by a Blood window over stdio.
import React, { useState } from "react";
import Reconciler from "react-reconciler";
import { DefaultEventPriority, DiscreteEventPriority } from "react-reconciler/constants";

type Node = { type: string; props: any; kids: Node[]; text?: string };
const root: Node = { type: "root", props: {}, kids: [] };
const host = Bun.spawn([".cache/spike"], { stdin: "pipe", stdout: "pipe", stderr: "inherit" });
const flatten = (n: Node): string => n.text ?? n.kids.map(flatten).join("");
let onClick: (() => void) | undefined;
const find = (n: Node, t: string): Node | undefined => (n.type === t ? n : n.kids.map((k) => find(k, t)).find(Boolean));
function flush() {
  onClick = find(root, "button")?.props.onClick;
  host.stdin.write(flatten(find(root, "p")!) + "\n");
  host.stdin.flush();
}
let prio = 0;
const noop = () => {};
const config: any = {
  supportsMutation: true, supportsPersistence: false, supportsHydration: false, isPrimaryRenderer: true,
  createInstance: (type: string, props: any) => ({ type, props, kids: [] }),
  createTextInstance: (text: string) => ({ type: "#text", props: {}, kids: [], text }),
  appendInitialChild: (p: Node, c: Node) => p.kids.push(c),
  appendChild: (p: Node, c: Node) => p.kids.push(c),
  appendChildToContainer: (p: Node, c: Node) => p.kids.push(c),
  insertBefore: (p: Node, c: Node, b: Node) => p.kids.splice(p.kids.indexOf(b), 0, c),
  removeChild: (p: Node, c: Node) => p.kids.splice(p.kids.indexOf(c), 1),
  removeChildFromContainer: (p: Node, c: Node) => p.kids.splice(p.kids.indexOf(c), 1),
  clearContainer: (p: Node) => { p.kids = []; },
  commitTextUpdate: (n: Node, _o: string, t: string) => { n.text = t; },
  commitUpdate: (n: Node, _t: string, _o: any, p: any) => { n.props = p; },
  finalizeInitialChildren: () => false, shouldSetTextContent: () => false,
  getRootHostContext: () => ({}), getChildHostContext: (c: any) => c, getPublicInstance: (i: any) => i,
  prepareForCommit: () => null, resetAfterCommit: flush, preparePortalMount: noop, detachDeletedInstance: noop,
  scheduleTimeout: setTimeout, cancelTimeout: clearTimeout, noTimeout: -1, supportsMicrotasks: true, scheduleMicrotask: queueMicrotask,
  setCurrentUpdatePriority: (p: number) => { prio = p; }, getCurrentUpdatePriority: () => prio,
  resolveUpdatePriority: () => prio || DefaultEventPriority, shouldAttemptEagerTransition: () => false,
  maySuspendCommit: () => false, NotPendingTransition: null, HostTransitionContext: React.createContext(null),
  resolveEventType: () => null, resolveEventTimeStamp: () => -1.1, trackSchedulerEvent: noop, requestPostPaintCallback: noop,
  resetFormInstance: noop, getInstanceFromNode: () => null, beforeActiveInstanceBlur: noop, afterActiveInstanceBlur: noop,
};
const R = Reconciler(config);
function App() {
  const [n, setN] = useState(0);
  return (<div><p>Clicked {n} times</p><button onClick={() => setN((c) => c + 1)}>Add one</button></div>);
}
const c = R.createContainer(root as any, 1, null, false, null, "", console.error, console.error, console.error, noop, null);
R.updateContainer(<App />, c, null, noop);

const lat: number[] = []; let t0 = 0; let buf = "";
for await (const chunk of host.stdout.pipeThrough(new TextDecoderStream())) {
  buf += chunk;
  const lines = buf.split("\n"); buf = lines.pop()!;
  for (const l of lines) {
    const [k, ts, ...rest] = l.split(" ");
    if (k === "click") { t0 = +ts!; prio = DiscreteEventPriority; onClick?.(); R.flushSyncWork(); prio = 0; }
    if (k === "shown") { const ms = t0 ? (+ts! - t0) / 1e6 : 0; if (t0) lat.push(ms); console.log(rest.join(" "), ms ? ms.toFixed(2) + " ms" : ""); }
  }
}
lat.sort((a, b) => a - b);
console.log("samples", lat.length, "median", lat[lat.length >> 1]?.toFixed(2), "max", lat.at(-1)?.toFixed(2));
