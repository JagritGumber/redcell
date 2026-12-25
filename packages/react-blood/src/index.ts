import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ReactNode } from "react";
import { ContinuousEventPriority, DiscreteEventPriority } from "react-reconciler/constants";
import type { FromHost, Hello } from "../../protocol/src/index.ts";
import { HostConnection, type Stats } from "./connection.ts";
import { deliver, type KeyListener } from "./events.ts";
import { consoleLogger, type Logger, OnceLogger } from "./log.ts";
import { connectRefresh, type ErrorInfo, R, runEvent } from "./reconciler.ts";
import { type ClassResolver, defaultClassNames } from "./style.ts";
import { findHost, SpawnTransport, type Transport } from "./transport.ts";
import { Container } from "./tree.ts";

export interface CloseInfo { code: number | null; reason: string }

export interface RootOptions extends Partial<Hello> {
  /** Host binary. Default: NOCHROME_HOST, then dist/host or .cache/host upwards from here. */
  hostPath?: string;
  /** Replaces the spawned process, for example with a FakeHost. */
  transport?: Transport;
  /** className to style. Default: `resolve` of packages/tailwind. */
  classNames?: ClassResolver;
  /** `<img src>` to an absolute path, or undefined if it cannot be drawn. */
  resolveSrc?: (src: string) => string | undefined;
  /** End this process when the window closes. Default: true for a spawned host, false with `transport`. */
  exitOnClose?: boolean;
  /** Show uncaught render errors as text in the window. Default true. */
  errorNotice?: boolean;
  logger?: Logger;
}

export interface Root {
  render(el: ReactNode): void;
  /** Unmounts the app and closes the window. Does not end this process. */
  unmount(): void;
  readonly host: HostConnection;
  /** Keys no text field used, unless an onKeyDown handler stopped them. Returns the unsubscribe function. */
  onKey(fn: KeyListener): () => void;
  /** The window was closed by the user or the host died. May be async; the process waits up to 1 s. */
  onClose(fn: (info: CloseInfo) => void | Promise<void>): () => void;
  readonly stats: Stats;
}

function defaultSrc(src: string): string | undefined {
  if (src.startsWith("file:")) { try { return fileURLToPath(src); } catch { return undefined; } }
  if (/^[a-z][a-z\d+.-]*:/i.test(src)) return undefined;
  return resolve(src);
}

const errorText = (err: unknown) => (err instanceof Error ? (err.stack?.includes(err.message) ? err.stack : `${err}\n${err.stack ?? ""}`) : String(err));

export function createRoot(options: RootOptions = {}): Root {
  const { hostPath, transport: given, classNames, resolveSrc = defaultSrc, exitOnClose = !given, errorNotice = true, logger, ...hello } = options;
  const log = new OnceLogger(logger ?? consoleLogger);
  const transport = given ?? new SpawnTransport(findHost(hostPath));
  for (const f of hello.fonts ?? []) if (!existsSync(f.path)) log.warn(`font file not found: ${f.path}`);

  const host = new HostConnection(transport, log);
  const container = new Container(host, log, { classNames: classNames ?? defaultClassNames(log), resolveSrc });
  const keyListeners = new Set<KeyListener>();
  const closeListeners = new Set<(info: CloseInfo) => void | Promise<void>>();
  let closeSent = false;
  let unmounted = false;

  const closed = (info: CloseInfo) => {
    if (closeSent) return;
    closeSent = true;
    const pending: unknown[] = [];
    runEvent("close", DiscreteEventPriority, () => {
      for (const fn of [...closeListeners]) {
        try { pending.push(fn(info)); } catch (err) { log.error("onClose listener threw", err); }
      }
    });
    if (!exitOnClose) return;
    const done = Promise.allSettled(pending).then((all) => {
      for (const r of all) if (r.status === "rejected") log.error("onClose listener failed", r.reason);
    });
    void Promise.race([done, Bun.sleep(1000)]).then(() => process.exit(info.code === 0 ? 0 : 1));
  };

  const onEvent = (m: FromHost) => {
    switch (m.e) {
      case "ready": case "resize": case "shown": case "err": return;
      case "closed":
        // The host quits once its stdin ends; the user's part is over now.
        transport.close();
        closed({ code: 0, reason: "window closed" });
        return;
      default:
        runEvent(m.e === "ptr" ? `pointer${m.ph}` : m.e, m.e === "ptr" && m.ph === "move" ? ContinuousEventPriority : DiscreteEventPriority, () =>
          deliver(container, m, keyListeners, () => R.flushSyncWork()));
    }
  };

  const report = (what: string, err: unknown, info: ErrorInfo) => log.error(`${what}${info.componentStack ? `\nin:${info.componentStack}` : ""}`, err);
  connectRefresh();
  const fiberRoot = R.createContainer(
    container, 1, null, false, null, "",
    (err, info) => {
      report("uncaught error while rendering; the app was unmounted, the window stays open", err, info);
      if (errorNotice) container.showNotice(errorText(err));
    },
    (err, info) => report("an error boundary caught an error", err, info),
    (err, info) => report("React recovered from an error", err, info),
    () => {},
  );

  host.start({ title: "nochrome", w: 1200, h: 760, ...hello }, onEvent, (code, reason, asked) => {
    if (asked || unmounted) return;
    if (!closeSent) log.error(`the host ended unexpectedly (${reason})`);
    closed({ code, reason });
  });

  return {
    host,
    stats: host.stats,
    render(el) {
      if (unmounted) throw new Error("react-blood: cannot render into an unmounted root");
      connectRefresh();
      R.updateContainer(el, fiberRoot, null, null);
    },
    unmount() {
      if (unmounted) return;
      unmounted = true;
      R.updateContainerSync(null, fiberRoot, null, null);
      R.flushSyncWork();
      R.flushPassiveEffects();
      host.quit();
    },
    onKey(fn) { keyListeners.add(fn); return () => { keyListeners.delete(fn); }; },
    onClose(fn) { closeListeners.add(fn); return () => { closeListeners.delete(fn); }; },
  };
}

/** Like flushSync from react-dom: updates made in `fn` are on the wire when this returns. */
export function flushSync<T>(fn?: () => T): T { return R.flushSyncFromReconciler(fn); }

export { connectRefresh };
export { BloodEvent, type KeyListener } from "./events.ts";
export { BloodElement } from "./tree.ts";
export { HostConnection, type Stats } from "./connection.ts";
export { findHost, SpawnTransport, type Transport, type TransportHandlers } from "./transport.ts";
export type { ClassResolver } from "./style.ts";
export type { Logger } from "./log.ts";
