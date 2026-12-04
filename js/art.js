// Extra procedural pixel art: block/mob tiles, item icons, hoe and armour masks.
// All art here is original: own palettes, own patterns.
import { T, hex, ore, planks, plant } from './pixel.js';

// ---------------------------------------------------------------- helpers
const rgb = c => (Array.isArray(c) ? c : hex(c));
const lerp = (a, b, f) => { a = rgb(a); b = rgb(b); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
const scale = (c, f) => { c = rgb(c); return [c[0] * f, c[1] * f, c[2] * f]; };
function jit(t, c, amt) { const k = rgb(c); const d = (t.rnd() - 0.5) * 2 * amt; return [k[0] + d, k[1] + d, k[2] + d]; }
function rect(t, x0, y0, x1, y1, c, amt = 0, a = 255) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) t.set(x, y, amt ? jit(t, c, amt) : rgb(c), a);
}
function frame(t, c, inset = 0, amt = 0) {
  for (let i = inset; i < T - inset; i++) {
    t.set(i, inset, jit(t, c, amt)); t.set(i, T - 1 - inset, jit(t, c, amt));
    t.set(inset, i, jit(t, c, amt)); t.set(T - 1 - inset, i, jit(t, c, amt));
  }
}
function bevel(t, light, dark) {
  for (let i = 0; i < T; i++) {
    t.set(i, 0, rgb(light)); t.set(0, i, rgb(light));
    t.set(i, T - 1, rgb(dark)); t.set(T - 1, i, rgb(dark));
  }
  for (let i = 1; i < T - 1; i++) { t.shade(i, 1, 1.07); t.shade(1, i, 1.07); t.shade(i, T - 2, 0.9); t.shade(T - 2, i, 0.9); }
}
// Paint a 16-row char map; '.' leaves the pixel alone, palette value null clears it.
function paint(t, rows, pal, amt = 0) {
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
    const ch = rows[y][x];
    if (ch === '.' || !(ch in pal)) continue;
    if (pal[ch] === null) t.set(x, y, [0, 0, 0], 0);
    else t.set(x, y, amt ? jit(t, pal[ch], amt) : rgb(pal[ch]));
  }
}
function line(t, x0, y0, x1, y1, c, amt = 0, a = 255) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    t.set(x0, y0, amt ? jit(t, c, amt) : rgb(c), a);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function stoneBase(t) {
  t.noise('#7d7d80', 9);
  for (let k = 0; k < 6; k++) {
    let x = Math.floor(t.rnd() * 16), y = Math.floor(t.rnd() * 16);
    for (let j = 0; j < 4; j++) { t.shade(x % 16, y % 16, 0.82); x += 1; if (t.rnd() < 0.4) y++; }
  }
}
function flecks(t, c1, c2, n, size) {
  const a = rgb(c1), b = rgb(c2);
  for (let k = 0; k < n; k++) {
    const cx = 1 + Math.floor(t.rnd() * 14), cy = 1 + Math.floor(t.rnd() * 14);
    for (let j = 0; j < size; j++) {
      const x = cx + Math.floor(t.rnd() * 3) - 1, y = cy + Math.floor(t.rnd() * 3) - 1;
      t.set(x, y, t.rnd() < 0.6 ? a : b);
    }
  }
}
function blob(t, cx, cy, r, inner, outer, a = 255) {
  t.clear();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d <= r) t.set(x, y, jit(t, d < r * 0.55 ? inner : outer, 8), a);
  }
}
// Fluffy curl texture for wool-like surfaces.
function fluff(t, base, shadow, hi) {
  t.noise(base, 5);
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
    const ox = gx * 4 + (gy % 2) * 2 + Math.floor(t.rnd() * 2), oy = gy * 4 + Math.floor(t.rnd() * 2);
    for (const [dx, dy] of [[0, 2], [1, 3], [2, 3], [3, 2]]) t.set((ox + dx) % 16, (oy + dy) % 16, jit(t, shadow, 5));
    for (const [dx, dy] of [[1, 1], [2, 1]]) t.set((ox + dx) % 16, (oy + dy) % 16, jit(t, hi, 4));
  }
}
function cobbleTex(t) {
  const { id, edge } = t.cells(9);
  const tones = []; for (let i = 0; i < 9; i++) tones.push(92 + t.rnd() * 46);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = y * T + x;
    if (edge[i]) t.set(x, y, [56, 58, 56]);
    else { const v = tones[id[i]] + (t.rnd() - 0.5) * 14; t.set(x, y, [v, v + 1, v - 2]); }
  }
}
function obsidianTex(t) {
  const { id, edge } = t.cells(7);
  const tones = []; for (let i = 0; i < 7; i++) tones.push([18 + t.rnd() * 14, 12 + t.rnd() * 8, 30 + t.rnd() * 22]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = y * T + x;
    if (edge[i]) t.set(x, y, jit(t, [56, 38, 84], 6));
    else t.set(x, y, jit(t, tones[id[i]], 4));
  }
  for (let k = 0; k < 4; k++) t.set(Math.floor(t.rnd() * 16), Math.floor(t.rnd() * 16), [118, 98, 160]);
}
function netherTex(t) {
  t.noise('#6b2423', 12);
  t.speckle('#4e1719', 0.22, 10); t.speckle('#8c3b35', 0.12, 10);
  for (let k = 0; k < 5; k++) {
    let x = Math.floor(t.rnd() * 16), y = Math.floor(t.rnd() * 16);
    for (let j = 0; j < 3; j++) { t.shade(x % 16, y % 16, 0.7); x++; if (t.rnd() < 0.5) y++; }
  }
}

// pumpkin
function pumpkinSide(t) {
  t.noise('#d8741c', 6);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const p = x % 4; t.shade(x, y, p === 0 ? 0.72 : p === 1 ? 0.98 : p === 2 ? 1.1 : 0.96);
  }
  for (let x = 0; x < T; x++) { t.shade(x, 0, 0.82); t.shade(x, 15, 0.8); }
}
const CARVE = [
  '................',
  '................',
  '................',
  '..###......###..',
  '..####....####..',
  '...###....###...',
  '....#......#....',
  '................',
  '.......##.......',
  '................',
  '..#..........#..',
  '..############..',
  '...###.##.###...',
  '....#......#....',
  '................',
  '................',
];
function carve(t, inner, edge) {
  const isF = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && CARVE[y][x] === '#';
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (!isF(x, y)) continue;
    const e = !isF(x - 1, y) || !isF(x + 1, y) || !isF(x, y - 1) || !isF(x, y + 1);
    t.set(x, y, jit(t, e ? edge : inner, 6));
  }
}

function farm(t, base, dark) {
  t.noise(base, 10);
  t.speckle(dark, 0.1, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (y % 4 === 3) t.set(x, y, jit(t, dark, 6));
    else if (y % 4 === 0) t.shade(x, y, 1.15);
  }
}

function wheat(t, stage) {
  t.clear();
  const H = [2, 3, 5, 7, 9, 11, 13, 14][stage];
  const stem = stage < 6 ? lerp([58, 138, 40], [110, 158, 50], stage / 6) : stage === 6 ? [150, 160, 62] : [196, 160, 62];
  const head = stage === 7 ? [232, 196, 92] : stage === 6 ? [188, 178, 82] : [126, 170, 60];
  const xs = [1, 4, 7, 10, 13];
  xs.forEach((x0, i) => {
    const h = Math.max(1, Math.min(15, H + Math.floor(t.rnd() * 3) - 1));
    let x = x0;
    for (let k = 0; k < h; k++) {
      const y = 15 - k;
      if (k > 1 && stage > 2 && t.rnd() < 0.12) x = Math.max(0, Math.min(15, x + (t.rnd() < 0.5 ? -1 : 1)));
      const isHead = stage >= 5 && k >= h - 3;
      t.set(x, y, jit(t, isHead ? head : stem, 10));
      if (isHead && k % 2 === 0) { t.set(x - 1, y, jit(t, scale(head, 0.82), 8)); t.set(x + 1, y, jit(t, scale(head, 0.82), 8)); }
      if (!isHead && h > 3 && k === Math.floor(h * 0.4)) t.set(x + (i % 2 ? 1 : -1), y - 1, jit(t, scale(stem, 0.8), 8));
    }
  });
}

function doorWood(t, top) {
  t.noise('#9c6c3a', 7);
  for (let y = 0; y < T; y++) { t.set(5, y, jit(t, '#6e4a24', 5)); t.set(10, y, jit(t, '#6e4a24', 5)); }
  for (let k = 0; k < 10; k++) t.shade(Math.floor(t.rnd() * 16), Math.floor(t.rnd() * 16), 0.86);
  const F = '#5a3a1c';
  for (let i = 0; i < T; i++) { t.set(0, i, rgb(F)); t.set(15, i, rgb(F)); t.set(i, top ? 0 : 15, rgb(F)); }
  if (top) {
    rect(t, 3, 3, 12, 10, F);
    rect(t, 4, 4, 11, 9, '#9ec4d2', 6);
    for (let y = 4; y <= 9; y++) t.set(7, y, rgb(F)), t.set(8, y, rgb(F));
    for (const [x, y] of [[4, 4], [5, 4], [4, 5], [9, 4], [10, 4], [9, 5]]) t.set(x, y, [222, 240, 246]);
  } else {
    for (const yy of [3, 11]) for (let x = 1; x < 15; x++) { t.set(x, yy, jit(t, '#b8864c', 5)); t.set(x, yy + 1, jit(t, '#6e4a24', 4)); }
    line(t, 2, 10, 13, 5, '#b08048', 4);
    for (let x = 2; x < 14; x++) { const y = Math.round(10 - (x - 2) * 5 / 11) + 1; t.set(x, y, jit(t, '#6e4a24', 4)); }
    t.set(12, 0, [200, 200, 206]); t.set(12, 1, [150, 150, 156]); t.set(13, 1, [90, 90, 96]);
  }
}
function doorIron(t, top) {
  t.noise('#b8babe', 5);
  const D = '#6a6c72', L = '#dcdee2';
  for (let i = 0; i < T; i++) { t.set(0, i, rgb(D)); t.set(15, i, rgb(D)); t.set(1, i, rgb(L)); t.set(i, top ? 0 : 15, rgb(D)); }
  if (top) for (let i = 1; i < 15; i++) t.set(i, 1, rgb(L));
  if (top) {
    for (const x0 of [4, 9]) {
      rect(t, x0, 3, x0 + 2, 9, '#343a44', 4);
      t.set(x0, 3, [140, 156, 172]); t.set(x0, 4, [110, 124, 140]);
      for (let x = x0 - 1; x <= x0 + 3; x++) t.set(x, 10, rgb(L));
    }
    for (const [x, y] of [[3, 12], [12, 12], [7, 12], [8, 12]]) t.set(x, y, [230, 232, 236]);
  } else {
    for (let i = 3; i <= 12; i++) { t.set(i, 3, rgb(D)); t.set(3, i, rgb(D)); t.set(i, 12, rgb(L)); t.set(12, i, rgb(L)); }
    for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11]]) t.set(x, y, [232, 234, 238]);
    t.set(13, 1, [70, 72, 78]); t.set(13, 2, [70, 72, 78]); t.set(14, 1, [40, 42, 46]);
  }
}

const RED = '#a8242c', RED_D = '#741820', RED_L = '#cc4046', SHEET = '#ece6da', PILLOW = '#f8f6f0', WOOD = '#8a5a30', WOOD_D = '#5e3a1c';
function quilt(t, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const s = (x + y) % 6 === 0 || (x - y + 18) % 6 === 0;
    t.set(x, y, jit(t, s ? RED_D : RED, 5));
  }
}
function bedFrame(t, legs) {
  t.clear();
  for (let x = 0; x < T; x++) {
    t.set(x, 4, jit(t, '#a87444', 4));
    for (let y = 5; y <= 7; y++) t.set(x, y, jit(t, WOOD, 6));
    t.set(x, 8, jit(t, WOOD_D, 4));
  }
  for (const lx of legs) for (let y = 9; y < 16; y++) for (let x = lx; x < lx + 3; x++) t.set(x, y, jit(t, x === lx ? '#7a4e28' : WOOD_D, 4));
}

function metalBlock(t, base, light, dark, amt, deco) {
  t.noise(base, amt);
  if (deco) deco();
  bevel(t, light, dark);
}

function dust(t, n) {
  t.clear();
  const f = n / 3, base = lerp([84, 14, 12], [236, 32, 24], f), hi = lerp([112, 26, 22], [255, 120, 100], f);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const inH = y >= 6 && y <= 9, inV = x >= 6 && x <= 9;
    if (!inH && !inV) continue;
    const core = (inH && (y === 7 || y === 8)) || (inV && (x === 7 || x === 8));
    const centre = inH && inV;
    if (t.rnd() < (centre ? 0.95 : core ? 0.88 : 0.35)) t.set(x, y, jit(t, base, 14));
  }
  for (let k = 0; k < 6; k++) {
    const a = Math.floor(t.rnd() * 16), b = 7 + Math.floor(t.rnd() * 2);
    if (t.rnd() < 0.5) t.set(a, b, hi); else t.set(b, a, hi);
  }
}
function rtorch(t, on) {
  t.clear();
  for (let y = 6; y < 16; y++) { t.set(7, y, [120, 86, 50]); t.set(8, y, [95, 66, 38]); }
  if (on) {
    for (const [x, y] of [[6, 3], [9, 3], [6, 5], [9, 5], [7, 2], [8, 2]]) t.set(x, y, [255, 70, 50], 110);
    t.set(7, 5, [236, 40, 30]); t.set(8, 5, [190, 24, 20]);
    t.set(7, 4, [255, 150, 120]); t.set(8, 4, [255, 70, 50]);
    t.set(7, 3, [255, 90, 70]); t.set(8, 3, [230, 50, 40]);
  } else {
    t.set(7, 5, [92, 34, 30]); t.set(8, 5, [70, 24, 22]);
    t.set(7, 4, [110, 44, 40]); t.set(8, 4, [80, 28, 26]);
    t.set(7, 3, [74, 28, 26]); t.set(8, 3, [60, 22, 20]);
  }
}
function lamp(t, on) {
  t.noise(on ? '#8a6a3e' : '#56483a', 6);
  if (on) {
    const { id, edge } = t.cells(6);
    const tones = []; for (let i = 0; i < 6; i++) tones.push(0.85 + t.rnd() * 0.15);
    for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) {
      const i = y * T + x;
      t.set(x, y, edge[i] ? jit(t, [238, 162, 64], 8) : jit(t, scale([255, 236, 160], tones[id[i]]), 6));
    }
    for (const [x, y] of [[4, 4], [5, 4], [4, 5], [10, 10], [11, 9]]) t.set(x, y, [255, 252, 226]);
  } else {
    for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) t.set(x, y, jit(t, '#3a2c20', 6));
    for (const [x, y] of [[4, 4], [5, 4], [4, 5]]) t.set(x, y, [96, 80, 62]);
  }
  const fr = on ? '#6a4e2c' : '#3e3228';
  for (let i = 2; i < 14; i++) { t.set(i, 7, jit(t, fr, 4)); t.set(i, 8, jit(t, fr, 4)); t.set(7, i, jit(t, fr, 4)); t.set(8, i, jit(t, fr, 4)); }
  for (let i = 1; i < 15; i++) { t.set(i, 1, rgb(fr)); t.set(1, i, rgb(fr)); t.set(i, 14, rgb(fr)); t.set(14, i, rgb(fr)); }
  for (const [x, y] of [[0, 0], [15, 0], [0, 15], [15, 15]]) t.set(x, y, on ? [200, 170, 120] : [110, 100, 90]);
}

// ---------------------------------------------------------------- tiles
export const EXTRA_TILES = {
  wool: t => fluff(t, '#eeede6', '#cfcdc4', '#ffffff'),
  obsidian: obsidianTex,
  lava: t => {
    const P = ['#8a1a0c', '#c2340f', '#e8601a', '#f79a2a', '#ffd25a'].map(hex);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const a = Math.sin(2 * Math.PI * (x + 2.5 * Math.sin(2 * Math.PI * y / 16)) / 8);
      const b = Math.sin(2 * Math.PI * (2 * y + 2 * Math.sin(2 * Math.PI * x / 16)) / 16);
      const v = (a + b) / 4 + 0.5 + (t.rnd() - 0.5) * 0.18;
      t.set(x, y, jit(t, P[Math.max(0, Math.min(4, Math.floor(v * 5)))], 6));
    }
  },
  glowstone: t => {
    const { id, edge } = t.cells(8);
    const tones = []; for (let i = 0; i < 8; i++) tones.push([232 + t.rnd() * 23, 186 + t.rnd() * 46, 84 + t.rnd() * 60]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = y * T + x;
      t.set(x, y, edge[i] ? jit(t, [150, 96, 40], 10) : jit(t, tones[id[i]], 8));
    }
    for (let k = 0; k < 6; k++) t.set(Math.floor(t.rnd() * 16), Math.floor(t.rnd() * 16), [255, 250, 214]);
  },
  netherrack: netherTex,
  soul_sand: t => {
    t.noise('#5b4334', 9); t.speckle('#463226', 0.2, 8); t.speckle('#6e5442', 0.1, 8);
    for (const [x, y] of [[1, 1], [9, 6], [3, 11], [12, 12]]) {
      for (const [dx, dy] of [[0, 0], [0, 1], [3, 0], [3, 1]]) t.set(x + dx, y + dy, jit(t, '#24170f', 4));
      t.set(x, y - 1, [120, 96, 76]); t.set(x + 3, y - 1, [120, 96, 76]);
      t.set(x + 1, y + 3, [36, 24, 16]); t.set(x + 2, y + 3, [36, 24, 16]); t.set(x + 1, y + 4, [104, 82, 64]); t.set(x + 2, y + 4, [104, 82, 64]);
    }
  },
  quartz_ore: t => { netherTex(t); flecks(t, '#f2ece0', '#cbbfb0', 4, 5); },
  redstone_ore: t => { ore(t, '#b8161a', '#ff4b3e'); for (let k = 0; k < 2; k++) t.speckle('#ff8a74', 0.01); },
  lapis_ore: t => ore(t, '#1d3b9c', '#3b66d6'),
  emerald_ore: t => {
    stoneBase(t);
    for (let k = 0; k < 3; k++) {
      const cx = 2 + Math.floor(t.rnd() * 12), cy = 2 + Math.floor(t.rnd() * 12);
      t.set(cx, cy - 1, [24, 150, 70]); t.set(cx - 1, cy, [24, 150, 70]); t.set(cx + 1, cy, [14, 100, 46]); t.set(cx, cy + 1, [14, 100, 46]);
      t.set(cx, cy, [150, 240, 176]);
    }
  },
  clay: t => {
    t.noise('#a1a8b8', 5); t.speckle('#8e95a6', 0.08, 6);
    for (let k = 0; k < 5; k++) {
      const x0 = Math.floor(t.rnd() * 16), y = Math.floor(t.rnd() * 16), len = 3 + Math.floor(t.rnd() * 3);
      for (let j = 0; j < len; j++) t.set((x0 + j) % 16, y, [182, 188, 200]);
    }
  },
  bricks: t => {
    const tones = []; for (let i = 0; i < 12; i++) tones.push([150 + t.rnd() * 36, 64 + t.rnd() * 20, 44 + t.rnd() * 14]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const row = y >> 2, off = (row % 2) * 4, xx = (x + off) % 16;
      if (y % 4 === 3 || xx % 8 === 7) { t.set(x, y, jit(t, '#cbbfae', 6)); continue; }
      let c = jit(t, tones[row * 3 + (xx >> 3)], 8);
      if (y % 4 === 0) c = scale(c, 1.1);
      t.set(x, y, c);
    }
  },
  mossy_cobble: t => {
    cobbleTex(t);
    const moss = ['#4f7a2e', '#5f8f36', '#3d6224'];
    for (let k = 0; k < 4; k++) {
      const cx = t.rnd() * 16, cy = t.rnd() * 16, r = 2 + t.rnd() * 2.5;
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        let dx = Math.abs(x + 0.5 - cx), dy = Math.abs(y + 0.5 - cy);
        dx = Math.min(dx, 16 - dx); dy = Math.min(dy, 16 - dy);
        const d = Math.hypot(dx, dy);
        if (d < r && t.rnd() < 1 - (d / r) * 0.6) t.set(x, y, jit(t, moss[Math.floor(t.rnd() * 3)], 8));
      }
    }
  },
  bookshelf: t => {
    planks(t, '#a8834f', '#7a5c34');
    const cols = ['#7a2a2a', '#2f4f7a', '#3f6a3a', '#8a6a2a', '#5a3a6a', '#2a6a6a', '#9a4a2a', '#6a6a72'];
    for (const s of [1, 9]) {
      rect(t, 1, s, 14, s + 5, '#3a2614', 4);
      let x = 1;
      while (x < 15) {
        const w = t.rnd() < 0.35 ? 2 : 1, h = 4 + Math.floor(t.rnd() * 3), c = cols[Math.floor(t.rnd() * cols.length)];
        for (let dx = 0; dx < w && x + dx < 15; dx++) {
          for (let y = s + 6 - h; y <= s + 5; y++) t.set(x + dx, y, jit(t, dx === 1 ? scale(c, 0.8) : c, 6));
          t.set(x + dx, s + 7 - h, jit(t, '#e0c878', 10));
        }
        x += w + (t.rnd() < 0.15 ? 1 : 0);
      }
    }
    for (let x = 0; x < T; x++) { t.set(x, 0, jit(t, '#b08850', 4)); t.set(x, 7, jit(t, '#b08850', 4)); t.set(x, 8, jit(t, '#6a4a28', 4)); t.set(x, 15, jit(t, '#6a4a28', 4)); }
    for (let y = 0; y < T; y++) { t.set(0, y, jit(t, '#8a6a3a', 4)); t.set(15, y, jit(t, '#6a4a28', 4)); }
  },
  tnt_side: t => {
    t.noise('#b52c25', 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) t.shade(x, y, x % 4 === 3 ? 0.76 : x % 4 === 0 ? 1.1 : 1);
    rect(t, 0, 5, 15, 10, '#e8dcc0', 6);
    for (let x = 0; x < T; x++) { t.set(x, 5, jit(t, '#b8a684', 4)); t.set(x, 10, jit(t, '#9a886a', 4)); }
    paint(t, [
      '', '', '', '', '', '',
      '.....##...#.....',
      '....####.#......',
      '....####........',
      '.....##.........',
    ], { '#': '#2a1c18' });
    t.set(10, 6, [240, 140, 40]); t.set(11, 6, [255, 210, 90]);
    for (const x of [2, 13]) { t.set(x, 7, [60, 40, 34]); t.set(x, 8, [60, 40, 34]); }
  },
  tnt_top: t => {
    t.noise('#a82822', 8);
    for (const [cx, cy] of [[4, 4], [11, 4], [4, 11], [11, 11]]) {
      for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d < 2.7 && d > 1.6) t.set(x, y, jit(t, [120, 24, 20], 5));
        else if (d <= 1.6) t.set(x, y, jit(t, [214, 76, 60], 5));
      }
      t.set(cx, cy, [70, 20, 18]);
    }
    for (const [x, y] of [[7, 7], [8, 8]]) t.set(x, y, [62, 60, 58]);
    t.set(8, 7, [100, 98, 94]); t.set(7, 8, [44, 42, 40]); t.set(8, 6, [140, 136, 130]);
    frame(t, '#7a1c18', 0, 4);
  },
  tnt_bottom: t => {
    t.noise('#962420', 8);
    rect(t, 3, 3, 12, 12, '#7a1c18', 5);
    for (const [cx, cy] of [[4, 4], [11, 4], [4, 11], [11, 11]]) for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) t.set(x, y, jit(t, [170, 54, 44], 5));
    frame(t, '#6a1814', 0, 4);
  },
  pumpkin_side: pumpkinSide,
  pumpkin_top: t => {
    t.noise('#d0701a', 6);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const a = Math.atan2(y - 7.5, x - 7.5), r = Math.hypot(x - 7.5, y - 7.5);
      if (r > 2.5 && Math.abs(Math.sin(a * 4)) < 0.22) t.shade(x, y, 0.75);
    }
    frame(t, '#a8561a', 0, 5);
    rect(t, 6, 6, 9, 9, '#5c5a24', 5);
    t.set(6, 6, [124, 122, 52]); t.set(7, 6, [104, 102, 44]); t.set(9, 9, [60, 58, 24]); t.set(8, 9, [70, 68, 28]);
  },
  pumpkin_face: t => { pumpkinSide(t); carve(t, [34, 16, 6], [72, 34, 10]); },
  jack_face: t => { pumpkinSide(t); carve(t, [255, 236, 130], [252, 160, 40]); },
  melon_side: t => {
    t.noise('#5c9a2a', 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const s = (x + Math.round(Math.sin(y * 0.8) * 1.2) + 16) % 4;
      if (s === 0) t.set(x, y, jit(t, '#2e6418', 6)); else if (s === 1) t.shade(x, y, 0.86);
    }
  },
  melon_top: t => {
    t.noise('#5a9628', 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const a = Math.atan2(y - 7.5, x - 7.5), r = Math.hypot(x - 7.5, y - 7.5);
      if (r > 1.5 && Math.abs(Math.sin(a * 5)) < 0.25) t.set(x, y, jit(t, '#2e6418', 6));
    }
    frame(t, '#2e6418', 0, 5);
    rect(t, 7, 7, 8, 8, '#6a5a20', 4);
  },
  farmland: t => farm(t, '#6e4c2e', '#45301b'),
  farmland_wet: t => {
    farm(t, '#46301e', '#28190e');
    for (let k = 0; k < 8; k++) t.set(Math.floor(t.rnd() * 16), (Math.floor(t.rnd() * 4) * 4), [104, 86, 70]);
  },
  wheat_0: t => wheat(t, 0), wheat_1: t => wheat(t, 1), wheat_2: t => wheat(t, 2), wheat_3: t => wheat(t, 3),
  wheat_4: t => wheat(t, 4), wheat_5: t => wheat(t, 5), wheat_6: t => wheat(t, 6), wheat_7: t => wheat(t, 7),
  sugar_cane: t => plant(t, () => {
    for (const [x, top, off] of [[2, 1, 0], [7, 0, 2], [12, 2, 1]]) {
      for (let y = top; y < 16; y++) {
        const j = (y + off) % 5 === 0;
        t.set(x, y, jit(t, j ? [204, 232, 156] : [150, 202, 102], 6));
        t.set(x + 1, y, jit(t, j ? [160, 196, 110] : [108, 164, 70], 6));
        if (j && t.rnd() < 0.5) { t.set(x - 1, y + 1, [118, 178, 78]); t.set(x - 1, y + 2, [100, 160, 64]); }
      }
    }
  }),
  mushroom_brown: t => plant(t, () => {
    for (let y = 10; y < 15; y++) { t.set(7, y, [226, 214, 186]); t.set(8, y, [196, 182, 152]); }
    paint(t, [
      '', '', '', '', '', '', '',
      '.....llllll.....',
      '....lmmmmmmd....',
      '....mmmmmmmd....',
      '.....dddddd.....',
    ], { l: '#ae8460', m: '#8c6446', d: '#5c3e2a' }, 6);
  }),
  mushroom_red: t => plant(t, () => {
    for (let y = 10; y < 15; y++) { t.set(7, y, [240, 232, 214]); t.set(8, y, [208, 198, 178]); }
    paint(t, [
      '', '', '', '', '',
      '......llmm......',
      '.....lmmwmmd....',
      '....mwmmmmmd....',
      '....mmmmmwmd....',
      '.....dddddd.....',
    ], { l: '#e0524a', m: '#c42c26', d: '#80181a', w: '#f4eee2' }, 5);
  }),
  dead_bush: t => plant(t, () => {
    for (let k = 0; k < 6; k++) {
      let x = 6 + Math.floor(t.rnd() * 4), y = 15;
      const dir = k % 2 ? 1 : -1, len = 8 + Math.floor(t.rnd() * 5);
      for (let j = 0; j < len; j++) {
        t.set(x, y, jit(t, j < 2 ? '#6a4a26' : '#94703f', 10));
        y--; if (t.rnd() < 0.6) x += dir;
        if (j > 2 && t.rnd() < 0.25) t.set(x - dir, y - 1, jit(t, '#a07c48', 8));
      }
    }
  }),
  ladder: t => plant(t, () => {
    for (let y = 0; y < 16; y++) {
      t.set(2, y, jit(t, '#a87a46', 5)); t.set(3, y, jit(t, '#6e4c28', 4));
      t.set(12, y, jit(t, '#a87a46', 5)); t.set(13, y, jit(t, '#6e4c28', 4));
    }
    for (const y of [2, 6, 10, 14]) for (let x = 4; x < 12; x++) { t.set(x, y, jit(t, '#b4884e', 5)); t.set(x, y + 1, jit(t, '#5e4022', 4)); }
  }),
  door_wood_top: t => doorWood(t, true),
  door_wood_bottom: t => doorWood(t, false),
  door_iron_top: t => doorIron(t, true),
  door_iron_bottom: t => doorIron(t, false),
  trapdoor: t => {
    t.noise('#9c6c3a', 7);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const hx = (x >= 3 && x <= 6) || (x >= 9 && x <= 12), hy = (y >= 3 && y <= 6) || (y >= 9 && y <= 12);
      if (hx && hy) t.set(x, y, [0, 0, 0], 0);
    }
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (t.get(x, y)[3] === 0) continue;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const xx = x + dx, yy = y + dy; return xx >= 0 && yy >= 0 && xx < 16 && yy < 16 && t.get(xx, yy)[3] === 0; });
      if (near) t.shade(x, y, 0.72);
    }
    frame(t, '#5a3a1c', 0, 4);
    for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14], [7, 7], [8, 8]]) t.set(x, y, [70, 70, 76]);
  },
  bed_top_head: t => {
    t.noise(SHEET, 4);
    rect(t, 2, 1, 13, 6, PILLOW, 3);
    for (let x = 2; x <= 13; x++) t.set(x, 7, [196, 188, 174]);
    for (let y = 1; y <= 6; y++) { t.set(2, y, [220, 214, 204]); t.set(13, y, [210, 204, 194]); }
    t.set(2, 1, rgb(SHEET)); t.set(13, 1, rgb(SHEET)); t.set(2, 6, rgb(SHEET)); t.set(13, 6, rgb(SHEET));
    quilt(t, 0, 9, 15, 15);
    for (let x = 0; x < T; x++) t.set(x, 8, jit(t, RED_L, 5));
    for (let y = 8; y < 16; y++) { t.set(0, y, rgb(RED_D)); t.set(15, y, rgb(RED_D)); }
  },
  bed_top_foot: t => {
    quilt(t, 0, 0, 15, 15);
    for (let y = 0; y < 16; y++) { t.set(0, y, rgb(RED_D)); t.set(15, y, rgb(RED_D)); }
    for (let x = 0; x < T; x++) t.set(x, 15, rgb(RED_D));
  },
  bed_side_head: t => {
    bedFrame(t, [0]);
    quilt(t, 6, 0, 15, 3);
    rect(t, 0, 0, 5, 1, PILLOW, 3); rect(t, 0, 2, 5, 3, SHEET, 3);
    for (let x = 6; x < 16; x++) t.set(x, 0, jit(t, RED_L, 4));
  },
  bed_side_foot: t => {
    bedFrame(t, [13]);
    quilt(t, 0, 0, 15, 3);
    for (let x = 0; x < 16; x++) t.set(x, 0, jit(t, RED_L, 4));
  },
  bed_end: t => {
    bedFrame(t, [0, 13]);
    quilt(t, 0, 0, 15, 3);
    for (let x = 0; x < 16; x++) t.set(x, 0, jit(t, RED_L, 4));
  },
  iron_block: t => metalBlock(t, '#cfd1d6', '#f4f5f7', '#868990', 4, () => {
    for (const y of [5, 10]) for (let x = 1; x < 15; x++) { t.set(x, y, [160, 163, 170]); t.set(x, y + 1, [230, 232, 236]); }
    for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) t.set(x, y, [240, 242, 245]);
  }),
  gold_block: t => metalBlock(t, '#eabf34', '#fff2a0', '#a07a0c', 5, () => {
    for (let i = 3; i <= 12; i++) { t.set(i, 3, [196, 152, 28]); t.set(3, i, [196, 152, 28]); t.set(i, 12, [252, 224, 110]); t.set(12, i, [252, 224, 110]); }
    for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) if (x + y === 11 || x + y === 12 || x + y === 15) t.set(x, y, [255, 240, 160]);
  }),
  diamond_block: t => metalBlock(t, '#56d8cf', '#d6fff9', '#1c8078', 5, () => {
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
      if ((x + y) % 8 === 0) t.set(x, y, [168, 244, 236]);
      else if ((x - y + 16) % 8 === 0) t.set(x, y, [52, 172, 164]);
    }
  }),
  lapis_block: t => metalBlock(t, '#2a4ca8', '#6a8ce0', '#122864', 8, () => {
    t.speckle('#4a70d0', 0.15, 10); t.speckle('#1c3880', 0.12, 8); t.speckle('#d8b850', 0.03, 20);
  }),
  emerald_block: t => metalBlock(t, '#2fb25e', '#a6f0bc', '#106430', 5, () => {
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
      if ((x + y) % 6 === 0 || (x - y + 18) % 6 === 0) t.set(x, y, [30, 140, 70]);
      else if ((x + y) % 6 === 3 && (x - y + 18) % 6 === 3) t.set(x, y, [110, 226, 150]);
    }
  }),
  redstone_block: t => metalBlock(t, '#b31a1a', '#ff6a5a', '#600808', 10, () => {
    t.speckle('#8a0e0e', 0.2, 10); t.speckle('#ff4a3a', 0.06, 10);
  }),
  coal_block: t => metalBlock(t, '#262629', '#4c4c52', '#0c0c0e', 8, () => {
    t.speckle('#18181a', 0.25, 6); t.speckle('#3a3a3e', 0.1, 6);
  }),
  spawner: t => {
    t.clear();
    const bars = [0, 5, 10, 15];
    for (let i = 0; i < T; i++) for (const k of bars) {
      t.set(k, i, jit(t, [50, 54, 64], 6)); t.set(i, k, jit(t, [50, 54, 64], 6));
    }
    for (const x of bars) for (const y of bars) t.set(x, y, [104, 110, 124]);
    for (let i = 1; i < 15; i++) { if (!bars.includes(i)) { t.set(i, 0, [70, 74, 86]); t.set(0, i, [70, 74, 86]); } }
  },
  enchant_top: t => {
    t.noise('#6a1626', 6); t.speckle('#561020', 0.15, 6);
    frame(t, '#40101a');
    frame(t, '#e0b040', 1, 6);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const m = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      if (m >= 4 && m < 5) t.set(x, y, jit(t, '#e0b040', 8));
    }
    rect(t, 7, 7, 8, 8, '#f4d070');
    for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11], [7, 3], [8, 12], [3, 8], [12, 7]]) t.set(x, y, [168, 122, 36]);
  },
  enchant_side: t => {
    obsidianTex(t);
    rect(t, 0, 0, 15, 2, '#6a1626', 6);
    for (let x = 0; x < T; x++) { t.set(x, 3, jit(t, '#e0b040', 8)); t.shade(x, 4, 0.6); }
    for (const x of [2, 7, 12]) { t.set(x, 4, [200, 150, 50]); t.set(x, 5, [168, 122, 36]); }
  },
  portal: t => {
    const P = ['#3c0a78', '#5a1aa8', '#7e34d0', '#a660f0', '#d0a0ff'].map(hex);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const v = Math.sin(a * 2 + r * 0.9) * 0.45 + 0.5 + (t.rnd() - 0.5) * 0.2;
      t.set(x, y, jit(t, P[Math.max(0, Math.min(4, Math.floor(v * 5)))], 6));
    }
  },
  fire: t => {
    t.clear();
    const tongues = [[3, 12], [8, 15], [12.5, 11]];
    for (let x = 0; x < T; x++) {
      let h = 0;
      for (const [c, H] of tongues) h = Math.max(h, H - Math.abs(x + 0.5 - c) * 2.2);
      h = Math.round(h + (t.rnd() - 0.5) * 2);
      for (let k = 0; k < h; k++) {
        const y = 15 - k, d = k / h;
        if (k === h - 1 && t.rnd() < 0.35) continue;
        const c = d > 0.8 ? [204, 54, 20] : d > 0.55 ? [240, 112, 30] : d > 0.25 ? [255, 172, 44] : [255, 222, 112];
        t.set(x, y, jit(t, c, 10));
      }
    }
    for (const [x, y] of [[5, 2], [10, 1], [2, 5]]) t.set(x, y, [255, 150, 40], 200);
  },
  redstone_dust_0: t => dust(t, 0), redstone_dust_1: t => dust(t, 1), redstone_dust_2: t => dust(t, 2), redstone_dust_3: t => dust(t, 3),
  redstone_torch_on: t => rtorch(t, true),
  redstone_torch_off: t => rtorch(t, false),
  lamp_off: t => lamp(t, false),
  lamp_on: t => lamp(t, true),
  lever_handle: t => plant(t, () => {
    for (let y = 4; y < 16; y++) { t.set(7, y, jit(t, [150, 112, 66], 5)); t.set(8, y, jit(t, [104, 74, 40], 5)); }
    t.set(7, 4, [190, 150, 100]); t.set(8, 4, [150, 112, 66]);
  }),
  cobweb: t => {
    t.clear();
    const c = [236, 236, 242];
    for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]) {
      for (let s = 1; s <= 8; s++) t.set(7 + dx * s + (dx > 0 ? 1 : 0), 7 + dy * s + (dy > 0 ? 1 : 0), c, 210);
    }
    for (const r of [3, 6]) for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      if (Math.abs(d - r - 1) < 0.6 && t.rnd() < 0.75) t.set(x, y, c, 170);
    }
    rect(t, 7, 7, 8, 8, c, 0, 230);
  },
  snow_layer: t => { t.noise('#f2f6fa', 6); t.speckle('#dfe8f0', 0.15); },
  rain: t => {
    t.clear();
    for (const [x0, y0, len] of [[4, 0, 7], [10, 5, 8], [14, 1, 5], [7, 11, 5]]) {
      for (let k = 0; k < len; k++) t.set(x0 - Math.floor(k / 4), (y0 + k) % 16, [160, 190, 235], k === 0 ? 110 : 200);
    }
  },
  snowflake: t => {
    t.clear();
    for (const [x, y, s] of [[3, 2, 2], [11, 4, 1], [6, 9, 2], [13, 12, 1], [1, 13, 1]]) rect(t, x, y, x + s - 1, y + s - 1, [248, 250, 255], 0, 230);
  },
  smoke: t => {
    t.clear();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
      if (d > 6.8 || (d > 5.5 && t.rnd() < 0.4)) continue;
      const a = d < 4.5 ? 180 : Math.round(180 * (6.8 - d) / 2.3);
      const v = 150 + t.rnd() * 40 - d * 3;
      t.set(x, y, [v, v, v + 4], Math.max(60, a));
    }
  },
  flame_particle: t => blob(t, 8, 8, 3.6, [255, 230, 120], [240, 120, 30]),
  xp_particle: t => blob(t, 8, 8, 3.6, [240, 255, 150], [130, 210, 40]),
  crit_particle: t => {
    t.clear();
    for (let s = -3; s <= 3; s++) { t.set(7 + s, 7, Math.abs(s) === 3 ? [200, 204, 214] : [255, 255, 255]); t.set(7, 7 + s, Math.abs(s) === 3 ? [200, 204, 214] : [255, 255, 255]); }
    for (const s of [-2, -1, 1, 2]) { t.set(7 + s, 7 + s, [230, 232, 240]); t.set(7 + s, 7 - s, [230, 232, 240]); }
  },
  portal_particle: t => blob(t, 8, 8, 3.2, [220, 170, 255], [140, 60, 220]),

  // ------------------------------------------------------------ mobs
  woolly_wool: t => fluff(t, '#e8e0cc', '#c8bea6', '#f8f2e2'),
  woolly_skin: t => { t.noise('#cbb08e', 7); t.speckle('#b89c7a', 0.12, 6); },
  woolly_face: t => {
    t.noise('#cbb08e', 6);
    for (let x = 0; x < T; x++) { const d = 2 + Math.floor(t.rnd() * 2); for (let y = 0; y < d; y++) t.set(x, y, jit(t, '#e8e0cc', 6)); }
    for (const x of [4, 11]) { t.set(x, 7, [30, 24, 20]); t.set(x, 8, [30, 24, 20]); t.set(x + (x < 8 ? -1 : 1), 7, [236, 230, 220]); }
    rect(t, 7, 10, 8, 10, [200, 140, 130]);
    t.set(6, 12, [140, 110, 90]); t.set(9, 12, [140, 110, 90]); t.set(7, 12, [150, 118, 96]); t.set(8, 12, [150, 118, 96]);
  },
  cluck_body: t => {
    t.noise('#f2efe6', 5);
    for (let y = 1; y < T; y += 3) for (let x = (y % 2) * 2; x < T; x += 4) { t.set(x, y, [214, 208, 194]); t.set(x + 1, y + 1, [222, 216, 202]); t.set((x + 2) % 16, y, [214, 208, 194]); }
  },
  cluck_face: t => {
    t.noise('#f4f1ea', 5);
    rect(t, 6, 0, 9, 1, '#c8302c', 6);
    for (const x of [3, 12]) { t.set(x, 5, [24, 20, 18]); t.set(x, 6, [24, 20, 18]); }
  },
  cluck_beak: t => { t.noise('#e8901e', 6); for (let x = 0; x < T; x++) { t.set(x, 15, [180, 100, 20]); t.set(x, 14, [200, 116, 24]); } },
  cluck_legs: t => { t.noise('#e0a830', 6); t.speckle('#c08820', 0.15, 6); },
  bone_skin: t => {
    t.noise('#d8d4c4', 7);
    for (let k = 0; k < 4; k++) {
      let x = Math.floor(t.rnd() * 16), y = Math.floor(t.rnd() * 16);
      for (let j = 0; j < 3; j++) { t.set(x % 16, y % 16, [170, 164, 148]); y++; if (t.rnd() < 0.5) x++; }
    }
  },
  bone_face: t => {
    t.noise('#d8d4c4', 6);
    paint(t, [
      '................',
      '................',
      '................',
      '................',
      '..eeee....eeee..',
      '..eKKe....eKKe..',
      '..eKKe....eKKe..',
      '...ee......ee...',
      '.......kk.......',
      '......k..k......',
      '................',
      '....tttttttt....',
      '....t.t..t.t....',
      '....tttttttt....',
      '................',
      '................',
    ], { e: '#78726a', K: '#141210', k: '#4a4640', t: '#3a3632' }, 4);
  },
  crawler_body: t => {
    t.noise('#2a2826', 6);
    for (let k = 0; k < 26; k++) {
      const x = Math.floor(t.rnd() * 16), y = Math.floor(t.rnd() * 16);
      t.set(x, y, jit(t, '#504a44', 8)); if (t.rnd() < 0.6) t.set(x, (y + 1) % 16, jit(t, '#3e3a36', 6));
    }
  },
  crawler_face: t => {
    t.noise('#2a2826', 6);
    for (const [x, y] of [[4, 6], [10, 6]]) { rect(t, x, y, x + 1, y + 1, [210, 30, 30]); t.set(x, y, [255, 110, 90]); }
    for (const [x, y] of [[2, 4], [13, 4], [6, 3], [9, 3], [7, 8]]) t.set(x, y, [200, 30, 28]);
    for (const [x, y] of [[6, 12], [6, 13], [9, 12], [9, 13]]) t.set(x, y, [204, 194, 172]);
  },
  boomcap_cap: t => {
    t.noise('#b8282a', 8);
    for (let k = 0; k < 6; k++) {
      const x = Math.floor(t.rnd() * 14) + 1, y = Math.floor(t.rnd() * 14) + 1, big = t.rnd() < 0.5;
      t.set(x, y, [240, 228, 206]); t.set(x + 1, y, [226, 214, 192]);
      if (big) { t.set(x, y + 1, [226, 214, 192]); t.set(x + 1, y + 1, [210, 198, 176]); }
    }
  },
  boomcap_stem: t => {
    t.noise('#e2d6b8', 5);
    for (let x = 0; x < T; x += 3) for (let y = 0; y < T; y++) if (t.rnd() < 0.6) t.shade(x, y, 0.92);
  },
  boomcap_face: t => {
    t.noise('#e2d6b8', 5);
    const D = [40, 28, 24];
    for (const [x, y] of [[3, 4], [4, 5], [5, 6], [12, 4], [11, 5], [10, 6]]) t.set(x, y, D);
    rect(t, 4, 7, 5, 8, D); rect(t, 10, 7, 11, 8, D);
    for (let x = 6; x <= 9; x++) t.set(x, 11, D);
    t.set(5, 12, D); t.set(10, 12, D);
  },
  magmite_skin: t => {
    const { id, edge } = t.cells(8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = y * T + x;
      if (edge[i]) t.set(x, y, t.rnd() < 0.3 ? [255, 206, 80] : [250, 128, 30]);
      else t.set(x, y, jit(t, id[i] % 2 ? [48, 30, 24] : [38, 24, 20], 6));
    }
  },
  magmite_face: t => {
    EXTRA_TILES.magmite_skin(t);
    for (const x of [3, 10]) { rect(t, x, 6, x + 2, 7, [255, 228, 96]); t.set(x + 1, 6, [255, 250, 200]); rect(t, x, 5, x + 2, 5, [30, 18, 14]); }
  },
  scorch_body: t => {
    const P = ['#b8441a', '#e07a20', '#f0a428', '#fcd050'].map(hex);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = 0.5 + 0.33 * Math.sin(2 * Math.PI * (x + 2 * Math.sin(2 * Math.PI * y / 16)) / 8) + 0.14 * Math.sin(2 * Math.PI * y / 8) + (t.rnd() - 0.5) * 0.2;
      t.set(x, y, jit(t, P[Math.max(0, Math.min(3, Math.floor(v * 4)))], 6));
    }
  },
  scorch_face: t => {
    t.noise('#e08a20', 8); t.speckle('#f0a838', 0.15, 8);
    for (const x of [3, 11]) { rect(t, x, 6, x + 1, 7, [52, 20, 10]); }
    for (let x = 3; x <= 12; x++) if (x < 6 || x > 9) t.set(x, 5, [176, 80, 20]);
    for (let x = 6; x <= 9; x++) t.set(x, 11, [150, 60, 16]);
  },
  player_skin: t => t.noise('#c99a76', 4),
  player_face: t => {
    t.noise('#c99a76', 4);
    paint(t, [
      'hhhhhhhhhhhhhhhh',
      'hhhhhhhhhhhhhhhh',
      'hhhhhhhhhhhhhhhh',
      'hhh.hhhh.hhh.hhh',
      'h...h.......h..h',
      'h..............h',
      '...bb.....bb....',
      '...wp.....pw....',
      '...wp.....pw....',
      '................',
      '.......ss.......',
      '................',
      '......mmmm......',
      '................',
      '................',
      '................',
    ], { h: '#4a2e1c', b: '#3a2214', w: '#f0f0ee', p: '#36507a', s: '#b0805e', m: '#9a5a4a' }, 4);
  },
  player_hair: t => {
    t.noise('#4a2e1c', 6);
    for (let x = 0; x < T; x++) if (t.rnd() < 0.5) {
      const y0 = Math.floor(t.rnd() * 16), len = 2 + Math.floor(t.rnd() * 5), c = t.rnd() < 0.5 ? '#3a2214' : '#5c3a24';
      for (let y = y0; y < y0 + len; y++) t.set(x, y % 16, jit(t, c, 4));
    }
  },
  player_shirt: t => { t.noise('#2a8a86', 6); t.speckle('#227470', 0.12, 6); },
  player_pants: t => { t.noise('#283a6a', 6); t.speckle('#1f2e58', 0.12, 6); },
};

// ---------------------------------------------------------------- item icons
function emptyGrid() { return Array.from({ length: 16 }, () => Array(16).fill('.')); }
function addOutline(g, skip = '') {
  const out = [];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (g[y][x] !== '.') continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx > 15 || yy > 15) continue;
      const c = g[yy][xx];
      if (c !== '.' && c !== 'o' && !skip.includes(c)) { out.push([x, y]); break; }
    }
  }
  for (const [x, y] of out) g[y][x] = 'o';
}
// Build from rows (padded to 16); adds an 'o' outline.
function R(rows, colors, skip = '') {
  const g = emptyGrid();
  rows.forEach((r, y) => { for (let x = 0; x < 16 && x < r.length; x++) g[y][x] = r[x]; });
  addOutline(g, skip);
  return { art: g.map(r => r.join('')), colors };
}
// Build procedurally with P(x, y, ch); adds an 'o' outline.
function G(fn, colors, skip = '') {
  const g = emptyGrid();
  const P = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < 16 && y < 16) g[y][x] = c; };
  fn(P, g);
  addOutline(g, skip);
  return { art: g.map(r => r.join('')), colors };
}
function orb(cx, cy, r) {
  return P => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (Math.hypot(dx, dy) > r) continue;
      const s = dx + dy;
      let c = s < -r * 0.55 ? 'l' : s > r * 0.6 ? 'd' : 'm';
      if (Math.hypot(dx + r * 0.42, dy + r * 0.42) < r * 0.28) c = 'w';
      P(x, y, c);
    }
  };
}

const BUCKET = (inner) => [
  '................',
  '.....oooooo.....',
  '....o......o....',
  '...oooooooooo...',
  '..ollllllllllo..',
  inner,
  '..ollllllllllo..',
  '..omllmmmmmmdo..',
  '...omlmmmmmdo...',
  '...omlmmmmmdo...',
  '...omlmmmmmdo...',
  '....omlmmmdo....',
  '....omlmmmdo....',
  '....oooooooo....',
  '................',
  '................',
];
const BUCKET_C = { o: '#26262a', l: '#e4e6ea', m: '#b4b7bd', d: '#62656c' };

const PILE = [
  '................',
  '................',
  '................',
  '................',
  '.........x......',
  '....x.......x...',
  '.......ll.......',
  '......lmml......',
  '.....lmmmml.....',
  '....lmmlmmmd....',
  '...lmmmmmlmmd...',
  '..lmmlmmmmmmmd..',
  '..mmmmmmmdmmmd..',
  '...dddmddddddd..',
  '................',
  '................',
];
const pile = (m, l, d, o) => R(PILE, { m, l, d, o, x: l }, 'x');

const DRUMSTICK = [
  '................',
  '................',
  '...mmmm.........',
  '..mllmmmm.......',
  '.mlmmmmmmm......',
  '.mlmmmmmmmd.....',
  '.mmmmmmmmmd.....',
  '.mmmmmmmmdd.....',
  '..mmmmmmdd......',
  '...dmmmdd.......',
  '.....dddb.......',
  '........bb......',
  '.........bbbb...',
  '.........bbbb...',
  '..........b.b...',
  '................',
];
const CHOP = [
  '................',
  '................',
  '................',
  '.....ffff.......',
  '...ffmmmmff.....',
  '..fmmmlmmmmf....',
  '..fmmlmmmmmmf...',
  '..fmmmmmmmmmf...',
  '..fmmmmmmmmmf...',
  '...fmmmmmmmmf...',
  '....ffmmmmmf.bb.',
  '......fffffbbbb.',
  '............bb..',
  '................',
  '................',
  '................',
];

function bowlFn(stew) {
  return P => {
    for (let x = 2; x <= 13; x++) P(x, 7, 'l');
    P(2, 8, 'l'); P(13, 8, 'l');
    for (let x = 3; x <= 12; x++) P(x, 8, stew ? ((x * 7) % 5 === 0 ? 'r' : (x * 3) % 7 === 0 ? 'b' : 's') : 'k');
    if (stew) for (let x = 4; x <= 11; x++) P(x, 7, x % 3 === 0 ? 'b' : 's');
    for (let x = 2; x <= 13; x++) P(x, 9, x === 13 ? 'd' : 'm');
    for (let x = 3; x <= 12; x++) P(x, 10, x === 12 ? 'd' : 'm');
    for (let x = 4; x <= 11; x++) P(x, 11, x === 11 ? 'd' : 'm');
    for (let x = 6; x <= 9; x++) P(x, 12, 'd');
  };
}
const BOWL_C = { l: '#c09060', m: '#9a6e3e', d: '#6a4826', k: '#4a3218', o: '#2a1a0a' };

function doorIcon(iron) {
  return P => {
    for (let y = 1; y <= 14; y++) for (let x = 4; x <= 11; x++) P(x, y, x === 4 ? 'l' : x === 11 ? 'd' : 'm');
    if (!iron) for (let y = 1; y <= 14; y++) { P(7, y, 'd'); }
    if (iron) { for (let y = 3; y <= 6; y++) { P(5, y, 'g'); P(6, y, 'g'); P(9, y, 'g'); P(10, y, 'g'); } }
    else { for (let y = 3; y <= 5; y++) { P(5, y, 'g'); P(6, y, 'g'); P(8, y, 'g'); P(9, y, 'g'); P(10, y, 'g'); } P(5, 3, 'w'); P(8, 3, 'w'); }
    P(10, 9, 'k'); P(10, 10, 'k');
    if (iron) { P(5, 12, 'w'); P(10, 12, 'w'); }
  };
}

export const ITEM_ART = {
  bucket: R(BUCKET('..olddddddddlo..'), BUCKET_C),
  water_bucket: R(BUCKET('..olwwbwwwwwlo..'), { ...BUCKET_C, w: '#3a6ad8', b: '#9ac0f6' }),
  lava_bucket: R(BUCKET('..olrryrrrrrlo..'), { ...BUCKET_C, r: '#e8561a', y: '#ffc040' }),
  flint: R([
    '................',
    '................',
    '......oo........',
    '.....oddo.......',
    '....odmmdo......',
    '....omllmdo.....',
    '...omlmmmmdo....',
    '...omlmmmmmdo...',
    '..omlmmmmmmmo...',
    '..ommmmmmmmdo...',
    '..odmmmmmmdo....',
    '...oddmmmddo....',
    '....ooddddo.....',
    '......oooo......',
    '................',
    '................',
  ], { o: '#141416', d: '#2c2c32', m: '#4a4a52', l: '#7a7a86' }),
  flint_and_steel: R([
    '................',
    '.........ooooo..',
    '........ollllmo.',
    '........olo..omo',
    '........omo..omo',
    '........omo..omo',
    '........oldoodmo',
    '.....y...oddddo.',
    '..oo......oooo..',
    '.offo...........',
    'ofggfo..........',
    'ogkkgfo.........',
    'ogkgggfo........',
    '.oggggfo........',
    '..oooooo........',
    '................',
  ], { o: '#1c1c20', l: '#e8eaee', m: '#a8abb2', d: '#5a5d64', f: '#2e2e34', g: '#55555e', k: '#8a8a96', y: '#ffc040' }, 'y'),
  seeds: G(P => {
    for (const [x, y] of [[5, 3], [11, 5], [2, 9], [8, 9], [5, 13], [12, 11]]) { P(x, y, 'y'); P(x + 1, y, 'g'); P(x, y + 1, 'g'); P(x + 1, y + 1, 'd'); }
  }, { y: '#c8d870', g: '#86a840', d: '#5a7a26', o: '#26340e' }),
  wheat: R([
    '................',
    '..yy...yy...yy..',
    '..yg...gy...yg..',
    '..gy...yg...gy..',
    '..yg...gy...yg..',
    '...s...ss...s...',
    '...s...ss...s...',
    '....s..ss..s....',
    '.....s.ss.s.....',
    '.....bbbbbb.....',
    '.....s.ss.s.....',
    '....s..ss..s....',
    '...s...ss...s...',
    '................',
    '................',
    '................',
  ], { y: '#eed070', g: '#c8a040', s: '#a8903a', b: '#7a3a1a', o: '#4a3410' }),
  bread: R([
    '................',
    '................',
    '................',
    '................',
    '................',
    '....llllllll....',
    '...llsllsllsl...',
    '..llsllsllsllc..',
    '..cccccccccccc..',
    '..cccccccccccd..',
    '...cccccccccd...',
    '....dddddddd....',
    '................',
    '................',
    '................',
    '................',
  ], { l: '#e0a858', s: '#f4d898', c: '#c07a30', d: '#7a4418', o: '#3a1e08' }),
  shears: G(P => {
    for (let i = 0; i <= 5; i++) { P(3 + i, 2 + i, 'l'); P(4 + i, 2 + i, 'm'); P(12 - i, 2 + i, 'l'); P(11 - i, 2 + i, 'm'); }
    P(7, 7, 'k'); P(8, 7, 'k');
    P(6, 8, 'h'); P(5, 9, 'h'); P(9, 8, 'h'); P(10, 9, 'h');
    for (const cx of [4, 11]) for (let y = 9; y <= 14; y++) for (let x = cx - 3; x <= cx + 3; x++) {
      const d = Math.hypot(x - cx, y - 11.5);
      if (d > 1.2 && d < 2.5) P(x, y, 'h');
    }
  }, { l: '#eceef2', m: '#a4a8b0', k: '#4a4c52', h: '#2a8a86', o: '#16181c' }),
  bow: G(P => {
    const arc = [[12, 1], [11, 1], [10, 1], [9, 1], [8, 2], [7, 2], [6, 3], [5, 3], [4, 4], [3, 5], [3, 6], [2, 7], [2, 8], [1, 9], [1, 10], [1, 11], [1, 12]];
    for (const [x, y] of arc) P(x + 1, y + 1, 'l');
    for (const [x, y] of arc) P(x, y, 'w');
    for (const [x, y] of [[5, 3], [4, 4], [3, 5], [5, 4], [4, 5]]) P(x, y, 'g');
    for (let i = 0; i <= 11; i++) P(2 + i, 13 - i, 's');
  }, { w: '#7a5230', l: '#a87a48', g: '#4a6a8a', s: '#e8e8e0', o: '#24160a' }),
  arrow: G(P => {
    for (let i = 0; i <= 8; i++) P(3 + i, 12 - i, 'h');
    for (const [x, y] of [[11, 2], [12, 2], [13, 2], [12, 3], [13, 3], [13, 4]]) P(x, y, 'm');
    P(12, 3, 'l'); P(13, 2, 'l');
    for (const [x, y] of [[3, 10], [2, 11], [5, 12], [4, 13]]) P(x, y, 'f');
    P(2, 13, 'h');
  }, { h: '#9a7448', m: '#7e8088', l: '#d4d6dc', f: '#f2f0ea', o: '#1e1e22' }),
  string: G(P => {
    for (let x = 2; x <= 13; x++) P(x, 8 + 2.6 * Math.sin(x * 0.9), 's');
    for (let x = 2; x <= 13; x++) { const y0 = Math.round(8 + 2.6 * Math.sin(x * 0.9)), y1 = Math.round(8 + 2.6 * Math.sin((x + 1) * 0.9)); if (x < 13) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) P(x, y, 's'); }
  }, { s: '#ecece8', o: '#4a4a50' }),
  feather: G(P => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const along = ((x - 3) - (y - 13)) / Math.SQRT2, perp = ((x - 3) + (y - 13)) / Math.SQRT2;
      const L = 10 * Math.SQRT2;
      if (along < -0.3 || along > L + 0.3) continue;
      if (Math.abs(perp) < 0.5) { P(x, y, 'q'); continue; }
      if (along < 3) continue;
      const hw = 2.4 * Math.sin(Math.PI * (along - 2.5) / (L - 2));
      if (Math.abs(perp) <= hw) P(x, y, perp < 0 ? 'w' : 'g');
    }
  }, { w: '#f6f4ee', g: '#cfcac0', q: '#8a7a60', o: '#3a3530' }),
  bone: G(P => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const px = x + 0.5, py = y + 0.5;
      const along = ((px - 4) - (py - 12)) / Math.SQRT2, perp = ((px - 4) + (py - 12)) / Math.SQRT2;
      const L = 8 * Math.SQRT2;
      let hit = along >= 0 && along <= L && Math.abs(perp) <= 1.0;
      for (const [ex, ey] of [[4, 12], [12, 4]]) for (const s of [-1, 1]) {
        if (Math.hypot(px - (ex + s * 0.95), py - (ey + s * 0.95)) <= 1.5) hit = true;
      }
      if (hit) P(x, y, perp < -0.3 ? 'l' : perp > 0.9 ? 'd' : 'b');
    }
  }, { l: '#fbf8ee', b: '#e0dac8', d: '#b0a892', o: '#4a4436' }),
  bonemeal: pile('#ecebe2', '#ffffff', '#bdb8a8', '#5a5648'),
  gunpowder: pile('#5a5a5e', '#82828a', '#38383c', '#141416'),
  leather: R([
    '................',
    '................',
    '..mm........mm..',
    '..mmmmmmmmmmmm..',
    '...mlmmmmmmmm...',
    '...mmmmmmmmdm...',
    '..mmmmmlmmmmmm..',
    '..mmmmmmmmmmdm..',
    '...mmmmmmmmmm...',
    '...mmlmmmmmdm...',
    '..mmmmmmmmmmmm..',
    '..mdmmmmmmmmdm..',
    '..mm........mm..',
    '................',
    '................',
    '................',
  ], { m: '#9a5a2e', l: '#c07a44', d: '#6a3a1a', o: '#341a0a' }),
  raw_chicken: R(DRUMSTICK, { m: '#f0c4b0', l: '#fae0d4', d: '#c89480', b: '#f4efe2', o: '#5a3a30' }),
  cooked_chicken: R(DRUMSTICK, { m: '#c07838', l: '#e0a060', d: '#7a4418', b: '#f0e8d8', o: '#3a200c' }),
  raw_mutton: R(CHOP, { m: '#d0464a', l: '#ea7a7a', f: '#f2dcd0', b: '#f4efe2', o: '#4a1414' }),
  cooked_mutton: R(CHOP, { m: '#8a4a24', l: '#b06a3a', f: '#c89a6a', b: '#f0e8d8', o: '#2e160a' }),
  egg: R([
    '................',
    '................',
    '................',
    '......mmmm......',
    '.....mllmmm.....',
    '....mllmmmmm....',
    '....mlmmmmmm....',
    '...mmmmmmmsmm...',
    '...mmmmmmmmmm...',
    '...msmmmmmmmd...',
    '...mmmmmmmmmd...',
    '....mmmmmsmd....',
    '....dmmmmmdd....',
    '.....dddddd.....',
    '................',
    '................',
  ], { m: '#efe2c4', l: '#fff8e8', d: '#c8b48c', s: '#b89a6a', o: '#5a4a30' }),
  sugar: pile('#f4f4f8', '#ffffff', '#c4c8d6', '#5e6270'),
  paper: G(P => {
    for (let y = 2; y <= 13; y++) for (let x = 3; x <= 12; x++) P(x, y, x === 12 || y === 13 ? 's' : 'w');
    for (const y of [5, 7, 9, 11]) for (let x = 5; x <= 10; x++) P(x, y, 'g');
    P(12, 2, '.'); P(11, 2, 's'); P(12, 3, 's');
  }, { w: '#f4f0e4', s: '#d4ccb6', g: '#b8b09c', o: '#6a6250' }),
  book: G(P => {
    for (let y = 2; y <= 13; y++) for (let x = 3; x <= 12; x++) P(x, y, x <= 4 ? 'k' : 'c');
    for (let y = 3; y <= 13; y++) P(12, y, 'p');
    for (let x = 5; x <= 12; x++) P(x, 13, 'p');
    for (let x = 6; x <= 10; x++) { P(x, 4, 'g'); P(x, 7, 'g'); }
    P(6, 5, 'g'); P(6, 6, 'g'); P(10, 5, 'g'); P(10, 6, 'g');
    P(3, 4, 'g'); P(4, 4, 'g'); P(3, 11, 'g'); P(4, 11, 'g');
  }, { c: '#3a6a5a', k: '#24483c', p: '#efe8d4', g: '#e0b848', o: '#14241e' }),
  redstone: pile('#c41c1c', '#ff5a4a', '#7a0c0c', '#2a0404'),
  lapis: R([
    '................',
    '................',
    '................',
    '......mmm.......',
    '....mmlmmmm.....',
    '...mllmmmmmd....',
    '...mlmmmlmmmd...',
    '..mmmmmmmmmmd...',
    '..mmmlmmmmmmd...',
    '..mmmmmmmmlmd...',
    '...mmmmmmmmd....',
    '....dmmmmdd.....',
    '.....dddd.......',
    '................',
    '................',
    '................',
  ], { m: '#2a4cb0', l: '#7a9cf0', d: '#16307a', o: '#0a1438' }),
  emerald: R([
    '................',
    '................',
    '......llmm......',
    '.....llmmmm.....',
    '....llmmmmmm....',
    '....lmmmmmmd....',
    '....lmmwlmmd....',
    '....lmmllmmd....',
    '....lmmmmmmd....',
    '....lmmmmmmd....',
    '....mmmmmmdd....',
    '.....mmmmdd.....',
    '......mmdd......',
    '................',
    '................',
    '................',
  ], { l: '#8af0aa', m: '#2cba5c', d: '#137a38', w: '#e8fff0', o: '#06341a' }),
  quartz: R([
    '................',
    '..........l.....',
    '.........lm.....',
    '....l...llm.....',
    '...lm...lmmd....',
    '...lmm..lmmd....',
    '..llmmd.lmmd....',
    '..lmmmd.lmmmd...',
    '..lmmmd.lmmmd...',
    '..lmmmdllmmmd...',
    '..lmmmmlmmmmd...',
    '...mmmmmmmmd....',
    '....dddddddd....',
    '................',
    '................',
    '................',
  ], { l: '#ffffff', m: '#e6e0d6', d: '#b8ae9e', o: '#4a443a' }),
  glowstone_dust: pile('#f0c848', '#fff09a', '#b88a20', '#4a3408'),
  clay_ball: G(orb(8, 8.5, 5.2), { m: '#9aa2b4', l: '#c0c8d6', d: '#6e7688', w: '#e4e8f0', o: '#3a3e4a' }),
  brick: G(P => {
    for (let r = 0; r <= 2; r++) for (let x = 5 - r; x <= 14 - r; x++) P(x, 4 + r, 'l');
    for (let y = 7; y <= 11; y++) for (let x = 2; x <= 11; x++) P(x, y, (x * 5 + y * 3) % 7 === 0 ? 's' : 'm');
    for (let k = 0; k <= 2; k++) for (let y = 7 - k; y <= 11 - k; y++) P(12 + k, y, 'd');
  }, { l: '#d4785a', m: '#b0523a', s: '#c46448', d: '#7c3424', o: '#3a160e' }),
  golden_apple: R([
    '................',
    '.......s.....x..',
    '.......s.gg.....',
    '....mm.sggg.....',
    '...mmmmmmmmm....',
    '..mlmmmmmmmmm...',
    '..llmmmmmmmmd...',
    '..lmmmmmmmmmd...',
    '..mmmmmmmmmmd...',
    '..mmmmmmmmmdd..x',
    '...mmmmmmmmd....',
    '....mmdmmmd.....',
    '.....dd.dd......',
    '................',
    '................',
    '................',
  ], { m: '#f0c43a', l: '#fff0a0', d: '#b08410', s: '#6a4a1a', g: '#d8b030', x: '#fffbe0', o: '#4a3206' }, 'x'),
  mushroom_stew: G(bowlFn(true), { ...BOWL_C, s: '#a8784a', b: '#6a4a2e', r: '#c8402e' }),
  bowl: G(bowlFn(false), BOWL_C),
  wooden_door: G(doorIcon(false), { l: '#c09060', m: '#9c6c3a', d: '#5e3e1c', g: '#9ec4d2', w: '#e0f0f6', k: '#2a2a2e', o: '#24160a' }),
  iron_door: G(doorIcon(true), { l: '#eceef2', m: '#bcbec4', d: '#7a7c84', g: '#3a4250', w: '#f4f6f8', k: '#4a4c52', o: '#1e2024' }),
  bed: G(P => {
    for (let y = 3; y <= 12; y++) { P(1, y, 'h'); P(2, y, 'H'); }
    for (let y = 6; y <= 8; y++) { for (let x = 3; x <= 5; x++) P(x, y, 'w'); for (let x = 6; x <= 14; x++) P(x, y, y === 6 ? 'R' : 'r'); }
    for (let x = 3; x <= 14; x++) { P(x, 9, 'h'); P(x, 10, 'H'); }
    for (let y = 11; y <= 12; y++) { P(13, y, 'H'); P(14, y, 'H'); }
  }, { w: '#f4f0e8', r: '#a8242c', R: '#d0484c', h: '#9a6a3a', H: '#5e3a1c', o: '#24120a' }),
  sugar_cane: G(P => {
    for (const [x, top, off] of [[4, 3, 0], [9, 1, 2]]) for (let y = top; y <= 14; y++) {
      const j = (y + off) % 4 === 0;
      P(x, y, j ? 'j' : 's'); P(x + 1, y, j ? 'j' : 'd');
    }
    P(3, 7, 'g'); P(2, 6, 'g'); P(11, 5, 'g'); P(12, 4, 'g'); P(8, 10, 'g'); P(7, 9, 'g');
  }, { s: '#a0d070', d: '#6aa040', j: '#d8f0a8', g: '#5a9a30', o: '#1e3a12' }),
  fence: G(P => {
    for (const x of [3, 11]) for (let y = 1; y <= 14; y++) { P(x, y, 'l'); P(x + 1, y, 'h'); }
    for (const y of [4, 10]) for (let x = 5; x <= 10; x++) { P(x, y, 'h'); P(x, y + 1, 'd'); }
  }, { l: '#c09060', h: '#9a6e3e', d: '#6e4c28', o: '#2e1e0e' }),
  glass_pane: G(P => {
    for (let y = 2; y <= 13; y++) for (let x = 2; x <= 13; x++) P(x, y, x === 2 || x === 13 || y === 2 || y === 13 ? 'f' : 'g');
    for (let i = 0; i < 4; i++) P(4 + i, 7 - i, 'w');
    for (let i = 0; i < 3; i++) P(8 + i, 11 - i, 'w');
  }, { f: '#dcf0f6', g: '#a2ccdc', w: '#f6fdff', o: '#3e5e6c' }),
  lever: G(P => {
    for (let y = 11; y <= 13; y++) for (let x = 3; x <= 12; x++) P(x, y, y === 13 ? 'k' : 'c');
    P(5, 11, 'k'); P(9, 12, 'k');
    for (let i = 0; i <= 7; i++) P(6 + Math.round(i * 0.5), 10 - i, i >= 6 ? 'l' : 'h');
    for (let i = 0; i <= 7; i++) P(7 + Math.round(i * 0.5), 10 - i, i >= 6 ? 'l' : 'h');
  }, { c: '#8a8a8e', k: '#5a5a5e', h: '#9a6e3e', l: '#d0a070', o: '#1e1e20' }),
  xp_orb: G(P => {
    orb(8, 8, 4.6)(P);
    P(2, 3, 'x'); P(13, 2, 'x'); P(12, 13, 'x'); P(3, 12, 'x');
  }, { m: '#a6e040', l: '#e0ff80', d: '#5a9a18', w: '#ffffd0', x: '#e8ff90', o: '#2a4a08' }, 'x'),
  fireball: G(P => {
    orb(8, 8.5, 5)(P);
    for (const [x, y] of [[5, 2], [8, 1], [11, 2], [3, 4]]) P(x, y, 'l');
  }, { m: '#f06a1a', l: '#ffb040', d: '#b02810', w: '#fff0a0', o: '#4a0e04' }),
};

// ---------------------------------------------------------------- tool / armour masks
export const EXTRA_TOOL_ART = {
  hoe: [
    '................',
    '................',
    '....dmmmmmmmd...',
    '....mlllllldhh..',
    '....md.....hh...',
    '.....d....hh....',
    '.........hh.....',
    '........hh......',
    '.......hh.......',
    '......hh........',
    '.....hh.........',
    '....hh..........',
    '...hh...........',
    '..hh............',
    '................',
    '................',
  ],
};

export const ARMOR_ART = {
  helmet: [
    '................',
    '................',
    '................',
    '................',
    '....dddddddd....',
    '...dllllllmmd...',
    '..dlmmmmmmmmmd..',
    '..dlmmmlmmmmmd..',
    '..dmmddddddmmd..',
    '..dmd......dmd..',
    '..dmd......dmd..',
    '..ddd......ddd..',
    '................',
    '................',
    '................',
    '................',
  ],
  chest: [
    '................',
    '................',
    '..ddd......ddd..',
    '.dlmmd....dmmld.',
    '.dlmmmddddmmmld.',
    '.dlmmmmmmmmmmld.',
    '.dddmmmllmmmddd.',
    '...dlmmllmmmd...',
    '...dlmmmmmmmd...',
    '...dlmmmmmmmd...',
    '...dlmmmmmmmd...',
    '...dlmmmmmmmd...',
    '...dlmmmmmmmd...',
    '...dddddddddd...',
    '................',
    '................',
  ],
  legs: [
    '................',
    '................',
    '...dddddddddd...',
    '...dllllllmmd...',
    '...dmmmmmmmmd...',
    '...dmmmddmmmd...',
    '...dlmmddlmmd...',
    '...dlmd..dlmd...',
    '...dlmd..dlmd...',
    '...dlmd..dlmd...',
    '...dlmd..dlmd...',
    '...dlmd..dlmd...',
    '...dlmd..dlmd...',
    '...dddd..dddd...',
    '................',
    '................',
  ],
  boots: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '...ddd....ddd...',
    '...dld....dld...',
    '...dmd....dmd...',
    '...dmd....dmd...',
    '..ddmd....dmdd..',
    '.dlmmd....dmmld.',
    '.dmmmd....dmmmd.',
    '.ddddd....ddddd.',
    '................',
    '................',
  ],
};
