// Kiln icon set: one 24x24 grid, 1.75 round strokes, solid transport glyphs with softened corners.
// Paths only (fill or stroke in currentColor), so the Blood `svg` package can draw all of it.

export interface IconPath {
  d: string;
  /** "stroke": 1.75 wide, round caps and joins, no fill. "fill": solid, evenodd. */
  as: "fill" | "stroke";
}

const s = (d: string): IconPath => ({ d, as: "stroke" });
const f = (d: string): IconPath => ({ d, as: "fill" });

const HEART = "M12 20.2C7.6 17.3 3.4 13.7 3.4 9.3A4.7 4.7 0 0 1 12 6.7A4.7 4.7 0 0 1 20.6 9.3C20.6 13.7 16.4 17.3 12 20.2Z";
const SPEAKER = "M4.6 9.2H7.2L11.1 5.7A0.8 0.8 0 0 1 12.4 6.3V17.7A0.8 0.8 0 0 1 11.1 18.3L7.2 14.8H4.6A1.4 1.4 0 0 1 3.2 13.4V10.6A1.4 1.4 0 0 1 4.6 9.2Z";

export const icons = {
  play: [f("M7 5.3C7 4.1 8.3 3.4 9.3 4L19.6 10.6C20.6 11.2 20.6 12.8 19.6 13.4L9.3 20C8.3 20.6 7 19.9 7 18.7Z")],
  pause: [f("M7.6 4H8.9A1.6 1.6 0 0 1 10.5 5.6V18.4A1.6 1.6 0 0 1 8.9 20H7.6A1.6 1.6 0 0 1 6 18.4V5.6A1.6 1.6 0 0 1 7.6 4ZM15.1 4H16.4A1.6 1.6 0 0 1 18 5.6V18.4A1.6 1.6 0 0 1 16.4 20H15.1A1.6 1.6 0 0 1 13.5 18.4V5.6A1.6 1.6 0 0 1 15.1 4Z")],
  next: [f("M4.6 6.7C4.6 5.6 5.8 5 6.7 5.6L14.8 10.9C15.6 11.4 15.6 12.6 14.8 13.1L6.7 18.4C5.8 19 4.6 18.4 4.6 17.3ZM17.9 5.2A1.2 1.2 0 0 1 19.1 6.4V17.6A1.2 1.2 0 0 1 16.7 17.6V6.4A1.2 1.2 0 0 1 17.9 5.2Z")],
  prev: [f("M19.4 6.7C19.4 5.6 18.2 5 17.3 5.6L9.2 10.9C8.4 11.4 8.4 12.6 9.2 13.1L17.3 18.4C18.2 19 19.4 18.4 19.4 17.3ZM6.1 5.2A1.2 1.2 0 0 1 7.3 6.4V17.6A1.2 1.2 0 0 1 4.9 17.6V6.4A1.2 1.2 0 0 1 6.1 5.2Z")],
  shuffle: [s("M3.5 7H6.2C8.1 7 9.3 8 10.4 9.6L13.6 14.4C14.7 16 15.9 17 17.8 17H20.3M3.5 17H6.2C7.6 17 8.6 16.5 9.5 15.5M14.5 8.5C15.4 7.5 16.4 7 17.8 7H20.3M17.8 4.4L20.4 7L17.8 9.6M17.8 14.4L20.4 17L17.8 19.6")],
  repeat: [s("M4 11.5V10A3.5 3.5 0 0 1 7.5 6.5H19.6M17 3.8L19.7 6.5L17 9.2M20 12.5V14A3.5 3.5 0 0 1 16.5 17.5H4.4M7 14.8L4.3 17.5L7 20.2")],
  volume: [f(SPEAKER), s("M15.6 9.3A4 4 0 0 1 15.6 14.7M18.2 6.6A7.7 7.7 0 0 1 18.2 17.4")],
  "volume-mute": [f(SPEAKER), s("M16 9.7L20.6 14.3M20.6 9.7L16 14.3")],
  search: [s("M10.8 4A6.8 6.8 0 1 0 10.8 17.6A6.8 6.8 0 1 0 10.8 4ZM15.8 15.8L20.2 20.2")],
  queue: [s("M4 6.2H20M4 11.6H12.2M4 17H10.2"), f("M14.6 12.3C14.6 11.5 15.5 11 16.2 11.4L20.7 14.1C21.4 14.5 21.4 15.5 20.7 15.9L16.2 18.6C15.5 19 14.6 18.5 14.6 17.7Z")],
  library: [s("M5.4 4H8.6A1.4 1.4 0 0 1 10 5.4V8.6A1.4 1.4 0 0 1 8.6 10H5.4A1.4 1.4 0 0 1 4 8.6V5.4A1.4 1.4 0 0 1 5.4 4ZM15.4 4H18.6A1.4 1.4 0 0 1 20 5.4V8.6A1.4 1.4 0 0 1 18.6 10H15.4A1.4 1.4 0 0 1 14 8.6V5.4A1.4 1.4 0 0 1 15.4 4ZM5.4 14H8.6A1.4 1.4 0 0 1 10 15.4V18.6A1.4 1.4 0 0 1 8.6 20H5.4A1.4 1.4 0 0 1 4 18.6V15.4A1.4 1.4 0 0 1 5.4 14ZM15.4 14H18.6A1.4 1.4 0 0 1 20 15.4V18.6A1.4 1.4 0 0 1 18.6 20H15.4A1.4 1.4 0 0 1 14 18.6V15.4A1.4 1.4 0 0 1 15.4 14Z")],
  disc: [s("M12 3.4A8.6 8.6 0 1 0 12 20.6A8.6 8.6 0 1 0 12 3.4ZM12 9.4A2.6 2.6 0 1 0 12 14.6A2.6 2.6 0 1 0 12 9.4ZM6.7 11.2A5.4 5.4 0 0 1 11.2 6.7")],
  heart: [s(HEART)],
  "heart-filled": [f(HEART), s(HEART)],
  close: [s("M6.2 6.2L17.8 17.8M17.8 6.2L6.2 17.8")],
  "chevron-left": [s("M14.6 5.6L8.2 12L14.6 18.4")],
  check: [s("M4.75 12.5L9.75 17.5L19.25 6.75")],
  plus: [s("M12 5V19M5 12H19")],
  clock: [s("M12 3.4A8.6 8.6 0 1 0 12 20.6A8.6 8.6 0 1 0 12 3.4ZM12 7.4V12L15.2 14")],
  // App mark: an arched kiln, its door a flame.
  kiln: [f("M12 2.2A8.8 8.8 0 0 0 3.2 11V19.6A1.8 1.8 0 0 0 5 21.4H19A1.8 1.8 0 0 0 20.8 19.6V11A8.8 8.8 0 0 0 12 2.2ZM12.4 6.6C12.6 9.1 16.6 10.9 16.6 14.7A4.6 4.6 0 0 1 7.4 14.7C7.4 12.9 8.3 11.7 9.3 10.7C9.5 11.7 9.9 12.3 10.6 12.7C10.3 10.4 10.9 8.2 12.4 6.6Z")],
} satisfies Record<string, IconPath[]>;

export type IconName = keyof typeof icons;

/** Full SVG document text for the `svg` prop. */
export function iconSvg(name: IconName, color = "currentColor", size = 24): string {
  const body = icons[name]
    .map((p: IconPath) =>
      p.as === "fill"
        ? `<path d="${p.d}" fill="${color}" fill-rule="evenodd"/>`
        : `<path d="${p.d}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${body}</svg>`;
}
