// @ts-nocheck  numeric scratch code; noUncheckedIndexedAccess only adds noise here
// Draws the 14 record sleeves as SVG, renders them with resvg at 2x, adds paper grain with ImageMagick.
//   bun tools/gen/covers.ts [id ...]
import { $ } from "bun";

const ROOT = `${import.meta.dir}/../..`;
const TMP = `${ROOT}/.cache/art/covers`;
const S = 720;
await $`mkdir -p ${TMP} ${ROOT}/assets/covers`;

// ---------- helpers ----------
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (n: number) => n.toFixed(2);
const P = (cx: number, cy: number, r: number, a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
const rad = (d: number) => (d * Math.PI) / 180;
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const circ = (x: number, y: number, r: number, fill: string, extra = "") =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${extra}/>`;
const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d: string, c: string, w: number, extra = "") =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${extra}/>`;
/** Smooth closed curve through points (Catmull-Rom). */
function blob(pts: (readonly [number, number])[]) {
  const n = pts.length;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return d + "Z";
}

let uid = 0;
/** Stippled shading of `shape` (path data): ink dots thicken from `from` to `to` along a line in user space. */
function shade(shape: string, color: string, p1: [number, number], p2: [number, number], a = 0, b = 0.8, extra = "") {
  const i = ++uid;
  return `<defs><clipPath id="c${i}"><path d="${shape}"/></clipPath>
  <linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}"><stop offset="0" stop-opacity="${a}"/><stop offset="1" stop-opacity="${b}"/></linearGradient>${stip(i, color)}</defs>
  <g clip-path="url(#c${i})" ${extra}><rect width="720" height="720" fill="url(#g${i})" filter="url(#s${i})"/></g>`;
}
function shadeR(shape: string, color: string, cx: number, cy: number, r: number, a = 0, b = 0.8, inner = 0.3) {
  const i = ++uid;
  return `<defs><clipPath id="c${i}"><path d="${shape}"/></clipPath>
  <radialGradient id="g${i}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}"><stop offset="${inner}" stop-opacity="${a}"/><stop offset="1" stop-opacity="${b}"/></radialGradient>${stip(i, color)}</defs>
  <g clip-path="url(#c${i})"><rect width="720" height="720" fill="url(#g${i})" filter="url(#s${i})"/></g>`;
}
const stip = (i: number, color: string) => `<filter id="s${i}" x="0" y="0" width="720" height="720" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.62" numOctaves="2" seed="${i * 7}" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.6 0 0 0 -0.8" result="m"/>
  <feComposite in="SourceAlpha" in2="m" operator="arithmetic" k2="1" k3="1" k4="-1" result="t"/>
  <feComponentTransfer in="t" result="k"><feFuncA type="linear" slope="7" intercept="0"/></feComponentTransfer>
  <feFlood flood-color="${color}"/><feComposite in2="k" operator="in"/></filter>`;
const circD = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const FULL = "M0 0H720V720H0Z";
const mul = 'style="mix-blend-mode:multiply"';

// ---------- sleeves ----------
const covers: Record<string, () => string> = {
  // Cut-paper hills under a low sun, a flat bank of cloud drifting across it.
  "slow-weather": () => {
    const sun = circD(456, 236, 138);
    let o = rect(0, 0, S, S, "#F0C79A") + shade(FULL, "#E39A62", [0, 420], [0, 0], 0, 0.55);
    o += path(sun, "#C8431F") + shade(sun, "#7E1E16", [456, 130], [456, 380], 0, 0.7);
    const cap = (x: number, y: number, w: number, h: number, c: string) => rect(x, y, w, h, c, `rx="${h / 2}"`);
    o += cap(286, 196, 250, 34, "#F8EBD3") + cap(214, 230, 260, 34, "#F8EBD3") + cap(402, 264, 250, 30, "#F8EBD3");
    o += cap(-60, 92, 230, 30, "#F8EBD3") + cap(20, 122, 220, 30, "#F8EBD3");
    const hills: [string, string, string][] = [
      ["M0 420C120 340 230 350 350 410S600 470 720 372V720H0Z", "#E0A02E", "#B96A1C"],
      ["M0 470C90 500 200 520 330 462S590 400 720 470V720H0Z", "#D0682A", "#9A3518"],
      ["M0 590C130 480 260 500 390 560S620 590 720 530V720H0Z", "#A5341F", "#641617"],
      ["M0 640C160 610 270 640 400 650S610 590 720 612V720H0Z", "#3A1814", "#1E0B0A"],
    ];
    hills.forEach(([d, c, s], i) => (o += path(d, c) + shade(d, s, [250, 380 + i * 60], [420, 640 + i * 40], 0, 0.75)));
    return o;
  },

  // Bus windows lit along a curving night road.
  "night-bus": () => {
    let o = rect(0, 0, S, S, "#14213D") + shade(FULL, "#0A1122", [720, 0], [0, 720], 0, 0.5);
    const ring = (r: number, c: string) => circ(-20, 760, r, c);
    o += ring(664, "#22365F") + ring(520, "#C9502A") + ring(376, "#0D162B") + ring(222, "#E3A233") + ring(120, "#F3E3C6");
    o += shadeR(circD(-20, 760, 520), "#7E2019", -20, 760, 520, 0, 0.85, 0.74);
    for (let i = 0; i < 11; i++) {
      const a = -86 + i * 9.4;
      const lit = i === 6 ? "#F0A9A0" : i === 3 ? "#14213D" : "#F6DFA6";
      o += `<g transform="translate(-20 760) rotate(${a})">${rect(412, -27, 76, 54, lit, 'rx="13"')}</g>`;
    }
    for (let i = 0; i < 13; i++) o += `<g transform="translate(-20 760) rotate(${-88 + i * 8})">${rect(294, -13, 8, 26, "#F3E3C6", 'rx="4"')}</g>`;
    const moon = `M628 96a76 76 0 1 0 0 128a92 92 0 0 1 0 -128Z`;
    o += path(moon, "#F3E3C6");
    for (const [x, y, r] of [[410, 70, 4], [470, 150, 3], [330, 40, 3], [676, 300, 4], [200, 60, 3.5], [90, 34, 3]]) o += circ(x, y, r, "#F3E3C6");
    return o;
  },

  // An orange slice that is also a clock, one segment gone wandering.
  "marmalade-hours": () => {
    const cx = 330, cy = 392;
    let o = rect(0, 0, S, S, "#F2AFA0");
    o += circ(cx + 16, cy + 18, 300, "#D98174") + circ(cx, cy, 300, "#D8501B");
    o += shadeR(circD(cx, cy, 300), "#A62C14", cx - 60, cy - 70, 400, 0, 0.8, 0.6) + circ(cx, cy, 268, "#FBEBCB");
    const n = 10;
    const seg = (r0: number, r1: number) => {
      const h = Math.PI / n - 0.045;
      const [ax, ay] = P(0, 0, r1, -h), [bx, by] = P(0, 0, r1, h);
      return `M${r0} 0L${f(ax * 0.93)} ${f(ay * 0.93)}Q${f(ax)} ${f(ay)} ${f(ax * 1.0 + 0)} ${f(ay * 0.86)}A${r1} ${r1} 0 0 1 ${f(bx)} ${f(by * 0.86)}Q${f(bx)} ${f(by)} ${f(bx * 0.93)} ${f(by * 0.93)}Z`;
    };
    const r = rng(4);
    const wedge = (tx: number, ty: number, a: number, k: number) => {
      let g = `<g transform="translate(${tx} ${ty}) rotate(${a})">${path(seg(26, 246), k % 3 === 1 ? "#EF8A22" : "#F29B2B", 'stroke-linejoin="round"')}`;
      for (let i = 0; i < 13; i++) {
        const d = 80 + r() * 142, t = (r() - 0.5) * 0.36;
        const [x, y] = P(0, 0, d, t);
        g += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(8 + r() * 9)}" ry="2.6" fill="${r() > 0.45 ? "#FBC25C" : "#DE6A18"}" transform="rotate(${f((t * 180) / Math.PI)} ${f(x)} ${f(y)})"/>`;
      }
      return g + "</g>";
    };
    for (let i = 0; i < n; i++) if (i !== 9) o += wedge(cx, cy, i * 36 + 0, i);
    o += circ(cx, cy, 13, "#D8501B");
    o += `<g transform="translate(12 14)" opacity=".28">${path(seg(26, 246), "#8E2418", `transform="translate(${cx + 112} ${cy - 122}) rotate(-24)"`)}</g>`;
    o += wedge(cx + 112, cy - 122, -24, 1);
    return o;
  },

  // Three chairs, three colours, overprinted. One of them has had enough.
  "three-chairs": () => {
    // one chair, seat at y=0, back to the left, 1 unit thick bars
    const back = "M-30 -300H28L46 0H-14Z", legs = "M-14 0H44L18 300H-36ZM196 0H254L284 300H226Z", seat = "M-22 -22H266V40H-22Z";
    const chair = (c: string, s: string, t: string) =>
      `<g transform="${t}">${path(legs, s)}${path(back, c)}${path(seat, c)}</g>`;
    let o = rect(0, 0, S, S, "#F0B33A") + shade(FULL, "#D8861E", [0, 250], [0, 720], 0, 0.65);
    o += rect(0, 604, S, 116, "#F6E8CB");
    o += chair("#2A1210", "#4A211B", "translate(368 282) rotate(180)");
    o += chair("#CB3B22", "#9C2418", "translate(44 326)");
    o += chair("#2A5B9C", "#1B3E70", "translate(676 326) scale(-1 1)");
    o += circ(528, 238, 66, "#F2A596") + shade(circD(528, 238, 66), "#C9503C", [500, 190], [566, 300], 0, 0.8);
    return o;
  },

  // Pulleys and one patient belt.
  "gentle-machinery": () => {
    let o = rect(0, 0, S, S, "#EBA294") + shade(FULL, "#D26C5C", [100, 0], [620, 720], 0, 0.6);
    const w = [[226, 236, 148], [556, 164, 84], [490, 486, 172], [170, 552, 80]] as const;
    // outer tangent between circles i -> j, clockwise hull
    const tan = (a: readonly number[], b: readonly number[]) => {
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]), th = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const ph = th - Math.acos((a[2] - b[2]) / d);
      return [P(a[0], a[1], a[2], ph), P(b[0], b[1], b[2], ph)];
    };
    const g = 13;
    const ww = w.map(([x, y, r]) => [x, y, r + g]);
    let d = "";
    for (let i = 0; i < 4; i++) {
      const [s, e] = tan(ww[i], ww[(i + 1) % 4]);
      const nx = tan(ww[(i + 1) % 4], ww[(i + 2) % 4])[0];
      const R = ww[(i + 1) % 4][2];
      const a0 = Math.atan2(e[1] - ww[(i + 1) % 4][1], e[0] - ww[(i + 1) % 4][0]);
      const a1 = Math.atan2(nx[1] - ww[(i + 1) % 4][1], nx[0] - ww[(i + 1) % 4][0]);
      const sweep = (a1 - a0 + Math.PI * 4) % (Math.PI * 2);
      d += `${i ? "L" : "M"}${f(s[0])} ${f(s[1])}L${f(e[0])} ${f(e[1])}A${R} ${R} 0 ${sweep > Math.PI ? 1 : 0} 1 ${f(nx[0])} ${f(nx[1])}`;
    }
    o += path(d + "Z", "#2A1512", 'transform="translate(16 18)" opacity=".25"');
    o += path(d + "Z", "#F6E8CB", 'stroke="#2A1512" stroke-width="24" stroke-linejoin="round"');
    const wheel = (i: number, c: string, s: string, hub: string, a: number) => {
      const [x, y, r] = w[i];
      const [hx, hy] = P(x, y, r * 0.42, rad(a));
      const half = `M${f(P(x, y, r, rad(a + 90))[0])} ${f(P(x, y, r, rad(a + 90))[1])}A${r} ${r} 0 0 1 ${f(P(x, y, r, rad(a - 90))[0])} ${f(P(x, y, r, rad(a - 90))[1])}Z`;
      return circ(x, y, r, c) + path(half, s) + shade(half, "#2A1512", [x, y - r], [x, y + r], 0, 0.45) + circ(hx, hy, r * 0.24, hub) + circ(x, y, 8, "#2A1512");
    };
    o += wheel(0, "#C23B22", "#E0672F", "#F1E2C6", -35) + wheel(1, "#E2A32B", "#F0C35A", "#C23B22", 60);
    o += wheel(2, "#1F3B66", "#35609A", "#E9A295", 20) + wheel(3, "#2A1512", "#6B2420", "#E2A32B", -110);
    return o;
  },

  // A letter, folded and sealed.
  "oxblood-letters": () => {
    let o = rect(0, 0, S, S, "#6A1420") + shade(FULL, "#3D0811", [360, 200], [360, 720], 0, 0.8);
    const A = [96, 214], B = [600, 118], C = [650, 470], D = [146, 566], M = [352, 372], N = [398, 338];
    const p = (...q: number[][]) => "M" + q.map((v) => v.join(" ")).join("L") + "Z";
    const sh = p([118, 250], [622, 154], [684, 512], [170, 610]);
    o += path(sh, "#2C060C", 'opacity=".55"');
    const L = p(A, M, D), R = p(B, N, C), T = p(A, B, [404, 402]), Bt = p(D, [330, 318], C);
    o += path(p(A, B, C, D), "#E9D3AE");
    o += path(L, "#F0DEBC") + shade(L, "#C08E5E", [90, 380], [330, 380], 0, 0.55);
    o += path(R, "#DDBF92") + shade(R, "#A8683F", [650, 300], [400, 330], 0, 0.6);
    o += path(Bt, "#F5E7CB") + shade(Bt, "#CB9C6B", [390, 540], [350, 330], 0, 0.6);
    o += path(p([112, 226], [616, 130], [414, 424]), "#5B2A1C", 'opacity=".35"');
    o += path(T, "#FAF0DA") + shade(T, "#D7AE7D", [350, 170], [404, 402], 0, 0.5);
    const seal = blob(Array.from({ length: 14 }, (_, i) => P(402, 392, 50 + [0, 6, -2, 5, 1, 7, -1, 4, 0, 5, -3, 6, 2, 3][i], (i / 14) * 2 * Math.PI)));
    o += path(seal, "#B3261E") + shade(seal, "#6A1010", [380, 350], [430, 450], 0, 0.8) + line(circD(402, 392, 31), "#E2694E", 3.5);
    o += path("M402 370C416 386 419 393 417 402A15 15 0 0 1 387 402C386 392 397 388 402 370Z", "#E2694E");
    return o;
  },

  // A fried egg whose yolk is the bell of a horn.
  "brass-for-breakfast": () => {
    let o = rect(0, 0, S, S, "#C7371F") + shade(FULL, "#8E1D17", [200, 100], [640, 720], 0, 0.65);
    const R = [272, 300, 262, 290, 318, 282, 250, 286, 306, 262, 246, 288];
    const pts = R.map((r, i) => P(356, 366, r, (i / R.length) * 2 * Math.PI + 0.2));
    o += path(blob(pts.map(([x, y]) => [x + 16, y + 20] as const)), "#6E1412", 'opacity=".6"');
    const egg = blob(pts);
    o += path(egg, "#FBF1DC") + shadeR(egg, "#E2BE8C", 330, 330, 380, 0, 0.75, 0.55);
    const cx = 372, cy = 348;
    const c = ["#7A3A12", "#E9A21F", "#F6C644", "#E9A21F", "#F6C644", "#B4661A", "#2B1210"];
    [176, 168, 140, 112, 84, 58, 44].forEach((r, i) => (o += circ(cx - (i > 1 ? i * 1.5 : 0), cy - (i > 1 ? i * 1.5 : 0), r, c[i])));
    o += shade(circD(cx, cy, 168), "#A9510F", [cx - 90, cy - 90], [cx + 130, cy + 140], 0, 0.75);
    o += circ(cx - 9, cy - 9, 44, "#2B1210");
    o += line(`M${cx - 122} ${cy - 62}A137 137 0 0 1 ${cx - 40} ${cy - 131}`, "#FFF6DC", 15, 'stroke-linecap="round"');
    return o;
  },

  // Ledger rules that swell like water over a copper sun.
  "tidal-ledger": () => {
    let o = rect(0, 0, S, S, "#F2E6CE") + circ(432, 268, 186, "#D26A35") + shade(circD(432, 268, 186), "#E9A24A", [432, 460], [432, 90], 0, 0.75);
    let d = "";
    const rows = 27;
    for (let k = 0; k < rows; k++) {
      const y0 = 24 + (k * (S + 30)) / rows;
      const g = k / rows;
      const up: string[] = [], dn: string[] = [];
      for (let x = -10; x <= 730; x += 10) {
        const ph = x * 0.0125 + k * 0.24;
        const amp = 3 + 30 * g * g;
        const y = y0 + amp * Math.sin(ph) + amp * 0.3 * Math.sin(x * 0.027 + k * 0.17);
        const t = 1.5 + (2 + 8 * g) * (0.5 + 0.5 * Math.sin(ph + 1.1 + 0.9 * Math.sin(k * 0.5)));
        up.push(`${x} ${f(y - t)}`);
        dn.unshift(`${x} ${f(y + t)}`);
      }
      d += `M${up.join("L")}L${dn.join("L")}Z`;
    }
    return o + path(d, "#1D4E89", mul);
  },

  // Window light on a terracotta wall, a palm leaning into it.
  "long-afternoon": () => {
    let o = rect(0, 0, S, S, "#B94E2A") + shade(FULL, "#7F2718", [560, 120], [40, 700], 0, 0.75);
    const pane = (x: number, y: number, w: number, h: number) => {
      const sk = (px: number, py: number) => `${f(px + 0)} ${f(py + (px - 150) * -0.34)}`;
      return `M${sk(x, y)}L${sk(x + w, y)}L${sk(x + w, y + h)}L${sk(x, y + h)}Z`;
    };
    let win = "";
    for (let c = 0; c < 2; c++) for (let r = 0; r < 3; r++) win += pane(212 + c * 208, 186 + r * 176, 192, 160);
    o += path(win, "#F7D9A0") + shade(win, "#EFA258", [640, 100], [220, 680], 0, 0.75);
    const i = ++uid;
    let fr = "";
    const frond = (x0: number, y0: number, a0: number, bend: number, len: number, n: number) => {
      let x = x0, y = y0, a = rad(a0);
      const step = len / n;
      let spine = `M${f(x)} ${f(y)}`;
      for (let k = 0; k < n; k++) {
        x += Math.cos(a) * step; y += Math.sin(a) * step; a += rad(bend) / n;
        spine += `L${f(x)} ${f(y)}`;
        const t = k / (n - 1), L = 128 * Math.sin(Math.PI * (0.16 + 0.8 * t)) + 14;
        if (t > 0.12) for (const s of [-1, 1]) {
          const b = a + s * rad(62 - 28 * t);
          const [ex, ey] = P(x, y, L, b + s * -0.14), [m1x, m1y] = P(x, y, L * 0.5, b - 0.24), [m2x, m2y] = P(x, y, L * 0.5, b + 0.17);
          fr += path(`M${f(x)} ${f(y)}Q${f(m1x)} ${f(m1y)} ${f(ex)} ${f(ey)}Q${f(m2x)} ${f(m2y)} ${f(x)} ${f(y)}Z`, "#8E2F1B");
        }
      }
      fr += line(spine, "#8E2F1B", 6, 'stroke-linecap="round"');
    };
    frond(120, 740, -78, 66, 640, 16);
    frond(60, 640, -40, 62, 520, 14);
    o += `<defs><clipPath id="w${i}"><path d="${win}"/></clipPath></defs><g opacity=".32">${fr.replaceAll("#8E2F1B", "#5A140F")}</g><g clip-path="url(#w${i})">${fr.replaceAll("#8E2F1B", "#B04424")}</g>`;
    return o;
  },

  // The moon with its one visible eye shut.
  "field-notes": () => {
    let o = rect(0, 0, S, S, "#33557F") + shade(FULL, "#1B2F50", [0, 80], [0, 720], 0, 0.85);
    const m = circD(396, 402, 270);
    o += path(m, "#F6CFC0") + shade(m, "#E58E7C", [280, 200], [600, 640], 0, 0.9) + shade(m, "#B8453A", [380, 400], [650, 700], 0, 0.7);
    o += circ(262, 470, 46, "#E9836B", 'opacity=".55"');
    o += line("M186 378Q262 446 344 384", "#2A1B2B", 13, 'stroke-linecap="round"');
    for (const [x, y, a] of [[206, 396, 128], [238, 411, 108], [272, 415, 88], [306, 405, 66]]) {
      const [ex, ey] = P(x, y, 34, rad(a));
      o += line(`M${x} ${y}L${f(ex)} ${f(ey)}`, "#2A1B2B", 8, 'stroke-linecap="round"');
    }
    o += line("M196 566Q226 584 262 566", "#2A1B2B", 10, 'stroke-linecap="round"');
    const star = (x: number, y: number, r: number, c: string) => path(`M${x} ${y - r}Q${x + r * 0.14} ${y - r * 0.14} ${x + r} ${y}Q${x + r * 0.14} ${y + r * 0.14} ${x} ${y + r}Q${x - r * 0.14} ${y + r * 0.14} ${x - r} ${y}Q${x - r * 0.14} ${y - r * 0.14} ${x} ${y - r}Z`, c);
    o += star(112, 128, 46, "#F2B63F") + star(236, 62, 17, "#F6E6CB") + star(56, 262, 15, "#F6E6CB") + star(610, 78, 26, "#F6E6CB") + star(74, 642, 22, "#F2B63F");
    return o;
  },

  // One post, one long shadow.
  "salt-flats": () => {
    let o = rect(0, 0, S, S, "#F4B49B") + shade(FULL, "#D8482F", [0, 430], [0, -40], 0, 1);
    o += circ(196, 268, 62, "#FCEFD6");
    o += path("M0 414L90 372L170 392L262 340L340 398L420 384L470 414Z", "#A33A3A") + shade("M0 414L90 372L170 392L262 340L340 398L420 384L470 414Z", "#5E1A26", [150, 340], [260, 430], 0, 0.8);
    o += path("M430 414L560 388L640 396L720 366V414Z", "#C65C48");
    o += rect(0, 412, S, 308, "#FBEAD0") + shade("M0 412H720V720H0Z", "#EDB48F", [0, 640], [0, 412], 0, 0.6);
    o += line("M0 520C160 506 210 540 360 524S600 498 720 520M0 640C120 660 260 616 420 646S640 662 720 634M250 412C230 460 300 480 282 524S330 600 312 632", "#E6A988", 3);
    o += path("M497 590H527L720 700V720H694ZM600 640L650 622L720 662V706Z", "#35588C");
    o += rect(497, 300, 30, 290, "#4A1015");
    const box = "M392 330V262A58 58 0 0 1 450 204H574A58 58 0 0 1 632 262V330Z";
    o += path(box, "#7B1B22") + shade(box, "#35080F", [520, 215], [540, 350], 0, 0.9);
    const door = "M392 330V262A58 58 0 0 1 508 262V330Z";
    o += path(door, "#C23B25") + shade(door, "#8A1F1B", [420, 220], [490, 340], 0, 0.7) + rect(424, 262, 52, 10, "#FBEAD0", 'rx="5"');
    o += path("M588 268V136H652V178H602V268Z", "#EBA92F") + circ(595, 268, 11, "#EBA92F");
    return o;
  },

  // Door behind door behind door.
  "rooms-without-clocks": () => {
    const arch = (x: number, w: number, top: number, bot = 720) => `M${x} ${bot}V${top + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w} ${top + w / 2}V${bot}Z`;
    let o = rect(0, 0, S, S, "#2B1210");
    const L: [number, number, number, number, string, string][] = [
      [56, 600, 44, 720, "#6B1D1A", "#35100F"],
      [150, 440, 142, 688, "#B0391F", "#6B1D1A"],
      [196, 316, 232, 648, "#DE7A2C", "#A8401D"],
      [272, 206, 326, 606, "#F1BE4B", "#DB8A28"],
      [310, 116, 420, 572, "#FBF0D6", "#F4D68E"],
    ];
    L.forEach(([x, w, t, b, c, s]) => {
      const d = arch(x, w, t, b);
      o += path(d, c) + shade(d, s, [x + w, t], [x, b], 0, 0.8);
    });
    // light spilling out over the thresholds
    o += path("M310 572H426L470 606H278Z", "#FBF0D6") + path("M272 606H478L512 648H222Z", "#F8D98B", 'opacity=".9"') + path("M196 648H512L590 688H150Z", "#EFA23C") + path("M150 688H590L656 720H70Z", "#CC5524");
    o += circ(402, 502, 5, "#C24A20");
    return o;
  },

  // Cut-paper flowers tuned like loudspeakers.
  "harvest-radio": () => {
    let o = rect(0, 0, S, S, "#F4E7CD") + rect(0, 0, 330, 410, "#E7A52F") + rect(330, 0, 390, 300, "#F1B2A4") + rect(0, 410, 330, 310, "#C5421F") + rect(330, 300, 390, 420, "#F4E7CD");
    const stem = (d: string, c = "#2A1512") => line(d, c, 13, 'stroke-linecap="round"');
    o += stem("M196 730C210 600 160 480 186 260") + stem("M382 730C360 600 420 420 486 220") + stem("M560 730C560 640 590 590 582 500");
    const leaf = (x: number, y: number, a: number, L: number, c: string) => path(`M0 0C${L * 0.3} ${-L * 0.34} ${L * 0.75} ${-L * 0.28} ${L} 0C${L * 0.7} ${L * 0.16} ${L * 0.3} ${L * 0.2} 0 0Z`, c, `transform="translate(${x} ${y}) rotate(${a})"`);
    o += leaf(186, 520, -34, 128, "#F4E7CD") + leaf(180, 470, 206, 120, "#1F4E86") + leaf(192, 610, 200, 130, "#2A1512");
    o += leaf(386, 560, -20, 110, "#C5421F") + leaf(376, 640, 212, 96, "#1F4E86") + leaf(420, 410, 196, 98, "#C5421F") + leaf(566, 650, -30, 120, "#E7A52F");
    const flower = (x: number, y: number, r: number, n: number, k: number, a: number, cs: string[]) => {
      const pts = Array.from({ length: n * 6 }, (_, i) => {
        const t = (i / (n * 6)) * 2 * Math.PI;
        return P(x, y, r * (1 - k + k * Math.cos(n * t)) * (1 + 0.05 * Math.sin(3 * t + a)), t + a);
      });
      let g = path(blob(pts), cs[0]);
      [0.44, 0.3, 0.14].forEach((q, i) => (g += circ(x + (i ? 3 : 0), y - (i ? 2 : 0), r * q, cs[i + 1])));
      return g;
    };
    o += flower(178, 214, 156, 8, 0.2, 0.2, ["#1F4E86", "#F4E7CD", "#C5421F", "#2A1512"]);
    o += flower(500, 172, 142, 6, 0.24, 0.5, ["#C5421F", "#2A1512", "#E7A52F", "#F4E7CD"]);
    o += flower(584, 474, 112, 11, 0.13, 0, ["#E7A52F", "#C5421F", "#F4E7CD", "#1F4E86"]);
    return o;
  },

  // Captain.
  "dogs-of-the-harbour": () => {
    let o = rect(0, 0, S, S, "#A9C4D2") + shade(FULL, "#F3D9BC", [0, 80], [0, 520], 0, 0.8);
    o += circ(150, 150, 58, "#F7EDD8");
    const body = "M262 560V330C262 306 256 282 262 236C266 184 304 152 356 152H430C446 152 452 168 466 180L548 206C566 212 572 226 568 244C562 274 540 288 508 288H452C446 330 470 380 474 560Z";
    o += path(body, "#34191A") + shade(body, "#120708", [440, 180], [250, 520], 0, 0.8);
    o += path("M548 206C566 212 572 226 568 238C556 244 540 236 538 222C538 212 542 206 548 206Z", "#120708");
    const ear = "M318 164C276 168 244 214 238 290C236 326 262 340 284 318C312 290 344 226 346 190C346 172 334 162 318 164Z";
    o += path(ear, "#6B2C22") + shade(ear, "#34110F", [330, 180], [240, 330], 0, 0.8);
    o += circ(424, 206, 9, "#F7EDD8") + circ(426, 206, 4.5, "#120708");
    o += path("M264 352C320 378 400 374 458 344L464 382C400 412 320 414 263 390Z", "#E5A12D") + circ(380, 412, 21, "#E5A12D") + circ(380, 412, 7, "#34191A");
    const boat = "M84 470H650C640 570 596 660 520 700H220C146 660 98 570 84 470Z";
    o += path(boat, "#C63A22") + shade(boat, "#7B1716", [360, 480], [300, 700], 0, 0.75) + path("M84 470H650L647 506H89Z", "#F7EDD8");
    for (const x of [230, 366, 502]) o += circ(x, 566, 22, "#F7EDD8") + circ(x, 566, 13, "#1E4470");
    const sc = (y: number, c: string, off: number, r: number) => {
      let g = "";
      for (let x = off; x < 800; x += r * 2) g += circ(x, y, r, c);
      return g + rect(0, y, S, 200, c);
    };
    o += sc(660, "#2F659B", 10, 46) + sc(706, "#1E4470", 56, 46);
    return o;
  },
};

// ---------- render ----------
const want = process.argv.slice(2);
for (const [id, draw] of Object.entries(covers)) {
  if (want.length && !want.includes(id)) continue;
  uid = Object.keys(covers).indexOf(id) * 40;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="720" viewBox="0 0 720 720"><g style="isolation:isolate">${draw()}</g></svg>`;
  await Bun.write(`${TMP}/${id}.svg`, svg);
  await $`resvg -z 2 ${TMP}/${id}.svg ${TMP}/${id}.png`.quiet();
  // Ink grain (fine) and paper mottle (soft), both as a gentle overlay.
  await $`magick ${TMP}/${id}.png -background white -flatten -filter Lanczos -resize 720x720 \
    ${"("} -size 720x720 xc:gray50 -seed 11 +noise Gaussian -colorspace Gray -blur 0x0.45 -level 18%,82% +level 36%,64% ${")"} -compose Overlay -composite \
    ${"("} -size 90x90 xc:gray50 -seed 5 +noise Gaussian -colorspace Gray -blur 0x2 -auto-level -resize ${"720x720!"} +level 44%,56% ${")"} -compose Overlay -composite \
    -strip -sampling-factor 4:4:4 -quality 88 ${ROOT}/assets/covers/${id}.jpg`;
  console.log(id, Math.round(Bun.file(`${ROOT}/assets/covers/${id}.jpg`).size / 1024) + " KB");
}
await $`magick montage -label ${""} ${Object.keys(covers).map((i) => `${ROOT}/assets/covers/${i}.jpg`)} -tile 5x -geometry 380x380+10+10 -background #F6ECDA -quality 88 ${TMP}/sheet.jpg`.nothrow();
