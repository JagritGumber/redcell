import { afterAll, beforeAll, expect, test } from "bun:test";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, createPlayer, loadLibrary, scanFolder, type EngineEvent, type MpvEngine } from "../src/index.ts";

// Every engine here uses the null audio output. Nothing is audible.
const NULL = { args: ["--ao=null"] };
let dir: string;
const engines: MpvEngine[] = [];
const engine = () => { const e = createEngine(NULL); engines.push(e); return e; };
const ff = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
const alive = (pid: number) => {
  try { return !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, "utf8")); } catch { return false; }
};
const sockets = (pid: number) => readdirSync(process.env.XDG_RUNTIME_DIR || tmpdir()).filter((f) => f.startsWith(`kiln-${pid}-`));
async function until(ok: () => unknown, ms = 8000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out: ${ok}`);
    await Bun.sleep(10);
  }
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "kiln-test-"));
  const tone = (hz: number, secs: number, out: string, ...extra: string[]) =>
    ff("-f", "lavfi", "-i", `sine=${hz}:d=${secs}`, ...extra, join(dir, out));
  tone(440, 20, "long.opus", "-c:a", "libopus");
  tone(550, 0.6, "short.opus", "-c:a", "libopus");
});
afterAll(() => {
  for (const e of engines) e.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test("starts lazily, plays, pauses, seeks, and exits on dispose", async () => {
  const e = engine();
  const got: EngineEvent[] = [];
  e.on((x) => got.push(x));
  e.setVolume(0.3);
  expect(e.pid).toBeUndefined();
  e.load(join(dir, "long.opus"));
  await until(() => got.some((x) => x.type === "loaded"));
  const pid = e.pid!;
  await Bun.sleep(1500);
  const positions = () => got.filter((x) => x.type === "position").map((x) => x.position);
  expect(e.position).toBeGreaterThan(0.8);
  expect(e.duration).toBeCloseTo(20, 0);
  expect(positions().length).toBeGreaterThanOrEqual(4);
  expect(positions().length).toBeLessThanOrEqual(8);

  e.pause();
  await Bun.sleep(400); // mpv may report once more when the output buffer has settled
  const n = got.length, at = e.position;
  await Bun.sleep(500);
  expect(got.length).toBe(n);
  expect(e.position).toBe(at);

  e.seek(12);
  await until(() => Math.abs((positions().at(-1) ?? 0) - 12) < 0.4);
  e.play();
  await until(() => e.position > 12.4);
  expect(sockets(process.pid)).toEqual([]);
  e.dispose();
  await until(() => !alive(pid));
});

test("reports the end, load errors, and recovers when mpv is killed", async () => {
  const e = engine();
  const got: string[] = [];
  e.on((x) => { if (x.type !== "position" && x.type !== "duration") got.push(x.type); });
  e.load(join(dir, "short.opus"));
  await until(() => got.includes("ended"));
  expect(got).toEqual(["loaded", "ended"]);
  got.length = 0;
  e.load(join(dir, "missing.opus"));
  await until(() => got.length);
  expect(got).toEqual(["error"]);
  got.length = 0;
  // Rapid changes: only the last file may report anything.
  e.load(join(dir, "short.opus")); e.load(join(dir, "missing.opus")); e.load(join(dir, "long.opus"), { start: 5 });
  await until(() => got.length);
  await until(() => e.position > 5.2);
  expect(got).toEqual(["loaded"]);
  process.kill(e.pid!, "SIGKILL");
  await until(() => got.includes("error"));
  e.load(join(dir, "long.opus"));
  await until(() => got.at(-1) === "loaded");
});

test("a missing mpv is an error, not a crash", async () => {
  const e = createEngine({ mpv: "/nonexistent/mpv" });
  let message = "";
  e.on((x) => { if (x.type === "error") message = x.message; });
  e.load("/x");
  await until(() => message);
  expect(message).toBe("mpv is not installed");
});

for (const runtime of ["bun", "node"]) {
  test(`mpv dies when its ${runtime} parent is killed with SIGKILL`, async () => {
    const parent = spawn(runtime, [join(import.meta.dir, "orphan-parent.ts"), join(dir, "long.opus")], { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    parent.stdout.on("data", (d) => { out += d; });
    await until(() => out.includes("\n"));
    const { mpv, sibling } = JSON.parse(out);
    try {
      expect(alive(mpv)).toBe(true);
      parent.kill("SIGKILL");
      await until(() => !alive(mpv), 3000);
      expect(alive(sibling)).toBe(true);
      expect(sockets(parent.pid!)).toEqual([]);
    } finally { process.kill(sibling); }
  }, 15_000);
}

test("scanFolder and loadLibrary feed the player, which runs through an album", async () => {
  const music = join(dir, "music", "Kitchen Tapes");
  execFileSync("mkdir", ["-p", music, join(dir, "music", "Loose")]);
  ff("-f", "lavfi", "-i", "color=c=0xc04020:s=900x900", "-frames:v", "1", join(dir, "art.png"));
  const tags = (title: string, n: number) => ["-metadata", `title=${title}`, "-metadata", `track=${n}/2`, "-metadata", "album=Kitchen Tapes", "-metadata", "artist=The Test Tones", "-metadata", "date=2021-03-04"];
  ff("-i", join(dir, "short.opus"), "-i", join(dir, "art.png"), "-map", "0:a", "-map", "1:v", "-c:a", "libmp3lame", "-c:v", "mjpeg", "-disposition:v", "attached_pic", ...tags("Second", 2), join(music, "a.mp3"));
  ff("-i", join(dir, "short.opus"), "-map_metadata", "-1", "-c:a", "copy", ...tags("First", 1), join(music, "b.opus"));
  ff("-i", join(dir, "short.opus"), "-map_metadata", "-1", "-c:a", "flac", join(dir, "music", "Loose", "03 - Untagged.flac"));
  writeFileSync(join(music, "broken.mp3"), "not audio");

  const skipped: string[] = [];
  const opts = { cacheDir: join(dir, "cache"), onSkip: (f: string) => void skipped.push(f) };
  const lib = await scanFolder(join(dir, "music"), opts);
  expect(skipped).toEqual([join(music, "broken.mp3")]);
  const tapes = lib.albums.find((a) => a.title === "Kitchen Tapes")!;
  expect(tapes).toMatchObject({ artist: "The Test Tones", year: 2021 });
  expect(tapes.tracks.map((t) => t.title)).toEqual(["First", "Second"]);
  expect(tapes.color).toMatch(/^#[b-c][0-9a-f][3-4][0-9a-f][1-2][0-9a-f]$/);
  const loose = lib.albums.find((a) => a.title === "Loose")!;
  expect(loose.tracks[0]!.title).toBe("Untagged");
  for (const a of lib.albums) expect(existsSync(a.cover)).toBe(true);
  expect(await scanFolder(join(dir, "music"), opts)).toEqual(lib);

  writeFileSync(join(dir, "library.json"), JSON.stringify({ albums: [{ ...tapes, cover: "art.png", tracks: [{ ...tapes.tracks[0], file: "short.opus" }] }] }));
  const loadedLib = await loadLibrary(join(dir, "library.json"));
  expect(loadedLib.albums[0]!.cover).toBe(join(dir, "art.png"));
  expect(loadedLib.albums[0]!.tracks[0]!.file).toBe(join(dir, "short.opus"));

  const e = engine();
  const player = createPlayer({ library: lib, engine: e });
  const seen: string[] = [];
  player.subscribe(() => {
    const s = `${player.getState().index}:${player.getState().status}`;
    if (seen.at(-1) !== s) seen.push(s);
  });
  player.playAlbum(tapes.id);
  await until(() => player.getState().status === "idle");
  expect(seen).toEqual(["0:loading", "0:playing", "1:loading", "1:playing", "0:idle"]);
  const pid = e.pid!;
  player.dispose();
  await until(() => !alive(pid));
}, 20_000);
