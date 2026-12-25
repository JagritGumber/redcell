// Electrobun's Bun process: the player, the library and one window.
//   KILN_DEMO=1   no sound: a clock instead of mpv
import { resolve } from "node:path";
// Narrow entries: the full "electrobun/main" also loads the WebGPU adapters.
import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";
import events from "electrobun/main/events";
import { RESOURCES_FOLDER } from "electrobun/main/paths";
import { createEngine, createPlayer, loadLibrary } from "@nochrome/audio";
import { serve } from "@nochrome/audio/server";
import type { ToServer } from "@nochrome/audio/client";
import { createDemoPlayer } from "@nochrome/player/demo-player";
import type { Boot, KilnRPC } from "./rpc.ts";

const app = resolve(RESOURCES_FOLDER, "app");
const library = await loadLibrary(resolve(app, "library.json"));
const player = process.env.KILN_DEMO ? createDemoPlayer(library) : createPlayer({ library, engine: createEngine() });

const boot: Boot = {
  library: { albums: library.albums.map((a) => ({ ...a, cover: `views://main/${a.cover.slice(app.length + 1)}` })) },
  state: player.getState(),
};

let receive = (_msg: ToServer) => {};
const rpc = BrowserView.defineRPC<KilnRPC>({
  handlers: { requests: {}, messages: { player: (msg) => receive(msg) } },
});

new BrowserWindow({
  title: "Kiln",
  url: "views://main/index.html",
  frame: { width: 1240, height: 800 },
  preload: `window.kiln=${JSON.stringify(boot)}`,
  rpc,
});
serve(player, (msg) => rpc.send.player(msg), (handler) => { receive = handler; });

events.on("before-quit", () => player.dispose());
