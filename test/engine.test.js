import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { maxHp, xpToNext } from '../src/game/player.js';
import { COOLDOWNS, AREAS } from '../src/game/data.js';
import { findItem } from '../src/game/format.js';

/** Deterministic random numbers so tests don't flake. */
function seeded(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function setup() {
  const store = new MemoryStore();
  let t = 1_000_000_000_000;
  const clock = { now: () => t, advance: (ms) => (t += ms) };
  const game = createGame({ store, prefixes: ['rpg ', '!'], now: clock.now, rng: seeded() });
  const say = (text, userId = 'u1', mentions = []) => game.handle({ userId, userName: userId, text, mentions });
  return { store, clock, say };
}

test('ignores normal chat and unknown commands', () => {
  const { say, store } = setup();
  assert.equal(say('hello there'), null);
  assert.equal(say('!notacommand'), null);
  assert.equal(say('rpg'), null);
  assert.equal(store.all().length, 0);
});

test('both prefixes work, case-insensitively, and create a player', () => {
  const { say, store } = setup();
  assert.match(say('RPG start').text, /Welcome, \*u1\*/);
  assert.match(say('!profile').text, /Level \*1\*/);
  assert.equal(store.all().length, 1);
});

test('any first command auto-creates the hero', () => {
  const { say } = setup();
  const r = say('!inv');
  assert.match(r.text, /A new hero has been created/);
  assert.match(r.text, /2x Potion/);
});

test('hunt has a cooldown and gives rewards', () => {
  const { say, store, clock } = setup();
  say('!start');
  const r = say('!hunt');
  assert.match(r.text, /appeared/);
  assert.match(say('!hunt').text, /You can hunt again in/);
  clock.advance(COOLDOWNS.hunt);
  assert.match(say('!hunt').text, /appeared/);
  assert.ok(store.get('u1').stats.kills >= 1);
});

test('work commands share one cooldown', () => {
  const { say, store } = setup();
  assert.match(say('!chop').text, /chopped/);
  assert.match(say('!mine').text, /You can work again/);
  assert.ok(store.get('u1').inventory.wood >= 1);
});

test('buy, sell and heal', () => {
  const { say, store } = setup();
  say('!start');
  const p = store.get('u1');
  p.coins = 100;
  assert.match(say('!buy potions 2').text, /Bought 🧪 2x Potion for 50 coins/);
  assert.equal(p.inventory.potion, 4);
  assert.match(say('!buy potion 99').text, /only have 50/);
  p.inventory.ore = 3;
  assert.match(say('!sell ore all').text, /Sold 🪨 3x Ore for 15 coins/);
  assert.equal(p.inventory.ore, undefined);
  assert.match(say('!heal').text, /already at full HP/);
  p.hp = 10;
  p.lastRegen = Date.now() * 2; // stop regen interfering
  assert.match(say('!heal').text, /recovered/);
  assert.equal(p.hp, maxHp(p));
});

test('crafting uses materials and auto-equips better gear', () => {
  const { say, store } = setup();
  say('!start');
  const p = store.get('u1');
  assert.match(say('!craft wooden sword').text, /Not enough materials/);
  p.inventory.wood = 15;
  assert.match(say('!craft wooden sword').text, /crafted .*equipped it/);
  assert.equal(p.equipped.weapon, 'wooden_sword');
  assert.equal(p.inventory.wood, 5);
  assert.match(say('!craft wooden sword').text, /already own/);
});

test('dungeon is locked by level, and winning unlocks the next area', () => {
  const { say, store } = setup();
  say('!start');
  const p = store.get('u1');
  assert.match(say('!dungeon').text, /Reach level \*5\*/);
  p.level = 30; // overpowered, so the win is certain
  p.hp = maxHp(p);
  assert.match(say('!dungeon').text, /New area unlocked/);
  assert.equal(p.maxArea, 2);
  assert.equal(p.area, 2);
  assert.match(say('!area 3').text, /locked/);
  assert.match(say('!area 1').text, /travel to/);
});

test('beating the last boss makes you champion', () => {
  const { say, store } = setup();
  say('!start');
  const p = store.get('u1');
  Object.assign(p, { level: 80, maxArea: AREAS.length, area: AREAS.length });
  p.hp = maxHp(p);
  assert.match(say('!dungeon').text, /Champion/);
  assert.equal(p.champion, true);
});

test('losing a hunt applies the death penalty', () => {
  const { say, store } = setup();
  say('!start');
  const p = store.get('u1');
  Object.assign(p, { area: 5, coins: 100, xp: 30 });
  const r = say('!hunt');
  assert.match(r.text, /was defeated/);
  assert.equal(p.coins, 90);
  assert.equal(p.xp, 0);
  assert.equal(p.hp, maxHp(p));
  assert.equal(p.stats.deaths, 1);
});

test('leveling up raises stats and refills HP', () => {
  const { say, store } = setup();
  say('!start');
  const p = store.get('u1');
  p.xp = xpToNext(1) - 1;
  p.hp = 50;
  say('!daily');
  assert.ok(p.level >= 2);
  assert.equal(p.hp, maxHp(p));
});

test('duel and give between players, using mentions', () => {
  const { say, store } = setup();
  say('!start', 'a');
  say('!start', 'b');
  assert.match(say('!duel', 'a').text, /Usage/);
  assert.match(say('!duel @ghost', 'a', ['ghost']).text, /not started/);
  const d = say('!duel @b', 'a', ['b']);
  assert.match(d.text, /wins after/);
  assert.deepEqual(d.mentions, ['b']);
  assert.match(say('!give @b 5', 'a', ['b']).text, /gave 💰 5 coins/);
  assert.equal(store.get('a').coins, 15);
  assert.equal(store.get('b').coins, 25);
  assert.match(say('!give @b 999', 'a', ['b']).text, /only have/);
});

test('leaderboard ranks by level', () => {
  const { say, store } = setup();
  say('!start', 'a');
  say('!start', 'b');
  store.get('b').level = 7;
  const r = say('!top', 'a');
  assert.ok(r.text.indexOf('*b*') < r.text.indexOf('*a*'));
  assert.match(r.text, /You are #2 of 2/);
});

test('HP regenerates over time', () => {
  const { say, store, clock } = setup();
  say('!start');
  const p = store.get('u1');
  p.hp = 10;
  p.lastRegen = clock.now();
  clock.advance(10 * 60 * 1000);
  say('!profile');
  assert.equal(p.hp, 30); // 2 HP/min at 100 max HP
});

test('item names are forgiving', () => {
  assert.equal(findItem('Iron Sword'), 'iron_sword');
  assert.equal(findItem('iron-sword'), 'iron_sword');
  assert.equal(findItem('potions'), 'potion');
  assert.equal(findItem('ores'), 'ore');
  assert.equal(findItem('gems'), 'gem');
  assert.equal(findItem('banana'), null);
});

test('every command in help actually exists', () => {
  const { say } = setup();
  const help = say('!help').text;
  const names = [...help.matchAll(/!(\w+)/g)].map((m) => m[1]);
  assert.ok(names.length > 15);
  for (const n of names) assert.notEqual(say(`!${n}`), null, `!${n} should be a command`);
});
