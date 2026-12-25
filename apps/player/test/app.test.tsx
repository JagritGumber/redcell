import { afterEach, expect, test } from "bun:test";
import { resolve } from "node:path";
import { loadLibrary } from "@redcell/audio";
import { createRoot, flushSync } from "@redcell/react-blood";
import { FakeHost } from "@redcell/react-blood/fake-host";
import App, { type Start } from "../src/App.tsx";
import { setTheme } from "@redcell/tailwind";
import { createDemoPlayer, type DemoOptions } from "../src/demo-player.ts";

setTheme("theme.css", await Bun.file(resolve(import.meta.dir, "../theme.css")).text());
const library = await loadLibrary(resolve(import.meta.dir, "../../../assets/library.json"));
const [first, second] = library.albums as [typeof library.albums[0], typeof library.albums[0]];
let close: (() => void) | undefined;
afterEach(() => { close?.(); close = undefined; });

/** The whole app on the strict fake host, with the real Tailwind resolver. Any warning lands in `logs`. */
function open({ start, lib = library, ...demo }: DemoOptions & { start?: Start; lib?: typeof library } = {}) {
  const fake = new FakeHost();
  const logs: string[] = [];
  const logger = { warn: (m: string) => { logs.push(m); }, error: (m: string, e?: unknown) => { logs.push(`${m} ${e ?? ""}`); } };
  const root = createRoot({ transport: fake, logger });
  const player = createDemoPlayer(lib, { tick: 0, ...demo });
  flushSync(() => root.render(<App player={player} library={lib} platform={{ asset: (p) => p, onKey: (fn) => root.onKey(fn) }} start={start} />));
  close = () => { root.unmount(); player.dispose(); };
  const has = (label: string) => !!fake.find((n) => n.props.label === label);
  return { fake, player, logs, has, act: (fn: () => void) => flushSync(fn), text: () => fake.check().text() };
}
const settle = () => Bun.sleep(10);

test("search filters records and songs as you type", async () => {
  const { fake, has, text } = open();
  expect(text()).toContain("Fourteen records");
  fake.type("Search", "vesper");
  await settle();
  expect(text()).toContain("Two records");
  expect(has("Open Rooms Without Clocks")).toBe(true);
  expect(has("Open Slow Weather")).toBe(false);
  fake.type("Search", "tin ROOF");
  await settle();
  expect(text()).toContain("One song");
  expect(text()).toContain("Tin Roof Hymn");
  fake.type("Search", "zzz");
  await settle();
  expect(text()).toContain("Nothing here is called “zzz”");
  fake.click("Clear search");
  await settle();
  expect(text()).toContain("Fourteen records");
});

test("Enter in the search field plays the best match", async () => {
  const { fake, player } = open();
  fake.type("Search", "night bus");
  await settle();
  fake.enter("Search");
  expect(player.getState().queue[0]).toBe("night-bus-1");
});

test("clicking a sleeve plays it, clicking again pauses", async () => {
  const { fake, player, has } = open();
  fake.click(`Play ${second.title}`);
  await settle();
  expect(player.getState()).toMatchObject({ status: "playing", index: 0, queue: second.tracks.map((t) => t.id) });
  expect(has(`Now playing: ${second.tracks[0]!.title}`)).toBe(true);
  fake.click(`Pause ${second.title}`);
  expect(player.getState().status).toBe("paused");
});

test("the caption opens the record; a row plays that song; the heart does not", async () => {
  const { fake, player, text } = open();
  fake.click(`Open ${first.title}`);
  await settle();
  expect(text()).toContain("Released 2021");
  fake.click(`Like ${first.tracks[2]!.title}`);
  expect(player.getState()).toMatchObject({ liked: [first.tracks[2]!.id], status: "idle" });
  fake.click(first.tracks[3]!.title);
  expect(player.getState()).toMatchObject({ index: 3, status: "playing" });
});

test("seek follows the pointer and takes effect on release", async () => {
  const { fake, player } = open();
  player.playAlbum(first.id);
  await settle();
  const { duration } = player.getState();
  fake.pointer("Seek", "down", 100, 5, 1000, 16);
  fake.pointer("Seek", "move", 500, 5, 1000, 16);
  expect(player.getState().position).toBe(0);
  fake.pointer("Seek", "up", 250, 5, 1000, 16);
  expect(player.getState().position).toBeCloseTo(duration / 4, 5);
  fake.pointer("Seek", "down", 10, 5, 1000, 16);
  fake.pointer("Seek", "up", 5000, 5, 1000, 16);
  expect(player.getState().position).toBe(duration);
  fake.pointer("Volume", "down", 28, 5, 112, 32);
  expect(player.getState().volume).toBe(0.25);
});

test("keyboard", async () => {
  const { fake, player, text, has } = open();
  player.playAlbum(first.id);
  fake.key(" ");
  expect(player.getState().status).toBe("paused");
  fake.key(" ");
  fake.key("ArrowRight"); fake.key("ArrowRight"); fake.key("ArrowLeft");
  expect(player.getState().position).toBe(5);
  await settle();
  fake.click(`Now playing: ${first.tracks[0]!.title}`);
  await settle();
  expect(text()).toContain("Back to the shelf");
  fake.key("/");
  await settle();
  expect(text()).not.toContain("Back to the shelf");
  expect(fake.focused).toBe(fake.get("Search"));
  fake.blur();
  fake.click(`Open ${first.title}`);
  await settle();
  fake.key("f", { ctrl: true });
  await settle();
  expect(fake.focused).toBe(fake.get("Search"));
  fake.blur();
  fake.click(`Open ${first.title}`);
  await settle();
  fake.key("Escape");
  await settle();
  expect(has("Add to queue")).toBe(false);
  expect(text()).toContain("Fourteen records");
});

test("the queue lists, jumps and removes", async () => {
  const { fake, player, text } = open({ start: { queue: true } });
  expect(text()).toContain("Nothing lined up");
  player.playAlbum(first.id);
  player.enqueue(first.tracks[0]!.id); // the same song twice
  await settle();
  expect(text()).toContain("6 songs to go");
  fake.click(`Remove ${first.tracks[1]!.title} from queue`);
  await settle();
  expect(player.getState().queue).toHaveLength(6);
  expect(text()).toContain("5 songs to go");
});

test("rows can be reached by keyboard: the title is a button that plays once", async () => {
  const { fake, player } = open({ start: { albumId: first.id, queue: true } });
  const button = (title: string) => fake.find((n) => n.tag === "button" && fake.text(n) === title);
  fake.click(button(first.tracks[2]!.title)!);
  await settle();
  expect(player.getState()).toMatchObject({ index: 2, status: "playing" });
  fake.click(button(first.tracks[1]!.title + first.artist)!); // in the queue
  expect(player.getState()).toMatchObject({ index: 1, status: "playing" });
});

test("trouble is told in the bar and in the full view", async () => {
  const at = { queue: [first.tracks[0]!.id], index: 0, status: "paused" as const };
  expect(open({ initial: { ...at, error: "unrecognized file format" } }).text()).toContain("This file will not play");
  close?.();
  expect(open({ start: { full: true }, initial: { ...at, error: "mpv stopped unexpectedly (SIGKILL)" } }).text()).toContain("Sound stopped");
});

test("the speaker brings the sound back after the volume was dragged to nothing", async () => {
  const { fake, player } = open();
  fake.pointer("Volume", "down", 50, 5, 112, 32);
  fake.pointer("Volume", "up", -40, 5, 112, 32);
  expect(player.getState().volume).toBe(0);
  await settle();
  fake.click("Unmute");
  expect(player.getState()).toMatchObject({ volume: 0.5, muted: false });
});

test("a playing song touches only the bar", async () => {
  const { fake, player } = open();
  player.playAlbum(first.id);
  await settle();
  const from = fake.batches.length;
  for (let i = 0; i < 4; i++) { player.advance(0.25); await settle(); }
  const ops = fake.batches.slice(from).flatMap((b) => b.ops);
  // Per tick at most the seek fill, plus one clock text for the whole second.
  expect(ops.length).toBeGreaterThan(0);
  expect(ops.length).toBeLessThanOrEqual(5);
  expect(ops.every((op) => op[0] === "p" || op[0] === "t")).toBe(true);
});

test("no screen produces a warning", async () => {
  const states: (DemoOptions & { start?: Start; lib?: typeof library })[] = [
    {}, { lib: { albums: [] } }, { start: { liked: true } }, { start: { query: "a" } }, { start: { query: "qqq" } },
    { start: { liked: true, queue: true }, initial: { liked: [first.tracks[0]!.id, second.tracks[0]!.id] } },
    { start: { albumId: first.id, queue: true }, initial: { queue: [first.tracks[0]!.id], index: 0, status: "paused", error: "x" } },
    { start: { full: true, queue: true }, initial: { queue: first.tracks.map((t) => t.id), index: 1, status: "playing", shuffle: true, repeat: "one", muted: true } },
  ];
  for (const state of states) {
    const { fake, logs } = open(state);
    await settle();
    fake.check();
    expect(logs).toEqual([]);
    close?.();
  }
});
