import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGame } from '../src/game/engine.js';
import { MemoryStore, JsonStore } from '../src/game/storage.js';
import { maxHp, attack, bonus, addBuff, buffAmount, normalize } from '../src/game/player.js';
import { COOLDOWNS, DAY, MINUTE, GUILD, LOTTERY, MARKET, AREAS } from '../src/game/data.js';

function seeded(seed = 11) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function setup({ store = new MemoryStore() } = {}) {
  let t = 1_000_000_000_000;
  const clock = { now: () => t, advance: (ms) => (t += ms) };
  const game = createGame({ store, prefixes: ['!'], now: clock.now, rng: seeded() });
  const say = (text, userId = 'u1', mentions = []) => game.handle({ userId, userName: userId, text, mentions, chatId: 'g', isGroup: true });
  const hero = (id = 'u1') => {
    say('!start', id);
    return store.get(id);
  };
  return { store, clock, say, hero };
}

test('there are 7 areas, and old champions can now unlock area 6', () => {
  const { say, hero } = setup();
  assert.equal(AREAS.length, 7);
  const p = hero();
  Object.assign(p, { level: 60, maxArea: 5, area: 5, champion: true });
  p.hp = maxHp(p);
  assert.match(say('!dungeon').text, /New area unlocked.*Volcanic Depths/);
  assert.equal(p.maxArea, 6);
});

test('accessories: craft, equip, and their bonus counts', () => {
  const { say, hero } = setup();
  const p = hero();
  p.level = 20;
  Object.assign(p.inventory, { gem: 10, ore: 40 });
  const atk = attack(p);
  assert.match(say('!craft ruby ring').text, /crafted 💍 Ruby Ring/);
  assert.match(say('!equip ruby ring').text, /Equipped/);
  assert.equal(p.equipped.accessory, 'ruby_ring');
  assert.ok(attack(p) > atk);
  p.inventory.golden_fish = 1;
  say('!craft lucky charm');
  assert.equal(p.equipped.accessory, 'ruby_ring', 'a new accessory is not swapped in automatically');
  say('!equip lucky charm');
  assert.ok(bonus(p, 'luck') >= 0.25);
  assert.match(say('!profile').text, /Accessory: 🧿 Lucky Charm/);
  assert.match(say('!recipes').text, /Accessories/);
  assert.ok(p.achievements.includes('stylish'));
});

test('cooking makes food that heals and gives a buff', () => {
  const { say, hero, clock } = setup();
  const p = hero();
  assert.match(say('!cook').text, /COOKING/);
  assert.match(say('!cook fish stew').text, /Not enough ingredients/);
  Object.assign(p.inventory, { fish: 10, wood: 4 });
  assert.match(say('!cook fish stew 2').text, /cooked 🍲 2x Fish Stew/);
  assert.equal(p.inventory.fish, undefined);
  assert.equal(p.stats.cooked, 2);
  p.hp = 10;
  p.lastRegen = clock.now();
  const r = say('!use fish stew');
  assert.match(r.text, /ate a Fish Stew/);
  assert.ok(p.hp > 10);
  assert.match(r.text, /\+50% XP/);
  assert.equal(buffAmount(p, 'xp', clock.now()), 0.5);
  assert.match(say('!cd').text, /\+50% XP/);
  assert.match(say('!craft grilled fish').text, /Not enough ingredients/, 'craft sends food to cook');
});

test('buffs: same strength adds time, stronger replaces weaker, old saves are converted', () => {
  const p = normalize({ equipped: {}, inventory: {}, buffs: { luck: 5000 } });
  assert.deepEqual(p.buffs.luck, { until: 5000, amount: 1 });
  addBuff(p, 'xp', 0.5, 30, 0);
  addBuff(p, 'xp', 0.5, 30, 0);
  assert.equal(p.buffs.xp.until, 60 * MINUTE);
  addBuff(p, 'xp', 1, 10, 0);
  assert.equal(p.buffs.xp.amount, 1);
  addBuff(p, 'xp', 0.5, 120, 0);
  assert.equal(p.buffs.xp.amount, 1, 'a weaker buff does not replace a stronger one');
  assert.equal(p.buffs.xp.until, 120 * MINUTE);
});

test('guilds: create, join, deposit, upgrade, and the bonus applies', () => {
  const { say, hero, store } = setup();
  const a = hero('a');
  const b = hero('b');
  assert.match(say('!guild create Knights', 'a').text, /level 10/);
  a.level = 10;
  assert.match(say('!guild create Knights', 'a').text, /costs 5,000/);
  a.coins = GUILD.createCost + 100;
  a.achievements.push('guild'); // its coin reward would skew the sums
  assert.match(say('!guild create Knights', 'a').text, /founded \*Knights\*/);
  assert.equal(a.coins, 100);
  assert.match(say('!guild create knights', 'b').text, /level 10/);
  assert.match(say('!guild join knights', 'b').text, /Welcome to \*Knights\*/);
  const info = say('!guild', 'a').text;
  assert.match(info, /Members: 2\/10/);
  assert.match(info, /While you were away:[\s\S]*joined/);

  b.coins = 20000;
  assert.match(say('!guild deposit 15000', 'b').text, /deposited 💰 15,000/);
  assert.match(say('!guild upgrade', 'b').text, /Only the guild leader/);
  assert.match(say('!guild upgrade', 'a').text, /now level \*2\*/);
  assert.equal(store.world.guilds.knights.bank, 5000);

  // The guild bonus (+4% at level 2) shows up in rewards.
  const c = hero('c');
  const noQuests = { day: Math.floor(1_000_000_000_000 / DAY), list: [], bonusClaimed: true }; // so quest rewards don't skew the sums
  for (const p of [b, c]) Object.assign(p, { level: 1, coins: 0, maxArea: 1, quests: { ...noQuests } });
  say('!weekly', 'b');
  say('!weekly', 'c');
  assert.equal(b.coins, Math.round(500 * 1.04));
  assert.equal(c.coins, 500);

  assert.match(say('!guild list', 'c').text, /Knights\* · Lv 2/);
  assert.ok(b.achievements.includes('guild'));
});

test('guilds: leader leaving passes it on, kicking, and disbanding', () => {
  const { say, hero, store } = setup();
  const a = hero('a');
  const b = hero('b');
  const c = hero('c');
  Object.assign(a, { level: 10, coins: 6000 });
  say('!guild create Wolves', 'a');
  say('!guild join wolves', 'b');
  say('!guild join wolves', 'c');
  assert.match(say('!guild kick @c', 'b', ['c']).text, /Only the guild leader/);
  assert.match(say('!guild kick @c', 'a', ['c']).text, /removed/);
  assert.equal(c.guild, null);
  assert.match(say('!profile', 'c').text, /removed from \*Wolves\*/);
  assert.match(say('!guild leave', 'a').text, /left \*Wolves\*/);
  assert.equal(store.world.guilds.wolves.leader, 'b');
  assert.match(say('!guild leave', 'b').text, /disbanded/);
  assert.equal(store.world.guilds.wolves, undefined);
});

test('market: list, buy while the seller is away, fee, cancel', () => {
  const { say, hero } = setup();
  const s = hero('seller');
  const b = hero('buyer');
  s.inventory.gem = 5;
  assert.match(say('!market sell gem 3', 'seller').text, /Usage/);
  assert.match(say('!market sell gem 9 100', 'seller').text, /only have 5/);
  assert.match(say('!market sell gem 3 100', 'seller').text, /Listed! #1/);
  assert.equal(s.inventory.gem, 2);
  assert.match(say('!market', 'buyer').text, /#1 💎 3x Gem · 💰 100 each · by seller/);
  assert.match(say('!market buy 1', 'seller').text, /your own listing/);
  b.coins = 250;
  assert.match(say('!market buy 1', 'buyer').text, /costs 💰 300/);
  assert.match(say('!market buy 1 2', 'buyer').text, /bought 💎 2x Gem for 💰 200/);
  assert.equal(b.inventory.gem, 2);
  const earned = Math.floor(200 * (1 - MARKET.fee));
  const before = s.coins;
  const r = say('!inv', 'seller');
  assert.equal(s.coins, before + 300); // already paid at the sale; +300 is the Merchant achievement
  assert.match(r.text, new RegExp(`While you were away:[\\s\\S]*You got ${earned} coins`));
  assert.match(say('!market mine', 'seller').text, /1x Gem/);
  assert.match(say('!market cancel 1', 'seller').text, /returned/);
  assert.equal(s.inventory.gem, 3);
  assert.ok(s.achievements.includes('merchant'));
});

test('market listings expire and the items go back', () => {
  const { say, hero, clock } = setup();
  const s = hero('seller');
  s.inventory.wood = 10;
  say('!market sell wood 10 5', 'seller');
  clock.advance(MARKET.days * DAY + 1);
  assert.match(say('!market', 'seller').text, /Nothing for sale/);
  assert.equal(s.inventory.wood, 10);
});

test('lottery: tickets, the daily draw, and the winner is told', () => {
  const { say, hero, clock, store } = setup();
  const a = hero('a');
  a.coins = 1000;
  a.achievements.push('jackpot');
  assert.match(say('!lottery', 'a').text, /DAILY LOTTERY/);
  assert.match(say('!lottery buy 5', 'a').text, /bought 5 tickets for 💰 500/);
  assert.equal(store.world.lottery.pot, LOTTERY.seed + 450);
  const before = a.coins;
  clock.advance(DAY);
  const r = say('!profile', 'a');
  assert.match(r.text, /You won the lottery/);
  assert.equal(a.coins, before + LOTTERY.seed + 450);
  assert.equal(store.world.lottery.pot, LOTTERY.seed);
  assert.match(say('!lottery', 'a').text, /Last winner: \*a\*/);
});

test('hunts sometimes have random events', () => {
  const { say, hero, clock } = setup();
  const p = hero();
  p.level = 12;
  let seen = 0;
  for (let i = 0; i < 120; i++) {
    p.hp = maxHp(p);
    const r = say('!hunt');
    if (/Lucky find|lost chest|Healing spring|A trap|abandoned nest/.test(r.text)) seen++;
    clock.advance(COOLDOWNS.hunt);
  }
  assert.ok(seen > 0);
  assert.equal(p.stats.events, seen);
});

test('guilds, market and lottery are saved in a world file next to the players', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rpg-'));
  const file = path.join(dir, 'players.json');
  const { say, hero } = setup({ store: new JsonStore(file) });
  const a = hero('a');
  Object.assign(a, { level: 10, coins: 6000 });
  say('!guild create Savers', 'a');
  const reloaded = new JsonStore(file);
  assert.equal(reloaded.world.guilds.savers.name, 'Savers');
  assert.equal(reloaded.get('a').guild, 'savers');
  fs.rmSync(dir, { recursive: true });
});
