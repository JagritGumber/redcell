import type { RPCSchema } from "electrobun/view";
import type { Library, PlayerState, ToClient, ToServer } from "@nochrome/audio/client";

export type KilnRPC = {
  bun: RPCSchema<{ requests: {}; messages: { player: ToServer } }>;
  webview: RPCSchema<{ requests: {}; messages: { player: ToClient } }>;
};

/** Handed to the page before its first script runs, so the first render needs no round trip. */
export interface Boot { library: Library; state: PlayerState }
