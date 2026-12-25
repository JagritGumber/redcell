import type { Engine } from "./engine.ts";
import type { Library, PlayerApi, PlayerState, Repeat, Track } from "./types.ts";

export interface PlayerOptions {
  library: Library;
  engine: Engine;
  /** Returns 0 <= n < 1. Injectable for tests. */
  rng?: () => number;
  /** Restore saved preferences. */
  initial?: Partial<Pick<PlayerState, "volume" | "muted" | "shuffle" | "repeat" | "liked">>;
}

export interface Player extends PlayerApi { dispose(): void }

const RESTART_AFTER = 3;
const REPEATS: Repeat[] = ["off", "all", "one"];

/** One queue slot. Slots are compared by identity, so a track can be queued twice. */
interface Slot { id: string }

export function createPlayer({ library, engine, rng = Math.random, initial = {} }: PlayerOptions): Player {
  const tracks = new Map<string, Track>();
  const albumOf = new Map<string, string[]>();
  const albums = new Map<string, string[]>();
  for (const album of library.albums) {
    const ids = album.tracks.map((t) => t.id);
    albums.set(album.id, ids);
    for (const t of album.tracks) { tracks.set(t.id, t); albumOf.set(t.id, ids); }
  }

  let state: PlayerState = {
    status: "idle", queue: [], index: -1, position: 0, duration: 0,
    volume: 1, muted: false, shuffle: false, repeat: "off", liked: [], ...initial,
  };
  let slots: Slot[] = []; // play order
  let natural: Slot[] = []; // unshuffled order
  let hasFile = false; // the engine holds the current track
  let wantPlay = false;
  const listeners = new Set<() => void>();

  function set(patch: Partial<PlayerState>) {
    const keys = Object.keys(patch) as (keyof PlayerState)[];
    if (keys.every((k) => Object.is(patch[k], state[k]))) return;
    const next = { ...state, ...patch };
    if (next.error === undefined) delete next.error;
    state = next;
    for (const fn of [...listeners]) fn();
  }

  const ids = () => slots.map((s) => s.id);
  const durationAt = (i: number) => tracks.get(slots[i]?.id ?? "")?.duration ?? 0;
  const validIndex = (i: number) => Number.isInteger(i) && i >= 0 && i < slots.length;

  function shuffled<T>(list: T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }

  function start(index: number, position = 0) {
    const track = tracks.get(slots[index]!.id)!;
    hasFile = wantPlay = true;
    set({ status: "loading", queue: ids(), index, position, duration: track.duration, error: undefined });
    engine.load(track.file, { start: position });
  }

  /** Nothing loaded, `index` ready to play. */
  function rest(index: number) {
    if (hasFile) engine.stop();
    hasFile = wantPlay = false;
    set({ status: "idle", queue: ids(), index, position: 0, duration: durationAt(index), error: undefined });
  }

  function advance() {
    if (state.index + 1 < slots.length) start(state.index + 1);
    else if (state.repeat === "all" && slots.length) start(0);
    else rest(slots.length ? 0 : -1);
  }

  function setQueue(list: string[], startAt: number | undefined) {
    natural = list.map((id) => ({ id }));
    slots = natural;
    let index = startAt ?? 0;
    if (state.shuffle) {
      const first = natural[startAt ?? Math.floor(rng() * natural.length)]!;
      slots = [first, ...shuffled(natural.filter((s) => s !== first))];
      index = 0;
    }
    start(index);
  }

  function insert(id: string, at: number, naturalAt: number) {
    if (!tracks.has(id)) return;
    const slot = { id };
    slots = slots.toSpliced(at, 0, slot);
    natural = natural.toSpliced(naturalAt, 0, slot);
    if (state.index < 0) rest(0);
    else set({ queue: ids() });
  }

  const off = engine.on((e) => {
    if (!hasFile) return;
    switch (e.type) {
      case "loaded": return set({ status: wantPlay ? "playing" : "paused" });
      case "position": return set({ position: e.position });
      case "duration": return set({ duration: e.duration });
      case "ended":
        if (state.repeat === "one") start(state.index);
        else advance();
        return;
      case "error":
        hasFile = wantPlay = false;
        return set({ status: "paused", error: e.message });
    }
  });

  engine.setVolume(state.volume);
  engine.setMuted(state.muted);

  const api: Player = {
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    playAlbum(albumId, startIndex) {
      const list = albums.get(albumId);
      if (!list?.length) return;
      const ok = startIndex != null && Number.isInteger(startIndex) && startIndex >= 0 && startIndex < list.length;
      setQueue(list, ok ? startIndex : undefined);
    },
    playTrack(trackId) {
      const list = albumOf.get(trackId);
      if (list) setQueue(list, list.indexOf(trackId));
    },
    toggle() {
      if (state.index < 0) return;
      if (!hasFile) return start(state.index, state.position);
      wantPlay = !wantPlay;
      if (wantPlay) engine.play();
      else engine.pause();
      // While still loading, "loaded" settles the status.
      if (state.status !== "loading") set({ status: wantPlay ? "playing" : "paused" });
    },
    next() { if (state.index >= 0) advance(); },
    prev() {
      if (state.index < 0) return;
      if (state.position <= RESTART_AFTER) {
        if (state.index > 0) return start(state.index - 1);
        if (state.repeat === "all") return start(slots.length - 1);
      }
      if (hasFile) engine.seek(0);
      set({ position: 0 });
    },
    seek(seconds) {
      if (state.index < 0 || !Number.isFinite(seconds)) return;
      const position = Math.max(0, state.duration > 0 ? Math.min(seconds, state.duration) : seconds);
      if (hasFile) engine.seek(position);
      set({ position });
    },
    setVolume(v) {
      if (!Number.isFinite(v)) return;
      const volume = Math.min(1, Math.max(0, v));
      engine.setVolume(volume);
      // Moving the slider up is a request to hear something.
      if (state.muted && volume > 0) { engine.setMuted(false); set({ volume, muted: false }); }
      else set({ volume });
    },
    toggleMute() {
      // Dragged down to nothing: there is no level to go back to, so take a middle one.
      if (state.volume === 0) return api.setVolume(0.5);
      engine.setMuted(!state.muted);
      set({ muted: !state.muted });
    },
    toggleShuffle() {
      const shuffle = !state.shuffle;
      const current = slots[state.index];
      if (!current) return set({ shuffle });
      slots = shuffle ? [current, ...shuffled(natural.filter((s) => s !== current))] : natural;
      set({ shuffle, queue: ids(), index: slots.indexOf(current) });
    },
    cycleRepeat() { set({ repeat: REPEATS[(REPEATS.indexOf(state.repeat) + 1) % 3]! }); },
    enqueue(trackId) { insert(trackId, slots.length, natural.length); },
    playNext(trackId) { insert(trackId, state.index + 1, natural.indexOf(slots[state.index]!) + 1); },
    removeFromQueue(index) {
      if (!validIndex(index)) return;
      const gone = slots[index]!;
      slots = slots.filter((s) => s !== gone);
      natural = natural.filter((s) => s !== gone);
      if (index < state.index) return set({ queue: ids(), index: state.index - 1 });
      if (index > state.index) return set({ queue: ids() });
      // The current track went: the one after it takes its place.
      const more = index < slots.length;
      if (wantPlay && more) start(index);
      else if (wantPlay && state.repeat === "all" && slots.length) start(0);
      else rest(more ? index : slots.length ? 0 : -1);
    },
    jumpTo(index) { if (validIndex(index)) start(index); },
    toggleLike(trackId) {
      if (!tracks.has(trackId)) return;
      set({ liked: state.liked.includes(trackId) ? state.liked.filter((t) => t !== trackId) : [...state.liked, trackId] });
    },
    dispose() {
      off();
      listeners.clear();
      engine.dispose();
    },
  };
  return api;
}
