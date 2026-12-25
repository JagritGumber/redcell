// A small window for checking real input by hand or with scripts/stage (see input-stage.sh beside it).
// Everything React hears is one line on stdout.
import { useState } from "react";
import { createRoot, type Root } from "../src/index.ts";

const say = (...a: unknown[]) => console.log(...a);
let root: Root;

function App() {
  const [text, setText] = useState("");
  const [upper, setUpper] = useState("");
  const [clicks, setClicks] = useState(0);
  const [at, setAt] = useState(0.25);
  const seek = (e: { clientX: number; currentTarget: any }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const v = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setAt(v);
    say("seek", v.toFixed(3));
  };
  return (
    <div className="flex flex-col gap-4 p-5 w-full h-full bg-neutral-900 text-white">
      <input className="w-[560px] h-10 px-3 rounded-lg bg-neutral-800 text-white" placeholder="Type here" value={text}
        onChange={(e: any) => { setText(e.target.value); say("text", JSON.stringify(e.target.value)); }}
        onFocus={() => say("focus text")} onBlur={() => say("blur text")}
        onKeyDown={(e: any) => { if (e.key === "Enter") say("enter", JSON.stringify(text)); }} />
      <input className="w-[560px] h-10 px-3 rounded-lg bg-neutral-800 text-white" placeholder="UPPER CASE" value={upper}
        onChange={(e: any) => { setUpper(e.target.value.toUpperCase()); say("upper", JSON.stringify(e.target.value)); }} />
      <button className="w-[200px] h-10 rounded-lg bg-neutral-700 hover:bg-neutral-600 active:bg-neutral-500 cursor-pointer"
        onClick={() => { setClicks(clicks + 1); say("click", clicks + 1); }}>{`Clicked ${clicks}`}</button>
      <div className="w-[560px] h-10 rounded-lg bg-neutral-800" onClick={() => say("row click")} onDoubleClick={() => say("row dbl")}>Double click me</div>
      <div className="w-[400px] h-5 rounded bg-neutral-700 cursor-pointer"
        onPointerDown={(e: any) => { say("down"); seek(e); }} onPointerMove={(e: any) => { if (e.buttons) seek(e); }} onPointerUp={() => say("up")}>
        <div className="h-5 rounded bg-red-500" style={{ width: `${at * 100}%` }} />
      </div>
      <div className="w-[560px] h-[200px] overflow-y-auto bg-neutral-800">
        {Array.from({ length: 40 }, (_, i) => <div key={i} className="h-8" onClick={() => say("line", i)}>{`Line ${i}`}</div>)}
      </div>
    </div>
  );
}

root = createRoot({ title: "input", w: 640, h: 560, bg: 0x171717ff });
root.onKey((e) => say("key", JSON.stringify(e.key), e.ctrlKey ? "ctrl" : ""));
root.render(<App />);
await root.host.ready;
say("ready");
