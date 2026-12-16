// Achievements: earned automatically, each gives coins and a title you can show on your profile.
import { PETS, ENHANCE } from './data.js';

const maxEnhance = (p) => Math.max(0, ...Object.values(p.enhance || {}));

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'First Blood', emoji: '🩸', desc: 'Win your first fight', coins: 50, check: (p) => p.stats.kills >= 1 },
  { id: 'hunter', name: 'Hunter', emoji: '🏹', desc: 'Win 100 fights', coins: 500, check: (p) => p.stats.kills >= 100 },
  { id: 'slayer', name: 'Slayer', emoji: '⚔️', desc: 'Win 1,000 fights', coins: 5000, check: (p) => p.stats.kills >= 1000 },
  { id: 'lv10', name: 'Adventurer', emoji: '🥉', desc: 'Reach level 10', coins: 300, check: (p) => p.level >= 10 || p.rebirths > 0 },
  { id: 'lv25', name: 'Veteran', emoji: '🥈', desc: 'Reach level 25', coins: 2000, check: (p) => p.level >= 25 || p.rebirths > 0 },
  { id: 'lv50', name: 'Legend', emoji: '🥇', desc: 'Reach level 50', coins: 10000, check: (p) => p.level >= 50 },
  { id: 'boss', name: 'Boss Breaker', emoji: '👑', desc: 'Beat a dungeon boss', coins: 300, check: (p) => p.stats.bosses >= 1 },
  { id: 'champion', name: 'Champion', emoji: '🏆', desc: 'Beat the final boss', coins: 5000, check: (p) => p.champion || p.rebirths > 0 },
  { id: 'reborn', name: 'Reborn', emoji: '🔁', desc: 'Rebirth once', coins: 3000, check: (p) => p.rebirths >= 1 },
  { id: 'duelist', name: 'Duelist', emoji: '🤺', desc: 'Win 10 duels', coins: 500, check: (p) => p.stats.duelsWon >= 10 },
  { id: 'rich', name: 'Tycoon', emoji: '💰', desc: 'Hold 10,000 coins at once', coins: 1000, check: (p) => p.coins >= 10000 },
  { id: 'pet', name: 'Pet Lover', emoji: '🐾', desc: 'Hatch a pet', coins: 200, check: (p) => p.pets.length >= 1 },
  { id: 'legendary_pet', name: 'Dragon Tamer', emoji: '🐉', desc: 'Own a legendary pet', coins: 3000, check: (p) => p.pets.some((x) => PETS[x.type].rarity === 'legendary') },
  { id: 'max_pet', name: 'Best Friends', emoji: '💞', desc: 'Get a pet to level 10', coins: 1500, check: (p) => p.pets.some((x) => x.level >= 10) },
  { id: 'smith', name: 'Smith', emoji: '🔨', desc: 'Enhance gear to +5', coins: 800, check: (p) => maxEnhance(p) >= 5 },
  { id: 'master_smith', name: 'Master Smith', emoji: '⚒️', desc: `Enhance gear to +${ENHANCE.max}`, coins: 5000, check: (p) => maxEnhance(p) >= ENHANCE.max },
  { id: 'quester', name: 'Quester', emoji: '📋', desc: 'Finish 10 daily quests', coins: 600, check: (p) => p.stats.quests >= 10 },
  { id: 'raider', name: 'Raider', emoji: '🐲', desc: 'Help defeat a raid boss', coins: 500, check: (p) => p.stats.raids >= 1 },
  { id: 'looter', name: 'Looter', emoji: '📦', desc: 'Open 25 chests', coins: 700, check: (p) => p.stats.boxes >= 25 },
  { id: 'sky', name: 'Sky Walker', emoji: '☁️', desc: 'Reach the Celestial Spire', coins: 8000, check: (p) => p.maxArea >= 7 },
  { id: 'guild', name: 'Comrade', emoji: '🏰', desc: 'Join a guild', coins: 300, check: (p) => Boolean(p.guild) },
  { id: 'merchant', name: 'Merchant', emoji: '🏪', desc: 'Sell something on the market', coins: 300, check: (p) => p.stats.marketSales >= 1 },
  { id: 'jackpot', name: 'Jackpot', emoji: '🎟️', desc: 'Win the lottery', coins: 500, check: (p) => p.stats.lotteryWins >= 1 },
  { id: 'chef', name: 'Chef', emoji: '👨‍🍳', desc: 'Cook 20 meals', coins: 600, check: (p) => p.stats.cooked >= 20 },
  { id: 'stylish', name: 'Stylish', emoji: '💍', desc: 'Wear an accessory', coins: 300, check: (p) => Boolean(p.equipped.accessory) },
  { id: 'explorer', name: 'Explorer', emoji: '🧭', desc: 'Run into 25 hunt events', coins: 500, check: (p) => p.stats.events >= 25 },
  { id: 'lucky', name: 'High Roller', emoji: '🎰', desc: 'Win 10 casino games', coins: 300, check: (p) => p.stats.gambleWins >= 10 },
  { id: 'saver', name: 'Saver', emoji: '🏦', desc: 'Keep 50,000 coins in the bank', coins: 1000, check: (p) => (p.bank?.balance || 0) >= 50000 },
  { id: 'worker', name: 'Hard Worker', emoji: '💼', desc: 'Reach job level 5', coins: 600, check: (p) => (p.job?.level || 0) >= 5 },
  { id: 'farmer', name: 'Green Thumb', emoji: '🧑‍🌾', desc: 'Harvest 100 crops', coins: 800, check: (p) => p.stats.harvested >= 100 },
  { id: 'rancher', name: 'Rancher', emoji: '🐄', desc: 'Collect 100 ranch products', coins: 800, check: (p) => p.stats.collected >= 100 },
  { id: 'trader', name: 'Trader', emoji: '📈', desc: 'Make 20 stock trades', coins: 600, check: (p) => p.stats.stockTrades >= 20 },
  { id: 'thief', name: 'Pickpocket', emoji: '🦹', desc: 'Rob 10 players', coins: 500, check: (p) => p.stats.robs >= 10 },
  { id: 'jailbird', name: 'Jailbird', emoji: '⛓️', desc: 'Go to jail', coins: 100, check: (p) => p.stats.jailed >= 1 },
  { id: 'sheriff', name: 'Sheriff', emoji: '👮', desc: 'Make 10 arrests', coins: 800, check: (p) => p.stats.arrests >= 10 },
  { id: 'married', name: 'Soulmate', emoji: '💞', desc: 'Get married', coins: 500, check: (p) => Boolean(p.partner) },
  { id: 'homeowner', name: 'Homeowner', emoji: '🏠', desc: 'Buy a house', coins: 500, check: (p) => Boolean(p.house) },
  { id: 'hunter_of_heads', name: 'Bounty Hunter', emoji: '🎯', desc: 'Claim a bounty', coins: 300, check: (p) => p.stats.bountiesClaimed >= 1 },
];

export const achievementById = (id) => ACHIEVEMENTS.find((a) => a.id === id) || null;

/** Finds a title by name, like "dragon tamer". */
export const findAchievement = (query) => {
  const q = query.toLowerCase().trim();
  return ACHIEVEMENTS.find((a) => a.name.toLowerCase() === q || a.id === q) || null;
};

/** Marks newly earned achievements and gives their coins. Returns them. */
export function checkAchievements(p) {
  const earned = [];
  for (const a of ACHIEVEMENTS) {
    if (p.achievements.includes(a.id) || !a.check(p)) continue;
    p.achievements.push(a.id);
    p.coins += a.coins;
    earned.push(a);
  }
  return earned;
}
