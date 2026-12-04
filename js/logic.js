// Block behaviour: flowing fluids, redstone, crops and other random ticks, fire, portals.
import { B, BLOCKS, OPAQUE, SOLID, FULL, HEIGHT, F4_DIR } from './blocks.js';
import { FACE_DIRS, fluidDelay } from './world.js';

const H4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class BlockLogic {
  constructor(game) {
    this.game = game;
    this.rsQueue = [];
    this.rsBusy = false;
  }
  get w() { return this.game.world; }

  // ---------- scheduled ticks ----------
  scheduled(x, y, z) {
    const w = this.w, id = w.getBlock(x, y, z);
    const d = BLOCKS[id];
    if (d.liquid) return this.fluidTick(x, y, z, id);
    if (id === B.REDSTONE_TORCH || id === B.REDSTONE_TORCH_OFF) return this.torchTick(x, y, z, id);
    if (id === B.BUTTON && (w.getMeta(x, y, z) & 8)) {
      w.setMeta(x, y, z, w.getMeta(x, y, z) & 7);
      this.game.sound.play('click');
      this.rsUpdate(x, y, z);
      const a = FACE_DIRS[w.getMeta(x, y, z) & 7];
      this.rsUpdate(x + a[0], y + a[1], z + a[2]);
      return;
    }
    if (id === B.PRESSURE_PLATE && (w.getMeta(x, y, z) & 1)) {
      if (!this.game.entityOnPlate(x, y, z)) {
        w.setMeta(x, y, z, 0);
        this.game.sound.play('click');
        this.rsUpdate(x, y, z); this.rsUpdate(x, y - 1, z);
      } else w.schedule(x, y, z, 10);
      return;
    }
    if (id === B.FIRE) return this.fireTick(x, y, z);
  }

  // ---------- fluids ----------
  level(id, x, y, z) {
    // effective level of a neighbour for spreading: -1 if not this fluid
    const w = this.w;
    if (w.getBlock(x, y, z) !== id) return -1;
    const m = w.getMeta(x, y, z);
    return m & 8 ? 0 : m & 7;
  }
  canFlowInto(b) {
    if (b === B.AIR) return true;
    const d = BLOCKS[b];
    return !d.liquid && (d.flowBreaks || d.replaceable) && b !== B.PORTAL;
  }
  fluidTick(x, y, z, id) {
    const w = this.w, g = this.game;
    let m = w.getMeta(x, y, z);
    const drop = id === B.WATER ? 1 : w.dim === 'nether' ? 1 : 2;
    // lava meeting water hardens
    if (id === B.LAVA) {
      for (let k = 0; k < 6; k++) {
        if (k === 3) continue;
        const d = FACE_DIRS[k];
        if (w.getBlock(x + d[0], y + d[1], z + d[2]) === B.WATER) {
          w.setBlock(x, y, z, m === 0 ? B.OBSIDIAN : B.COBBLE);
          g.sound.play('fizz');
          g.particles(x + 0.5, y + 1, z + 0.5, 'smoke', 6);
          return;
        }
      }
    }
    if (m !== 0) {
      let nm;
      if (w.getBlock(x, y + 1, z) === id) nm = 8;
      else {
        let min = 99, sources = 0;
        for (const [dx, dz] of H4) {
          const lv = this.level(id, x + dx, y, z + dz);
          if (lv < 0) continue;
          if (lv === 0 && w.getMeta(x + dx, y, z + dz) === 0) sources++;
          if (lv < min) min = lv;
        }
        nm = min + drop;
        if (id === B.WATER && sources >= 2) {
          const below = w.getBlock(x, y - 1, z);
          if (SOLID[below] || (below === B.WATER && w.getMeta(x, y - 1, z) === 0)) nm = 0;
        }
      }
      if (nm > 7) { w.setBlock(x, y, z, B.AIR); return; }
      if (nm !== m) {
        w.setBlock(x, y, z, id, nm);
        m = nm;
      }
    }
    // spread
    const below = w.getBlock(x, y - 1, z);
    if (y > 0 && this.canFlowInto(below)) { this.flowInto(x, y - 1, z, id, 8, below); return; }
    if (y > 0 && below !== id && BLOCKS[below].liquid) {
      // water falling on lava (or the other way) turns it to stone
      if (id === B.WATER) { w.setBlock(x, y - 1, z, w.getMeta(x, y - 1, z) === 0 ? B.OBSIDIAN : B.STONE); g.sound.play('fizz'); }
      else { w.setBlock(x, y - 1, z, B.STONE); g.sound.play('fizz'); }
      return;
    }
    if (below === id && !(m & 8) && m !== 0) return; // flowing water above more water: no sideways spread
    const lv = m & 8 ? 0 : m & 7;
    const nl = lv + drop;
    if (nl > 7) return;
    // prefer directions that lead to a drop within 4 blocks (like real streams)
    let dirs = H4.filter(([dx, dz]) => {
      const b = w.getBlock(x + dx, y, z + dz);
      return this.canFlowInto(b) || (b === id && this.level(id, x + dx, y, z + dz) > nl);
    });
    const dist = dirs.map(([dx, dz]) => this.dropDistance(x + dx, y, z + dz, dx, dz, 4));
    const best = Math.min(...dist, 99);
    if (best < 99) dirs = dirs.filter((_, i) => dist[i] === best);
    for (const [dx, dz] of dirs) {
      const b = w.getBlock(x + dx, y, z + dz);
      if (BLOCKS[b].liquid && b !== id) continue;
      this.flowInto(x + dx, y, z + dz, id, nl, b);
    }
  }
  dropDistance(x, y, z, fdx, fdz, max) {
    const w = this.w;
    for (let i = 0; i < max; i++) {
      const b = w.getBlock(x, y, z);
      if (!this.canFlowInto(b) && b !== B.WATER && b !== B.LAVA) return 99;
      if (this.canFlowInto(w.getBlock(x, y - 1, z))) return i;
      x += fdx; z += fdz;
    }
    return 99;
  }
  flowInto(x, y, z, id, meta, cur) {
    const w = this.w;
    if (cur === id) { if (this.level(id, x, y, z) > (meta & 8 ? 0 : meta)) w.setBlock(x, y, z, id, meta); return; }
    if (cur !== B.AIR) {
      const cm = w.getMeta(x, y, z);
      w.setBlock(x, y, z, B.AIR);
      this.game.popBlock(x, y, z, cur, cm);
    }
    w.setBlock(x, y, z, id, meta);
  }

  // ---------- redstone ----------
  // A source component's power going into the block at offset (dx,dy,dz) from it
  emits(x, y, z, dx, dy, dz) {
    const w = this.w, id = w.getBlock(x, y, z);
    switch (id) {
      case B.REDSTONE_BLOCK: return 15;
      case B.REDSTONE_TORCH: return dy === -1 ? 0 : 15; // not into the block it stands on
      case B.LEVER: case B.BUTTON: return (w.getMeta(x, y, z) & 8) ? 15 : 0;
      case B.PRESSURE_PLATE: return (w.getMeta(x, y, z) & 1) ? 15 : 0;
      case B.REDSTONE_WIRE: {
        const p = w.getMeta(x, y, z) & 15;
        if (!p) return 0;
        if (dy === -1) return p;
        if (dy !== 0) return 0;
        return this.wirePoints(x, y, z, dx, dz) ? p : 0;
      }
    }
    return 0;
  }
  // components a wire visually connects to
  wireConnects(x, y, z, dx, dz) {
    const w = this.w, b = w.getBlock(x + dx, y, z + dz);
    if (b === B.REDSTONE_WIRE || b === B.REDSTONE_TORCH || b === B.REDSTONE_TORCH_OFF || b === B.LEVER || b === B.BUTTON ||
      b === B.PRESSURE_PLATE || b === B.REDSTONE_BLOCK) return true;
    if (!OPAQUE[w.getBlock(x, y + 1, z)] && w.getBlock(x + dx, y + 1, z + dz) === B.REDSTONE_WIRE) return true;
    if (!OPAQUE[b] && w.getBlock(x + dx, y - 1, z + dz) === B.REDSTONE_WIRE) return true;
    return false;
  }
  wirePoints(x, y, z, dx, dz) {
    const c = H4.map(([ax, az]) => this.wireConnects(x, y, z, ax, az));
    const n = c.filter(Boolean).length;
    const i = H4.findIndex(([ax, az]) => ax === dx && az === dz);
    if (n === 0) return true;
    if (n === 1) { const j = c.indexOf(true); return i === j || i === (j ^ 1); }
    return c[i];
  }
  // block strongly powered (by a source attached to it, not by dust)
  strong(x, y, z) {
    const w = this.w;
    if (!FULL[w.getBlock(x, y, z)]) return false;
    if (w.getBlock(x, y - 1, z) === B.REDSTONE_TORCH) return true;
    if (w.getBlock(x, y + 1, z) === B.PRESSURE_PLATE && (w.getMeta(x, y + 1, z) & 1)) return true;
    for (let k = 0; k < 6; k++) {
      const d = FACE_DIRS[k], nx = x + d[0], ny = y + d[1], nz = z + d[2];
      const b = w.getBlock(nx, ny, nz);
      if (b === B.LEVER || b === B.BUTTON) {
        const m = w.getMeta(nx, ny, nz);
        const a = FACE_DIRS[m & 7];
        if ((m & 8) && nx + a[0] === x && ny + a[1] === y && nz + a[2] === z) return true;
      }
    }
    return false;
  }
  // block powered by anything (strong, or dust on top / pointing in)
  blockPowered(x, y, z) {
    if (this.strong(x, y, z)) return true;
    const w = this.w;
    if (!FULL[w.getBlock(x, y, z)]) return false;
    for (let k = 0; k < 6; k++) {
      const d = FACE_DIRS[k], nx = x + d[0], ny = y + d[1], nz = z + d[2];
      if (w.getBlock(nx, ny, nz) === B.REDSTONE_WIRE && this.emits(nx, ny, nz, -d[0], -d[1], -d[2]) > 0) return true;
    }
    return false;
  }
  // does a consumer at x,y,z receive power?
  powered(x, y, z) {
    for (let k = 0; k < 6; k++) {
      const d = FACE_DIRS[k], nx = x + d[0], ny = y + d[1], nz = z + d[2];
      if (this.emits(nx, ny, nz, -d[0], -d[1], -d[2]) > 0) return true;
      if (this.blockPowered(nx, ny, nz)) return true;
    }
    return false;
  }
  wireSource(x, y, z) {
    const w = this.w;
    for (let k = 0; k < 6; k++) {
      const d = FACE_DIRS[k], nx = x + d[0], ny = y + d[1], nz = z + d[2];
      const b = w.getBlock(nx, ny, nz);
      if (b !== B.REDSTONE_WIRE && this.emits(nx, ny, nz, -d[0], -d[1], -d[2]) > 0) return true;
      if (this.strong(nx, ny, nz)) return true;
    }
    return false;
  }
  wireNeighbours(x, y, z) {
    const w = this.w, out = [];
    const upOpen = !OPAQUE[w.getBlock(x, y + 1, z)];
    for (const [dx, dz] of H4) {
      const nx = x + dx, nz = z + dz;
      if (w.getBlock(nx, y, nz) === B.REDSTONE_WIRE) out.push([nx, y, nz]);
      if (upOpen && w.getBlock(nx, y + 1, nz) === B.REDSTONE_WIRE) out.push([nx, y + 1, nz]);
      if (!OPAQUE[w.getBlock(nx, y, nz)] && w.getBlock(nx, y - 1, nz) === B.REDSTONE_WIRE) out.push([nx, y - 1, nz]);
    }
    return out;
  }

  // Something changed at x,y,z: refresh redstone nearby
  rsUpdate(x, y, z) {
    this.rsQueue.push([x, y, z]);
    if (this.rsBusy) return;
    this.rsBusy = true;
    let guard = 0;
    try {
      while (this.rsQueue.length && guard++ < 2000) {
        const [qx, qy, qz] = this.rsQueue.shift();
        this.rsProcess(qx, qy, qz);
      }
    } finally { this.rsBusy = false; this.rsQueue.length = 0; }
  }
  rsProcess(x, y, z) {
    const w = this.w;
    // 1. collect wire networks touching the area
    const seen = new Set(), net = [];
    const startCells = [];
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (w.getBlock(x + dx, y + dy, z + dz) === B.REDSTONE_WIRE) startCells.push([x + dx, y + dy, z + dz]);
    }
    for (let k = 0; k < 6; k++) { // reach a bit further through solid blocks
      const d = FACE_DIRS[k];
      for (let j = 0; j < 6; j++) {
        const e = FACE_DIRS[j];
        const px = x + d[0] + e[0], py = y + d[1] + e[1], pz = z + d[2] + e[2];
        if (w.getBlock(px, py, pz) === B.REDSTONE_WIRE) startCells.push([px, py, pz]);
      }
    }
    const stack = [...startCells];
    while (stack.length && net.length < 1024) {
      const c = stack.pop();
      const key = c.join(',');
      if (seen.has(key)) continue;
      seen.add(key); net.push(c);
      for (const n of this.wireNeighbours(c[0], c[1], c[2])) if (!seen.has(n.join(','))) stack.push(n);
    }
    // 2. relax power levels
    const lvl = new Map();
    const q = [];
    for (const c of net) {
      const key = c.join(',');
      if (this.wireSourceNoWire(c[0], c[1], c[2])) { lvl.set(key, 15); q.push(c); } else lvl.set(key, 0);
    }
    while (q.length) {
      const c = q.shift();
      const l = lvl.get(c.join(',')) - 1;
      if (l <= 0) continue;
      for (const n of this.wireNeighbours(c[0], c[1], c[2])) {
        const k = n.join(',');
        if (lvl.has(k) && lvl.get(k) < l) { lvl.set(k, l); q.push(n); }
      }
    }
    const changed = [];
    for (const c of net) {
      const nl = lvl.get(c.join(','));
      if ((w.getMeta(c[0], c[1], c[2]) & 15) !== nl) { w.setMeta(c[0], c[1], c[2], nl); changed.push(c); }
    }
    // 3. consumers next to the area or to changed dust
    const spots = [[x, y, z], ...changed];
    const cons = new Set();
    for (const [sx, sy, sz] of spots) {
      for (let dy = -2; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 2) continue;
        cons.add(`${sx + dx},${sy + dy},${sz + dz}`);
      }
    }
    for (const key of cons) {
      const [cx, cy, cz] = key.split(',').map(Number);
      this.updateConsumer(cx, cy, cz);
    }
  }
  wireSourceNoWire(x, y, z) {
    const w = this.w;
    for (let k = 0; k < 6; k++) {
      const d = FACE_DIRS[k], nx = x + d[0], ny = y + d[1], nz = z + d[2];
      const b = w.getBlock(nx, ny, nz);
      if (b === B.REDSTONE_WIRE) continue;
      if (this.emits(nx, ny, nz, -d[0], -d[1], -d[2]) > 0) return true;
      if (this.strong(nx, ny, nz)) return true;
    }
    return false;
  }
  updateConsumer(x, y, z) {
    const w = this.w, g = this.game, id = w.getBlock(x, y, z);
    switch (id) {
      case B.LAMP: if (this.powered(x, y, z)) w.setBlock(x, y, z, B.LAMP_ON); break;
      case B.LAMP_ON: if (!this.powered(x, y, z)) w.setBlock(x, y, z, B.LAMP); break;
      case B.TNT: if (this.powered(x, y, z)) g.igniteTNT(x, y, z); break;
      case B.REDSTONE_TORCH: case B.REDSTONE_TORCH_OFF: {
        const want = !this.blockPowered(x, y - 1, z);
        if (want !== (id === B.REDSTONE_TORCH)) w.schedule(x, y, z, 2);
        break;
      }
      case B.DOOR_WOOD: case B.DOOR_IRON: {
        const m = w.getMeta(x, y, z);
        if (m & 8) break; // handle from the bottom half
        const on = this.powered(x, y, z) || this.powered(x, y + 1, z);
        const prev = this.doorPower.get(`${x},${y},${z}`) || false;
        if (on !== prev) {
          this.doorPower.set(`${x},${y},${z}`, on);
          if (on !== !!(m & 4)) g.toggleDoor(x, y, z, on);
        }
        break;
      }
      case B.TRAPDOOR: case B.FENCE_GATE: {
        const m = w.getMeta(x, y, z), on = this.powered(x, y, z);
        const key = `${x},${y},${z}`, prev = this.doorPower.get(key) || false;
        if (on !== prev) {
          this.doorPower.set(key, on);
          if (on !== !!(m & 4)) { w.setMeta(x, y, z, on ? m | 4 : m & ~4); g.sound.play('door'); }
        }
        break;
      }
    }
  }
  get doorPower() { if (!this._dp) this._dp = new Map(); return this._dp; }
  torchTick(x, y, z, id) {
    const w = this.w;
    const want = !this.blockPowered(x, y - 1, z);
    if (want === (id === B.REDSTONE_TORCH)) return;
    // burnout guard: too many flips in a short time
    const key = `${x},${y},${z}`, now = this.w.tickNo;
    const hist = (this.flips ||= new Map()).get(key) || [];
    const recent = hist.filter(t => now - t < 60);
    if (recent.length > 8) { w.schedule(x, y, z, 160); this.flips.set(key, []); return; }
    recent.push(now); this.flips.set(key, recent);
    w.setBlock(x, y, z, want ? B.REDSTONE_TORCH : B.REDSTONE_TORCH_OFF);
  }

  // Called by the world after any block change
  onChange(x, y, z, old, id) {
    const w = this.w;
    const rs = (b) => b === B.REDSTONE_WIRE || b === B.REDSTONE_TORCH || b === B.REDSTONE_TORCH_OFF || b === B.LEVER ||
      b === B.BUTTON || b === B.PRESSURE_PLATE || b === B.REDSTONE_BLOCK || b === B.LAMP || b === B.LAMP_ON ||
      b === B.TNT || b === B.DOOR_IRON || b === B.DOOR_WOOD || b === B.TRAPDOOR || b === B.FENCE_GATE;
    let near = rs(old) || rs(id);
    if (!near) {
      outer: for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 2) continue;
        if (rs(w.getBlock(x + dx, y + dy, z + dz))) { near = true; break outer; }
      }
    }
    if (near) this.rsUpdate(x, y, z);
    if (id === B.FIRE) w.schedule(x, y, z, 30 + Math.floor(Math.random() * 10));
  }

  // ---------- random ticks ----------
  randomTick(x, y, z, id, meta) {
    const w = this.w, g = this.game;
    const lightAbove = () => { const [s, b] = w.getLight(x, y + 1, z); return Math.max(Math.round(s * g.daylight), b); };
    switch (id) {
      case B.GRASS: case B.SNOW_GRASS: {
        const above = w.getBlock(x, y + 1, z);
        if (OPAQUE[above] || BLOCKS[above].liquid) { w.setBlock(x, y, z, B.DIRT); return; }
        if (lightAbove() < 9) return;
        for (let i = 0; i < 4; i++) {
          const nx = x + rint(-1, 1), ny = y + rint(-3, 1), nz = z + rint(-1, 1);
          if (w.getBlock(nx, ny, nz) !== B.DIRT) continue;
          const ab = w.getBlock(nx, ny + 1, nz);
          if (OPAQUE[ab] || BLOCKS[ab].liquid) continue;
          if (w.getLight(nx, ny + 1, nz)[0] >= 4) w.setBlock(nx, ny, nz, B.GRASS);
        }
        return;
      }
      case B.LEAVES: case B.PINE_LEAVES:
        if (meta & 4) return;
        if (!this.nearLog(x, y, z)) { w.setBlock(x, y, z, B.AIR); g.popBlock(x, y, z, id, meta); }
        return;
      case B.SAPLING:
        if (lightAbove() >= 9 && Math.random() < 0.14) w.growTree(x, y, z);
        return;
      case B.WHEAT: {
        if (meta >= 7 || lightAbove() < 9) return;
        const wet = w.getMeta(x, y - 1, z) & 1;
        if (Math.random() < (wet ? 0.35 : 0.15)) w.setMeta(x, y, z, meta + 1);
        return;
      }
      case B.FARMLAND: {
        const wet = this.waterNear(x, y, z);
        if (wet && !(meta & 1)) w.setMeta(x, y, z, 1);
        else if (!wet && (meta & 1)) w.setMeta(x, y, z, 0);
        else if (!wet && w.getBlock(x, y + 1, z) !== B.WHEAT && Math.random() < 0.3) w.setBlock(x, y, z, B.DIRT);
        if (g.raining && w.getLight(x, y + 1, z)[0] >= 15 && !(meta & 1)) w.setMeta(x, y, z, 1);
        return;
      }
      case B.SUGAR_CANE: case B.CACTUS: {
        if (w.getBlock(x, y + 1, z) !== B.AIR) return;
        let h = 1;
        while (h < 3 && w.getBlock(x, y - h, z) === id) h++;
        if (h >= 3) return;
        if (meta >= 7) { w.setMeta(x, y, z, 0, false); w.setBlock(x, y + 1, z, id); }
        else w.setMeta(x, y, z, meta + 1, false);
        return;
      }
      case B.ICE: if (w.getLight(x, y + 1, z)[1] > 11) w.setBlock(x, y, z, B.WATER); return;
      case B.SNOW_LAYER: if (w.getLight(x, y, z)[1] > 11) w.setBlock(x, y, z, B.AIR); return;
      case B.LAVA: {
        if (Math.random() > 0.3) return;
        for (let i = 0; i < 3; i++) {
          const nx = x + rint(-1, 1), ny = y + 1, nz = z + rint(-1, 1);
          const b = w.getBlock(nx, ny, nz);
          if (b === B.AIR && this.flammableNear(nx, ny, nz)) { w.setBlock(nx, ny, nz, B.FIRE); return; }
          if (OPAQUE[b]) return;
        }
        return;
      }
      case B.FIRE: this.fireTick(x, y, z); return;
      case B.MUSHROOM_BROWN: case B.MUSHROOM_RED: {
        if (Math.random() > 0.04 || lightAbove() > 12) return;
        const nx = x + rint(-1, 1), nz = z + rint(-1, 1);
        if (w.getBlock(nx, y, nz) === B.AIR && FULL[w.getBlock(nx, y - 1, nz)]) w.setBlock(nx, y, nz, id);
        return;
      }
    }
  }
  nearLog(x, y, z) {
    const w = this.w;
    const seen = new Set([`${x},${y},${z}`]);
    let frontier = [[x, y, z]];
    for (let d = 0; d < 5; d++) {
      const next = [];
      for (const [cx, cy, cz] of frontier) {
        for (const dir of FACE_DIRS) {
          const nx = cx + dir[0], ny = cy + dir[1], nz = cz + dir[2];
          const k = `${nx},${ny},${nz}`;
          if (seen.has(k)) continue;
          seen.add(k);
          const b = w.getBlock(nx, ny, nz);
          if (b === B.LOG || b === B.PINE_LOG) return true;
          if (BLOCKS[b].leaves) next.push([nx, ny, nz]);
        }
      }
      frontier = next;
    }
    return !w.isLoaded(x + 5, z + 5) || !w.isLoaded(x - 5, z - 5); // don't decay at unloaded edges
  }
  waterNear(x, y, z) {
    const w = this.w;
    for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++)
      if (w.getBlock(x + dx, y + dy, z + dz) === B.WATER) return true;
    return false;
  }
  flammableNear(x, y, z) {
    for (const d of FACE_DIRS) if (BLOCKS[this.w.getBlock(x + d[0], y + d[1], z + d[2])].flammable) return true;
    return false;
  }

  // ---------- fire ----------
  fireTick(x, y, z) {
    const w = this.w, g = this.game;
    if (w.getBlock(x, y, z) !== B.FIRE) return;
    const below = w.getBlock(x, y - 1, z);
    const eternal = below === B.NETHERRACK;
    const age = w.getMeta(x, y, z);
    const rainedOn = g.raining && w.getLight(x, y, z)[0] >= 15;
    if (rainedOn && Math.random() < 0.6) { w.setBlock(x, y, z, B.AIR); return; }
    if (!eternal) {
      if (!this.flammableNear(x, y, z)) {
        if (!SOLID[below] || age > 3) { w.setBlock(x, y, z, B.AIR); return; }
      }
      if (age < 15) w.setMeta(x, y, z, age + 1, false);
      if (age >= 15 && Math.random() < 0.25) { w.setBlock(x, y, z, B.AIR); return; }
      // burn neighbours
      for (const d of FACE_DIRS) {
        const nx = x + d[0], ny = y + d[1], nz = z + d[2];
        const b = w.getBlock(nx, ny, nz);
        if (!BLOCKS[b].flammable || Math.random() > 0.12) continue;
        if (b === B.TNT) { g.igniteTNT(nx, ny, nz); continue; }
        w.setBlock(nx, ny, nz, Math.random() < 0.4 && !rainedOn ? B.FIRE : B.AIR);
      }
      // spread to nearby air next to fuel
      for (let i = 0; i < 2; i++) {
        const nx = x + rint(-1, 1), ny = y + rint(-1, 2), nz = z + rint(-1, 1);
        if (w.getBlock(nx, ny, nz) === B.AIR && this.flammableNear(nx, ny, nz) && Math.random() < 0.3) w.setBlock(nx, ny, nz, B.FIRE);
      }
    }
    w.schedule(x, y, z, 30 + Math.floor(Math.random() * 10));
  }

  // ---------- portals ----------
  // Try to light a portal from an air block inside an obsidian frame. Returns true if made.
  tryPortal(x, y, z) {
    const w = this.w;
    for (const axis of [0, 1]) {
      const dx = axis ? 0 : 1, dz = axis ? 1 : 0;
      // walk down to frame bottom
      let by = y;
      while (by > 0 && w.getBlock(x, by - 1, z) !== B.OBSIDIAN && by > y - 22) {
        if (!this.portalAir(w.getBlock(x, by - 1, z))) break;
        by--;
      }
      if (w.getBlock(x, by - 1, z) !== B.OBSIDIAN) continue;
      // walk to left edge
      let lx = x, lz = z, n = 0;
      while (this.portalAir(w.getBlock(lx - dx, by, lz - dz)) && n++ < 22) { lx -= dx; lz -= dz; }
      if (w.getBlock(lx - dx, by, lz - dz) !== B.OBSIDIAN) continue;
      let width = 0;
      while (this.portalAir(w.getBlock(lx + dx * width, by, lz + dz * width)) && width < 22) width++;
      if (width < 2 || width > 21 || w.getBlock(lx + dx * width, by, lz + dz * width) !== B.OBSIDIAN) continue;
      let height = 0;
      while (this.portalAir(w.getBlock(lx, by + height, lz)) && height < 22) height++;
      if (height < 3 || height > 21) continue;
      let ok = true;
      for (let h = 0; h < height && ok; h++) {
        if (w.getBlock(lx - dx, by + h, lz - dz) !== B.OBSIDIAN || w.getBlock(lx + dx * width, by + h, lz + dz * width) !== B.OBSIDIAN) ok = false;
        for (let i = 0; i < width && ok; i++) if (!this.portalAir(w.getBlock(lx + dx * i, by + h, lz + dz * i))) ok = false;
      }
      for (let i = 0; i < width && ok; i++) {
        if (w.getBlock(lx + dx * i, by - 1, lz + dz * i) !== B.OBSIDIAN || w.getBlock(lx + dx * i, by + height, lz + dz * i) !== B.OBSIDIAN) ok = false;
      }
      if (!ok) continue;
      for (let h = 0; h < height; h++) for (let i = 0; i < width; i++) w.setBlock(lx + dx * i, by + h, lz + dz * i, B.PORTAL, axis);
      return true;
    }
    return false;
  }
  portalAir(b) { return b === B.AIR || b === B.FIRE; }
}

function rint(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
export { F4_DIR, HEIGHT, fluidDelay };
