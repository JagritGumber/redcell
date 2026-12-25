import { describe, expect, test } from "bun:test";
import { createPlayer, serve, type Engine, type EngineEvent, type Library, type ToClient, type ToServer } from "../src/index.ts";
import { createRemotePlayer } from "../src/client.ts";

const album = (id: string, n: number) => ({
  id, title: id, artist: "x", year: 2020, genre: "", cover: "/c.jpg", color: "#000000", colorDark: "#000000",
  tracks: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, title: `${id}${i}`, artist: "x", duration: 100 + i, file: `/${id}${i}` })),
});
const library: Library = { albums: [album("a", 4), album("b", 2), album("one", 1)] };

function setup(initial = {}) {
  const log: string[] = [];
  let fn: (e: EngineEvent) => void = () => {};
  const engine: Engine = {
    load: (f, o) => void log.push(`load ${f}${o?.start ? ` @${o.start}` : ""}`),
    play: () => void log.push("play"), pause: () => void log.push("pause"), stop: () => void log.push("stop"),
    seek: (s) => void log.push(`seek ${s}`),
    setVolume: (v) => void log.push(`volume ${v}`), setMuted: (m) => void log.push(`mute ${m}`),
    on: (f) => { fn = f; return () => {}; }, dispose() {},
  };
  const p = createPlayer({ library, engine, rng: () => 0, initial });
  log.length = 0;
  return { p, log, fire: (e: EngineEvent) => fn(e), s: () => p.getState() };
}
const loaded = { type: "loaded" } as const, ended = { type: "ended" } as const;

describe("queue", () => {
  test("playAlbum loads, then plays; snapshots are immutable", () => {
    const { p, log, fire, s } = setup();
    const before = s();
    let calls = 0;
    p.subscribe(() => calls++);
    p.playAlbum("a", 1);
    expect(s()).toMatchObject({ status: "loading", queue: ["a0", "a1", "a2", "a3"], index: 1, duration: 101 });
    fire(loaded);
    expect(s().status).toBe("playing");
    expect(before).toMatchObject({ status: "idle", index: -1 });
    expect(s()).toBe(s());
    expect(calls).toBe(2);
    expect(log).toEqual(["load /a1"]);
  });
  test("playTrack queues its album; unknown ids do nothing", () => {
    const { p, s } = setup();
    p.playTrack("nope"); p.playAlbum("nope"); p.toggle(); p.next(); p.prev();
    expect(s().index).toBe(-1);
    p.playTrack("b1");
    expect(s()).toMatchObject({ queue: ["b0", "b1"], index: 1 });
  });
  test("toggle while loading is honoured when the file opens", () => {
    const { p, log, fire, s } = setup();
    p.playAlbum("a"); p.toggle(); fire(loaded);
    expect(s().status).toBe("paused");
    p.toggle();
    expect(s().status).toBe("playing");
    expect(log).toEqual(["load /a0", "pause", "play"]);
  });
  test("enqueue, playNext, jumpTo", () => {
    const { p, log, s } = setup();
    p.enqueue("b0");
    expect(s()).toMatchObject({ status: "idle", queue: ["b0"], index: 0 });
    p.playNext("a1"); p.enqueue("a2"); p.enqueue("b0");
    expect(s().queue).toEqual(["b0", "a1", "a2", "b0"]);
    expect(log).toEqual([]);
    p.jumpTo(9); p.jumpTo(1.5); p.jumpTo(3);
    expect(s().index).toBe(3);
    expect(log).toEqual(["load /b0"]);
  });
  test("remove before, after and at the current track", () => {
    const { p, log, fire, s } = setup();
    p.playAlbum("a", 1); fire(loaded);
    p.removeFromQueue(0);
    expect(s()).toMatchObject({ queue: ["a1", "a2", "a3"], index: 0, status: "playing" });
    p.removeFromQueue(2);
    expect(s().queue).toEqual(["a1", "a2"]);
    p.removeFromQueue(0);
    expect(s()).toMatchObject({ queue: ["a2"], index: 0, status: "loading" });
    p.removeFromQueue(0);
    expect(s()).toMatchObject({ queue: [], index: -1, status: "idle", duration: 0 });
    expect(log).toEqual(["load /a1", "load /a2", "stop"]);
  });
  test("removing the current track while paused does not start playback", () => {
    const { p, log, fire, s } = setup();
    p.playAlbum("a"); fire(loaded); p.toggle(); p.removeFromQueue(0);
    expect(s()).toMatchObject({ status: "idle", index: 0, queue: ["a1", "a2", "a3"] });
    p.toggle();
    expect(log).toEqual(["load /a0", "pause", "stop", "load /a1"]);
  });
});

describe("end of track, repeat, prev", () => {
  test("advances, then rests at the start of the queue", () => {
    const { p, log, fire, s } = setup();
    p.playAlbum("b"); fire(loaded); fire(ended);
    expect(s().index).toBe(1);
    fire(loaded); fire(ended);
    expect(s()).toMatchObject({ status: "idle", index: 0, position: 0, queue: ["b0", "b1"] });
    p.toggle();
    expect(log.at(-1)).toBe("load /b0");
  });
  test("repeat all wraps, repeat one replays but next still advances", () => {
    const { p, log, fire, s } = setup();
    p.playAlbum("b", 1); p.cycleRepeat(); fire(ended);
    expect(s()).toMatchObject({ repeat: "all", index: 0 });
    p.cycleRepeat(); fire(ended);
    expect(s()).toMatchObject({ repeat: "one", index: 0 });
    expect(log).toEqual(["load /b1", "load /b0", "load /b0"]);
    p.next();
    expect(s().index).toBe(1);
    p.cycleRepeat();
    expect(s().repeat).toBe("off");
  });
  test("prev restarts after 3 s, otherwise goes back", () => {
    const { p, log, fire, s } = setup();
    p.playAlbum("a", 1); fire(loaded); fire({ type: "position", position: 3.5 });
    p.prev();
    expect(s()).toMatchObject({ index: 1, position: 0 });
    fire({ type: "position", position: 2 });
    p.prev();
    expect(s().index).toBe(0);
    p.prev();
    expect(s().index).toBe(0);
    expect(log).toEqual(["load /a1", "seek 0", "load /a0", "seek 0"]);
    p.cycleRepeat(); p.prev();
    expect(s().index).toBe(3);
  });
});

describe("shuffle", () => {
  test("keeps the current track, and restores album order", () => {
    const { p, log, s } = setup();
    p.playAlbum("a", 2); p.toggleShuffle();
    expect(s().queue).toEqual(["a2", "a1", "a3", "a0"]);
    expect(s().index).toBe(0);
    p.playNext("b0"); p.enqueue("b1"); p.next();
    p.toggleShuffle();
    expect(s().queue).toEqual(["a0", "a1", "a2", "b0", "a3", "b1"]);
    expect(s().index).toBe(3);
    expect(log).toEqual(["load /a2", "load /b0"]);
  });
  test("playAlbum with shuffle on starts at the asked track", () => {
    const { p, s } = setup({ shuffle: true });
    p.playAlbum("a", 3);
    expect(s()).toMatchObject({ index: 0 });
    expect(s().queue[0]).toBe("a3");
    expect([...s().queue].sort()).toEqual(["a0", "a1", "a2", "a3"]);
  });
});

test("volume, mute, seek clamp, likes", () => {
  const { p, log, fire, s } = setup({ liked: ["b0"] });
  p.setVolume(4); expect(s().volume).toBe(1);
  p.toggleMute(); p.setVolume(0.5);
  expect(s()).toMatchObject({ volume: 0.5, muted: false });
  p.setVolume(0); p.toggleMute(); // nothing to go back to
  expect(s()).toMatchObject({ volume: 0.5, muted: false });
  p.setVolume(NaN); expect(s().volume).toBe(0.5);
  p.playAlbum("a"); fire(loaded); p.seek(1e9);
  expect(s().position).toBe(100);
  p.seek(-1); expect(log.at(-1)).toBe("seek 0");
  p.toggleLike("a1"); p.toggleLike("b0"); p.toggleLike("zzz");
  expect(s().liked).toEqual(["a1"]);
});

test("an engine error pauses, and toggle resumes where it was", () => {
  const { p, log, fire, s } = setup();
  p.playAlbum("a"); fire(loaded); fire({ type: "position", position: 42 });
  fire({ type: "error", message: "gone" });
  expect(s()).toMatchObject({ status: "paused", error: "gone", position: 42 });
  p.toggle();
  expect(s().error).toBeUndefined();
  expect("error" in s()).toBe(false);
  expect(log.at(-1)).toBe("load /a0 @42");
});

test("the remote player mirrors the local one through JSON", async () => {
  const { p, fire, s } = setup();
  let toServer: (m: ToServer) => void = () => {}, toClient: (m: ToClient) => void = () => {};
  const sent: string[] = [];
  const stop = serve(p, (m) => { sent.push(JSON.stringify(m)); toClient(JSON.parse(sent.at(-1)!)); }, (h) => { toServer = h; });
  const sentUp: string[] = [];
  const remote = createRemotePlayer((m) => { sentUp.push(JSON.stringify(m)); toServer(JSON.parse(sentUp.at(-1)!)); }, (h) => { toClient = h; });
  await remote.ready;
  let calls = 0;
  remote.subscribe(() => calls++);
  remote.playAlbum("a", 2); fire(loaded);
  expect(remote.getState()).toEqual(s());
  sent.length = 0;
  fire({ type: "position", position: 1.25 });
  expect(sent).toEqual(['{"t":"patch","patch":{"position":1.25}}']);
  fire({ type: "error", message: "bad" });
  expect(remote.getState().error).toBe("bad");
  remote.toggle();
  expect(remote.getState()).toEqual(s());
  expect("error" in remote.getState()).toBe(false);
  toServer({ t: "call", method: "dispose" as never, args: [] });
  expect(calls).toBe(5);
  // `onClick={player.toggle}`: the event must not reach the transport, which could not copy it.
  (remote.toggle as (e: unknown) => void)({ type: "click", view: () => {} });
  expect(JSON.parse(sentUp.at(-1)!)).toEqual({ t: "call", method: "toggle", args: [] });
  stop();
  p.next();
  expect(remote.getState().index).toBe(2);
});
