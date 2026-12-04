// Main game: loop, player, input, chunk streaming, interactions, saving.
import { B, I, BLOCKS, ITEMS, SOLID, OPAQUE, CROSS, HEIGHT, SEA, SMELT, itemDef, breakInfo, isBlockItem, CHUNK } from './blocks.js';
import { buildAtlas, buildIcons, TILE, ATLAS_TILES } from './textures.js';
import { World, buildChunkMesh, raycast, chunkKey, BIOME, BIOME_NAMES } from './world.js';
import { Renderer, DynBuilder } from './renderer.js';
import { moveEntity, collide, Mob, ItemDrop, GRAVITY, MOB_TYPES } from './entities.js';
import { Inventory, stack, maxStack } from './crafting.js';
import { UI } from './ui.js';
import { Sound } from './sound.js';
import { hash2 } from './noise.js';

const SAVE_KEY = 'craftmine.save.v1';
const SETTINGS_KEY = 'craftmine.settings.v1';
const DAY = 24000;
const $ = (id) => document.getElementById(id);

// localStorage may be missing or throw inside sandboxed frames
const store = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); return true; } catch { return false; } },
};

const DEFAULT_SETTINGS = { renderDist: 6, fov: 70, sens: 1, volume: 0.5, brightness: 0.15 };

export class Game {
  constructor() {
    this.canvas = $('game');
    this.renderer = new Renderer(this.canvas);
    this.atlas = buildAtlas();
    this.icons = buildIcons(this.atlas);
    this.renderer.setTextures(this.atlas, this.icons);
    this.ui = new UI(this);
    this.ui.setIcons(this.icons);
    this.sound = new Sound();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, safeParse(store.get(SETTINGS_KEY)) || {});
    this.sound.volume = this.settings.volume;
    this.state = 'title';
    this.keys = new Set();
    this.mouse = { left: false, right: false };
    this.cloudB = new DynBuilder();
    this.cloudTimer = 0;
    this.bindInput();
    this.bindMenus();
    this.showTitle();
    this.last = performance.now();
    this.fpsCount = 0; this.fpsTime = 0; this.fps = 0;
    this.debug = false; this.hideHud = false;
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------------- Menus ----------------
  showTitle() {
    this.state = 'title';
    this.ui.showScreen('screen-title');
    $('btn-continue').style.display = safeParse(store.get(SAVE_KEY)) ? 'block' : 'none';
    $('hud').style.display = 'none';
  }

  bindMenus() {
    $('btn-continue').onclick = () => { this.sound.ensure(); const sv = safeParse(store.get(SAVE_KEY)); if (sv) this.startGame(sv); };
    $('btn-new').onclick = () => { this.ui.showScreen('screen-new'); $('seed').value = ''; };
    $('btn-help').onclick = () => this.ui.showScreen('screen-help');
    $('btn-help-back').onclick = () => this.state === 'title' ? this.showTitle() : this.ui.showScreen('screen-pause');
    $('btn-new-back').onclick = () => this.showTitle();
    $('btn-create').onclick = () => {
      if (store.get(SAVE_KEY) && !this.confirmedReplace) { this.ui.showScreen('screen-confirm'); return; }
      this.confirmedReplace = false;
      this.sound.ensure();
      const txt = $('seed').value.trim();
      let seed;
      if (!txt) seed = Math.floor(Math.random() * 2147483647);
      else if (/^-?\d+$/.test(txt)) seed = parseInt(txt, 10) | 0;
      else { seed = 0; for (const ch of txt) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0; }
      this.startGame({ seed, mode: $('mode').value, fresh: true });
    };
    $('btn-confirm-yes').onclick = () => { this.confirmedReplace = true; this.ui.showScreen('screen-new'); $('btn-create').click(); };
    $('btn-confirm-no').onclick = () => this.ui.showScreen('screen-new');
    $('btn-resume').onclick = () => this.resume();
    $('btn-mode').onclick = () => { this.toggleMode(); };
    $('btn-settings-help').onclick = () => this.ui.showScreen('screen-help');
    $('btn-quit').onclick = () => { this.save(); this.unloadAll(); this.showTitle(); };
    $('btn-respawn').onclick = () => this.respawn();
    const bindRange = (id, key, fmt, apply) => {
      const el = $(id), lab = $(id + '-v');
      el.value = this.settings[key];
      lab.textContent = fmt(this.settings[key]);
      el.oninput = () => {
        this.settings[key] = parseFloat(el.value);
        lab.textContent = fmt(this.settings[key]);
        if (apply) apply();
        store.set(SETTINGS_KEY, JSON.stringify(this.settings));
      };
    };
    bindRange('set-rd', 'renderDist', v => v + ' chunks', () => this.offsets = null);
    bindRange('set-fov', 'fov', v => v + '°');
    bindRange('set-sens', 'sens', v => v.toFixed(2) + 'x');
    bindRange('set-vol', 'volume', v => Math.round(v * 100) + '%', () => { this.sound.volume = this.settings.volume; });
    bindRange('set-bright', 'brightness', v => Math.round(v / 0.3 * 100) + '%');
  }

  startGame(save) {
    this.unloadAll();
    this.seed = save.seed;
    this.world = new World(save.seed, save.world);
    this.world.onPop = (x, y, z, id) => this.popBlock(x, y, z, id);
    this.inv = new Inventory();
    if (save.inv) this.inv.load(save.inv);
    this.time = save.time ?? 1000;
    this.containers = new Map(save.containers || []);
    for (const [, c] of this.containers) this.reviveContainer(c);
    this.mobs = [];
    this.drops = [];
    this.daylight = 1;
    const p = save.player;
    this.player = {
      x: 0.5, y: 100, z: 0.5, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, eye: 1.62,
      yaw: 0, pitch: 0, onGround: false, health: 20, hunger: 20, saturation: 5, exhaustion: 0,
      air: 300, maxAir: 300, selected: 0, mode: save.mode || 'survival', flying: false, dead: false,
      fallDist: 0, sprint: false, sneak: false, spawn: null, regenT: 0, starveT: 0, drownT: 0,
      stepDist: 0, eatCooldown: 0, placeCooldown: 0, breakCooldown: 0,
    };
    if (p) Object.assign(this.player, p);
    if (!this.player.spawn) this.player.spawn = this.findSpawn();
    if (!p) { this.player.x = this.player.spawn[0] + 0.5; this.player.z = this.player.spawn[1] + 0.5; }
    this.needsSurfacePlacement = !p;
    this.mining = null;
    this.target = null;
    this.offsets = null;
    this.loading = true;
    this.state = 'loading';
    this.ui.showScreen('screen-loading');
    $('hud').style.display = 'block';
    this.saveTimer = 0;
    this.tickAcc = 0;
    if (save.fresh && this.player.mode === 'survival') this.ui.message('Punch a tree to get started. E opens your inventory.', 6);
  }

  reviveContainer(c) {
    const rv = (a) => a ? stack(a.id, a.count, a.dmg) : null;
    if (c.type === 'chest') c.slots = c.slots.map(rv);
    else { c.input = rv(c.input); c.fuel = rv(c.fuel); c.output = rv(c.output); }
  }

  findSpawn() {
    const g = this.world.gen;
    for (let r = 0; r < 2000; r += 8) {
      for (let a = 0; a < 8; a++) {
        const ang = a / 8 * Math.PI * 2 + r * 0.01;
        const x = Math.round(Math.cos(ang) * r), z = Math.round(Math.sin(ang) * r);
        const c = g.column(x, z);
        if (c.h > SEA + 1 && c.h < 90 && c.biome !== BIOME.OCEAN && c.biome !== BIOME.BEACH) return [x, z];
      }
    }
    return [0, 0];
  }

  unloadAll() {
    if (this.world) for (const c of this.world.chunks.values()) this.renderer.freeChunk(c);
    this.world = null;
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.mouse.left = this.mouse.right = false;
    this.ui.showScreen('screen-pause');
    $('btn-mode').textContent = 'Game Mode: ' + (this.player.mode === 'survival' ? 'Survival' : 'Creative');
    this.save();
  }

  resume() {
    this.state = 'playing';
    this.ui.showScreen(null);
    this.lockPointer();
  }

  lockPointer(fromClick = false) {
    if (this.noLock) return;
    const fail = () => {
      // only fall back if mouse capture has never worked (e.g. a sandboxed frame)
      if (fromClick && !this.lockedOnce && !this.noLock) {
        this.noLock = true;
        this.ui.message('Mouse capture is blocked here: move the mouse or use the arrow keys to look', 7);
      }
    };
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(fail);
    } catch { fail(); }
  }

  looking() { return this.noLock || document.pointerLockElement === this.canvas; }

  toggleMode() {
    const p = this.player;
    p.mode = p.mode === 'survival' ? 'creative' : 'survival';
    if (p.mode === 'survival') p.flying = false;
    $('btn-mode').textContent = 'Game Mode: ' + (p.mode === 'survival' ? 'Survival' : 'Creative');
    this.ui.message('Game mode: ' + (p.mode === 'survival' ? 'Survival' : 'Creative'));
  }

  save() {
    if (!this.world || this.state === 'title') return;
    const p = this.player;
    const data = {
      v: 1, seed: this.seed, mode: p.mode, time: this.time,
      player: {
        x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, health: p.dead ? 20 : p.health, hunger: p.hunger,
        saturation: p.saturation, mode: p.mode, spawn: p.spawn, selected: p.selected, flying: p.flying,
        ...(p.dead ? { x: p.spawn[0] + 0.5, y: 120, z: p.spawn[1] + 0.5 } : {}),
      },
      inv: this.inv.serialize(),
      world: this.world.serialize(),
      containers: [...this.containers],
    };
    if (!store.set(SAVE_KEY, JSON.stringify(data)) && !this.saveWarned) {
      this.saveWarned = true;
      this.ui.message('Saving is not available here, so this world will not be kept', 5);
    }
  }

  // ---------------- Input ----------------
  bindInput() {
    const c = this.canvas;
    c.addEventListener('click', () => {
      this.sound.ensure();
      if (this.state === 'playing' && document.pointerLockElement !== c) this.lockPointer(true);
    });
    document.addEventListener('pointerlockerror', () => {
      if (!this.lockedOnce && this.state === 'playing' && !this.noLock) {
        this.noLock = true;
        this.ui.message('Mouse capture is blocked here: move the mouse or use the arrow keys to look', 7);
      }
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === c) this.lockedOnce = true;
      if (document.pointerLockElement !== c && this.state === 'playing' && !this.ui.open) this.pause();
    });
    document.addEventListener('mousemove', (e) => {
      if (this.state !== 'playing' || !this.looking()) return;
      const s = 0.0022 * this.settings.sens;
      const p = this.player;
      p.yaw -= e.movementX * s;
      p.pitch -= e.movementY * s;
      p.pitch = Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, p.pitch));
    });
    c.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing' || !this.looking()) return;
      this.sound.ensure();
      if (e.button === 0) { this.mouse.left = true; this.attackOrStartMine(); }
      else if (e.button === 2) { this.mouse.right = true; this.player.placeCooldown = 0; this.useItem(); }
      else if (e.button === 1) { e.preventDefault(); this.pickBlock(); }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.mouse.left = false; this.mining = null; }
      if (e.button === 2) this.mouse.right = false;
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('wheel', (e) => {
      if (this.state !== 'playing') return;
      const p = this.player;
      p.selected = (p.selected + (e.deltaY > 0 ? 1 : -1) + 9) % 9;
      this.showHeldName();
    }, { passive: true });
    document.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      const k = e.code;
      if (this.state === 'inventory') {
        if (k === 'KeyE' || k === 'Escape') { e.preventDefault(); this.closeInventory(); }
        return;
      }
      if (k === 'Escape' && this.state === 'paused') { this.resume(); return; }
      if (this.state !== 'playing') return;
      if (k === 'Escape' && document.pointerLockElement !== this.canvas) { this.pause(); return; }
      if (['Space', 'F3', 'F1', 'Tab', 'ControlLeft', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
      if (e.repeat && !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(k)) { this.keys.add(k); return; }
      const now = performance.now();
      const p = this.player;
      if (k === 'KeyW') {
        if (this.lastW && now - this.lastW < 280 && !this.keys.has('KeyW')) p.sprint = true;
        if (!this.keys.has('KeyW')) this.lastW = now;
      }
      if (k === 'Space' && p.mode === 'creative') {
        if (this.lastSpace && now - this.lastSpace < 300) { p.flying = !p.flying; p.vy = 0; this.lastSpace = 0; }
        else this.lastSpace = now;
      }
      this.keys.add(k);
      if (k.startsWith('Digit')) { const n = parseInt(k.slice(5)); if (n >= 1 && n <= 9) { p.selected = n - 1; this.showHeldName(); } }
      if (k === 'KeyE') this.openInventory(p.mode === 'creative' ? 'creative' : 'player');
      if (k === 'KeyQ') this.dropSelected(e.ctrlKey);
      if (k === 'F3') { this.debug = !this.debug; $('debug').style.display = this.debug ? 'block' : 'none'; }
      if (k === 'F1') { this.hideHud = !this.hideHud; $('hud').style.opacity = this.hideHud ? 0 : 1; }
      if (k === 'KeyG' && e.shiftKey) this.toggleMode();
    });
    document.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyW') this.player && (this.player.sprint = this.player.sprint && this.keys.has('ControlLeft'));
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    window.addEventListener('beforeunload', () => this.save());
  }

  showHeldName() {
    const s = this.inv.slots[this.player.selected];
    if (s) this.ui.message(itemDef(s.id).name, 1.5);
  }

  openInventory(kind, data) {
    this.state = 'inventory';
    this.mouse.left = this.mouse.right = false;
    this.mining = null;
    document.exitPointerLock();
    this.ui.openContainer(kind, data);
  }

  closeInventory() {
    this.ui.close();
    this.state = 'playing';
    this.lockPointer();
  }

  // ---------------- Interactions ----------------
  eyePos() { const p = this.player; return [p.x, p.y + (p.sneak ? p.eye - 0.08 : p.eye), p.z]; }
  lookDir() {
    const p = this.player, cp = Math.cos(p.pitch);
    return [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp];
  }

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
  }

  attackOrStartMine() {
    const p = this.player;
    const mt = this.targetMob(3.5);
    const bt = this.target;
    if (mt && (!bt || mt.t < bt.t)) {
      const held = this.inv.slots[p.selected];
      const def = held ? itemDef(held.id) : null;
      let dmg = def && def.tool ? def.tool.damage : 1;
      if (!p.onGround && p.vy < 0) dmg = Math.floor(dmg * 1.5); // falling crit
      if (mt.mob.damage(dmg, this, p.x, p.z)) {
        this.damageHeld(def && def.tool && def.tool.type === 'sword' ? 1 : 2);
        p.exhaustion += 0.3;
      }
      this.mouse.left = false;
      return;
    }
  }

  damageHeld(n) {
    const p = this.player;
    if (p.mode === 'creative') return;
    const s = this.inv.slots[p.selected];
    if (!s) return;
    const def = itemDef(s.id);
    if (!def || !def.tool) return;
    s.dmg = (s.dmg || 0) + n;
    if (s.dmg >= def.tool.durability) { this.inv.slots[p.selected] = null; this.sound.play('break'); this.ui.message(def.name + ' broke!'); }
  }

  updateMining(dt) {
    const p = this.player;
    p.breakCooldown = Math.max(0, p.breakCooldown - dt);
    if (!this.mouse.left || !this.target) { this.mining = null; return; }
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
    const info = breakInfo(t.block, held ? held.id : 0);
    if (!isFinite(info.time)) return;
    let time = info.time;
    if (p.headInWater) time *= 5;
    if (!p.onGround && !p.flying && !p.inWater) time *= 5;
    const m = this.mining;
    m.progress += time <= 0 ? 1 : dt / time;
    m.soundT -= dt;
    if (m.soundT <= 0) { this.sound.play('dig'); m.soundT = 0.25; }
    if (m.progress >= 1) {
      this.breakBlock(t.x, t.y, t.z, info.drops);
      if (BLOCKS[t.block].hardness > 0) this.damageHeld(itemDef(held?.id)?.tool?.type === 'sword' ? 2 : 1);
      p.exhaustion += 0.025;
      this.mining = null;
      p.breakCooldown = 0.25;
    }
  }

  breakBlock(x, y, z, drops) {
    const w = this.world;
    const id = w.getBlock(x, y, z);
    if (id === B.AIR || id === B.BEDROCK && this.player.mode !== 'creative') return;
    const def = BLOCKS[id];
    const key = `${x},${y},${z}`;
    const cont = this.containers.get(key);
    if (cont) {
      const items = cont.type === 'chest' ? cont.slots : [cont.input, cont.fuel, cont.output];
      for (const s of items) if (s) this.dropItem(x + 0.5, y + 0.5, z + 0.5, s.id, s.count, s.dmg);
      this.containers.delete(key);
    }
    let replace = B.AIR;
    const under = w.getBlock(x, y - 1, z);
    if (id === B.ICE && (SOLID[under] || under === B.WATER)) replace = B.WATER;
    else if (this.adjacentWater(x, y, z) && y <= SEA) replace = B.WATER;
    w.setBlock(x, y, z, replace);
    this.sound.play('break');
    this.spawnParticles(x, y, z, id);
    if (drops && this.player.mode === 'survival') this.spawnDrops(x, y, z, id);
    this.remeshUrgent();
  }

  adjacentWater(x, y, z) {
    const w = this.world;
    return w.getBlock(x, y + 1, z) === B.WATER || w.getBlock(x + 1, y, z) === B.WATER || w.getBlock(x - 1, y, z) === B.WATER ||
      w.getBlock(x, y, z + 1) === B.WATER || w.getBlock(x, y, z - 1) === B.WATER;
  }

  spawnDrops(x, y, z, id) {
    const def = BLOCKS[id];
    if (def.leaves) {
      const r = Math.random();
      if (r < 0.06) this.dropItem(x + 0.5, y + 0.5, z + 0.5, B.SAPLING, 1);
      else if (id === B.LEAVES && r < 0.075) this.dropItem(x + 0.5, y + 0.5, z + 0.5, I.APPLE, 1);
      return;
    }
    if (def.drop > 0) {
      let n = 1;
      this.dropItem(x + 0.5, y + 0.5, z + 0.5, def.drop, n);
    }
  }

  popBlock(x, y, z, id) {
    if (this.player.mode === 'survival') this.spawnDrops(x, y, z, id);
  }

  spawnParticles() { /* kept minimal: break sound + crack overlay give feedback */ }

  dropItem(x, y, z, id, count, dmg = 0) {
    if (count <= 0) return;
    this.drops.push(new ItemDrop(x, y, z, id, count, dmg));
  }

  dropSelected(all) {
    const p = this.player;
    const s = this.inv.slots[p.selected];
    if (!s) return;
    const n = all ? s.count : 1;
    const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
    const d = new ItemDrop(ex + dx * 0.3, ey - 0.3, ez + dz * 0.3, s.id, n, s.dmg);
    d.vx = dx * 6; d.vy = dy * 6 + 2; d.vz = dz * 6; d.pickupDelay = 1.5;
    this.drops.push(d);
    s.count -= n;
    if (s.count <= 0) this.inv.slots[p.selected] = null;
  }

  pickBlock() {
    const t = this.target; if (!t) return;
    let id = t.block === B.GRASS || t.block === B.SNOW_GRASS ? t.block : t.block === B.FURNACE_ON ? B.FURNACE : t.block;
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
  }

  useItem() {
    const p = this.player;
    if (p.placeCooldown > 0) return;
    p.placeCooldown = 0.25;
    const t = this.target;
    const held = this.inv.slots[p.selected];
    const w = this.world;
    // interact with blocks
    if (t && !p.sneak) {
      const key = `${t.x},${t.y},${t.z}`;
      if (t.block === B.TABLE) { this.openInventory('table'); return; }
      if (t.block === B.CHEST) {
        let c = this.containers.get(key);
        if (!c) { c = { type: 'chest', slots: new Array(27).fill(null) }; this.containers.set(key, c); }
        this.openInventory('chest', c); return;
      }
      if (t.block === B.FURNACE || t.block === B.FURNACE_ON) {
        let c = this.containers.get(key);
        if (!c) { c = { type: 'furnace', input: null, fuel: null, output: null, burn: 0, burnMax: 0, cook: 0, pos: [t.x, t.y, t.z] }; this.containers.set(key, c); }
        this.openInventory('furnace', c); return;
      }
    }
    if (!held) return;
    const def = itemDef(held.id);
    if (def.food) {
      if (p.mode === 'creative' || p.hunger >= 20) return;
      p.hunger = Math.min(20, p.hunger + def.food);
      p.saturation = Math.min(p.hunger, p.saturation + def.food * 0.6);
      if (def.sick && Math.random() < 0.6) { p.hunger = Math.max(0, p.hunger - 2); this.ui.message('That did not taste good...'); }
      this.sound.play('eat');
      this.consumeHeld();
      p.placeCooldown = 0.6;
      return;
    }
    if (!t || !isBlockItem(held.id)) return;
    const id = held.id;
    const bdef = BLOCKS[id];
    let x = t.x, y = t.y, z = t.z;
    const tb = BLOCKS[t.block];
    if (!tb.replaceable) { x += t.face[0]; y += t.face[1]; z += t.face[2]; }
    if (y < 1 || y >= HEIGHT) return;
    const cur = w.getBlock(x, y, z);
    if (cur !== B.AIR && cur !== B.WATER && !BLOCKS[cur].replaceable) return;
    const below = w.getBlock(x, y - 1, z);
    if (id === B.SAPLING || id === B.FLOWER_RED || id === B.FLOWER_YELLOW || id === B.TALL_GRASS) {
      if (below !== B.GRASS && below !== B.DIRT && below !== B.SNOW_GRASS) return;
      if (cur === B.WATER) return;
    }
    if (id === B.CACTUS && below !== B.SAND && below !== B.CACTUS) return;
    if (id === B.TORCH && (!SOLID[below] || cur === B.WATER)) {
      // allow torch when clicked a solid block face anywhere (rendered as standing torch)
      if (!SOLID[t.block] || cur === B.WATER) return;
    }
    if (bdef.solid) {
      const hw = p.w / 2;
      if (x + 1 > p.x - hw && x < p.x + hw && y + 1 > p.y && y < p.y + p.h && z + 1 > p.z - hw && z < p.z + hw) return;
      for (const m of this.mobs) {
        const mw = m.w / 2;
        if (!m.dead && x + 1 > m.x - mw && x < m.x + mw && y + 1 > m.y && y < m.y + m.h && z + 1 > m.z - mw && z < m.z + mw) return;
      }
    }
    let meta = 0;
    if (id === B.FURNACE || id === B.CHEST || id === B.TABLE) {
      const [fx, , fz] = this.lookDir();
      if (Math.abs(fx) > Math.abs(fz)) meta = (fx > 0 ? 1 : 0) + 1;
      else meta = (fz > 0 ? 5 : 4) + 1;
    }
    w.setBlock(x, y, z, id, meta);
    if (id === B.SAPLING) w.saplings.set(`${x},${y},${z}`, 1200 + Math.floor(Math.random() * 2400));
    this.sound.play('place');
    if (p.mode === 'survival') this.consumeHeld();
    this.remeshUrgent();
  }

  consumeHeld() {
    const p = this.player, s = this.inv.slots[p.selected];
    if (!s || p.mode === 'creative') return;
    s.count--;
    if (s.count <= 0) this.inv.slots[p.selected] = null;
  }

  hurtPlayer(n, fromX, fromZ) {
    const p = this.player;
    if (p.mode === 'creative' || p.dead || p.invuln > 0) return;
    p.health -= n;
    p.invuln = 0.5;
    this.sound.play('hurt');
    $('hurt').style.opacity = 0.5;
    setTimeout(() => { $('hurt').style.opacity = 0; }, 150);
    if (fromX !== undefined) {
      const dx = p.x - fromX, dz = p.z - fromZ, d = Math.hypot(dx, dz) || 1;
      p.vx += dx / d * 6; p.vz += dz / d * 6; p.vy = Math.max(p.vy, 5);
      p.knockT = 0.2;
    }
    if (p.health <= 0) this.die();
  }

  die() {
    const p = this.player;
    p.health = 0; p.dead = true;
    if (this.ui.open) this.ui.close();
    for (let i = 0; i < 36; i++) {
      const s = this.inv.slots[i];
      if (s) { this.dropItem(p.x, p.y + 1, p.z, s.id, s.count, s.dmg); this.inv.slots[i] = null; }
    }
    this.state = 'dead';
    this.mouse.left = this.mouse.right = false;
    document.exitPointerLock();
    this.ui.showScreen('screen-death');
  }

  respawn() {
    const p = this.player;
    p.dead = false; p.health = 20; p.hunger = 20; p.saturation = 5; p.air = p.maxAir; p.fallDist = 0;
    p.x = p.spawn[0] + 0.5; p.z = p.spawn[1] + 0.5; p.y = 120; p.vx = p.vy = p.vz = 0;
    this.needsSurfacePlacement = true;
    this.loading = true;
    this.state = 'loading';
    this.ui.showScreen('screen-loading');
  }

  // ---------------- Chunk streaming ----------------
  getOffsets() {
    const rd = this.settings.renderDist;
    if (this.offsets && this.offsetsRd === rd) return this.offsets;
    const o = [];
    const R = rd + 1;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const d = dx * dx + dz * dz;
      if (d <= (R + 0.5) * (R + 0.5)) o.push([dx, dz, d]);
    }
    o.sort((a, b) => a[2] - b[2]);
    this.offsets = o; this.offsetsRd = rd;
    return o;
  }

  remeshUrgent() {
    const w = this.world;
    for (const c of w.chunks.values()) {
      if (c.dirty && c.mesh) {
        const m = buildChunkMesh(w, c);
        if (m) { this.renderer.setChunkMesh(c, m); c.dirty = false; c.lazy = false; }
      }
    }
  }

  streamChunks() {
    const w = this.world, p = this.player;
    const pcx = Math.floor(p.x) >> 4, pcz = Math.floor(p.z) >> 4;
    const rd = this.settings.renderDist;
    const offs = this.getOffsets();
    const t0 = performance.now();
    const budget = this.loading ? 40 : 7;
    // generate
    for (const [dx, dz] of offs) {
      if (performance.now() - t0 > budget * 0.5) break;
      w.ensureChunk(pcx + dx, pcz + dz);
    }
    // mesh
    let lazyDone = 0;
    for (const [dx, dz, d] of offs) {
      if (performance.now() - t0 > budget) break;
      if (d > (rd + 0.5) * (rd + 0.5)) continue;
      const c = w.getChunk(pcx + dx, pcz + dz);
      if (!c) continue;
      if (!c.mesh || c.dirty || (c.lazy && lazyDone < 2)) {
        if (c.mesh && !c.dirty && c.lazy) lazyDone++;
        const m = buildChunkMesh(w, c);
        if (m) { this.renderer.setChunkMesh(c, m); c.dirty = false; c.lazy = false; }
      }
    }
    // unload far chunks
    const lim = rd + 3;
    for (const [k, c] of w.chunks) {
      if (Math.abs(c.cx - pcx) > lim || Math.abs(c.cz - pcz) > lim) {
        this.renderer.freeChunk(c);
        w.chunks.delete(k);
      }
    }
    if (this.loading) {
      // ready when chunks around player are meshed
      let ready = 0, need = 0;
      for (const [dx, dz, d] of offs) {
        if (d > 4.5) continue;
        need++;
        const c = w.getChunk(pcx + dx, pcz + dz);
        if (c && c.mesh) ready++;
      }
      $('load-progress').style.width = (ready / need * 100) + '%';
      if (ready === need) {
        this.loading = false;
        if (this.needsSurfacePlacement) {
          const x = Math.floor(p.x), z = Math.floor(p.z);
          p.y = w.topY(x, z) + 1;
          // don't spawn inside leaves/trees
          while (collide(w, p.x - 0.3, p.y, p.z - 0.3, p.x + 0.3, p.y + 1.8, p.z + 0.3) && p.y < HEIGHT) p.y++;
          this.needsSurfacePlacement = false;
        }
        this.state = 'playing';
        this.ui.showScreen(null);
        this.lockPointer();
      }
    }
  }

  // ---------------- Player physics ----------------
  updatePlayer(dt) {
    const p = this.player, w = this.world, k = this.keys;
    if (p.dead) return;
    p.invuln = Math.max(0, (p.invuln || 0) - dt);
    p.placeCooldown = Math.max(0, p.placeCooldown - dt);
    p.sneak = k.has('ShiftLeft') || k.has('ShiftRight');
    // arrow keys look around (fallback when the mouse can't be captured)
    const turn = 2.4 * dt * this.settings.sens;
    if (k.has('ArrowLeft')) p.yaw += turn;
    if (k.has('ArrowRight')) p.yaw -= turn;
    if (k.has('ArrowUp')) p.pitch = Math.min(Math.PI / 2 - 0.001, p.pitch + turn);
    if (k.has('ArrowDown')) p.pitch = Math.max(-Math.PI / 2 + 0.001, p.pitch - turn);
    const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const str = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    if (k.has('ControlLeft') && fwd > 0) p.sprint = true;
    if (fwd <= 0 || p.sneak || (p.mode === 'survival' && p.hunger <= 6) || p.hitWallStop) p.sprint = false;
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    let mx = -sy * fwd + cy * str, mz = -cy * fwd - sy * str;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { mx /= ml; mz /= ml; }
    let speed;
    if (p.flying) speed = p.sprint ? 21 : 10.9;
    else if (p.sneak) speed = 1.3;
    else if (p.sprint) speed = 5.6;
    else speed = 4.3;
    if (p.inWater && !p.flying) speed *= 0.5;
    const tvx = mx * speed, tvz = mz * speed;
    let acc = p.flying ? 8 : p.onGround ? 18 : p.inWater ? 6 : 3.2;
    if (p.knockT > 0) { p.knockT -= dt; acc = 0.5; }
    p.vx += (tvx - p.vx) * Math.min(1, acc * dt);
    p.vz += (tvz - p.vz) * Math.min(1, acc * dt);
    if (p.flying) {
      const up = (k.has('Space') ? 1 : 0) - (p.sneak ? 1 : 0);
      p.vy += (up * 8 - p.vy) * Math.min(1, 10 * dt);
      p.fallDist = 0;
    } else if (p.inWater) {
      p.vy -= GRAVITY * 0.22 * dt;
      p.vy *= Math.pow(0.2, dt);
      if (k.has('Space')) p.vy = Math.min(p.vy + 22 * dt, 3.2);
      p.fallDist = 0;
    } else {
      p.vy -= GRAVITY * dt;
      if (k.has('Space') && p.onGround) {
        p.vy = 8.4;
        if (p.sprint) { p.vx -= sy * 2; p.vz -= cy * 2; }
        p.exhaustion += p.sprint ? 0.2 : 0.05;
      }
    }
    p.vy = Math.max(p.vy, -60);
    const ox = p.x, oz = p.z, oy = p.y;
    moveEntity(w, p, dt);
    // don't let sneaking walk off edges
    if (p.sneak && !p.flying && p.onGround) {
      const hw = p.w / 2 - 0.05;
      const below = (x, z) => collide(w, x - hw, p.y - 0.6, z - hw, x + hw, p.y - 0.01, z + hw);
      if (!below(p.x, p.z)) {
        if (below(ox, p.z)) p.x = ox; else if (below(p.x, oz)) p.z = oz; else { p.x = ox; p.z = oz; }
      }
    }
    if (p.flying && p.onGround && p.mode === 'creative' && !k.has('Space')) p.flying = false;
    const moved = Math.hypot(p.x - ox, p.z - oz);
    if (p.sprint && p.mode === 'survival') p.exhaustion += moved * 0.1;
    // fall damage
    if (!p.onGround && p.vy < 0 && !p.inWater && !p.flying) p.fallDist += oy - p.y;
    if (p.onGround) {
      if (p.fallDist > 3.4 && p.mode === 'survival') { this.hurtPlayer(Math.floor(p.fallDist - 3)); }
      p.fallDist = 0;
    }
    // footsteps
    if (p.onGround) {
      p.stepDist += moved;
      if (p.stepDist > 2.1) { p.stepDist = 0; this.sound.play('step'); }
    }
    if (p.inWater && !this.wasInWater && p.vy < -4) this.sound.play('splash');
    this.wasInWater = p.inWater;
    if (p.y < -30) { this.hurtPlayer(100); }
  }

  // 20 Hz game logic
  tick() {
    const p = this.player, w = this.world;
    this.time = (this.time + 1) % DAY;
    // survival stats
    if (p.mode === 'survival' && !p.dead) {
      while (p.exhaustion >= 4) {
        p.exhaustion -= 4;
        if (p.saturation > 0) p.saturation = Math.max(0, p.saturation - 1);
        else p.hunger = Math.max(0, p.hunger - 1);
      }
      if (p.hunger >= 18 && p.health < 20) {
        if (++p.regenT >= 80) { p.regenT = 0; p.health = Math.min(20, p.health + 1); p.exhaustion += 3; }
      } else p.regenT = 0;
      if (p.hunger <= 0) {
        if (++p.starveT >= 80) { p.starveT = 0; if (p.health > 1) this.hurtPlayer(1); }
      }
      if (p.headInWater) {
        p.air--;
        if (p.air <= -20) { p.air = 0; this.hurtPlayer(2); }
      } else p.air = Math.min(p.maxAir, p.air + 5);
    } else p.air = p.maxAir;
    // furnaces
    for (const [key, c] of this.containers) if (c.type === 'furnace') this.tickFurnace(key, c);
    // saplings
    for (const [key, t] of w.saplings) {
      if (t <= 1) {
        const [x, y, z] = key.split(',').map(Number);
        w.saplings.delete(key);
        if (w.getBlock(x, y, z) === B.SAPLING && w.isLoaded(x, z)) { w.growTree(x, y, z); }
      } else w.saplings.set(key, t - 1);
    }
    // spawning (once a second)
    if (this.time % 20 === 0) this.spawnMobs();
    if (this.ui.open === 'furnace') this.ui.refresh();
  }

  tickFurnace(key, f) {
    const res = f.input ? SMELT.get(f.input.id) : undefined;
    const canSmelt = res !== undefined && (!f.output || (f.output.id === res && f.output.count < maxStack(res)));
    const wasBurning = f.burn > 0;
    if (f.burn > 0) f.burn--;
    if (f.burn <= 0 && canSmelt && f.fuel) {
      const fv = itemDef(f.fuel.id)?.fuel || 0;
      if (fv > 0) {
        f.burn = f.burnMax = fv;
        f.fuel.count--; if (f.fuel.count <= 0) f.fuel = null;
      }
    }
    if (f.burn > 0 && canSmelt) {
      f.cook++;
      if (f.cook >= 200) {
        f.cook = 0;
        if (f.output) f.output.count++; else f.output = stack(res, 1);
        f.input.count--; if (f.input.count <= 0) f.input = null;
      }
    } else f.cook = Math.max(0, f.cook - 2);
    const burning = f.burn > 0;
    if (burning !== wasBurning && f.pos) {
      const [x, y, z] = f.pos;
      const cur = this.world.getBlock(x, y, z);
      if (cur === B.FURNACE || cur === B.FURNACE_ON) {
        this.world.setBlock(x, y, z, burning ? B.FURNACE_ON : B.FURNACE, this.world.getMeta(x, y, z));
      }
    }
  }

  spawnMobs() {
    const w = this.world, p = this.player;
    // despawn
    this.mobs = this.mobs.filter(m => {
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (m.dead && m.deathTime > 1) return false;
      if (!w.isLoaded(Math.floor(m.x), Math.floor(m.z))) return false;
      if (MOB_TYPES[m.type].hostile && d > 80) return false;
      return true;
    });
    const boars = this.mobs.filter(m => m.type === 'boar').length;
    const hostiles = this.mobs.filter(m => m.type === 'shambler').length;
    const rnd = (a, b) => a + Math.random() * (b - a);
    if (boars < 10 && Math.random() < 0.25) {
      const ang = Math.random() * Math.PI * 2, r = rnd(24, 64);
      const x = Math.floor(p.x + Math.cos(ang) * r), z = Math.floor(p.z + Math.sin(ang) * r);
      if (w.isLoaded(x, z)) {
        const y = w.topY(x, z);
        if (w.getBlock(x, y, z) === B.GRASS) {
          const n = 1 + Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++) {
            const sx = x + Math.floor(rnd(-2, 3)), sz = z + Math.floor(rnd(-2, 3));
            if (!w.isLoaded(sx, sz)) continue;
            const sy = w.topY(sx, sz);
            if (w.getBlock(sx, sy, sz) === B.GRASS && !collide(w, sx + 0.05, sy + 1, sz + 0.05, sx + 0.95, sy + 2, sz + 0.95))
              this.mobs.push(new Mob('boar', sx + 0.5, sy + 1, sz + 0.5));
          }
        }
      }
    }
    if (hostiles < 12 && p.mode === 'survival') {
      for (let attempt = 0; attempt < 4; attempt++) {
        const ang = Math.random() * Math.PI * 2, r = rnd(20, 48);
        const x = Math.floor(p.x + Math.cos(ang) * r), z = Math.floor(p.z + Math.sin(ang) * r);
        if (!w.isLoaded(x, z)) continue;
        let y;
        if (Math.random() < 0.5) y = w.topY(x, z) + 1;
        else y = Math.floor(rnd(5, Math.max(6, p.y + 10)));
        if (y < 1 || y >= HEIGHT - 2) continue;
        if (!SOLID[w.getBlock(x, y - 1, z)] || BLOCKS[w.getBlock(x, y - 1, z)].leaves) continue;
        if (w.getBlock(x, y, z) !== B.AIR || w.getBlock(x, y + 1, z) !== B.AIR) continue;
        const [sky, blk] = w.getLight(x, y, z);
        const eff = Math.max(sky * this.daylight, blk);
        if (eff > 6) continue;
        this.mobs.push(new Mob('shambler', x + 0.5, y, z + 0.5));
        break;
      }
    }
    // ambient noises
    for (const m of this.mobs) {
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d < 16 && Math.random() < 0.04) this.sound.play(m.type === 'shambler' ? 'groan' : 'grunt');
    }
  }

  // ---------------- Environment ----------------
  envState() {
    const p = this.player;
    const ang = (this.time / DAY) * Math.PI * 2;
    const s = Math.sin(ang);
    const day = Math.max(0, Math.min(1, s * 3 + 0.35));
    this.daylight = 0.2 + 0.8 * day;
    const night = [0.03, 0.04, 0.1], dayC = [0.53, 0.72, 1.0];
    let sky = night.map((n, i) => n + (dayC[i] - n) * day);
    // sunrise/sunset glow
    const glow = Math.max(0, 1 - Math.abs(s + 0.05) * 6) * 0.55;
    sky = [Math.min(1, sky[0] + glow * 0.75), sky[1] + glow * 0.32, Math.max(0, sky[2] - glow * 0.05)];
    const [ex, ey, ez] = this.eyePos();
    const headBlock = this.world.getBlock(Math.floor(ex), Math.floor(ey), Math.floor(ez));
    const rd = this.settings.renderDist * 16;
    let fogNear = rd * 0.55, fogFar = rd * 0.95, fogColor = sky;
    if (headBlock === B.WATER) { fogNear = 0; fogFar = 14; fogColor = [0.05, 0.12, 0.35].map(v => v * (0.3 + 0.7 * this.daylight)); sky = fogColor; }
    // darker sky deep underground
    if (ey < SEA - 20 && headBlock !== B.WATER) {
      const f = Math.min(1, (SEA - 20 - ey) / 30);
      sky = sky.map(v => v * (1 - f * 0.85)); fogColor = sky;
    }
    return {
      daylight: this.daylight, skyColor: sky, fogColor, fogNear, fogFar, sunAngle: ang,
      sunTile: TILE.sun, moonTile: TILE.moon, brightness: this.settings.brightness, clouds: this.cloudB,
    };
  }

  buildClouds() {
    const b = this.cloudB; b.reset();
    const p = this.player;
    const n = this.world.gen.n;
    const CS = 12, R = 20, Y = 118;
    const off = this.time * 0.02 + (this.totalTicks || 0) * 0.0;
    const bx = Math.floor((p.x + off) / CS), bz = Math.floor(p.z / CS);
    const t = TILE.cloud, u0 = (t % ATLAS_TILES) / ATLAS_TILES + 0.01, v0 = Math.floor(t / ATLAS_TILES) / ATLAS_TILES + 0.01;
    const us = 1 / ATLAS_TILES - 0.02;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dz * dz > R * R) continue;
      const cx = bx + dx, cz = bz + dz;
      if (n.noise2(cx * 0.21 + 500, cz * 0.21 + 500) < 0.35) continue;
      const x0 = cx * CS - off, z0 = cz * CS, x1 = x0 + CS, z1 = z0 + CS;
      // single flat layer; shade depends on which side we see it from
      const sh = p.y + 1.6 < Y ? 215 : 255;
      b.vert(x0, Y, z0, u0, v0, 240, 0, sh); b.vert(x1, Y, z0, u0 + us, v0, 240, 0, sh);
      b.vert(x1, Y, z1, u0 + us, v0 + us, 240, 0, sh); b.vert(x0, Y, z1, u0, v0 + us, 240, 0, sh);
    }
  }

  // ---------------- Frame ----------------
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    let dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.fpsCount++; this.fpsTime += dt;
    if (this.fpsTime >= 1) { this.fps = this.fpsCount; this.fpsCount = 0; this.fpsTime = 0; }
    if (!this.world || this.state === 'title') {
      this.renderTitleBackground(now);
      return;
    }
    try {
      this.update(dt);
      this.render(dt);
    } catch (e) {
      console.error(e);
      if (!this._errShown) { this._errShown = true; this.ui.message('Error: ' + e.message, 10); }
    }
  }

  renderTitleBackground() {
    const gl = this.renderer.gl;
    this.renderer.resize();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.08, 0.1, 0.16, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  update(dt) {
    this.streamChunks();
    if (this.state === 'loading') return;
    const active = this.state === 'playing' || this.state === 'inventory';
    if (!active && this.state !== 'dead') return;
    const p = this.player;
    // fixed ticks
    this.tickAcc += dt;
    while (this.tickAcc >= 0.05) { this.tickAcc -= 0.05; this.tick(); }
    if (this.state === 'playing') {
      // targeting
      const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
      this.target = raycast(this.world, ex, ey, ez, dx, dy, dz, p.mode === 'creative' ? 6 : 5);
      this.updateMining(dt);
      if (this.mouse.right && p.placeCooldown <= 0) this.useItem();
    } else { this.target = null; this.mining = null; }
    if (this.state !== 'dead') this.updatePlayer(dt);
    // mobs
    for (const m of this.mobs) m.update(dt, this);
    // drops
    for (const d of this.drops) d.update(dt, this.world);
    if (!p.dead) {
      for (const d of this.drops) {
        if (d.pickupDelay > 0 || d.count <= 0) continue;
        const dx = d.x - p.x, dy = d.y - (p.y + 0.8), dz = d.z - p.z;
        if (dx * dx + dy * dy + dz * dz < 2.6) {
          const left = this.inv.add(d.id, d.count, d.dmg);
          if (left < d.count) { this.sound.play('pop'); d.count = left; }
        }
      }
    }
    this.drops = this.drops.filter(d => d.count > 0 && d.age < 300 && d.y > -20);
    // merge nearby identical drops
    if (this.drops.length > 40) this.drops.splice(0, this.drops.length - 40);
    this.cloudTimer -= dt;
    if (this.cloudTimer <= 0) { this.cloudTimer = 0.25; this.buildClouds(); }
    this.saveTimer += dt;
    if (this.saveTimer > 30) { this.saveTimer = 0; this.save(); }
    this.ui.updateHUD(dt);
    if (this.debug) this.updateDebug();
  }

  updateDebug() {
    const p = this.player, w = this.world;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    const col = w.gen.column(bx, bz);
    const [sky, blk] = w.getLight(bx, by, bz);
    const t = this.target;
    $('debug').textContent =
      `Craftmine  ${this.fps} fps\n` +
      `XYZ: ${p.x.toFixed(2)} / ${p.y.toFixed(2)} / ${p.z.toFixed(2)}\n` +
      `Block: ${bx} ${by} ${bz}  Chunk: ${bx >> 4} ${bz >> 4}\n` +
      `Facing: ${['north', 'west', 'south', 'east'][Math.round(((p.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2)) % 4]}\n` +
      `Biome: ${BIOME_NAMES[col.biome]}  Light: sky ${sky} block ${blk}\n` +
      `Time: ${this.time}  Daylight: ${this.daylight.toFixed(2)}\n` +
      `Chunks: ${w.chunks.size} loaded, ${this.renderer.stats.chunks} drawn, ${this.renderer.stats.quads} quads\n` +
      `Mobs: ${this.mobs.length}  Drops: ${this.drops.length}  Seed: ${this.seed}\n` +
      (t ? `Looking at: ${BLOCKS[t.block].name} (${t.x} ${t.y} ${t.z})` : '');
  }

  render() {
    const p = this.player, r = this.renderer;
    const [ex, ey, ez] = this.eyePos();
    let fov = this.settings.fov;
    if (p.sprint) fov *= 1.1;
    if (p.flying && p.sprint) fov *= 1.05;
    this.curFov = this.curFov ? this.curFov + (fov - this.curFov) * 0.2 : fov;
    const cam = { x: ex, y: ey, z: ez, yaw: p.yaw, pitch: p.pitch, fov: this.curFov };
    const env = this.envState();
    r.beginFrame(cam, env);
    r.drawSky(env);
    r.drawChunks(this.world.chunks.values(), cam);
    // entities
    const gl = r.gl;
    gl.disable(gl.CULL_FACE);
    const b = r.dynBuilder();
    for (const m of this.mobs) m.draw(b, this.world);
    r.drawDyn(b);
    // dropped items (icon texture)
    const ib = r.dynBuilder();
    for (const d of this.drops) d.draw(ib, this.world, cam);
    r.drawDyn(ib, r.iconTex);
    // breaking cracks
    if (this.mining && this.mining.progress > 0) {
      const m = this.mining;
      const stage = Math.min(9, Math.floor(m.progress * 10));
      const cb = r.dynBuilder();
      const t = TILE['crack' + stage];
      const u0 = (t % ATLAS_TILES) / ATLAS_TILES, v0 = Math.floor(t / ATLAS_TILES) / ATLAS_TILES, s = 1 / ATLAS_TILES;
      const e = 0.004, x0 = m.x - e, y0 = m.y - e, z0 = m.z - e, x1 = m.x + 1 + e, y1 = m.y + 1 + e, z1 = m.z + 1 + e;
      const L = this.world.getLight(m.x, m.y + 1, m.z);
      const sk = Math.max(L[0], 8) * 16, bk = L[1] * 16;
      const faces = [
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
        [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
        [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      ];
      const uv = [[0, 1], [1, 1], [1, 0], [0, 0]];
      for (const f of faces) for (let k = 0; k < 4; k++) cb.vert(f[k][0], f[k][1], f[k][2], u0 + uv[k][0] * s, v0 + uv[k][1] * s, sk, bk, 255);
      r.drawDyn(cb, null, true);
    }
    r.drawWater(cam);
    // selection outline
    if (this.target && !this.hideHud) {
      const t = this.target;
      if (CROSS[t.block]) r.drawBoxLines(t.x + 0.15, t.y, t.z + 0.15, t.x + 0.85, t.y + 0.9, t.z + 0.85, [0, 0, 0, 0.6]);
      else r.drawBoxLines(t.x, t.y, t.z, t.x + 1, t.y + 1, t.z + 1, [0, 0, 0, 0.6]);
    }
    // underwater overlay
    $('water-overlay').style.opacity = this.world.getBlock(Math.floor(ex), Math.floor(ey), Math.floor(ez)) === B.WATER ? 1 : 0;
  }
}

function safeParse(t) {
  if (!t) return null;
  try { return JSON.parse(t); } catch { return null; }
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
