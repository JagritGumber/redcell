// The Blood build. Everything here happens once per process; the components are in App.tsx and below.
//   bun src/native.tsx [music folder]
//   KILN_SILENT=1     no sound: a clock instead of mpv. Or the state to begin with, as JSON
//   KILN_NULL=1       the real engine, but mpv plays into nothing
//   KILN_START=json   open on a certain view, see `Start` in App.tsx
//   KILN_SIZE=WxH     size of the window
//   KILN_PLAY=id      start playing this album
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createEngine, createPlayer, loadLibrary, scanFolder } from "@redcell/audio";
import { createRoot } from "@redcell/react-blood";
import { setTheme } from "@redcell/tailwind";
import fontList from "../../../assets/fonts/fonts.json";
import theme from "../theme.css" with { type: "text" };
import App, { type Platform, type Start } from "./App.tsx";
import { createDemoPlayer } from "./demo-player.ts";

// A release has assets/ beside the binary; in the repository they are at its root.
const shipped = resolve(dirname(process.execPath), "assets");
const assets = existsSync(resolve(shipped, "library.json")) ? shipped : resolve(import.meta.dir, "../../../assets");
const { KILN_SILENT, KILN_START, KILN_PLAY, KILN_SIZE, KILN_NULL } = process.env;
const folder = process.argv[2];
const [w = 1240, h = 800] = KILN_SIZE?.split("x").map(Number) ?? [];

setTheme("theme.css", theme);
const root = createRoot({
  title: "Kiln", w, h, minW: 960, minH: 640, bg: 0xf4ebddff,
  fonts: fontList.map((f) => ({ face: f.face, path: resolve(assets, f.path), weight: f.weight })),
});

let size = { w, h };
const resized = new Set<() => void>();
root.host.onMessage((m) => {
  if ((m.e !== "ready" && m.e !== "resize") || (m.w === size.w && m.h === size.h)) return;
  size = { w: m.w, h: m.h };
  for (const fn of [...resized]) fn();
});

const library = await (folder
  ? scanFolder(folder, { onSkip: (file, why) => console.error(`skipped ${file}: ${why}`) })
  : loadLibrary(resolve(assets, "library.json"))
).catch((e: Error) => {
  console.error(`Kiln could not open ${folder ?? assets}: ${e.message}`);
  process.exit(1); // the host closes the window when we are gone
});
const player = KILN_SILENT
  ? createDemoPlayer(library, { initial: KILN_SILENT === "1" ? {} : JSON.parse(KILN_SILENT) })
  : createPlayer({ library, engine: createEngine(KILN_NULL ? { args: ["--ao=null"] } : {}) });
root.onClose(() => player.dispose());

const platform: Platform = {
  asset: (path) => path,
  onKey: (fn) => root.onKey(fn),
  viewport: { get: () => size, subscribe: (fn) => { resized.add(fn); return () => { resized.delete(fn); }; } },
};

const start: Start | undefined = KILN_START ? JSON.parse(KILN_START) : undefined;
if (KILN_PLAY) player.playAlbum(KILN_PLAY);
root.render(<App player={player} library={library} platform={platform} start={start} />);
