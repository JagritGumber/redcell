// Shared, runtime-free types: safe to import from a webview.
export interface Track { id: string; title: string; artist: string; duration: number; /** absolute path */ file: string }
export interface Album {
  id: string; title: string; artist: string; year: number; genre: string;
  /** absolute path */ cover: string; color: string; colorDark: string; tracks: Track[];
}
export interface Library { albums: Album[] }

export type Status = "idle" | "loading" | "playing" | "paused";
export type Repeat = "off" | "all" | "one";

export interface PlayerState {
  status: Status;
  /** Track ids in play order. The same id may appear more than once. */
  queue: readonly string[];
  /** Current queue position, -1 when the queue is empty. */
  index: number;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: Repeat;
  liked: readonly string[];
  error?: string;
}

export interface PlayerActions {
  playAlbum(albumId: string, startIndex?: number): void;
  /** Plays the track's album, starting at that track. */
  playTrack(trackId: string): void;
  toggle(): void;
  next(): void;
  prev(): void;
  seek(seconds: number): void;
  setVolume(volume: number): void;
  toggleMute(): void;
  toggleShuffle(): void;
  cycleRepeat(): void;
  enqueue(trackId: string): void;
  playNext(trackId: string): void;
  removeFromQueue(index: number): void;
  jumpTo(index: number): void;
  toggleLike(trackId: string): void;
}

/** What the UI uses, local or remote. All functions are bound; pass them around freely. */
export interface PlayerApi extends PlayerActions {
  getState(): PlayerState;
  subscribe(fn: () => void): () => void;
}

export type ToServer = { t: "hello" } | { t: "call"; method: keyof PlayerActions; args: unknown[] };
/** `patch` holds only the changed keys; `error: null` means the error was cleared. */
export type StatePatch = Partial<Omit<PlayerState, "error">> & { error?: string | null };
export type ToClient = { t: "state"; state: PlayerState } | { t: "patch"; patch: StatePatch };
export type Unsubscribe = () => void;
