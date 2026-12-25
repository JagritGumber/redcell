import { Icon, Mark, type IconName } from "./Icon.tsx";

interface ItemProps { icon: IconName; text: string; on: boolean; toggle?: boolean; onPress(): void }

const Item = ({ icon, text, on, toggle, onPress }: ItemProps) => (
  <button type="button" aria-label={text} aria-pressed={on} onClick={onPress}
    className={`flex h-[68px] w-[72px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-[13px] leading-4 font-semibold transition duration-200 ${on ? (toggle ? "bg-paper-3 text-clay-2 focus-visible:bg-ink/20" : "bg-ink text-cream focus-visible:bg-oxblood") : "text-ink-2 hover:bg-paper-3 hover:text-ink active:bg-ink/20"}`}>
    <Icon name={icon} />
    <span>{text}</span>
  </button>
);

interface Props { screen: "library" | "album" | "liked"; queueOpen: boolean; onLibrary(): void; onLiked(): void; onQueue(): void }

export const Rail = ({ screen, queueOpen, onLibrary, onLiked, onQueue }: Props) => (
  <div className="flex w-24 shrink-0 flex-col items-center gap-2 bg-paper-2 pt-6">
    <div className="mb-6 flex flex-col items-center gap-1">
      <Mark />
      <span className="font-display text-lg leading-6 font-extrabold text-ink">Kiln</span>
    </div>
    <Item icon="library" text="Library" on={screen !== "liked"} onPress={onLibrary} />
    <Item icon="queue" text="Queue" toggle on={queueOpen} onPress={onQueue} />
    <Item icon="heart" text="Liked" on={screen === "liked"} onPress={onLiked} />
  </div>
);
