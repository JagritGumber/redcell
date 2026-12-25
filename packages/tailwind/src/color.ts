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
  const m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+|none)\s*\)$/.exec(text);
  if (!m) return null;
  return { rgb: oklch(+m[1]! / (m[2] ? 100 : 1), +m[3]!, m[4] === "none" ? 0 : +m[4]!), a: 1 };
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
