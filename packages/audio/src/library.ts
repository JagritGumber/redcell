import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import type { Album, Library } from "./types.ts";

/** Reads a library.json. Paths in it are relative to the file; the result has absolute paths. */
export async function loadLibrary(path: string): Promise<Library> {
  const raw = JSON.parse(await readFile(path, "utf8")) as Library | Album[];
  const albums = Array.isArray(raw) ? raw : raw.albums;
  if (!Array.isArray(albums)) throw new Error(`${path}: expected { "albums": [...] }`);
  const base = dirname(resolve(path));
  return {
    albums: albums.map((a) => ({
      ...a,
      cover: resolve(base, a.cover),
      tracks: a.tracks.map((t) => ({ ...t, file: resolve(base, t.file) })),
    })),
  };
}

export interface ScanOptions {
  /** Covers and tag results are kept here. Default: $XDG_CACHE_HOME/kiln */
  cacheDir?: string;
  /** Called for files that ffprobe cannot read. They are left out of the library. */
  onSkip?: (file: string, reason: string) => void;
}

const AUDIO = new Set([".mp3", ".flac", ".ogg", ".oga", ".opus", ".m4a", ".aac", ".wav", ".aif", ".aiff", ".wma", ".wv", ".ape", ".mka"]);
const IMAGE = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const COVER_NAMES = ["cover", "folder", "front", "album", "albumart"];
const COVER_SIZE = 720;

interface Probe { stamp: string; duration: number; tags: Record<string, string>; art: boolean }
interface Cache { files: Record<string, Probe>; colors: Record<string, string> }
interface Found { file: string; stamp: string }

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);
const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
const stampOf = (s: { mtimeMs: number; size: number }) => `${Math.round(s.mtimeMs)}-${s.size}`;

function run(cmd: string, args: string[]): Promise<Buffer> {
  return new Promise((ok, fail) => {
    execFile(cmd, args, { encoding: "buffer", maxBuffer: 16 << 20 }, (err, stdout, stderr) => {
      if (!err) return ok(stdout);
      const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
      fail(missing ? new MissingTool(cmd) : new Error(String(stderr).trim().split("\n")[0] || err.message));
    });
  });
}
class MissingTool extends Error { constructor(cmd: string) { super(`${cmd} is not installed`); } }

async function eachLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]!);
  }));
}

async function walk(dir: string, audio: Found[], images: Map<string, string[]>, top = true) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (e) { if (top) throw e; return; }
  for (const e of entries.sort((a, b) => byName(a.name, b.name))) {
    if (e.name.startsWith(".")) continue;
    const path = join(dir, e.name);
    // Links to files are followed, links to folders are not (they can loop).
    if (e.isDirectory()) { await walk(path, audio, images, false); continue; }
    const ext = extname(e.name).toLowerCase();
    if (!AUDIO.has(ext) && !IMAGE.has(ext)) continue;
    const s = await stat(path).catch(() => null);
    if (!s?.isFile()) continue;
    if (AUDIO.has(ext)) audio.push({ file: path, stamp: stampOf(s) });
    else images.set(dir, [...(images.get(dir) ?? []), path]);
  }
}

async function probe(file: string, stamp: string): Promise<Probe> {
  const out = JSON.parse(String(await run("ffprobe", ["-v", "error", "-of", "json", "-show_format", "-show_streams", file])));
  const streams: any[] = out.streams ?? [];
  const audio = streams.find((s) => s.codec_type === "audio");
  if (!audio) throw new Error("no audio in file");
  const tags: Record<string, string> = {};
  // Ogg and Opus keep tags on the stream, most others on the container.
  for (const source of [audio.tags, out.format?.tags]) {
    for (const [k, v] of Object.entries(source ?? {})) {
      const key = k.toLowerCase().replace(/[ _]/g, "");
      if (typeof v === "string" && v.trim() && key.length < 24 && v.length < 512) tags[key] = oneLine(v);
    }
  }
  return {
    stamp, tags,
    duration: Number(out.format?.duration ?? audio.duration) || 0,
    art: streams.some((s) => s.codec_type === "video" && s.disposition?.attached_pic === 1),
  };
}

/** Tags and file names may hold line breaks and tabs; a title is one line. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** The file name without its track number, unless the number is all there is. */
const titleFrom = (file: string) => {
  const name = oneLine(basename(file, extname(file)));
  return name.replace(/^\d{1,3}(\s*[-.]\s*|\s+)/, "") || name || basename(file);
};
const num = (s: string | undefined) => Number.parseInt(s ?? "", 10) || 0;
const hex = (rgb: number[]) => "#" + rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("");
const darken = (color: string) => hex([1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16) * 0.3));

const SLEEVES = ["#b8512d", "#d9822b", "#e0a83a", "#a23a22", "#c97a5f", "#7a2c26", "#8a5a34", "#345681", "#233761", "#cfa27a"];

/** A plain sleeve that is always the same for the same album. */
const solidColor = (seed: string) => SLEEVES[Number.parseInt(hash(seed).slice(0, 8), 16) % SLEEVES.length]!;

/** Builds the library.json structure from a folder of audio files. Needs ffprobe and ffmpeg. */
export async function scanFolder(dir: string, opts: ScanOptions = {}): Promise<Library> {
  const root = resolve(dir);
  const cacheDir = resolve(opts.cacheDir ?? join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "kiln"));
  const coverDir = join(cacheDir, "covers");
  await mkdir(coverDir, { recursive: true });

  const found: Found[] = [];
  const images = new Map<string, string[]>();
  await walk(root, found, images);

  const cacheFile = join(cacheDir, `scan-${hash(root)}.json`);
  let old: Cache = { files: {}, colors: {} };
  try { old = { ...old, ...JSON.parse(await readFile(cacheFile, "utf8")) }; } catch { /* first scan */ }
  const cache: Cache = { files: {}, colors: {} };

  await eachLimit(found, 4, async ({ file, stamp }) => {
    const known = old.files[file];
    try { cache.files[file] = known?.stamp === stamp ? known : await probe(file, stamp); }
    catch (e) {
      if (e instanceof MissingTool) throw e;
      opts.onSkip?.(file, (e as Error).message);
    }
  });

  // One album = same album tag and album artist; without an album artist, same tag and folder;
  // without any album tag, the folder.
  const groups = new Map<string, string[]>();
  for (const { file } of found) {
    const p = cache.files[file];
    if (!p) continue;
    const { album, albumartist } = p.tags;
    const key = album ? `${album.toLowerCase()}\n${albumartist?.toLowerCase() ?? dirname(file)}` : `\n${dirname(file)}`;
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }

  const albums: Album[] = [];
  await eachLimit([...groups], 4, async ([key, files]) => {
    const info = (f: string) => cache.files[f]!;
    files.sort((a, b) =>
      num(info(a).tags.disc) - num(info(b).tags.disc) || num(info(a).tags.track) - num(info(b).tags.track) || byName(a, b));
    const first = files[0]!;
    const tag = (name: string) => files.map((f) => info(f).tags[name]).find(Boolean);
    const artists = new Set(files.map((f) => info(f).tags.artist ?? "Unknown artist"));
    const { path: cover, color } = await coverFor(key, files);
    albums.push({
      id: hash(key),
      title: tag("album") ?? oneLine(basename(dirname(first))),
      artist: tag("albumartist") ?? (artists.size === 1 ? [...artists][0]! : "Various artists"),
      year: num((tag("date") ?? tag("year"))?.match(/\d{4}/)?.[0]),
      genre: tag("genre") ?? "",
      cover, color, colorDark: darken(color),
      tracks: files.map((f) => ({
        id: hash(f),
        title: info(f).tags.title ?? titleFrom(f),
        artist: info(f).tags.artist ?? tag("albumartist") ?? "Unknown artist",
        duration: info(f).duration,
        file: f,
      })),
    });
  });
  albums.sort((a, b) => byName(a.artist, b.artist) || a.year - b.year || byName(a.title, b.title));

  const tmp = `${cacheFile}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(cache));
  await rename(tmp, cacheFile);
  return { albums };

  async function coverFor(key: string, files: string[]): Promise<{ path: string; color: string }> {
    const sources: { file: string; stamp: string }[] = [];
    const embedded = files.find((f) => cache.files[f]!.art);
    if (embedded) sources.push({ file: embedded, stamp: cache.files[embedded]!.stamp });
    const nearby = (images.get(dirname(files[0]!)) ?? [])
      .map((f) => ({ f, rank: COVER_NAMES.indexOf(basename(f, extname(f)).toLowerCase()) }))
      .filter((c) => c.rank >= 0)
      .sort((a, b) => a.rank - b.rank)[0]?.f;
    if (nearby) {
      const s = await stat(nearby).catch(() => null);
      if (s) sources.push({ file: nearby, stamp: stampOf(s) });
    }
    for (const { file, stamp } of sources) {
      const path = join(coverDir, `${hash(`${file}\n${stamp}`)}.jpg`);
      try {
        const known = old.colors[path];
        if (known && (await stat(path).catch(() => null))) return { path, color: (cache.colors[path] = known) };
        await run("ffmpeg", ["-v", "error", "-y", "-i", file, "-map", "0:v:0", "-frames:v", "1",
          "-vf", `scale='min(${COVER_SIZE},iw)':-2`, "-q:v", "3", path]);
        const px = await run("ffmpeg", ["-v", "error", "-i", path, "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
        const color = hex([...px.subarray(0, 3)]);
        cache.colors[path] = color;
        return { path, color };
      } catch (e) {
        if (e instanceof MissingTool) throw e; // unreadable art: try the next source
      }
    }
    const color = solidColor(key);
    const path = join(coverDir, `solid-${color.slice(1)}.png`);
    if (!(await stat(path).catch(() => null))) {
      await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0x${color.slice(1)}:s=64x64`, "-frames:v", "1", path]);
    }
    return { path, color };
  }
}
