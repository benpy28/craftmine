// Terrain generators: the overworld and the Cinderdeep (fiery underworld).
import { Noise, mulberry32, hash2 } from './noise.js';
import { B, CHUNK, HEIGHT, SEA } from './blocks.js';

export const idx = (x, y, z) => x | (z << 4) | (y << 8);
export const BIOME = { OCEAN: 0, BEACH: 1, PLAINS: 2, FOREST: 3, DESERT: 4, SNOW: 5, MOUNTAIN: 6, CINDER: 7 };
export const BIOME_NAMES = ['Ocean', 'Beach', 'Plains', 'Forest', 'Desert', 'Snowy Tundra', 'Mountains', 'Cinderdeep'];
export const SPAWNER_MOBS = ['shambler', 'bonewalker', 'crawler'];
export const LOOT_FLAG = 0x40;

function veinFill(bl, rnd, id, count, size, minY, maxY, replace = B.STONE) {
  for (let k = 0; k < count; k++) {
    let x = Math.floor(rnd() * 16), y = minY + Math.floor(rnd() * Math.max(1, maxY - minY)), z = Math.floor(rnd() * 16);
    for (let j = 0; j < size; j++) {
      if (x >= 0 && x < 16 && z >= 0 && z < 16 && y > 0 && y < HEIGHT) {
        const i = idx(x, y, z);
        if (bl[i] === replace) bl[i] = id;
      }
      const d = Math.floor(rnd() * 6);
      if (d === 0) x++; else if (d === 1) x--; else if (d === 2) y++; else if (d === 3) y--; else if (d === 4) z++; else z--;
    }
  }
}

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
    return { h, biome, det, temp };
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
    const bl = chunk.blocks, me = chunk.meta;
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
          top = r < 0.4 ? B.SAND : r < 0.65 ? B.GRAVEL : r < 0.78 ? B.CLAY : B.DIRT;
          filler = top === B.GRAVEL ? B.GRAVEL : top === B.CLAY ? B.CLAY : B.SAND; break;
        }
        case BIOME.BEACH: top = B.SAND; filler = B.SAND;
          if (h <= SEA && hash2(seed + 8, wx >> 2, wz >> 2) < 0.2) { top = B.CLAY; filler = B.CLAY; }
          break;
        case BIOME.DESERT: top = B.SAND; filler = B.SAND; fillDepth = 3; under = B.SANDSTONE; break;
        case BIOME.SNOW: top = h <= SEA ? B.DIRT : B.SNOW_GRASS; break;
        case BIOME.MOUNTAIN:
          if (h > 104) top = B.SNOW_GRASS;
          else if (col.det > 0.05) top = B.GRASS;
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
      for (let y = h + 1; y <= SEA; y++) bl[idx(x, y, z)] = (y === SEA && biome === BIOME.SNOW) ? B.ICE : B.WATER;
      // caves; below y=11 they fill with lava
      for (let y = 1; y < h; y++) {
        const i = idx(x, y, z);
        const b = bl[i];
        if (b === B.BEDROCK || b === B.WATER) continue;
        if (this.isCave(wx, y, wz, h)) bl[i] = y <= 10 ? B.LAVA : B.AIR;
      }
    }

    const rnd = mulberry32((seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) | 0);
    veinFill(bl, rnd, B.DIRT, 8, 24, 5, 100);
    veinFill(bl, rnd, B.GRAVEL, 6, 24, 5, 100);
    veinFill(bl, rnd, B.COAL_ORE, 18, 10, 5, 110);
    veinFill(bl, rnd, B.IRON_ORE, 14, 7, 4, 64);
    veinFill(bl, rnd, B.GOLD_ORE, 2, 7, 4, 32);
    veinFill(bl, rnd, B.REDSTONE_ORE, 6, 7, 4, 16);
    veinFill(bl, rnd, B.LAPIS_ORE, 1, 6, 8, 30);
    veinFill(bl, rnd, B.DIAMOND_ORE, 1, 6, 4, 16);
    {
      const c = cols[(8 + PAD) + (8 + PAD) * CW];
      if (c.biome === BIOME.MOUNTAIN) for (let k = 0; k < 4; k++) {
        const i = idx(Math.floor(rnd() * 16), 4 + Math.floor(rnd() * 28), Math.floor(rnd() * 16));
        if (bl[i] === B.STONE) bl[i] = B.EMERALD_ORE;
      }
    }

    // Dungeon
    if (rnd() < 0.07) this.dungeon(bl, me, rnd);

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

    // Plants, cacti, sugar cane, pumpkins, snow
    const at = (x, y, z) => (x < 0 || x > 15 || z < 0 || z > 15) ? -1 : bl[idx(x, y, z)];
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const col = cols[(x + PAD) + (z + PAD) * CW];
      const { h, biome } = col;
      if (h + 3 >= HEIGHT) continue;
      const wx = ox + x, wz = oz + z;
      const ti = idx(x, h, z), ai = idx(x, h + 1, z);
      if (biome === BIOME.SNOW && bl[ti] === B.SNOW_GRASS && bl[ai] === B.AIR) { bl[ai] = B.SNOW_LAYER; continue; }
      if (bl[ai] !== B.AIR || h < SEA) continue;
      const r = hash2(seed + 303, wx, wz);
      const tb = bl[ti];
      // sugar cane beside water
      if ((tb === B.GRASS || tb === B.SAND || tb === B.DIRT) && h <= SEA + 1 && r < 0.12 &&
        (at(x + 1, h, z) === B.WATER || at(x - 1, h, z) === B.WATER || at(x, h, z + 1) === B.WATER || at(x, h, z - 1) === B.WATER)) {
        const ch = 1 + Math.floor(hash2(seed + 404, wx, wz) * 3);
        for (let k = 1; k <= ch; k++) bl[idx(x, h + k, z)] = B.SUGAR_CANE;
        continue;
      }
      if (tb === B.GRASS) {
        const dense = biome === BIOME.PLAINS ? 0.16 : 0.09;
        if (r < dense) bl[ai] = B.TALL_GRASS;
        else if (r < dense + 0.012) bl[ai] = B.FLOWER_RED;
        else if (r < dense + 0.024) bl[ai] = B.FLOWER_YELLOW;
        else if (biome === BIOME.FOREST && r < dense + 0.034) bl[ai] = r < dense + 0.029 ? B.MUSHROOM_BROWN : B.MUSHROOM_RED;
        else if (r > 0.9985) { bl[ai] = B.PUMPKIN; me[ai] = [5, 1, 6, 2][Math.floor(r * 1e5) & 3]; }
        else if (biome === BIOME.FOREST && r > 0.997) bl[ai] = B.MELON;
      } else if (tb === B.SAND && biome === BIOME.DESERT) {
        if (r < 0.006 && x > 0 && x < 15 && z > 0 && z < 15) {
          const ch = 1 + Math.floor(hash2(seed + 404, wx, wz) * 3);
          for (let k = 1; k <= ch; k++) bl[idx(x, h + k, z)] = B.CACTUS;
        } else if (r < 0.016) bl[ai] = B.DEAD_BUSH;
      }
    }
  }

  dungeon(bl, me, rnd) {
    const cx = 4 + Math.floor(rnd() * 8), cz = 4 + Math.floor(rnd() * 8), cy = 12 + Math.floor(rnd() * 36);
    const R = 3;
    // require mostly solid surroundings
    let solid = 0, tot = 0;
    for (let y = cy - 1; y <= cy + 4; y++) for (let z = cz - R; z <= cz + R; z++) for (let x = cx - R; x <= cx + R; x++) {
      tot++; const b = bl[idx(x, y, z)];
      if (b !== B.AIR && b !== B.WATER && b !== B.LAVA) solid++;
    }
    if (solid < tot * 0.8) return;
    for (let y = cy - 1; y <= cy + 4; y++) for (let z = cz - R; z <= cz + R; z++) for (let x = cx - R; x <= cx + R; x++) {
      const i = idx(x, y, z);
      const wall = y === cy - 1 || y === cy + 4 || Math.abs(x - cx) === R || Math.abs(z - cz) === R;
      if (wall) bl[i] = (y === cy - 1 && rnd() < 0.6) || rnd() < 0.25 ? B.MOSSY_COBBLE : B.COBBLE;
      else bl[i] = B.AIR;
    }
    const si = idx(cx, cy, cz);
    bl[si] = B.SPAWNER; me[si] = Math.floor(rnd() * 3);
    const spots = [[cx - R + 1, cz], [cx + R - 1, cz], [cx, cz - R + 1], [cx, cz + R - 1]];
    const faces = [1, 2, 5, 6]; // face index + 1 pointing into the room
    const n = 1 + Math.floor(rnd() * 2);
    for (let k = 0; k < n; k++) {
      const s = Math.floor(rnd() * 4);
      const i = idx(spots[s][0], cy, spots[s][1]);
      bl[i] = B.CHEST; me[i] = faces[s] | LOOT_FLAG;
    }
    if (rnd() < 0.5) bl[idx(cx - R + 1, cy + 2, cz - R + 1)] = B.COBWEB;
    if (rnd() < 0.5) bl[idx(cx + R - 1, cy + 2, cz + R - 1)] = B.COBWEB;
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

// ---------------- The Cinderdeep ----------------
export const NETHER_LAVA = 31;
export class NetherGenerator {
  constructor(seed) {
    this.seed = seed ^ 0x1234567;
    this.n = new Noise(this.seed);
    this.n2 = new Noise(this.seed ^ 0x9e3779b9);
  }
  column() { return { h: 64, biome: BIOME.CINDER, det: 0 }; }
  density(wx, y, wz) {
    const a = this.n.noise3(wx / 52, y / 30, wz / 52) * 0.65 + this.n2.noise3(wx / 18, y / 12, wz / 18) * 0.35;
    const edge = Math.max(0, (Math.abs(y - 64) - 34) / 26);
    return a + edge * edge * 2.2 - 0.05;
  }
  generate(chunk) {
    const { cx, cz } = chunk;
    const bl = chunk.blocks;
    const ox = cx * 16, oz = cz * 16;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = ox + x, wz = oz + z;
      for (let y = 0; y < HEIGHT; y++) {
        let b;
        if (y === 0 || y === HEIGHT - 1) b = B.BEDROCK;
        else if (y < 5 && hash2(this.seed + y, wx, wz) < 0.6 - y * 0.12) b = B.BEDROCK;
        else if (y > HEIGHT - 6 && hash2(this.seed + y, wx, wz) < 0.6 - (HEIGHT - 1 - y) * 0.12) b = B.BEDROCK;
        else b = this.density(wx, y, wz) > 0 ? B.NETHERRACK : (y <= NETHER_LAVA ? B.LAVA : B.AIR);
        bl[idx(x, y, z)] = b;
      }
      // floor dressing: ash sand / gravel patches
      const patch = this.n2.noise2(wx / 22, wz / 22);
      for (let y = 2; y < HEIGHT - 2; y++) {
        const i = idx(x, y, z);
        if (bl[i] === B.NETHERRACK && bl[idx(x, y + 1, z)] === B.AIR) {
          if (patch > 0.45) { bl[i] = B.SOUL_SAND; if (bl[idx(x, y - 1, z)] === B.NETHERRACK) bl[idx(x, y - 1, z)] = B.SOUL_SAND; }
          else if (patch < -0.55 && y < 40) bl[i] = B.GRAVEL;
          else if (hash2(this.seed + 77, wx, wz + y) < 0.004) bl[idx(x, y + 1, z)] = B.FIRE;
          else if (hash2(this.seed + 78, wx, wz + y) < 0.006) bl[idx(x, y + 1, z)] = hash2(this.seed + 79, wx, wz) < 0.5 ? B.MUSHROOM_BROWN : B.MUSHROOM_RED;
        }
      }
    }
    const rnd = mulberry32((this.seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) | 0);
    veinFill(bl, rnd, B.QUARTZ_ORE, 14, 8, 10, 118, B.NETHERRACK);
    // glowstone clusters hanging from ceilings
    for (let k = 0; k < 3; k++) {
      const x = 2 + Math.floor(rnd() * 12), z = 2 + Math.floor(rnd() * 12);
      for (let y = 118; y > 40; y--) {
        if (bl[idx(x, y, z)] === B.NETHERRACK && bl[idx(x, y - 1, z)] === B.AIR) {
          let gx = x, gy = y - 1, gz = z;
          for (let j = 0; j < 40; j++) {
            if (gx >= 0 && gx < 16 && gz >= 0 && gz < 16 && gy > 32) {
              const i = idx(gx, gy, gz);
              if (bl[i] === B.AIR) bl[i] = B.GLOWSTONE;
            }
            gx = x + Math.floor(rnd() * 5) - 2; gz = z + Math.floor(rnd() * 5) - 2; gy = y - 1 - Math.floor(rnd() * 5);
          }
          break;
        }
      }
    }
  }
}
