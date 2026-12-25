import type { MouseEvent } from "react";
import { Icon, type IconName } from "./Icon.tsx";

const TONES = {
  paper: "text-ink-2 hover:bg-ink/10 hover:text-ink active:bg-ink/20 focus-visible:bg-ink/10",
  dark: "text-cream/70 hover:bg-cream/10 hover:text-cream active:bg-cream/20 focus-visible:bg-cream/10",
};
const LIT = {
  paper: "text-clay hover:bg-clay/10 hover:text-clay-2 active:bg-clay/20 focus-visible:bg-clay/10",
  dark: "text-sun hover:bg-cream/10 active:bg-cream/20 focus-visible:bg-cream/10",
};
export type Tone = keyof typeof TONES;

interface Props { icon: IconName; label: string; onPress(): void; tone?: Tone; lit?: boolean; pressed?: boolean; badge?: string; className?: string }

/** A 40 px round button. It keeps its click to itself, so it can sit inside a clickable row. */
export function IconButton({ icon, label, onPress, tone = "paper", lit, pressed, badge, className = "" }: Props) {
  const press = (e: MouseEvent) => { e.stopPropagation(); onPress(); };
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={press}
      className={`relative flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full transition duration-200 ${lit ? LIT[tone] : TONES[tone]} ${className}`}>
      <Icon name={icon} className="size-5" />
      {badge && <span className="absolute top-1 right-1 text-[11px] leading-[14px] font-bold">{badge}</span>}
    </button>
  );
}
