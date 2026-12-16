import {
  ITEMS, PLAYER_BASE, PER_LEVEL, MINUTE, CLASSES, PETS, REBIRTH, ENHANCE, HOUSES, FARM,
} from './data.js';

export function newPlayer(id, name, now) {
  return normalize({
    id,
    name: name || 'Adventurer',
    level: 1,
    xp: 0,
    hp: PLAYER_BASE.hp,
    coins: 20,
    area: 1,
    maxArea: 1,
    champion: false,
    inventory: { potion: 2 },
    equipped: { weapon: null, armor: null },
    cooldowns: {},
    lastRegen: now,
    createdAt: now,
  });
}

/** Fills in fields added by updates, so old saves keep working. */
export function normalize(p) {
  p.stats = {
    kills: 0, deaths: 0, bosses: 0, duelsWon: 0, quests: 0, raids: 0, boxes: 0, hatched: 0, gambleWins: 0,
    cooked: 0, marketSales: 0, lotteryWins: 0, events: 0,
    shifts: 0, robs: 0, robFails: 0, jailed: 0, arrests: 0, harvested: 0, collected: 0, stockTrades: 0, airdrops: 0,
    bountiesClaimed: 0, ...p.stats,
  };
  p.equipped.accessory ??= null;
  p.class ??= null;
  p.pets ??= [];
  p.activePet ??= null;
  p.enhance ??= {};
  p.achievements ??= [];
  p.title ??= null;
  p.rebirths ??= 0;
  p.buffs ??= {};
  for (const [stat, b] of Object.entries(p.buffs)) {
    if (typeof b === 'number') p.buffs[stat] = { until: b, amount: 1 }; // old format: a double-strength buff
  }
  p.inbox ??= [];
  p.guild ??= null;
  p.streak ??= { count: 0, last: 0 };
  p.quests ??= null;
  // life sim (bank, jobs, crime, farm, family...)
  p.bank ??= { balance: 0, level: 1, lastInterest: 0 };
  p.job ??= null; // { id, level, xp, since }
  p.crime ??= { wanted: 0, lastDecay: 0, sins: 0, jailUntil: 0, protectedUntil: 0 };
  p.insuranceUntil ??= 0;
  p.loan ??= null; // { owed, principal, takenAt, due, late }
  p.farm ??= { plots: Array(FARM.startPlots).fill(null) };
  p.ranch ??= {}; // type -> { count, last, fedUntil }
  p.stocks ??= {}; // code -> { shares, cost }
  p.partner ??= null;
  p.marriedAt ??= 0;
  p.house ??= null;
  p.lastRent ??= 0;
  p.lastActive ??= p.createdAt || 0;
  return p;
}

// ---------- bonuses ----------

export const activePet = (p) => (p.pets || []).find((x) => x.id === p.activePet) || null;

/** How much a pet boosts a stat (0.05 = +5%). */
export function petBonus(pet, stat) {
  const d = PETS[pet.type];
  const applies = d.stat === stat || (d.stat === 'all' && ['atk', 'def', 'hp'].includes(stat));
  return applies ? d.base + d.perLevel * (pet.level - 1) : 0;
}

const REBIRTH_STATS = ['atk', 'def', 'hp', 'xp', 'coins'];

/** Total bonus for a stat from class, pet and rebirths (0.25 = +25%). Buffs are separate (see rewardMult). */
export function bonus(p, stat) {
  let b = 0;
  if (p.class) b += CLASSES[p.class].bonus[stat] || 0;
  const pet = activePet(p);
  if (pet) b += petBonus(pet, stat);
  if (REBIRTH_STATS.includes(stat)) b += (p.rebirths || 0) * REBIRTH.bonus;
  const acc = p.equipped?.accessory;
  if (acc) b += ITEMS[acc].bonus?.[stat] || 0;
  return b;
}

/** How strong an active buff is (1 = +100%), or 0. */
export function buffAmount(p, stat, now) {
  const b = p.buffs?.[stat];
  if (!b) return 0;
  if (typeof b === 'number') return b > now ? 1 : 0;
  return b.until > now ? b.amount : 0;
}

/** Adds a timed buff. The same strength stacks its time; a stronger one replaces a weaker one. */
export function addBuff(p, stat, amount, minutes, now) {
  const current = buffAmount(p, stat, now);
  const ms = minutes * MINUTE;
  if (current && current === amount) p.buffs[stat].until += ms;
  else if (current > amount) p.buffs[stat].until = Math.max(p.buffs[stat].until, now + ms);
  else p.buffs[stat] = { until: now + ms, amount };
  return p.buffs[stat];
}

/** Multiplier for xp, coins or luck, including buffs from items and food. */
export const rewardMult = (p, stat, now) => 1 + bonus(p, stat) + buffAmount(p, stat, now);

/** A weapon or armor's stat, including its enhance level. */
export function itemStat(p, id) {
  const it = ITEMS[id];
  const base = it.atk || it.def || 0;
  const lvl = p.enhance?.[id] || 0;
  return base + Math.ceil(base * ENHANCE.statPerLevel * lvl);
}

export const maxHp = (p) => Math.round((PLAYER_BASE.hp + (p.level - 1) * PER_LEVEL.hp) * (1 + bonus(p, 'hp')));
export const attack = (p) => Math.round(
  (PLAYER_BASE.atk + (p.level - 1) * PER_LEVEL.atk + (p.equipped.weapon ? itemStat(p, p.equipped.weapon) : 0)) * (1 + bonus(p, 'atk')),
);
export const defense = (p) => Math.round(
  (PLAYER_BASE.def + (p.level - 1) * PER_LEVEL.def + (p.equipped.armor ? itemStat(p, p.equipped.armor) : 0)) * (1 + bonus(p, 'def')),
);

/** Everything the combat code needs about a player. */
export const fighter = (p, hp = p.hp) => ({
  hp, max: maxHp(p), atk: attack(p), def: defense(p), crit: bonus(p, 'crit'), lifesteal: bonus(p, 'lifesteal'),
});

export const xpToNext = (level) => Math.round(40 * level ** 1.5);

/** Adds XP and handles level-ups. Returns how many levels were gained. */
export function addXp(p, amount) {
  p.xp += amount;
  let gained = 0;
  while (p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level += 1;
    gained += 1;
  }
  if (gained) p.hp = maxHp(p);
  return gained;
}

/** Players slowly heal over time: 2% of max HP per minute. */
export function regen(p, now) {
  const max = maxHp(p);
  if (p.hp >= max) {
    p.hp = max; // a pet or class change can lower max HP
    p.lastRegen = now;
    return;
  }
  const houseBonus = p.house ? HOUSES[p.house]?.regen || 0 : 0;
  const perMinute = Math.max(1, Math.round(max * 0.02 * (1 + houseBonus)));
  const gain = Math.floor(((now - p.lastRegen) / MINUTE) * perMinute);
  if (gain > 0) {
    p.hp = Math.min(max, p.hp + gain);
    p.lastRegen = now;
  }
}

export const countOf = (p, id) => p.inventory[id] || 0;

export function addItem(p, id, n = 1) {
  p.inventory[id] = countOf(p, id) + n;
}

export function removeItem(p, id, n = 1) {
  const left = countOf(p, id) - n;
  if (left < 0) throw new Error(`not enough ${id}`);
  if (left === 0) delete p.inventory[id];
  else p.inventory[id] = left;
}

/** Death penalty: lose progress toward the next level and 10% of coins, then respawn at full HP. */
export function die(p) {
  const lostCoins = Math.floor(p.coins * 0.1);
  const lostXp = p.xp;
  p.coins -= lostCoins;
  p.xp = 0;
  p.hp = maxHp(p);
  p.stats.deaths += 1;
  return { lostCoins, lostXp };
}

/** Leaves a message the player sees the next time they use a command. */
export function notify(p, message) {
  normalize(p);
  p.inbox.push(message);
  if (p.inbox.length > 20) p.inbox.shift();
}
