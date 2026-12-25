import type { Library, PlayerApi, PlayerState, Repeat, Track } from "@nochrome/audio/client";

export interface DemoOptions {
  initial?: Partial<PlayerState>;
  /** Milliseconds between position updates, as from the real player. 0 = time stands still until `advance`. */
  tick?: number;
  rng?: () => number;
}
export interface DemoPlayer extends PlayerApi {
  /** Moves the clock, for tests. */
  advance(seconds: number): void;
  dispose(): void;
}

const NEXT: Record<Repeat, Repeat> = { off: "all", all: "one", one: "off" };

/** The player API without sound: a clock instead of an engine. */
export function createDemoPlayer(library: Library, { initial = {}, tick = 250, rng = Math.random }: DemoOptions = {}): DemoPlayer {
  const tracks = new Map<string, Track>();
  for (const a of library.albums) for (const t of a.tracks) tracks.set(t.id, t);
  let state: PlayerState = {
    status: "idle", queue: [], index: -1, position: 0, duration: 0,
    volume: 0.7, muted: false, shuffle: false, repeat: "off", liked: [], ...initial,
  };
  state.duration ||= tracks.get(state.queue[state.index] ?? "")?.duration ?? 0;
  let natural = [...state.queue];
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | undefined;

  function set(patch: Partial<PlayerState>) {
    state = { ...state, ...patch };
    const runs = state.status === "playing" && tick > 0;
    if (runs && !timer) timer = setInterval(() => advance(tick / 1000), tick);
    if (!runs && timer) { clearInterval(timer); timer = undefined; }
    for (const fn of [...listeners]) fn();
  }
  const go = (queue: readonly string[], index: number, status: PlayerState["status"] = "playing") =>
    set({ queue, index, status, position: 0, duration: tracks.get(queue[index] ?? "")?.duration ?? 0 });
  function mixed(ids: readonly string[]) {
    const out = [...ids];
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
    return out;
  }
  function next() {
    if (state.index < 0) return;
    if (state.index + 1 < state.queue.length) go(state.queue, state.index + 1);
    else go(state.queue, 0, state.repeat === "all" ? "playing" : "idle");
  }
  function advance(seconds: number) {
    if (state.status !== "playing") return;
    const position = state.position + seconds;
    if (position < state.duration) set({ position });
    else if (state.repeat === "one") go(state.queue, state.index);
    else next();
  }
  function playAlbum(albumId: string, startIndex?: number) {
    const ids = library.albums.find((a) => a.id === albumId)?.tracks.map((t) => t.id);
    if (!ids?.length) return;
    natural = ids;
    if (!state.shuffle) return go(ids, ids[startIndex ?? 0] ? startIndex ?? 0 : 0);
    const first = ids[startIndex ?? Math.floor(rng() * ids.length)] ?? ids[0]!;
    go([first, ...mixed(ids.filter((id) => id !== first))], 0);
  }
  function insert(id: string, at: number) {
    if (!tracks.has(id)) return;
    natural = [...natural, id];
    const queue = state.queue.toSpliced(at, 0, id);
    if (state.index < 0) go(queue, 0, "idle"); else set({ queue });
  }

  if (state.status === "playing") set({});
  return {
    getState: () => state,
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    advance,
    dispose() { clearInterval(timer); timer = undefined; listeners.clear(); },
    playAlbum,
    playTrack(trackId) {
      const album = library.albums.find((a) => a.tracks.some((t) => t.id === trackId));
      if (album) playAlbum(album.id, album.tracks.findIndex((t) => t.id === trackId));
    },
    toggle() { if (state.index >= 0) set({ status: state.status === "playing" ? "paused" : "playing" }); },
    next,
    prev() {
      if (state.index < 0) return;
      if (state.position > 3 || state.index === 0) set({ position: 0 });
      else go(state.queue, state.index - 1);
    },
    seek(s) { if (state.index >= 0 && Number.isFinite(s)) set({ position: Math.min(state.duration, Math.max(0, s)) }); },
    setVolume(v) { if (Number.isFinite(v)) set({ volume: Math.min(1, Math.max(0, v)), muted: state.muted && v <= 0 }); },
    toggleMute() { set(state.volume === 0 ? { volume: 0.5, muted: false } : { muted: !state.muted }); },
    toggleShuffle() {
      const shuffle = !state.shuffle;
      const now = state.queue[state.index];
      if (now === undefined) return set({ shuffle });
      const queue = shuffle ? [now, ...mixed(state.queue.toSpliced(state.index, 1))] : natural;
      set({ shuffle, queue, index: queue.indexOf(now) });
    },
    cycleRepeat() { set({ repeat: NEXT[state.repeat] }); },
    enqueue(id) { insert(id, state.queue.length); },
    playNext(id) { insert(id, state.index + 1); },
    removeFromQueue(i) {
      const gone = state.queue[i];
      if (gone === undefined) return;
      const queue = state.queue.toSpliced(i, 1);
      natural = natural.toSpliced(natural.indexOf(gone), 1);
      if (i !== state.index) return set({ queue, index: i < state.index ? state.index - 1 : state.index });
      const more = i < queue.length;
      go(queue, more ? i : queue.length ? 0 : -1, more && state.status === "playing" ? "playing" : "idle");
    },
    jumpTo(i) { if (state.queue[i] !== undefined) go(state.queue, i); },
    toggleLike(id) {
      if (tracks.has(id)) set({ liked: state.liked.includes(id) ? state.liked.filter((x) => x !== id) : [...state.liked, id] });
    },
  };
}
