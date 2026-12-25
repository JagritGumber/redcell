import { useEffect, useState } from "react";

// Each step is one height per bar; the renderer springs between them.
const STEPS = [[6, 14, 9], [13, 7, 15], [8, 12, 5], [15, 9, 12], [5, 15, 8], [11, 6, 14]];
const STILL = [4, 4, 4];

/** Three bars that move while music plays and rest while it is paused. */
export function PlayingBars({ on, className = "bg-clay" }: { on: boolean; className?: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setStep((s) => (s + 1) % STEPS.length), 320);
    return () => clearInterval(timer);
  }, [on]);
  return (
    <div className="flex h-4 w-4 shrink-0 items-end gap-[2px]">
      {(on ? STEPS[step]! : STILL).map((height, i) => (
        <div key={i} style={{ height }} className={`w-1 rounded-xs transition-all duration-500 ${className}`} />
      ))}
    </div>
  );
}
