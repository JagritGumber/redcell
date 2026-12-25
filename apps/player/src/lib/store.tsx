import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { Album, Library, PlayerApi, PlayerState, Track } from "@nochrome/audio/client";

export interface KeyInput {
  key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean;
  target: unknown; preventDefault(): void;
}
export interface Viewport { get(): { w: number; h: number }; subscribe(fn: () => void): () => void }
export interface Platform {
  /** A path from the library as something `<img src>` can show. */
  asset(path: string): string;
  onKey(fn: (e: KeyInput) => void): () => void;
  /** Window size. Without it the app assumes the size it opens with. */
  viewport?: Viewport;
}

export interface Place { track: Track; album: Album; at: number }
interface Kiln { player: PlayerApi; library: Library; platform: Platform; places: Map<string, Place> }

const KilnContext = createContext<Kiln | null>(null);

export function KilnProvider({ player, library, platform, children }: Omit<Kiln, "places"> & { children: ReactNode }) {
  const value = useMemo(() => {
    const places = new Map<string, Place>();
    for (const album of library.albums) album.tracks.forEach((track, at) => places.set(track.id, { track, album, at }));
    return { player, library, platform, places };
  }, [player, library, platform]);
  return <KilnContext value={value}>{children}</KilnContext>;
}

export function useKiln(): Kiln {
  const kiln = useContext(KilnContext);
  if (!kiln) throw new Error("useKiln needs a KilnProvider");
  return kiln;
}

/** Re-renders only when what `pick` returns changes. `pick` must return a primitive or a part of the state. */
export function usePlayer<T>(pick: (s: PlayerState) => T): T {
  const { player } = useKiln();
  const read = () => pick(player.getState());
  return useSyncExternalStore(player.subscribe, read, read);
}

const isOn = (s: PlayerState) => s.status === "playing" || s.status === "loading";
export const useIsOn = () => usePlayer(isOn);

export type Activity = "on" | "paused" | "none";
const activity = (s: PlayerState): Activity => (isOn(s) ? "on" : "paused");

export function useAlbumActivity(album: Album): Activity {
  const { places } = useKiln();
  return usePlayer((s) => (s.status !== "idle" && places.get(s.queue[s.index] ?? "")?.album === album ? activity(s) : "none"));
}
export const useTrackActivity = (id: string): Activity =>
  usePlayer((s) => (s.status !== "idle" && s.queue[s.index] === id ? activity(s) : "none"));

export function useCurrent(): Place | undefined {
  const { places } = useKiln();
  return places.get(usePlayer((s) => s.queue[s.index]) ?? "");
}

const SIZE = { w: 1240, h: 800 };
const fixed: Viewport = { get: () => SIZE, subscribe: () => () => {} };
export function useViewport() {
  const view = useKiln().platform.viewport ?? fixed;
  return useSyncExternalStore(view.subscribe, view.get, view.get);
}

export const QUEUE_WIDTH = 344;
/** From this window width on the queue stands beside the page; in a smaller window it lies over it, and the shelf stays where it is. */
const BESIDE = 1500;
/** The now-playing view has nothing to rearrange, so it makes room much earlier. */
const BESIDE_FULL = 1240;

/** Width left for the page (rail included) and height above the bar. */
export function useRoom(queueOpen: boolean, full = false) {
  const { w, h } = useViewport();
  const beside = w >= (full ? BESIDE_FULL : BESIDE);
  return { beside, w: queueOpen && beside ? w - QUEUE_WIDTH : w, h: h - 96 };
}
