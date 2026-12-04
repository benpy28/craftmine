// Block and item registry, block shapes.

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
  LAVA: 34, OBSIDIAN: 35, WOOL: 36, GLOWSTONE: 37, NETHERRACK: 38, SOUL_SAND: 39, QUARTZ_ORE: 40,
  REDSTONE_ORE: 41, LAPIS_ORE: 42, EMERALD_ORE: 43, CLAY: 44, BRICKS: 45, MOSSY_COBBLE: 46,
  BOOKSHELF: 47, TNT: 48, PUMPKIN: 49, JACK_O_LANTERN: 50, MELON: 51, FARMLAND: 52, WHEAT: 53,
  SUGAR_CANE: 54, MUSHROOM_BROWN: 55, MUSHROOM_RED: 56, SNOW_LAYER: 57, DEAD_BUSH: 58, LADDER: 59,
  DOOR_WOOD: 60, DOOR_IRON: 61, TRAPDOOR: 62, BED: 63, FENCE: 64, FENCE_GATE: 65, GLASS_PANE: 66,
  SLAB_STONE: 67, SLAB_WOOD: 68, SLAB_COBBLE: 69, DOUBLE_SLAB_STONE: 70, STAIRS_WOOD: 71,
  STAIRS_COBBLE: 72, STAIRS_BRICK: 73, IRON_BLOCK: 74, GOLD_BLOCK: 75, DIAMOND_BLOCK: 76,
  LAPIS_BLOCK: 77, EMERALD_BLOCK: 78, REDSTONE_BLOCK: 79, COAL_BLOCK: 80, SPAWNER: 81,
  ENCHANT_TABLE: 82, PORTAL: 83, FIRE: 84, REDSTONE_WIRE: 85, REDSTONE_TORCH: 86,
  REDSTONE_TORCH_OFF: 87, LEVER: 88, BUTTON: 89, PRESSURE_PLATE: 90, LAMP: 91, LAMP_ON: 92,
  COBWEB: 93, DOUBLE_SLAB_WOOD: 94, DOUBLE_SLAB_COBBLE: 95,
};

export const I = {
  STICK: 256, COAL: 257, IRON_INGOT: 258, GOLD_INGOT: 259, DIAMOND: 260, APPLE: 261,
  RAW_MEAT: 262, COOKED_MEAT: 263, FLESH: 264,
  BUCKET: 300, WATER_BUCKET: 301, LAVA_BUCKET: 302, FLINT: 303, FLINT_AND_STEEL: 304, SEEDS: 305,
  WHEAT: 306, BREAD: 307, SHEARS: 308, BOW: 309, ARROW: 310, STRING: 311, FEATHER: 312, BONE: 313,
  BONEMEAL: 314, GUNPOWDER: 315, LEATHER: 316, RAW_CHICKEN: 317, COOKED_CHICKEN: 318, RAW_MUTTON: 319,
  COOKED_MUTTON: 320, EGG: 321, SUGAR: 322, PAPER: 323, BOOK: 324, REDSTONE: 325, LAPIS: 326,
  EMERALD: 327, QUARTZ: 328, GLOWSTONE_DUST: 329, CLAY_BALL: 330, BRICK: 331, GOLDEN_APPLE: 332,
  MUSHROOM_STEW: 333, BOWL: 334, WOODEN_DOOR: 335, IRON_DOOR: 336, BED: 337, SUGAR_CANE: 338,
};

export const TOOL_TYPES = ['pickaxe', 'axe', 'shovel', 'sword'];
export const TIERS = [
  { name: 'Wooden', level: 0, speed: 2, durability: 60, dmg: 0, ench: 15 },
  { name: 'Stone', level: 1, speed: 4, durability: 132, dmg: 1, ench: 5 },
  { name: 'Iron', level: 2, speed: 6, durability: 251, dmg: 2, ench: 14 },
  { name: 'Golden', level: 0, speed: 12, durability: 33, dmg: 0, ench: 22 },
  { name: 'Diamond', level: 3, speed: 8, durability: 1562, dmg: 3, ench: 10 },
];
export const TOOL_BASE = 270;
export const HOE_BASE = 290;
export function toolId(tier, type) { return type === 4 ? HOE_BASE + tier : TOOL_BASE + tier * 4 + type; }

export const ARMOR_BASE = 340;
export const ARMOR_MATS = [
  { name: 'Leather', key: 'leather', pts: [1, 3, 2, 1], dur: 5, ench: 15 },
  { name: 'Golden', key: 'gold', pts: [2, 5, 3, 1], dur: 7, ench: 25 },
  { name: 'Iron', key: 'iron', pts: [2, 6, 5, 2], dur: 15, ench: 9 },
  { name: 'Diamond', key: 'diamond', pts: [3, 8, 6, 3], dur: 33, ench: 10 },
];
export const ARMOR_PIECES = ['Cap', 'Tunic', 'Leggings', 'Boots'];
const ARMOR_DUR = [11, 16, 15, 13];
export function armorId(mat, piece) { return ARMOR_BASE + mat * 4 + piece; }

// ---------- facing helpers ----------
// f4: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x)
export const F4_DIR = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
// face index (0 +x,1 -x,2 +y,3 -y,4 +z,5 -z) for each f4
export const F4_FACE = [5, 0, 4, 1];
const S = (a) => a.map(v => v / 16);
function rot(box, f) {
  let [x0, y0, z0, x1, y1, z1] = box;
  for (let i = 0; i < (f & 3); i++) { const nx0 = 1 - z1, nx1 = 1 - z0; z0 = x0; z1 = x1; x0 = nx0; x1 = nx1; }
  return [x0, y0, z0, x1, y1, z1];
}
function flipY(box) { return [box[0], 1 - box[4], box[2], box[3], 1 - box[1], box[5]]; }
// boxes authored as "attached to floor" -> attached to face index a (where the supporting block is)
function attach(box, a) {
  if (a === 3) return box; // support below
  if (a === 2) return flipY(box);
  // wall: map floor-distance (y) to distance from wall; base frame wall is north (-z)
  const [x0, y0, z0, x1, y1, z1] = box;
  const wall = [x0, 1 - z1, y0, x1, 1 - z0, y1]; // y' from z, z' from y
  const f = a === 5 ? 0 : a === 0 ? 1 : a === 4 ? 2 : 3;
  return rot(wall, f);
}

// ---------- definitions ----------
const blockDefs = [];
function def(id, o) {
  blockDefs[id] = Object.assign({
    id, name: 'block', solid: true, opaque: true, liquid: null, cross: false,
    hardness: 1, tool: null, level: -1, drop: id, light: 0, tiles: null, gravity: false,
    needsSupport: false, fuel: 0, shape: null, translucent: false, flammable: false, xp: null,
  }, o);
}
const PLANT = { solid: false, opaque: false, cross: true, hardness: 0, needsSupport: true, replaceable: false, flowBreaks: true };

def(B.AIR, { name: 'Air', solid: false, opaque: false, hardness: 0, drop: 0 });
def(B.GRASS, { name: 'Grass Block', hardness: 0.6, tool: 'shovel', drop: B.DIRT, tiles: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' } });
def(B.DIRT, { name: 'Dirt', hardness: 0.5, tool: 'shovel', tiles: 'dirt' });
def(B.STONE, { name: 'Stone', hardness: 1.5, tool: 'pickaxe', level: 0, drop: B.COBBLE, tiles: 'stone' });
def(B.COBBLE, { name: 'Cobblestone', hardness: 2, tool: 'pickaxe', level: 0, tiles: 'cobble' });
def(B.PLANKS, { name: 'Oak Planks', hardness: 2, tool: 'axe', tiles: 'planks', fuel: 300, flammable: true });
def(B.PINE_PLANKS, { name: 'Pine Planks', hardness: 2, tool: 'axe', tiles: 'pine_planks', fuel: 300, flammable: true });
def(B.LOG, { name: 'Oak Log', hardness: 2, tool: 'axe', tiles: { top: 'log_top', bottom: 'log_top', side: 'log_side' }, fuel: 300, flammable: true });
def(B.PINE_LOG, { name: 'Pine Log', hardness: 2, tool: 'axe', tiles: { top: 'pine_log_top', bottom: 'pine_log_top', side: 'pine_log_side' }, fuel: 300, flammable: true });
def(B.LEAVES, { name: 'Oak Leaves', opaque: false, hardness: 0.2, tool: 'shears', drop: -1, tiles: 'leaves', leaves: true, flammable: true });
def(B.PINE_LEAVES, { name: 'Pine Needles', opaque: false, hardness: 0.2, tool: 'shears', drop: -1, tiles: 'pine_leaves', leaves: true, flammable: true });
def(B.SAND, { name: 'Sand', hardness: 0.5, tool: 'shovel', tiles: 'sand', gravity: true });
def(B.GRAVEL, { name: 'Gravel', hardness: 0.6, tool: 'shovel', tiles: 'gravel', gravity: true, drop: -1 });
def(B.WATER, { name: 'Water', solid: false, opaque: false, liquid: 'water', hardness: -1, drop: 0, tiles: 'water', translucent: true });
def(B.LAVA, { name: 'Lava', solid: false, opaque: false, liquid: 'lava', hardness: -1, drop: 0, tiles: 'lava', light: 15 });
def(B.GLASS, { name: 'Glass', opaque: false, hardness: 0.3, drop: 0, tiles: 'glass', glass: true });
def(B.COAL_ORE, { name: 'Coal Ore', hardness: 3, tool: 'pickaxe', level: 0, drop: I.COAL, tiles: 'coal_ore', xp: [0, 2], fortune: true });
def(B.IRON_ORE, { name: 'Iron Ore', hardness: 3, tool: 'pickaxe', level: 1, tiles: 'iron_ore' });
def(B.GOLD_ORE, { name: 'Gold Ore', hardness: 3, tool: 'pickaxe', level: 2, tiles: 'gold_ore' });
def(B.DIAMOND_ORE, { name: 'Diamond Ore', hardness: 3, tool: 'pickaxe', level: 2, drop: I.DIAMOND, tiles: 'diamond_ore', xp: [3, 7], fortune: true });
def(B.REDSTONE_ORE, { name: 'Redstone Ore', hardness: 3, tool: 'pickaxe', level: 2, drop: I.REDSTONE, dropCount: [4, 5], tiles: 'redstone_ore', xp: [1, 5], fortune: true });
def(B.LAPIS_ORE, { name: 'Lapis Ore', hardness: 3, tool: 'pickaxe', level: 1, drop: I.LAPIS, dropCount: [4, 8], tiles: 'lapis_ore', xp: [2, 5], fortune: true });
def(B.EMERALD_ORE, { name: 'Emerald Ore', hardness: 3, tool: 'pickaxe', level: 2, drop: I.EMERALD, tiles: 'emerald_ore', xp: [3, 7], fortune: true });
def(B.QUARTZ_ORE, { name: 'Ember Quartz Ore', hardness: 3, tool: 'pickaxe', level: 0, drop: I.QUARTZ, tiles: 'quartz_ore', xp: [2, 5], fortune: true });
def(B.BEDROCK, { name: 'Bedrock', hardness: -1, drop: 0, tiles: 'bedrock' });
def(B.SNOW_GRASS, { name: 'Snowy Grass', hardness: 0.6, tool: 'shovel', drop: B.DIRT, tiles: { top: 'snow_top', bottom: 'dirt', side: 'snow_side' } });
def(B.CACTUS, { name: 'Cactus', opaque: false, hardness: 0.4, tiles: { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' }, needsSupport: true, shape: () => [S([1, 0, 1, 15, 16, 15])] });
def(B.TORCH, { name: 'Torch', solid: false, opaque: false, cross: true, hardness: 0, light: 14, tiles: 'torch', needsSupport: true, flowBreaks: true });
def(B.TABLE, { name: 'Crafting Bench', hardness: 2.5, tool: 'axe', tiles: { top: 'table_top', bottom: 'planks', side: 'table_side', front: 'table_front' }, fuel: 300 });
def(B.FURNACE, { name: 'Furnace', hardness: 3.5, tool: 'pickaxe', level: 0, tiles: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_side', front: 'furnace_front' } });
def(B.FURNACE_ON, { name: 'Furnace', hardness: 3.5, tool: 'pickaxe', level: 0, drop: B.FURNACE, light: 13, tiles: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_side', front: 'furnace_front_on' } });
def(B.CHEST, { name: 'Chest', hardness: 2.5, tool: 'axe', tiles: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side', front: 'chest_front' }, fuel: 300 });
def(B.TALL_GRASS, { ...PLANT, name: 'Tall Grass', drop: -1, tiles: 'tall_grass', replaceable: true });
def(B.FLOWER_RED, { ...PLANT, name: 'Ember Flower', tiles: 'flower_red' });
def(B.FLOWER_YELLOW, { ...PLANT, name: 'Sun Flower', tiles: 'flower_yellow' });
def(B.DEAD_BUSH, { ...PLANT, name: 'Dry Shrub', drop: -1, tiles: 'dead_bush', replaceable: true });
def(B.MUSHROOM_BROWN, { ...PLANT, name: 'Brown Mushroom', tiles: 'mushroom_brown', light: 1 });
def(B.MUSHROOM_RED, { ...PLANT, name: 'Red Mushroom', tiles: 'mushroom_red' });
def(B.SAPLING, { ...PLANT, name: 'Sapling', tiles: 'sapling', fuel: 100 });
def(B.WHEAT, { ...PLANT, name: 'Wheat Crop', drop: -1, tiles: 'wheat_0', tileFn: (f, m) => 'wheat_' + Math.min(7, m & 7) });
def(B.SUGAR_CANE, { ...PLANT, name: 'Sugar Cane', drop: I.SUGAR_CANE, tiles: 'sugar_cane' });
def(B.COBWEB, { ...PLANT, name: 'Cobweb', needsSupport: false, hardness: 4, tool: 'sword', drop: -1, tiles: 'cobweb', flowBreaks: false });
def(B.FIRE, { ...PLANT, name: 'Fire', hardness: 0, drop: 0, tiles: 'fire', light: 15, replaceable: true });
def(B.SANDSTONE, { name: 'Sandstone', hardness: 0.8, tool: 'pickaxe', level: 0, tiles: { top: 'sandstone_top', bottom: 'sandstone_top', side: 'sandstone_side' } });
def(B.STONE_BRICKS, { name: 'Stone Bricks', hardness: 1.5, tool: 'pickaxe', level: 0, tiles: 'stone_bricks' });
def(B.ICE, { name: 'Ice', hardness: 0.5, tool: 'pickaxe', drop: 0, tiles: 'ice', slippery: true });
def(B.OBSIDIAN, { name: 'Obsidian', hardness: 50, tool: 'pickaxe', level: 3, tiles: 'obsidian', blast: 1200 });
def(B.WOOL, { name: 'Wool', hardness: 0.8, tool: 'shears', tiles: 'wool', flammable: true });
def(B.GLOWSTONE, { name: 'Glowstone', opaque: true, hardness: 0.3, drop: I.GLOWSTONE_DUST, dropCount: [2, 4], tiles: 'glowstone', light: 15 });
def(B.NETHERRACK, { name: 'Cinderrack', hardness: 0.4, tool: 'pickaxe', level: 0, tiles: 'netherrack' });
def(B.SOUL_SAND, { name: 'Ash Sand', hardness: 0.5, tool: 'shovel', tiles: 'soul_sand', slow: true, shape: () => [S([0, 0, 0, 16, 14, 16])], opaque: true });
def(B.CLAY, { name: 'Clay', hardness: 0.6, tool: 'shovel', drop: I.CLAY_BALL, dropCount: [4, 4], tiles: 'clay' });
def(B.BRICKS, { name: 'Bricks', hardness: 2, tool: 'pickaxe', level: 0, tiles: 'bricks' });
def(B.MOSSY_COBBLE, { name: 'Mossy Cobblestone', hardness: 2, tool: 'pickaxe', level: 0, tiles: 'mossy_cobble' });
def(B.BOOKSHELF, { name: 'Bookshelf', hardness: 1.5, tool: 'axe', drop: I.BOOK, dropCount: [3, 3], tiles: { top: 'planks', bottom: 'planks', side: 'bookshelf' }, fuel: 300, flammable: true });
def(B.TNT, { name: 'TNT', hardness: 0, tiles: { top: 'tnt_top', bottom: 'tnt_bottom', side: 'tnt_side' }, flammable: true });
def(B.PUMPKIN, { name: 'Pumpkin', hardness: 1, tool: 'axe', tiles: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side', front: 'pumpkin_face' } });
def(B.JACK_O_LANTERN, { name: 'Lantern Gourd', hardness: 1, tool: 'axe', light: 15, tiles: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side', front: 'jack_face' } });
def(B.MELON, { name: 'Melon', hardness: 1, tool: 'axe', tiles: { top: 'melon_top', bottom: 'melon_top', side: 'melon_side' } });
def(B.FARMLAND, { name: 'Farmland', opaque: false, hardness: 0.6, tool: 'shovel', drop: B.DIRT, tiles: { top: 'farmland', bottom: 'dirt', side: 'dirt' }, tileFn: (f, m) => f === 2 ? (m & 1 ? 'farmland_wet' : 'farmland') : 'dirt', shape: () => [S([0, 0, 0, 16, 15, 16])] });
def(B.SNOW_LAYER, { name: 'Snow', solid: false, opaque: false, hardness: 0.1, tool: 'shovel', drop: 0, tiles: 'snow_top', needsSupport: true, replaceable: true, flowBreaks: true, shape: () => [S([0, 0, 0, 16, 2, 16])] });
def(B.LADDER, { name: 'Ladder', opaque: false, hardness: 0.4, tool: 'axe', tiles: 'ladder', needsSupport: true, climbable: true, shape: (m) => [rot(S([0, 0, 0, 16, 16, 2]), m & 3)], cutout: true });
const doorShape = (m) => {
  const f = m & 3, open = m & 4;
  return [rot(S([0, 0, 0, 16, 16, 3]), open ? f + 1 : f)];
};
def(B.DOOR_WOOD, { name: 'Wooden Door', opaque: false, hardness: 3, tool: 'axe', drop: -1, tiles: 'door_wood_bottom', tileFn: (f, m) => m & 8 ? 'door_wood_top' : 'door_wood_bottom', needsSupport: true, shape: doorShape, door: true, cutout: true });
def(B.DOOR_IRON, { name: 'Iron Door', opaque: false, hardness: 5, tool: 'pickaxe', level: 0, drop: -1, tiles: 'door_iron_bottom', tileFn: (f, m) => m & 8 ? 'door_iron_top' : 'door_iron_bottom', needsSupport: true, shape: doorShape, door: true, iron: true, cutout: true });
def(B.TRAPDOOR, { name: 'Trapdoor', opaque: false, hardness: 3, tool: 'axe', tiles: 'trapdoor', cutout: true, shape: (m) => m & 4 ? [rot(S([0, 0, 0, 16, 16, 3]), m & 3)] : [S([0, 0, 0, 16, 3, 16])] });
def(B.BED, { name: 'Bed', opaque: false, hardness: 0.2, drop: -1, needsSupport: true, tiles: 'bed_end', shape: () => [S([0, 0, 0, 16, 9, 16])],
  tileFn: (f, m) => {
    const head = m & 8, fc = m & 3;
    if (f === 2) return head ? 'bed_top_head' : 'bed_top_foot';
    if (f === 3) return 'planks';
    // end faces: head end at direction fc for head, foot end opposite for foot
    if (head && f === F4_FACE[fc]) return 'bed_end';
    if (!head && f === F4_FACE[(fc + 2) & 3]) return 'bed_end';
    return head ? 'bed_side_head' : 'bed_side_foot';
  } });
const connects = (id) => id === B.FENCE || id === B.FENCE_GATE || (BLOCKS[id] && BLOCKS[id].solid && !BLOCKS[id].shape && BLOCKS[id].opaque);
def(B.FENCE, { name: 'Fence', opaque: false, hardness: 2, tool: 'axe', tiles: 'planks', fuel: 300, flammable: true,
  shape: (m, nb) => {
    const out = [S([6, 0, 6, 10, 16, 10])];
    if (nb && connects(nb(0, 0, -1))) out.push(S([7, 6, 0, 9, 15, 6]));
    if (nb && connects(nb(0, 0, 1))) out.push(S([7, 6, 10, 9, 15, 16]));
    if (nb && connects(nb(-1, 0, 0))) out.push(S([0, 6, 7, 6, 15, 9]));
    if (nb && connects(nb(1, 0, 0))) out.push(S([10, 6, 7, 16, 15, 9]));
    return out;
  },
  collide: (m, nb) => {
    const out = [S([6, 0, 6, 10, 24, 10])];
    if (nb && connects(nb(0, 0, -1))) out.push(S([6, 0, 0, 10, 24, 6]));
    if (nb && connects(nb(0, 0, 1))) out.push(S([6, 0, 10, 10, 24, 16]));
    if (nb && connects(nb(-1, 0, 0))) out.push(S([0, 0, 6, 6, 24, 10]));
    if (nb && connects(nb(1, 0, 0))) out.push(S([10, 0, 6, 16, 24, 10]));
    return out;
  } });
def(B.FENCE_GATE, { name: 'Fence Gate', opaque: false, hardness: 2, tool: 'axe', tiles: 'planks', fuel: 300,
  shape: (m) => {
    const f = m & 1, open = m & 4;
    const parts = open
      ? [[0, 5, 7, 2, 16, 9], [14, 5, 7, 16, 16, 9], [0, 6, 9, 2, 15, 15], [14, 6, 9, 16, 15, 15]]
      : [[0, 5, 7, 2, 16, 9], [14, 5, 7, 16, 16, 9], [2, 6, 7, 14, 9, 9], [2, 12, 7, 14, 15, 9], [7, 9, 7, 9, 12, 9]];
    return parts.map(p => rot(S(p), f));
  },
  collide: (m) => (m & 4) ? [] : [rot(S([0, 0, 6, 16, 24, 10]), m & 1)] });
def(B.GLASS_PANE, { name: 'Glass Pane', opaque: false, hardness: 0.3, drop: 0, tiles: 'glass', cutout: true,
  shape: (m, nb) => {
    const c = (id) => id === B.GLASS_PANE || id === B.GLASS || (BLOCKS[id] && BLOCKS[id].solid && !BLOCKS[id].shape && BLOCKS[id].opaque);
    const n = nb && c(nb(0, 0, -1)), s = nb && c(nb(0, 0, 1)), w = nb && c(nb(-1, 0, 0)), e = nb && c(nb(1, 0, 0));
    if (!n && !s && !w && !e) return [S([7, 0, 0, 9, 16, 16]), S([0, 0, 7, 16, 16, 9])];
    const out = [S([7, 0, 7, 9, 16, 9])];
    if (n) out.push(S([7, 0, 0, 9, 16, 7])); if (s) out.push(S([7, 0, 9, 9, 16, 16]));
    if (w) out.push(S([0, 0, 7, 7, 16, 9])); if (e) out.push(S([9, 0, 7, 16, 16, 9]));
    return out;
  } });
const slab = (name, tiles, tool, dbl, level = -1) => ({ name, opaque: false, hardness: 2, tool, level, tiles, slab: dbl, shape: (m) => [m & 1 ? S([0, 8, 0, 16, 16, 16]) : S([0, 0, 0, 16, 8, 16])] });
def(B.SLAB_STONE, slab('Stone Slab', { top: 'stone', bottom: 'stone', side: 'stone_bricks' }, 'pickaxe', B.DOUBLE_SLAB_STONE, 0));
def(B.SLAB_WOOD, slab('Oak Slab', 'planks', 'axe', B.DOUBLE_SLAB_WOOD));
def(B.SLAB_COBBLE, slab('Cobblestone Slab', 'cobble', 'pickaxe', B.DOUBLE_SLAB_COBBLE, 0));
def(B.DOUBLE_SLAB_STONE, { name: 'Stone Slab', hardness: 2, tool: 'pickaxe', level: 0, drop: B.SLAB_STONE, dropCount: [2, 2], tiles: { top: 'stone', bottom: 'stone', side: 'stone_bricks' } });
def(B.DOUBLE_SLAB_WOOD, { name: 'Oak Slab', hardness: 2, tool: 'axe', drop: B.SLAB_WOOD, dropCount: [2, 2], tiles: 'planks' });
def(B.DOUBLE_SLAB_COBBLE, { name: 'Cobblestone Slab', hardness: 2, tool: 'pickaxe', level: 0, drop: B.SLAB_COBBLE, dropCount: [2, 2], tiles: 'cobble' });
const stairs = (name, tiles, tool, level = -1) => ({ name, opaque: false, hardness: 2, tool, level, tiles, stairs: true,
  shape: (m) => {
    const a = [S([0, 0, 0, 16, 8, 16]), rot(S([0, 8, 0, 16, 16, 8]), m & 3)];
    return m & 4 ? a.map(flipY) : a;
  } });
def(B.STAIRS_WOOD, stairs('Oak Stairs', 'planks', 'axe'));
def(B.STAIRS_COBBLE, stairs('Cobblestone Stairs', 'cobble', 'pickaxe', 0));
def(B.STAIRS_BRICK, stairs('Stone Brick Stairs', 'stone_bricks', 'pickaxe', 0));
const metal = (name, tile, level) => ({ name, hardness: 5, tool: 'pickaxe', level, tiles: tile });
def(B.IRON_BLOCK, metal('Block of Iron', 'iron_block', 1));
def(B.GOLD_BLOCK, metal('Block of Gold', 'gold_block', 2));
def(B.DIAMOND_BLOCK, metal('Block of Diamond', 'diamond_block', 2));
def(B.LAPIS_BLOCK, metal('Block of Lapis', 'lapis_block', 1));
def(B.EMERALD_BLOCK, metal('Block of Emerald', 'emerald_block', 2));
def(B.REDSTONE_BLOCK, { ...metal('Block of Redstone', 'redstone_block', 0), power: true });
def(B.COAL_BLOCK, { ...metal('Block of Coal', 'coal_block', 0), fuel: 16000 });
def(B.SPAWNER, { name: 'Monster Cage', opaque: false, hardness: 5, tool: 'pickaxe', level: 0, drop: 0, tiles: 'spawner', xp: [15, 43], cutout: true });
def(B.ENCHANT_TABLE, { name: 'Enchanting Table', opaque: false, hardness: 5, tool: 'pickaxe', level: 0, light: 7, tiles: { top: 'enchant_top', bottom: 'obsidian', side: 'enchant_side' }, shape: () => [S([0, 0, 0, 16, 12, 16])] });
def(B.PORTAL, { name: 'Portal', solid: false, opaque: false, hardness: -1, drop: 0, tiles: 'portal', light: 11, translucent: true,
  shape: (m) => [m & 1 ? S([6, 0, 0, 10, 16, 16]) : S([0, 0, 6, 16, 16, 10])] });
def(B.REDSTONE_WIRE, { name: 'Redstone Dust', solid: false, opaque: false, hardness: 0, drop: I.REDSTONE, needsSupport: true, flowBreaks: true, tiles: 'redstone_dust_0', wire: true, shape: () => [S([0, 0, 0, 16, 1, 16])] });
def(B.REDSTONE_TORCH, { name: 'Redstone Torch', solid: false, opaque: false, cross: true, hardness: 0, light: 7, tiles: 'redstone_torch_on', needsSupport: true, flowBreaks: true, power: true });
def(B.REDSTONE_TORCH_OFF, { name: 'Redstone Torch', solid: false, opaque: false, cross: true, hardness: 0, drop: B.REDSTONE_TORCH, tiles: 'redstone_torch_off', needsSupport: true, flowBreaks: true });
const leverShape = (m) => {
  const a = m & 7, on = m & 8;
  return [attach(S([4, 0, 5, 12, 3, 11]), a), attach(S(on ? [7, 3, 9, 9, 10, 11] : [7, 3, 5, 9, 10, 7]), a)];
};
def(B.LEVER, { name: 'Lever', solid: false, opaque: false, hardness: 0.5, tiles: 'cobble', needsSupport: true, flowBreaks: true, shape: leverShape, attached: true, tileFn: (f, m) => 'cobble' });
def(B.BUTTON, { name: 'Button', solid: false, opaque: false, hardness: 0.5, tiles: 'stone', needsSupport: true, flowBreaks: true, attached: true, shape: (m) => [attach(S(m & 8 ? [5, 0, 6, 11, 1, 10] : [5, 0, 6, 11, 2, 10]), m & 7)] });
def(B.PRESSURE_PLATE, { name: 'Pressure Plate', solid: false, opaque: false, hardness: 0.5, tool: 'pickaxe', level: 0, tiles: 'stone', needsSupport: true, flowBreaks: true, shape: (m) => [S(m & 1 ? [1, 0, 1, 15, 0.5, 15] : [1, 0, 1, 15, 1, 15])] });
def(B.LAMP, { name: 'Redstone Lamp', hardness: 0.3, tiles: 'lamp_off' });
def(B.LAMP_ON, { name: 'Redstone Lamp', hardness: 0.3, drop: B.LAMP, tiles: 'lamp_on', light: 15 });

export const BLOCKS = blockDefs;
export const NUM_BLOCKS = blockDefs.length;

// Fast lookup tables
export const OPAQUE = new Uint8Array(256);
export const SOLID = new Uint8Array(256);   // has any collision
export const FULL = new Uint8Array(256);    // full solid cube (supports things, spawn ground)
export const LIGHT_EMIT = new Uint8Array(256);
export const CROSS = new Uint8Array(256);
export const SHAPED = new Uint8Array(256);
for (const b of blockDefs) {
  if (!b) continue;
  OPAQUE[b.id] = b.opaque ? 1 : 0;
  SOLID[b.id] = b.solid ? 1 : 0;
  FULL[b.id] = b.solid && !b.shape && !b.cross && !b.leaves && !b.glass && b.id !== B.SPAWNER ? 1 : 0;
  LIGHT_EMIT[b.id] = b.light;
  CROSS[b.id] = b.cross ? 1 : 0;
  SHAPED[b.id] = b.shape ? 1 : 0;
}
FULL[B.LEAVES] = 1; FULL[B.PINE_LEAVES] = 1; FULL[B.GLASS] = 1; FULL[B.SOUL_SAND] = 1; FULL[B.FARMLAND] = 0;

// Collision boxes for a block (array of [x0,y0,z0,x1,y1,z1] in 0..1), nb(dx,dy,dz) -> neighbour id
const FULLBOX = [[0, 0, 0, 1, 1, 1]];
export function collisionBoxes(id, meta, nb) {
  const d = blockDefs[id];
  if (!d.solid) return null;
  if (d.collide) return d.collide(meta, nb);
  if (d.shape) {
    if (d.door || id === B.TRAPDOOR) return d.shape(meta, nb);
    return d.shape(meta, nb);
  }
  return FULLBOX;
}
export function selectionBoxes(id, meta, nb) {
  const d = blockDefs[id];
  if (d.shape) return d.shape(meta, nb);
  if (d.cross) return [[0.15, 0, 0.15, 0.85, 0.85, 0.85]];
  return FULLBOX;
}

// ---------- Items ----------
const itemDefs = new Map();
function item(id, o) { itemDefs.set(id, Object.assign({ id, name: 'item', maxStack: 64, icon: null }, o)); }

const NOT_ITEMS = new Set([B.AIR, B.WATER, B.LAVA, B.FURNACE_ON, B.WHEAT, B.SUGAR_CANE, B.DOOR_WOOD, B.DOOR_IRON, B.BED,
  B.PORTAL, B.FIRE, B.REDSTONE_WIRE, B.REDSTONE_TORCH_OFF, B.LAMP_ON, B.FARMLAND, B.DOUBLE_SLAB_STONE,
  B.DOUBLE_SLAB_WOOD, B.DOUBLE_SLAB_COBBLE]);
for (const b of blockDefs) {
  if (!b || NOT_ITEMS.has(b.id)) continue;
  item(b.id, { name: b.name, block: b.id, fuel: b.fuel });
}
// flat icons for some blocks
for (const [id, icon] of [[B.LADDER, 'tile:ladder'], [B.FENCE, 'fence'], [B.GLASS_PANE, 'glass_pane'], [B.LEVER, 'lever'],
  [B.COBWEB, 'tile:cobweb'], [B.FENCE_GATE, 'fence'], [B.REDSTONE_TORCH, 'tile:redstone_torch_on'], [B.TRAPDOOR, 'tile:trapdoor']]) {
  itemDefs.get(id).icon = icon;
}
item(I.STICK, { name: 'Stick', icon: 'stick', fuel: 100 });
item(I.COAL, { name: 'Coal', icon: 'coal', fuel: 1600 });
item(I.IRON_INGOT, { name: 'Iron Ingot', icon: 'iron_ingot' });
item(I.GOLD_INGOT, { name: 'Gold Ingot', icon: 'gold_ingot' });
item(I.DIAMOND, { name: 'Diamond', icon: 'diamond' });
item(I.APPLE, { name: 'Apple', icon: 'apple', food: 4, sat: 2.4 });
item(I.RAW_MEAT, { name: 'Raw Boar Meat', icon: 'raw_meat', food: 3, sat: 1.8 });
item(I.COOKED_MEAT, { name: 'Roast Boar', icon: 'cooked_meat', food: 8, sat: 12.8 });
item(I.FLESH, { name: 'Shambler Flesh', icon: 'flesh', food: 4, sat: 0.8, sick: true });
item(I.BUCKET, { name: 'Bucket', icon: 'bucket', maxStack: 16 });
item(I.WATER_BUCKET, { name: 'Water Bucket', icon: 'water_bucket', maxStack: 1 });
item(I.LAVA_BUCKET, { name: 'Lava Bucket', icon: 'lava_bucket', maxStack: 1, fuel: 20000 });
item(I.FLINT, { name: 'Flint', icon: 'flint' });
item(I.FLINT_AND_STEEL, { name: 'Flint and Steel', icon: 'flint_and_steel', maxStack: 1, durability: 65 });
item(I.SEEDS, { name: 'Seeds', icon: 'seeds', places: B.WHEAT });
item(I.WHEAT, { name: 'Wheat', icon: 'wheat' });
item(I.BREAD, { name: 'Bread', icon: 'bread', food: 5, sat: 6 });
item(I.SHEARS, { name: 'Shears', icon: 'shears', maxStack: 1, durability: 238, tool: { type: 'shears', tier: -1, level: 0, speed: 5, durability: 238, damage: 1 } });
item(I.BOW, { name: 'Bow', icon: 'bow', maxStack: 1, durability: 384, bow: true });
item(I.ARROW, { name: 'Arrow', icon: 'arrow' });
item(I.STRING, { name: 'String', icon: 'string' });
item(I.FEATHER, { name: 'Feather', icon: 'feather' });
item(I.BONE, { name: 'Bone', icon: 'bone' });
item(I.BONEMEAL, { name: 'Bone Meal', icon: 'bonemeal' });
item(I.GUNPOWDER, { name: 'Gunpowder', icon: 'gunpowder' });
item(I.LEATHER, { name: 'Leather', icon: 'leather' });
item(I.RAW_CHICKEN, { name: 'Raw Cluck', icon: 'raw_chicken', food: 2, sat: 1.2, sick: 0.3 });
item(I.COOKED_CHICKEN, { name: 'Roast Cluck', icon: 'cooked_chicken', food: 6, sat: 7.2 });
item(I.RAW_MUTTON, { name: 'Raw Mutton', icon: 'raw_mutton', food: 2, sat: 1.2 });
item(I.COOKED_MUTTON, { name: 'Roast Mutton', icon: 'cooked_mutton', food: 6, sat: 9.6 });
item(I.EGG, { name: 'Egg', icon: 'egg', maxStack: 16 });
item(I.SUGAR, { name: 'Sugar', icon: 'sugar' });
item(I.PAPER, { name: 'Paper', icon: 'paper' });
item(I.BOOK, { name: 'Book', icon: 'book' });
item(I.REDSTONE, { name: 'Redstone', icon: 'redstone', places: B.REDSTONE_WIRE });
item(I.LAPIS, { name: 'Lapis Lazuli', icon: 'lapis' });
item(I.EMERALD, { name: 'Emerald', icon: 'emerald' });
item(I.QUARTZ, { name: 'Ember Quartz', icon: 'quartz' });
item(I.GLOWSTONE_DUST, { name: 'Glowstone Dust', icon: 'glowstone_dust' });
item(I.CLAY_BALL, { name: 'Clay Ball', icon: 'clay_ball' });
item(I.BRICK, { name: 'Brick', icon: 'brick' });
item(I.GOLDEN_APPLE, { name: 'Golden Apple', icon: 'golden_apple', food: 4, sat: 9.6, regen: true });
item(I.MUSHROOM_STEW, { name: 'Mushroom Stew', icon: 'mushroom_stew', food: 6, sat: 7.2, maxStack: 1, bowl: true });
item(I.BOWL, { name: 'Bowl', icon: 'bowl', fuel: 100 });
item(I.WOODEN_DOOR, { name: 'Wooden Door', icon: 'wooden_door', places: B.DOOR_WOOD });
item(I.IRON_DOOR, { name: 'Iron Door', icon: 'iron_door', places: B.DOOR_IRON });
item(I.BED, { name: 'Bed', icon: 'bed', maxStack: 1, places: B.BED });
item(I.SUGAR_CANE, { name: 'Sugar Cane', icon: 'sugar_cane', places: B.SUGAR_CANE });

const TOOL_DMG = { pickaxe: 2, axe: 3, shovel: 1, sword: 4, hoe: 0 };
const TOOL_NAMES = { pickaxe: 'Pickaxe', axe: 'Axe', shovel: 'Shovel', sword: 'Sword', hoe: 'Hoe' };
for (let t = 0; t < TIERS.length; t++) {
  for (let k = 0; k < 5; k++) {
    const type = k === 4 ? 'hoe' : TOOL_TYPES[k], tier = TIERS[t];
    item(toolId(t, k), {
      name: `${tier.name} ${TOOL_NAMES[type]}`, icon: `tool_${t}_${k}`, maxStack: 1,
      tool: { type, tier: t, level: tier.level, speed: tier.speed, durability: tier.durability, damage: TOOL_DMG[type] + tier.dmg + 1, ench: tier.ench },
      fuel: t === 0 ? 200 : 0,
    });
  }
}
for (let m = 0; m < 4; m++) for (let p = 0; p < 4; p++) {
  const M = ARMOR_MATS[m];
  item(armorId(m, p), { name: `${M.name} ${ARMOR_PIECES[p]}`, icon: `armor_${m}_${p}`, maxStack: 1,
    armor: { slot: p, points: M.pts[p], durability: M.dur * ARMOR_DUR[p], mat: m, ench: M.ench } });
}

export const ITEMS = itemDefs;
export function itemDef(id) { return itemDefs.get(id); }
export function isBlockItem(id) { return id > 0 && id < 256; }
export function maxDurability(id) {
  const d = itemDefs.get(id);
  if (!d) return 0;
  if (d.tool) return d.tool.durability;
  if (d.armor) return d.armor.durability;
  return d.durability || 0;
}

// Smelting
export const SMELT = new Map([
  [B.SAND, B.GLASS], [B.COBBLE, B.STONE], [B.IRON_ORE, I.IRON_INGOT], [B.GOLD_ORE, I.GOLD_INGOT],
  [I.RAW_MEAT, I.COOKED_MEAT], [I.RAW_CHICKEN, I.COOKED_CHICKEN], [I.RAW_MUTTON, I.COOKED_MUTTON],
  [B.LOG, I.COAL], [B.PINE_LOG, I.COAL], [B.CACTUS, B.SAND], [I.CLAY_BALL, I.BRICK], [B.CLAY, B.BRICKS],
  [B.NETHERRACK, B.BRICKS], [B.DIAMOND_ORE, I.DIAMOND], [B.REDSTONE_ORE, I.REDSTONE], [B.LAPIS_ORE, I.LAPIS],
  [B.EMERALD_ORE, I.EMERALD], [B.QUARTZ_ORE, I.QUARTZ], [B.COAL_ORE, I.COAL],
]);

// Mining time in seconds for a block, held item id and efficiency level.
export function breakInfo(blockId, heldId, eff = 0) {
  const b = BLOCKS[blockId];
  if (!b || b.hardness < 0) return { time: Infinity, drops: false };
  if (b.hardness === 0) return { time: 0, drops: true };
  const it = heldId ? itemDef(heldId) : null;
  const tool = it && it.tool;
  let speed = 1;
  let correct = false;
  if (tool && b.tool === tool.type) { speed = tool.speed; correct = true; }
  if (tool && tool.type === 'shears' && (b.leaves || blockId === B.WOOL || blockId === B.COBWEB)) { speed = blockId === B.COBWEB ? 15 : 5; correct = true; }
  if (tool && tool.type === 'sword') { if (blockId === B.COBWEB) { speed = 15; correct = true; } else if (b.leaves) speed = 1.5; }
  if (correct && eff > 0) speed += eff * eff + 1;
  const canHarvest = b.level < 0 || (correct && tool.level >= b.level);
  const time = b.hardness * (canHarvest ? 1.5 : 5) / speed;
  return { time, drops: canHarvest || (blockId === B.COBWEB && correct), correct };
}
