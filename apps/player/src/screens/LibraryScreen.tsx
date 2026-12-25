import { useMemo, type KeyboardEvent, type Ref } from "react";
import type { Album } from "@nochrome/audio/client";
import { counted, spelled } from "../lib/format.ts";
import { search } from "../lib/search.ts";
import { useKiln, useRoom } from "../lib/store.tsx";
import { Icon } from "../components/Icon.tsx";
import { IconButton } from "../components/IconButton.tsx";
import { Notice } from "../components/Notice.tsx";
import { Sleeve } from "../components/Sleeve.tsx";
import { TrackRow } from "../components/TrackRow.tsx";

interface Props { query: string; onQuery(q: string): void; onOpen(id: string): void; field: Ref<HTMLInputElement>; queueOpen: boolean; hidden: boolean }

const SONGS_SHOWN = 40;

export function LibraryScreen({ query, onQuery, onOpen, field, queueOpen, hidden }: Props) {
  const { player, library } = useKiln();
  const { albums } = library;
  const found = useMemo(() => search(library, query), [library, query]);
  const { room, cols, col } = useShelf(queueOpen);
  const shelf = useShelfName(queueOpen, query);
  const searching = query.trim() !== "";
  const songs = albums.reduce((n, a) => n + a.tracks.length, 0);

  // Enter plays the best match.
  const keyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !searching) return;
    if (found.albums[0]) player.playAlbum(found.albums[0].id);
    else if (found.songs[0]) player.playTrack(found.songs[0].track.id);
  };

  let title = spelled(albums.length, "record");
  let sub = counted(songs, "song");
  if (searching) {
    const { albums: a, songs: s } = found;
    title = a.length || !s.length ? spelled(a.length, "record") : spelled(s.length, "song");
    if (!a.length && !s.length) title = "No match";
    sub = a.length && s.length ? `and ${counted(s.length, "song")}` : "";
  }

  // A long title leaves no room beside it.
  if (title.length > 12) sub = "";
  const size = room >= 1000 ? "text-[80px]" : room >= 780 ? "text-[52px]" : "text-[44px]";

  return (
    <div className={hidden ? "hidden" : "flex min-w-0 flex-1 flex-col overflow-y-auto"}>
      <div className="flex flex-col px-7 pt-8 pb-10">
        <div className="flex items-end gap-6 px-3 pb-8">
          <div className="flex min-w-0 flex-1 items-baseline gap-5">
            <h1 className={`font-display leading-[88px] font-extrabold whitespace-nowrap text-ink ${size}`}>{title}</h1>
            <span className="text-xl leading-7 whitespace-nowrap text-ink-2">{sub}</span>
          </div>
          <div className="relative mb-4 w-72 shrink-0">
            <input ref={field} type="text" value={query} placeholder="Search records and songs" aria-label="Search" onKeyDown={keyDown}
              onChange={(e) => onQuery(e.target.value)}
              className="h-12 w-full rounded-full bg-paper-2 pr-12 pl-12 text-base text-ink outline-none transition duration-200 hover:bg-paper-3 focus:bg-paper-3" />
            <div className="absolute top-3.5 left-4 size-5 text-ink-2"><Icon name="search" className="size-5" /></div>
            {searching && <div className="absolute top-1 right-1 size-10"><IconButton icon="close" label="Clear search" onPress={() => onQuery("")} /></div>}
          </div>
        </div>
        {!albums.length ? (
          <div className="flex px-3"><Notice icon="disc" title="The shelf is empty" text="Start Kiln with a folder of music and every album in it gets a place here. MP3, FLAC, Opus, M4A and WAV all work." /></div>
        ) : searching ? (
          <Results albums={found.albums} songs={found.songs} query={query.trim()} onOpen={onOpen} onClear={() => onQuery("")} cols={cols} shelf={shelf} />
        ) : <Shelf albums={albums} onOpen={onOpen} cols={cols} col={col} shelf={shelf} />}
      </div>
    </div>
  );
}

const COLS: Record<number, string> = { 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5", 6: "grid-cols-6" };
const GAP = 24;

/** Columns for the room beside the rail, and the width of one. */
function useShelf(queueOpen: boolean) {
  const room = useRoom(queueOpen).w - 96 - 80;
  const cols = room < 960 ? 4 : room < 1480 ? 5 : 6;
  return { room, cols, col: (room - GAP * (cols - 1)) / cols };
}

/**
 * Names the layout the sleeves lie in, as the start of their shared names. A sleeve then travels
 * between the shelf and its album, and stays put when the shelf itself is laid out anew.
 */
export function useShelfName(queueOpen: boolean, query: string) {
  return `${query.trim() ? "found" : "shelf"}-${useShelf(queueOpen).cols}`;
}

/** One record stands in front, two rows beside it, the rest below. All on the same columns. */
function Shelf({ albums, onOpen, cols, col, shelf }: RowProps & { col: number }) {
  const beside = (cols - 2) * 2;
  if (albums.length <= beside) return <div className="px-3"><Row albums={albums} onOpen={onOpen} cols={cols} shelf={shelf} /></div>;
  return (
    <div className="flex flex-col gap-6 px-3">
      <div className="flex gap-6">
        <div className="flex shrink-0 flex-col" style={{ width: Math.round(col * 2 + GAP) }}><Sleeve album={albums[0]!} onOpen={onOpen} shelf={shelf} big /></div>
        <div className={`grid min-w-0 flex-1 gap-6 ${cols === 4 ? "grid-cols-2" : COLS[cols - 2]}`}>
          {albums.slice(1, beside + 1).map((a) => <Sleeve key={a.id} album={a} onOpen={onOpen} shelf={shelf} />)}
        </div>
      </div>
      <Row albums={albums.slice(beside + 1)} onOpen={onOpen} cols={cols} shelf={shelf} />
    </div>
  );
}

interface RowProps { albums: Album[]; onOpen(id: string): void; cols: number; shelf: string }

const Row = ({ albums, onOpen, cols, shelf }: RowProps) => (
  <div className={`grid gap-6 ${COLS[cols]}`}>
    {albums.map((a) => <Sleeve key={a.id} album={a} onOpen={onOpen} shelf={shelf} />)}
  </div>
);

interface ResultProps extends ReturnType<typeof search> { query: string; onOpen(id: string): void; onClear(): void; cols: number; shelf: string }

function Results({ albums, songs, query, onOpen, onClear, cols, shelf }: ResultProps) {
  if (!albums.length && !songs.length) {
    return <div className="flex px-3"><Notice icon="search" title={`Nothing here is called “${query}”`} text="Try fewer letters, or the name of the artist." action="Clear search" onAction={onClear} /></div>;
  }
  return (
    <div className="flex flex-col gap-8">
      {albums.length > 0 && <div className="px-3"><Row albums={albums} onOpen={onOpen} cols={cols} shelf={shelf} /></div>}
      {songs.length > 0 && (
        <div className="flex flex-col">
          {albums.length > 0 && <h2 className="px-3 pb-3 font-display text-[32px] leading-10 font-bold text-ink">Songs</h2>}
          {songs.slice(0, SONGS_SHOWN).map((p) => <TrackRow key={p.track.id} place={p} mixed />)}
          {songs.length > SONGS_SHOWN && <p className="px-3 pt-4 text-base leading-6 text-ink-2">{`${songs.length - SONGS_SHOWN} more. Keep typing to narrow it down.`}</p>}
        </div>
      )}
    </div>
  );
}
