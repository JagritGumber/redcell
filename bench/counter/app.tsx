import { useState } from "react";

// The counter of native/counter and apps/electrobun/counter, same sizes and colors.
export function Counter() {
  const [n, setN] = useState(0);
  return (
    <div className="flex h-full w-full flex-col items-start gap-3 bg-[#111113] p-6 text-[13px] leading-[18px] text-[#f4f4f5]">
      <p>Clicked {n} times</p>
      <button className="rounded-md px-2 py-1 hover:bg-[#232326] active:bg-[#303034]" onClick={() => setN((c) => c + 1)}>Add one</button>
    </div>
  );
}
export const hello = { title: "counter", w: 320, h: 160, bg: 0x111113ff };
