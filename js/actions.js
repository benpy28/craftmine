// Player actions: mining, placing, using items, combat, explosions, portals, XP, chat commands.
// Mixed into Game.prototype.
import { B, I, BLOCKS, ITEMS, SOLID, OPAQUE, FULL, CROSS, HEIGHT, itemDef, breakInfo, isBlockItem, F4_DIR, toolId, armorId } from './blocks.js';
import { raycast, FACE_DIRS } from './world.js';
import { collide, Mob, ItemDrop, Projectile, XPOrb, PrimedTNT, Particle, MOB_TYPES } from './entities.js';
import { stack, maxStack, enchLevel, ENCH, enchName } from './crafting.js';
import { tileFor } from './textures.js';
import { SPAWNER_MOBS, LOOT_FLAG } from './gen.js';

const $ = (id) => document.getElementById(id);
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const faceIndex = (n) => n[0] > 0 ? 0 : n[0] < 0 ? 1 : n[1] > 0 ? 2 : n[1] < 0 ? 3 : n[2] > 0 ? 4 : 5;
const f4Of = (dx, dz) => Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
const NIGHT_START = 12500, NIGHT_END = 23500;

export function xpForLevel(l) { return l <= 15 ? 2 * l + 7 : l <= 30 ? 5 * l - 38 : 9 * l - 158; }
export function totalXpAt(l) { let t = 0; for (let i = 0; i < l; i++) t += xpForLevel(i); return t; }

export const Actions = {
  // ---------------- XP ----------------
  recalcXP() {
    const p = this.player;
    let l = 0, rem = p.xpTotal || 0;
    while (rem >= xpForLevel(l)) { rem -= xpForLevel(l); l++; }
    p.xpLevel = l; p.xpProgress = rem / xpForLevel(l);
  },
  addXP(n) {
    const p = this.player, before = p.xpLevel;
    p.xpTotal = (p.xpTotal || 0) + n;
    this.recalcXP();
    if (p.xpLevel > before) this.sound.play('levelup');
  },
  spendLevels(n) {
    const p = this.player;
    const lvl = Math.max(0, p.xpLevel - n);
    p.xpTotal = totalXpAt(lvl) + Math.floor(p.xpProgress * xpForLevel(lvl));
    this.recalcXP();
  },
  spawnXP(x, y, z, n) {
    while (n > 0) {
      const v = n >= 17 ? 17 : n >= 7 ? 7 : n >= 3 ? 3 : 1;
      this.orbs.push(new XPOrb(x, y, z, v));
      n -= v;
    }
  },

  particles(x, y, z, kind, n, tile) {
    for (let i = 0; i < n; i++) this.parts.push(new Particle(x + (Math.random() - 0.5) * 0.5, y + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * 0.5, kind, tile));
  },

  // ---------------- Combat ----------------
  targetMob(maxDist) {
    const [ox, oy, oz] = this.eyePos(), [dx, dy, dz] = this.lookDir();
    let best = null, bestT = maxDist;
    for (const m of this.mobs) {
      if (m.dead) continue;
      const hw = m.w / 2 + 0.1;
      const t = rayAABB(ox, oy, oz, dx, dy, dz, m.x - hw, m.y, m.z - hw, m.x + hw, m.y + m.h, m.z + hw);
      if (t !== null && t < bestT) { bestT = t; best = m; }
    }
    return best ? { mob: best, t: bestT } : null;
  },

  attackOrStartMine() {
    const p = this.player;
    const mt = this.targetMob(3.5);
    const bt = this.target;
    if (mt && (!bt || mt.t < bt.t)) {
      const held = this.inv.slots[p.selected];
      const def = held ? itemDef(held.id) : null;
      let dmg = def && def.tool ? def.tool.damage : 1;
      dmg += enchLevel(held, 'sharpness') * 1.25;
      if (!p.onGround && p.vy < 0 && !p.onLadder && !p.inWater) { dmg *= 1.5; this.particles(mt.mob.x, mt.mob.y + mt.mob.h * 0.7, mt.mob.z, 'crit', 6); }
      let kb = 1 + enchLevel(held, 'knockback') * 0.8 + (p.sprint ? 0.6 : 0);
      this.lootingLevel = enchLevel(held, 'looting');
      if (mt.mob.damage(Math.floor(dmg), this, p.x, p.z, 'player', kb)) {
        this.markPlayerHit(mt.mob);
        const fa = enchLevel(held, 'fire_aspect');
        if (fa) mt.mob.fireT = fa * 4;
        this.damageHeld(def && def.tool && (def.tool.type === 'sword') ? 1 : 2);
        p.exhaustion += 0.3;
        if (p.sprint) p.sprint = false;
      }
      this.lootingLevel = 0;
      this.mouse.left = false;
    }
  },
  markPlayerHit(m) { m.lastPlayerHit = performance.now(); },
  recentPlayerHit(m) { return m.lastPlayerHit && performance.now() - m.lastPlayerHit < 5000; },

  damageHeld(n) {
    const p = this.player;
    if (p.mode === 'creative') return;
    const s = this.inv.slots[p.selected];
    if (!s) return;
    const def = itemDef(s.id);
    const max = def && (def.tool ? def.tool.durability : def.durability);
    if (!max) return;
    const ub = enchLevel(s, 'unbreaking');
    for (let i = 0; i < n; i++) if (Math.random() < 1 / (ub + 1)) s.dmg = (s.dmg || 0) + 1;
    if (s.dmg >= max) { this.inv.slots[p.selected] = null; this.sound.play('break'); this.ui.message(def.name + ' broke!'); }
  },

  protLevel(cause) {
    let epf = 0;
    for (const a of this.inv.armor) {
      if (!a) continue;
      const pr = enchLevel(a, 'protection');
      epf += Math.floor((6 + pr * pr) * 0.75 / 3 * (pr ? 1 : 0));
      if (cause === 'fire' || cause === 'lava') { const fp = enchLevel(a, 'fire_prot'); epf += Math.floor((6 + fp * fp) * 1.25 / 3 * (fp ? 1 : 0)); }
    }
    return Math.min(20, epf);
  },

  hurtPlayer(n, fromX, fromZ, cause = 'mob') {
    const p = this.player;
    if (p.mode === 'creative' || p.dead || n <= 0) return;
    if (p.invuln > 0 && cause !== 'void') return;
    if (this.difficulty === 0 && MOB_TYPES[cause]) return;
    if (this.difficulty === 1 && MOB_TYPES[cause]) n = Math.min(n, n / 2 + 1);
    if (this.difficulty === 3 && MOB_TYPES[cause]) n *= 1.5;
    const armored = !['fall', 'drown', 'starve', 'void', 'fire', 'lava', 'cactus'].includes(cause);
    if (p.blocking && (MOB_TYPES[cause] || cause === 'arrow')) n = (n + 1) / 2;
    if (armored) {
      const pts = this.inv.armorPoints();
      n = n * (1 - Math.min(20, pts) / 25);
      // armour wears out
      for (let i = 0; i < 4; i++) {
        const a = this.inv.armor[i];
        if (!a) continue;
        const ub = enchLevel(a, 'unbreaking');
        if (Math.random() < 0.6 + 0.4 / (ub + 1)) a.dmg = (a.dmg || 0) + Math.max(1, Math.floor(n / 4));
        if (a.dmg >= itemDef(a.id).armor.durability) { this.inv.armor[i] = null; this.sound.play('break'); }
      }
      // thorns
      const th = this.inv.armor.reduce((m, a) => Math.max(m, enchLevel(a, 'thorns')), 0);
      if (th && MOB_TYPES[cause] && Math.random() < th * 0.15) {
        const m = this.mobs.filter(mm => !mm.dead && mm.type === cause).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (m) m.damage(rint(1, 4), this, p.x, p.z, 'player');
      }
    }
    if (cause !== 'void' && cause !== 'starve') n *= 1 - this.protLevel(cause) * 0.04;
    if (p.absorb > 0) { const a = Math.min(p.absorb, n); p.absorb -= a; n -= a; }
    n = Math.round(n * 2) / 2;
    if (n <= 0) return;
    p.health -= n;
    p.invuln = 0.5;
    p.lastCause = cause;
    this.sound.play('hurt');
    $('hurt').style.opacity = 0.5;
    setTimeout(() => { $('hurt').style.opacity = 0; }, 150);
    if (fromX !== undefined) {
      const dx = p.x - fromX, dz = p.z - fromZ, d = Math.hypot(dx, dz) || 1;
      p.vx += dx / d * 6; p.vz += dz / d * 6; p.vy = Math.max(p.vy, 5);
      p.knockT = 0.2;
    }
    p.exhaustion += 0.3;
    if (p.health <= 0) this.die();
  },

  deathMessage(c) {
    const mob = MOB_TYPES[c] ? c[0].toUpperCase() + c.slice(1) : null;
    if (mob) return c === 'boomcap' ? 'You were blown up by a Boomcap' : `You were slain by a ${mob}`;
    return { fall: 'You hit the ground too hard', drown: 'You drowned', starve: 'You starved to death', void: 'You fell out of the world',
      fire: 'You burned to death', lava: 'You tried to swim in lava', cactus: 'You were pricked to death', explosion: 'You blew up',
      arrow: 'You were shot', lightning: 'You were struck by lightning', kill: 'You died' }[c] || 'You died';
  },

  die() {
    const p = this.player;
    p.health = 0; p.dead = true;
    if (this.ui.open) this.ui.close();
    if (this.chatOpen) this.closeChat();
    for (let i = 0; i < 36; i++) {
      const s = this.inv.slots[i];
      if (s) { this.dropItem(p.x, p.y + 1, p.z, s.id, s.count, s.dmg, s.ench); this.inv.slots[i] = null; }
    }
    for (let i = 0; i < 4; i++) {
      const s = this.inv.armor[i];
      if (s) { this.dropItem(p.x, p.y + 1, p.z, s.id, s.count, s.dmg, s.ench); this.inv.armor[i] = null; }
    }
    this.spawnXP(p.x, p.y + 1, p.z, Math.min(100, p.xpLevel * 7));
    p.xpTotal = 0; this.recalcXP();
    const msg = this.deathMessage(p.lastCause);
    $('death-msg').textContent = msg;
    this.ui.chat(msg, '#f88');
    this.state = 'dead';
    this.mouse.left = this.mouse.right = false;
    document.exitPointerLock();
    this.ui.showScreen('screen-death');
  },

  respawn() {
    const p = this.player;
    p.dead = false; p.health = 20; p.hunger = 20; p.saturation = 5; p.air = p.maxAir; p.fallDist = 0; p.fireT = 0;
    p.vx = p.vy = p.vz = 0; p.regenEffect = 0; p.absorb = 0; p.hungerEffect = 0;
    if (this.dim !== 'over') this.enterDim('over', false);
    if (p.bed) { p.x = p.bed[0] + 0.5; p.y = p.bed[1] + 1; p.z = p.bed[2] + 0.5; this.needsSurfacePlacement = false; this.checkBedOnLoad = true; }
    else { p.x = p.spawn[0] + 0.5; p.z = p.spawn[1] + 0.5; p.y = 120; this.needsSurfacePlacement = true; }
    this.loading = true;
    this.state = 'loading';
    this.ui.showScreen('screen-loading');
  },

  // ---------------- Mining ----------------
  updateMining(dt) {
    const p = this.player;
    p.breakCooldown = Math.max(0, p.breakCooldown - dt);
    if (!this.mouse.left || !this.target || p.using) { this.mining = null; return; }
    const t = this.target;
    if (p.mode === 'creative') {
      if (p.breakCooldown > 0) return;
      const held = this.inv.slots[p.selected];
      if (held && itemDef(held.id).tool?.type === 'sword') return;
      this.breakBlock(t.x, t.y, t.z, false);
      p.breakCooldown = 0.2;
      return;
    }
    if (!this.mining || this.mining.x !== t.x || this.mining.y !== t.y || this.mining.z !== t.z || this.mining.block !== t.block) {
      this.mining = { x: t.x, y: t.y, z: t.z, block: t.block, progress: 0, soundT: 0 };
    }
    if (p.breakCooldown > 0) return;
    const held = this.inv.slots[p.selected];
    const info = breakInfo(t.block, held ? held.id : 0, enchLevel(held, 'efficiency'));
    if (!isFinite(info.time)) return;
    let time = info.time;
    if (p.headInWater) time *= 5;
    if (!p.onGround && !p.flying && !p.inWater && !p.onLadder) time *= 5;
    const m = this.mining;
    m.progress += time <= 0 ? 1 : dt / time;
    p.swing = Math.max(p.swing, 0.6);
    m.soundT -= dt;
    if (m.soundT <= 0) { this.sound.play('dig'); m.soundT = 0.25; }
    if (m.progress >= 1) {
      this.breakBlock(t.x, t.y, t.z, info.drops, held);
      if (BLOCKS[t.block].hardness > 0) this.damageHeld(itemDef(held?.id)?.tool?.type === 'sword' ? 2 : 1);
      else if (held && itemDef(held.id)?.tool?.type === 'shears' && (BLOCKS[t.block].leaves || t.block === B.TALL_GRASS)) this.damageHeld(1);
      p.exhaustion += 0.025;
      this.mining = null;
      p.breakCooldown = 0.25;
    }
  },

  breakBlock(x, y, z, drops, held) {
    const w = this.world;
    const id = w.getBlock(x, y, z);
    if (id === B.AIR || (BLOCKS[id].hardness < 0 && this.player.mode !== 'creative')) return;
    const meta = w.getMeta(x, y, z);
    const key = `${x},${y},${z}`;
    const cont = this.containers.get(key);
    if (cont) {
      const items = cont.type === 'chest' ? cont.slots : [cont.input, cont.fuel, cont.output];
      for (const s of items) if (s) this.dropItem(x + 0.5, y + 0.5, z + 0.5, s.id, s.count, s.dmg, s.ench);
      if (cont.xp) this.spawnXP(x + 0.5, y + 0.5, z + 0.5, Math.ceil(cont.xp));
      this.containers.delete(key);
    }
    if (id === B.CHEST && (meta & LOOT_FLAG) && this.player.mode === 'survival') {
      for (const s of this.makeLoot()) this.dropItem(x + 0.5, y + 0.5, z + 0.5, s.id, s.count);
    }
    let replace = B.AIR;
    const under = w.getBlock(x, y - 1, z);
    if (id === B.ICE && (SOLID[under] || under === B.WATER) && w.dim === 'over' && !(held && enchLevel(held, 'silk'))) replace = B.WATER;
    w.setBlock(x, y, z, replace);
    this.sound.play('break');
    this.particles(x + 0.5, y + 0.5, z + 0.5, 'block', 12, tileFor(id, 0, meta));
    if (drops && this.player.mode === 'survival') this.spawnDrops(x, y, z, id, meta, held);
    if (id === B.TNT && this.player.mode === 'survival' && false) this.igniteTNT(x, y, z);
    this.remeshUrgent();
  },

  // Items a block gives when broken (held = tool stack used, may be null)
  spawnDrops(x, y, z, id, meta, held) {
    const def = BLOCKS[id];
    const cx = x + 0.5, cy = y + 0.5, cz = z + 0.5;
    const drop = (i, n = 1) => { if (n > 0) this.dropItem(cx, cy, cz, i, n); };
    const tool = held ? itemDef(held.id)?.tool : null;
    const shears = tool && tool.type === 'shears';
    const silk = enchLevel(held, 'silk');
    const fortune = enchLevel(held, 'fortune');
    if (silk && ITEMS.has(id) && id !== B.SPAWNER && !def.cross && !CROSS[id]) {
      drop(id === B.FURNACE_ON ? B.FURNACE : id === B.LAMP_ON ? B.LAMP : id); return;
    }
    if (def.leaves) {
      if (shears) { drop(id); return; }
      const r = Math.random(), boost = fortune * 0.01;
      if (r < 0.05 + boost) drop(B.SAPLING);
      else if (id === B.LEAVES && r < 0.055 + boost * 1.5) drop(I.APPLE);
      return;
    }
    switch (id) {
      case B.TALL_GRASS: if (shears) drop(B.TALL_GRASS); else if (Math.random() < 0.125) drop(I.SEEDS); return;
      case B.DEAD_BUSH: if (shears) drop(B.DEAD_BUSH); else drop(I.STICK, rint(0, 2)); return;
      case B.COBWEB: if (shears) drop(B.COBWEB); else drop(I.STRING); return;
      case B.GRAVEL: if (Math.random() < [0.1, 0.14, 0.25, 1][Math.min(3, fortune)]) drop(I.FLINT); else drop(B.GRAVEL); return;
      case B.WHEAT:
        if ((meta & 7) >= 7) { drop(I.WHEAT); drop(I.SEEDS, rint(0, 3)); } else drop(I.SEEDS);
        return;
      case B.DOOR_WOOD: if (!(meta & 8)) drop(I.WOODEN_DOOR); return;
      case B.DOOR_IRON: if (!(meta & 8)) drop(I.IRON_DOOR); return;
      case B.BED: if (meta & 8) drop(I.BED); return;
      case B.MELON: drop(B.MELON); return;
      case B.REDSTONE_WIRE: drop(I.REDSTONE); return;
      case B.SUGAR_CANE: drop(I.SUGAR_CANE); return;
      case B.GLOWSTONE: drop(I.GLOWSTONE_DUST, Math.min(4, rint(2, 4) + rint(0, fortune))); return;
    }
    if (def.drop > 0) {
      let n = def.dropCount ? rint(def.dropCount[0], def.dropCount[1]) : 1;
      if (def.fortune && fortune) n *= Math.max(1, rint(0, fortune + 1));
      drop(def.drop, n);
      if (def.xp) this.spawnXP(cx, cy, cz, rint(def.xp[0], def.xp[1]));
    }
  },

  popBlock(x, y, z, id, meta = 0) {
    if (this.player.mode === 'survival') this.spawnDrops(x, y, z, id, meta, null);
  },

  dropItem(x, y, z, id, count, dmg = 0, ench = null) {
    if (count <= 0) return;
    this.drops.push(new ItemDrop(x, y, z, id, count, dmg, ench));
  },

  dropSelected(all) {
    const p = this.player;
    const s = this.inv.slots[p.selected];
    if (!s) return;
    const n = all ? s.count : 1;
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
    const d = new ItemDrop(ex + dx * 0.3, ey - 0.3, ez + dz * 0.3, s.id, n, s.dmg, s.ench);
    d.vx = dx * 6; d.vy = dy * 6 + 2; d.vz = dz * 6; d.pickupDelay = 1.5;
    this.drops.push(d);
    s.count -= n;
    if (s.count <= 0) this.inv.slots[p.selected] = null;
  },

  pickBlock() {
    const t = this.target; if (!t) return;
    const pickMap = { [B.FURNACE_ON]: B.FURNACE, [B.LAMP_ON]: B.LAMP, [B.REDSTONE_TORCH_OFF]: B.REDSTONE_TORCH, [B.WHEAT]: I.SEEDS,
      [B.SUGAR_CANE]: I.SUGAR_CANE, [B.DOOR_WOOD]: I.WOODEN_DOOR, [B.DOOR_IRON]: I.IRON_DOOR, [B.BED]: I.BED, [B.REDSTONE_WIRE]: I.REDSTONE,
      [B.FARMLAND]: B.DIRT, [B.DOUBLE_SLAB_STONE]: B.SLAB_STONE, [B.DOUBLE_SLAB_WOOD]: B.SLAB_WOOD, [B.DOUBLE_SLAB_COBBLE]: B.SLAB_COBBLE };
    const id = pickMap[t.block] ?? t.block;
    if (!ITEMS.has(id)) return;
    const p = this.player, inv = this.inv;
    for (let i = 0; i < 9; i++) if (inv.slots[i] && inv.slots[i].id === id) { p.selected = i; return; }
    if (p.mode === 'creative') {
      let slot = p.selected;
      for (let i = 0; i < 9; i++) if (!inv.slots[i]) { slot = i; break; }
      inv.slots[slot] = stack(id, maxStack(id));
      p.selected = slot;
    } else {
      for (let i = 9; i < 36; i++) if (inv.slots[i] && inv.slots[i].id === id) {
        const tmp = inv.slots[p.selected]; inv.slots[p.selected] = inv.slots[i]; inv.slots[i] = tmp; return;
      }
    }
  },

  // ---------------- Using items ----------------
  updateUse(dt) {
    const p = this.player;
    if (!this.mouse.right) { if (p.using) this.releaseUse(); return; }
    if (p.using === 'eat') {
      p.useT += dt;
      if (Math.random() < dt * 8) this.sound.play('eat');
      if (p.useT >= 1.6) { this.finishEating(); p.using = null; p.useT = 0; p.placeCooldown = 0.3; }
      return;
    }
    if (p.using === 'bow') { p.bowT += dt; return; }
    if (p.using === 'block') { p.blocking = true; return; }
    if (p.placeCooldown <= 0) this.useItem(false);
  },
  releaseUse() {
    const p = this.player;
    if (p.using === 'bow' && p.bowT > 0.1) this.fireBow();
    p.using = null; p.useT = 0; p.bowT = 0; p.blocking = false;
  },
  finishEating() {
    const p = this.player, s = this.inv.slots[p.selected];
    if (!s) return;
    const def = itemDef(s.id);
    if (!def.food) return;
    p.hunger = Math.min(20, p.hunger + def.food);
    p.saturation = Math.min(p.hunger, p.saturation + def.sat);
    if (def.regen) { p.regenEffect = 100; p.absorb = 4; }
    const sick = def.sick === true ? 0.8 : def.sick || 0;
    if (sick && Math.random() < sick) { p.hungerEffect = 600; this.ui.message('You feel queasy...'); }
    this.sound.play('burp');
    this.consumeHeld();
    if (def.bowl && p.mode === 'survival') { if (!this.inv.slots[p.selected]) this.inv.slots[p.selected] = stack(I.BOWL, 1); else this.inv.add(I.BOWL, 1); }
  },
  fireBow() {
    const p = this.player, s = this.inv.slots[p.selected];
    if (!s) return;
    const inf = enchLevel(s, 'infinity');
    const creative = p.mode === 'creative';
    if (!creative && !this.inv.count(I.ARROW)) return;
    let f = Math.min(1, p.bowT);
    f = (f * f + f * 2) / 3;
    if (f < 0.1) return;
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
    const sp = f * 45;
    const a = new Projectile('arrow', ex + dx * 0.3, ey - 0.1, ez + dz * 0.3, dx * sp, dy * sp, dz * sp, 'player');
    a.crit = f >= 1;
    a.damage = 2 + enchLevel(s, 'power') * 0.5 + (enchLevel(s, 'power') ? 0.5 : 0);
    a.knock = enchLevel(s, 'punch');
    a.fire = !!enchLevel(s, 'flame');
    a.pickup = !creative && !inf;
    this.projectiles.push(a);
    this.sound.play('bow');
    if (!creative && !inf) this.inv.remove(I.ARROW, 1);
    this.damageHeld(1);
  },
  shootArrow(mob, target, speed, dmg) {
    const ox = mob.x, oy = mob.y + mob.h * 0.85, oz = mob.z;
    const tx = target.x - ox, ty = target.y + 1.2 - oy, tz = target.z - oz;
    const d = Math.hypot(tx, tz);
    const sp = 22;
    const err = [0.3, 0.2, 0.12, 0.06][this.difficulty];
    const a = new Projectile('arrow', ox, oy, oz, tx / d * sp + (Math.random() - 0.5) * err * sp, (ty + d * 0.18) / d * sp, tz / d * sp + (Math.random() - 0.5) * err * sp, mob);
    a.damage = dmg; a.pickup = false;
    this.projectiles.push(a);
    this.sound.play('bow');
  },
  shootFireball(mob, target) {
    const ox = mob.x, oy = mob.y + mob.h * 0.7, oz = mob.z;
    const tx = target.x - ox, ty = target.y + 1 - oy, tz = target.z - oz, d = Math.hypot(tx, ty, tz) || 1;
    for (let i = 0; i < 3; i++) {
      const j = () => (Math.random() - 0.5) * 0.15;
      const f = new Projectile('fireball', ox, oy, oz, (tx / d + j()) * 14, (ty / d + j()) * 14, (tz / d + j()) * 14, mob);
      f.age = -i * 0.3;
      this.projectiles.push(f);
    }
    this.sound.play('fireball');
  },
  canSee(mob, p) {
    const ox = mob.x, oy = mob.y + mob.h * 0.85, oz = mob.z;
    const tx = p.x - ox, ty = p.y + 1.5 - oy, tz = p.z - oz, d = Math.hypot(tx, ty, tz);
    if (d < 0.5) return true;
    const hit = raycast(this.world, ox, oy, oz, tx / d, ty / d, tz / d, d);
    return !hit || !OPAQUE[hit.block];
  },
  projectileHit(pr, x, y, z) {
    const p = this.player;
    if (pr.owner !== 'player' && !p.dead && pr.age > 0.05) {
      if (x > p.x - 0.4 && x < p.x + 0.4 && y > p.y && y < p.y + 1.9 && z > p.z - 0.4 && z < p.z + 0.4) return p;
    }
    for (const m of this.mobs) {
      if (m.dead || m === pr.owner) continue;
      const hw = m.w / 2 + 0.1;
      if (x > m.x - hw && x < m.x + hw && y > m.y && y < m.y + m.h && z > m.z - hw && z < m.z + hw) return m;
    }
    return null;
  },

  consumeHeld() {
    const p = this.player, s = this.inv.slots[p.selected];
    if (!s || p.mode === 'creative') return;
    s.count--;
    if (s.count <= 0) this.inv.slots[p.selected] = null;
  },
  replaceHeld(id) {
    const p = this.player;
    if (p.mode === 'creative') return;
    const s = this.inv.slots[p.selected];
    if (s && s.count > 1) { s.count--; if (this.inv.add(id, 1)) this.dropItem(p.x, p.y + 1, p.z, id, 1); }
    else this.inv.slots[p.selected] = stack(id, 1);
  },

  // Right click: interact with blocks / mobs, use or place the held item
  useItem(initial) {
    const p = this.player;
    if (p.placeCooldown > 0) return;
    p.placeCooldown = 0.25;
    const t = this.target;
    const held = this.inv.slots[p.selected];
    const w = this.world;
    const def = held ? itemDef(held.id) : null;
    // mobs
    const mt = this.targetMob(3.5);
    if (mt && (!t || mt.t < t.t) && held) {
      if (held.id === I.SHEARS && mt.mob.shear(this)) { this.damageHeld(1); return; }
    }
    // interact with blocks
    if (t && !p.sneak && this.interact(t)) { p.swing = 1; return; }
    if (!held) return;
    if (def.food) {
      if (p.mode === 'creative' || (p.hunger >= 20 && !def.regen)) return;
      if (initial || !p.using) { p.using = 'eat'; p.useT = 0; }
      return;
    }
    if (def.bow) { if (initial && (p.mode === 'creative' || this.inv.count(I.ARROW))) { p.using = 'bow'; p.bowT = 0; } return; }
    if (def.tool && def.tool.type === 'sword') { if (initial) p.using = 'block'; return; }
    if (def.armor) {
      const slot = def.armor.slot;
      if (!this.inv.armor[slot]) { this.inv.armor[slot] = held; this.inv.slots[p.selected] = null; this.sound.play('place'); }
      return;
    }
    if (held.id === I.EGG) {
      if (!initial) return;
      const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
      this.projectiles.push(new Projectile('egg', ex + dx * 0.3, ey - 0.1, ez + dz * 0.3, dx * 22, dy * 22 + 2, dz * 22, 'player'));
      this.consumeHeld(); p.swing = 1;
      return;
    }
    if (held.id === I.BUCKET) return this.useBucket(initial);
    if (held.id === I.WATER_BUCKET || held.id === I.LAVA_BUCKET) return this.useBucket(initial);
    if (!t) return;
    p.swing = 1;
    if (def.tool && def.tool.type === 'hoe') {
      if ((t.block === B.GRASS || t.block === B.DIRT || t.block === B.SNOW_GRASS) && t.face[1] >= 0 && !SOLID[w.getBlock(t.x, t.y + 1, t.z)] && !BLOCKS[w.getBlock(t.x, t.y + 1, t.z)].liquid) {
        if (w.getBlock(t.x, t.y + 1, t.z) !== B.AIR) w.setBlock(t.x, t.y + 1, t.z, B.AIR);
        w.setBlock(t.x, t.y, t.z, B.FARMLAND);
        this.sound.play('step'); this.damageHeld(1); this.remeshUrgent();
      }
      return;
    }
    if (held.id === I.BONEMEAL) return this.useBonemeal(t);
    if (held.id === I.FLINT_AND_STEEL) {
      if (t.block === B.TNT) { this.igniteTNT(t.x, t.y, t.z); this.damageHeld(1); return; }
      const x = t.x + t.face[0], y = t.y + t.face[1], z = t.z + t.face[2];
      if (w.getBlock(x, y, z) !== B.AIR) return;
      this.sound.play('ignite');
      this.damageHeld(1);
      if (t.block === B.OBSIDIAN) {
        w.noPhysics = true;
        const ok = this.logic.tryPortal(x, y, z);
        w.noPhysics = false;
        if (ok) { this.remeshUrgent(); return; }
      }
      w.setBlock(x, y, z, B.FIRE);
      if (!w.supported(x, y, z, B.FIRE, 0)) w.setBlock(x, y, z, B.AIR);
      this.remeshUrgent();
      return;
    }
    const placeId = def.places ?? (isBlockItem(held.id) ? held.id : 0);
    if (placeId) this.placeBlock(t, placeId, held);
  },

  // Right-click actions on blocks. Returns true if handled.
  interact(t) {
    const w = this.world, p = this.player;
    const key = `${t.x},${t.y},${t.z}`;
    const meta = w.getMeta(t.x, t.y, t.z);
    switch (t.block) {
      case B.TABLE: this.openInventory('table'); return true;
      case B.CHEST: {
        let c = this.containers.get(key);
        if (!c) { c = { type: 'chest', slots: new Array(27).fill(null) }; this.containers.set(key, c); }
        if (meta & LOOT_FLAG) {
          const loot = this.makeLoot();
          for (const s of loot) { const i = rint(0, 26); if (!c.slots[i]) c.slots[i] = s; }
          w.setMeta(t.x, t.y, t.z, meta & ~LOOT_FLAG, false);
        }
        this.openInventory('chest', c); return true;
      }
      case B.FURNACE: case B.FURNACE_ON: {
        let c = this.containers.get(key);
        if (!c) { c = { type: 'furnace', input: null, fuel: null, output: null, burn: 0, burnMax: 0, cook: 0, pos: [t.x, t.y, t.z] }; this.containers.set(key, c); }
        this.openInventory('furnace', c); return true;
      }
      case B.ENCHANT_TABLE: this.openInventory('enchant', { item: null, lapis: null, shelves: this.countShelves(t.x, t.y, t.z) }); return true;
      case B.BED: return this.useBed(t.x, t.y, t.z, meta);
      case B.DOOR_WOOD: this.toggleDoor(t.x, (meta & 8) ? t.y - 1 : t.y, t.z, !(meta & 4)); return true;
      case B.DOOR_IRON: return true;
      case B.TRAPDOOR: case B.FENCE_GATE: {
        let m = meta ^ 4;
        if (t.block === B.FENCE_GATE && (m & 4)) {
          // swing away from the player
          const [dx, , dz] = this.lookDir();
          const ax = Math.abs(dx) > Math.abs(dz) ? 1 : 0;
          if ((m & 1) !== ax) m = (m & ~1) | ax;
        }
        w.setMeta(t.x, t.y, t.z, m);
        this.sound.play('door'); this.remeshUrgent(); return true;
      }
      case B.LEVER:
        w.setMeta(t.x, t.y, t.z, meta ^ 8);
        this.sound.play('click');
        this.logic.rsUpdate(t.x, t.y, t.z);
        { const a = FACE_DIRS[meta & 7]; this.logic.rsUpdate(t.x + a[0], t.y + a[1], t.z + a[2]); }
        this.remeshUrgent(); return true;
      case B.BUTTON:
        if (meta & 8) return true;
        w.setMeta(t.x, t.y, t.z, meta | 8);
        this.sound.play('click');
        this.logic.rsUpdate(t.x, t.y, t.z);
        { const a = FACE_DIRS[meta & 7]; this.logic.rsUpdate(t.x + a[0], t.y + a[1], t.z + a[2]); }
        w.schedule(t.x, t.y, t.z, 20);
        this.remeshUrgent(); return true;
    }
    return false;
  },

  toggleDoor(x, y, z, open) {
    const w = this.world;
    const id = w.getBlock(x, y, z);
    if (id !== B.DOOR_WOOD && id !== B.DOOR_IRON) return;
    const m = w.getMeta(x, y, z);
    const nm = open ? m | 4 : m & ~4;
    w.setMeta(x, y, z, nm);
    if (w.getBlock(x, y + 1, z) === id) w.setMeta(x, y + 1, z, (w.getMeta(x, y + 1, z) & ~4) | (nm & 4));
    this.sound.play('door');
    this.remeshUrgent();
  },

  countShelves(x, y, z) {
    const w = this.world;
    let n = 0;
    for (let dy = 0; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) < 2 && Math.abs(dz) < 2) continue;
      if (w.getBlock(x + dx, y + dy, z + dz) !== B.BOOKSHELF) continue;
      // the space between must be open
      const mx = x + Math.sign(dx) * (Math.abs(dx) > 1 ? 1 : 0), mz = z + Math.sign(dz) * (Math.abs(dz) > 1 ? 1 : 0);
      if (w.getBlock(mx, y + dy, mz) === B.AIR) n++;
    }
    return n;
  },

  useBed(x, y, z, meta) {
    const w = this.world, p = this.player;
    if (w.dim !== 'over') {
      w.setBlock(x, y, z, B.AIR);
      this.explode(x + 0.5, y + 0.5, z + 0.5, 5, true);
      return true;
    }
    // head position
    let hx = x, hz = z;
    if (!(meta & 8)) { const d = F4_DIR[meta & 3]; hx += d[0]; hz += d[2]; }
    p.bed = [hx, y, hz];
    p.spawn = [hx, hz];
    const night = this.time >= NIGHT_START && this.time <= NIGHT_END;
    if (!night && !this.thunder) { this.ui.message('Spawn point set. You can only sleep at night or during thunderstorms'); return true; }
    const near = this.mobs.some(m => m.hostile && !m.dead && Math.abs(m.x - x) < 8 && Math.abs(m.y - y) < 5 && Math.abs(m.z - z) < 8);
    if (near && p.mode === 'survival') { this.ui.message('You may not rest now; there are monsters nearby'); return true; }
    // sleep
    const fade = $('sleep-fade');
    fade.style.opacity = 1;
    p.x = hx + 0.5; p.z = hz + 0.5; p.y = y + 0.6;
    setTimeout(() => {
      this.time = 0; this.raining = false; this.thunder = false; this.rainLevel = 0;
      fade.style.opacity = 0;
      this.ui.message('Good morning! Spawn point set.');
    }, 1200);
    return true;
  },

  useBonemeal(t) {
    const w = this.world;
    let used = false;
    if (t.block === B.WHEAT) {
      const m = w.getMeta(t.x, t.y, t.z);
      if (m < 7) { w.setMeta(t.x, t.y, t.z, Math.min(7, m + rint(2, 5))); used = true; }
    } else if (t.block === B.SAPLING) {
      used = true;
      if (Math.random() < 0.45) w.growTree(t.x, t.y, t.z);
    } else if (t.block === B.GRASS) {
      used = true;
      for (let i = 0; i < 24; i++) {
        const x = t.x + rint(-3, 3), z = t.z + rint(-3, 3);
        for (let dy = -1; dy <= 1; dy++) {
          const y = t.y + dy;
          if (w.getBlock(x, y, z) === B.GRASS && w.getBlock(x, y + 1, z) === B.AIR) {
            const r = Math.random();
            w.setBlock(x, y + 1, z, r < 0.8 ? B.TALL_GRASS : r < 0.9 ? B.FLOWER_RED : B.FLOWER_YELLOW);
            break;
          }
        }
      }
    } else if (t.block === B.SUGAR_CANE || t.block === B.CACTUS) {
      // no effect in this version
    }
    if (used) {
      this.particles(t.x + 0.5, t.y + 0.8, t.z + 0.5, 'xp', 8);
      this.consumeHeld(); this.remeshUrgent();
    }
  },

  useBucket(initial) {
    if (!initial) return;
    const p = this.player, w = this.world;
    const held = this.inv.slots[p.selected];
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
    const hit = raycast(w, ex, ey, ez, dx, dy, dz, 5, true);
    if (!hit) return;
    if (held.id === I.BUCKET) {
      if (BLOCKS[hit.block].liquid && w.getMeta(hit.x, hit.y, hit.z) === 0) {
        w.setBlock(hit.x, hit.y, hit.z, B.AIR);
        this.replaceHeld(hit.block === B.WATER ? I.WATER_BUCKET : I.LAVA_BUCKET);
        this.sound.play('splash'); this.remeshUrgent();
      }
      return;
    }
    let x = hit.x, y = hit.y, z = hit.z;
    const cur = hit.block;
    if (!(BLOCKS[cur].replaceable || BLOCKS[cur].liquid || BLOCKS[cur].flowBreaks)) { x += hit.face[0]; y += hit.face[1]; z += hit.face[2]; }
    const b = w.getBlock(x, y, z);
    if (b !== B.AIR && !BLOCKS[b].replaceable && !BLOCKS[b].liquid && !BLOCKS[b].flowBreaks) return;
    const fluid = held.id === I.WATER_BUCKET ? B.WATER : B.LAVA;
    if (fluid === B.WATER && w.dim === 'nether') {
      this.sound.play('fizz'); this.particles(x + 0.5, y + 0.5, z + 0.5, 'smoke', 8);
    } else {
      if (b !== B.AIR && !BLOCKS[b].liquid) { const m = w.getMeta(x, y, z); w.setBlock(x, y, z, B.AIR); this.popBlock(x, y, z, b, m); }
      w.setBlock(x, y, z, fluid, 0);
      this.sound.play('splash');
    }
    if (p.mode === 'survival') this.inv.slots[p.selected] = stack(I.BUCKET, 1);
    this.remeshUrgent();
  },

  hitPoint(t) {
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
    return [ex + dx * t.t - t.x, ey + dy * t.t - t.y, ez + dz * t.t - t.z];
  },

  placeBlock(t, id, held) {
    const p = this.player, w = this.world;
    const bdef = BLOCKS[id];
    const tb = BLOCKS[t.block];
    const tmeta = w.getMeta(t.x, t.y, t.z);
    const [hx, hy, hz] = this.hitPoint(t);
    // slab onto slab = double slab
    if (bdef.slab && t.block === id) {
      const top = tmeta & 1;
      if ((t.face[1] > 0 && !top) || (t.face[1] < 0 && top)) {
        w.setBlock(t.x, t.y, t.z, bdef.slab);
        this.afterPlace(id);
        return;
      }
    }
    let x = t.x, y = t.y, z = t.z;
    if (!tb.replaceable || t.block === id) { x += t.face[0]; y += t.face[1]; z += t.face[2]; }
    if (y < 0 || y >= HEIGHT) return;
    const cur = w.getBlock(x, y, z);
    if (bdef.slab && cur === id) {
      // clicked the side of a block next to a slab
      const top = w.getMeta(x, y, z) & 1;
      const wantTop = t.face[1] < 0 || (t.face[1] === 0 && hy > 0.5);
      if (top !== (wantTop ? 1 : 0)) { w.setBlock(x, y, z, bdef.slab); this.afterPlace(id); return; }
    }
    if (cur !== B.AIR && !BLOCKS[cur].liquid && !BLOCKS[cur].replaceable) return;
    const [lx, , lz] = this.lookDir();
    const look4 = f4Of(lx, lz);
    const nIdx = faceIndex(t.face);
    let meta = 0;
    if (tb.leaves && false) meta = 0;
    if (bdef.leaves) meta = 4;
    if (id === B.FURNACE || id === B.CHEST || id === B.TABLE || id === B.PUMPKIN || id === B.JACK_O_LANTERN) {
      meta = (Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 1 : 0) : (lz > 0 ? 5 : 4)) + 1;
    } else if (bdef.slab) {
      meta = (t.face[1] < 0 || (t.face[1] === 0 && hy > 0.5)) ? 1 : 0;
    } else if (bdef.stairs) {
      meta = look4 | ((t.face[1] < 0 || (t.face[1] === 0 && hy > 0.5)) ? 4 : 0);
    } else if (id === B.LADDER) {
      if (t.face[1] !== 0) return;
      meta = f4Of(-t.face[0], -t.face[2]);
    } else if (id === B.LEVER || id === B.BUTTON) {
      meta = faceIndex([-t.face[0], -t.face[1], -t.face[2]]);
      if (id === B.BUTTON && meta === 2) return;
    } else if (id === B.TRAPDOOR) {
      meta = t.face[1] === 0 ? f4Of(-t.face[0], -t.face[2]) : (look4 + 2) & 3;
    } else if (id === B.FENCE_GATE) {
      meta = Math.abs(lx) > Math.abs(lz) ? 1 : 0;
    } else if (id === B.DOOR_WOOD || id === B.DOOR_IRON) {
      meta = look4;
    } else if (id === B.BED) {
      meta = look4;
    }
    // fluids get displaced, plants need the right ground
    if (bdef.solid) {
      const boxes = bdef.shape ? bdef.shape(meta, w.nbFn(x, y, z)) : [[0, 0, 0, 1, 1, 1]];
      for (const bx of boxes) {
        const x0 = x + bx[0], y0 = y + bx[1], z0 = z + bx[2], x1 = x + bx[3], y1 = y + bx[4], z1 = z + bx[5];
        const hw = p.w / 2;
        if (x1 > p.x - hw && x0 < p.x + hw && y1 > p.y && y0 < p.y + p.h && z1 > p.z - hw && z0 < p.z + hw) return;
        for (const m of this.mobs) {
          const mw = m.w / 2;
          if (!m.dead && x1 > m.x - mw && x0 < m.x + mw && y1 > m.y && y0 < m.y + m.h && z1 > m.z - mw && z0 < m.z + mw) return;
        }
      }
    }
    if (bdef.cross && cur === B.WATER) return;
    if ((id === B.TORCH || id === B.REDSTONE_TORCH) && cur === B.WATER) return;
    if (bdef.needsSupport && !w.supported(x, y, z, id, meta)) {
      // doors and beds check their second half below
      if (!(bdef.door && FULL[w.getBlock(x, y - 1, z)]) && id !== B.BED) return;
    }
    if (bdef.door) {
      if (!FULL[w.getBlock(x, y - 1, z)]) return;
      const up = w.getBlock(x, y + 1, z);
      if (up !== B.AIR && !BLOCKS[up].replaceable) return;
      w.setBlock(x, y, z, id, meta);
      w.setBlock(x, y + 1, z, id, meta | 8);
      this.afterPlace(id);
      return;
    }
    if (id === B.BED) {
      const d = F4_DIR[meta];
      const hx2 = x + d[0], hz2 = z + d[2];
      const hb = w.getBlock(hx2, y, hz2);
      if ((hb !== B.AIR && !BLOCKS[hb].replaceable) || !SOLID[w.getBlock(x, y - 1, z)] || !SOLID[w.getBlock(hx2, y - 1, hz2)]) return;
      w.setBlock(x, y, z, B.BED, meta);
      w.setBlock(hx2, y, hz2, B.BED, meta | 8);
      this.afterPlace(id);
      return;
    }
    w.setBlock(x, y, z, id, meta);
    if (id === B.TNT && this.logic.powered(x, y, z)) this.igniteTNT(x, y, z);
    this.afterPlace(id);
  },
  afterPlace(id) {
    this.sound.play('place');
    if (this.player.mode === 'survival') this.consumeHeld();
    this.remeshUrgent();
  },

  // ---------------- Redstone helpers ----------------
  checkPlate(e) {
    const w = this.world;
    const x = Math.floor(e.x), y = Math.floor(e.y + 0.01), z = Math.floor(e.z);
    if (w.getBlock(x, y, z) === B.PRESSURE_PLATE && !(w.getMeta(x, y, z) & 1) && e.y - y < 0.2) {
      w.setMeta(x, y, z, 1);
      this.sound.play('click');
      this.logic.rsUpdate(x, y, z); this.logic.rsUpdate(x, y - 1, z);
      w.schedule(x, y, z, 20);
    }
  },
  entityOnPlate(x, y, z) {
    const on = (e) => !e.dead && Math.floor(e.x) === x && Math.floor(e.z) === z && e.y >= y - 0.01 && e.y < y + 0.5;
    if (!this.player.dead && on(this.player)) return true;
    return this.mobs.some(on);
  },

  // ---------------- TNT and explosions ----------------
  igniteTNT(x, y, z, fuse = 4) {
    const w = this.world;
    if (w.getBlock(x, y, z) !== B.TNT) return;
    w.setBlock(x, y, z, B.AIR);
    this.tnts.push(new PrimedTNT(x + 0.5, y, z + 0.5, fuse));
    this.sound.play('hiss');
  },

  explode(x, y, z, power, fire = false, small = false) {
    const w = this.world, p = this.player;
    this.sound.play('explode');
    this.particles(x, y, z, 'smoke', 30);
    const hit = new Map();
    const N = 12;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
      if (i && j && k && i < N - 1 && j < N - 1 && k < N - 1) continue;
      let dx = i / (N - 1) * 2 - 1, dy = j / (N - 1) * 2 - 1, dz = k / (N - 1) * 2 - 1;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      let s = power * (0.7 + Math.random() * 0.6);
      let px = x, py = y, pz = z;
      while (s > 0) {
        const bx = Math.floor(px), by = Math.floor(py), bz = Math.floor(pz);
        const b = w.getBlock(bx, by, bz);
        if (b !== B.AIR) {
          const def = BLOCKS[b];
          const res = def.blast ?? (def.hardness < 0 ? 3600000 : def.liquid ? 100 : def.hardness * 3.5);
          s -= (res / 5 + 0.3) * 0.3;
          if (s > 0 && by > 0) hit.set(`${bx},${by},${bz}`, b);
        }
        px += dx * 0.3; py += dy * 0.3; pz += dz * 0.3;
        s -= 0.225;
      }
    }
    if (p.mode === 'survival' || true) {
      for (const [key, b] of hit) {
        const [bx, by, bz] = key.split(',').map(Number);
        if (w.getBlock(bx, by, bz) !== b) continue;
        if (b === B.TNT) { this.igniteTNT(bx, by, bz, 0.5 + Math.random() * 1); continue; }
        const meta = w.getMeta(bx, by, bz);
        const cont = this.containers.get(key);
        if (cont) {
          const items = cont.type === 'chest' ? cont.slots : [cont.input, cont.fuel, cont.output];
          for (const s of items) if (s) this.dropItem(bx + 0.5, by + 0.5, bz + 0.5, s.id, s.count, s.dmg, s.ench);
          this.containers.delete(key);
        }
        w.setBlock(bx, by, bz, B.AIR);
        if (Math.random() < 1 / power && this.player.mode === 'survival') this.spawnDrops(bx, by, bz, b, meta, null);
      }
      if (fire) for (const [key] of hit) {
        const [bx, by, bz] = key.split(',').map(Number);
        if (Math.random() < 0.33 && w.getBlock(bx, by, bz) === B.AIR && SOLID[w.getBlock(bx, by - 1, bz)]) w.setBlock(bx, by, bz, B.FIRE);
      }
    }
    // entities
    const R = power * 2;
    const push = (e, isPlayer) => {
      const ex = e.x - x, ey = e.y + (e.h || 1) / 2 - y, ez = e.z - z, d = Math.hypot(ex, ey, ez);
      if (d > R) return;
      const imp = 1 - d / R;
      const dmg = Math.floor((imp * imp + imp) / 2 * 7 * power + 1);
      const n = d || 1;
      e.vx = (e.vx || 0) + ex / n * imp * 12; e.vy = (e.vy || 0) + ey / n * imp * 12 + 2; e.vz = (e.vz || 0) + ez / n * imp * 12;
      if (isPlayer) this.hurtPlayer(dmg, undefined, undefined, 'explosion');
      else if (e.damage) e.damage(dmg, this, undefined, undefined, 'explosion');
    };
    if (!p.dead) push(p, true);
    for (const m of this.mobs) if (!m.dead) push(m, false);
    for (const d of this.drops) { const dd = Math.hypot(d.x - x, d.y - y, d.z - z); if (dd < R * 0.5 && !small) d.count = 0; }
    this.remeshUrgent();
  },

  // ---------------- Spawners and loot ----------------
  tickSpawners() {
    const w = this.world, p = this.player;
    const pcx = Math.floor(p.x) >> 4, pcz = Math.floor(p.z) >> 4;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const c = w.getChunk(pcx + dx, pcz + dz);
      if (!c) continue;
      if (!c._sp) {
        c._sp = [];
        for (let i = 0; i < c.blocks.length; i++) if (c.blocks[i] === B.SPAWNER) c._sp.push(i);
      }
      for (const i of c._sp) {
        const x = c.cx * 16 + (i & 15), z = c.cz * 16 + ((i >> 4) & 15), y = i >> 8;
        if (w.getBlock(x, y, z) !== B.SPAWNER) continue;
        if (Math.hypot(p.x - x, p.y - y, p.z - z) > 16) continue;
        if (Math.random() < 0.6) this.particles(x + 0.5, y + 0.5, z + 0.5, 'flame', 2);
        if (this.difficulty === 0 || Math.random() > 0.06) continue;
        const type = SPAWNER_MOBS[w.getMeta(x, y, z) % SPAWNER_MOBS.length];
        const near = this.mobs.filter(m => !m.dead && m.type === type && Math.abs(m.x - x) < 8 && Math.abs(m.z - z) < 8).length;
        if (near >= 6) continue;
        for (let k = 0; k < 4; k++) {
          const sx = x + rint(-4, 4) + 0.5, sy = y + rint(-1, 1), sz = z + rint(-4, 4) + 0.5;
          const T = MOB_TYPES[type];
          if (!SOLID[w.getBlock(Math.floor(sx), sy - 1, Math.floor(sz))]) continue;
          if (collide(w, sx - T.w / 2, sy, sz - T.w / 2, sx + T.w / 2, sy + T.h, sz + T.w / 2)) continue;
          const m = new Mob(type, sx, sy, sz); m.persistent = true;
          this.mobs.push(m);
          this.particles(sx, sy + 0.5, sz, 'smoke', 6);
        }
      }
    }
  },
  makeLoot() {
    const table = [
      [I.BREAD, 1, 3, 10], [I.WHEAT, 1, 4, 10], [I.IRON_INGOT, 1, 4, 10], [I.GOLD_INGOT, 1, 4, 5], [I.REDSTONE, 1, 4, 10],
      [I.STRING, 1, 4, 10], [I.GUNPOWDER, 1, 4, 10], [I.BONE, 1, 4, 10], [I.BUCKET, 1, 1, 10], [I.GOLDEN_APPLE, 1, 1, 2],
      [I.SEEDS, 2, 5, 10], [I.COAL, 2, 8, 10], [I.DIAMOND, 1, 2, 2], [I.EMERALD, 1, 2, 2], [I.LAPIS, 2, 6, 6], [I.ARROW, 4, 12, 6],
      [armorId(2, 0), 1, 1, 2], [toolId(2, 0), 1, 1, 3], [I.BOOK, 1, 3, 5], [B.OBSIDIAN, 1, 4, 3],
    ];
    const tot = table.reduce((a, e) => a + e[3], 0);
    const out = [];
    const n = rint(4, 9);
    for (let i = 0; i < n; i++) {
      let r = Math.random() * tot;
      for (const [id, a, b, wt] of table) { r -= wt; if (r <= 0) { out.push(stack(id, rint(a, b))); break; } }
    }
    return out;
  },
  onCrafted() {},

  // ---------------- Portals ----------------
  travelPortal() {
    const p = this.player;
    if (this.ui.open) this.ui.close();
    const target = this.dim === 'over' ? 'nether' : 'over';
    const f = target === 'nether' ? 1 / 8 : 8;
    const tx = Math.floor(p.x * f), tz = Math.floor(p.z * f);
    this.enterDim(target, false);
    p.x = tx + 0.5; p.z = tz + 0.5; p.y = 64; p.vx = p.vy = p.vz = 0; p.fallDist = 0;
    this.pendingPortal = { x: tx, z: tz };
    this.state = 'loading';
    $('load-title').textContent = target === 'nether' ? 'Entering the Cinderdeep...' : 'Returning to the Overworld...';
    this.ui.showScreen('screen-loading');
    this.sound.play('portal');
  },
  placeAtPortal() {
    const w = this.world, p = this.player, { x, z } = this.pendingPortal;
    $('load-title').textContent = 'Generating terrain...';
    // look for an existing portal nearby
    let best = null, bd = Infinity;
    for (const c of w.chunks.values()) {
      if (Math.abs(c.cx * 16 + 8 - x) > 40 || Math.abs(c.cz * 16 + 8 - z) > 40) continue;
      for (let i = 0; i < c.blocks.length; i++) {
        if (c.blocks[i] !== B.PORTAL) continue;
        const bx = c.cx * 16 + (i & 15), bz = c.cz * 16 + ((i >> 4) & 15), by = i >> 8;
        if (w.getBlock(bx, by - 1, bz) === B.PORTAL) continue;
        const d = Math.hypot(bx - x, by - 64, bz - z);
        if (d < bd) { bd = d; best = [bx, by, bz]; }
      }
    }
    if (!best) best = this.buildPortal(x, z);
    p.x = best[0] + 0.5; p.y = best[1]; p.z = best[2] + 0.5;
    p.portalCool = 4; p.portalT = 0;
    this.remeshUrgent();
  },
  buildPortal(x, z) {
    const w = this.world;
    let by;
    if (w.dim === 'nether') {
      by = 0;
      for (let y = 32; y < 100 && !by; y++) {
        let ok = true;
        for (let dy = 0; dy < 4 && ok; dy++) for (let dx = -1; dx <= 2 && ok; dx++) for (let dz = -1; dz <= 1 && ok; dz++)
          if (w.getBlock(x + dx, y + dy, z + dz) !== B.AIR) ok = false;
        if (ok) by = y;
      }
      if (!by) by = 50;
    } else {
      by = Math.max(w.topY(x, z) + 1, 63);
    }
    w.noPhysics = true;
    for (let dy = -1; dy <= 4; dy++) for (let dx = -2; dx <= 3; dx++) for (let dz = -1; dz <= 1; dz++) {
      const xx = x + dx, yy = by + dy, zz = z + dz;
      if (dy === -1) { if (!SOLID[w.getBlock(xx, yy, zz)] || BLOCKS[w.getBlock(xx, yy, zz)].liquid) w.setBlock(xx, yy, zz, B.OBSIDIAN); }
      else w.setBlock(xx, yy, zz, B.AIR);
    }
    for (let dx = -1; dx <= 2; dx++) { w.setBlock(x + dx, by - 1, z, B.OBSIDIAN); w.setBlock(x + dx, by + 3, z, B.OBSIDIAN); }
    for (let dy = 0; dy < 3; dy++) { w.setBlock(x - 1, by + dy, z, B.OBSIDIAN); w.setBlock(x + 2, by + dy, z, B.OBSIDIAN); }
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 2; dx++) w.setBlock(x + dx, by + dy, z, B.PORTAL, 0);
    w.noPhysics = false;
    return [x, by, z];
  },

  // ---------------- Chat and commands ----------------
  submitChat(text) {
    (this.chatHist ||= []).push(text); this.chatHistI = undefined;
    if (!text.startsWith('/')) { this.ui.chat('<You> ' + text); return; }
    const [cmd, ...args] = text.slice(1).split(/\s+/);
    const p = this.player;
    const say = (m, c = '#ccc') => this.ui.chat(m, c);
    const err = (m) => this.ui.chat(m, '#f77');
    const num = (s, base) => s === undefined ? NaN : s.startsWith('~') ? base + (parseFloat(s.slice(1)) || 0) : parseFloat(s);
    switch (cmd.toLowerCase()) {
      case 'help': case '?':
        say('Commands: /gamemode <survival|creative>, /time <set|add> <day|night|noon|midnight|n>, /weather <clear|rain|thunder>,');
        say('/give <item> [count], /tp <x> <y> <z>, /summon <mob>, /kill, /seed, /spawnpoint, /difficulty <peaceful|easy|normal|hard>,');
        say('/xp <amount>[L], /enchant <name> [level], /clear, /heal, /locate');
        return;
      case 'gamemode': case 'gm': {
        const m = (args[0] || '').toLowerCase();
        if (['0', 's', 'survival'].includes(m)) this.setMode('survival');
        else if (['1', 'c', 'creative'].includes(m)) this.setMode('creative');
        else err('Usage: /gamemode <survival|creative>');
        return;
      }
      case 'time': {
        const named = { day: 1000, noon: 6000, sunset: 12000, night: 13000, midnight: 18000, sunrise: 23000 };
        const v = named[(args[1] || '').toLowerCase()] ?? parseInt(args[1], 10);
        if (isNaN(v)) return err('Usage: /time <set|add> <value>');
        if (args[0] === 'add') this.time = ((this.time + v) % 24000 + 24000) % 24000;
        else if (args[0] === 'set') this.time = ((v % 24000) + 24000) % 24000;
        else return err('Usage: /time <set|add> <value>');
        say('Time set to ' + this.time);
        return;
      }
      case 'weather': {
        const k = (args[0] || '').toLowerCase();
        if (k === 'clear') { this.raining = false; this.thunder = false; }
        else if (k === 'rain') { this.raining = true; this.thunder = false; }
        else if (k === 'thunder') { this.raining = true; this.thunder = true; }
        else return err('Usage: /weather <clear|rain|thunder>');
        this.weatherT = 6000 + Math.random() * 6000;
        say('Weather set to ' + k);
        return;
      }
      case 'give': {
        const id = findItem(args[0]);
        if (!id) return err('Unknown item: ' + (args[0] || ''));
        const n = Math.max(1, Math.min(64 * 36, parseInt(args[1], 10) || 1));
        let left = n;
        while (left > 0) { const c = Math.min(left, maxStack(id)); const r = this.inv.add(id, c); if (r) { this.dropItem(p.x, p.y + 1, p.z, id, r); } left -= c; }
        say(`Gave ${n} ${itemDef(id).name}`);
        return;
      }
      case 'tp': case 'teleport': {
        const x = num(args[0], p.x), y = num(args[1], p.y), z = num(args[2], p.z);
        if ([x, y, z].some(isNaN)) return err('Usage: /tp <x> <y> <z>  (~ for relative)');
        p.x = x; p.y = y; p.z = z; p.vx = p.vy = p.vz = 0; p.fallDist = 0;
        say(`Teleported to ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`);
        return;
      }
      case 'summon': {
        const type = (args[0] || '').toLowerCase();
        if (!MOB_TYPES[type]) return err('Mobs: ' + Object.keys(MOB_TYPES).join(', '));
        const [dx, , dz] = this.lookDir();
        const m = new Mob(type, p.x + dx * 3, p.y + 0.5, p.z + dz * 3);
        m.persistent = true;
        this.mobs.push(m);
        say('Summoned ' + type);
        return;
      }
      case 'kill': p.lastCause = 'kill'; p.mode === 'creative' ? (p.health = 0, this.die()) : this.hurtPlayer(1000, undefined, undefined, 'void'); return;
      case 'seed': say('Seed: ' + this.seed); return;
      case 'spawnpoint': p.spawn = [Math.floor(p.x), Math.floor(p.z)]; p.bed = null; say('Spawn point set here'); return;
      case 'difficulty': {
        const k = (args[0] || '').toLowerCase();
        const i = ['peaceful', 'easy', 'normal', 'hard'].findIndex(d => d.startsWith(k) && k) ;
        const d = i >= 0 ? i : parseInt(k, 10);
        if (!(d >= 0 && d <= 3)) return err('Usage: /difficulty <peaceful|easy|normal|hard>');
        this.difficulty = d; say('Difficulty set to ' + ['Peaceful', 'Easy', 'Normal', 'Hard'][d]);
        return;
      }
      case 'xp': {
        const a = args[0] || '';
        const v = parseInt(a, 10);
        if (isNaN(v)) return err('Usage: /xp <amount> or /xp <levels>L');
        if (/l$/i.test(a)) { const target = Math.max(0, p.xpLevel + v); p.xpTotal = totalXpAt(target); this.recalcXP(); }
        else this.addXP(v);
        say(`Level ${p.xpLevel}`);
        return;
      }
      case 'enchant': {
        const s = this.inv.slots[p.selected];
        const k = Object.keys(ENCH).find(e => e === (args[0] || '').toLowerCase() || ENCH[e].name.toLowerCase().replace(/ /g, '_') === (args[0] || '').toLowerCase());
        if (!s || !k) return err('Usage: /enchant <' + Object.keys(ENCH).join('|') + '> [level] (hold an item)');
        const lv = Math.max(1, Math.min(ENCH[k].max, parseInt(args[1], 10) || 1));
        s.ench = { ...(s.ench || {}), [k]: lv };
        say('Enchanted with ' + enchName(k, lv));
        return;
      }
      case 'clear': this.inv.slots.fill(null); this.inv.armor.fill(null); say('Inventory cleared'); return;
      case 'heal': p.health = 20; p.hunger = 20; p.saturation = 5; p.fireT = 0; say('Healed'); return;
      case 'locate': say(`You are in the ${this.dim === 'nether' ? 'Cinderdeep' : 'Overworld'} at ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`); return;
      default: err('Unknown command. Type /help');
    }
  },
};

function findItem(q) {
  if (!q) return 0;
  if (/^\d+$/.test(q)) return ITEMS.has(+q) ? +q : 0;
  const k = q.toLowerCase().replace(/_/g, ' ');
  let partial = 0;
  for (const [id, it] of ITEMS) {
    const n = it.name.toLowerCase();
    if (n === k) return id;
    if (!partial && n.includes(k)) partial = id;
  }
  return partial;
}

function rayAABB(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let tmin = -Infinity, tmax = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz], mn = [x0, y0, z0], mx = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return null; continue; }
    let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return Math.max(0, tmin);
}
