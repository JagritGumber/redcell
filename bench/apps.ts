// What is measured. Every app is a release build started through its own run.sh.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dir, "..");
const R = (p: string) => join(ROOT, p);

export interface App {
  id: string;
  name: string;
  /** Started inside the stage. */
  cmd: string[];
  env?: Record<string, string>;
  /** Runs `cmd` inside the stage. Electrobun needs the stage's Xwayland, the others run on Wayland. */
  stage: string[];
  /** What a user has to install, in full. */
  files: string[];
  /** How to rebuild it. */
  build: string;
}

const onWayland = [R("scripts/stage"), "run"];
const onX11 = [R("apps/electrobun/scripts/on-stage.sh")];
const electrobunLib = R("dist/electrobun/lib");

export const KILN: App[] = [
  { id: "nochrome", name: "nochrome", cmd: [R("scripts/start")], stage: onWayland, files: [R("dist/kiln")], build: "scripts/build" },
  { id: "electrobun", name: "Electrobun", cmd: [R("apps/electrobun/run.sh")], stage: onX11, files: [R("dist/electrobun/Kiln"), electrobunLib], build: "apps/electrobun/build.sh kiln" },
  { id: "electron", name: "Electron", cmd: [R("apps/electron/run.sh")], stage: onWayland, files: [R("dist/electron/Kiln-linux-x64")], build: "apps/electron/build.sh kiln" },
];

export const COUNTERS: App[] = [
  { id: "counter-blood", name: "Blood alone", cmd: [R("dist/nochrome-counter-blood/run.sh")], stage: onWayland, files: [R("dist/nochrome-counter-blood")], build: "bench/build.sh counters" },
  { id: "counter-nochrome", name: "nochrome", cmd: [R("dist/nochrome-counter/run.sh")], stage: onWayland, files: [R("dist/nochrome-counter")], build: "bench/build.sh counters" },
  { id: "counter-electrobun", name: "Electrobun", cmd: [R("apps/electrobun/run.sh")], env: { APP: "counter" }, stage: onX11, files: [R("dist/electrobun/Counter"), electrobunLib], build: "apps/electrobun/build.sh counter" },
  { id: "counter-electron", name: "Electron", cmd: [R("apps/electron/run.sh")], env: { APP: "counter" }, stage: onWayland, files: [R("dist/electron/Counter-linux-x64")], build: "apps/electron/build.sh counter" },
];

export const built = (a: App) => existsSync(a.cmd[0]!) && a.files.every((f) => existsSync(f));

/** All in window coordinates. */
export interface Look {
  w: number; h: number;
  /** Where the known text is, its background and its color, and how much of the area must have that color. */
  test: [number, number, number, number]; bg: string; fg: string; permille: number;
  /** Pressed in turn; each press must change `test`. */
  press: [number, number][];
}
export const KILN_LOOK: Look = { w: 1240, h: 800, test: [136, 40, 400, 70], bg: "f4ebdd", fg: "2b1a12", permille: 50, press: [[48, 316], [48, 164]] };
export const COUNTER_LOOK: Look = { w: 320, h: 160, test: [20, 22, 180, 24], bg: "111113", fg: "f4f4f5", permille: 2, press: [[56, 68]] };
