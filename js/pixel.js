// Pixel-art helpers shared by the texture atlas and art.js.
import { mulberry32 } from './noise.js';

export const T = 16;

export function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }

export class Tile {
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

export function ore(t, color, color2) {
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

export function planks(t, base, line) {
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

export function bark(t, base, dark) {
  t.noise(base, 10);
  const d = hex(dark);
  for (let x = 0; x < T; x++) {
    if (t.rnd() < 0.35) {
      const y0 = Math.floor(t.rnd() * 16), len = 3 + Math.floor(t.rnd() * 8);
      for (let y = y0; y < y0 + len; y++) t.set(x, y % 16, d);
    }
  }
}

export function rings(t, outer, inner, ring) {
  t.noise(inner, 8);
  const o = hex(outer), r = hex(ring);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const dx = x - 7.5, dy = y - 7.5, d = Math.max(Math.abs(dx), Math.abs(dy));
    if (d > 6.6) t.set(x, y, o);
    else if (Math.round(d) % 2 === 0 && d > 1) t.set(x, y, r);
  }
}

export function leaves(t, base, holes) {
  t.noise(base, 25);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (t.rnd() < holes) t.set(x, y, [0, 0, 0], 0);
    else if (t.rnd() < 0.2) t.shade(x, y, 0.75);
  }
}

export function dirt(t) {
  t.noise('#86603e', 14);
  t.speckle('#6b4a2e', 0.15); t.speckle('#9c7550', 0.08);
}

export function capSide(t, top, depthMin, depthMax) {
  const c = hex(top);
  for (let x = 0; x < T; x++) {
    const d = depthMin + Math.floor(t.rnd() * (depthMax - depthMin + 1));
    for (let y = 0; y < d; y++) { const v = (t.rnd() - 0.5) * 24; t.set(x, y, [c[0] + v, c[1] + v, c[2] + v]); }
  }
}

export function bricks(t, base, mortar, rowH) {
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

export function plant(t, fn) { t.clear(); fn(); }
