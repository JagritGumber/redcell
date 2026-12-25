// @ts-nocheck  numeric scratch code; noUncheckedIndexedAccess only adds noise here
// Synthesises the demo library, encodes it to Opus with tags, and writes assets/library.json.
//   scripts/heavy bun tools/gen/tracks.ts [album-id ...]     (audio + json)
//   bun tools/gen/tracks.ts --json                          (json only)
import { $ } from "bun";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";

const ROOT = `${import.meta.dir}/../..`;
const ASSETS = `${ROOT}/assets`;
const TMP = `${ROOT}/.cache/art/audio`;
mkdirSync(TMP, { recursive: true });
const SR = 48000;

// ---------- library ----------
type Voice = "pluck" | "nylon" | "keys" | "piano" | "vibes" | "flute" | "brass" | "organ" | "bell" | "saw";
type Groove = "none" | "brush" | "swing" | "bossa" | "slow" | "house" | "march" | "waltz" | "break" | "shuffle";
interface Track { title: string; key: number; bpm: number; prog: string; b?: string; bars: number; lead?: Voice; comp?: Voice; density?: number }
interface Album {
  id: string; title: string; artist: string; year: number; genre: string;
  meter: 3 | 4; swing: number; groove: Groove; comp: Voice; lead: Voice; pad: number; bass: "round" | "sub" | "upright"; space: number; style: "arp" | "stab" | "roll" | "hold" | "strum" | "pulse";
  /** Which cover colour to sample; the nearest one actually printed on the sleeve is used. */
  tint: string;
  tracks: Track[];
}
// Chords: roman-ish "semitones from key:quality", one per bar.
const Q: Record<string, number[]> = {
  M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], "7": [0, 4, 7, 10], M9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14],
  "6": [0, 4, 7, 9], s: [0, 5, 7], a: [0, 4, 7, 14], ma: [0, 3, 7, 14], h: [0, 3, 6, 10], "9": [0, 4, 10, 14],
};
const albums: Album[] = [
  { id: "slow-weather", tint: "#D0682A", title: "Slow Weather", artist: "The Loam Assembly", year: 2021, genre: "Folk", meter: 4, swing: 0.04, groove: "brush", comp: "pluck", lead: "flute", pad: 0.5, bass: "upright", space: 0.3, style: "arp", tracks: [
    { title: "Barometer Falling", key: 50, bpm: 84, prog: "0:a 9:m7 5:M7 7:s", b: "2:m7 7:s 0:a 9:m7", bars: 28 },
    { title: "A Field Before Rain", key: 55, bpm: 72, prog: "0:M7 4:m7 5:a 5:M7", b: "9:m7 7:M 5:M7 0:a", bars: 20, lead: "piano" },
    { title: "Tin Roof Hymn", key: 48, bpm: 92, prog: "0:M 5:a 0:M 7:s", b: "9:m 5:a 0:M 7:M", bars: 20, lead: "nylon" },
    { title: "Low Cloud, High Hedge", key: 52, bpm: 78, prog: "0:ma 8:M7 3:a 10:M", b: "5:m7 8:M7 0:ma 10:s", bars: 24 },
    { title: "The Long Clearing", key: 53, bpm: 66, prog: "0:M9 7:a 9:m7 5:M7", b: "2:m9 5:M7 0:M9 7:s", bars: 20, comp: "keys" },
    { title: "Everything Dries Eventually", key: 50, bpm: 96, prog: "0:a 5:a 9:m7 7:M", b: "5:M7 7:M 4:m7 9:m7", bars: 32, lead: "vibes" } ] },
  { id: "night-bus", tint: "#24396A", title: "Night Bus to Nowhere Much", artist: "Vesper Okonjo", year: 2019, genre: "Downtempo", meter: 4, swing: 0.12, groove: "slow", comp: "keys", lead: "saw", pad: 0.55, bass: "sub", space: 0.28, style: "hold", tracks: [
    { title: "Upper Deck, Front Seat", key: 49, bpm: 78, prog: "0:m9 5:9 10:M9 3:M7", b: "8:M7 7:m7 5:m9 7:7", bars: 24 },
    { title: "Request Stop", key: 46, bpm: 84, prog: "0:m9 8:M9 5:m9 7:m7", b: "3:M7 2:h 7:7 0:m9", bars: 24, lead: "vibes" },
    { title: "Last One Home Gets the Light", key: 51, bpm: 70, prog: "0:M9 9:m9 2:m9 7:9", b: "5:M7 4:m7 2:m9 7:s", bars: 20, lead: "flute" } ] },
  { id: "marmalade-hours", tint: "#EF8A22", title: "Marmalade Hours", artist: "Ondine Marchetti", year: 2023, genre: "Chamber Pop", meter: 4, swing: 0.06, groove: "shuffle", comp: "piano", lead: "vibes", pad: 0.3, bass: "round", space: 0.2, style: "stab", tracks: [
    { title: "Ten Past Orange", key: 53, bpm: 112, prog: "0:M7 9:m7 2:m7 7:9", b: "5:M7 5:m7 4:m7 9:7", bars: 36 },
    { title: "Peel", key: 50, bpm: 104, prog: "0:6 4:m7 5:M7 7:7", b: "9:m7 2:9 5:M7 7:s", bars: 24, lead: "flute" },
    { title: "Toast for Two, Table for One", key: 55, bpm: 120, prog: "0:M 4:m7 9:m7 5:6", b: "2:m7 5:m7 0:M7 7:9", bars: 40, lead: "nylon" } ] },
  { id: "three-chairs", tint: "#E3A02C", title: "Three Chairs", artist: "Halden Brisk Trio", year: 1964, genre: "Jazz", meter: 4, swing: 0.3, groove: "swing", comp: "piano", lead: "vibes", pad: 0, bass: "upright", space: 0.16, style: "stab", tracks: [
    { title: "Sit Down, Norman", key: 53, bpm: 138, prog: "0:7 5:9 0:7 0:7 5:9 5:9 0:7 9:7 2:m7 7:9 0:7 7:9", bars: 48, density: 1.2 },
    { title: "Upholstery", key: 51, bpm: 116, prog: "2:m9 7:9 0:M9 9:m7", b: "5:m9 10:9 3:M9 7:7", bars: 36, lead: "piano", comp: "keys" },
    { title: "The Wobbly One", key: 48, bpm: 152, prog: "0:m9 0:m9 5:m9 0:m9 8:M7 7:7 0:m9 7:7", bars: 52, density: 1.1 } ] },
  { id: "brass-for-breakfast", tint: "#C7371F", title: "Brass for Breakfast", artist: "Kettle Parade", year: 1978, genre: "Funk", meter: 4, swing: 0.1, groove: "break", comp: "organ", lead: "brass", pad: 0, bass: "round", space: 0.13, style: "stab", tracks: [
    { title: "Sunny Side Strut", key: 51, bpm: 104, prog: "0:9 0:9 5:9 0:9", b: "8:M7 10:9 0:9 7:7", bars: 32, density: 1.2 },
    { title: "Two Eggs and a Trombone", key: 46, bpm: 112, prog: "0:m9 5:9 0:m9 5:9", b: "3:M7 8:M7 2:h 7:7", bars: 28 } ] },
  { id: "long-afternoon", tint: "#B94E2A", title: "The Long Afternoon", artist: "Odalys Ferne", year: 2016, genre: "Bossa Nova", meter: 4, swing: 0, groove: "bossa", comp: "nylon", lead: "flute", pad: 0.22, bass: "upright", space: 0.22, style: "strum", tracks: [
    { title: "Shutters", key: 50, bpm: 124, prog: "0:M9 0:M9 2:9 2:9 2:m9 7:9 0:M9 7:s", bars: 32 },
    { title: "Four O'Clock Palm", key: 45, bpm: 116, prog: "0:m9 5:m9 10:9 3:M7", b: "8:M7 2:h 7:7 0:m9", bars: 36, lead: "vibes" } ] },
  { id: "rooms-without-clocks", tint: "#DE7A2C", title: "Rooms Without Clocks", artist: "Vesper Okonjo", year: 2024, genre: "Electronic", meter: 4, swing: 0.02, groove: "house", comp: "keys", lead: "bell", pad: 0.6, bass: "sub", space: 0.3, style: "pulse", tracks: [
    { title: "Hallway Light", key: 45, bpm: 112, prog: "0:m9 0:m9 8:M9 3:M7", b: "5:m9 5:m9 8:M7 10:s", bars: 28 },
    { title: "The Fifth Door", key: 48, bpm: 118, prog: "0:m7 10:a 8:M7 5:m9", b: "3:M7 10:M 5:m9 7:m7", bars: 40, lead: "saw" } ] },
  { id: "field-notes", tint: "#33557F", title: "Field Notes for Sleepers", artist: "Ilse Varga-Moon", year: 2020, genre: "Ambient", meter: 4, swing: 0, groove: "none", comp: "bell", lead: "vibes", pad: 1, bass: "sub", space: 0.5, style: "arp", tracks: [
    { title: "Eyelid Weather", key: 48, bpm: 56, prog: "0:M9 0:M9 9:m9 5:M9", b: "2:m9 5:M9 0:M9 7:s", bars: 20, density: 0.5 } ] },
  { id: "salt-flats", tint: "#E0604A", title: "Postcards from the Salt Flats", artist: "Tamarind Post", year: 2018, genre: "Desert Rock", meter: 4, swing: 0.05, groove: "slow", comp: "pluck", lead: "pluck", pad: 0.45, bass: "round", space: 0.38, style: "arp", tracks: [
    { title: "Wish You Were Shade", key: 52, bpm: 88, prog: "0:m 10:M 5:a 0:m", b: "3:M 10:M 5:M 7:s", bars: 28 } ] },
  { id: "gentle-machinery", tint: "#D97F70", title: "Gentle Machinery", artist: "Pim Castellan", year: 2022, genre: "Electronica", meter: 4, swing: 0, groove: "house", comp: "bell", lead: "saw", pad: 0.4, bass: "round", space: 0.24, style: "arp", tracks: [
    { title: "Pulley Song", key: 47, bpm: 108, prog: "0:a 7:s 9:m7 5:M7", b: "2:m7 5:M7 9:m7 7:M", bars: 34 } ] },
  { id: "harvest-radio", tint: "#C5421F", title: "Harvest Radio", artist: "Benna Sorrel", year: 2017, genre: "Indie Folk", meter: 4, swing: 0.05, groove: "shuffle", comp: "pluck", lead: "vibes", pad: 0.3, bass: "round", space: 0.22, style: "strum", tracks: [
    { title: "Sunflower Frequency", key: 55, bpm: 108, prog: "0:M 0:a 5:M7 7:s", b: "9:m7 5:M 0:M 7:M", bars: 26 } ] },
  { id: "oxblood-letters", tint: "#6A1420", title: "Oxblood Letters", artist: "Nils Harrowgate", year: 2014, genre: "Modern Classical", meter: 3, swing: 0, groove: "none", comp: "piano", lead: "piano", pad: 0.35, bass: "round", space: 0.4, style: "roll", tracks: [
    { title: "Unsent, With Love", key: 50, bpm: 96, prog: "0:ma 8:M7 3:M 10:M", b: "5:m7 0:m 8:M7 7:s", bars: 36, density: 0.75 } ] },
  { id: "tidal-ledger", tint: "#1D4E89", title: "Tidal Ledger", artist: "Copper Almanac", year: 2011, genre: "Post-Rock", meter: 4, swing: 0, groove: "march", comp: "pluck", lead: "saw", pad: 0.8, bass: "round", space: 0.42, style: "roll", tracks: [
    { title: "Debit, Credit, Foam", key: 45, bpm: 96, prog: "0:a 4:m7 9:m7 5:M7", b: "5:M7 7:a 9:m7 4:m7", bars: 34 } ] },
  { id: "dogs-of-the-harbour", tint: "#2F659B", title: "Dogs of the Harbour", artist: "Sunday Ferrymen", year: 1973, genre: "Folk Rock", meter: 3, swing: 0.05, groove: "waltz", comp: "organ", lead: "nylon", pad: 0, bass: "upright", space: 0.2, style: "stab", tracks: [
    { title: "Captain Biscuit", key: 50, bpm: 156, prog: "0:M 0:M 5:M 0:M 0:M 9:m 7:M 7:7", b: "5:M 5:M 0:M 0:M 2:m 7:7 0:M 7:7", bars: 56 } ] },
];

// ---------- synth ----------
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const TAU = Math.PI * 2;

class Mix {
  l: Float32Array; r: Float32Array; send: Float32Array; duck: Float32Array;
  constructor(public n: number, public rnd: () => number) {
    this.l = new Float32Array(n); this.r = new Float32Array(n); this.send = new Float32Array(n);
    this.duck = new Float32Array(n).fill(1);
  }
  /** Add a mono generator at time t with equal-power pan and reverb send. */
  add(t: number, dur: number, pan: number, wet: number, gain: number, fn: (i: number, s: number) => number) {
    const at = Math.floor(t * SR), len = Math.floor(dur * SR);
    const gl = Math.cos(((pan + 1) * Math.PI) / 4) * gain, gr = Math.sin(((pan + 1) * Math.PI) / 4) * gain;
    for (let i = 0; i < len; i++) {
      const k = at + i;
      const v = fn(i, i / SR);
      if (k < 0 || k >= this.n) continue;
      this.l[k] += v * gl; this.r[k] += v * gr; this.send[k] += v * gain * wet;
    }
  }
}
const adsr = (s: number, dur: number, a: number, rel: number) => (s < a ? s / a : 1) * (s > dur ? Math.max(0, 1 - (s - dur) / rel) ** 2 : 1);

function note(mx: Mix, v: Voice, t: number, midi: number, dur: number, vel: number, pan: number, wet: number) {
  const f = hz(midi), w = TAU * f, rnd = mx.rnd;
  t += (rnd() - 0.5) * 0.009;
  vel *= 0.9 + rnd() * 0.2;
  if (v === "pluck" || v === "nylon") {
    // Karplus-Strong with a fractional delay and a pick-position comb.
    const P = SR / f - 0.5, N = Math.floor(P), fr = P - N;
    const buf = new Float32Array(N + 1);
    let lp = 0;
    const bright = v === "nylon" ? 0.22 : 0.42;
    for (let i = 0; i <= N; i++) { lp += bright * (rnd() * 2 - 1 - lp); buf[i] = lp; }
    const pick = Math.floor(N * 0.23), ex = buf.slice();
    let mean = 0;
    for (let i = 0; i <= N; i++) { buf[i] = ex[i] - ex[(i + pick) % (N + 1)] * 0.8; mean += buf[i]; }
    for (let i = 0; i <= N; i++) buf[i] -= mean / (N + 1);
    let p = 0, prev = 0;
    const loss = (v === "nylon" ? 0.9935 : 0.9965) ** (220 / f > 1 ? 1 : 220 / f + 0.2);
    const T = Math.min(dur + 1.4, 4.5), nf = v === "nylon" ? 1.35 : 1.05;
    mx.add(t, T, pan, wet, vel * nf, (_, s) => {
      const a = buf[p], b = buf[(p + 1) % (N + 1)];
      const y = a * fr + b * (1 - fr); // a is N+1 samples old, b is N
      buf[p] = loss * (0.5 * y + 0.5 * prev);
      prev = y; p = (p + 1) % (N + 1);
      return y * Math.min(1, s * 900) * adsr(s, dur + 0.9, 0.0005, 0.5);
    });
  } else if (v === "keys") {
    mx.add(t, dur + 0.7, pan, wet, vel * 0.32, (_, s) => {
      const e = Math.exp(-s * 1.5), m = Math.exp(-s * 5) * 1.5 * vel + 0.25;
      const trem = 1 + 0.12 * Math.sin(TAU * 4.6 * s);
      return (Math.sin(w * s + m * Math.sin(w * s)) + 0.16 * Math.exp(-s * 16) * Math.sin(w * 7.02 * s)) * e * trem * adsr(s, dur, 0.004, 0.6);
    });
  } else if (v === "piano") {
    const h = 9, B = 0.00035, k = f / 260;
    const amp = Array.from({ length: h }, (_, i) => (1 / (i + 1) ** (1.25 + k * 0.35)) * Math.abs(Math.sin((i + 1) * 0.42)) * 2);
    const fr = amp.map((_, i) => w * (i + 1) * Math.sqrt(1 + B * (i + 1) ** 2));
    const ph = amp.map(() => rnd() * TAU);
    mx.add(t, dur + 1.1, pan, wet, vel * 0.3, (_, s) => {
      let y = 0;
      const d1 = Math.exp(-s * (0.9 + k * 0.7));
      for (let i = 0; i < h; i++) y += amp[i] * Math.sin(fr[i] * s + ph[i]) * Math.exp(-s * i * (0.7 + k * 0.5)) * (1 + 0.1 * Math.sin(s * (2 + i)));
      return (y * d1 + (rnd() - 0.5) * 0.12 * Math.exp(-s * 90)) * adsr(s, dur + 0.15, 0.003, 0.9);
    });
  } else if (v === "vibes" || v === "bell") {
    const r = v === "vibes" ? 4 : 2.76, d = v === "vibes" ? 1.5 : 1.9;
    mx.add(t, Math.max(dur, 1) + 1.6, pan, wet, vel * 0.3, (_, s) =>
      (Math.sin(w * s) * Math.exp(-s * d) + 0.3 * Math.sin(w * r * s) * Math.exp(-s * 6) + 0.1 * Math.sin(w * (r * 2.5) * s) * Math.exp(-s * 18)) *
      (v === "vibes" ? 1 + 0.22 * Math.sin(TAU * 5.1 * s) : 1) * adsr(s, Math.max(dur, 1) + 0.5, 0.002, 1));
  } else if (v === "flute") {
    let n = 0, ph = 0;
    mx.add(t, dur + 0.16, pan, wet, vel * 0.25, (_, s) => {
      const vib = 1 + 0.0055 * Math.sin(TAU * 5.2 * s) * Math.min(1, s * 2.4) - 0.012 * Math.exp(-s * 28);
      ph += (w * vib) / SR;
      n += 0.25 * (rnd() * 2 - 1 - n);
      return (Math.sin(ph) + 0.2 * Math.sin(2 * ph) + 0.07 * Math.sin(3 * ph) + n * (0.07 + 0.3 * Math.exp(-s * 24))) * adsr(s, dur, 0.055, 0.15) * (0.9 + 0.1 * Math.sin(TAU * 5.2 * s));
    });
  } else if (v === "brass" || v === "saw") {
    // Two band-limited (polyBLEP) saws into a resonant state-variable low-pass.
    const br = v === "brass", dt = f / SR;
    let p1 = rnd(), p2 = rnd(), lo = 0, bd = 0;
    const blep = (p: number, d: number) => (p < d ? ((p /= d), p + p - p * p - 1) : p > 1 - d ? ((p = (p - 1) / d), p * p + p + p + 1) : 0);
    mx.add(t, dur + (br ? 0.12 : 0.35), pan, wet, vel * (br ? 0.36 : 0.38), (_, s) => {
      const vib = 1 + 0.004 * Math.sin(TAU * 5 * s) * Math.min(1, s * 2);
      const d1 = dt * vib * 1.0022, d2 = dt * vib * 0.9978;
      p1 += d1; if (p1 >= 1) p1--;
      p2 += d2; if (p2 >= 1) p2--;
      const x = (2 * p1 - 1 - blep(p1, d1) + (2 * p2 - 1 - blep(p2, d2))) * 0.5;
      const cut = br ? 500 + 2600 * vel * Math.min(1, s * 22) * Math.exp(-s * 2.2) + f : 380 + f * 1.6 + 900 * Math.exp(-s * 3);
      const g = 2 * Math.sin((Math.PI * Math.min(cut, 7000)) / SR);
      lo += g * bd; bd += g * (x - lo - (br ? 0.9 : 1.1) * bd);
      return lo * adsr(s, dur, br ? 0.025 : 0.04, br ? 0.12 : 0.35);
    });
  } else {
    // Reedy drawbar organ / squeezebox.
    mx.add(t, dur + 0.1, pan, wet, vel * 0.13, (_, s) => {
      const a = w * s + 0.35 * Math.sin(TAU * 5.8 * s);
      return (Math.sin(a) + 0.7 * Math.sin(2 * a) + 0.45 * Math.sin(3 * a) + 0.25 * Math.sin(4.02 * a) + 0.18 * Math.sin(6 * a)) * adsr(s, dur, 0.018, 0.1);
    });
  }
}

function pad(mx: Mix, t: number, notes: number[], dur: number, vel: number) {
  notes.forEach((m, k) => {
    for (const side of [-1, 1]) {
      const w = TAU * hz(m) * (1 + side * 0.0016), ph = mx.rnd() * TAU;
      mx.add(t, dur + 1.4, side * (0.35 + 0.12 * k), 0.7, vel * 0.055, (i, s) => {
        const b = 0.5 + 0.3 * Math.sin(TAU * 0.11 * (t + s) + k);
        const a = w * s + ph;
        return (Math.sin(a) + b * 0.5 * Math.sin(2 * a) + b * 0.28 * Math.sin(3 * a) + b * 0.12 * Math.sin(4 * a)) * adsr(s, dur, 0.9, 1.4) * (mx.duck[Math.floor(t * SR) + i] ?? 1);
      });
    }
  });
}

function bass(mx: Mix, kind: Album["bass"], t: number, midi: number, dur: number, vel: number) {
  const w = TAU * hz(midi);
  const [h2, h3, dec, a] = kind === "sub" ? [0.16, 0.05, 0.5, 0.012] : kind === "round" ? [0.42, 0.16, 1.3, 0.006] : [0.55, 0.3, 2.3, 0.004];
  mx.add(t, dur + 0.08, 0, 0.03, vel * 0.42, (_, s) =>
    (Math.sin(w * s) + h2 * Math.sin(2 * w * s) * Math.exp(-s * 3) + h3 * Math.sin(3 * w * s) * Math.exp(-s * 6) + (kind === "upright" ? 0.1 * (mx.rnd() - 0.5) * Math.exp(-s * 60) : 0)) *
    Math.exp(-s * dec) * adsr(s, dur, a, 0.08));
}

const drum = {
  kick(mx: Mix, t: number, v: number, duck = 0) {
    mx.add(t, 0.3, 0, 0.02, v * 0.62, (_, s) => Math.sin(TAU * (46 * s + 5.2 * (1 - Math.exp(-s * 26)))) * Math.exp(-s * 13) * Math.min(1, s * 700));
    if (duck) for (let i = 0, a = Math.floor(t * SR); i < SR * 0.32; i++) if (a + i < mx.n && a + i >= 0) mx.duck[a + i] = Math.min(mx.duck[a + i], 1 - duck * (1 - i / (SR * 0.32)));
  },
  snare(mx: Mix, t: number, v: number, soft = false) {
    let n = 0, h = 0;
    mx.add(t, 0.28, 0.08, 0.22, v * 0.3, (_, s) => {
      const x = mx.rnd() * 2 - 1; n += (soft ? 0.3 : 0.55) * (x - n); h += 0.06 * (n - h);
      return (n - h) * Math.exp(-s * (soft ? 15 : 19)) * Math.min(1, s * (soft ? 130 : 900)) + (soft ? 0.15 : 0.5) * Math.sin(TAU * 188 * s) * Math.exp(-s * 26);
    });
  },
  hat(mx: Mix, t: number, v: number, open = false) {
    let l = 0, l2 = 0;
    mx.add(t, open ? 0.3 : 0.08, 0.28, 0.06, v * 0.15, (_, s) => {
      const x = mx.rnd() * 2 - 1; l += 0.5 * (x - l); const y = x - l; l2 += 0.7 * (y - l2);
      return l2 * Math.exp(-s * (open ? 13 : 62)) * Math.min(1, s * 1500);
    });
  },
  shaker(mx: Mix, t: number, v: number) {
    let l = 0;
    mx.add(t, 0.1, -0.35, 0.08, v * 0.12, (_, s) => { const x = mx.rnd() * 2 - 1; l += 0.4 * (x - l); return (x - l) * Math.min(1, s * 45) * Math.exp(-s * 38); });
  },
  rim(mx: Mix, t: number, v: number) {
    mx.add(t, 0.07, -0.2, 0.25, v * 0.24, (_, s) => (Math.sin(TAU * 1650 * s) * 0.6 + Math.sin(TAU * 820 * s)) * Math.exp(-s * 85));
  },
  ride(mx: Mix, t: number, v: number) {
    let l = 0;
    mx.add(t, 0.75, 0.32, 0.1, v * 0.07, (_, s) => {
      const x = mx.rnd() * 2 - 1; l += 0.55 * (x - l);
      return ((x - l) * 0.55 * Math.exp(-s * 9) + 0.22 * (Math.sin(TAU * 3170 * s) + Math.sin(TAU * 4390 * s + 1) + Math.sin(TAU * 5630 * s + 2)) * Math.exp(-s * 5)) * Math.min(1, s * 1200);
    });
  },
};

/** Schroeder/Freeverb-style stereo tail with a dark, damped decay. */
function reverb(mx: Mix, amount: number) {
  const run = (out: Float32Array, spread: number) => {
    const combs = [1687, 1601, 1493, 1559, 1423, 1777, 1861, 1361].map((d) => ({ b: new Float32Array(d + spread), i: 0, s: 0 }));
    const aps = [605, 480, 371, 245].map((d) => ({ b: new Float32Array(d + spread), i: 0 }));
    const fb = 0.8 + amount * 0.22, damp = 0.38, pre = Math.floor(0.018 * SR);
    let hp = 0;
    for (let n = 0; n < mx.n; n++) {
      const raw = n >= pre ? mx.send[n - pre] : 0;
      hp += 0.022 * (raw - hp);
      const x = (raw - hp) * 0.05;
      let y = 0;
      for (const c of combs) { const o = c.b[c.i]; c.s = o * (1 - damp) + c.s * damp; c.b[c.i] = x + c.s * fb; c.i = (c.i + 1) % c.b.length; y += o; }
      for (const a of aps) { const o = a.b[a.i]; a.b[a.i] = y + o * 0.5; y = o - y; a.i = (a.i + 1) % a.b.length; }
      out[n] += y * amount * 2.4;
    }
  };
  run(mx.l, 0); run(mx.r, 37);
}

// ---------- composition ----------
function compose(al: Album, tr: Track, seed: number): Mix {
  const rnd = rng(seed);
  const beat = 60 / tr.bpm, bar = beat * al.meter, B = al.meter;
  const total = tr.bars * bar + 3.2;
  const mx = new Mix(Math.floor(total * SR), rnd);
  const comp = tr.comp ?? al.comp, lead = tr.lead ?? al.lead, dens = tr.density ?? 1;
  const parse = (p: string) => p.split(" ").map((c) => { const [r, q] = c.split(":"); return { root: +r, iv: Q[q] }; });
  const A = parse(tr.prog), Bp = tr.b ? parse(tr.b) : A;
  const minor = A[0].iv[1] === 3 && A[0].iv.length > 2;
  const scale = al.genre === "Jazz" || al.genre === "Funk" ? (minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9]) : minor ? [0, 2, 3, 5, 7, 10] : [0, 2, 4, 7, 9, 11];

  // Form: intro | A | B | A' | outro, in units of the A progression.
  const L = A.length, last = tr.bars - (L > 8 ? 4 : L >= 8 ? 4 : L);
  const introEnd = L >= 8 ? 4 : L, body = last - introEnd, third = Math.max(4, Math.round(body / 3 / 4) * 4);
  const sect = (b: number) => (b < introEnd ? "in" : b >= last ? "out" : b < introEnd + third ? "a" : b < introEnd + 2 * third ? "b" : "c");
  const chordAt = (b: number) => {
    if (b === tr.bars - 1) return A[0];
    if (L > 8) return A[(b >= introEnd ? b - introEnd : b) % L];
    const p = sect(b) === "b" ? Bp : A;
    return p[(b - (sect(b) === "b" ? introEnd + third : sect(b) === "c" ? introEnd + 2 * third : b < introEnd ? 0 : introEnd)) % p.length];
  };
  const sw = (b: number) => { const e = Math.round(b * 4) % 4; return b + (e === 2 ? al.swing * 0.55 : e === 1 || e === 3 ? al.swing * 0.2 : 0); };
  const at = (b: number, x: number) => b * bar + sw(x) * beat + 0.05;
  // Voicing: fold chord tones into a window and move as little as possible.
  let prev: number[] = [];
  const voicing = (c: { root: number; iv: number[] }) => {
    const base = tr.key + c.root;
    const tones = c.iv.length > 4 ? c.iv.slice(1) : c.iv;
    const lo = 55, v = tones.map((iv) => {
      const opts = [-24, -12, 0, 12, 24].map((o) => base + iv + o).filter((m) => m >= lo && m <= lo + 19);
      if (!prev.length) return opts[0];
      return opts.reduce((a, m) => (Math.min(...prev.map((p) => Math.abs(p - m))) < Math.min(...prev.map((p) => Math.abs(p - a))) ? m : a), opts[0]);
    });
    prev = [...new Set(v)].sort((a, b) => a - b);
    return prev;
  };

  // Melody: two rhythm cells shared by the whole tune, pitches walk the scale and land on chord tones.
  const cellsBy: Record<number, number[][]> = {
    4: [[0, 1.5, 2, 3], [0.5, 1, 2], [0, 1, 1.5, 2.5, 3], [0, 2.5, 3], [0, 0.5, 1.5, 3], [1, 1.5, 2, 3.5]],
    3: [[0, 2], [0, 1, 2], [0, 1.5, 2], [0]],
  };
  const cells = cellsBy[B];
  const c1 = cells[Math.floor(rnd() * cells.length)], c2 = cells[Math.floor(rnd() * cells.length)];
  const pool: number[] = [];
  const loM = lead === "brass" || lead === "nylon" || lead === "pluck" || lead === "saw" ? 62 : 67;
  for (let m = loM; m <= loM + 17; m++) if (scale.includes((((m - tr.key) % 12) + 12) % 12)) pool.push(m);
  const steps = Array.from({ length: 64 }, () => [-1, -1, 1, 1, 0, 2, -2, 1, -1][Math.floor(rnd() * 9)]);

  for (let b = 0; b < tr.bars; b++) {
    const s = sect(b), c = chordAt(b), v = voicing(c), end = b === tr.bars - 1;
    const root = tr.key + c.root, low = [root - 24, root - 12, root].find((m) => m >= 33)!;
    const lift = s === "in" ? 0.75 : s === "b" ? 0.92 : s === "out" ? 0.75 : 1;

    // pad
    if (al.pad) pad(mx, b * bar, v.slice(0, 4).map((m) => (al.pad > 0.7 ? m : m)), end ? bar + 1.4 : bar, al.pad * lift);

    // accompaniment
    const cp = (x: number, m: number, d: number, vel: number, k: number) => note(mx, comp, at(b, x), m, d * beat, vel * lift, -0.3 + k * 0.14, al.space);
    if (end) v.forEach((m, k) => note(mx, comp, b * bar + 0.05 + k * 0.05, m, 2.6, 0.5, -0.3 + 0.15 * k, al.space));
    else if (al.style === "arp") {
      const order = [0, 2, 1, 3, 2, 1, 3, 2], n = al.groove === "none" ? 4 : 8;
      for (let i = 0; i < n; i++) {
        const m = v[order[(i + (b % 2)) % 8] % v.length] + (i % 8 === 3 && v.length < 4 ? 12 : 0);
        cp((i * B) / n, m, 1.2, i % 4 === 0 ? 0.55 : 0.4, i % 4);
      }
    } else if (al.style === "roll") {
      const n = B === 3 ? 6 : 8, up = [low + 12, ...v];
      for (let i = 0; i < n; i++) { const j = i < up.length ? i : 2 * up.length - 2 - i; cp((i * B) / n, up[Math.abs(j) % up.length], 1.5, i === 0 ? 0.5 : 0.32, i % 4); }
    } else if (al.style === "stab") {
      const hits = B === 3 ? [[1, 0.5], [2, 0.5]] : al.groove === "break" ? [[0.5, 0.3], [1.5, 0.3], [2.75, 0.25], [3.5, 0.3]] : al.groove === "swing" ? (b % 2 ? [[0, 0.8], [1.5, 0.4]] : [[1.5, 0.4], [3.5, 0.6]]) : [[0, 0.8], [1, 0.4], [2, 0.8], [3, 0.4]];
      for (const [x, d] of hits) v.forEach((m, k) => cp(x, m, d, 0.32, k));
    } else if (al.style === "strum") {
      const hits = al.groove === "bossa" ? (b % 2 ? [0.5, 1.5, 3] : [0, 1, 2.5, 3.5]) : [0, 1, 1.5, 2.5, 3, 3.5];
      hits.forEach((x, h) => v.forEach((m, k) => note(mx, comp, at(b, x) + (h % 2 ? v.length - k : k) * 0.011, m, 0.6 * beat, (h ? 0.27 : 0.36) * lift, -0.35 + k * 0.1, al.space)));
    } else if (al.style === "pulse") {
      for (const x of [0, 0.75, 1.5, 2.5, 3.25]) v.forEach((m, k) => cp(x, m, 0.3, x ? 0.24 : 0.32, k));
    } else {
      v.forEach((m, k) => { cp(0, m, 2.2, 0.36, k); if (rnd() < 0.6) cp(2.5, m, 1.2, 0.24, k); });
    }

    // bass
    if (s !== "in" || b >= introEnd / 2) {
      const fifth = low + (c.iv.includes(6) ? 6 : 7), nx = tr.key + chordAt(Math.min(b + 1, tr.bars - 1)).root;
      const bs = (x: number, m: number, d: number, vel = 0.8) => bass(mx, al.bass, at(b, x), m, d * beat, vel * lift);
      if (end) bass(mx, al.bass, b * bar + 0.05, low, 2.6, 0.7);
      else if (al.groove === "swing") {
        const nlow = [nx - 24, nx - 12, nx].find((m) => m >= 33)!;
        [low, low + c.iv[1], fifth, nlow + (rnd() < 0.5 ? 1 : -1)].forEach((m, i) => bs(i, m, 0.92, i ? 0.72 : 0.82));
      } else if (al.groove === "bossa") { bs(0, low, 1.4); bs(1.5, fifth, 0.5, 0.6); bs(2, fifth, 1.4, 0.75); bs(3.5, low, 0.5, 0.6); }
      else if (al.groove === "break") { bs(0, low, 0.6, 0.95); bs(0.75, low, 0.25, 0.6); bs(1.5, low + 12, 0.3, 0.6); bs(2.5, low + 10, 0.4, 0.7); bs(3, fifth, 0.4, 0.75); bs(3.5, low + (c.iv[1] === 3 ? 3 : 4), 0.4, 0.7); }
      else if (al.groove === "house") { for (const x of [0.5, 1.5, 2.5, 3.5]) bs(x, x === 3.5 ? fifth : low, 0.42, 0.85); }
      else if (al.groove === "waltz") bs(0, b % 2 ? fifth : low, 1.2);
      else if (al.groove === "none") bs(0, low, B - 0.2, 0.6);
      else { bs(0, low, 1.7); bs(2, b % 2 ? fifth : low, 1.2, 0.7); if (rnd() < 0.4) bs(3.5, fifth, 0.45, 0.55); }
    }

    // drums
    if (!end && s !== "in" && !(s === "out" && b >= tr.bars - 2)) {
      const d = (s === "a" && b < introEnd + 2 ? 0.7 : 1) * (s === "out" ? 0.7 : 1);
      const fill = b % 8 === (introEnd + 7) % 8;
      switch (al.groove) {
        case "brush": drum.kick(mx, at(b, 0), 0.6 * d); drum.kick(mx, at(b, 2.5), 0.4 * d); drum.snare(mx, at(b, 1), 0.5 * d, true); drum.snare(mx, at(b, 3), 0.55 * d, true); for (let i = 0; i < 8; i++) drum.shaker(mx, at(b, i / 2), (i % 2 ? 0.5 : 0.8) * d); break;
        case "swing": for (const x of [0, 1, 1.5, 2, 3, 3.5]) drum.ride(mx, at(b, x), (x % 1 ? 0.6 : 1) * d); drum.hat(mx, at(b, 1), 0.7 * d); drum.hat(mx, at(b, 3), 0.7 * d); if (rnd() < 0.45) drum.snare(mx, at(b, [1.5, 2.5, 3.5][Math.floor(rnd() * 3)]), 0.3 * d, true); for (let i = 0; i < 4; i++) drum.kick(mx, at(b, i), 0.2 * d); break;
        case "bossa": for (let i = 0; i < 8; i++) drum.shaker(mx, at(b, i / 2), (i % 2 ? 0.55 : 0.95) * d); for (const x of b % 2 ? [1, 2.5] : [0, 1.5, 3]) drum.rim(mx, at(b, x), 0.55 * d); drum.kick(mx, at(b, 0), 0.5 * d); drum.kick(mx, at(b, 2), 0.42 * d); break;
        case "slow": drum.kick(mx, at(b, 0), 0.9 * d, 0.3); drum.kick(mx, at(b, 1.75), 0.45 * d); if (b % 2) drum.kick(mx, at(b, 2.5), 0.65 * d, 0.2); drum.snare(mx, at(b, 1) + 0.012, 0.7 * d); drum.snare(mx, at(b, 3) + 0.012, 0.75 * d); for (let i = 0; i < 8; i++) drum.hat(mx, at(b, i / 2), (i % 2 ? 0.75 : 0.5) * d, i === 7 && fill); break;
        case "house": for (let i = 0; i < 4; i++) { drum.kick(mx, at(b, i), 0.85 * d, 0.5); drum.hat(mx, at(b, i + 0.5), 0.8 * d, true); } for (let i = 0; i < 16; i++) if (i % 4 !== 2) drum.shaker(mx, at(b, i / 4), 0.35 * d); drum.snare(mx, at(b, 1), 0.4 * d, true); drum.snare(mx, at(b, 3), 0.45 * d, true); break;
        case "break": drum.kick(mx, at(b, 0), 0.95 * d); drum.kick(mx, at(b, 0.75), 0.5 * d); drum.kick(mx, at(b, 2.5), 0.8 * d); drum.snare(mx, at(b, 1), 0.8 * d); drum.snare(mx, at(b, 3), 0.85 * d); drum.snare(mx, at(b, 1.75), 0.2 * d); drum.snare(mx, at(b, 2.25), 0.22 * d); for (let i = 0; i < 8; i++) drum.hat(mx, at(b, i / 2), (i % 2 ? 0.6 : 0.95) * d, i === 5); break;
        case "march": for (const x of [0, 2]) drum.kick(mx, at(b, x), 0.8 * d); if (s !== "a") drum.snare(mx, at(b, 2), 0.7 * d); for (const x of [0, 0.5, 0.75, 1, 1.5, 2, 2.5, 2.75, 3, 3.25, 3.5, 3.75]) drum.snare(mx, at(b, x), (s === "a" ? 0.14 : 0.2) * (x % 1 ? 0.8 : 1.3) * d, true); break;
        case "waltz": drum.kick(mx, at(b, 0), 0.7 * d); drum.snare(mx, at(b, 1), 0.35 * d, true); drum.snare(mx, at(b, 2), 0.42 * d, true); drum.shaker(mx, at(b, 0), 0.6 * d); drum.shaker(mx, at(b, 1.5), 0.4 * d); break;
        case "shuffle": drum.kick(mx, at(b, 0), 0.75 * d); drum.kick(mx, at(b, 2), 0.6 * d); drum.kick(mx, at(b, 2.5), 0.4 * d); drum.snare(mx, at(b, 1), 0.5 * d, true); drum.snare(mx, at(b, 3), 0.55 * d, true); for (let i = 0; i < 8; i++) drum.shaker(mx, at(b, i / 2), (i % 2 ? 0.9 : 0.6) * d); break;
      }
      if (fill && al.groove !== "house" && al.groove !== "swing") for (const x of [B - 0.5, B - 0.25]) drum.snare(mx, at(b, x), 0.35 * d, true);
    }

    // lead: phrases breathe every fourth bar; section b answers an octave-ish away
    if (s !== "in" && !end && (s !== "out" || b === last)) {
      const phrase = b % 4, cell = phrase === 3 ? [0] : phrase === 1 ? c2 : c1;
      if (dens < 1 && phrase % 2 && rnd() > dens) continue;
      const chordPcs = c.iv.map((i) => (root + i) % 12);
      let idx = Math.min(pool.length - 1, Math.floor(pool.length * (s === "b" ? 0.62 : 0.4)) + [0, 1, -1, 0][phrase]);
      cell.forEach((x, i) => {
        idx += i ? steps[(phrase * 5 + i + (s === "b" ? 20 : s === "c" && phrase === 2 ? 40 : 0)) % 64] : 0;
        idx = Math.max(0, Math.min(pool.length - 1, idx));
        let m = pool[idx];
        const strong = x % 1 === 0 || i === cell.length - 1;
        if (strong && !chordPcs.includes(m % 12)) for (const o of [1, -1, 2, -2]) if (chordPcs.includes((m + o + 12) % 12)) { m += o; break; }
        const next = cell[i + 1] ?? (phrase === 3 ? B - 0.5 : B);
        const d = (next - x) * beat * (al.groove === "break" ? 0.7 : 0.95);
        const vel = (i === 0 ? 0.78 : 0.64) * (lead === "saw" ? 0.9 : 1);
        note(mx, lead, at(b, x), m, d, vel, 0.16, al.space * 1.1);
        if (lead === "brass") note(mx, lead, at(b, x) + 0.006, m - (minor ? 12 : 12), d, vel * 0.6, -0.2, al.space);
        if (dens > 1 && rnd() < 0.25 && next - x >= 1) note(mx, lead, at(b, x + 0.5), pool[Math.min(pool.length - 1, idx + 1)], d * 0.4, vel * 0.7, 0.16, al.space);
      });
    }
  }
  reverb(mx, al.space);
  // Gentle saturation and fades.
  let pk = 0;
  for (let i = 0; i < mx.n; i++) pk = Math.max(pk, Math.abs(mx.l[i]), Math.abs(mx.r[i]));
  const g = 1.25 / pk, fi = 0.03 * SR, fo = 3 * SR;
  for (let i = 0; i < mx.n; i++) {
    const e = Math.min(1, i / fi) * Math.min(1, (mx.n - 1 - i) / fo) ** 1.5;
    mx.l[i] = Math.tanh(mx.l[i] * g) * e; mx.r[i] = Math.tanh(mx.r[i] * g) * e;
  }
  return mx;
}

async function writeTrack(al: Album, tr: Track, no: number, seed: number) {
  const mx = compose(al, tr, seed);
  const pcm = new Float32Array(mx.n * 2);
  for (let i = 0; i < mx.n; i++) { pcm[2 * i] = mx.l[i]; pcm[2 * i + 1] = mx.r[i]; }
  const raw = `${TMP}/${al.id}-${no}.f32`;
  await Bun.write(raw, pcm);
  const inp = ["-f", "f32le", "-ar", `${SR}`, "-ac", "2", "-i", raw];
  const m = await $`ffmpeg -hide_banner -nostats ${inp} -af ebur128=peak=true -f null -`.quiet();
  const I = +m.stderr.toString().match(/I:\s+(-?[\d.]+) LUFS\s+Threshold/)![1];
  const file = fileOf(al, tr, no);
  const tags = Object.entries({ title: tr.title, artist: al.artist, album: al.title, album_artist: al.artist, track: `${no}`, date: `${al.year}`, genre: al.genre }).flatMap(([k, v]) => ["-metadata", `${k}=${v}`]);
  await $`ffmpeg -hide_banner -loglevel error -y ${inp} -af ${`volume=${(-16 - I).toFixed(2)}dB,alimiter=limit=0.76:attack=4:release=80:level=false`} -c:a libopus -b:a 72k -vbr constrained ${tags} ${`${ASSETS}/${file}`}`;
  rmSync(raw);
}
const fileOf = (al: Album, tr: Track, no: number) => `music/${al.id}/${String(no).padStart(2, "0")} ${tr.title}.opus`;

// ---------- colours from covers ----------
type RGB = [number, number, number];
const lum = (c: RGB) => { const [r, g, b] = c.map((v) => ((v /= 255), v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (c: RGB) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const CREAM: RGB = [246, 236, 218];
async function colours(id: string, tint: string) {
  const txt = await $`magick ${ASSETS}/covers/${id}.jpg -resize 180x180 -blur 0x1.2 +dither -colors 28 -format %c histogram:info:-`.text();
  const want = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
  const dist = (c: RGB) => c.reduce((s, v, i) => s + (v - want[i]) ** 2, 0);
  const best = [...txt.matchAll(/#([0-9A-F]{6})/g)].map((m) => ({ c: [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as RGB }))
    .reduce((a, b) => (dist(b.c) < dist(a.c) ? b : a));
  // colorDark: same hue scaled down until cream clears 11.5:1.
  // Yellows and oranges turn olive when darkened, so pull their green down first.
  const [r, g, b] = best.c, base: RGB = r > g && g > b ? [r, b + (g - b) * 0.72, b] : best.c;
  let k = 1, d = base;
  while (contrast(d, CREAM) < 11.5) { k -= 0.02; d = base.map((v) => v * k + 6 * (1 - k)) as RGB; }
  return { color: hex(best.c), colorDark: hex(d) };
}

// ---------- main ----------
export { Mix, note, bass, compose, albums, SR, rng };
if (import.meta.main) await main();
async function main() {
const args = process.argv.slice(2), jsonOnly = args.includes("--json"), want = args.filter((a) => !a.startsWith("--"));
let seed = 100;
const lib = [];
for (const al of albums) {
  mkdirSync(`${ASSETS}/music/${al.id}`, { recursive: true });
  const tracks = [];
  const keep = new Set(al.tracks.map((t, i) => fileOf(al, t, i + 1).split("/").pop()!));
  for (const f of readdirSync(`${ASSETS}/music/${al.id}`)) if (!keep.has(f)) rmSync(`${ASSETS}/music/${al.id}/${f}`);
  for (const [i, tr] of al.tracks.entries()) {
    seed += 17;
    const file = fileOf(al, tr, i + 1);
    if (!jsonOnly && (!want.length || want.includes(al.id))) { const t = performance.now(); await writeTrack(al, tr, i + 1, seed); console.log(file, `${((performance.now() - t) / 1000).toFixed(1)}s`); }
    if (!existsSync(`${ASSETS}/${file}`)) throw new Error(`missing ${file}`);
    const duration = +(+(await $`ffprobe -v error -show_entries format=duration -of csv=p=0 ${`${ASSETS}/${file}`}`.text())).toFixed(3);
    tracks.push({ id: `${al.id}-${i + 1}`, title: tr.title, artist: al.artist, duration, file });
  }
  const { id, title, artist, year, genre } = al;
  lib.push({ id, title, artist, year, genre, cover: `covers/${id}.jpg`, ...(await colours(id, al.tint)), tracks });
}
await Bun.write(`${ASSETS}/library.json`, JSON.stringify({ albums: lib }, null, 2) + "\n");
}
