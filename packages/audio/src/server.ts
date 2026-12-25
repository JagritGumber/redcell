import { ACTIONS } from "./actions.ts";
import type { PlayerApi, PlayerState, StatePatch, ToClient, ToServer, Unsubscribe } from "./types.ts";

/** Exposes a player to one remote client. Returns a function that disconnects it. */
export function serve(
  player: PlayerApi,
  send: (msg: ToClient) => void,
  onMessage: (handler: (msg: ToServer) => void) => Unsubscribe | void,
): () => void {
  let sent = player.getState();
  const sendAll = () => { sent = player.getState(); send({ t: "state", state: sent }); };

  const offState = player.subscribe(() => {
    const now = player.getState();
    const patch: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(sent), ...Object.keys(now)]) as Set<keyof PlayerState>) {
      if (!Object.is(sent[k], now[k])) patch[k] = now[k] ?? null;
    }
    sent = now;
    if (Object.keys(patch).length) send({ t: "patch", patch: patch as StatePatch });
  });

  const offMessage = onMessage((msg) => {
    if (msg?.t === "hello") sendAll();
    else if (msg?.t === "call" && ACTIONS.includes(msg.method) && Array.isArray(msg.args)) {
      (player[msg.method] as (...args: unknown[]) => void)(...msg.args);
    }
  });

  sendAll(); // covers a client that said hello before we were listening
  return () => { offState(); offMessage?.(); };
}
