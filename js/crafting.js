// Crafting recipes, stacks, inventory and enchantments.
import { B, I, toolId, armorId, itemDef } from './blocks.js';

// Stack: { id, count, dmg, ench }  dmg = durability used, ench = { key: level }
export function stack(id, count = 1, dmg = 0, ench = null) {
  const s = { id, count, dmg: dmg || 0 };
  if (ench && Object.keys(ench).length) s.ench = { ...ench };
  return s;
}
export function copyStack(s, count = s.count) { return stack(s.id, count, s.dmg, s.ench); }
export function maxStack(id) { const d = itemDef(id); return d ? d.maxStack : 64; }
export function canMerge(a, b) {
  return a && b && a.id === b.id && maxStack(a.id) > 1 && !a.ench && !b.ench;
}

// ---------- enchantments ----------
export const ENCH = {
  efficiency: { name: 'Efficiency', max: 5, kinds: ['pickaxe', 'axe', 'shovel', 'shears'], w: 10 },
  unbreaking: { name: 'Unbreaking', max: 3, kinds: ['tool', 'armor', 'bow'], w: 5 },
  fortune: { name: 'Fortune', max: 3, kinds: ['pickaxe', 'axe', 'shovel'], w: 2 },
  silk: { name: 'Silk Touch', max: 1, kinds: ['pickaxe', 'axe', 'shovel'], w: 1, excl: 'fortune' },
  sharpness: { name: 'Sharpness', max: 5, kinds: ['sword', 'axe'], w: 10 },
  knockback: { name: 'Knockback', max: 2, kinds: ['sword'], w: 5 },
  fire_aspect: { name: 'Fire Aspect', max: 2, kinds: ['sword'], w: 2 },
  looting: { name: 'Looting', max: 3, kinds: ['sword'], w: 2 },
  power: { name: 'Power', max: 5, kinds: ['bow'], w: 10 },
  punch: { name: 'Punch', max: 2, kinds: ['bow'], w: 2 },
  flame: { name: 'Flame', max: 1, kinds: ['bow'], w: 2 },
  infinity: { name: 'Infinity', max: 1, kinds: ['bow'], w: 1 },
  protection: { name: 'Protection', max: 4, kinds: ['armor'], w: 10 },
  fire_prot: { name: 'Fire Protection', max: 4, kinds: ['armor'], w: 5 },
  feather: { name: 'Feather Falling', max: 4, kinds: ['boots'], w: 5 },
  respiration: { name: 'Respiration', max: 3, kinds: ['helmet'], w: 2 },
  thorns: { name: 'Thorns', max: 3, kinds: ['chest'], w: 1 },
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export function enchName(k, lv) { return `${ENCH[k].name} ${ROMAN[lv] || lv}`; }
export function enchLevel(s, k) { return (s && s.ench && s.ench[k]) || 0; }

function itemKinds(id) {
  const d = itemDef(id);
  if (!d) return [];
  if (d.tool) return d.tool.type === 'hoe' ? ['tool'] : ['tool', d.tool.type];
  if (d.armor) return ['armor', ['helmet', 'chest', 'legs', 'boots'][d.armor.slot]];
  if (d.bow) return ['bow'];
  return [];
}
export function enchantability(id) {
  const d = itemDef(id);
  if (!d) return 0;
  if (d.tool) return d.tool.ench || 1;
  if (d.armor) return d.armor.ench;
  if (d.bow) return 1;
  return 0;
}
// The three offers an enchanting table makes for an item, given bookshelves and a seed
export function enchantOffers(id, shelves, seed) {
  const e = enchantability(id);
  if (!e) return null;
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const sh = Math.min(15, shelves);
  const base = 1 + Math.floor(rnd() * 8) + Math.floor(sh / 2) + Math.floor(rnd() * (sh + 1));
  const costs = [Math.max(Math.floor(base / 3), 1), Math.floor(base * 2 / 3 + 1), Math.max(base, sh * 2)];
  return costs.map((cost, i) => ({ cost, lapis: i + 1, ench: rollEnchants(id, cost, e, rnd) }));
}
function rollEnchants(id, cost, ab, rnd) {
  const kinds = itemKinds(id);
  const pool = Object.entries(ENCH).filter(([, v]) => v.kinds.some(k => kinds.includes(k)));
  if (!pool.length) return {};
  let lvl = cost + 1 + Math.floor(rnd() * (ab / 4 + 1)) + Math.floor(rnd() * (ab / 4 + 1));
  lvl = Math.max(1, Math.round(lvl * (1 + (rnd() + rnd() - 1) * 0.15)));
  const out = {};
  const pick = () => {
    const opts = pool.filter(([k, v]) => !out[k] && !(v.excl && out[v.excl]) && !Object.keys(out).some(o => ENCH[o].excl === k));
    if (!opts.length) return false;
    const tot = opts.reduce((a, [, v]) => a + v.w, 0);
    let r = rnd() * tot;
    for (const [k, v] of opts) {
      r -= v.w;
      if (r <= 0) { out[k] = Math.max(1, Math.min(v.max, Math.ceil(lvl / 30 * v.max + rnd() * 0.5))); return true; }
    }
    return false;
  };
  pick();
  let chance = (lvl + 1) / 50;
  while (rnd() < chance && pick()) { lvl = Math.floor(lvl / 2); chance = (lvl + 1) / 50; }
  return out;
}

// ---------- recipes ----------
const recipes = [];
function shaped(pattern, key, out, count = 1) {
  recipes.push({ type: 'shaped', pattern, key, out, count, w: pattern[0].length, h: pattern.length });
}
function shapeless(ings, out, count = 1) { recipes.push({ type: 'shapeless', ings, out, count }); }
export const PLANK = 'plank'; // accepts either plank type
const LOGS = 'log';

shapeless([B.LOG], B.PLANKS, 4);
shapeless([B.PINE_LOG], B.PINE_PLANKS, 4);
shaped(['P', 'P'], { P: PLANK }, I.STICK, 4);
shaped(['PP', 'PP'], { P: PLANK }, B.TABLE);
shaped(['CCC', 'C C', 'CCC'], { C: B.COBBLE }, B.FURNACE);
shaped(['PPP', 'P P', 'PPP'], { P: PLANK }, B.CHEST);
shaped(['C', 'S'], { C: I.COAL, S: I.STICK }, B.TORCH, 4);
shaped(['SS', 'SS'], { S: B.SAND }, B.SANDSTONE);
shaped(['SS', 'SS'], { S: B.STONE }, B.STONE_BRICKS, 4);
const MATS = [PLANK, B.COBBLE, I.IRON_INGOT, I.GOLD_INGOT, I.DIAMOND];
MATS.forEach((m, tier) => {
  shaped(['MMM', ' S ', ' S '], { M: m, S: I.STICK }, toolId(tier, 0));
  shaped(['MM', 'MS', ' S'], { M: m, S: I.STICK }, toolId(tier, 1));
  shaped(['M', 'S', 'S'], { M: m, S: I.STICK }, toolId(tier, 2));
  shaped(['M', 'M', 'S'], { M: m, S: I.STICK }, toolId(tier, 3));
  shaped(['MM', ' S', ' S'], { M: m, S: I.STICK }, toolId(tier, 4));
});
[I.LEATHER, I.GOLD_INGOT, I.IRON_INGOT, I.DIAMOND].forEach((m, mat) => {
  shaped(['MMM', 'M M'], { M: m }, armorId(mat, 0));
  shaped(['M M', 'MMM', 'MMM'], { M: m }, armorId(mat, 1));
  shaped(['MMM', 'M M', 'M M'], { M: m }, armorId(mat, 2));
  shaped(['M M', 'M M'], { M: m }, armorId(mat, 3));
});
shaped(['I I', ' I '], { I: I.IRON_INGOT }, I.BUCKET);
shapeless([I.IRON_INGOT, I.FLINT], I.FLINT_AND_STEEL);
shaped([' I', 'I '], { I: I.IRON_INGOT }, I.SHEARS);
shaped([' TS', 'T S', ' TS'], { T: I.STICK, S: I.STRING }, I.BOW);
shaped(['F', 'S', 'E'], { F: I.FLINT, S: I.STICK, E: I.FEATHER }, I.ARROW, 4);
shaped(['WWW'], { W: I.WHEAT }, I.BREAD);
shapeless([I.BONE], I.BONEMEAL, 3);
shapeless([I.SUGAR_CANE], I.SUGAR);
shaped(['CCC'], { C: I.SUGAR_CANE }, I.PAPER, 3);
shapeless([I.PAPER, I.PAPER, I.PAPER, I.LEATHER], I.BOOK);
shaped(['PPP', 'BBB', 'PPP'], { P: PLANK, B: I.BOOK }, B.BOOKSHELF);
shaped(['GSG', 'SGS', 'GSG'], { G: I.GUNPOWDER, S: B.SAND }, B.TNT);
shaped(['SS', 'SS'], { S: I.STRING }, B.WOOL);
shaped(['WWW', 'PPP'], { W: B.WOOL, P: PLANK }, I.BED);
shaped(['PP', 'PP', 'PP'], { P: PLANK }, I.WOODEN_DOOR, 3);
shaped(['II', 'II', 'II'], { I: I.IRON_INGOT }, I.IRON_DOOR, 3);
shaped(['PPP', 'PPP'], { P: PLANK }, B.TRAPDOOR, 2);
shaped(['S S', 'SSS', 'S S'], { S: I.STICK }, B.LADDER, 3);
shaped(['PSP', 'PSP'], { P: PLANK, S: I.STICK }, B.FENCE, 3);
shaped(['SPS', 'SPS'], { P: PLANK, S: I.STICK }, B.FENCE_GATE);
shaped(['GGG', 'GGG'], { G: B.GLASS }, B.GLASS_PANE, 16);
shaped(['MMM'], { M: B.STONE }, B.SLAB_STONE, 6);
shaped(['MMM'], { M: PLANK }, B.SLAB_WOOD, 6);
shaped(['MMM'], { M: B.COBBLE }, B.SLAB_COBBLE, 6);
shaped(['M  ', 'MM ', 'MMM'], { M: PLANK }, B.STAIRS_WOOD, 4);
shaped(['M  ', 'MM ', 'MMM'], { M: B.COBBLE }, B.STAIRS_COBBLE, 4);
shaped(['M  ', 'MM ', 'MMM'], { M: B.STONE_BRICKS }, B.STAIRS_BRICK, 4);
for (const [blk, it, n] of [[B.IRON_BLOCK, I.IRON_INGOT, 9], [B.GOLD_BLOCK, I.GOLD_INGOT, 9], [B.DIAMOND_BLOCK, I.DIAMOND, 9],
  [B.LAPIS_BLOCK, I.LAPIS, 9], [B.EMERALD_BLOCK, I.EMERALD, 9], [B.REDSTONE_BLOCK, I.REDSTONE, 9], [B.COAL_BLOCK, I.COAL, 9]]) {
  shaped(['MMM', 'MMM', 'MMM'], { M: it }, blk);
  shapeless([blk], it, n);
}
shaped(['CC', 'CC'], { C: I.CLAY_BALL }, B.CLAY);
shaped(['BB', 'BB'], { B: I.BRICK }, B.BRICKS);
shaped(['GG', 'GG'], { G: I.GLOWSTONE_DUST }, B.GLOWSTONE);
shaped(['GGG', 'GAG', 'GGG'], { G: I.GOLD_INGOT, A: I.APPLE }, I.GOLDEN_APPLE);
shapeless([B.MUSHROOM_BROWN, B.MUSHROOM_RED, I.BOWL], I.MUSHROOM_STEW);
shaped(['P P', ' P '], { P: PLANK }, I.BOWL, 4);
shaped(['P', 'T'], { P: B.PUMPKIN, T: B.TORCH }, B.JACK_O_LANTERN);
shaped(['R', 'S'], { R: I.REDSTONE, S: I.STICK }, B.REDSTONE_TORCH);
shaped(['S', 'C'], { S: I.STICK, C: B.COBBLE }, B.LEVER);
shapeless([B.STONE], B.BUTTON);
shaped(['SS'], { S: B.STONE }, B.PRESSURE_PLATE);
shaped([' R ', 'RGR', ' R '], { R: I.REDSTONE, G: B.GLOWSTONE }, B.LAMP);
shaped([' B ', 'DOD', 'OOO'], { B: I.BOOK, D: I.DIAMOND, O: B.OBSIDIAN }, B.ENCHANT_TABLE);
shapeless([B.COBBLE, B.TALL_GRASS], B.MOSSY_COBBLE);

function matches(want, id) {
  if (want === PLANK) return id === B.PLANKS || id === B.PINE_PLANKS;
  if (want === LOGS) return id === B.LOG || id === B.PINE_LOG;
  return want === id;
}

// grid: array of stacks|null, size n x n
export function matchRecipe(grid, n) {
  let minX = n, minY = n, maxX = -1, maxY = -1;
  const ids = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const s = grid[y * n + x];
    if (s) { ids.push(s.id); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  }
  if (!ids.length) return null;
  const w = maxX - minX + 1, h = maxY - minY + 1;
  for (const r of recipes) {
    if (r.type === 'shapeless') {
      if (r.ings.length !== ids.length) continue;
      const pool = [...ids];
      let ok = true;
      for (const ing of r.ings) {
        const k = pool.findIndex(id => matches(ing, id));
        if (k < 0) { ok = false; break; }
        pool.splice(k, 1);
      }
      if (ok) return { out: r.out, count: r.count };
      continue;
    }
    if (r.w !== w || r.h !== h) continue;
    for (const mirror of [false, true]) {
      let ok = true;
      for (let y = 0; y < h && ok; y++) for (let x = 0; x < w && ok; x++) {
        const px = mirror ? w - 1 - x : x;
        const ch = r.pattern[y][px];
        const s = grid[(minY + y) * n + (minX + x)];
        if (ch === ' ') { if (s) ok = false; }
        else if (!s || !matches(r.key[ch], s.id)) ok = false;
      }
      if (ok) return { out: r.out, count: r.count };
    }
  }
  // repair: two damaged tools of the same kind
  if (ids.length === 2 && ids[0] === ids[1]) {
    const d = itemDef(ids[0]);
    const max = d && (d.tool ? d.tool.durability : d.durability);
    if (max) {
      const st = grid.filter(Boolean);
      const left = (max - st[0].dmg) + (max - st[1].dmg) + Math.floor(max / 20);
      return { out: ids[0], count: 1, dmg: Math.max(0, max - left) };
    }
  }
  return null;
}
export function recipeCount() { return recipes.length; }

// Player inventory: 36 slots (0-8 hotbar) + 4 armour slots (helmet, chest, legs, boots)
export class Inventory {
  constructor() { this.slots = new Array(36).fill(null); this.armor = [null, null, null, null]; }
  // returns leftover count
  add(id, count, dmg = 0, ench = null) {
    const ms = maxStack(id);
    if (ms > 1 && !ench) {
      for (let i = 0; i < 36 && count > 0; i++) {
        const s = this.slots[i];
        if (s && s.id === id && !s.ench && s.count < ms) { const t = Math.min(ms - s.count, count); s.count += t; count -= t; }
      }
    }
    for (let i = 0; i < 36 && count > 0; i++) {
      if (!this.slots[i]) { const t = Math.min(ms, count); this.slots[i] = stack(id, t, dmg, ench); count -= t; }
    }
    return count;
  }
  addStack(s) { return this.add(s.id, s.count, s.dmg, s.ench); }
  count(id) { let n = 0; for (const s of this.slots) if (s && s.id === id) n += s.count; return n; }
  remove(id, n) {
    for (let i = 35; i >= 0 && n > 0; i--) {
      const s = this.slots[i];
      if (s && s.id === id) { const t = Math.min(n, s.count); s.count -= t; n -= t; if (s.count <= 0) this.slots[i] = null; }
    }
    return n;
  }
  armorPoints() {
    let p = 0;
    for (const a of this.armor) if (a) p += itemDef(a.id).armor.points;
    return p;
  }
  serialize() {
    const ser = (s) => s ? (s.ench ? [s.id, s.count, s.dmg || 0, s.ench] : [s.id, s.count, s.dmg || 0]) : null;
    return { slots: this.slots.map(ser), armor: this.armor.map(ser) };
  }
  load(data) {
    const de = (a) => a && itemDef(a[0]) ? stack(a[0], a[1], a[2], a[3]) : null;
    const slots = Array.isArray(data) ? data : data.slots;
    this.slots = slots.map(de);
    while (this.slots.length < 36) this.slots.push(null);
    if (data.armor) this.armor = data.armor.map(de);
  }
}
