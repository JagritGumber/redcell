import { useState, type PointerEvent } from "react";

interface Props {
  label: string;
  /** 0 to 1 */
  value: number;
  /** While dragging. */
  onDrag?(value: number): void;
  /** On release. */
  onDone?(value: number): void;
  fill: string;
  rail: string;
  /** A bare line at the top of its box instead of a line with a thumb in the middle. */
  edge?: boolean;
  className?: string;
}

const at = (e: PointerEvent) => {
  const box = e.currentTarget.getBoundingClientRect();
  return box.width > 0 ? Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) : 0;
};

/** A horizontal slider. The thumb follows the pointer at once; the value wins again after release. */
export function Slider({ label, value, onDrag, onDone, fill, rail, edge, className = "" }: Props) {
  const [held, setHeld] = useState<number | null>(null);
  const move = (e: PointerEvent) => { const v = at(e); setHeld(v); onDrag?.(v); };
  const part = Math.min(1, Math.max(0, held ?? value)) * 100;
  return (
    <div role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part)}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={(e) => { if (held !== null) move(e); }}
      onPointerUp={(e) => { if (held === null) return; onDone?.(at(e)); setHeld(null); }}
      onPointerCancel={() => setHeld(null)}
      className={`group relative flex cursor-pointer overflow-hidden ${edge ? "items-start" : "items-center"} ${className}`}>
      {!edge && <div className={`absolute inset-x-0 h-1 rounded-full ${rail}`} />}
      <div className={`relative shrink-0 transition duration-200 ${edge ? "h-1.5" : "h-1 rounded-full"} ${fill}`} style={{ width: `${part.toFixed(2)}%` }}>
        {!edge && <div className={`absolute -top-1 right-0 size-3 rounded-full opacity-0 transition duration-200 group-hover:opacity-100 ${fill}`} />}
      </div>
      {edge && <div className={`h-1.5 flex-1 ${rail}`} />}
    </div>
  );
}
