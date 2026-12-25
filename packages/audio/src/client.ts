// Runs in a webview: no node imports here or in anything this file imports.
import { ACTIONS } from "./actions.ts";
import type { PlayerActions, PlayerApi, PlayerState, ToClient, ToServer, Unsubscribe } from "./types.ts";

export type * from "./types.ts";

export interface RemotePlayer extends PlayerApi {
  /** Resolves when the first real state has arrived. */
  ready: Promise<void>;
  dispose(): void;
}

/** Same API as the local player. Messages are plain JSON values; the transport serialises them. */
export function createRemotePlayer(
  send: (msg: ToServer) => void,
  onMessage: (handler: (msg: ToClient) => void) => Unsubscribe | void,
): RemotePlayer {
  let state: PlayerState = {
    status: "idle", queue: [], index: -1, position: 0, duration: 0,
    volume: 1, muted: false, shuffle: false, repeat: "off", liked: [],
  };
  let synced = false;
  let resolve!: () => void;
  const ready = new Promise<void>((r) => { resolve = r; });
  const listeners = new Set<() => void>();

  const off = onMessage((msg) => {
    if (msg.t === "state") {
      state = msg.state;
      synced = true;
      resolve();
    } else if (msg.t === "patch" && synced) {
      const { error, ...rest } = msg.patch;
      const next: PlayerState = { ...state, ...rest };
      if (error === null) delete next.error;
      else if (error !== undefined) next.error = error;
      state = next;
    } else return;
    for (const fn of [...listeners]) fn();
  });

  // `onClick={player.toggle}` hands over a click event, which no transport can copy. No action takes an object.
  const plain = (v: unknown) => v === null || typeof v !== "object" || Array.isArray(v);
  const actions = Object.fromEntries(
    ACTIONS.map((method) => [method, (...args: unknown[]) => send({ t: "call", method, args: args.filter(plain) })]),
  ) as unknown as PlayerActions;

  send({ t: "hello" });
  return {
    ...actions,
    ready,
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    dispose() {
      off?.();
      listeners.clear();
    },
  };
}
