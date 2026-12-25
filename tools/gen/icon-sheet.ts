// Contact sheet of assets/icons.ts for eyeballing: bun tools/gen/icon-sheet.ts OUT.svg
import { iconSvg, icons, type IconName } from "../../assets/icons.ts";
const names = Object.keys(icons) as IconName[];
const at = (n: IconName, x: number, y: number, k: number) =>
  iconSvg(n, "#2A1512").replace(/<svg [^>]*>/, `<g transform="translate(${x} ${y}) scale(${k / 24})">`).replace("</svg>", "</g>");
const body = names.map((n, i) => { const x = 20 + (i % 7) * 170, y = 20 + Math.floor(i / 7) * 160; return at(n, x, y, 110) + at(n, x + 118, y + 80, 24); }).join("");
await Bun.write(process.argv[2]!, `<svg xmlns="http://www.w3.org/2000/svg" width="1210" height="500" viewBox="0 0 1210 500"><path d="M0 0H1210V500H0Z" fill="#F6ECDA"/>${body}</svg>`);
