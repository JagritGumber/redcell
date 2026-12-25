import { useKiln, usePlayer, type Place } from "../lib/store.tsx";
import { counted } from "../lib/format.ts";
import { IconButton, type Tone } from "./IconButton.tsx";
import { PlayingBars } from "./PlayingBars.tsx";
import { Cover } from "./Sleeve.tsx";

const LOOK = {
  paper: { panel: "bg-paper-2 text-ink", soft: "text-ink-2", row: "hover:bg-paper-3 active:bg-ink/20", focus: "focus-visible:bg-ink/10", now: "bg-paper-3", bars: "bg-clay" },
  dark: { panel: "bg-ember text-cream", soft: "text-cream/70", row: "hover:bg-cream/10 active:bg-cream/20", focus: "focus-visible:bg-cream/20", now: "bg-cream/10", bars: "bg-sun" },
};

export function QueuePanel({ tone, beside, onClose }: { tone: Tone; beside: boolean; onClose(): void }) {
  const { player, places } = useKiln();
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const on = usePlayer((s) => s.status === "playing" || s.status === "loading");
  const look = LOOK[tone];

  // The same song can be queued twice, so a key is the song and how often it came before.
  const seen = new Map<string, number>();
  const rows = queue.flatMap((id, at) => {
    const place = places.get(id);
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    return place ? [{ key: `${id}/${nth}`, at, place }] : [];
  });
  const left = Math.max(0, queue.length - index - 1);

  const press = (at: number) => (at === index ? player.toggle() : player.jumpTo(at));
  // The whole row can be clicked; for the keyboard its title is a button.
  const row = ({ key, at, place }: { key: string; at: number; place: Place }) => (
    <div key={key} data-shared={`row/${key}`} onClick={() => press(at)}
      className={`group flex h-16 cursor-pointer items-center gap-3 rounded-lg pr-2 pl-3 transition duration-200 starting:translate-y-3 starting:opacity-0 ${at === index ? look.now : look.row} ${at < index ? "opacity-60" : ""}`}>
      <Cover album={place.album} className="size-11 shrink-0 rounded-xs" />
      <button type="button" onClick={(e) => { e.stopPropagation(); press(at); }}
        className={`flex min-w-0 flex-1 cursor-pointer flex-col rounded-sm text-left ${look.focus}`}>
        <span className="truncate text-[15px] leading-5 font-semibold">{place.track.title}</span>
        <span className={`truncate text-sm leading-5 ${look.soft}`}>{place.track.artist}</span>
      </button>
      {at === index
        ? <div className="flex size-10 shrink-0 items-center justify-center"><PlayingBars on={on} className={look.bars} /></div>
        : <IconButton icon="close" tone={tone} label={`Remove ${place.track.title} from queue`} onPress={() => player.removeFromQueue(at)} />}
    </div>
  );

  return (
    <div className={`flex w-[344px] shrink-0 flex-col ${beside ? "" : "absolute inset-y-0 right-0 z-10 shadow-2xl"} transition duration-300 starting:translate-y-4 starting:opacity-0 ${look.panel}`}>
      <div className="flex items-center pt-6 pr-4 pb-4 pl-6">
        <div className="flex flex-1 flex-col">
          <h2 className="font-display text-[32px] leading-10 font-extrabold">Queue</h2>
          <span className={`text-sm leading-5 ${look.soft}`}>{!queue.length ? "Nothing lined up" : left ? `${counted(left, "song")} to go` : "Last song"}</span>
        </div>
        <IconButton icon="close" tone={tone} label="Close queue" onPress={onClose} />
      </div>
      {rows.length
        ? <div className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-6">{rows.map(row)}</div>
        : <p className={`px-6 text-base leading-6 ${look.soft}`}>Play a record, or press the plus next to a song to line it up here.</p>}
    </div>
  );
}
