// Daily quests: 3 random tasks a day. Commands report what happened with track(event, amount).
import { DAY } from './data.js';

const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

export const QUEST_TYPES = {
  kill: { text: (n) => `Win ${n} fights (hunt or adventure)`, amount: (p, rng) => randInt(rng, 5, 10) },
  work: { text: (n) => `Chop, fish or mine ${n} times`, amount: (p, rng) => randInt(rng, 3, 5) },
  adventure: { text: () => 'Survive an adventure', amount: () => 1 },
  coins: { text: (n) => `Earn ${n.toLocaleString('en-US')} coins`, amount: (p) => 150 * p.maxArea },
  potion: { text: (n) => `Drink ${n} potions`, amount: () => 2 },
  open: { text: (n) => `Open ${n} chest${n > 1 ? 's' : ''}`, amount: (p, rng) => randInt(rng, 1, 2) },
  feed: { text: () => 'Feed your pet', amount: () => 1, eligible: (p) => p.pets.length > 0 },
  enhance: { text: () => 'Try to enhance your gear', amount: () => 1, eligible: (p) => p.equipped.weapon || p.equipped.armor },
  cook: { text: (n) => `Cook ${n} meal${n > 1 ? 's' : ''}`, amount: (p, rng) => randInt(rng, 1, 2) },
  // Life sim quests only show up for players who use those systems.
  shift: { text: (n) => `Work ${n} job shift${n > 1 ? 's' : ''}`, amount: (p, rng) => randInt(rng, 2, 3), eligible: (p) => Boolean(p.job) },
  harvest: { text: (n) => `Harvest ${n} crops`, amount: (p, rng) => randInt(rng, 6, 12), eligible: (p) => (p.stats?.harvested || 0) > 0 },
  collect: { text: (n) => `Collect ${n} ranch products`, amount: (p, rng) => randInt(rng, 5, 10), eligible: (p) => Object.values(p.ranch || {}).some((r) => r.count > 0) },
  rob: { text: () => 'Pull off a robbery', amount: () => 1, eligible: (p) => (p.stats?.robs || 0) > 0 },
};

export const QUESTS_PER_DAY = 3;
export const questReward = (p) => ({ coins: 60 * p.maxArea, xp: 15 * p.level });

const today = (now) => Math.floor(now / DAY);
export const nextReset = (now) => (today(now) + 1) * DAY;

/** Makes today's quests if the player doesn't have them yet. */
export function ensureQuests(p, now, rng) {
  const day = today(now);
  if (p.quests?.day === day) return p.quests;
  const pool = Object.entries(QUEST_TYPES).filter(([, q]) => !q.eligible || q.eligible(p)).map(([type]) => type);
  const list = [];
  while (list.length < QUESTS_PER_DAY && pool.length) {
    const type = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    list.push({ type, need: QUEST_TYPES[type].amount(p, rng), have: 0, done: false });
  }
  p.quests = { day, list, bonusClaimed: false };
  return p.quests;
}

export const questText = (q) => QUEST_TYPES[q.type].text(q.need);

/**
 * Records progress. Returns { completed: quests finished just now, allDone: whether the daily bonus is earned now }.
 */
export function trackQuest(p, event, amount, now, rng) {
  const quests = ensureQuests(p, now, rng);
  const completed = [];
  for (const q of quests.list) {
    if (q.done || q.type !== event) continue;
    q.have = Math.min(q.need, q.have + amount);
    if (q.have >= q.need) {
      q.done = true;
      completed.push(q);
    }
  }
  let allDone = false;
  if (completed.length && !quests.bonusClaimed && quests.list.every((q) => q.done)) {
    quests.bonusClaimed = true;
    allDone = true;
  }
  return { completed, allDone };
}
