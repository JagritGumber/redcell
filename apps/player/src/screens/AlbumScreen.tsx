import type { Album } from "@nochrome/audio/client";
import { albumLength, counted, minutes } from "../lib/format.ts";
import { useAlbumActivity, useKiln } from "../lib/store.tsx";
import { Icon } from "../components/Icon.tsx";
import { Cover } from "../components/Sleeve.tsx";
import { TrackRow } from "../components/TrackRow.tsx";

const titleSize = (s: string) =>
  s.length > 60 ? "text-[36px] leading-[44px]" : s.length <= 16 ? "text-[80px] leading-[96px]" : s.length <= 24 ? "text-[64px] leading-[77px]" : "text-[52px] leading-[62px]";

/** Opened like a gatefold: the sleeve and its color on the left, the songs on the right. `shelf` is `useShelfName`. */
export function AlbumScreen({ album, shelf, narrow, onBack }: { album: Album; shelf: string; narrow: boolean; onBack(): void }) {
  const { player } = useKiln();
  const now = useAlbumActivity(album);
  const press = () => (now === "none" ? player.playAlbum(album.id) : player.toggle());
  return (
    <div className="flex min-w-0 flex-1">
      <div className={`relative z-0 flex shrink-0 flex-col ${narrow ? "w-[280px]" : "w-[400px]"}`}>
        <div className="absolute inset-0 -z-10 transition duration-300 starting:opacity-0" style={{ backgroundColor: album.colorDark }} />
        <Cover album={album} shared={`${shelf}/${album.id}`} className={`transition duration-300 ${narrow ? "size-[280px]" : "size-[400px]"}`} />
        <div className="flex flex-1 flex-col p-8 text-cream">
          <span className="line-clamp-4 font-display text-[28px] leading-[34px] font-bold">{album.artist}</span>
          <div className="flex-1" />
          <div className="flex flex-col text-base leading-6 text-cream/80">
            {album.genre && <span className="truncate">{album.genre}</span>}
            {album.year > 0 && <span>{`Released ${album.year}`}</span>}
            <span>{`${counted(album.tracks.length, "song")}, ${minutes(albumLength(album))}`}</span>
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="flex flex-col px-10 pt-6 pb-10 transition duration-300 starting:translate-y-4 starting:opacity-0">
          <div className="flex pb-6">
            <button type="button" onClick={onBack}
              className="flex h-10 cursor-pointer items-center gap-2 rounded-full pr-4 pl-3 text-[15px] font-semibold text-ink-2 transition duration-200 hover:bg-paper-2 hover:text-ink active:bg-paper-3">
              <Icon name="chevron-left" className="size-5" />
              <span>Back</span>
            </button>
          </div>
          <h1 className={`line-clamp-4 px-3 font-display font-extrabold text-ink ${titleSize(album.title)}`}>{album.title}</h1>
          <div className="flex items-center gap-3 px-3 pt-6 pb-8">
            <button type="button" onClick={press}
              className="flex h-14 cursor-pointer items-center gap-3 rounded-full bg-clay pr-7 pl-5 text-lg font-semibold text-cream transition duration-200 hover:bg-clay-2 active:bg-oxblood">
              <Icon name={now === "on" ? "pause" : "play"} />
              <span>{now === "on" ? "Pause" : now === "paused" ? "Resume" : "Play record"}</span>
            </button>
            <button type="button" onClick={() => album.tracks.forEach((t) => player.enqueue(t.id))}
              className="flex h-14 cursor-pointer items-center gap-3 rounded-full pr-6 pl-5 text-lg font-semibold text-ink transition duration-200 hover:bg-paper-2 active:bg-paper-3">
              <Icon name="plus" />
              <span>Add to queue</span>
            </button>
          </div>
          <div className="flex max-w-[840px] flex-col">
            {album.tracks.map((track, at) => <TrackRow key={track.id} place={{ track, album, at }} />)}
          </div>
        </div>
      </div>
    </div>
  );
}
