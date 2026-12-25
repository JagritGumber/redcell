import type { PlayerActions } from "./types.ts";

export const ACTIONS = [
  "playAlbum", "playTrack", "toggle", "next", "prev", "seek", "setVolume", "toggleMute", "toggleShuffle",
  "cycleRepeat", "enqueue", "playNext", "removeFromQueue", "jumpTo", "toggleLike",
] as const satisfies readonly (keyof PlayerActions)[];
