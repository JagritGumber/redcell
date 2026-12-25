import { Electroview } from "electrobun/view";
import { createRemotePlayer, type ToClient } from "@nochrome/audio/client";
import { mount } from "@nochrome/player/web";
import type { Boot, KilnRPC } from "./rpc.ts";

declare global { interface Window { kiln: Boot } }
const { library, state } = window.kiln;

let receive = (_msg: ToClient) => {};
const rpc = Electroview.defineRPC<KilnRPC>({
  handlers: { requests: {}, messages: { player: (msg) => receive(msg) } },
});
new Electroview({ rpc });

const player = createRemotePlayer((msg) => rpc.send.player(msg), (handler) => {
  receive = handler;
  handler({ t: "state", state });
});

mount(document.getElementById("root")!, {
  player, library,
  platform: {
    asset: (path) => path,
    onKey(fn) {
      window.addEventListener("keydown", fn);
      return () => window.removeEventListener("keydown", fn);
    },
  },
});
