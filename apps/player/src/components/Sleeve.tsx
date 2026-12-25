import type { Album } from "@nochrome/audio/client";
import { useAlbumActivity, useKiln } from "../lib/store.tsx";
import { Icon } from "./Icon.tsx";

/**
 * `shared` names a cover that is shown in one place at a time: when a commit moves it elsewhere, the
 * new one grows out of the old one's place. In a browser it is only a data attribute.
 * `size` is for a cover whose size follows the window; with a transition it springs to it.
 */
export const Cover = ({ album, className, size, shared }: { album: Album; className: string; size?: number; shared?: string }) => {
  const { platform } = useKiln();
  return (
    <img src={platform.asset(album.cover)} alt={`Sleeve of ${album.title}`} className={`object-cover ${className}`} data-shared={shared}
      style={size === undefined ? { backgroundColor: album.color } : { backgroundColor: album.colorDark, width: size, height: size }} />
  );
};

/** A record on the shelf. The sleeve plays it, the caption opens it. `shelf` is `useShelfName`. */
export function Sleeve({ album, onOpen, shelf, big = false }: { album: Album; onOpen(id: string): void; shelf: string; big?: boolean }) {
  const { player } = useKiln();
  const now = useAlbumActivity(album);
  const press = () => (now === "none" ? player.playAlbum(album.id) : player.toggle());
  return (
    <div className="flex flex-col">
      <button type="button" aria-label={`${now === "on" ? "Pause" : "Play"} ${album.title}`} onClick={press}
        className="group relative flex aspect-square w-full cursor-pointer transition duration-200 focus-visible:opacity-70 active:opacity-70">
        <Cover album={album} shared={`${shelf}/${album.id}`} className="h-full w-full rounded-sm shadow-md transition duration-300" />
        <div className={`absolute flex items-center justify-center rounded-full bg-clay text-cream transition duration-200 group-hover:opacity-100 ${big ? "right-6 bottom-6 size-20" : "right-3 bottom-3 size-12"} ${now === "none" ? "opacity-0" : "opacity-100"}`}>
          <Icon name={now === "on" ? "pause" : "play"} className={big ? "size-9" : "size-6"} />
        </div>
      </button>
      <button type="button" aria-label={`Open ${album.title}`} onClick={() => onOpen(album.id)}
        className={`group flex cursor-pointer flex-col items-stretch rounded-sm text-left transition duration-200 focus-visible:bg-ink/10 active:opacity-70 ${big ? "h-32 pt-4" : "h-16 pt-3"}`}>
        <span className={`truncate font-display font-bold text-ink group-hover:text-clay ${big ? "text-[36px] leading-[44px]" : "text-base leading-6"}`}>{album.title}</span>
        <span className={`truncate text-ink-2 ${big ? "text-lg leading-7" : "text-sm leading-5"}`}>{album.artist}</span>
      </button>
    </div>
  );
}
