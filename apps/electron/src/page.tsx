import { createRemotePlayer } from "@nochrome/audio/client";
import { mount } from "@nochrome/player/web";
import type { Bridge } from "./boot.ts";

declare global { interface Window { kiln: Bridge } }
const { boot, send, onMessage } = window.kiln;

const player = createRemotePlayer(send, (handler) => {
  onMessage(handler);
  handler({ t: "state", state: boot.state });
});

mount(document.getElementById("root")!, {
  player, library: boot.library,
  platform: {
    asset: (path) => path,
    onKey(fn) {
      window.addEventListener("keydown", fn);
      return () => window.removeEventListener("keydown", fn);
    },
  },
});
