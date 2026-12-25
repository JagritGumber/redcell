import { useState, type ReactNode } from "react";
import type { Album } from "@nochrome/audio/client";
import { clock } from "../lib/format.ts";
import { useCurrent, useIsOn, useKiln, usePlayer } from "../lib/store.tsx";
import { Icon } from "./Icon.tsx";
import { IconButton } from "./IconButton.tsx";
import { Slider } from "./Slider.tsx";
import { Cover } from "./Sleeve.tsx";
import { LikeButton } from "./TrackRow.tsx";

function Seek({ full }: { full: boolean }) {
  const { player } = useKiln();
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  return (
    <Slider label="Seek" value={duration > 0 ? position / duration : 0} onDone={(v) => { if (duration > 0) player.seek(v * duration); }}
      edge fill={full ? "bg-sun" : "bg-clay group-hover:bg-sun"} rail="bg-cream/20" className="h-4 w-full" />
  );
}

function Time() {
  const position = usePlayer((s) => Math.floor(s.position));
  const duration = usePlayer((s) => s.duration);
  return (
    <div className="flex w-24 shrink-0 text-sm leading-5 text-cream/70">
      <span className="w-11 text-right text-cream">{clock(position)}</span>
      <span className="w-3 text-center">/</span>
      <span className="w-10">{clock(duration)}</span>
    </div>
  );
}

function Volume() {
  const { player } = useKiln();
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const silent = muted || volume === 0;
  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton icon={silent ? "volume-mute" : "volume"} tone="dark" label={silent ? "Unmute" : "Mute"} pressed={silent} onPress={player.toggleMute} />
      <Slider label="Volume" value={muted ? 0 : volume} onDrag={player.setVolume} onDone={player.setVolume} fill="bg-cream" rail="bg-cream/20" className="h-8 w-28" />
    </div>
  );
}

function Transport({ full }: { full: boolean }) {
  const { player } = useKiln();
  const on = useIsOn();
  const ready = usePlayer((s) => s.index >= 0);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const look = full ? "bg-cream text-ember hover:bg-paper-2 active:bg-paper-3" : "bg-clay text-cream hover:bg-clay-2 active:bg-oxblood";
  return (
    <div className={`flex shrink-0 items-center gap-2 transition duration-300 ${ready ? "" : "opacity-50"}`}>
      <IconButton icon="shuffle" tone="dark" label="Shuffle" lit={shuffle} pressed={shuffle} onPress={player.toggleShuffle} />
      <IconButton icon="prev" tone="dark" label="Previous song" onPress={player.prev} />
      {/* Its icon cannot fade from ember to cream with the disc, so the button changes at once. */}
      <button key={full ? "full" : "bar"} type="button" aria-label={on ? "Pause" : "Play"} onClick={player.toggle}
        className={`flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-full transition duration-200 ${look}`}>
        <Icon name={on ? "pause" : "play"} className="size-7" />
      </button>
      <IconButton icon="next" tone="dark" label="Next song" onPress={player.next} />
      <IconButton icon="repeat" tone="dark" lit={repeat !== "off"} badge={repeat === "one" ? "1" : undefined}
        label={{ off: "Repeat", all: "Repeat one song", one: "Stop repeating" }[repeat]} onPress={player.cycleRepeat} />
    </div>
  );
}

/** The sleeve in the bar. Another album's sleeve fades in over the one before it. */
function BarCover({ album }: { album: Album }) {
  const [seen, setSeen] = useState<{ now: Album; before?: Album }>({ now: album });
  if (seen.now !== album) setSeen({ now: album, before: seen.now });
  return (
    <div className="relative size-14 shrink-0">
      {seen.before && <Cover key={`${seen.before.id}/under`} album={seen.before} className="absolute top-0 left-0 size-14 rounded-xs" />}
      <Cover key={album.id} album={album} shared={`now/${album.id}`} className={`absolute top-0 left-0 size-14 rounded-xs transition duration-300 ${seen.before ? "starting:opacity-0" : ""}`} />
    </div>
  );
}

/** `error` is about the file unless it names mpv, the program that plays it. */
const trouble = (error: string) =>
  !error.includes("mpv") ? "This file will not play" : error.includes("not installed") ? "mpv is not installed" : "Sound stopped. Press play.";

/** What is playing. In the full view the sleeve is on screen already, so only the heart stays. */
function Current({ full, onOpen }: { full: boolean; onOpen(): void }) {
  const place = useCurrent();
  const error = usePlayer((s) => s.error);
  if (!place) return <p className="flex-1 text-[15px] leading-5 text-cream/70">Pick a record to start.</p>;
  const { track, album } = place;
  let main: ReactNode = null;
  if (!full) {
    main = (
      <button type="button" aria-label={`Now playing: ${track.title}`} onClick={onOpen}
        className="group flex min-w-0 cursor-pointer items-center gap-4 rounded-sm text-left transition duration-200 focus-visible:bg-cream/20 active:opacity-70">
        <BarCover album={album} />
        <div className="flex w-44 flex-col">
          <span className="truncate text-base leading-6 font-semibold text-cream group-hover:text-sun">{track.title}</span>
          <span className={`truncate text-sm leading-5 ${error ? "text-sun" : "text-cream/70"}`}>{error ? trouble(error) : track.artist}</span>
        </div>
      </button>
    );
  }
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {main}
      <LikeButton id={track.id} title={track.title} tone="dark" />
      {full && error && <span className="truncate text-sm leading-5 text-sun">{trouble(error)}</span>}
    </div>
  );
}

/** Always at the bottom. `full` is the album's dark color while the now-playing view is open. */
export function PlayerBar({ full, onOpen }: { full?: string; onOpen(): void }) {
  return (
    <div className="flex h-24 shrink-0 flex-col bg-ink text-cream transition duration-300" style={full ? { backgroundColor: full } : undefined}>
      <Seek full={!!full} />
      <div className="flex h-[72px] items-center gap-4 px-6">
        <Current full={!!full} onOpen={onOpen} />
        <Transport full={!!full} />
        <div className="flex flex-1 items-center justify-end gap-4">
          <Time />
          <Volume />
        </div>
      </div>
    </div>
  );
}
