import { contextBridge, ipcRenderer } from "electron";
import type { Bridge } from "./boot.ts";

contextBridge.exposeInMainWorld("kiln", {
  boot: ipcRenderer.sendSync("boot"),
  send: (msg) => ipcRenderer.send("player", msg),
  onMessage: (fn) => { ipcRenderer.on("player", (_e, msg) => fn(msg)); },
} satisfies Bridge);
