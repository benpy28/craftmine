// Procedurally drawn texture atlas (16px tiles) and item icon atlas (32px icons).
import { mulberry32 } from './noise.js';
import { BLOCKS, ITEMS, TIERS } from './blocks.js';

export const TILE = {};
const TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'cobble', 'planks', 'log_side', 'log_top', 'leaves',
  'sand', 'gravel', 'water', 'glass', 'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore', 'bedrock',
  'snow_top', 'snow_side', 'cactus_side', 'cactus_top', 'torch', 'table_top', 'table_side', 'table_front',
  'furnace_front', 'furnace_front_on', 'furnace_side', 'furnace_top', 'chest_front', 'chest_side', 'chest_top',
  'tall_grass', 'flower_red', 'flower_yellow', 'sandstone_side', 'sandstone_top', 'sapling', 'stone_bricks',
  'pine_log_side', 'pine_log_top', 'pine_leaves', 'pine_planks', 'ice',
  'crack0', 'crack1', 'crack2', 'crack3', 'crack4', 'crack5', 'crack6', 'crack7', 'crack8', 'crack9',
  'sun', 'moon', 'boar_skin', 'boar_face', 'boar_snout', 'sham_skin', 'sham_face', 'sham_shirt', 'sham_pants',
  'white', 'cloud',
];
TILE_NAMES.forEach((n, i) => { TILE[n] = i; });

export const ATLAS_TILES = 16; // tiles per row
const T = 16;

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }

class Tile {
  constructor(seed) {
    this.px = new Uint8ClampedArray(T * T * 4);
    this.rnd = mulberry32(seed);
  }
  set(x, y, rgb, a = 255) {
    if (x < 0 || y < 0 || x >= T || y >= T) return;
    const i = (y * T + x) * 4;
    this.px[i] = clamp(rgb[0]); this.px[i + 1] = clamp(rgb[1]); this.px[i + 2] = clamp(rgb[2]); this.px[i + 3] = a;
  }
  get(x, y) { const i = (y * T + x) * 4; return [this.px[i], this.px[i + 1], this.px[i + 2], this.px[i + 3]]; }
  noise(base, amt, alpha = 255) {
    const c = hex(base);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = (this.rnd() - 0.5) * 2 * amt;
      this.set(x, y, [c[0] + d, c[1] + d, c[2] + d], alpha);
    }
  }
  speckle(color, chance, amt = 15) {
    const c = hex(color);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (this.rnd() < chance) { const d = (this.rnd() - 0.5) * amt; this.set(x, y, [c[0] + d, c[1] + d, c[2] + d]); }
    }
  }
  shade(x, y, f) {
    const p = this.get(x, y);
    this.set(x, y, [p[0] * f, p[1] * f, p[2] * f], p[3]);
  }
  clear() { this.px.fill(0); }
  // Voronoi-like cells: returns cell id per pixel
  cells(n) {
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([this.rnd() * T, this.rnd() * T]);
    const id = new Int32Array(T * T), edge = new Uint8Array(T * T);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      let b = 1e9, b2 = 1e9, bi = 0;
      for (let i = 0; i < n; i++) {
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          const dx = x + 0.5 - (pts[i][0] + ox * T), dy = y + 0.5 - (pts[i][1] + oy * T);
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < b) { b2 = b; b = d; bi = i; } else if (d < b2) b2 = d;
        }
      }
      id[y * T + x] = bi;
      edge[y * T + x] = (b2 - b) < 1.1 ? 1 : 0;
    }
    return { id, edge };
  }
}

function ore(t, color, color2) {
  t.noise('#7d7d80', 10);
  const c = hex(color), c2 = hex(color2);
  const clusters = 3 + Math.floor(t.rnd() * 2);
  for (let k = 0; k < clusters; k++) {
    const cx = 2 + Math.floor(t.rnd() * 12), cy = 2 + Math.floor(t.rnd() * 12);
    for (let j = 0; j < 5; j++) {
      const x = cx + Math.floor(t.rnd() * 3) - 1, y = cy + Math.floor(t.rnd() * 3) - 1;
      t.set(x, y, t.rnd() < 0.6 ? c : c2);
      if (t.rnd() < 0.4) t.set(x + 1, y, c2);
    }
  }
}

function planks(t, base, line) {
  t.noise(base, 8);
  const l = hex(line);
  for (let y = 0; y < T; y++) {
    if (y % 4 === 3) for (let x = 0; x < T; x++) t.set(x, y, l);
  }
  for (let r = 0; r < 4; r++) {
    const off = (r * 7 + 3) % 16;
    t.set(off, r * 4, l); t.set(off, r * 4 + 1, l); t.set(off, r * 4 + 2, l);
    for (let k = 0; k < 3; k++) { const x = Math.floor(t.rnd() * 16); t.shade(x, r * 4 + 1, 0.85); }
  }
}

function bark(t, base, dark) {
  t.noise(base, 10);
  const d = hex(dark);
  for (let x = 0; x < T; x++) {
    if (t.rnd() < 0.35) {
      const y0 = Math.floor(t.rnd() * 16), len = 3 + Math.floor(t.rnd() * 8);
      for (let y = y0; y < y0 + len; y++) t.set(x, y % 16, d);
    }
  }
}

function rings(t, outer, inner, ring) {
  t.noise(inner, 8);
  const o = hex(outer), r = hex(ring);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const dx = x - 7.5, dy = y - 7.5, d = Math.max(Math.abs(dx), Math.abs(dy));
    if (d > 6.6) t.set(x, y, o);
    else if (Math.round(d) % 2 === 0 && d > 1) t.set(x, y, r);
  }
}

function leaves(t, base, holes) {
  t.noise(base, 25);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (t.rnd() < holes) t.set(x, y, [0, 0, 0], 0);
    else if (t.rnd() < 0.2) t.shade(x, y, 0.75);
  }
}

function dirt(t) {
  t.noise('#86603e', 14);
  t.speckle('#6b4a2e', 0.15); t.speckle('#9c7550', 0.08);
}

function capSide(t, top, depthMin, depthMax) {
  const c = hex(top);
  for (let x = 0; x < T; x++) {
    const d = depthMin + Math.floor(t.rnd() * (depthMax - depthMin + 1));
    for (let y = 0; y < d; y++) { const v = (t.rnd() - 0.5) * 24; t.set(x, y, [c[0] + v, c[1] + v, c[2] + v]); }
  }
}

function bricks(t, base, mortar, rowH) {
  t.noise(base, 10);
  const m = hex(mortar);
  for (let y = 0; y < T; y++) {
    const row = Math.floor(y / rowH);
    const off = (row % 2) * 4;
    for (let x = 0; x < T; x++) {
      if (y % rowH === rowH - 1 || (x + off) % 8 === 7) t.set(x, y, m);
    }
  }
}

function plant(t, fn) { t.clear(); fn(); }

const DRAW = {
  grass_top: t => { t.noise('#5e9e3a', 18); t.speckle('#4c8a2e', 0.2); t.speckle('#73b44a', 0.1); },
  grass_side: t => { dirt(t); capSide(t, '#5e9e3a', 2, 5); },
  dirt,
  stone: t => {
    t.noise('#7d7d80', 9);
    for (let k = 0; k < 6; k++) {
      let x = Math.floor(t.rnd() * 16), y = Math.floor(t.rnd() * 16);
      for (let j = 0; j < 4; j++) { t.shade(x, y, 0.82); x += 1; if (t.rnd() < 0.4) y++; }
    }
  },
  cobble: t => {
    const { id, edge } = t.cells(9);
    const tones = []; for (let i = 0; i < 9; i++) tones.push(95 + t.rnd() * 50);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = y * T + x;
      if (edge[i]) t.set(x, y, [58, 58, 60]);
      else { const v = tones[id[i]] + (t.rnd() - 0.5) * 14; t.set(x, y, [v, v, v + 2]); }
    }
  },
  planks: t => planks(t, '#a8834f', '#7a5c34'),
  pine_planks: t => planks(t, '#7a5636', '#553a22'),
  log_side: t => bark(t, '#6b5033', '#4d3822'),
  log_top: t => rings(t, '#5e452b', '#b89462', '#977649'),
  pine_log_side: t => bark(t, '#4a3523', '#2f2116'),
  pine_log_top: t => rings(t, '#3e2c1c', '#a88158', '#86653f'),
  leaves: t => leaves(t, '#3f8a2a', 0.18),
  pine_leaves: t => leaves(t, '#2c5f36', 0.14),
  sand: t => { t.noise('#dccf96', 10); t.speckle('#c9b97f', 0.12); },
  gravel: t => {
    const { id, edge } = t.cells(12);
    const tones = []; for (let i = 0; i < 12; i++) tones.push([100 + t.rnd() * 50, 0]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = y * T + x, v = tones[id[i]][0];
      if (edge[i]) t.set(x, y, [80, 74, 70]); else t.set(x, y, [v, v - 6, v - 10]);
    }
  },
  water: t => {
    t.noise('#2f5fd0', 10);
    for (let k = 0; k < 7; k++) {
      const y = Math.floor(t.rnd() * 16), x0 = Math.floor(t.rnd() * 16);
      for (let j = 0; j < 5; j++) t.set((x0 + j) % 16, y, [90, 140, 240]);
    }
  },
  glass: t => {
    t.clear();
    const e = [210, 235, 240];
    for (let i = 0; i < T; i++) { t.set(i, 0, e); t.set(i, 15, e); t.set(0, i, e); t.set(15, i, e); }
    for (let i = 3; i < 8; i++) t.set(i, 11 - i, [240, 250, 255]);
    for (let i = 9; i < 12; i++) t.set(i, 21 - i, [240, 250, 255]);
  },
  coal_ore: t => ore(t, '#1e1e1e', '#353535'),
  iron_ore: t => ore(t, '#d8a982', '#b98a68'),
  gold_ore: t => ore(t, '#f5d742', '#d2a821'),
  diamond_ore: t => ore(t, '#6ff0e6', '#3cc8c0'),
  bedrock: t => { t.noise('#3a3a3a', 30); t.speckle('#111111', 0.25); t.speckle('#777777', 0.12); },
  snow_top: t => { t.noise('#f2f6fa', 6); t.speckle('#dfe8f0', 0.15); },
  snow_side: t => { dirt(t); capSide(t, '#f0f4f8', 3, 5); },
  cactus_side: t => {
    t.noise('#3f8f3a', 10);
    for (let y = 0; y < T; y++) for (const x of [0, 5, 10, 15]) t.shade(x, y, 0.7);
    for (let k = 0; k < 10; k++) t.set(Math.floor(t.rnd() * 16), Math.floor(t.rnd() * 16), [230, 230, 200]);
  },
  cactus_top: t => rings(t, '#2f7a2b', '#5aa850', '#478f3f'),
  torch: t => plant(t, () => {
    for (let y = 6; y < 16; y++) { t.set(7, y, [120, 86, 50]); t.set(8, y, [95, 66, 38]); }
    t.set(7, 5, [255, 220, 90]); t.set(8, 5, [255, 190, 60]);
    t.set(7, 4, [255, 245, 170]); t.set(8, 4, [255, 230, 120]);
    t.set(7, 3, [255, 160, 40]);
  }),
  table_top: t => { planks(t, '#a8834f', '#7a5c34'); for (let i = 0; i < 16; i++) { t.set(i, 0, [80, 58, 32]); t.set(i, 15, [80, 58, 32]); t.set(0, i, [80, 58, 32]); t.set(15, i, [80, 58, 32]); t.set(8, i, [90, 66, 38]); t.set(i, 8, [90, 66, 38]); } },
  table_side: t => {
    planks(t, '#9a7647', '#6a4e2c');
    for (let i = 0; i < 16; i++) { t.set(i, 0, [70, 50, 28]); t.set(i, 1, [70, 50, 28]); }
    // saw
    for (let x = 3; x < 9; x++) t.set(x, 6, [180, 180, 185]);
    for (let x = 3; x < 9; x += 2) t.set(x, 7, [150, 150, 155]);
    t.set(9, 6, [90, 60, 30]); t.set(10, 6, [90, 60, 30]);
  },
  table_front: t => {
    planks(t, '#9a7647', '#6a4e2c');
    for (let i = 0; i < 16; i++) { t.set(i, 0, [70, 50, 28]); t.set(i, 1, [70, 50, 28]); }
    // hammer
    for (let y = 5; y < 13; y++) t.set(10, y, [110, 76, 40]);
    for (let x = 7; x < 14; x++) { t.set(x, 4, [150, 150, 158]); t.set(x, 5, [120, 120, 128]); }
  },
  furnace_side: t => { t.noise('#6f6f72', 10); for (let i = 0; i < 16; i++) { t.set(i, 0, [80, 80, 84]); t.set(i, 15, [50, 50, 52]); } },
  furnace_top: t => { t.noise('#76767a', 8); for (let i = 0; i < 16; i++) { t.set(i, 0, [55, 55, 58]); t.set(i, 15, [55, 55, 58]); t.set(0, i, [55, 55, 58]); t.set(15, i, [55, 55, 58]); } },
  furnace_front: t => {
    t.noise('#6f6f72', 10);
    for (let y = 8; y < 14; y++) for (let x = 4; x < 12; x++) t.set(x, y, [25, 22, 22]);
    for (let x = 3; x < 13; x++) { t.set(x, 7, [95, 95, 100]); t.set(x, 14, [95, 95, 100]); }
    for (let x = 4; x < 12; x++) t.set(x, 3, [45, 45, 48]);
  },
  furnace_front_on: t => {
    t.noise('#6f6f72', 10);
    for (let y = 8; y < 14; y++) for (let x = 4; x < 12; x++) {
      const r = t.rnd(); t.set(x, y, r < 0.4 ? [255, 200, 60] : r < 0.8 ? [240, 120, 30] : [180, 50, 20]);
    }
    for (let x = 3; x < 13; x++) { t.set(x, 7, [95, 95, 100]); t.set(x, 14, [95, 95, 100]); }
    for (let x = 4; x < 12; x++) t.set(x, 3, [45, 45, 48]);
  },
  chest_side: t => { planks(t, '#94642f', '#5e3d1a'); for (let i = 0; i < 16; i++) { t.set(0, i, [60, 38, 16]); t.set(15, i, [60, 38, 16]); t.set(i, 0, [60, 38, 16]); t.set(i, 15, [60, 38, 16]); t.set(i, 5, [60, 38, 16]); } },
  chest_front: t => {
    DRAW.chest_side(t);
    for (let y = 4; y < 8; y++) for (let x = 7; x < 9; x++) t.set(x, y, [200, 200, 210]);
    t.set(7, 7, [60, 60, 70]);
  },
  chest_top: t => { planks(t, '#94642f', '#5e3d1a'); for (let i = 0; i < 16; i++) { t.set(0, i, [60, 38, 16]); t.set(15, i, [60, 38, 16]); t.set(i, 0, [60, 38, 16]); t.set(i, 15, [60, 38, 16]); } },
  tall_grass: t => plant(t, () => {
    for (let k = 0; k < 9; k++) {
      let x = 1 + Math.floor(t.rnd() * 14); const h = 6 + Math.floor(t.rnd() * 9);
      const g = 120 + t.rnd() * 60;
      for (let y = 15; y > 15 - h; y--) { t.set(x, y, [g * 0.45, g, g * 0.3]); if (t.rnd() < 0.2) x += t.rnd() < 0.5 ? -1 : 1; }
    }
  }),
  flower_red: t => plant(t, () => {
    for (let y = 8; y < 16; y++) t.set(7, y, [50, 130, 40]);
    t.set(6, 12, [60, 150, 50]); t.set(8, 11, [60, 150, 50]);
    for (const [x, y] of [[7, 4], [6, 5], [8, 5], [7, 6], [6, 4], [8, 4], [6, 6], [8, 6], [7, 3], [5, 5], [9, 5]]) t.set(x, y, [210, 40, 35]);
    t.set(7, 5, [250, 200, 60]);
  }),
  flower_yellow: t => plant(t, () => {
    for (let y = 9; y < 16; y++) t.set(8, y, [50, 130, 40]);
    t.set(9, 13, [60, 150, 50]);
    for (const [x, y] of [[8, 6], [7, 7], [9, 7], [8, 8], [7, 6], [9, 6], [7, 8], [9, 8], [8, 5], [6, 7], [10, 7]]) t.set(x, y, [245, 215, 40]);
    t.set(8, 7, [140, 90, 30]);
  }),
  sandstone_side: t => { t.noise('#d4c48a', 7); for (let x = 0; x < 16; x++) { t.set(x, 3, [190, 172, 118]); t.set(x, 10, [190, 172, 118]); t.set(x, 15, [170, 152, 100]); } },
  sandstone_top: t => { t.noise('#dccf96', 6); },
  sapling: t => plant(t, () => {
    for (let y = 9; y < 16; y++) t.set(7, y, [100, 70, 40]);
    for (let k = 0; k < 30; k++) {
      const a = t.rnd() * Math.PI * 2, r = t.rnd() * 4.5;
      t.set(Math.round(7 + Math.cos(a) * r), Math.round(6 + Math.sin(a) * r * 0.8), [50 + t.rnd() * 30, 130 + t.rnd() * 40, 40]);
    }
  }),
  stone_bricks: t => bricks(t, '#7a7a7e', '#555558', 8),
  ice: t => { t.noise('#9cc4f2', 8); for (let k = 0; k < 4; k++) { const x = Math.floor(t.rnd() * 12); for (let j = 0; j < 4; j++) t.set(x + j, 3 + k * 3 + (j >> 1), [210, 230, 255]); } },
  sun: t => { t.clear(); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) t.set(x, y, [255, 245, 180]); for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) t.set(x, y, [255, 255, 225]); },
  moon: t => { t.clear(); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) t.set(x, y, [215, 220, 235]); t.set(5, 5, [170, 175, 190]); t.set(9, 8, [170, 175, 190]); t.set(10, 9, [170, 175, 190]); t.set(6, 10, [180, 185, 200]); },
  boar_skin: t => { t.noise('#8a5a44', 14); t.speckle('#6e4535', 0.2); },
  boar_face: t => {
    t.noise('#8a5a44', 10);
    t.set(3, 5, [20, 20, 20]); t.set(4, 5, [240, 240, 240]); t.set(12, 5, [20, 20, 20]); t.set(11, 5, [240, 240, 240]);
    for (let x = 1; x < 15; x++) t.set(x, 2, [70, 45, 35]);
  },
  boar_snout: t => { t.noise('#d99a86', 6); t.set(5, 8, [80, 40, 40]); t.set(10, 8, [80, 40, 40]); t.set(5, 9, [80, 40, 40]); t.set(10, 9, [80, 40, 40]); },
  sham_skin: t => { t.noise('#6f8a6a', 12); t.speckle('#56704f', 0.15); },
  sham_face: t => {
    t.noise('#6f8a6a', 10);
    for (const [x, y] of [[3, 6], [4, 6], [11, 6], [12, 6]]) t.set(x, y, [230, 60, 40]);
    for (let x = 5; x < 11; x++) t.set(x, 11, [40, 30, 30]);
  },
  sham_shirt: t => { t.noise('#5b3f6e', 10); t.speckle('#433052', 0.2); },
  sham_pants: t => { t.noise('#3a3a4a', 8); },
  white: t => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) t.set(x, y, [255, 255, 255]); },
  cloud: t => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) t.set(x, y, [255, 255, 255], 255); },
};

// Crack overlay stages
function drawCracks(tiles) {
  const r = mulberry32(99);
  const paths = [];
  for (let k = 0; k < 10; k++) {
    let x = 8, y = 8; const p = [];
    const dir = r() * Math.PI * 2;
    for (let j = 0; j < 8; j++) {
      x += Math.cos(dir + (r() - 0.5) * 1.6) * 1.2; y += Math.sin(dir + (r() - 0.5) * 1.6) * 1.2;
      p.push([Math.round(x), Math.round(y)]);
    }
    paths.push(p);
  }
  for (let s = 0; s < 10; s++) {
    const t = new Tile(1); t.clear();
    const n = s + 1;
    for (let k = 0; k < n; k++) {
      const len = Math.min(8, 2 + s);
      for (let j = 0; j < len; j++) { const [x, y] = paths[k][j]; t.set(x, y, [20, 20, 20], 200); }
    }
    tiles[TILE['crack' + s]] = t;
  }
}

let atlasCanvas = null;
const tileCache = [];

export function buildAtlas() {
  const size = T * ATLAS_TILES;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const tiles = [];
  TILE_NAMES.forEach((name, i) => {
    if (name.startsWith('crack')) return;
    const t = new Tile(1000 + i * 7919);
    DRAW[name](t);
    tiles[i] = t;
  });
  drawCracks(tiles);
  tiles.forEach((t, i) => {
    if (!t) return;
    const img = new ImageData(t.px, T, T);
    ctx.putImageData(img, (i % ATLAS_TILES) * T, Math.floor(i / ATLAS_TILES) * T);
    tileCache[i] = t;
  });
  atlasCanvas = c;
  return c;
}

export function tileUV(index) {
  return [(index % ATLAS_TILES) / ATLAS_TILES, Math.floor(index / ATLAS_TILES) / ATLAS_TILES];
}

export function blockTile(id, face, front = false) {
  // face: 0 top, 1 bottom, 2 side
  const b = BLOCKS[id];
  const tl = b.tiles;
  if (typeof tl === 'string') return TILE[tl];
  if (face === 0) return TILE[tl.top];
  if (face === 1) return TILE[tl.bottom];
  if (front && tl.front) return TILE[tl.front];
  return TILE[tl.side];
}

// ---------------- Item icons ----------------
export const ICON = 32;
export const ICON_COLS = 16;
export const iconIndex = new Map();

// 16x16 pixel art masks. '.' empty, 'h' handle, 'm' material, 'd' dark material, 'l' light material
const TOOL_ART = {
  pickaxe: [
    '................',
    '................',
    '...dmmmmmmmd....',
    '..dmllllllmmd...',
    '..md......dmm...',
    '..d.....hhd.m...',
    '.......hh...d...',
    '......hh........',
    '.....hh.........',
    '....hh..........',
    '...hh...........',
    '..hh............',
    '.hh.............',
    '................',
    '................',
    '................',
  ],
  axe: [
    '................',
    '................',
    '.......dmm......',
    '......dmllm.....',
    '.....dmlllmd....',
    '.....dmllmhd....',
    '......dmmhh.....',
    '.......hhd......',
    '......hh........',
    '.....hh.........',
    '....hh..........',
    '...hh...........',
    '..hh............',
    '................',
    '................',
    '................',
  ],
  shovel: [
    '................',
    '..........dmm...',
    '.........dmllm..',
    '.........mlllmd.',
    '..........mlmd..',
    '.........hdd....',
    '........hh......',
    '.......hh.......',
    '......hh........',
    '.....hh.........',
    '....hh..........',
    '...hh...........',
    '..hh............',
    '................',
    '................',
    '................',
  ],
  sword: [
    '................',
    '.............dm.',
    '............dlm.',
    '...........dlmd.',
    '..........dlmd..',
    '.........dlmd...',
    '........dlmd....',
    '.......dlmd.....',
    '...d..dlmd......',
    '....dmlmd.......',
    '.....hmd........',
    '....hhdd........',
    '...hh...d.......',
    '..hh............',
    '................',
    '................',
  ],
};
const SIMPLE_ART = {
  stick: { art: [
    '................', '................', '................', '............hd..', '...........hd...', '..........hd....',
    '.........hd.....', '........hd......', '.......hd.......', '......hd........', '.....hd.........', '....hd..........',
    '...hd...........', '................', '................', '................'], colors: { h: '#a8834f', d: '#6b5033' } },
  coal: { art: [
    '................', '................', '................', '.....ddd........', '....dmmmdd......', '...dmmlmmmd.....',
    '...dmmmmmmmd....', '..dmmmmlmmmd....', '..dmlmmmmmmd....', '..dmmmmmmlmd....', '...dmmmmmmd.....', '....ddmmmd......',
    '......ddd.......', '................', '................', '................'], colors: { d: '#0d0d0d', m: '#2a2a2a', l: '#4a4a4a' } },
  ingot: { art: [
    '................', '................', '................', '................', '................', '.......lllll....',
    '.....llmmmmmd...', '...llmmmmmmmd...', '..lmmmmmmmmdd...', '..dmmmmmmmdd....', '...ddmmmmdd.....', '.....dddd.......',
    '................', '................', '................', '................'] },
  diamond: { art: [
    '................', '................', '................', '.....dddddd.....', '....dllmmlld....', '...dlmmllmmld...',
    '..dmmmmmmmmmmd..', '...dmmllmmmmd...', '....dmmmmmmd....', '.....dmmmmd.....', '......dmmd......', '.......dd.......',
    '................', '................', '................', '................'], colors: { d: '#1d7a76', m: '#4fe0d6', l: '#c8fff8' } },
  apple: { art: [
    '................', '........h.......', '.......h.ll.....', '....mmmhmll.....', '...mmmmmmmmm....', '..mmlmmmmmmmd...',
    '..mlmmmmmmmmd...', '..mmmmmmmmmmd...', '..mmmmmmmmmmd...', '..dmmmmmmmmdd...', '...dmmmmmmdd....', '....dmmdmmd.....',
    '................', '................', '................', '................'], colors: { h: '#5a3a1a', l: '#4caa3a', m: '#d42a2a', d: '#8a1515' } },
  meat: { art: [
    '................', '................', '................', '......dddd......', '....ddmmmmdd....', '...dmmlmmmmmd...',
    '..dmmmmmmlmmmd..', '..dmlmmmmmmmmd..', '..dmmmmmmmmmd...', '...dmmmmmmmdww..', '....ddmmmddwwww.', '......ddd...ww..',
    '................', '................', '................', '................'] },
};

function drawArt(ctx, ox, oy, art, colors) {
  const s = ICON / 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const ch = art[y][x];
    if (ch === '.' || !colors[ch]) continue;
    ctx.fillStyle = colors[ch];
    ctx.fillRect(ox + x * s, oy + y * s, s, s);
  }
}

const TIER_COLORS = [
  { m: '#9c7a48', l: '#c29a62', d: '#5e4628' },
  { m: '#8a8a8e', l: '#b0b0b4', d: '#4e4e52' },
  { m: '#d8d8d8', l: '#ffffff', d: '#8a8a8a' },
  { m: '#f0cc3a', l: '#fff3a0', d: '#a07c10' },
  { m: '#4fe0d6', l: '#c8fff8', d: '#1d7a76' },
];

let iconCanvas = null;
export function buildIcons(atlas) {
  const c = document.createElement('canvas');
  c.width = c.height = ICON * ICON_COLS;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  let n = 0;
  const slot = () => { const i = n++; return [i, (i % ICON_COLS) * ICON, Math.floor(i / ICON_COLS) * ICON]; };
  const tileSrc = (idx) => [(idx % ATLAS_TILES) * T, Math.floor(idx / ATLAS_TILES) * T];

  for (const [id, it] of ITEMS) {
    const [i, ox, oy] = slot();
    iconIndex.set(id, i);
    if (it.block) {
      const b = BLOCKS[it.block];
      if (b.cross) {
        const [sx, sy] = tileSrc(blockTile(b.id, 2));
        ctx.drawImage(atlas, sx, sy, T, T, ox, oy, ICON, ICON);
        continue;
      }
      // isometric cube
      const top = tileSrc(blockTile(b.id, 0));
      const side = tileSrc(blockTile(b.id, 2));
      const front = tileSrc(blockTile(b.id, 2, true));
      const S = ICON;
      ctx.save();
      // top face
      ctx.setTransform(S / 32 * 0.875, S / 32 * 0.4375, -S / 32 * 0.875, S / 32 * 0.4375, ox + S / 2, oy + 1);
      ctx.drawImage(atlas, top[0], top[1], T, T, 0, 0, 16, 16);
      // left face
      ctx.setTransform(S / 32 * 0.875, S / 32 * 0.4375, 0, S / 32 * 1.0, ox + S / 2 - S * 0.4375, oy + 1 + S * 0.21875);
      ctx.drawImage(atlas, front[0], front[1], T, T, 0, 0, 16, 16);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, 0, 16, 16);
      ctx.globalCompositeOperation = 'source-over';
      // right face
      ctx.setTransform(S / 32 * 0.875, -S / 32 * 0.4375, 0, S / 32 * 1.0, ox + S / 2, oy + 1 + S * 0.4375);
      ctx.drawImage(atlas, side[0], side[1], T, T, 0, 0, 16, 16);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fillRect(0, 0, 16, 16);
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
      continue;
    }
    if (it.tool) {
      const tc = TIER_COLORS[it.tool.tier];
      drawArt(ctx, ox, oy, TOOL_ART[it.tool.type], { h: '#7a5630', m: tc.m, l: tc.l, d: tc.d });
      continue;
    }
    const iconName = it.icon;
    if (iconName === 'stick') drawArt(ctx, ox, oy, SIMPLE_ART.stick.art, SIMPLE_ART.stick.colors);
    else if (iconName === 'coal') drawArt(ctx, ox, oy, SIMPLE_ART.coal.art, SIMPLE_ART.coal.colors);
    else if (iconName === 'iron_ingot') drawArt(ctx, ox, oy, SIMPLE_ART.ingot.art, { l: '#ffffff', m: '#d8d8d8', d: '#8a8a8a' });
    else if (iconName === 'gold_ingot') drawArt(ctx, ox, oy, SIMPLE_ART.ingot.art, { l: '#fff3a0', m: '#f0cc3a', d: '#a07c10' });
    else if (iconName === 'diamond') drawArt(ctx, ox, oy, SIMPLE_ART.diamond.art, SIMPLE_ART.diamond.colors);
    else if (iconName === 'apple') drawArt(ctx, ox, oy, SIMPLE_ART.apple.art, SIMPLE_ART.apple.colors);
    else if (iconName === 'raw_meat') drawArt(ctx, ox, oy, SIMPLE_ART.meat.art, { d: '#8a2a2a', m: '#e0707a', l: '#ffb0b0', w: '#f0eadc' });
    else if (iconName === 'cooked_meat') drawArt(ctx, ox, oy, SIMPLE_ART.meat.art, { d: '#4a2a14', m: '#9a5a2a', l: '#c88a4a', w: '#f0eadc' });
    else if (iconName === 'flesh') drawArt(ctx, ox, oy, SIMPLE_ART.meat.art, { d: '#3a4a2a', m: '#7a8a50', l: '#a0b070', w: '#c0c0a0' });
  }
  iconCanvas = c;
  return c;
}
