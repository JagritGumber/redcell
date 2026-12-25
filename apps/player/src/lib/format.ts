import type { Album } from "@nochrome/audio/client";

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

const WORDS = ("No One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen " +
  "Seventeen Eighteen Nineteen Twenty").split(" ");

/** "Fourteen records", "One song", "212 songs". */
export const spelled = (n: number, noun: string) => `${WORDS[n] ?? n} ${noun}${n === 1 ? "" : "s"}`;
export const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export const albumLength = (a: Album) => a.tracks.reduce((sum, t) => sum + t.duration, 0);
export const minutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} min`;
