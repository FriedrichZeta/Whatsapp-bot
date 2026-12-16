import { ITEMS, PLAYER_BASE, PER_LEVEL, MINUTE } from './data.js';

export function newPlayer(id, name, now) {
  return {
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
    stats: { kills: 0, deaths: 0, bosses: 0, duelsWon: 0 },
    createdAt: now,
  };
}

export const maxHp = (p) => PLAYER_BASE.hp + (p.level - 1) * PER_LEVEL.hp;
export const attack = (p) =>
  PLAYER_BASE.atk + (p.level - 1) * PER_LEVEL.atk + (p.equipped.weapon ? ITEMS[p.equipped.weapon].atk : 0);
export const defense = (p) =>
  PLAYER_BASE.def + (p.level - 1) * PER_LEVEL.def + (p.equipped.armor ? ITEMS[p.equipped.armor].def : 0);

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
