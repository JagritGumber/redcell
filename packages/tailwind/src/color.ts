/** Colors as `rgb` (0xRRGGBB) plus a float alpha, so opacity modifiers stay exact until packing. */
export interface Color { rgb: number; a: number }

/** 0xRRGGBBAA, unsigned. */
export const pack = (c: Color): number => c.rgb * 256 + Math.round(c.a * 255);

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` or `oklch(L% C H)`; null for anything else. */
export function parseColor(text: string): Color | null {
  if (text[0] === "#") {
    let h = text.slice(1);
    if (!/^[\da-f]+$/i.test(h)) return null;
    if (h.length === 3 || h.length === 4) h = h.replace(/./g, "$&$&");
    if (h.length !== 6 && h.length !== 8) return null;
    return { rgb: parseInt(h.slice(0, 6), 16), a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  const m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+|none)(?:deg)?\s*(?:\/\s*([\d.]+)(%?)\s*)?\)$/.exec(text);
  if (m) return { rgb: oklch(+m[1]! / (m[2] ? 100 : 1), +m[3]!, m[4] === "none" ? 0 : +m[4]!), a: m[5] === undefined ? 1 : Math.min(1, +m[5] / (m[6] ? 100 : 1)) };
  const f = /^(rgb|hsl)a?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/.exec(text);
  if (!f) return NAMES[text] === undefined ? null : { rgb: NAMES[text]!, a: 1 };
  const [x, y, z] = [+f[2]!, +f[3]!, +f[4]!], a = f[5] === undefined ? 1 : Math.min(1, +f[5] / (f[6] ? 100 : 1));
  const [r, g, b] = f[1] === "rgb" ? [x, y, z] : hsl(x, y / 100, z / 100);
  const byte = (v: number) => Math.min(255, Math.round(v));
  return { rgb: byte(r) * 65536 + byte(g) * 256 + byte(b), a };
}

const NAMES: Record<string, number> = { black: 0, white: 0xffffff, red: 0xff0000, green: 0x008000, blue: 0x0000ff, yellow: 0xffff00, orange: 0xffa500, purple: 0x800080, pink: 0xffc0cb, gray: 0x808080, grey: 0x808080 };

function hsl(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [f(0), f(8), f(4)];
}

/** OKLCH to sRGB (CSS Color 4 matrices). Channels outside sRGB are clipped, as browsers do. */
function oklch(L: number, C: number, H: number): number {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const byte = (x: number) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  };
  return byte(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) * 65536
    + byte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) * 256
    + byte(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}
