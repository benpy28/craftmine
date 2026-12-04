// World storage, block ticks, lighting and chunk meshing.
import { hash2 } from './noise.js';
import { B, BLOCKS, CHUNK, HEIGHT, OPAQUE, SOLID, FULL, LIGHT_EMIT, CROSS, SHAPED, selectionBoxes } from './blocks.js';
import { tileFor, ATLAS_TILES } from './textures.js';
import { Generator, NetherGenerator, BIOME, BIOME_NAMES } from './gen.js';

export { BIOME, BIOME_NAMES };
const N = CHUNK * CHUNK * HEIGHT;
export const idx = (x, y, z) => x | (z << 4) | (y << 8);
export const chunkKey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

// light attenuation (extra) for non-opaque blocks
const ATTEN = new Uint8Array(256);
ATTEN[B.WATER] = 2; ATTEN[B.LEAVES] = 1; ATTEN[B.PINE_LEAVES] = 1; ATTEN[B.COBWEB] = 1; ATTEN[B.LAVA] = 14;
for (const b of BLOCKS) if (b && (b.slab || b.stairs || b.id === B.FARMLAND || b.id === B.ENCHANT_TABLE)) ATTEN[b.id] = 15;

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.blocks = new Uint8Array(N);
    this.meta = new Uint8Array(N);
    this.sky = new Uint8Array(N).fill(15);
    this.blk = new Uint8Array(N);
    this.maxY = 0;
    this.mesh = null;
    this.dirty = true;
    this.lazy = false;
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

export function fluidDelay(id, dim) { return id === B.WATER ? 5 : dim === 'nether' ? 10 : 30; }

// ---------------- World ----------------
export class World {
  constructor(seed, saved, dim = 'over') {
    this.seed = seed;
    this.dim = dim;
    this.gen = dim === 'nether' ? new NetherGenerator(seed) : new Generator(seed);
    this.chunks = new Map();
    this.edits = new Map(); // chunkKey -> Map(idx -> [id, meta])
    this.onPop = null;      // (x,y,z,id,meta) block popped off (lost support)
    this.onChange = null;   // (x,y,z,old,id) after any change
    this.tickNo = 0;
    this.sched = new Map(); // tick -> [[x,y,z],...]
    this.pending = new Set();
    if (saved) {
      for (const [k, list] of saved.edits || []) {
        const m = new Map();
        for (const e of list) m.set(e[0], [e[1], e[2] || 0]);
        this.edits.set(k, m);
      }
      // legacy saplings map is ignored: saplings now grow by random ticks
    }
  }

  serialize() {
    const edits = [];
    for (const [k, m] of this.edits) {
      const list = [];
      for (const [i, [id, meta]] of m) list.push(meta ? [i, id, meta] : [i, id]);
      edits.push([k, list]);
    }
    return { edits };
  }

  getChunk(cx, cz) { return this.chunks.get(chunkKey(cx, cz)); }

  ensureChunk(cx, cz) {
    const k = chunkKey(cx, cz);
    let c = this.chunks.get(k);
    if (c) return c;
    c = new Chunk(cx, cz);
    this.gen.generate(c);
    const ed = this.edits.get(k);
    if (ed) for (const [i, [id, meta]] of ed) { c.blocks[i] = id; c.meta[i] = meta; }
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
    if (y < 0 || y >= HEIGHT) return 0;
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) return 0;
    return c.meta[idx(x & 15, y, z & 15)];
  }

  getLight(x, y, z) {
    if (y >= HEIGHT) return [this.dim === 'nether' ? 0 : 15, 0];
    if (y < 0) return [0, 0];
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) return [this.dim === 'nether' ? 0 : 15, 0];
    const i = idx(x & 15, y, z & 15);
    return [c.sky[i], c.blk[i]];
  }

  nbFn(x, y, z) { return (dx, dy, dz) => this.getBlock(x + dx, y + dy, z + dz); }

  topY(x, z) {
    for (let y = HEIGHT - 1; y > 0; y--) {
      const b = this.getBlock(x, y, z);
      if (b !== B.AIR && !CROSS[b] && !BLOCKS[b].leaves && b !== B.SNOW_LAYER && (this.dim !== 'nether' || y < 120)) {
        if (this.dim === 'nether' && b === B.BEDROCK) continue;
        return y;
      }
    }
    return 0;
  }

  schedule(x, y, z, delay) {
    const key = `${x},${y},${z}`;
    if (this.pending.has(key)) return;
    this.pending.add(key);
    const t = this.tickNo + Math.max(1, delay | 0);
    let list = this.sched.get(t);
    if (!list) { list = []; this.sched.set(t, list); }
    list.push([x, y, z]);
  }

  runScheduled(handler) {
    this.tickNo++;
    const list = this.sched.get(this.tickNo);
    if (!list) return;
    this.sched.delete(this.tickNo);
    for (const [x, y, z] of list) {
      this.pending.delete(`${x},${y},${z}`);
      if (this.isLoaded(x, z)) handler(x, y, z);
    }
  }

  randomTicks(handler, px, pz, radius, perChunk) {
    const pcx = px >> 4, pcz = pz >> 4;
    for (const c of this.chunks.values()) {
      if (Math.abs(c.cx - pcx) > radius || Math.abs(c.cz - pcz) > radius) continue;
      const top = c.maxY + 1;
      for (let k = 0; k < perChunk; k++) {
        const x = (Math.random() * 16) | 0, z = (Math.random() * 16) | 0, y = (Math.random() * top) | 0;
        const i = idx(x, y, z);
        const b = c.blocks[i];
        if (b) handler(c.cx * 16 + x, y, c.cz * 16 + z, b, c.meta[i]);
      }
    }
  }

  markDirty(x, y, z) {
    const cx = x >> 4, cz = z >> 4, lx = x & 15, lz = z & 15;
    const c = this.getChunk(cx, cz);
    if (c) c.dirty = true;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const n = this.getChunk(cx + dx, cz + dz);
      if (!n) continue;
      const nearX = dx === 0 || (dx < 0 ? lx === 0 : lx === 15);
      const nearZ = dz === 0 || (dz < 0 ? lz === 0 : lz === 15);
      if (nearX && nearZ) n.dirty = true; else n.lazy = true;
    }
  }

  recordEdit(c, i, id, meta) {
    const k = chunkKey(c.cx, c.cz);
    let ed = this.edits.get(k);
    if (!ed) { ed = new Map(); this.edits.set(k, ed); }
    ed.set(i, [id, meta]);
  }

  // change metadata only (no neighbour updates)
  setMeta(x, y, z, meta, remesh = true) {
    if (y < 0 || y >= HEIGHT) return;
    const c = this.getChunk(x >> 4, z >> 4);
    if (!c) return;
    const i = idx(x & 15, y, z & 15);
    if (c.meta[i] === meta) return;
    c.meta[i] = meta;
    this.recordEdit(c, i, c.blocks[i], meta);
    if (remesh) this.markDirty(x, y, z);
  }

  setBlock(x, y, z, id, meta = 0, depth = 0) {
    if (y < 0 || y >= HEIGHT) return false;
    const c = this.getChunk(x >> 4, z >> 4);
    if (!c) return false;
    const i = idx(x & 15, y, z & 15);
    const old = c.blocks[i];
    if (old === id && c.meta[i] === meta) return true;
    c.blocks[i] = id;
    c.meta[i] = meta;
    if (id !== B.AIR && y > c.maxY) c.maxY = y;
    if (id === B.AIR && y === c.maxY) c.recomputeMaxY();
    this.recordEdit(c, i, id, meta);
    this.markDirty(x, y, z);
    if (depth > 64 || this.noPhysics) return true;
    // fluids react to any change nearby
    for (let k = -1; k < 6; k++) {
      const [dx, dy, dz] = k < 0 ? [0, 0, 0] : FACE_DIRS[k];
      const nb = this.getBlock(x + dx, y + dy, z + dz);
      if (BLOCKS[nb].liquid) this.schedule(x + dx, y + dy, z + dz, fluidDelay(nb, this.dim));
    }
    if (this.onChange) this.onChange(x, y, z, old, id);
    // neighbours that lost their support pop off
    for (let k = 0; k < 6; k++) {
      const [dx, dy, dz] = FACE_DIRS[k];
      const nx = x + dx, ny = y + dy, nz = z + dz;
      const nb = this.getBlock(nx, ny, nz);
      if (nb && BLOCKS[nb].needsSupport && !this.supported(nx, ny, nz, nb, this.getMeta(nx, ny, nz))) {
        const nm = this.getMeta(nx, ny, nz);
        this.setBlock(nx, ny, nz, B.AIR, 0, depth + 1);
        if (this.onPop) this.onPop(nx, ny, nz, nb, nm);
      }
    }
    // gravity blocks
    if (!SOLID[id]) {
      const above = this.getBlock(x, y + 1, z);
      if (BLOCKS[above].gravity) {
        let ty = y;
        while (ty > 0 && !SOLID[this.getBlock(x, ty - 1, z)]) ty--;
        this.setBlock(x, y + 1, z, B.AIR, 0, depth + 1);
        const under = this.getBlock(x, ty, z);
        if (under !== B.AIR && !BLOCKS[under].liquid && this.onPop) this.onPop(x, ty, z, under, 0);
        this.setBlock(x, ty, z, above, 0, depth + 1);
      }
    }
    if (BLOCKS[id].gravity && !SOLID[this.getBlock(x, y - 1, z)]) {
      let ty = y;
      while (ty > 0 && !SOLID[this.getBlock(x, ty - 1, z)]) ty--;
      if (ty !== y) {
        const under = this.getBlock(x, ty, z);
        this.setBlock(x, y, z, B.AIR, 0, depth + 1);
        if (under !== B.AIR && !BLOCKS[under].liquid && this.onPop) this.onPop(x, ty, z, under, 0);
        this.setBlock(x, ty, z, id, 0, depth + 1);
      }
    }
    return true;
  }

  // Can block `id` with `meta` stay at x,y,z?
  supported(x, y, z, id, meta) {
    const below = this.getBlock(x, y - 1, z);
    switch (id) {
      case B.CACTUS: {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (SOLID[this.getBlock(x + dx, y, z + dz)]) return false;
        return below === B.SAND || below === B.CACTUS;
      }
      case B.SUGAR_CANE:
        return below === B.SUGAR_CANE || ((below === B.GRASS || below === B.DIRT || below === B.SAND) && this.nearWater(x, y - 1, z));
      case B.WHEAT: return below === B.FARMLAND;
      case B.TALL_GRASS: case B.FLOWER_RED: case B.FLOWER_YELLOW: case B.SAPLING:
        return below === B.GRASS || below === B.DIRT || below === B.SNOW_GRASS || below === B.FARMLAND;
      case B.DEAD_BUSH: return below === B.SAND || below === B.DIRT || below === B.GRASS;
      case B.MUSHROOM_BROWN: case B.MUSHROOM_RED: return FULL[below] && !BLOCKS[below].leaves;
      case B.FIRE: {
        if (SOLID[below]) return true;
        for (let k = 0; k < 6; k++) { const d = FACE_DIRS[k]; if (BLOCKS[this.getBlock(x + d[0], y + d[1], z + d[2])].flammable) return true; }
        return false;
      }
      case B.DOOR_WOOD: case B.DOOR_IRON:
        if (meta & 8) return below === id;
        return FULL[below] && this.getBlock(x, y + 1, z) === id;
      case B.BED: {
        const d = F4[meta & 3];
        const s = meta & 8 ? -1 : 1; // head looks back toward foot
        return this.getBlock(x + d[0] * s, y, z + d[2] * s) === B.BED && SOLID[below];
      }
      case B.LADDER: {
        const d = F4[meta & 3];
        return FULL[this.getBlock(x + d[0], y, z + d[2])];
      }
      case B.PORTAL: {
        const ok = (b) => b === B.PORTAL || b === B.OBSIDIAN;
        const ax = meta & 1;
        return ok(below) && ok(this.getBlock(x, y + 1, z)) &&
          ok(this.getBlock(x + (ax ? 0 : 1), y, z + (ax ? 1 : 0))) && ok(this.getBlock(x - (ax ? 0 : 1), y, z - (ax ? 1 : 0)));
      }
      case B.LEVER: case B.BUTTON: {
        const d = FACE_DIRS[meta & 7];
        return FULL[this.getBlock(x + d[0], y + d[1], z + d[2])];
      }
      default:
        return FULL[below] || SOLID[below] && !CROSS[below];
    }
  }

  nearWater(x, y, z) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.getBlock(x + dx, y, z + dz) === B.WATER) return true;
    return false;
  }

  growTree(x, y, z) {
    const set = (lx, ly, lz, id, onlyAir) => {
      const cur = this.getBlock(lx, ly, lz);
      if (onlyAir && cur !== B.AIR && cur !== B.TALL_GRASS && cur !== B.SNOW_LAYER) return;
      if (!this.isLoaded(lx, lz)) return;
      this.setBlock(lx, ly, lz, id);
    };
    const r = hash2(this.seed, x, z);
    const below = this.getBlock(x, y - 1, z);
    // need room
    for (let k = 1; k < 5; k++) if (SOLID[this.getBlock(x, y + k, z)]) return false;
    this.setBlock(x, y, z, B.AIR);
    if (below === B.SNOW_GRASS) this.gen.pineAt ? this.gen.pineAt(set, x, y, z, 6 + Math.floor(r * 3)) : 0;
    else if (this.gen.oakAt) this.gen.oakAt(set, x, y, z, 4 + Math.floor(r * 3), x, z);
    return true;
  }
}

export const F4 = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];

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
    let n, b, nl;
    if (x > 0) { n = i - 1; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (x < RW - 1) { n = i + 1; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (z > 0) { n = i - RW; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (z < RW - 1) { n = i + RW; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (y > 0) { n = i - RA; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
    if (y < H - 1) { n = i + RA; b = rb[n]; if (!OPAQUE[b]) { nl = l - 1 - ATTEN[b]; if (nl > arr[n]) { arr[n] = nl; queue[tail] = n; tail = (tail + 1) & QMASK; } } }
  }
}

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
  rs.fill(0, 0, cells);
  rl.fill(0, 0, cells);
  let head = 0, tail = 0;
  const hasSky = world.dim !== 'nether';
  if (hasSky) {
    for (let i0 = 0; i0 < RA; i0++) {
      let l = 15;
      for (let y = H - 1; y >= 0; y--) {
        const i = i0 + y * RA;
        const b = rb[i];
        if (OPAQUE[b]) break;
        if (l > 0) l = Math.max(0, l - ATTEN[b]);
        rs[i] = l;
        if (l === 0) break;
      }
    }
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
  }
  head = 0; tail = 0;
  for (let i = 0; i < cells; i++) {
    const e = LIGHT_EMIT[rb[i]];
    if (e) { rl[i] = e; queue[tail] = i; tail = (tail + 1) & QMASK; }
  }
  bfs(rl, head, tail, H);
  const sky = chunk.sky, blk = chunk.blk;
  const top = hasSky ? 15 : 0;
  for (let y = 0; y < HEIGHT; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const ci = x | (z << 4) | (y << 8);
    if (y >= H) { sky[ci] = top; blk[ci] = 0; continue; }
    const ri = (x + M) + (z + M) * RW + y * RA;
    sky[ci] = rs[ri]; blk[ci] = rl[ri];
  }
  return H;
}

// Mesh builder: 5 x 32-bit words per vertex
export class MeshBuilder {
  constructor(cap = 4096) {
    this.buf = new ArrayBuffer(cap * 20);
    this.f = new Float32Array(this.buf);
    this.u = new Uint32Array(this.buf);
    this.n = 0;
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
  FACES.push({ d, a, s, corners, shade: FACE_SHADE[f] });
}
function faceUV(a, s, x, y, z) {
  if (a === 1) return [x, z];
  if (a === 0) return [s > 0 ? 1 - z : z, 1 - y];
  return [s > 0 ? x : 1 - x, 1 - y];
}
const AO_F = [0.45, 0.65, 0.82, 1.0];
const EPS = 0.0005;
const TS = 1 / ATLAS_TILES;

const opaqueB = new MeshBuilder(1 << 16);
const transB = new MeshBuilder(1 << 14);

export function buildChunkMesh(world, chunk) {
  const H = buildRegion(world, chunk);
  if (H < 0) return null;
  opaqueB.reset(); transB.reset();
  const ox = chunk.cx * 16, oz = chunk.cz * 16;
  const topY = Math.min(H - 1, chunk.maxY);
  const ao = [0, 0, 0, 0];
  const vs = [0, 0, 0, 0], vb = [0, 0, 0, 0];
  const cmeta = chunk.meta;
  let curRi = 0;
  const nbFn = (dx, dy, dz) => rb[curRi + dx + dz * RW + dy * RA] || 0;
  const lightAt = (i, y) => (y >= H ? [world.dim === 'nether' ? 0 : 15, 0] : [rs[i], rl[i]]);

  for (let y = 0; y <= topY; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const ri = (x + M) + (z + M) * RW + y * RA;
        const b = rb[ri];
        if (b === 0) continue;
        const def = BLOCKS[b];
        const m = cmeta[x | (z << 4) | (y << 8)];
        const wx = ox + x, wz = oz + z;
        if (def.liquid) { emitFluid(b, m, ri, wx, y, wz, H); continue; }
        if (b === B.REDSTONE_WIRE) {
          const t = tileFor(b, 2, m, (m & 15) === 0 ? 0 : (m & 15) < 6 ? 1 : (m & 15) < 11 ? 2 : 3);
          const u0 = (t % ATLAS_TILES) * TS, v0 = Math.floor(t / ATLAS_TILES) * TS;
          const sk = rs[ri] * 16, bk = Math.max(rl[ri], (m & 15) >> 1) * 16, yy = y + 0.02;
          opaqueB.vert(wx, yy, wz + 1, u0 + EPS, v0 + TS - EPS, sk, bk, 255);
          opaqueB.vert(wx + 1, yy, wz + 1, u0 + TS - EPS, v0 + TS - EPS, sk, bk, 255);
          opaqueB.vert(wx + 1, yy, wz, u0 + TS - EPS, v0 + EPS, sk, bk, 255);
          opaqueB.vert(wx, yy, wz, u0 + EPS, v0 + EPS, sk, bk, 255);
          continue;
        }
        if (CROSS[b]) {
          const t = tileFor(b, 0, m);
          const u0 = (t % ATLAS_TILES) * TS, v0 = Math.floor(t / ATLAS_TILES) * TS;
          const sk = rs[ri] * 16, bk = rl[ri] * 16;
          const inset = 0.15;
          const quads = [[[inset, inset], [1 - inset, 1 - inset]], [[1 - inset, inset], [inset, 1 - inset]]];
          for (const [p0, p1] of quads) {
            for (let side = 0; side < 2; side++) {
              const a0 = side ? p1 : p0, a1 = side ? p0 : p1;
              opaqueB.vert(wx + a0[0], y, wz + a0[1], u0 + EPS, v0 + TS - EPS, sk, bk, 235);
              opaqueB.vert(wx + a1[0], y, wz + a1[1], u0 + TS - EPS, v0 + TS - EPS, sk, bk, 235);
              opaqueB.vert(wx + a1[0], y + 1, wz + a1[1], u0 + TS - EPS, v0 + EPS, sk, bk, 235);
              opaqueB.vert(wx + a0[0], y + 1, wz + a0[1], u0 + EPS, v0 + EPS, sk, bk, 235);
            }
          }
          continue;
        }
        if (SHAPED[b]) {
          curRi = ri;
          const boxes = def.shape(m, nbFn);
          const out = def.translucent ? transB : opaqueB;
          for (const bx of boxes) {
            for (let f = 0; f < 6; f++) {
              const F = FACES[f], d = F.d;
              const onEdge = (f === 0 && bx[3] >= 1) || (f === 1 && bx[0] <= 0) || (f === 2 && bx[4] >= 1) ||
                (f === 3 && bx[1] <= 0) || (f === 4 && bx[5] >= 1) || (f === 5 && bx[2] <= 0);
              if (y === 0 && f === 3 && onEdge) continue;
              const ni = ri + d[0] + d[2] * RW + d[1] * RA;
              const ny = y + d[1];
              if (onEdge && ny < H && OPAQUE[rb[ni]]) continue;
              const [sk, bk] = ny < H && ny >= 0 ? (OPAQUE[rb[ni]] ? [rs[ri], rl[ri]] : [rs[ni], rl[ni]]) : lightAt(ni, ny);
              const t = tileFor(b, f, m);
              const u0 = (t % ATLAS_TILES) * TS, v0 = Math.floor(t / ATLAS_TILES) * TS;
              const sh = Math.round(F.shade * 255);
              for (let c = 0; c < 4; c++) {
                const p = F.corners[c].p;
                const px = p[0] ? bx[3] : bx[0], py = p[1] ? bx[4] : bx[1], pz = p[2] ? bx[5] : bx[2];
                let [tu, tv] = faceUV(F.a, F.s, px, py, pz);
                if (b === B.BED && F.a !== 1) tv -= 7 / 16;
                out.vert(wx + px, y + py, wz + pz, u0 + EPS + tu * (TS - 2 * EPS), v0 + EPS + tv * (TS - 2 * EPS),
                  Math.max(sk, 0) * 16, bk * 16, sh);
              }
            }
          }
          continue;
        }
        const front = (m & 7);
        for (let f = 0; f < 6; f++) {
          const F = FACES[f];
          const d = F.d;
          if (y === 0 && f === 3) continue;
          const ni = ri + d[0] + d[2] * RW + d[1] * RA;
          const nbk = (y + d[1] >= H) ? 0 : rb[ni];
          if (OPAQUE[nbk]) continue;
          if (def.glass && nbk === b) continue;
          if (b === B.ICE && nbk === B.ICE) continue;
          if (b === B.SPAWNER && nbk === b) continue;
          const t = tileFor(b, f, m, front);
          const u0 = (t % ATLAS_TILES) * TS, v0 = Math.floor(t / ATLAS_TILES) * TS;
          const atTop = y + d[1] >= H;
          for (let c = 0; c < 4; c++) {
            const C = F.corners[c];
            if (atTop) { ao[c] = 3; vs[c] = world.dim === 'nether' ? 0 : 15; vb[c] = 0; continue; }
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
            const skyTop = world.dim === 'nether' ? 0 : 15;
            let ss = rs[ni], sb = rl[ni], cnt = 1;
            if (!o1) { if (ok1) { ss += rs[i1]; sb += rl[i1]; } else { ss += skyTop; } cnt++; }
            if (!o2) { if (ok2) { ss += rs[i2]; sb += rl[i2]; } else { ss += skyTop; } cnt++; }
            if (!o3 && !(o1 && o2)) { if (ok3) { ss += rs[i3]; sb += rl[i3]; } else { ss += skyTop; } cnt++; }
            vs[c] = ss / cnt; vb[c] = sb / cnt;
          }
          const flip = ao[0] + ao[2] < ao[1] + ao[3];
          for (let k = 0; k < 4; k++) {
            const c = flip ? (k + 1) & 3 : k;
            const C = F.corners[c];
            const sh = Math.round(F.shade * AO_F[ao[c]] * 255);
            opaqueB.vert(wx + C.p[0], y + C.p[1], wz + C.p[2],
              u0 + (C.tu ? TS - EPS : EPS), v0 + (C.tv ? TS - EPS : EPS),
              Math.round(vs[c] * 16), Math.round(vb[c] * 16), sh);
          }
        }
      }
    }
  }

  function emitFluid(b, m, ri, wx, y, wz, H) {
    const out = b === B.WATER ? transB : opaqueB;
    const aboveSame = y + 1 < H && rb[ri + RA] === b;
    const level = m & 7, falling = m & 8;
    const h = aboveSame ? 1 : falling ? 0.9 : Math.max(0.12, 1 - (level + 1) / 9);
    const t = tileFor(b, 2, m);
    const u0 = (t % ATLAS_TILES) * TS, v0 = Math.floor(t / ATLAS_TILES) * TS;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f], d = F.d;
      if (y === 0 && f === 3) continue;
      const ny = y + d[1];
      const ni = ri + d[0] + d[2] * RW + d[1] * RA;
      const nbk = ny >= H ? 0 : rb[ni];
      if (f === 2) { if (aboveSame) continue; }
      else {
        if (nbk === b) continue;
        if (OPAQUE[nbk]) continue;
      }
      if (f !== 2 && b === B.WATER && nbk === B.ICE) continue;
      const L = ny >= 0 && ny < H && !OPAQUE[nbk] ? [rs[ni], rl[ni]] : [rs[ri], rl[ri]];
      const bk = Math.max(L[1], LIGHT_EMIT[b]);
      const sh = Math.round(F.shade * 255);
      for (let c = 0; c < 4; c++) {
        const p = F.corners[c].p;
        const py = p[1] ? h : 0;
        const [tu, tv] = faceUV(F.a, F.s, p[0], py, p[2]);
        out.vert(wx + p[0], y + py, wz + p[2], u0 + EPS + tu * (TS - 2 * EPS), v0 + EPS + tv * (TS - 2 * EPS), L[0] * 16, bk * 16, sh);
      }
    }
  }

  return {
    opaque: opaqueB.n ? opaqueB.take() : null, opaqueQuads: opaqueB.quads,
    water: transB.n ? transB.take() : null, waterQuads: transB.quads,
  };
}

// Ray vs AABB returning entry distance and axis/sign of the face hit
function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -Infinity, tmax = Infinity, axis = 0, sign = 0;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let i = 0; i < 3; i++) {
    const mn = b[i], mx = b[i + 3];
    if (Math.abs(d[i]) < 1e-12) { if (o[i] < mn || o[i] > mx) return null; continue; }
    let t1 = (mn - o[i]) / d[i], t2 = (mx - o[i]) / d[i];
    let s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return { t: Math.max(0, tmin), axis, sign };
}

// voxel raycast (DDA). returns {x,y,z, face:[nx,ny,nz], block, t}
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
    if (b !== B.AIR) {
      const def = BLOCKS[b];
      if (def.liquid) {
        if (pickLiquids) return { x, y, z, face, block: b, t };
      } else if (b === B.PORTAL) {
        // not targetable
      } else if (SHAPED[b] || CROSS[b] || b === B.REDSTONE_WIRE) {
        const boxes = selectionBoxes(b, world.getMeta(x, y, z), world.nbFn(x, y, z));
        let best = null;
        for (const bx of boxes) {
          const h = rayBox(ox - x, oy - y, oz - z, dx, dy, dz, bx.length === 6 ? [bx[0], bx[1], bx[2], bx[3], Math.max(bx[4], bx[1] + 0.06), bx[5]] : bx);
          if (h && (!best || h.t < best.t)) best = h;
        }
        if (best && best.t <= maxDist) {
          const fc = [0, 0, 0]; fc[best.axis] = best.sign;
          return { x, y, z, face: fc, block: b, t: best.t };
        }
      } else return { x, y, z, face, block: b, t };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; face = [-stepX, 0, 0]; }
    else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; face = [0, -stepY, 0]; }
    else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; face = [0, 0, -stepZ]; }
  }
  return null;
}
