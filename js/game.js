// Main game: loop, player, input, dimensions, chunk streaming, saving, rendering.
import { B, I, BLOCKS, ITEMS, SOLID, OPAQUE, CROSS, SHAPED, HEIGHT, SEA, SMELT, itemDef, selectionBoxes } from './blocks.js';
import { buildAtlas, buildIcons, TILE, ATLAS_TILES, iconIndex, ICON_COLS } from './textures.js';
import { World, buildChunkMesh, raycast, BIOME, BIOME_NAMES } from './world.js';
import { Renderer, DynBuilder } from './renderer.js';
import { moveEntity, collide, Mob, ItemDrop, GRAVITY, MOB_TYPES, HOSTILE_OVER, HOSTILE_NETHER, Particle, drawBiped, drawBox } from './entities.js';
import { Inventory, stack, enchLevel } from './crafting.js';
import { UI } from './ui.js';
import { Sound } from './sound.js';
import { BlockLogic } from './logic.js';
import { Actions } from './actions.js';

const SAVE_KEY = 'craftmine.save.v2';
const OLD_SAVE_KEY = 'craftmine.save.v1';
const SETTINGS_KEY = 'craftmine.settings.v1';
export const DAY = 24000;
const $ = (id) => document.getElementById(id);

const store = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); return true; } catch { return false; } },
};

const DEFAULT_SETTINGS = { renderDist: 6, fov: 70, sens: 1, volume: 0.5, brightness: 0.15 };
export const DIFFICULTIES = ['Peaceful', 'Easy', 'Normal', 'Hard'];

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
    this.logic = new BlockLogic(this);
    this.settings = Object.assign({}, DEFAULT_SETTINGS, safeParse(store.get(SETTINGS_KEY)) || {});
    this.sound.volume = this.settings.volume;
    this.state = 'title';
    this.keys = new Set();
    this.mouse = { left: false, right: false };
    this.cloudB = new DynBuilder();
    this.cloudTimer = 0;
    this.camMode = 0; // 0 first person, 1 behind, 2 in front
    this.bindInput();
    this.bindMenus();
    this.showTitle();
    this.last = performance.now();
    this.fpsCount = 0; this.fpsTime = 0; this.fps = 0;
    this.debug = false; this.hideHud = false;
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------------- Menus ----------------
  loadSave() { return safeParse(store.get(SAVE_KEY)) || safeParse(store.get(OLD_SAVE_KEY)); }
  showTitle() {
    this.state = 'title';
    this.ui.showScreen('screen-title');
    $('btn-continue').style.display = this.loadSave() ? 'block' : 'none';
    $('hud').style.display = 'none';
    $('hand').style.display = 'none';
  }

  bindMenus() {
    $('btn-continue').onclick = () => { this.sound.ensure(); const sv = this.loadSave(); if (sv) this.startGame(sv); };
    $('btn-new').onclick = () => { this.ui.showScreen('screen-new'); $('seed').value = ''; };
    $('btn-help').onclick = () => this.ui.showScreen('screen-help');
    $('btn-help-back').onclick = () => this.state === 'title' ? this.showTitle() : this.ui.showScreen('screen-pause');
    $('btn-new-back').onclick = () => this.showTitle();
    $('btn-create').onclick = () => {
      if (this.loadSave() && !this.confirmedReplace) { this.ui.showScreen('screen-confirm'); return; }
      this.confirmedReplace = false;
      this.sound.ensure();
      const txt = $('seed').value.trim();
      let seed;
      if (!txt) seed = Math.floor(Math.random() * 2147483647);
      else if (/^-?\d+$/.test(txt)) seed = parseInt(txt, 10) | 0;
      else { seed = 0; for (const ch of txt) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0; }
      this.startGame({ seed, mode: $('mode').value, difficulty: parseInt($('difficulty').value, 10), fresh: true });
    };
    $('btn-confirm-yes').onclick = () => { this.confirmedReplace = true; this.ui.showScreen('screen-new'); $('btn-create').click(); };
    $('btn-confirm-no').onclick = () => this.ui.showScreen('screen-new');
    $('btn-resume').onclick = () => this.resume();
    $('btn-mode').onclick = () => { this.toggleMode(); };
    $('btn-diff').onclick = () => { this.difficulty = (this.difficulty + 1) % 4; this.updatePauseLabels(); };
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
    const ci = $('chat-input');
    ci.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const t = ci.value.trim(); this.closeChat(); if (t) this.submitChat(t); }
      else if (e.key === 'Escape') { e.preventDefault(); this.closeChat(); }
      else if (e.key === 'ArrowUp' && this.chatHist?.length) { this.chatHistI = Math.max(0, (this.chatHistI ?? this.chatHist.length) - 1); ci.value = this.chatHist[this.chatHistI]; }
    });
  }

  updatePauseLabels() {
    $('btn-mode').textContent = 'Game Mode: ' + (this.player.mode === 'survival' ? 'Survival' : 'Creative');
    $('btn-diff').textContent = 'Difficulty: ' + DIFFICULTIES[this.difficulty];
  }

  startGame(save) {
    this.unloadAll();
    this.seed = save.seed;
    this.difficulty = save.difficulty ?? 2;
    this.dim = save.dim || 'over';
    // per-dimension world data
    this.dims = save.dims || { over: { world: save.world, containers: save.containers || [] } };
    this.inv = new Inventory();
    if (save.inv) this.inv.load(save.inv);
    this.time = save.time ?? 1000;
    this.raining = !!save.raining; this.thunder = !!save.thunder;
    this.weatherT = save.weatherT ?? 6000 + Math.random() * 12000;
    this.rainLevel = this.raining ? 1 : 0;
    const p = save.player;
    this.player = {
      x: 0.5, y: 100, z: 0.5, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, eye: 1.62, stepH: 0.6,
      yaw: 0, pitch: 0, onGround: false, health: 20, hunger: 20, saturation: 5, exhaustion: 0,
      air: 300, maxAir: 300, selected: 0, mode: save.mode || 'survival', flying: false, dead: false,
      fallDist: 0, sprint: false, sneak: false, spawn: null, bed: null, regenT: 0, starveT: 0, drownT: 0,
      stepDist: 0, placeCooldown: 0, breakCooldown: 0, xpLevel: 0, xpTotal: 0, xpProgress: 0,
      fireT: 0, fireTick: 0, regenEffect: 0, absorb: 0, hungerEffect: 0, enchSeed: (Math.random() * 1e9) | 0,
      portalT: 0, portalCool: 0, swing: 0, bowT: 0, useT: 0, blocking: false, armorTick: 0,
    };
    if (p) Object.assign(this.player, p);
    this.recalcXP();
    this.enterDim(this.dim, !p);
    this.state = 'loading';
    this.ui.showScreen('screen-loading');
    $('hud').style.display = 'block';
    this.saveTimer = 0;
    this.tickAcc = 0;
    if (save.fresh && this.player.mode === 'survival') this.ui.message('Punch a tree to get started. E opens your inventory.', 6);
  }

  // Build the World object for a dimension from stored data
  enterDim(dim, placeAtSpawn) {
    if (this.world) { this.stashDim(); for (const c of this.world.chunks.values()) this.renderer.freeChunk(c); }
    this.dim = dim;
    const d = this.dims[dim] || (this.dims[dim] = { world: null, containers: [] });
    this.world = new World(this.seed, d.world, dim);
    this.world.onPop = (x, y, z, id, meta) => this.popBlock(x, y, z, id, meta);
    this.world.onChange = (x, y, z, old, id) => this.logic.onChange(x, y, z, old, id);
    this.containers = new Map(d.containers || []);
    for (const [, c] of this.containers) this.reviveContainer(c);
    this.mobs = []; this.drops = []; this.projectiles = []; this.orbs = []; this.tnts = []; this.parts = [];
    this.daylight = 1;
    const p = this.player;
    if (dim === 'over' && !p.spawn) p.spawn = this.findSpawn();
    if (placeAtSpawn) { p.x = p.spawn[0] + 0.5; p.z = p.spawn[1] + 0.5; p.y = 120; }
    this.needsSurfacePlacement = placeAtSpawn;
    this.mining = null; this.target = null; this.offsets = null;
    this.loading = true;
  }
  stashDim() {
    if (!this.world) return;
    this.dims[this.dim] = { world: this.world.serialize(), containers: [...this.containers] };
  }

  reviveContainer(c) {
    const rv = (a) => a ? stack(a.id, a.count, a.dmg, a.ench) : null;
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
    this.updatePauseLabels();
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

  setMode(mode) {
    const p = this.player;
    p.mode = mode;
    if (p.mode === 'survival') p.flying = false;
    this.ui.message('Game mode: ' + (p.mode === 'survival' ? 'Survival' : 'Creative'));
    if (this.state === 'paused') this.updatePauseLabels();
  }
  toggleMode() { this.setMode(this.player.mode === 'survival' ? 'creative' : 'survival'); }

  save() {
    if (!this.world || this.state === 'title') return;
    const p = this.player;
    this.stashDim();
    const pl = {};
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'health', 'hunger', 'saturation', 'mode', 'spawn', 'bed', 'selected', 'flying',
      'xpTotal', 'enchSeed', 'fireT', 'air']) pl[k] = p[k];
    if (p.dead) { pl.health = 20; pl.dead = false; }
    const data = {
      v: 2, seed: this.seed, mode: p.mode, time: this.time, difficulty: this.difficulty, dim: p.dead ? 'over' : this.dim,
      raining: this.raining, thunder: this.thunder, weatherT: this.weatherT,
      player: p.dead ? { ...pl, x: p.spawn[0] + 0.5, y: 120, z: p.spawn[1] + 0.5 } : pl,
      inv: this.inv.serialize(), dims: this.dims,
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
      if (document.pointerLockElement !== c && this.state === 'playing' && !this.ui.open && !this.chatOpen) this.pause();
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
      if (e.button === 0) { this.mouse.left = true; this.player.swing = 1; this.attackOrStartMine(); }
      else if (e.button === 2) { this.mouse.right = true; this.player.placeCooldown = 0; this.useItem(true); }
      else if (e.button === 1) { e.preventDefault(); this.pickBlock(); }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.mouse.left = false; this.mining = null; }
      if (e.button === 2) { this.mouse.right = false; this.releaseUse(); }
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
      if (['Space', 'F3', 'F1', 'F5', 'Tab', 'ControlLeft', 'ControlRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash'].includes(k) ||
        (e.ctrlKey && ['KeyS', 'KeyD', 'KeyA', 'KeyQ', 'KeyE', 'KeyF', 'KeyG'].includes(k))) e.preventDefault();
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
      if (k === 'KeyT' || k === 'Enter') { e.preventDefault(); this.openChat(''); }
      if (k === 'Slash') this.openChat('/');
      if (k === 'F3') { this.debug = !this.debug; $('debug').style.display = this.debug ? 'block' : 'none'; }
      if (k === 'F1') { this.hideHud = !this.hideHud; $('hud').style.opacity = this.hideHud ? 0 : 1; }
      if (k === 'F5') this.camMode = (this.camMode + 1) % 3;
      if (k === 'KeyG' && e.shiftKey) this.toggleMode();
    });
    document.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    window.addEventListener('beforeunload', () => this.save());
  }

  openChat(prefix) {
    this.chatOpen = true;
    this.keys.clear(); this.mouse.left = this.mouse.right = false;
    const ci = $('chat-input');
    ci.style.display = 'block'; ci.value = prefix;
    document.exitPointerLock();
    setTimeout(() => { ci.focus(); ci.setSelectionRange(ci.value.length, ci.value.length); }, 0);
  }
  closeChat() {
    this.chatOpen = false;
    const ci = $('chat-input');
    ci.style.display = 'none'; ci.blur();
    if (this.state === 'playing') this.lockPointer();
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

  eyePos() { const p = this.player; return [p.x, p.y + (p.sneak ? p.eye - 0.08 : p.eye), p.z]; }
  lookDir() {
    const p = this.player, cp = Math.cos(p.pitch);
    return [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp];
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
    let n = 0;
    for (const c of w.chunks.values()) {
      if (c.dirty && c.mesh && n < 6) {
        const m = buildChunkMesh(w, c);
        if (m) { this.renderer.setChunkMesh(c, m); c.dirty = false; c.lazy = false; n++; }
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
    for (const [dx, dz] of offs) {
      if (performance.now() - t0 > budget * 0.5) break;
      w.ensureChunk(pcx + dx, pcz + dz);
    }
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
    const lim = rd + 3;
    for (const [k, c] of w.chunks) {
      if (Math.abs(c.cx - pcx) > lim || Math.abs(c.cz - pcz) > lim) {
        this.renderer.freeChunk(c);
        w.chunks.delete(k);
      }
    }
    if (this.loading) {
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
        if (this.checkBedOnLoad) {
          this.checkBedOnLoad = false;
          const bd = p.bed;
          if (!bd || w.getBlock(bd[0], bd[1], bd[2]) !== B.BED) {
            p.bed = null; this.needsSurfacePlacement = true; p.x = p.spawn[0] + 0.5; p.z = p.spawn[1] + 0.5;
            this.ui.message('Your bed was missing or blocked');
          }
        }
        if (this.pendingPortal) { this.placeAtPortal(); this.pendingPortal = null; }
        else if (this.needsSurfacePlacement) {
          const x = Math.floor(p.x), z = Math.floor(p.z);
          p.y = w.topY(x, z) + 1;
          while (collide(w, p.x - 0.3, p.y, p.z - 0.3, p.x + 0.3, p.y + 1.8, p.z + 0.3) && p.y < HEIGHT) p.y++;
          this.needsSurfacePlacement = false;
        }
        if (this.state === 'loading') {
          this.state = 'playing';
          this.ui.showScreen(null);
          this.lockPointer();
        }
      }
    }
  }

  // ---------------- Player physics ----------------
  updatePlayer(dt) {
    const p = this.player, w = this.world, k = this.chatOpen ? new Set() : this.keys;
    if (p.dead) return;
    p.invuln = Math.max(0, (p.invuln || 0) - dt);
    p.placeCooldown = Math.max(0, p.placeCooldown - dt);
    p.swing = Math.max(0, p.swing - dt * 4);
    // Ctrl or C crouches; Shift sprints
    p.sneak = k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyC');
    const turn = 2.4 * dt * this.settings.sens;
    if (k.has('ArrowLeft')) p.yaw += turn;
    if (k.has('ArrowRight')) p.yaw -= turn;
    if (k.has('ArrowUp')) p.pitch = Math.min(Math.PI / 2 - 0.001, p.pitch + turn);
    if (k.has('ArrowDown')) p.pitch = Math.max(-Math.PI / 2 + 0.001, p.pitch - turn);
    const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const str = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    if ((k.has('ShiftLeft') || k.has('ShiftRight')) && fwd > 0) p.sprint = true;
    if (fwd <= 0 || p.sneak || (p.mode === 'survival' && p.hunger <= 6) || p.using) p.sprint = false;
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    let mx = -sy * fwd + cy * str, mz = -cy * fwd - sy * str;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { mx /= ml; mz /= ml; }
    let speed;
    if (p.flying) speed = p.sprint ? 21 : 10.9;
    else if (p.sneak) speed = 1.3;
    else if (p.sprint) speed = 5.6;
    else speed = 4.3;
    if (p.using && !p.flying) speed *= 0.3;
    if ((p.inWater || p.inLava) && !p.flying) speed *= p.inLava ? 0.35 : 0.5;
    if (p.groundBlock === B.SOUL_SAND) speed *= 0.45;
    const tvx = mx * speed, tvz = mz * speed;
    const slip = p.groundBlock === B.ICE ? 0.18 : 1;
    let acc = p.flying ? 8 : p.onGround ? 18 * slip : (p.inWater || p.inLava) ? 6 : 3.2;
    if (p.knockT > 0) { p.knockT -= dt; acc = 0.5; }
    p.vx += (tvx - p.vx) * Math.min(1, acc * dt);
    p.vz += (tvz - p.vz) * Math.min(1, acc * dt);
    if (p.flying) {
      const up = (k.has('Space') ? 1 : 0) - (p.sneak ? 1 : 0);
      p.vy += (up * 8 - p.vy) * Math.min(1, 10 * dt);
      p.fallDist = 0;
    } else if (p.onLadder) {
      p.vy = k.has('Space') || (fwd && p.hitWall) ? 2.4 : p.sneak ? 0 : Math.max(p.vy - GRAVITY * dt, -3);
      p.fallDist = 0;
    } else if (p.inWater || p.inLava) {
      p.vy -= GRAVITY * (p.inLava ? 0.12 : 0.22) * dt;
      p.vy *= Math.pow(p.inLava ? 0.1 : 0.2, dt);
      if (k.has('Space')) p.vy = Math.min(p.vy + 22 * dt, p.inLava ? 1.6 : 3.2);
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
    if (p.inWeb) p.fallDist = 0;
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
    if (p.inWater && p.mode === 'survival') p.exhaustion += moved * 0.015;
    if (!p.onGround && p.y < oy && !p.inWater && !p.flying && !p.onLadder) p.fallDist += oy - p.y;
    if (p.onGround || p.inWater) {
      if (p.fallDist > 3.4 && p.mode === 'survival' && !p.inWater) {
        let dmg = Math.floor(p.fallDist - 3);
        const ff = enchLevel(this.inv.armor[3], 'feather');
        if (ff) dmg = Math.round(dmg * (1 - Math.min(0.8, ff * 0.12 + 0.04 * this.protLevel())));
        if (this.groundBlockAt(p) === B.FARMLAND && Math.random() < 0.6) {
          const fx = Math.floor(p.x), fz = Math.floor(p.z), fy = Math.floor(p.y - 0.1);
          w.setBlock(fx, fy, fz, B.DIRT);
        }
        this.hurtPlayer(dmg, undefined, undefined, 'fall');
      }
      p.fallDist = 0;
    }
    if (p.onGround) {
      p.stepDist += moved;
      if (p.stepDist > 2.1) { p.stepDist = 0; this.sound.play('step'); }
    }
    if (p.inWater && !this.wasInWater && p.vy < -4) this.sound.play('splash');
    this.wasInWater = p.inWater;
    if (p.y < -30) this.hurtPlayer(100, undefined, undefined, 'void');
    // pressure plates under the player
    this.checkPlate(p);
    // portals
    if (p.inPortal && p.portalCool <= 0) {
      p.portalT += dt;
      if (p.portalT > (p.mode === 'creative' ? 0.3 : 3.5)) { p.portalT = 0; p.portalCool = 4; this.travelPortal(); }
      if (Math.random() < dt * 4) this.sound.play('portal');
    } else { p.portalT = 0; if (!p.inPortal) p.portalCool = Math.max(0, p.portalCool - dt); }
  }
  groundBlockAt(e) { return this.world.getBlock(Math.floor(e.x), Math.floor(e.y - 0.05), Math.floor(e.z)); }

  // 20 Hz game logic
  tick() {
    const p = this.player, w = this.world;
    this.time = (this.time + 1) % DAY;
    w.runScheduled((x, y, z) => this.logic.scheduled(x, y, z));
    if (w.tickNo % 2 === 0) w.randomTicks((x, y, z, id, m) => this.logic.randomTick(x, y, z, id, m), Math.floor(p.x), Math.floor(p.z), 4, 6);
    // survival stats
    if (p.mode === 'survival' && !p.dead) {
      if (p.hungerEffect > 0) { p.hungerEffect--; p.exhaustion += 0.025; }
      while (p.exhaustion >= 4) {
        p.exhaustion -= 4;
        if (p.saturation > 0) p.saturation = Math.max(0, p.saturation - 1);
        else if (this.difficulty > 0) p.hunger = Math.max(0, p.hunger - 1);
      }
      if (this.difficulty === 0) { if (w.tickNo % 20 === 0 && p.health < 20) p.health++; if (w.tickNo % 40 === 0 && p.hunger < 20) p.hunger++; }
      if (p.hunger >= 18 && p.health < 20) {
        if (++p.regenT >= 80) { p.regenT = 0; p.health = Math.min(20, p.health + 1); p.exhaustion += 3; }
      } else p.regenT = 0;
      if (p.regenEffect > 0) { p.regenEffect--; if (p.regenEffect % 50 === 0) p.health = Math.min(20, p.health + 1); }
      if (p.hunger <= 0) {
        if (++p.starveT >= 80) { p.starveT = 0; const floor = [20, 10, 1, 0][this.difficulty]; if (p.health > floor) this.hurtPlayer(1, undefined, undefined, 'starve'); }
      }
      if (p.headInWater) {
        const resp = enchLevel(this.inv.armor[0], 'respiration');
        if (Math.random() >= resp / (resp + 1)) p.air--;
        if (p.air <= -20) { p.air = 0; this.hurtPlayer(2, undefined, undefined, 'drown'); }
      } else p.air = Math.min(p.maxAir, p.air + 5);
      // fire and lava
      if (p.inLava) { p.fireT = Math.max(p.fireT, 300); if (w.tickNo % 10 === 0) this.hurtPlayer(4, undefined, undefined, 'lava'); }
      else if (p.inFire) { p.fireT = Math.max(p.fireT, 160); if (w.tickNo % 10 === 0) this.hurtPlayer(1, undefined, undefined, 'fire'); }
      if (p.inWater || (this.raining && w.getLight(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z))[0] >= 15 && w.dim === 'over')) p.fireT = 0;
      if (p.fireT > 0) { p.fireT--; if (p.fireT % 20 === 0 && !p.inLava) this.hurtPlayer(1, undefined, undefined, 'fire'); }
      // cactus
      if (this.touchingCactus(p) && w.tickNo % 10 === 0) this.hurtPlayer(1, undefined, undefined, 'cactus');
    } else { p.air = p.maxAir; p.fireT = 0; }
    for (const [key, c] of this.containers) if (c.type === 'furnace') this.tickFurnace(key, c);
    if (this.time % 20 === 0) { this.spawnMobs(); this.tickSpawners(); }
    this.tickWeather();
    if (this.ui.open === 'furnace') this.ui.refresh();
  }

  touchingCactus(e) {
    const w = this.world, hw = e.w / 2 + 0.07;
    for (let y = Math.floor(e.y); y <= Math.floor(e.y + e.h); y++)
      for (let z = Math.floor(e.z - hw); z <= Math.floor(e.z + hw); z++)
        for (let x = Math.floor(e.x - hw); x <= Math.floor(e.x + hw); x++)
          if (w.getBlock(x, y, z) === B.CACTUS) {
            if (e.x + hw > x + 1 / 16 && e.x - hw < x + 15 / 16 && e.z + hw > z + 1 / 16 && e.z - hw < z + 15 / 16) return true;
          }
    return false;
  }

  tickFurnace(key, f) {
    const res = f.input ? SMELT.get(f.input.id) : undefined;
    const canSmelt = res !== undefined && (!f.output || (f.output.id === res && f.output.count < 64));
    const wasBurning = f.burn > 0;
    if (f.burn > 0) f.burn--;
    if (f.burn <= 0 && canSmelt && f.fuel) {
      const fv = itemDef(f.fuel.id)?.fuel || 0;
      if (fv > 0) {
        f.burn = f.burnMax = fv;
        if (f.fuel.id === I.LAVA_BUCKET) f.fuel = stack(I.BUCKET, 1);
        else { f.fuel.count--; if (f.fuel.count <= 0) f.fuel = null; }
      }
    }
    if (f.burn > 0 && canSmelt) {
      f.cook++;
      if (f.cook >= 200) {
        f.cook = 0;
        if (f.output) f.output.count++; else f.output = stack(res, 1);
        f.xp = (f.xp || 0) + smeltXP(res);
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
  furnaceXP(f, s) {
    if (!f || !f.xp) return;
    const n = Math.floor(f.xp) + (Math.random() < f.xp % 1 ? 1 : 0);
    f.xp = 0;
    if (n > 0) this.spawnXP(this.player.x, this.player.y + 1, this.player.z, n);
  }

  // ---------------- Mobs ----------------
  spawnMobs() {
    const w = this.world, p = this.player;
    this.mobs = this.mobs.filter(m => {
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (m.dead && m.deathTime > 1) return false;
      if (!w.isLoaded(Math.floor(m.x), Math.floor(m.z))) return false;
      if (m.hostile && (d > 80 || this.difficulty === 0) && !m.persistent) return false;
      return true;
    });
    const count = (pred) => this.mobs.filter(pred).length;
    const rnd = (a, b) => a + Math.random() * (b - a);
    if (w.dim === 'over') {
      if (count(m => m.T.passive) < 12 && Math.random() < 0.25) {
        const ang = Math.random() * Math.PI * 2, r = rnd(24, 64);
        const x = Math.floor(p.x + Math.cos(ang) * r), z = Math.floor(p.z + Math.sin(ang) * r);
        if (w.isLoaded(x, z)) {
          const y = w.topY(x, z);
          if (w.getBlock(x, y, z) === B.GRASS) {
            const type = ['boar', 'woolly', 'cluck', 'woolly', 'boar'][Math.floor(Math.random() * 5)];
            const n = 1 + Math.floor(Math.random() * 3);
            for (let i = 0; i < n; i++) {
              const sx = x + Math.floor(rnd(-2, 3)), sz = z + Math.floor(rnd(-2, 3));
              if (!w.isLoaded(sx, sz)) continue;
              const sy = w.topY(sx, sz);
              if (w.getBlock(sx, sy, sz) === B.GRASS && !collide(w, sx + 0.05, sy + 1, sz + 0.05, sx + 0.95, sy + 2, sz + 0.95))
                this.mobs.push(new Mob(type, sx + 0.5, sy + 1, sz + 0.5));
            }
          }
        }
      }
    }
    if (count(m => m.hostile) < 6 + this.difficulty * 3 && p.mode === 'survival' && this.difficulty > 0) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const ang = Math.random() * Math.PI * 2, r = rnd(20, 44);
        const x = Math.floor(p.x + Math.cos(ang) * r), z = Math.floor(p.z + Math.sin(ang) * r);
        if (!w.isLoaded(x, z)) continue;
        let y;
        if (w.dim === 'over' && Math.random() < 0.5) y = w.topY(x, z) + 1;
        else y = Math.floor(rnd(5, Math.max(6, Math.min(118, p.y + 12))));
        if (y < 1 || y >= HEIGHT - 2) continue;
        const under = w.getBlock(x, y - 1, z);
        if (!OPAQUE[under] || BLOCKS[under].leaves || under === B.BEDROCK) continue;
        if (w.getBlock(x, y, z) !== B.AIR || w.getBlock(x, y + 1, z) !== B.AIR) continue;
        let type;
        if (w.dim === 'nether') {
          type = HOSTILE_NETHER[Math.floor(Math.random() * HOSTILE_NETHER.length)];
          if (type === 'scorchling' && Math.random() < 0.5) continue;
        } else {
          const [sky, blk] = w.getLight(x, y, z);
          if (Math.max(Math.round(sky * this.daylight), blk) > 7) continue;
          type = HOSTILE_OVER[Math.floor(Math.random() * HOSTILE_OVER.length)];
        }
        const T = MOB_TYPES[type];
        if (collide(w, x + 0.5 - T.w / 2, y, z + 0.5 - T.w / 2, x + 0.5 + T.w / 2, y + T.h, z + 0.5 + T.w / 2)) continue;
        this.mobs.push(new Mob(type, x + 0.5, y, z + 0.5));
        break;
      }
    }
    for (const m of this.mobs) {
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d < 16 && !m.dead && Math.random() < 0.04) {
        const s = { shambler: 'groan', boar: 'grunt', woolly: 'baa', cluck: 'cluck', bonewalker: 'rattle' }[m.type];
        if (s) this.sound.play(s);
      }
    }
  }

  // ---------------- Environment ----------------
  envState() {
    const w = this.world;
    const [ex, ey, ez] = this.eyePos();
    const headBlock = w.getBlock(Math.floor(ex), Math.floor(ey), Math.floor(ez));
    const rd = this.settings.renderDist * 16;
    if (w.dim === 'nether') {
      this.daylight = 0;
      let fog = [0.22, 0.05, 0.04];
      let fogNear = rd * 0.15, fogFar = rd * 0.75;
      if (headBlock === B.LAVA) { fog = [0.8, 0.3, 0.05]; fogNear = 0; fogFar = 2; }
      return { daylight: 0, skyColor: fog, fogColor: fog, fogNear, fogFar, sunAngle: -10, sunTile: TILE.sun, moonTile: TILE.moon,
        brightness: Math.max(this.settings.brightness, 0.1), clouds: null, noSky: true };
    }
    const ang = (this.time / DAY) * Math.PI * 2;
    const s = Math.sin(ang);
    const day = Math.max(0, Math.min(1, s * 3 + 0.35));
    const rainDim = 1 - this.rainLevel * (this.thunder ? 0.45 : 0.3);
    this.daylight = (0.2 + 0.8 * day) * rainDim;
    if (this.flash > 0) this.daylight = 1;
    const night = [0.03, 0.04, 0.1], dayC = [0.53, 0.72, 1.0];
    let sky = night.map((n, i) => n + (dayC[i] - n) * day);
    const glow = Math.max(0, 1 - Math.abs(s + 0.05) * 6) * 0.55 * (1 - this.rainLevel);
    sky = [Math.min(1, sky[0] + glow * 0.75), sky[1] + glow * 0.32, Math.max(0, sky[2] - glow * 0.05)];
    if (this.rainLevel > 0) { const gr = (sky[0] + sky[1] + sky[2]) / 3; sky = sky.map(v => (v + (gr * 0.8 - v) * this.rainLevel * 0.7) * rainDim); }
    let fogNear = rd * 0.55, fogFar = rd * 0.95, fogColor = sky;
    if (this.rainLevel > 0) { fogNear *= 1 - this.rainLevel * 0.4; }
    if (headBlock === B.WATER) { fogNear = 0; fogFar = 14; fogColor = [0.05, 0.12, 0.35].map(v => v * (0.3 + 0.7 * this.daylight)); sky = fogColor; }
    if (headBlock === B.LAVA) { fogNear = 0; fogFar = 2; fogColor = [0.8, 0.3, 0.05]; sky = fogColor; }
    if (ey < SEA - 20 && headBlock !== B.WATER) {
      const f = Math.min(1, (SEA - 20 - ey) / 30);
      sky = sky.map(v => v * (1 - f * 0.85)); fogColor = sky;
    }
    return {
      daylight: this.daylight, skyColor: sky, fogColor, fogNear, fogFar, sunAngle: ang,
      sunTile: TILE.sun, moonTile: TILE.moon, brightness: this.settings.brightness, clouds: this.cloudB,
    };
  }

  tickWeather() {
    if (this.world.dim !== 'over') return;
    this.weatherT--;
    if (this.weatherT <= 0) {
      this.raining = !this.raining;
      this.thunder = this.raining && Math.random() < 0.3;
      this.weatherT = this.raining ? 2400 + Math.random() * 9600 : 12000 + Math.random() * 36000;
    }
    const target = this.raining ? 1 : 0;
    this.rainLevel += Math.sign(target - this.rainLevel) * Math.min(Math.abs(target - this.rainLevel), 0.005);
    if (this.thunder && Math.random() < 1 / 2000) this.lightning();
  }
  lightning() {
    const p = this.player, w = this.world;
    const x = Math.floor(p.x + (Math.random() - 0.5) * 120), z = Math.floor(p.z + (Math.random() - 0.5) * 120);
    this.flash = 0.25;
    setTimeout(() => this.sound.play('thunder'), 400 + Math.random() * 1500);
    if (!w.isLoaded(x, z)) return;
    const y = w.topY(x, z) + 1;
    if (w.getBlock(x, y, z) === B.AIR && this.difficulty >= 2) w.setBlock(x, y, z, B.FIRE);
    if (Math.hypot(p.x - x, p.z - z) < 3) { this.hurtPlayer(5, undefined, undefined, 'lightning'); p.fireT = 160; }
  }

  buildClouds() {
    const b = this.cloudB; b.reset();
    if (this.world.dim !== 'over') return;
    const p = this.player;
    const n = this.world.gen.n;
    const CS = 12, R = 20, Y = 118;
    const off = this.time * 0.02;
    const bx = Math.floor((p.x + off) / CS), bz = Math.floor(p.z / CS);
    const t = TILE.cloud, u0 = (t % ATLAS_TILES) / ATLAS_TILES + 0.01, v0 = Math.floor(t / ATLAS_TILES) / ATLAS_TILES + 0.01;
    const us = 1 / ATLAS_TILES - 0.02;
    const thr = 0.35 - this.rainLevel * 0.4;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dz * dz > R * R) continue;
      const cx = bx + dx, cz = bz + dz;
      if (n.noise2(cx * 0.21 + 500, cz * 0.21 + 500) < thr) continue;
      const x0 = cx * CS - off, z0 = cz * CS, x1 = x0 + CS, z1 = z0 + CS;
      const sh = (p.y + 1.6 < Y ? 215 : 255) * (1 - this.rainLevel * 0.35);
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
    this.flash = Math.max(0, (this.flash || 0) - dt);
    this.tickAcc += dt;
    let n = 0;
    while (this.tickAcc >= 0.05 && n++ < 5) { this.tickAcc -= 0.05; this.tick(); if (this.world !== this._lastWorld) break; }
    if (this.tickAcc > 0.25) this.tickAcc = 0;
    this._lastWorld = this.world;
    if (this.state === 'playing' && !this.chatOpen) {
      const [ex, ey, ez] = this.eyePos(), [dx, dy, dz] = this.lookDir();
      this.target = raycast(this.world, ex, ey, ez, dx, dy, dz, p.mode === 'creative' ? 6 : 5);
      this.updateMining(dt);
      this.updateUse(dt);
    } else { this.target = null; this.mining = null; }
    if (this.state !== 'dead') this.updatePlayer(dt);
    for (const m of this.mobs) { m.update(dt, this); if (!m.dead) this.checkPlate(m); }
    for (const pr of this.projectiles) pr.update(dt, this);
    this.projectiles = this.projectiles.filter(pr => !pr.dead);
    for (const o of this.orbs) o.update(dt, this);
    this.orbs = this.orbs.filter(o => !o.dead);
    for (const t of this.tnts) t.update(dt, this);
    this.tnts = this.tnts.filter(t => !t.dead);
    this.parts = this.parts.filter(pt => pt.update(dt, this.world));
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
    this.weatherParticles(dt);
    for (const d of this.drops) d.update(dt, this.world);
    if (!p.dead) {
      for (const d of this.drops) {
        if (d.pickupDelay > 0 || d.count <= 0) continue;
        const dx = d.x - p.x, dy = d.y - (p.y + 0.8), dz = d.z - p.z;
        if (dx * dx + dy * dy + dz * dz < 2.6) {
          const left = this.inv.add(d.id, d.count, d.dmg, d.ench);
          if (left < d.count) { this.sound.play('pop'); d.count = left; }
        }
      }
    }
    this.drops = this.drops.filter(d => d.count > 0 && d.age < 300 && d.y > -20);
    if (this.drops.length > 60) this.drops.splice(0, this.drops.length - 60);
    this.cloudTimer -= dt;
    if (this.cloudTimer <= 0) { this.cloudTimer = 0.25; this.buildClouds(); }
    this.saveTimer += dt;
    if (this.saveTimer > 30) { this.saveTimer = 0; this.save(); }
    this.ui.updateHUD(dt);
    this.updateHand();
    if (this.debug) this.updateDebug();
  }

  weatherParticles(dt) {
    if (this.rainLevel < 0.2 || this.world.dim !== 'over') return;
    const p = this.player, w = this.world;
    const n = Math.floor(60 * dt * this.rainLevel * 6);
    for (let i = 0; i < n; i++) {
      const x = p.x + (Math.random() - 0.5) * 24, z = p.z + (Math.random() - 0.5) * 24;
      const top = w.topY(Math.floor(x), Math.floor(z));
      if (top > p.y + 10) continue;
      const y = Math.max(top + 1, p.y - 4) + Math.random() * 12;
      const snowy = w.gen.column(Math.floor(x), Math.floor(z)).biome === BIOME.SNOW || y > 100;
      const pt = new Particle(x, y, z, snowy ? 'snow' : 'rain');
      pt.vx = snowy ? (Math.random() - 0.5) * 0.5 : 0; pt.vz = pt.vx;
      pt.vy = snowy ? -2 : -14; pt.life = 1.2; pt.size = snowy ? 0.1 : 0.12;
      this.parts.push(pt);
    }
  }

  updateHand() {
    const hand = $('hand');
    const p = this.player;
    if (this.camMode !== 0 || this.hideHud || p.dead || this.state !== 'playing') { hand.style.display = 'none'; return; }
    const s = this.inv.slots[p.selected];
    hand.style.display = 'block';
    const icon = hand.firstChild;
    if (s) {
      const i = iconIndex.get(s.id) ?? 0;
      icon.style.display = 'block';
      icon.style.backgroundPosition = `-${(i % ICON_COLS) * 32}px -${Math.floor(i / ICON_COLS) * 32}px`;
      hand.classList.toggle('ench', !!s.ench);
      hand.classList.toggle('block', s.id < 256);
    } else icon.style.display = 'none';
    const bob = Math.sin((p.stepDist || 0) * 3) * (p.onGround ? 6 : 0) * Math.min(1, Math.hypot(p.vx, p.vz) / 4);
    const sw = Math.sin(p.swing * Math.PI);
    const draw = p.bowT > 0 ? Math.min(1, p.bowT) : 0;
    const eat = p.useT > 0 && !p.bowT ? Math.sin(p.useT * 20) * 6 : 0;
    hand.style.transform = `translate(${-sw * 60 - draw * 40}px, ${bob + sw * 30 + eat - (p.blocking ? 30 : 0)}px) rotate(${-sw * 30 - draw * 20 + (p.blocking ? -40 : 0)}deg)`;
    hand.classList.toggle('empty', !s);
  }

  updateDebug() {
    const p = this.player, w = this.world;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    const col = w.gen.column(bx, bz);
    const [sky, blk] = w.getLight(bx, by, bz);
    const t = this.target;
    $('debug').textContent =
      `Craftmine  ${this.fps} fps\n` +
      `XYZ: ${p.x.toFixed(2)} / ${p.y.toFixed(2)} / ${p.z.toFixed(2)}  (${w.dim === 'nether' ? 'Cinderdeep' : 'Overworld'})\n` +
      `Block: ${bx} ${by} ${bz}  Chunk: ${bx >> 4} ${bz >> 4}\n` +
      `Facing: ${['north', 'west', 'south', 'east'][Math.round(((p.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2)) % 4]}\n` +
      `Biome: ${BIOME_NAMES[col.biome]}  Light: sky ${sky} block ${blk}\n` +
      `Time: ${this.time}  Daylight: ${this.daylight.toFixed(2)}  Weather: ${this.thunder ? 'thunder' : this.raining ? 'rain' : 'clear'}\n` +
      `Difficulty: ${DIFFICULTIES[this.difficulty]}\n` +
      `Chunks: ${w.chunks.size} loaded, ${this.renderer.stats.chunks} drawn, ${this.renderer.stats.quads} quads\n` +
      `Mobs: ${this.mobs.length}  Drops: ${this.drops.length}  Particles: ${this.parts.length}  Seed: ${this.seed}\n` +
      (t ? `Looking at: ${BLOCKS[t.block].name} (${t.x} ${t.y} ${t.z}) meta ${w.getMeta(t.x, t.y, t.z)}` : '');
  }

  cameraPos() {
    const p = this.player;
    const [ex, ey, ez] = this.eyePos();
    if (this.camMode === 0) return { x: ex, y: ey, z: ez, yaw: p.yaw, pitch: p.pitch };
    const [dx, dy, dz] = this.lookDir();
    const back = this.camMode === 1 ? -1 : 1;
    let dist = 4;
    const hit = raycast(this.world, ex, ey, ez, dx * back, dy * back, dz * back, 4.2);
    if (hit) dist = Math.max(0.3, hit.t - 0.3);
    const cam = { x: ex + dx * back * dist, y: ey + dy * back * dist, z: ez + dz * back * dist, yaw: p.yaw, pitch: p.pitch };
    if (this.camMode === 2) { cam.yaw = p.yaw + Math.PI; cam.pitch = -p.pitch; }
    return cam;
  }

  render() {
    const p = this.player, r = this.renderer;
    let fov = this.settings.fov;
    if (p.sprint) fov *= 1.1;
    if (p.flying && p.sprint) fov *= 1.05;
    if (p.bowT > 0) fov *= 1 - Math.min(1, p.bowT) * 0.15;
    this.curFov = this.curFov ? this.curFov + (fov - this.curFov) * 0.2 : fov;
    const cam = { ...this.cameraPos(), fov: this.curFov };
    const env = this.envState();
    r.beginFrame(cam, env);
    if (!env.noSky) r.drawSky(env);
    r.drawChunks(this.world.chunks.values(), cam);
    const gl = r.gl;
    gl.disable(gl.CULL_FACE);
    const b = r.dynBuilder();
    for (const m of this.mobs) m.draw(b, this.world);
    for (const pr of this.projectiles) pr.draw(b, this.world);
    for (const t of this.tnts) t.draw(b, this.world);
    if (this.camMode !== 0 && !p.dead) this.drawPlayer(b);
    r.drawDyn(b);
    const pb = r.dynBuilder();
    for (const pt of this.parts) pt.draw(pb, this.world, cam);
    for (const o of this.orbs) o.draw(pb, this.world, cam);
    r.drawDyn(pb, null, true);
    const ib = r.dynBuilder();
    for (const d of this.drops) d.draw(ib, this.world, cam);
    r.drawDyn(ib, r.iconTex);
    if (this.mining && this.mining.progress > 0) this.drawCracks(r);
    r.drawWater(cam);
    if (this.target && !this.hideHud) {
      const t = this.target;
      const boxes = selectionBoxes(t.block, this.world.getMeta(t.x, t.y, t.z), this.world.nbFn(t.x, t.y, t.z));
      let x0 = 1, y0 = 1, z0 = 1, x1 = 0, y1 = 0, z1 = 0;
      for (const bx of boxes) { x0 = Math.min(x0, bx[0]); y0 = Math.min(y0, bx[1]); z0 = Math.min(z0, bx[2]); x1 = Math.max(x1, bx[3]); y1 = Math.max(y1, bx[4]); z1 = Math.max(z1, bx[5]); }
      if (y1 - y0 < 0.06) y1 = y0 + 0.06;
      r.drawBoxLines(t.x + x0, t.y + y0, t.z + z0, t.x + x1, t.y + y1, t.z + z1, [0, 0, 0, 0.6]);
    }
    const hb = this.world.getBlock(Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z));
    $('water-overlay').style.opacity = hb === B.WATER ? 1 : 0;
    $('lava-overlay').style.opacity = hb === B.LAVA ? 1 : 0;
    $('fire-overlay').style.opacity = p.fireT > 0 && p.mode === 'survival' && this.camMode === 0 ? 1 : 0;
    $('portal-overlay').style.opacity = Math.min(0.8, p.portalT / 3);
  }

  drawCracks(r) {
    const m = this.mining;
    const stage = Math.min(9, Math.floor(m.progress * 10));
    const cb = r.dynBuilder();
    const t = TILE['crack' + stage];
    const u0 = (t % ATLAS_TILES) / ATLAS_TILES, v0 = Math.floor(t / ATLAS_TILES) / ATLAS_TILES, s = 1 / ATLAS_TILES;
    const L = this.world.getLight(m.x, m.y + 1, m.z);
    const sk = Math.max(L[0], 8) * 16, bk = L[1] * 16;
    const boxes = selectionBoxes(m.block, this.world.getMeta(m.x, m.y, m.z), this.world.nbFn(m.x, m.y, m.z));
    const e = 0.004;
    for (const bx of boxes) {
      const x0 = m.x + bx[0] - e, y0 = m.y + bx[1] - e, z0 = m.z + bx[2] - e, x1 = m.x + bx[3] + e, y1 = m.y + bx[4] + e, z1 = m.z + bx[5] + e;
      const faces = [
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
        [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
        [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      ];
      const uv = [[0, 1], [1, 1], [1, 0], [0, 0]];
      for (const f of faces) for (let k = 0; k < 4; k++) cb.vert(f[k][0], f[k][1], f[k][2], u0 + uv[k][0] * s, v0 + uv[k][1] * s, sk, bk, 255);
    }
    r.drawDyn(cb, null, true);
  }

  drawPlayer(b) {
    const p = this.player;
    const light = this.world.getLight(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z));
    const sp = Math.hypot(p.vx, p.vz);
    const swing = Math.sin((p.stepDist || 0) * 3) * 0.7 * Math.min(1, sp / 4);
    const base = { ox: p.x, oy: p.y - (p.sneak ? 0.1 : 0), oz: p.z, yaw: p.yaw, light, red: p.invuln > 0.3 };
    const a = this.inv.armor;
    const armorTile = (s) => s ? [TILE.white, TILE.gold_block, TILE.iron_block, TILE.diamond_block][Math.floor((s.id - 340) / 4)] : null;
    const helm = armorTile(a[0]), chest = armorTile(a[1]), legs = armorTile(a[2]);
    drawBiped(b, base, {
      legs: legs || TILE.player_pants, body: chest || TILE.player_shirt, arms: chest || TILE.player_skin,
      head: helm || TILE.player_hair, face: TILE.player_face, hair: helm || TILE.player_hair,
    }, { swing, armRot: -Math.sin(p.swing * Math.PI) * 1.2, armRotR: p.bowT > 0 ? Math.PI / 2 : 0, headPitch: -p.pitch * 0.8, sneak: p.sneak });
  }
}

Object.assign(Game.prototype, Actions);

function smeltXP(id) {
  if (id === I.DIAMOND || id === I.EMERALD || id === I.GOLD_INGOT) return 1;
  if (id === I.IRON_INGOT || id === I.REDSTONE) return 0.7;
  if (id === I.COOKED_MEAT || id === I.COOKED_CHICKEN || id === I.COOKED_MUTTON) return 0.35;
  if (id === I.BRICK || id === B.BRICKS) return 0.3;
  return 0.1;
}

export function safeParse(t) {
  if (!t) return null;
  try { return JSON.parse(t); } catch { return null; }
}
export { SOLID, CROSS, SHAPED, ITEMS, DynBuilder, drawBox };
