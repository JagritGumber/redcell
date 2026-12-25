// Electron's Node main process: the player, the library and one window.
//   KILN_DEMO=1   no sound: a clock instead of mpv
import { join } from "node:path";
import { app, BrowserWindow, ipcMain, Menu } from "electron";
import { createEngine, createPlayer, loadLibrary } from "@nochrome/audio";
import { serve } from "@nochrome/audio/server";
import type { Library, ToServer } from "@nochrome/audio/client";
import { createDemoPlayer } from "@nochrome/player/demo-player";
import type { Boot } from "./boot.ts";

// Before `ready`, so Electron never builds its default menu.
Menu.setApplicationMenu(null);

const files = process.resourcesPath;
// Not awaited at the top level: Electron holds `ready` back until this module has finished.
void Promise.all([loadLibrary(join(files, "library.json")), app.whenReady()]).then(([lib]) => start(lib));

function start(lib: Library) {
  const player = process.env.KILN_DEMO ? createDemoPlayer(lib) : createPlayer({ library: lib, engine: createEngine() });

  ipcMain.on("boot", (e) => {
    const boot: Boot = {
      library: { albums: lib.albums.map((a) => ({ ...a, cover: a.cover.slice(files.length + 1) })) },
      state: player.getState(),
    };
    e.returnValue = boot;
  });

  // Everything about safety stays at Electron's defaults: sandbox on, contextIsolation on, nodeIntegration off.
  const window = new BrowserWindow({
    title: "Kiln", width: 1240, height: 800, minWidth: 960, minHeight: 640, useContentSize: true,
    backgroundColor: "#f4ebdd",
    // No spell checker for one search field; it would load a dictionary.
    webPreferences: { preload: join(import.meta.dirname, "preload.cjs"), spellcheck: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (e) => e.preventDefault());

  serve(player, (msg) => { if (!window.isDestroyed()) window.webContents.send("player", msg); }, (handler) => {
    ipcMain.on("player", (_e, msg: ToServer) => handler(msg));
  });
  void window.loadFile(join(import.meta.dirname, "page/index.html"));
  app.on("before-quit", () => player.dispose());
}

app.on("window-all-closed", () => app.quit());
