import { spelled } from "../lib/format.ts";
import { useKiln, usePlayer } from "../lib/store.tsx";
import { Notice } from "../components/Notice.tsx";
import { TrackRow } from "../components/TrackRow.tsx";

export function LikedScreen({ onLibrary }: { onLibrary(): void }) {
  const { places } = useKiln();
  const liked = usePlayer((s) => s.liked);
  // Newest first. Songs whose files are gone are left out.
  const songs = liked.flatMap((id) => places.get(id) ?? []).reverse();
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="flex flex-col px-7 pt-8 pb-10 transition duration-500 starting:translate-y-4 starting:opacity-0">
        <h1 className="px-3 pb-8 font-display text-[80px] leading-[88px] font-extrabold whitespace-nowrap text-ink">
          {songs.length ? `${spelled(songs.length, "song")} you like` : "Nothing liked yet"}
        </h1>
        {songs.length
          ? <div className="flex flex-col">{songs.map((p) => <TrackRow key={p.track.id} place={p} mixed />)}</div>
          : <div className="flex px-3"><Notice icon="heart" text="Press the heart next to a song and it stays here, newest first." action="Browse the library" onAction={onLibrary} /></div>}
      </div>
    </div>
  );
}
