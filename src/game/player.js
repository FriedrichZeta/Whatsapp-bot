import {
  ITEMS, PLAYER_BASE, PER_LEVEL, MINUTE, CLASSES, PETS, REBIRTH, ENHANCE,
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
  p.stats = { kills: 0, deaths: 0, bosses: 0, duelsWon: 0, quests: 0, raids: 0, boxes: 0, hatched: 0, gambleWins: 0, ...p.stats };
  p.class ??= null;
  p.pets ??= [];
  p.activePet ??= null;
  p.enhance ??= {};
  p.achievements ??= [];
  p.title ??= null;
  p.rebirths ??= 0;
  p.buffs ??= {};
  p.streak ??= { count: 0, last: 0 };
  p.quests ??= null;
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
  return b;
}

export const buffActive = (p, stat, now) => (p.buffs?.[stat] || 0) > now;

/** Multiplier for xp, coins or luck, including buff items (a buff doubles: +100%). */
export const rewardMult = (p, stat, now) => 1 + bonus(p, stat) + (buffActive(p, stat, now) ? 1 : 0);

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
  const perMinute = Math.max(1, Math.round(max * 0.02));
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
