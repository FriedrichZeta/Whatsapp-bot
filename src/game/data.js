// All game content lives here: areas, monsters, bosses, items and recipes.
// Add or tweak things freely. The engine reads everything from this file.

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const COOLDOWNS = {
  hunt: 1 * MINUTE,
  adventure: 1 * HOUR,
  work: 5 * MINUTE, // shared by chop, fish and mine
  daily: DAY,
  weekly: 7 * DAY,
  duel: 10 * MINUTE,
  dungeonLoss: 30 * MINUTE,
  dungeonRematch: DAY,
};

// Each area has normal monsters, a material they drop, and a dungeon boss.
// Beating the boss (with `dungeon`) unlocks the next area.
export const AREAS = [
  {
    id: 1,
    name: 'Greenmeadow',
    emoji: '🌾',
    drop: 'slime_gel',
    dungeonLevel: 5,
    monsters: [
      { name: 'Slime', emoji: '🟢', hp: 20, atk: 6, def: 1, xp: 12, coins: 7 },
      { name: 'Field Rat', emoji: '🐀', hp: 16, atk: 7, def: 0, xp: 10, coins: 6 },
      { name: 'Wild Boar', emoji: '🐗', hp: 30, atk: 8, def: 2, xp: 16, coins: 9 },
    ],
    boss: { name: 'Slime King', emoji: '👑', hp: 220, atk: 16, def: 4, xp: 300, coins: 250 },
  },
  {
    id: 2,
    name: 'Whispering Woods',
    emoji: '🌲',
    drop: 'wolf_fang',
    dungeonLevel: 10,
    monsters: [
      { name: 'Goblin', emoji: '👺', hp: 60, atk: 18, def: 5, xp: 35, coins: 18 },
      { name: 'Dire Wolf', emoji: '🐺', hp: 75, atk: 21, def: 4, xp: 42, coins: 20 },
      { name: 'Bandit', emoji: '🗡️', hp: 90, atk: 20, def: 8, xp: 50, coins: 30 },
    ],
    boss: { name: 'Goblin Warlord', emoji: '👹', hp: 450, atk: 32, def: 10, xp: 900, coins: 700 },
  },
  {
    id: 3,
    name: 'Ashen Caves',
    emoji: '🕳️',
    drop: 'bone_shard',
    dungeonLevel: 15,
    monsters: [
      { name: 'Cave Bat', emoji: '🦇', hp: 110, atk: 30, def: 10, xp: 75, coins: 35 },
      { name: 'Skeleton', emoji: '💀', hp: 150, atk: 34, def: 15, xp: 90, coins: 45 },
      { name: 'Rock Golem', emoji: '🪨', hp: 200, atk: 30, def: 25, xp: 110, coins: 60 },
    ],
    boss: { name: 'Bone Colossus', emoji: '☠️', hp: 650, atk: 46, def: 18, xp: 2000, coins: 1500 },
  },
  {
    id: 4,
    name: 'Frostpeak',
    emoji: '🏔️',
    drop: 'frost_shard',
    dungeonLevel: 20,
    monsters: [
      { name: 'Ice Wraith', emoji: '👻', hp: 200, atk: 45, def: 20, xp: 150, coins: 70 },
      { name: 'Yeti', emoji: '🦍', hp: 280, atk: 50, def: 25, xp: 180, coins: 85 },
      { name: 'Frost Drake', emoji: '🐉', hp: 300, atk: 52, def: 30, xp: 210, coins: 100 },
    ],
    boss: { name: 'Frost Wyrm', emoji: '❄️', hp: 900, atk: 62, def: 28, xp: 4000, coins: 3000 },
  },
  {
    id: 5,
    name: 'Shadow Citadel',
    emoji: '🏰',
    drop: 'shadow_essence',
    dungeonLevel: 25,
    monsters: [
      { name: 'Dark Knight', emoji: '🛡️', hp: 350, atk: 62, def: 40, xp: 260, coins: 130 },
      { name: 'Lich', emoji: '🧙', hp: 300, atk: 68, def: 30, xp: 280, coins: 140 },
      { name: 'Shadow Dragon', emoji: '🐲', hp: 420, atk: 66, def: 40, xp: 330, coins: 170 },
    ],
    boss: { name: 'The Void Sovereign', emoji: '🌑', hp: 1300, atk: 80, def: 38, xp: 8000, coins: 6000 },
  },
];

// type: material | consumable | weapon | armor
// buy: price in the shop (omit = not sold). sell: what the shop pays (omit = can't sell).
export const ITEMS = {
  potion: { name: 'Potion', emoji: '🧪', type: 'consumable', buy: 25, desc: 'Restores all HP' },

  wood: { name: 'Wood', emoji: '🪵', type: 'material', buy: 6, sell: 2 },
  fish: { name: 'Fish', emoji: '🐟', type: 'material', sell: 4 },
  ore: { name: 'Ore', emoji: '🪨', type: 'material', buy: 12, sell: 5 },
  gem: { name: 'Gem', emoji: '💎', type: 'material', sell: 150 },
  golden_fish: { name: 'Golden Fish', emoji: '🐠', type: 'material', sell: 120 },

  slime_gel: { name: 'Slime Gel', emoji: '🟩', type: 'material', sell: 3 },
  wolf_fang: { name: 'Wolf Fang', emoji: '🦷', type: 'material', sell: 8 },
  bone_shard: { name: 'Bone Shard', emoji: '🦴', type: 'material', sell: 15 },
  frost_shard: { name: 'Frost Shard', emoji: '🧊', type: 'material', sell: 25 },
  shadow_essence: { name: 'Shadow Essence', emoji: '🌑', type: 'material', sell: 40 },

  wooden_sword: { name: 'Wooden Sword', emoji: '🗡️', type: 'weapon', atk: 4, recipe: { wood: 10 } },
  iron_sword: { name: 'Iron Sword', emoji: '⚔️', type: 'weapon', atk: 10, recipe: { ore: 10, wood: 5 } },
  fang_blade: { name: 'Fang Blade', emoji: '🔪', type: 'weapon', atk: 18, recipe: { ore: 15, wolf_fang: 8 } },
  bone_cleaver: { name: 'Bone Cleaver', emoji: '🪓', type: 'weapon', atk: 28, recipe: { ore: 25, bone_shard: 10 } },
  frost_edge: { name: 'Frost Edge', emoji: '🔷', type: 'weapon', atk: 40, recipe: { ore: 30, frost_shard: 12, gem: 1 } },
  shadow_reaver: { name: 'Shadow Reaver', emoji: '🌘', type: 'weapon', atk: 60, recipe: { ore: 40, shadow_essence: 15, gem: 3 } },

  gel_armor: { name: 'Gel Armor', emoji: '🥋', type: 'armor', def: 3, recipe: { slime_gel: 8 } },
  fang_mail: { name: 'Fang Mail', emoji: '🧥', type: 'armor', def: 8, recipe: { wolf_fang: 10, ore: 5 } },
  bone_plate: { name: 'Bone Plate', emoji: '🦺', type: 'armor', def: 14, recipe: { bone_shard: 12, ore: 15 } },
  frost_guard: { name: 'Frost Guard', emoji: '🛡️', type: 'armor', def: 22, recipe: { frost_shard: 14, ore: 20 } },
  shadow_aegis: { name: 'Shadow Aegis', emoji: '🔰', type: 'armor', def: 32, recipe: { shadow_essence: 18, ore: 30, gem: 2 } },
};

// What chop / fish / mine give. Amount is 1-3 plus (area - 1).
export const WORK = {
  chop: { item: 'wood', verb: 'chopped', emoji: '🪓', rare: null },
  fish: { item: 'fish', verb: 'caught', emoji: '🎣', rare: { item: 'golden_fish', chance: 0.04 } },
  mine: { item: 'ore', verb: 'mined', emoji: '⛏️', rare: { item: 'gem', chance: 0.05 } },
};

export const PLAYER_BASE = { hp: 100, atk: 5, def: 2 };
export const PER_LEVEL = { hp: 15, atk: 2, def: 1 };
