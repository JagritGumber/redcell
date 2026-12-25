import type { Album, Library } from "@nochrome/audio/client";
import type { Place } from "./store.tsx";

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "").toLowerCase();

export interface Found { albums: Album[]; songs: Place[] }

/** Every word must appear. Albums match on title, artist, genre and year; songs on their title. */
export function search(library: Library, query: string): Found {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const has = (text: string) => { const t = plain(text); return words.every((w) => t.includes(w)); };
  const found: Found = { albums: [], songs: [] };
  if (!words.length) return found;
  for (const album of library.albums) {
    if (has(`${album.title} ${album.artist} ${album.genre} ${album.year || ""}`)) found.albums.push(album);
    album.tracks.forEach((track, at) => { if (has(track.title)) found.songs.push({ track, album, at }); });
  }
  return found;
}
