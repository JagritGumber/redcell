import { useKiln, useIsOn, usePlayer, useRoom, type Place } from "../lib/store.tsx";
import { Icon } from "../components/Icon.tsx";
import { Cover } from "../components/Sleeve.tsx";

const titleSize = (s: string, width: number) =>
  s.length > 48 ? "text-[36px] leading-[44px]" : width < 1000 || s.length > 24 ? "text-[52px] leading-[62px]" : width < 1500 && s.length > 12 ? "text-[72px] leading-[86px]" : "text-[96px] leading-[115px]";

function UpNext() {
  const { places, player } = useKiln();
  const next = usePlayer((s) => s.queue[s.index + 1]);
  const place = places.get(next ?? "");
  if (!place) return null;
  return (
    <button type="button" aria-label={`Play next: ${place.track.title}`} onClick={player.next}
      className="group flex cursor-pointer items-center gap-4 rounded-lg text-left transition duration-200 focus-visible:bg-cream/20 active:opacity-70">
      <Cover album={place.album} className="size-14 shrink-0 rounded-xs" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm leading-5 text-cream/70">Next</span>
        <span className="truncate text-lg leading-6 font-semibold text-cream group-hover:text-sun">{place.track.title}</span>
      </div>
    </button>
  );
}

interface Props { place: Place; queueOpen: boolean; onClose(): void; onQueue(): void; onOpen(id: string): void }

/** The record on its own color. The sleeve steps back when the music pauses. */
export function NowPlaying({ place: { track, album }, queueOpen, onClose, onQueue, onOpen }: Props) {
  const on = useIsOn();
  const { w: width, h, beside } = useRoom(queueOpen, true);
  const room = Math.round(Math.max(240, Math.min(h - 128, width * 0.47, 760)));
  const size = on ? room : Math.round(room * 0.9);
  return (
    <div className="flex min-w-0 flex-1 flex-col px-10 pt-6 text-cream">
      <div className="flex justify-between">
        <button type="button" onClick={onClose}
          className="flex h-10 cursor-pointer items-center gap-2 rounded-full pr-4 pl-3 text-[15px] font-semibold text-cream/80 transition duration-200 hover:bg-cream/10 hover:text-cream active:bg-cream/20">
          <Icon name="chevron-down" className="size-5" />
          <span>Back to the shelf</span>
        </button>
        <button type="button" aria-pressed={queueOpen} onClick={onQueue}
          className={`flex h-10 cursor-pointer items-center gap-2 rounded-full pr-4 pl-3 text-[15px] font-semibold transition duration-200 hover:bg-cream/10 active:bg-cream/20 ${queueOpen ? "text-sun" : "text-cream/80"}`}>
          <Icon name="queue" className="size-5" />
          <span>Queue</span>
        </button>
      </div>
      <div className="flex flex-1 items-center gap-12">
        <div className="flex shrink-0 items-center justify-center" style={{ width: room, height: room }}>
          <Cover key={album.id} album={album} shared={`now/${album.id}`} className="shrink-0 rounded-sm shadow-2xl transition-all duration-400 starting:opacity-0" size={size} />
        </div>
        {/* A queue that lies over the page would cut through the words. */}
        <div className={`${queueOpen && !beside ? "hidden" : "flex"} min-w-0 flex-1 flex-col transition duration-400 starting:translate-y-4 starting:opacity-0`} style={{ height: room }}>
          <div className="flex-1" />
          <h1 className={`line-clamp-4 font-display font-extrabold ${titleSize(track.title, width)}`}>{track.title}</h1>
          <div className="pt-4"><span className="truncate text-2xl leading-8 font-semibold">{track.artist}</span></div>
          <button type="button" onClick={() => onOpen(album.id)}
            className="flex max-w-xl cursor-pointer self-start text-left text-lg leading-7 text-cream/70 transition duration-200 hover:text-sun focus-visible:text-sun active:opacity-70">
            <span className="truncate">{`from ${album.title}`}</span>
          </button>
          <div className="flex h-24 items-end"><UpNext /></div>
        </div>
      </div>
    </div>
  );
}
