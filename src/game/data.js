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
  raidAttack: 2 * MINUTE,
  raidKnockout: 10 * MINUTE,
  raidSpawn: HOUR, // per chat, after a raid ends
  raidLength: 20 * MINUTE,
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
  {
    id: 6,
    name: 'Volcanic Depths',
    emoji: '🌋',
    drop: 'magma_core',
    dungeonLevel: 30,
    monsters: [
      { name: 'Fire Imp', emoji: '😈', hp: 380, atk: 78, def: 45, xp: 380, coins: 190 },
      { name: 'Lava Golem', emoji: '🗿', hp: 520, atk: 80, def: 60, xp: 430, coins: 220 },
      { name: 'Magma Serpent', emoji: '🐍', hp: 450, atk: 88, def: 50, xp: 450, coins: 230 },
    ],
    boss: { name: 'Infernal Titan', emoji: '🔥', hp: 1250, atk: 110, def: 50, xp: 12000, coins: 9000 },
  },
  {
    id: 7,
    name: 'Celestial Spire',
    emoji: '☁️',
    drop: 'star_fragment',
    dungeonLevel: 35,
    monsters: [
      { name: 'Storm Angel', emoji: '⚡', hp: 500, atk: 105, def: 60, xp: 520, coins: 260 },
      { name: 'Star Golem', emoji: '⭐', hp: 700, atk: 100, def: 80, xp: 560, coins: 290 },
      { name: 'Void Seraph', emoji: '👁️', hp: 600, atk: 115, def: 70, xp: 600, coins: 320 },
    ],
    boss: { name: 'The Celestial Tyrant', emoji: '🌟', hp: 1350, atk: 138, def: 65, xp: 18000, coins: 14000 },
  },
];

// type: material | consumable | food | box | special | weapon | armor | accessory
// buy: price in the shop (omit = not sold). sell: what the shop pays (omit = can't sell).
export const ITEMS = {
  potion: { name: 'Potion', emoji: '🧪', type: 'consumable', buy: 25, desc: 'Restores all HP' },
  xp_scroll: { name: 'XP Scroll', emoji: '📜', type: 'consumable', buy: 600, desc: 'Double XP for 30 minutes', buff: { stat: 'xp', minutes: 30 } },
  lucky_clover: { name: 'Lucky Clover', emoji: '🍀', type: 'consumable', buy: 500, desc: 'Double loot luck for 30 minutes', buff: { stat: 'luck', minutes: 30 } },

  common_box: { name: 'Common Chest', emoji: '📦', type: 'box', buy: 200, desc: 'Coins, potions and materials' },
  rare_box: { name: 'Rare Chest', emoji: '🎁', type: 'box', desc: 'Better loot, maybe a pet egg' },
  epic_box: { name: 'Epic Chest', emoji: '💠', type: 'box', desc: 'Lots of loot and a good chance of a pet egg' },
  pet_egg: { name: 'Pet Egg', emoji: '🥚', type: 'special', buy: 3000, desc: 'Hatch it into a random pet' },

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
  magma_core: { name: 'Magma Core', emoji: '🟠', type: 'material', sell: 60 },
  star_fragment: { name: 'Star Fragment', emoji: '✴️', type: 'material', sell: 90 },

  wooden_sword: { name: 'Wooden Sword', emoji: '🗡️', type: 'weapon', atk: 4, recipe: { wood: 10 } },
  iron_sword: { name: 'Iron Sword', emoji: '⚔️', type: 'weapon', atk: 10, recipe: { ore: 10, wood: 5 } },
  fang_blade: { name: 'Fang Blade', emoji: '🔪', type: 'weapon', atk: 18, recipe: { ore: 15, wolf_fang: 8 } },
  bone_cleaver: { name: 'Bone Cleaver', emoji: '🪓', type: 'weapon', atk: 28, recipe: { ore: 25, bone_shard: 10 } },
  frost_edge: { name: 'Frost Edge', emoji: '🔷', type: 'weapon', atk: 40, recipe: { ore: 30, frost_shard: 12, gem: 1 } },
  shadow_reaver: { name: 'Shadow Reaver', emoji: '🌘', type: 'weapon', atk: 60, recipe: { ore: 40, shadow_essence: 15, gem: 3 } },
  magma_blade: { name: 'Magma Blade', emoji: '🗡️', type: 'weapon', atk: 85, recipe: { ore: 50, magma_core: 18, gem: 4 } },
  celestial_blade: { name: 'Celestial Blade', emoji: '🌠', type: 'weapon', atk: 115, recipe: { ore: 60, star_fragment: 20, gem: 6 } },

  gel_armor: { name: 'Gel Armor', emoji: '🥋', type: 'armor', def: 3, recipe: { slime_gel: 8 } },
  fang_mail: { name: 'Fang Mail', emoji: '🧥', type: 'armor', def: 8, recipe: { wolf_fang: 10, ore: 5 } },
  bone_plate: { name: 'Bone Plate', emoji: '🦺', type: 'armor', def: 14, recipe: { bone_shard: 12, ore: 15 } },
  frost_guard: { name: 'Frost Guard', emoji: '🛡️', type: 'armor', def: 22, recipe: { frost_shard: 14, ore: 20 } },
  shadow_aegis: { name: 'Shadow Aegis', emoji: '🔰', type: 'armor', def: 32, recipe: { shadow_essence: 18, ore: 30, gem: 2 } },
  magma_plate: { name: 'Magma Plate', emoji: '🧯', type: 'armor', def: 45, recipe: { magma_core: 20, ore: 40, gem: 3 } },
  celestial_armor: { name: 'Celestial Armor', emoji: '🪽', type: 'armor', def: 60, recipe: { star_fragment: 22, ore: 50, gem: 5 } },

  // Accessories: a third gear slot. bonus works like class bonuses (0.1 = +10%).
  lucky_charm: { name: 'Lucky Charm', emoji: '🧿', type: 'accessory', bonus: { luck: 0.25 }, desc: '+25% loot luck', recipe: { gem: 2, golden_fish: 1 } },
  ruby_ring: { name: 'Ruby Ring', emoji: '💍', type: 'accessory', bonus: { atk: 0.08 }, desc: '+8% attack', recipe: { gem: 3, ore: 20 } },
  guardian_amulet: { name: 'Guardian Amulet', emoji: '📿', type: 'accessory', bonus: { def: 0.1, hp: 0.05 }, desc: '+10% defense, +5% HP', recipe: { gem: 3, bone_shard: 15 } },
  hunters_ring: { name: "Hunter's Ring", emoji: '🎯', type: 'accessory', bonus: { crit: 0.08 }, desc: '+8% critical hit chance', recipe: { gem: 4, wolf_fang: 20 } },
  sage_amulet: { name: 'Sage Amulet', emoji: '🪬', type: 'accessory', bonus: { xp: 0.15 }, desc: '+15% XP', recipe: { gem: 4, frost_shard: 10 } },
  vampire_ring: { name: 'Vampire Ring', emoji: '🧛', type: 'accessory', bonus: { lifesteal: 0.12 }, desc: 'Heal 12% of damage dealt', recipe: { gem: 5, shadow_essence: 12 } },
  dragon_heart: { name: 'Dragon Heart', emoji: '❤️‍🔥', type: 'accessory', bonus: { atk: 0.1, def: 0.1, hp: 0.1 }, desc: '+10% attack, defense and HP', recipe: { gem: 8, magma_core: 15, shadow_essence: 10 } },

  // Food: made with `cook`, eaten with `use`. heal = share of max HP; buffs last `minutes`.
  grilled_fish: { name: 'Grilled Fish', emoji: '🍢', type: 'food', desc: 'Heals 50% HP', cook: { fish: 3, wood: 1 }, food: { heal: 0.5 } },
  fish_stew: { name: 'Fish Stew', emoji: '🍲', type: 'food', desc: 'Heals 30% HP, +50% XP for 30 min', cook: { fish: 5, wood: 2 }, food: { heal: 0.3, buffs: [{ stat: 'xp', amount: 0.5, minutes: 30 }] } },
  hearty_pie: { name: 'Hearty Pie', emoji: '🥧', type: 'food', desc: 'Heals all HP, +50% coins for 30 min', cook: { wood: 4, slime_gel: 6, fish: 3 }, food: { heal: 1, buffs: [{ stat: 'coins', amount: 0.5, minutes: 30 }] } },
  golden_feast: { name: 'Golden Feast', emoji: '🍱', type: 'food', desc: 'Heals all HP, double luck and +50% XP for 1 hour', cook: { golden_fish: 1, fish: 6, wood: 3 }, food: { heal: 1, buffs: [{ stat: 'luck', amount: 1, minutes: 60 }, { stat: 'xp', amount: 0.5, minutes: 60 }] } },

  // Made from farm crops and ranch products.
  fried_rice: { name: 'Fried Rice', emoji: '🍛', type: 'food', desc: 'Heals 60% HP, +30% coins for 30 min', cook: { rice: 4, egg: 1, chili: 1 }, food: { heal: 0.6, buffs: [{ stat: 'coins', amount: 0.3, minutes: 30 }] } },
  corn_soup: { name: 'Corn Soup', emoji: '🥣', type: 'food', desc: 'Heals 40% HP, +30% XP for 30 min', cook: { corn: 3, milk: 1 }, food: { heal: 0.4, buffs: [{ stat: 'xp', amount: 0.3, minutes: 30 }] } },
  omelette: { name: 'Omelette', emoji: '🍳', type: 'food', desc: 'Heals 50% HP', cook: { egg: 3, tomato: 1 }, food: { heal: 0.5 } },

  // Farming: seeds are planted with `plant`, crops come back with `harvest` (see SEEDS below).
  rice_seed: { name: 'Rice Seed', emoji: '🌱', type: 'seed', buy: 10, desc: 'Grows into rice in 30m' },
  corn_seed: { name: 'Corn Seed', emoji: '🌱', type: 'seed', buy: 20, desc: 'Grows into corn in 1h' },
  tomato_seed: { name: 'Tomato Seed', emoji: '🌱', type: 'seed', buy: 35, desc: 'Grows into tomatoes in 2h' },
  chili_seed: { name: 'Chili Seed', emoji: '🌱', type: 'seed', buy: 60, desc: 'Grows into chilies in 4h' },
  melon_seed: { name: 'Watermelon Seed', emoji: '🌱', type: 'seed', buy: 120, desc: 'Grows into watermelons in 8h' },
  durian_seed: { name: 'Durian Seed', emoji: '🌱', type: 'seed', buy: 250, desc: 'Grows into durians in 24h' },
  rice: { name: 'Rice', emoji: '🌾', type: 'crop', sell: 6 },
  corn: { name: 'Corn', emoji: '🌽', type: 'crop', sell: 12 },
  tomato: { name: 'Tomato', emoji: '🍅', type: 'crop', sell: 18 },
  chili: { name: 'Chili', emoji: '🌶️', type: 'crop', sell: 30 },
  watermelon: { name: 'Watermelon', emoji: '🍉', type: 'crop', sell: 110 },
  durian: { name: 'Durian', emoji: '🥭', type: 'crop', sell: 380 },
  // Ranch products (see ANIMALS below).
  egg: { name: 'Egg', emoji: '🥚', type: 'crop', sell: 15 },
  milk: { name: 'Milk', emoji: '🥛', type: 'crop', sell: 150 },
  goat_milk: { name: 'Goat Milk', emoji: '🍼', type: 'crop', sell: 60 },
  wool: { name: 'Wool', emoji: '🧶', type: 'crop', sell: 160 },
  wedding_ring: { name: 'Wedding Ring', emoji: '💍', type: 'special', buy: 5000, desc: 'Needed to propose with `marry`' },
};

// What chop / fish / mine give. Amount is 1-3 plus (area - 1).
export const WORK = {
  chop: { item: 'wood', verb: 'chopped', emoji: '🪓', rare: null },
  fish: { item: 'fish', verb: 'caught', emoji: '🎣', rare: { item: 'golden_fish', chance: 0.04 } },
  mine: { item: 'ore', verb: 'mined', emoji: '⛏️', rare: { item: 'gem', chance: 0.05 } },
};

export const PLAYER_BASE = { hp: 100, atk: 5, def: 2 };
export const PER_LEVEL = { hp: 15, atk: 2, def: 1 };

// ---------- classes (chosen at CLASS_LEVEL with `class`) ----------
// Bonuses are fractions: atk 0.25 = +25% attack. crit = chance of a double-damage hit.
// lifesteal = share of damage dealt that heals you. luck = better loot chances.
export const CLASS_LEVEL = 5;
export const CLASS_CHANGE_COST = 2000;
export const CLASSES = {
  warrior: { name: 'Warrior', emoji: '🛡️', desc: '+20% HP and +15% defense', bonus: { hp: 0.2, def: 0.15 } },
  mage: { name: 'Mage', emoji: '🔮', desc: '+25% attack', bonus: { atk: 0.25 } },
  rogue: { name: 'Rogue', emoji: '🗡️', desc: '20% chance to hit for double damage, +15% coins', bonus: { crit: 0.2, coins: 0.15 } },
  cleric: { name: 'Cleric', emoji: '✨', desc: 'Heals 20% of the damage you deal, +10% XP', bonus: { lifesteal: 0.2, xp: 0.1 } },
  ranger: { name: 'Ranger', emoji: '🏹', desc: '+10% attack and +30% loot luck', bonus: { atk: 0.1, luck: 0.3 } },
};

// ---------- pets (hatched from eggs) ----------
// stat: what the pet boosts ('all' = attack, defense and HP). Bonus = base + perLevel × (level - 1).
export const PET_RARITY = {
  common: { weight: 60, emoji: '⚪' },
  rare: { weight: 28, emoji: '🔵' },
  epic: { weight: 10, emoji: '🟣' },
  legendary: { weight: 2, emoji: '🟡' },
};
export const PETS = {
  dog: { name: 'Dog', emoji: '🐶', rarity: 'common', stat: 'atk', base: 0.03, perLevel: 0.01 },
  cat: { name: 'Cat', emoji: '🐱', rarity: 'common', stat: 'coins', base: 0.05, perLevel: 0.015 },
  rabbit: { name: 'Rabbit', emoji: '🐰', rarity: 'common', stat: 'hp', base: 0.04, perLevel: 0.01 },
  owl: { name: 'Owl', emoji: '🦉', rarity: 'rare', stat: 'xp', base: 0.06, perLevel: 0.015 },
  turtle: { name: 'Turtle', emoji: '🐢', rarity: 'rare', stat: 'def', base: 0.05, perLevel: 0.015 },
  fox: { name: 'Fox', emoji: '🦊', rarity: 'rare', stat: 'luck', base: 0.1, perLevel: 0.02 },
  lion: { name: 'Lion', emoji: '🦁', rarity: 'epic', stat: 'atk', base: 0.08, perLevel: 0.02 },
  unicorn: { name: 'Unicorn', emoji: '🦄', rarity: 'epic', stat: 'xp', base: 0.12, perLevel: 0.025 },
  dragon: { name: 'Dragon', emoji: '🐉', rarity: 'legendary', stat: 'all', base: 0.06, perLevel: 0.015 },
  phoenix: { name: 'Phoenix', emoji: '🐦‍🔥', rarity: 'legendary', stat: 'luck', base: 0.3, perLevel: 0.04 },
};
export const PET_MAX_LEVEL = 10;
export const PET_MAX_OWNED = 6;
export const PET_FOOD = { fish: 5, golden_fish: 60 }; // pet XP per item; a pet needs level × 15 XP to level up
export const STAT_NAMES = { atk: 'attack', def: 'defense', hp: 'HP', xp: 'XP', coins: 'coins', luck: 'loot luck', all: 'attack, defense & HP' };

// ---------- chests ----------
// coins are multiplied by your highest area. Chances are 0-1.
export const BOXES = {
  common_box: { coins: [30, 80], potions: [0, 2], materials: [1, 3], gem: 0.05, egg: 0.02 },
  rare_box: { coins: [150, 350], potions: [1, 3], materials: [3, 6], gem: 0.35, egg: 0.08, extra: { item: 'lucky_clover', chance: 0.2 } },
  epic_box: { coins: [600, 1200], potions: [2, 5], materials: [6, 12], gem: 1, egg: 0.25, extra: { item: 'xp_scroll', chance: 0.4 } },
};

// ---------- gear enhancing (+1 to +10) ----------
export const ENHANCE = {
  max: 10,
  statPerLevel: 0.1, // each + adds 10% of the item's base stat
  coins: (lvl) => 150 * (lvl + 1) ** 2,
  ore: (lvl) => 4 * (lvl + 1),
  chance: (lvl) => Math.max(0.35, 1 - lvl * 0.07),
};

// ---------- rebirth (after becoming Champion) ----------
export const REBIRTH = { bonus: 0.1, max: 10, minLevel: 25 }; // +10% attack, defense, HP, XP and coins per rebirth

// ---------- raids (group bosses, one per chat) ----------
// The tier is the highest area unlocked by whoever starts the raid.
export const RAID_BOSSES = [
  { name: 'Giant Slime', emoji: '🟢', hp: 1500, atk: 18, def: 3, xp: 400, coins: 400 },
  { name: 'Ancient Treant', emoji: '🌳', hp: 3500, atk: 34, def: 8, xp: 1200, coins: 1000 },
  { name: 'Cave Hydra', emoji: '🐍', hp: 6000, atk: 48, def: 15, xp: 2500, coins: 2000 },
  { name: 'Frost Titan', emoji: '🗿', hp: 9000, atk: 64, def: 24, xp: 5000, coins: 4000 },
  { name: 'Void Leviathan', emoji: '🦑', hp: 14000, atk: 82, def: 34, xp: 10000, coins: 8000 },
  { name: 'Inferno Behemoth', emoji: '🦖', hp: 20000, atk: 105, def: 45, xp: 15000, coins: 12000 },
  { name: 'Celestial Archon', emoji: '👼', hp: 28000, atk: 135, def: 60, xp: 22000, coins: 18000 },
];
export const RAID_MIN_LEVEL = 5;
export const RAID_ROUNDS = 6; // rounds of fighting per attack

// ---------- casino ----------
export const CASINO = { minBet: 10, maxBet: 50000 };
export const SLOTS = {
  symbols: ['🍒', '🍋', '🍇', '🔔', '💎', '7️⃣'],
  three: { '7️⃣': 20, '💎': 10 }, // any other three of a kind pays 5x
  threeDefault: 5,
  two: 1.8, // any two of a kind
};

// ---------- guilds ----------
export const GUILD = {
  createCost: 5000,
  minLevel: 10,
  maxLevel: 10,
  bonusPerLevel: 0.02, // +2% XP and coins for every member, per guild level
  upgradeCost: (level) => 10000 * level, // paid from the guild bank
  maxMembers: (level) => 8 + 2 * level,
};

// ---------- player market ----------
export const MARKET = { fee: 0.05, maxListings: 5, days: 7 };

// ---------- daily lottery (drawn at midnight UTC) ----------
export const LOTTERY = { price: 100, maxTickets: 100, seed: 1000, potShare: 0.9 };

// ---------- random events while hunting ----------
export const HUNT_EVENT_CHANCE = 0.1;
export const HUNT_EVENTS = { treasure: 30, chest: 20, spring: 25, trap: 20, nest: 5 }; // relative weights

// =====================================================================
// Life sim: bank, jobs, crime, loans, farming, ranching, stocks, family
// =====================================================================

// ---------- bank ----------
// Money in the bank can't be robbed or lost when you die. Interest is paid once a day, when you next play.
export const BANK = {
  maxLevel: 15,
  capacity: (level) => 5000 * level * level, // 5k, 20k, 45k ... 1.125M
  upgradeCost: (level) => 2500 * level * level, // to go from `level` to level + 1, paid from your wallet
  interest: 0.015, // 1.5% a day
  interestCap: (level) => 300 * level, // most interest paid in one day
  maxDays: 30, // interest days counted when you come back after a long break
};

// ---------- jobs ----------
// pay is per shift (30 min cooldown); it grows with job level and your highest area.
export const JOB = {
  shiftCooldown: 30 * MINUTE,
  salaryCooldown: 7 * DAY,
  switchCooldown: HOUR, // wait after resigning before applying again
  maxLevel: 10,
  xpToNext: (level) => 40 * level,
  levelBonus: 0.15, // +15% pay per job level
  areaBonus: 0.5, // +50% pay per area unlocked past the first
  salaryShifts: 6, // the weekly salary is worth this many shifts
};
export const JOBS = {
  ojek: { name: 'Ojek Driver', emoji: '🛵', pay: 40, minLevel: 1, desc: 'Take passengers around town on your motorbike' },
  mulung: { name: 'Scavenger', emoji: '♻️', pay: 25, minLevel: 1, desc: 'Low pay, but you find useful things', perk: 'Finds items every shift' },
  petani: { name: 'Farmer', emoji: '👨‍🌾', pay: 30, minLevel: 1, desc: 'Work the fields', perk: 'Crops grow 25% faster and give +1 each' },
  nelayan: { name: 'Fisher', emoji: '🎣', pay: 30, minLevel: 1, desc: 'Sail out at dawn', perk: '+2 fish whenever you fish' },
  nguli: { name: 'Builder', emoji: '👷', pay: 55, minLevel: 3, desc: 'Hard work on construction sites', perk: 'Sometimes brings home wood or ore' },
  taxi: { name: 'Taxi Driver', emoji: '🚕', pay: 70, minLevel: 8, desc: 'A real car and better fares' },
  polisi: { name: 'Police Officer', emoji: '👮', pay: 60, minLevel: 10, desc: 'Keep the streets safe', perk: 'Can `arrest` wanted players for a reward' },
  dokter: { name: 'Doctor', emoji: '🩺', pay: 90, minLevel: 15, desc: 'Heal the town', perk: 'Potions cost 40% less' },
  programmer: { name: 'Programmer', emoji: '💻', pay: 120, minLevel: 20, desc: 'Write code, drink coffee' },
};
export const DOCTOR_POTION_DISCOUNT = 0.4;

// ---------- crime ----------
export const CRIME = {
  robCooldown: 30 * MINUTE,
  robMinLevel: 3,
  minWallet: 100, // targets with less are not worth robbing
  stealMin: 0.1, // share of the target's wallet taken
  stealMax: 0.25,
  stealCap: (maxArea) => 3000 * maxArea,
  newbieProtection: 24 * HOUR, // new heroes can't be robbed
  victimProtection: 2 * HOUR, // after being robbed
  jailBase: 30 * MINUTE,
  jailPerWanted: 10 * MINUTE,
  jailMax: 3 * HOUR,
  finePct: 0.15, // of the robber's wallet on a failed robbery, at least fineMin
  fineMin: 50,
  bailPerMinute: 15, // × highest area
  wantedMax: 10,
  wantedDecay: 6 * HOUR, // one wanted level drops every 6 hours
  arrestCooldown: 30 * MINUTE,
  arrestReward: 150, // × wanted level × highest area of the officer
  bountyMin: 100,
};

// ---------- insurance ----------
export const INSURANCE = { pricePerDay: 250, maxDays: 30 }; // price × highest area

// ---------- loans ----------
export const LOAN = {
  perLevel: 500,
  max: 100000,
  interest: 0.1, // added when you borrow
  term: 3 * DAY,
  latePenalty: 0.1, // added once when the loan becomes overdue
};

// ---------- reward claims ----------
export const AIRDROP_COOLDOWN = 4 * HOUR;
export const MONTHLY_COOLDOWN = 30 * DAY;

// ---------- farming ----------
// grow in ms, yield [min, max].
export const SEEDS = {
  rice_seed: { crop: 'rice', grow: 30 * MINUTE, yield: [3, 5] },
  corn_seed: { crop: 'corn', grow: HOUR, yield: [3, 5] },
  tomato_seed: { crop: 'tomato', grow: 2 * HOUR, yield: [4, 6] },
  chili_seed: { crop: 'chili', grow: 4 * HOUR, yield: [4, 6] },
  melon_seed: { crop: 'watermelon', grow: 8 * HOUR, yield: [2, 4] },
  durian_seed: { crop: 'durian', grow: DAY, yield: [2, 3] },
};
export const FARM = {
  startPlots: 3,
  maxPlots: 8,
  plotCost: (plots) => 1500 * (plots - 2) ** 2, // price of the next plot when you own `plots`
  farmerSpeed: 0.75,
};

// ---------- ranch ----------
// Each animal makes one product every `every` ms while it is fed. Products pile up to `store` batches.
export const ANIMALS = {
  chicken: { name: 'Chicken', emoji: '🐔', price: 1000, product: 'egg', every: 2 * HOUR, feed: 10 },
  goat: { name: 'Goat', emoji: '🐐', price: 3000, product: 'goat_milk', every: 3 * HOUR, feed: 30 },
  sheep: { name: 'Sheep', emoji: '🐑', price: 5000, product: 'wool', every: 6 * HOUR, feed: 40 },
  cow: { name: 'Cow', emoji: '🐄', price: 8000, product: 'milk', every: 4 * HOUR, feed: 50 },
};
export const RANCH = { maxPerType: 10, store: 12, fedFor: DAY };

// ---------- stocks ----------
// Prices move every `tick` by a random walk that drifts back toward the base price.
export const STOCK_TICK = 30 * MINUTE;
export const STOCK_FEE = 0.01;
export const STOCKS = {
  KOPI: { name: 'Kopi Senja Corp', emoji: '☕', base: 100, vol: 0.03 },
  TANI: { name: 'Sawah Makmur Agro', emoji: '🌾', base: 50, vol: 0.025 },
  TECH: { name: 'Bytewave Tech', emoji: '💻', base: 500, vol: 0.05 },
  MINE: { name: 'Batu Mulia Mining', emoji: '⛏️', base: 250, vol: 0.04 },
  NAGA: { name: 'Naga Logistics', emoji: '🚚', base: 180, vol: 0.03 },
  SLIM: { name: 'Slime Industries', emoji: '🟢', base: 20, vol: 0.08 },
};

// ---------- family ----------
export const MARRIAGE = { proposalTime: HOUR, divorceCost: 2500, coupleBonus: 0.05, activeWindow: DAY };
// rent: coins a day (collected when you play), regen: faster HP regen.
export const HOUSES = {
  hut: { name: 'Bamboo Hut', emoji: '🛖', price: 5000, rent: 120, regen: 0.25 },
  house: { name: 'Family House', emoji: '🏠', price: 25000, rent: 600, regen: 0.5 },
  villa: { name: 'Villa', emoji: '🏡', price: 100000, rent: 2400, regen: 0.75 },
  mansion: { name: 'Mansion', emoji: '🏰', price: 400000, rent: 9000, regen: 1 },
};
export const HOUSE_RENT_MAX_DAYS = 7;
