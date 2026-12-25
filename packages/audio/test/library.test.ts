import { expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanFolder } from "../src/index.ts";

/** A tenth of a second of silence. */
function wav(): Buffer {
  const data = Buffer.alloc(1600), head = Buffer.alloc(44);
  head.write("RIFF"); head.writeUInt32LE(36 + data.length, 4); head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24); head.writeUInt32LE(16000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

test("odd file names still make a title of one line; unreadable files are reported and left out", async () => {
  const dir = await mkdtemp(join(tmpdir(), "kiln-scan-"));
  try {
    const music = join(dir, "music", "two\nlines");
    await mkdir(music, { recursive: true });
    for (const name of ["01 - .wav", "02 - Plain.wav", "a\n\tb.wav"]) await writeFile(join(music, name), wav());
    await writeFile(join(music, "empty.mp3"), "");
    const skipped: string[] = [];
    const { albums } = await scanFolder(join(dir, "music"), { cacheDir: join(dir, "cache"), onSkip: (f) => skipped.push(f) });
    expect(albums.map((a) => a.title)).toEqual(["two lines"]);
    expect(albums[0]!.tracks.map((t) => t.title).sort()).toEqual(["01 -", "Plain", "a b"]);
    expect(skipped).toEqual([join(music, "empty.mp3")]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
