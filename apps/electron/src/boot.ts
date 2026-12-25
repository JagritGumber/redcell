import type { Library, PlayerState, ToClient, ToServer } from "@nochrome/audio/client";

/** Read once by the preload script, so the first render needs no round trip. */
export interface Boot { library: Library; state: PlayerState }

export interface Bridge {
  boot: Boot;
  send(msg: ToServer): void;
  onMessage(fn: (msg: ToClient) => void): void;
}
