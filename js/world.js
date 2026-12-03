// World storage, terrain generation, lighting and chunk meshing.
import { Noise, mulberry32, hash2 } from './noise.js';
import { B, BLOCKS, CHUNK, HEIGHT, SEA, OPAQUE, SOLID, LIGHT_EMIT, CROSS } from './blocks.js';
import { blockTile, tileUV, ATLAS_TILES } from './textures.js';

const N = CHUNK * CHUNK * HEIGHT;
export const idx = (x, y, z) => x | (z << 4) | (y << 8);
export const chunkKey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

export const BIOME = { OCEAN: 0, BEACH: 1, PLAINS: 2, FOREST: 3, DESERT: 4, SNOW: 5, MOUNTAIN: 6 };
export const BIOME_NAMES = ['Ocean', 'Beach', 'Plains', 'Forest', 'Desert', 'Snowy Tundra', 'Mountains'];

// light attenuation (extra) for non-opaque blocks
const ATTEN = new Uint8Array(256);
ATTEN[B.WATER] = 2; ATTEN[B.LEAVES] = 1; ATTEN[B.PINE_LEAVES] = 1;

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.blocks = new Uint8Array(N);
    this.sky = new Uint8Array(N).fill(15);
    this.blk = new Uint8Array(N);
    this.meta = new Map();
    this.maxY = 0;
    this.mesh = null;      // GPU handles (renderer owned)
    this.dirty = true;     // needs remesh soon
    this.lazy = false;     // needs remesh eventually (light change)
    this.lit = false;
  }
  recomputeMaxY() {
    let m = 0;
    for (let y = HEIGHT - 1; y >= 0 && m === 0; y--) {
      const base = y << 8;
      for (let i = 0; i < 256; i++) if (this.blocks[base + i]) { m = y; break; }
    }
    this.maxY = m;
  }
}

// ---------------- Generation ----------------
export class Generator {
  constructor(seed) {
    this.seed = seed;
    this.n = new Noise(seed);
    this.n2 = new Noise(seed ^ 0x5bd1e995);
  }

  column(wx, wz) {
    const n = this.n;
    const cont = n.fbm2(wx / 700, wz / 700, 4);
    const det = n.fbm2(wx / 90 + 31.7, wz / 90 - 12.3, 4);
    let m = n.fbm2(wx / 350 - 77.1, wz / 350 + 41.3, 3);
    m = Math.max(0, m * 1.7 - 0.2);
    let h = 66 + cont * 26 + det * 7 + m * m * 75;
    h = Math.floor(Math.max(4, Math.min(118, h)));
    const temp = this.n2.fbm2(wx / 600 + 500, wz / 600 + 500, 2);
    const hum = this.n2.fbm2(wx / 480 - 500, wz / 480 - 500, 2);
    let biome;
    if (h < SEA - 3) biome = BIOME.OCEAN;
    else if (h <= SEA + 1) biome = temp < -0.25 ? BIOME.SNOW : BIOME.BEACH;
    else if (h > 96) biome = BIOME.MOUNTAIN;
    else if (temp > 0.18 && hum < 0.08) biome = BIOME.DESERT;
    else if (temp < -0.25) biome = BIOME.SNOW;
    else if (hum > 0.1) biome = BIOME.FOREST;
    else biome = BIOME.PLAINS;
    return { h, biome, det };
  }

  isCave(wx, y, wz, h) {
    if (y < 2) return false;
    const limit = h < SEA + 4 ? h - 7 : h - 4;
    if (y > limit) return false;
    const n = this.n2;
    const a = n.noise3(wx / 38, y / 22, wz / 38);
    const b = n.noise3(wx / 38 + 71.3, y / 22 + 13.1, wz / 38 - 40.7);
    if (a * a + b * b < 0.011) return true;
    if (y < 40) {
      const c = this.n.noise3(wx / 60, y / 32, wz / 60);
      if (c > 0.62) return true;
    }
    return false;
  }

  generate(chunk) {
    const { cx, cz } = chunk;
    const bl = chunk.blocks;
    const ox = cx * CHUNK, oz = cz * CHUNK;
    const PAD = 3, CW = CHUNK + PAD * 2;
    const cols = new Array(CW * CW);
    for (let z = 0; z < CW; z++) for (let x = 0; x < CW; x++) cols[x + z * CW] = this.column(ox + x - PAD, oz + z - PAD);
    const seed = this.seed;

    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const col = cols[(x + PAD) + (z + PAD) * CW];
      const { h, biome } = col;
      const wx = ox + x, wz = oz + z;
      let top = B.GRASS, filler = B.DIRT, fillDepth = 3, under = B.STONE;
      switch (biome) {
        case BIOME.OCEAN: {
          const r = hash2(seed + 7, wx >> 2, wz >> 2);
          top = r < 0.45 ? B.SAND : r < 0.75 ? B.GRAVEL : B.DIRT; filler = top === B.GRAVEL ? B.GRAVEL : B.SAND; break;
        }
        case BIOME.BEACH: top = B.SAND; filler = B.SAND; break;
        case BIOME.DESERT: top = B.SAND; filler = B.SAND; fillDepth = 3; under = B.SANDSTONE; break;
        case BIOME.SNOW: top = h <= SEA ? B.DIRT : B.SNOW_GRASS; break;
        case BIOME.MOUNTAIN:
          if (h > 104) { top = B.SNOW_GRASS; }
          else if (col.det > 0.05) { top = B.GRASS; }
          else { top = B.STONE; filler = B.STONE; }
          break;
      }
      for (let y = 0; y <= h; y++) {
        let b;
        if (y === 0) b = B.BEDROCK;
        else if (y < 4 && hash2(seed + y * 31, wx, wz) < 0.5 - y * 0.12) b = B.BEDROCK;
        else if (y === h) b = top;
        else if (y > h - 1 - fillDepth) b = filler;
        else if (under === B.SANDSTONE && y > h - 7) b = B.SANDSTONE;
        else b = B.STONE;
        bl[idx(x, y, z)] = b;
      }
      for (let y = h + 1; y <= SEA; y++) {
        bl[idx(x, y, z)] = (y === SEA && biome === BIOME.SNOW) ? B.ICE : B.WATER;
      }
      // caves
      for (let y = 1; y < h; y++) {
        const i = idx(x, y, z);
        const b = bl[i];
        if (b === B.BEDROCK || b === B.WATER) continue;
        if (this.isCave(wx, y, wz, h)) bl[i] = B.AIR;
      }
    }

    // Ores
    const rnd = mulberry32((seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) | 0);
    const vein = (id, count, size, minY, maxY) => {
      for (let k = 0; k < count; k++) {
        let x = Math.floor(rnd() * 16), y = minY + Math.floor(rnd() * (maxY - minY)), z = Math.floor(rnd() * 16);
        for (let j = 0; j < size; j++) {
          if (x >= 0 && x < 16 && z >= 0 && z < 16 && y > 0 && y < HEIGHT) {
            const i = idx(x, y, z);
            if (bl[i] === B.STONE) bl[i] = id;
          }
          const d = Math.floor(rnd() * 6);
          if (d === 0) x++; else if (d === 1) x--; else if (d === 2) y++; else if (d === 3) y--; else if (d === 4) z++; else z--;
        }
      }
    };
    vein(B.COAL_ORE, 18, 10, 5, 110);
    vein(B.IRON_ORE, 14, 7, 4, 64);
    vein(B.GOLD_ORE, 2, 7, 4, 32);
    vein(B.DIAMOND_ORE, 1, 6, 4, 16);

    // Trees (from padded neighbourhood so they cross chunk borders)
    const setIf = (x, y, z, id, onlyAir) => {
      if (x < 0 || x >= 16 || z < 0 || z >= 16 || y < 1 || y >= HEIGHT) return;
      const i = idx(x, y, z);
      if (onlyAir && bl[i] !== B.AIR) return;
      bl[i] = id;
    };
    for (let z = -PAD; z < CHUNK + PAD; z++) for (let x = -PAD; x < CHUNK + PAD; x++) {
      const col = cols[(x + PAD) + (z + PAD) * CW];
      const { h, biome } = col;
      if (h <= SEA || h > 100) continue;
      const wx = ox + x, wz = oz + z;
      let chance = 0;
      if (biome === BIOME.FOREST) chance = 0.035;
      else if (biome === BIOME.PLAINS) chance = 0.003;
      else if (biome === BIOME.SNOW) chance = 0.014;
      else if (biome === BIOME.MOUNTAIN && col.det > 0.05) chance = 0.006;
      if (!chance) continue;
      if (hash2(seed + 101, wx, wz) >= chance) continue;
      const tr = hash2(seed + 202, wx, wz);
      if (biome === BIOME.SNOW || (biome === BIOME.MOUNTAIN && tr < 0.5)) this.pineAt(setIf, x, h + 1, z, 6 + Math.floor(tr * 4));
      else this.oakAt(setIf, x, h + 1, z, 4 + Math.floor(tr * 3), wx, wz);
    }

    // Plants and cacti (only inside chunk)
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const col = cols[(x + PAD) + (z + PAD) * CW];
      const { h, biome } = col;
      if (h + 1 >= HEIGHT || h < SEA) continue;
      const wx = ox + x, wz = oz + z;
      const ti = idx(x, h, z), ai = idx(x, h + 1, z);
      if (bl[ai] !== B.AIR) continue;
      const r = hash2(seed + 303, wx, wz);
      if (bl[ti] === B.GRASS) {
        const dense = biome === BIOME.PLAINS ? 0.16 : 0.09;
        if (r < dense) bl[ai] = B.TALL_GRASS;
        else if (r < dense + 0.012) bl[ai] = B.FLOWER_RED;
        else if (r < dense + 0.024) bl[ai] = B.FLOWER_YELLOW;
      } else if (bl[ti] === B.SAND && biome === BIOME.DESERT && r < 0.006 && x > 0 && x < 15 && z > 0 && z < 15) {
        const ch = 1 + Math.floor(hash2(seed + 404, wx, wz) * 3);
        for (let k = 1; k <= ch; k++) bl[idx(x, h + k, z)] = B.CACTUS;
      }
    }
  }

  oakAt(set, x, y, z, th, wx, wz) {
    for (let k = 0; k < th; k++) set(x, y + k, z, B.LOG, false);
    const top = y + th - 1;
    for (let ly = top - 2; ly <= top + 1; ly++) {
      const r = ly <= top - 1 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r) {
          if (ly === top + 1 || hash2(this.seed + ly * 7 + dx * 3 + dz, wx, wz) < 0.5) continue;
        }
        if (dx === 0 && dz === 0 && ly <= top) continue;
        set(x + dx, ly, z + dz, B.LEAVES, true);
      }
    }
  }

  pineAt(set, x, y, z, th) {
    for (let k = 0; k < th; k++) set(x, y + k, z, B.PINE_LOG, false);
    const topY = y + th;
    for (let ly = y + 2; ly <= topY; ly++) {
      const d = topY - ly;
      const r = d === 0 ? 0 : (d % 2 === 1 ? 1 : Math.min(3, 1 + (d >> 1)));
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > r * r + 1) continue;
        if (dx === 0 && dz === 0 && ly < topY) continue;
        set(x + dx, ly, z + dz, B.PINE_LEAVES, true);
      }
    }
  }
}

// ---------------- World ----------------
export class World {
  constructor(seed, saved) {
    this.seed = seed;
    this.gen = new Generator(seed);
    this.chunks = new Map();
    this.edits = new Map(); // chunkKey -> Map(idx -> [id, meta])
    this.saplings = new Map(); // "x,y,z" -> ticks remaining
    this.onPop = null; // (x,y,z,id) when a block pops off (lost support)
    if (saved) {
      for (const [k, list] of saved.edits || []) {
        const m = new Map();
        for (const e of list) m.set(e[0], [e[1], e[2] || 0]);
        this.edits.set(k, m);
      }
      for (const [k, t] of saved.saplings || []) this.saplings.set(k, t);
    }
  }

  serialize() {
    const edits = [];
    for (const [k, m] of this.edits) {
      const list = [];
      for (const [i, [id, meta]] of m) list.push(meta ? [i, id, meta] : [i, id]);
      edits.push([k, list]);
    }
    return { edits, saplings: [...this.saplings] };
  }

  getChunk(cx, cz) { return this.chunks.get(chunkKey(cx, cz)); }

  ensureChunk(cx, cz) {
    const k = chunkKey(cx, cz);
    let c = this.chunks.get(k);
    if (c) return c;
    c = new Chunk(cx, cz);
    this.gen.generate(c);
    const ed = this.edits.get(k);
    if (ed) for (const [i, [id, meta]] of ed) { c.blocks[i] = id; if (meta) c.meta.set(i, meta); }
    c.recomputeMaxY();
    this.chunks.set(k, c);
    return c;
  }

  getBlock(x, y, z) {
    if (y < 0) return B.BEDROCK;
    if (y >= HEIGHT) return B.AIR;
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) return B.AIR;
    return c.blocks[idx(x & 15, y, z & 15)];
  }

  isLoaded(x, z) { return this.chunks.has(chunkKey(x >> 4, z >> 4)); }

  getMeta(x, y, z) {
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) return 0;
    return c.meta.get(idx(x & 15, y, z & 15)) || 0;
  }

  getLight(x, y, z) {
    if (y >= HEIGHT) return [15, 0];
    if (y < 0) return [0, 0];
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) return [15, 0];
    const i = idx(x & 15, y, z & 15);
    return [c.sky[i], c.blk[i]];
  }

  // Surface height: highest solid/liquid block
  topY(x, z) {
    for (let y = HEIGHT - 1; y > 0; y--) {
      const b = this.getBlock(x, y, z);
      if (b !== B.AIR && !CROSS[b] && !BLOCKS[b].leaves) return y;
    }
    return 0;
  }

  setBlock(x, y, z, id, meta = 0, depth = 0) {
    if (y < 0 || y >= HEIGHT) return false;
    const cx = x >> 4, cz = z >> 4;
    const c = this.getChunk(cx, cz);
    if (!c) return false;
    const lx = x & 15, lz = z & 15, i = idx(lx, y, lz);
    const old = c.blocks[i];
    c.blocks[i] = id;
    if (meta) c.meta.set(i, meta); else c.meta.delete(i);
    if (id !== B.AIR && y > c.maxY) c.maxY = y;
    if (id === B.AIR && y === c.maxY) c.recomputeMaxY();
    // record edit
    const k = chunkKey(cx, cz);
    let ed = this.edits.get(k);
    if (!ed) { ed = new Map(); this.edits.set(k, ed); }
    ed.set(i, [id, meta]);
    // dirty flags
    c.dirty = true;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const n = this.getChunk(cx + dx, cz + dz);
      if (!n) continue;
      const nearX = dx === 0 || (dx < 0 ? lx === 0 : lx === 15);
      const nearZ = dz === 0 || (dz < 0 ? lz === 0 : lz === 15);
      if (nearX && nearZ) n.dirty = true; else n.lazy = true;
    }
    if (old === B.SAPLING) this.saplings.delete(`${x},${y},${z}`);
    if (depth > 64) return true;
    // physics follow-ups
    if (!SOLID[id]) {
      const above = this.getBlock(x, y + 1, z);
      if (BLOCKS[above].gravity) {
        let ty = y;
        while (ty > 0 && !SOLID[this.getBlock(x, ty - 1, z)]) ty--;
        this.setBlock(x, y + 1, z, B.AIR, 0, depth + 1);
        const under = this.getBlock(x, ty, z);
        if (under !== B.AIR && under !== B.WATER) { if (this.onPop) this.onPop(x, ty, z, under); }
        this.setBlock(x, ty, z, above, 0, depth + 1);
      } else if (BLOCKS[above].needsSupport && above !== B.AIR) {
        this.setBlock(x, y + 1, z, B.AIR, 0, depth + 1);
        if (this.onPop) this.onPop(x, y + 1, z, above);
      }
    }
    if (BLOCKS[id].gravity && !SOLID[this.getBlock(x, y - 1, z)]) {
      let ty = y;
      while (ty > 0 && !SOLID[this.getBlock(x, ty - 1, z)]) ty--;
      if (ty !== y) {
        const under = this.getBlock(x, ty, z);
        this.setBlock(x, y, z, B.AIR, 0, depth + 1);
        if (under !== B.AIR && under !== B.WATER && this.onPop) this.onPop(x, ty, z, under);
        this.setBlock(x, ty, z, id, 0, depth + 1);
      }
    }
    return true;
  }

  growTree(x, y, z) {
    const set = (lx, ly, lz, id, onlyAir) => {
      const cur = this.getBlock(lx, ly, lz);
      if (onlyAir && cur !== B.AIR && cur !== B.TALL_GRASS) return;
      if (!this.isLoaded(lx, lz)) return;
      this.setBlock(lx, ly, lz, id);
    };
    this.setBlock(x, y, z, B.AIR);
    const r = hash2(this.seed, x, z);
    const below = this.getBlock(x, y - 1, z);
    if (below === B.SNOW_GRASS) this.gen.pineAt(set, x, y, z, 6 + Math.floor(r * 3));
    else this.gen.oakAt(set, x, y, z, 4 + Math.floor(r * 3), x, z);
  }
}

// ---------------- Lighting + meshing ----------------
const M = 14;
const RW = CHUNK + M * 2;
const RA = RW * RW;
const rb = new Uint8Array(RA * HEIGHT);
const rs = new Uint8Array(RA * HEIGHT);
const rl = new Uint8Array(RA * HEIGHT);
const QSIZE = 1 << 21, QMASK = QSIZE - 1;
const queue = new Int32Array(QSIZE);

function bfs(arr, head, tail, H) {
  while (head !== tail) {
    const i = queue[head]; head = (head + 1) & QMASK;
    const l = arr[i];
    if (l <= 1) continue;
    const x = i % RW, z = ((i / RW) | 0) % RW, y = (i / RA) | 0;
    // 6 neighbours
    let n, b, nl;
    if (x > 0) { n = i - 1; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (x < RW - 1) { n = i + 1; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (z > 0) { n = i - RW; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (z < RW - 1) { n = i + RW; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (y > 0) { n = i - RA; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (y < H - 1) { n = i + RA; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
  }
}

// Returns region height H, or -1 if neighbours missing.
function buildRegion(world, chunk) {
  const { cx, cz } = chunk;
  let maxY = 0;
  const nb = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const c = world.getChunk(cx + dx, cz + dz);
    if (!c) return -1;
    nb.push([c, dx, dz]);
    if (c.maxY > maxY) maxY = c.maxY;
  }
  const H = Math.min(HEIGHT, maxY + 2);
  const cells = RA * H;
  rb.fill(0, 0, cells);
  for (const [c, dx, dz] of nb) {
    for (let z = 0; z < 16; z++) {
      const rz = dz * 16 + z + M;
      if (rz < 0 || rz >= RW) continue;
      for (let x = 0; x < 16; x++) {
        const rx = dx * 16 + x + M;
        if (rx < 0 || rx >= RW) continue;
        const ri0 = rx + rz * RW;
        const ci0 = x | (z << 4);
        const blocks = c.blocks;
        for (let y = 0; y < H; y++) rb[ri0 + y * RA] = blocks[ci0 + (y << 8)];
      }
    }
  }
  // sky light: column pass
  rs.fill(0, 0, cells);
  rl.fill(0, 0, cells);
  for (let i0 = 0; i0 < RA; i0++) {
    let l = 15;
    for (let y = H - 1; y >= 0; y--) {
      const i = i0 + y * RA;
      const b = rb[i];
      if (OPAQUE[b]) l = 0;
      else if (l > 0) l = Math.max(0, l - ATTEN[b]);
      rs[i] = l;
      if (l === 0 && OPAQUE[b]) break; // everything below stays 0 until BFS reaches it
    }
  }
  // seed queue with cells that can spread sideways
  let head = 0, tail = 0;
  for (let y = 0; y < H; y++) {
    const yo = y * RA;
    for (let z = 0; z < RW; z++) {
      for (let x = 0; x < RW; x++) {
        const i = yo + z * RW + x;
        const l = rs[i];
        if (l < 2) continue;
        if ((x > 0 && rs[i - 1] < l - 1 && !OPAQUE[rb[i - 1]]) ||
            (x < RW - 1 && rs[i + 1] < l - 1 && !OPAQUE[rb[i + 1]]) ||
            (z > 0 && rs[i - RW] < l - 1 && !OPAQUE[rb[i - RW]]) ||
            (z < RW - 1 && rs[i + RW] < l - 1 && !OPAQUE[rb[i + RW]]) ||
            (y > 0 && rs[i - RA] < l - 1 && !OPAQUE[rb[i - RA]])) {
          queue[tail] = i; tail = (tail + 1) & QMASK;
        }
      }
    }
  }
  bfs(rs, head, tail, H);
  // block light
  head = 0; tail = 0;
  for (let i = 0; i < cells; i++) {
    const e = LIGHT_EMIT[rb[i]];
    if (e) { rl[i] = e; queue[tail] = i; tail = (tail + 1) & QMASK; }
  }
  bfs(rl, head, tail, H);
  // store centre light
  const sky = chunk.sky, blk = chunk.blk;
  for (let y = 0; y < HEIGHT; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const ci = x | (z << 4) | (y << 8);
    if (y >= H) { sky[ci] = 15; blk[ci] = 0; continue; }
    const ri = (x + M) + (z + M) * RW + y * RA;
    sky[ci] = rs[ri]; blk[ci] = rl[ri];
  }
  chunk.lit = true;
  return H;
}

// Mesh builder: 5 x 32-bit words per vertex
export class MeshBuilder {
  constructor(cap = 4096) {
    this.buf = new ArrayBuffer(cap * 20);
    this.f = new Float32Array(this.buf);
    this.u = new Uint32Array(this.buf);
    this.n = 0; // vertices
  }
  reset() { this.n = 0; }
  grow() {
    const nb = new ArrayBuffer(this.buf.byteLength * 2);
    new Uint8Array(nb).set(new Uint8Array(this.buf));
    this.buf = nb; this.f = new Float32Array(nb); this.u = new Uint32Array(nb);
  }
  vert(x, y, z, u, v, sky, blk, shade) {
    if ((this.n + 1) * 5 > this.f.length) this.grow();
    const o = this.n * 5;
    this.f[o] = x; this.f[o + 1] = y; this.f[o + 2] = z;
    this.u[o + 3] = (Math.round(u * 65535) & 0xffff) | ((Math.round(v * 65535) & 0xffff) << 16);
    this.u[o + 4] = (sky & 255) | ((blk & 255) << 8) | ((shade & 255) << 16);
    this.n++;
  }
  take() { return this.buf.slice(0, this.n * 20); }
  get quads() { return this.n >> 2; }
}

// Face table: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
export const FACE_DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FACE_SHADE = [0.6, 0.6, 1.0, 0.5, 0.8, 0.8];
const FACES = [];
for (let f = 0; f < 6; f++) {
  const d = FACE_DIRS[f];
  const a = d[0] ? 0 : d[1] ? 1 : 2;
  const s = d[a];
  const u = (a + 1) % 3, v = (a + 2) % 3;
  const order = s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]];
  const corners = order.map(([cu, cv]) => {
    const p = [0, 0, 0];
    p[a] = s > 0 ? 1 : 0; p[u] = cu; p[v] = cv;
    const s1 = [0, 0, 0], s2 = [0, 0, 0];
    s1[u] = cu ? 1 : -1; s2[v] = cv ? 1 : -1;
    let tu, tv;
    if (a === 1) { tu = p[0]; tv = p[2]; }
    else if (a === 0) { tu = s > 0 ? 1 - p[2] : p[2]; tv = 1 - p[1]; }
    else { tu = s > 0 ? p[0] : 1 - p[0]; tv = 1 - p[1]; }
    return { p, s1, s2, tu, tv };
  });
  FACES.push({ d, corners, kind: f === 2 ? 0 : f === 3 ? 1 : 2, shade: FACE_SHADE[f] });
}
const AO_F = [0.45, 0.65, 0.82, 1.0];
const EPS = 0.0005;
const TS = 1 / ATLAS_TILES;

const opaqueB = new MeshBuilder(1 << 16);
const waterB = new MeshBuilder(1 << 14);

export function buildChunkMesh(world, chunk) {
  const H = buildRegion(world, chunk);
  if (H < 0) return null;
  opaqueB.reset(); waterB.reset();
  const ox = chunk.cx * 16, oz = chunk.cz * 16;
  const topY = Math.min(H - 1, chunk.maxY);
  const ao = [0, 0, 0, 0];
  const vs = [0, 0, 0, 0], vb = [0, 0, 0, 0];
  const meta = chunk.meta;

  for (let y = 0; y <= topY; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const ri = (x + M) + (z + M) * RW + y * RA;
        const b = rb[ri];
        if (b === 0) continue;
        const def = BLOCKS[b];
        const wx = ox + x, wz = oz + z;
        if (CROSS[b]) {
          const t = blockTile(b, 2);
          const u0 = (t % ATLAS_TILES) * TS, v0 = Math.floor(t / ATLAS_TILES) * TS;
          const sk = rs[ri] * 16, bk = rl[ri] * 16;
          const sh = 235;
          const inset = 0.15;
          const quads = [
            [[inset, 0, inset], [1 - inset, 0, 1 - inset]],
            [[1 - inset, 0, inset], [inset, 0, 1 - inset]],
          ];
          for (const [p0, p1] of quads) {
            for (let side = 0; side < 2; side++) {
              const a0 = side ? p1 : p0, a1 = side ? p0 : p1;
              opaqueB.vert(wx + a0[0], y, wz + a0[2], u0 + EPS, v0 + TS - EPS, sk, bk, sh);
              opaqueB.vert(wx + a1[0], y, wz + a1[2], u0 + TS - EPS, v0 + TS - EPS, sk, bk, sh);
              opaqueB.vert(wx + a1[0], y + 1, wz + a1[2], u0 + TS - EPS, v0 + EPS, sk, bk, sh);
              opaqueB.vert(wx + a0[0], y + 1, wz + a0[2], u0 + EPS, v0 + EPS, sk, bk, sh);
            }
          }
          continue;
        }
        const isWater = b === B.WATER;
        const out = isWater ? waterB : opaqueB;
        const front = meta.size ? (meta.get(x | (z << 4) | (y << 8)) || 0) : 0;
        const waterTop = isWater && rb[ri + RA] !== B.WATER;
        for (let f = 0; f < 6; f++) {
          const F = FACES[f];
          const d = F.d;
          if (y === 0 && f === 3) continue;
          const ni = ri + d[0] + d[2] * RW + d[1] * RA;
          const nbk = (y + d[1] >= H) ? 0 : rb[ni];
          if (OPAQUE[nbk]) continue;
          if (isWater) { if (nbk === B.WATER) continue; }
          else if (def.glass && nbk === b) continue;
          else if (nbk === B.ICE && b === B.ICE) continue;
          const t = blockTile(b, F.kind, front && front - 1 === f);
          const u0 = (t % ATLAS_TILES) * TS, v0 = Math.floor(t / ATLAS_TILES) * TS;
          const atTop = y + d[1] >= H;
          for (let c = 0; c < 4; c++) {
            const C = F.corners[c];
            if (atTop) { ao[c] = 3; vs[c] = 15; vb[c] = 0; continue; }
            const i1 = ni + C.s1[0] + C.s1[2] * RW + C.s1[1] * RA;
            const i2 = ni + C.s2[0] + C.s2[2] * RW + C.s2[1] * RA;
            const i3 = i1 + C.s2[0] + C.s2[2] * RW + C.s2[1] * RA;
            const y1 = y + d[1] + C.s1[1], y2 = y + d[1] + C.s2[1];
            const ok1 = y1 >= 0 && y1 < H, ok2 = y2 >= 0 && y2 < H;
            const y3 = y + d[1] + C.s1[1] + C.s2[1];
            const ok3 = y3 >= 0 && y3 < H;
            const o1 = ok1 ? OPAQUE[rb[i1]] : (y1 < 0 ? 1 : 0);
            const o2 = ok2 ? OPAQUE[rb[i2]] : (y2 < 0 ? 1 : 0);
            const o3 = ok3 ? OPAQUE[rb[i3]] : (y3 < 0 ? 1 : 0);
            ao[c] = (o1 && o2) ? 0 : 3 - (o1 + o2 + o3);
            let ss = rs[ni], sb = rl[ni], cnt = 1;
            if (!o1) { if (ok1) { ss += rs[i1]; sb += rl[i1]; } else { ss += 15; } cnt++; }
            if (!o2) { if (ok2) { ss += rs[i2]; sb += rl[i2]; } else { ss += 15; } cnt++; }
            if (!o3 && !(o1 && o2)) { if (ok3) { ss += rs[i3]; sb += rl[i3]; } else { ss += 15; } cnt++; }
            vs[c] = ss / cnt; vb[c] = sb / cnt;
          }
          const flip = ao[0] + ao[2] < ao[1] + ao[3];
          for (let k = 0; k < 4; k++) {
            const c = flip ? (k + 1) & 3 : k;
            const C = F.corners[c];
            let py = y + C.p[1];
            if (waterTop && C.p[1] === 1) py -= 0.12;
            const sh = Math.round(F.shade * AO_F[ao[c]] * 255);
            out.vert(wx + C.p[0], py, wz + C.p[2],
              u0 + (C.tu ? TS - EPS : EPS), v0 + (C.tv ? TS - EPS : EPS),
              Math.round(vs[c] * 16), Math.round(vb[c] * 16), sh);
          }
        }
      }
    }
  }
  return {
    opaque: opaqueB.n ? opaqueB.take() : null, opaqueQuads: opaqueB.quads,
    water: waterB.n ? waterB.take() : null, waterQuads: waterB.quads,
  };
}

// voxel raycast (DDA). returns {x,y,z, face:[nx,ny,nz], block}
export function raycast(world, ox, oy, oz, dx, dy, dz, maxDist, pickLiquids = false) {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = Math.abs(1 / dx), tDeltaY = Math.abs(1 / dy), tDeltaZ = Math.abs(1 / dz);
  let tMaxX = dx > 0 ? (x + 1 - ox) * tDeltaX : (ox - x) * tDeltaX;
  let tMaxY = dy > 0 ? (y + 1 - oy) * tDeltaY : (oy - y) * tDeltaY;
  let tMaxZ = dz > 0 ? (z + 1 - oz) * tDeltaZ : (oz - z) * tDeltaZ;
  if (!isFinite(tMaxX)) tMaxX = Infinity;
  if (!isFinite(tMaxY)) tMaxY = Infinity;
  if (!isFinite(tMaxZ)) tMaxZ = Infinity;
  let face = [0, 0, 0];
  let t = 0;
  while (t <= maxDist) {
    const b = world.getBlock(x, y, z);
    if (b !== B.AIR && (b !== B.WATER || pickLiquids)) {
      return { x, y, z, face, block: b, t };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; face = [-stepX, 0, 0]; }
    else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; face = [0, -stepY, 0]; }
    else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; face = [0, 0, -stepZ]; }
  }
  return null;
}
