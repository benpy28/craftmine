// Block and item registry.

export const CHUNK = 16;
export const HEIGHT = 128;
export const SEA = 62;

export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, PLANKS: 5, LOG: 6, LEAVES: 7,
  SAND: 8, GRAVEL: 9, WATER: 10, GLASS: 11, COAL_ORE: 12, IRON_ORE: 13, GOLD_ORE: 14,
  DIAMOND_ORE: 15, BEDROCK: 16, SNOW_GRASS: 17, CACTUS: 18, TORCH: 19, TABLE: 20,
  FURNACE: 21, CHEST: 22, TALL_GRASS: 23, FLOWER_RED: 24, FLOWER_YELLOW: 25,
  SANDSTONE: 26, SAPLING: 27, STONE_BRICKS: 28, PINE_LOG: 29, PINE_LEAVES: 30, ICE: 31,
  FURNACE_ON: 32, PINE_PLANKS: 33,
};

export const I = {
  STICK: 256, COAL: 257, IRON_INGOT: 258, GOLD_INGOT: 259, DIAMOND: 260, APPLE: 261,
  RAW_MEAT: 262, COOKED_MEAT: 263, FLESH: 264,
};

export const TOOL_TYPES = ['pickaxe', 'axe', 'shovel', 'sword'];
export const TIERS = [
  { name: 'Wooden', level: 0, speed: 2, durability: 60, dmg: 0 },
  { name: 'Stone', level: 1, speed: 4, durability: 132, dmg: 1 },
  { name: 'Iron', level: 2, speed: 6, durability: 251, dmg: 2 },
  { name: 'Golden', level: 0, speed: 12, durability: 33, dmg: 0 },
  { name: 'Diamond', level: 3, speed: 8, durability: 1562, dmg: 3 },
];
export const TOOL_BASE = 270;
export function toolId(tier, type) { return TOOL_BASE + tier * 4 + type; }

// Block definitions. tiles: [top, bottom, side] or {top, bottom, side, front}
const blockDefs = [];
function def(id, o) { blockDefs[id] = Object.assign({
  id, name: 'block', solid: true, opaque: true, liquid: false, cross: false,
  hardness: 1, tool: null, level: -1, drop: id, light: 0, tiles: null, gravity: false,
  needsSupport: false, fuel: 0,
}, o); }

def(B.AIR, { name: 'Air', solid: false, opaque: false, hardness: 0, drop: 0 });
def(B.GRASS, { name: 'Grass Block', hardness: 0.6, tool: 'shovel', drop: B.DIRT, tiles: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' } });
def(B.DIRT, { name: 'Dirt', hardness: 0.5, tool: 'shovel', tiles: 'dirt' });
def(B.STONE, { name: 'Stone', hardness: 1.5, tool: 'pickaxe', level: 0, drop: B.COBBLE, tiles: 'stone' });
def(B.COBBLE, { name: 'Cobblestone', hardness: 2, tool: 'pickaxe', level: 0, tiles: 'cobble' });
def(B.PLANKS, { name: 'Oak Planks', hardness: 2, tool: 'axe', tiles: 'planks', fuel: 300 });
def(B.PINE_PLANKS, { name: 'Pine Planks', hardness: 2, tool: 'axe', tiles: 'pine_planks', fuel: 300 });
def(B.LOG, { name: 'Oak Log', hardness: 2, tool: 'axe', tiles: { top: 'log_top', bottom: 'log_top', side: 'log_side' }, fuel: 300 });
def(B.PINE_LOG, { name: 'Pine Log', hardness: 2, tool: 'axe', tiles: { top: 'pine_log_top', bottom: 'pine_log_top', side: 'pine_log_side' }, fuel: 300 });
def(B.LEAVES, { name: 'Oak Leaves', opaque: false, hardness: 0.2, tool: 'shears', drop: -1, tiles: 'leaves', leaves: true });
def(B.PINE_LEAVES, { name: 'Pine Needles', opaque: false, hardness: 0.2, tool: 'shears', drop: -1, tiles: 'pine_leaves', leaves: true });
def(B.SAND, { name: 'Sand', hardness: 0.5, tool: 'shovel', tiles: 'sand', gravity: true });
def(B.GRAVEL, { name: 'Gravel', hardness: 0.6, tool: 'shovel', tiles: 'gravel', gravity: true });
def(B.WATER, { name: 'Water', solid: false, opaque: false, liquid: true, hardness: -1, drop: 0, tiles: 'water' });
def(B.GLASS, { name: 'Glass', opaque: false, hardness: 0.3, drop: 0, tiles: 'glass', glass: true });
def(B.COAL_ORE, { name: 'Coal Ore', hardness: 3, tool: 'pickaxe', level: 0, drop: I.COAL, tiles: 'coal_ore' });
def(B.IRON_ORE, { name: 'Iron Ore', hardness: 3, tool: 'pickaxe', level: 1, tiles: 'iron_ore' });
def(B.GOLD_ORE, { name: 'Gold Ore', hardness: 3, tool: 'pickaxe', level: 2, tiles: 'gold_ore' });
def(B.DIAMOND_ORE, { name: 'Diamond Ore', hardness: 3, tool: 'pickaxe', level: 2, drop: I.DIAMOND, tiles: 'diamond_ore' });
def(B.BEDROCK, { name: 'Bedrock', hardness: -1, drop: 0, tiles: 'bedrock' });
def(B.SNOW_GRASS, { name: 'Snowy Grass', hardness: 0.6, tool: 'shovel', drop: B.DIRT, tiles: { top: 'snow_top', bottom: 'dirt', side: 'snow_side' } });
def(B.CACTUS, { name: 'Cactus', hardness: 0.4, tiles: { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' }, needsSupport: true });
def(B.TORCH, { name: 'Torch', solid: false, opaque: false, cross: true, hardness: 0, light: 14, tiles: 'torch', needsSupport: true });
def(B.TABLE, { name: 'Crafting Bench', hardness: 2.5, tool: 'axe', tiles: { top: 'table_top', bottom: 'planks', side: 'table_side', front: 'table_front' }, fuel: 300 });
def(B.FURNACE, { name: 'Furnace', hardness: 3.5, tool: 'pickaxe', level: 0, tiles: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_side', front: 'furnace_front' } });
def(B.FURNACE_ON, { name: 'Furnace', hardness: 3.5, tool: 'pickaxe', level: 0, drop: B.FURNACE, light: 13, tiles: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_side', front: 'furnace_front_on' } });
def(B.CHEST, { name: 'Chest', hardness: 2.5, tool: 'axe', tiles: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side', front: 'chest_front' }, fuel: 300 });
def(B.TALL_GRASS, { name: 'Tall Grass', solid: false, opaque: false, cross: true, hardness: 0, drop: 0, tiles: 'tall_grass', needsSupport: true, replaceable: true });
def(B.FLOWER_RED, { name: 'Ember Flower', solid: false, opaque: false, cross: true, hardness: 0, tiles: 'flower_red', needsSupport: true });
def(B.FLOWER_YELLOW, { name: 'Sun Flower', solid: false, opaque: false, cross: true, hardness: 0, tiles: 'flower_yellow', needsSupport: true });
def(B.SANDSTONE, { name: 'Sandstone', hardness: 0.8, tool: 'pickaxe', level: 0, tiles: { top: 'sandstone_top', bottom: 'sandstone_top', side: 'sandstone_side' } });
def(B.SAPLING, { name: 'Sapling', solid: false, opaque: false, cross: true, hardness: 0, tiles: 'sapling', needsSupport: true, fuel: 100 });
def(B.STONE_BRICKS, { name: 'Stone Bricks', hardness: 1.5, tool: 'pickaxe', level: 0, tiles: 'stone_bricks' });
def(B.ICE, { name: 'Ice', hardness: 0.5, tool: 'pickaxe', drop: 0, tiles: 'ice' });

export const BLOCKS = blockDefs;
export const NUM_BLOCKS = blockDefs.length;

// Fast lookup tables
export const OPAQUE = new Uint8Array(256);
export const SOLID = new Uint8Array(256);
export const LIGHT_EMIT = new Uint8Array(256);
export const CROSS = new Uint8Array(256);
for (const b of blockDefs) {
  if (!b) continue;
  OPAQUE[b.id] = b.opaque ? 1 : 0;
  SOLID[b.id] = b.solid ? 1 : 0;
  LIGHT_EMIT[b.id] = b.light;
  CROSS[b.id] = b.cross ? 1 : 0;
}

// ---------- Items ----------
const itemDefs = new Map();
function item(id, o) { itemDefs.set(id, Object.assign({ id, name: 'item', maxStack: 64, icon: null }, o)); }

for (const b of blockDefs) {
  if (!b || b.id === 0 || b.id === B.WATER || b.id === B.FURNACE_ON) continue;
  item(b.id, { name: b.name, block: b.id, fuel: b.fuel });
}
item(I.STICK, { name: 'Stick', icon: 'stick', fuel: 100 });
item(I.COAL, { name: 'Coal', icon: 'coal', fuel: 1600 });
item(I.IRON_INGOT, { name: 'Iron Ingot', icon: 'iron_ingot' });
item(I.GOLD_INGOT, { name: 'Gold Ingot', icon: 'gold_ingot' });
item(I.DIAMOND, { name: 'Diamond', icon: 'diamond' });
item(I.APPLE, { name: 'Apple', icon: 'apple', food: 4 });
item(I.RAW_MEAT, { name: 'Raw Boar Meat', icon: 'raw_meat', food: 3 });
item(I.COOKED_MEAT, { name: 'Roast Boar', icon: 'cooked_meat', food: 8 });
item(I.FLESH, { name: 'Shambler Flesh', icon: 'flesh', food: 2, sick: true });

const TOOL_DMG = { pickaxe: 2, axe: 3, shovel: 1, sword: 4 };
for (let t = 0; t < TIERS.length; t++) {
  for (let k = 0; k < 4; k++) {
    const type = TOOL_TYPES[k], tier = TIERS[t];
    const name = `${tier.name} ${type === 'pickaxe' ? 'Pickaxe' : type === 'axe' ? 'Axe' : type === 'shovel' ? 'Shovel' : 'Sword'}`;
    item(toolId(t, k), {
      name, icon: `tool_${t}_${k}`, maxStack: 1,
      tool: { type, tier: t, level: tier.level, speed: tier.speed, durability: tier.durability, damage: TOOL_DMG[type] + tier.dmg },
      fuel: t === 0 ? 200 : 0,
    });
  }
}

export const ITEMS = itemDefs;
export function itemDef(id) { return itemDefs.get(id); }
export function isBlockItem(id) { return id > 0 && id < 256; }

// Smelting
export const SMELT = new Map([
  [B.SAND, B.GLASS], [B.COBBLE, B.STONE], [B.IRON_ORE, I.IRON_INGOT], [B.GOLD_ORE, I.GOLD_INGOT],
  [I.RAW_MEAT, I.COOKED_MEAT], [B.LOG, I.COAL], [B.PINE_LOG, I.COAL], [B.CACTUS, B.SAND],
]);

// Mining time in seconds for a given block and held item id (0 = hand).
export function breakInfo(blockId, heldId) {
  const b = BLOCKS[blockId];
  if (!b || b.hardness < 0) return { time: Infinity, drops: false };
  if (b.hardness === 0) return { time: 0, drops: true };
  const it = heldId ? itemDef(heldId) : null;
  const tool = it && it.tool;
  let speed = 1;
  let correct = false;
  if (tool && b.tool === tool.type) { speed = tool.speed; correct = true; }
  if (tool && tool.type === 'sword' && b.leaves) speed = 1.5;
  let canHarvest = b.level < 0 || (correct && tool.level >= b.level);
  const time = b.hardness * (canHarvest ? 1.5 : 5) / speed;
  return { time, drops: canHarvest, correct };
}
