import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Library, PlayerApi } from "@nochrome/audio/client";
import { PlayerBar } from "./components/PlayerBar.tsx";
import { QueuePanel } from "./components/QueuePanel.tsx";
import { Rail } from "./components/Rail.tsx";
import { type KeyInput, KilnProvider, type Platform, useCurrent, useKiln, useRoom } from "./lib/store.tsx";
import { AlbumScreen } from "./screens/AlbumScreen.tsx";
import { LibraryScreen, useShelfName } from "./screens/LibraryScreen.tsx";
import { LikedScreen } from "./screens/LikedScreen.tsx";
import { NowPlaying } from "./screens/NowPlaying.tsx";

export type { KeyInput, Platform, Viewport } from "./lib/store.tsx";

/** Where the app opens, for screenshots and benchmarks. */
export interface Start { albumId?: string; liked?: boolean; full?: boolean; queue?: boolean; query?: string }
export interface AppProps { player: PlayerApi; library: Library; platform: Platform; start?: Start }

export default function App({ player, library, platform, start }: AppProps) {
  return (
    <KilnProvider player={player} library={library} platform={platform}>
      <Shell start={start} />
    </KilnProvider>
  );
}

const SEEK_STEP = 5;
const PAPER = "#F4EBDD";
const isField = (target: unknown) => (target as { tagName?: string } | null)?.tagName === "INPUT";

function Shell({ start = {} }: { start?: Start }) {
  const { player, library, platform } = useKiln();
  const [base, setBase] = useState<"library" | "liked">(start.liked ? "liked" : "library");
  const [albumId, setAlbumId] = useState(start.albumId);
  const [full, setFull] = useState(!!start.full);
  const [queueOpen, setQueueOpen] = useState(!!start.queue);
  const [query, setQuery] = useState(start.query ?? "");
  const [searchAsked, askSearch] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const current = useCurrent();
  const room = useRoom(queueOpen, full && !!current);
  const shelf = useShelfName(queueOpen, query);

  const album = library.albums.find((a) => a.id === albumId);
  const playing = full ? current : undefined;
  const screen = album ? "album" : base;

  // Mounted from its first showing on, so that coming back is instant and starts nothing anew.
  const libraryShown = !playing && screen === "library";
  const [libraryUsed, setLibraryUsed] = useState(libraryShown);
  if (libraryShown && !libraryUsed) setLibraryUsed(true);

  const go = (to: "library" | "liked") => { setBase(to); setAlbumId(undefined); };
  const open = (id: string) => { setAlbumId(id); setFull(false); };
  const toggleQueue = () => setQueueOpen((v) => !v);

  const back = () => {
    if (playing) setFull(false);
    else if (queueOpen) setQueueOpen(false);
    else if (album) setAlbumId(undefined);
    else if (base === "liked") go("library");
    else if (query) setQuery("");
  };

  const onKey = useEffectEvent((e: KeyInput) => {
    const command = e.ctrlKey || e.metaKey;
    const typing = isField(e.target);
    if (e.key === "Escape") {
      if (typing && query) setQuery(""); else back();
    } else if ((command && e.key.toLowerCase() === "f") || (e.key === "/" && !typing && !command)) {
      setFull(false);
      go("library");
      askSearch((n) => n + 1);
    } else if (typing || command || e.altKey) return;
    else if (e.key === " ") player.toggle();
    else if (e.key === "ArrowLeft") player.seek(player.getState().position - SEEK_STEP);
    else if (e.key === "ArrowRight") player.seek(player.getState().position + SEEK_STEP);
    else return;
    e.preventDefault();
  });
  useEffect(() => platform.onKey((e) => onKey(e)), [platform]);
  // After the commit that shows the library, because a hidden field cannot take focus.
  useEffect(() => { if (searchAsked) field.current?.focus(); }, [searchAsked]);

  return (
    <div className="flex h-full w-full flex-col bg-paper font-sans text-base text-ink">
      {/* The page itself changes color, so opening and closing the record is one long fade, not a cut. */}
      <div className="relative flex min-h-0 flex-1 transition duration-300" style={{ backgroundColor: playing ? playing.album.colorDark : PAPER }}>
        {!playing && <Rail screen={screen} queueOpen={queueOpen} onLibrary={() => go("library")} onLiked={() => go("liked")} onQueue={toggleQueue} />}
        {(libraryShown || libraryUsed) && <LibraryScreen query={query} onQuery={setQuery} onOpen={open} field={field} queueOpen={queueOpen} hidden={!libraryShown} />}
        {playing ? <NowPlaying place={playing} queueOpen={queueOpen} onClose={() => setFull(false)} onQueue={toggleQueue} onOpen={open} />
          : album ? <AlbumScreen key={album.id} album={album} shelf={shelf} narrow={room.w < 1080} onBack={() => setAlbumId(undefined)} />
          : base === "liked" ? <LikedScreen onLibrary={() => go("library")} /> : null}
        {queueOpen && <QueuePanel beside={room.beside} tone={playing ? "dark" : "paper"} onClose={toggleQueue} />}
      </div>
      <PlayerBar full={playing?.album.colorDark} onOpen={() => setFull(true)} />
    </div>
  );
}
