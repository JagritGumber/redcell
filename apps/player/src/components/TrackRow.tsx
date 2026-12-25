import { useEffect, useState } from "react";
import type { Place } from "../lib/store.tsx";
import { useKiln, usePlayer, useTrackActivity } from "../lib/store.tsx";
import { clock } from "../lib/format.ts";
import { Icon } from "./Icon.tsx";
import { IconButton, type Tone } from "./IconButton.tsx";
import { PlayingBars } from "./PlayingBars.tsx";
import { Cover } from "./Sleeve.tsx";

export function LikeButton({ id, title, tone }: { id: string; title: string; tone?: Tone }) {
  const { player } = useKiln();
  const liked = usePlayer((s) => s.liked.includes(id));
  return (
    <IconButton icon={liked ? "heart-filled" : "heart"} label={`${liked ? "Unlike" : "Like"} ${title}`}
      lit={liked} pressed={liked} tone={tone} onPress={() => player.toggleLike(id)} />
  );
}

/** Queues a song and says so with a check for a moment, because the queue itself may be closed. */
function QueueButton({ id, title }: { id: string; title: string }) {
  const { player } = useKiln();
  const [added, setAdded] = useState(0);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(0), 1200);
    return () => clearTimeout(timer);
  }, [added]);
  // Not quite transparent: the native host leaves invisible buttons out of the Tab order.
  return (
    <IconButton icon={added ? "check" : "plus"} lit={added > 0} label={added ? `${title} is in the queue` : `Add ${title} to queue`}
      onPress={() => { player.enqueue(id); setAdded((n) => n + 1); }}
      className={added ? "" : "opacity-1 group-hover:opacity-100 focus-visible:opacity-100"} />
  );
}

/** One song. The whole row can be clicked; for the keyboard its title is a button. Lists of mixed records show the sleeve, an album shows the track number. */
export function TrackRow({ place, mixed = false }: { place: Place; mixed?: boolean }) {
  const { player } = useKiln();
  const { track, album, at } = place;
  const now = useTrackActivity(track.id);
  const press = () => (now === "none" ? player.playTrack(track.id) : player.toggle());
  const current = now !== "none";
  return (
    <div onClick={press} className={`group flex cursor-pointer items-center gap-4 rounded-lg px-3 transition duration-200 hover:bg-paper-2 active:bg-paper-3 ${mixed ? "h-16" : "h-14"}`}>
      {mixed && <Cover album={album} className="size-12 shrink-0 rounded-xs" />}
      {!mixed && (
        <div className="relative flex h-6 w-6 shrink-0 items-center justify-center">
          {current ? <PlayingBars on={now === "on"} /> : (
            <>
              <span className="w-6 text-center text-[15px] leading-6 text-ink-2 group-hover:opacity-0">{at + 1}</span>
              <div className="absolute top-0.5 left-0.5 size-5 text-clay opacity-0 group-hover:opacity-100"><Icon name="play" className="size-5" /></div>
            </>
          )}
        </div>
      )}
      <button type="button" onClick={(e) => { e.stopPropagation(); press(); }}
        className="flex min-w-0 flex-1 cursor-pointer flex-col rounded-sm text-left focus-visible:bg-ink/10">
        <span className={`truncate text-base leading-6 font-semibold ${current ? "text-clay-2" : "text-ink"}`}>{track.title}</span>
        {mixed && <span className="truncate text-sm leading-5 text-ink-2">{track.artist}</span>}
      </button>
      {mixed && current && <PlayingBars on={now === "on"} />}
      {mixed && <span className="w-56 shrink-0 truncate text-sm leading-5 text-ink-2">{album.title}</span>}
      <QueueButton id={track.id} title={track.title} />
      <LikeButton id={track.id} title={track.title} />
      <span className="w-12 shrink-0 text-right text-[15px] leading-6 text-ink-2">{clock(track.duration)}</span>
    </div>
  );
}
