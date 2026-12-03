// Crafting recipes and inventory helpers.
import { B, I, toolId, itemDef } from './blocks.js';

// Stack: { id, count, dmg }  (dmg = durability used, for tools)
export function stack(id, count = 1, dmg = 0) { return { id, count, dmg }; }
export function maxStack(id) { const d = itemDef(id); return d ? d.maxStack : 64; }
export function sameItem(a, b) { return a && b && a.id === b.id && maxStack(a.id) > 1; }

const recipes = [];
function shaped(pattern, key, out, count = 1) {
  recipes.push({ type: 'shaped', pattern, key, out, count, w: pattern[0].length, h: pattern.length });
}
function shapeless(ings, out, count = 1) { recipes.push({ type: 'shapeless', ings, out, count }); }

shapeless([B.LOG], B.PLANKS, 4);
shapeless([B.PINE_LOG], B.PINE_PLANKS, 4);
const PLANK = 'plank'; // accepts either plank type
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
});

function matches(want, id) {
  if (want === PLANK) return id === B.PLANKS || id === B.PINE_PLANKS;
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
  return null;
}

// Player inventory: 36 slots, 0-8 hotbar
export class Inventory {
  constructor() { this.slots = new Array(36).fill(null); }
  // returns leftover count
  add(id, count, dmg = 0) {
    const ms = maxStack(id);
    if (ms > 1) {
      for (let i = 0; i < 36 && count > 0; i++) {
        const s = this.slots[i];
        if (s && s.id === id && s.count < ms) { const t = Math.min(ms - s.count, count); s.count += t; count -= t; }
      }
    }
    for (let i = 0; i < 36 && count > 0; i++) {
      if (!this.slots[i]) { const t = Math.min(ms, count); this.slots[i] = stack(id, t, dmg); count -= t; }
    }
    return count;
  }
  count(id) { let n = 0; for (const s of this.slots) if (s && s.id === id) n += s.count; return n; }
  serialize() { return this.slots.map(s => s ? [s.id, s.count, s.dmg || 0] : null); }
  load(arr) { this.slots = arr.map(a => a ? stack(a[0], a[1], a[2]) : null); while (this.slots.length < 36) this.slots.push(null); }
}
