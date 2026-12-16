import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { maxHp, attack, defense, xpToNext } from '../src/game/player.js';
import { COOLDOWNS, DAY, HOUR, MINUTE, RAID_BOSSES, ENHANCE } from '../src/game/data.js';
import { QUESTS_PER_DAY } from '../src/game/quests.js';

function seeded(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function setup({ rng = seeded() } = {}) {
  const store = new MemoryStore();
  let t = 1_000_000_000_000;
  const clock = { now: () => t, advance: (ms) => (t += ms) };
  const game = createGame({ store, prefixes: ['!'], now: clock.now, rng });
  const say = (text, userId = 'u1', { mentions = [], chatId = 'group', isGroup = true } = {}) =>
    game.handle({ userId, userName: userId, text, mentions, chatId, isGroup });
  const hero = (id = 'u1') => {
    say('!start', id);
    return store.get(id);
  };
  return { store, clock, say, hero };
}

test('old saves without the new fields still work', () => {
  const { store, say } = setup();
  store.set({
    id: 'old', name: 'Oldie', level: 3, xp: 0, hp: 50, coins: 10, area: 1, maxArea: 1, champion: false,
    inventory: { potion: 1 }, equipped: { weapon: null, armor: null }, cooldowns: {}, lastRegen: 0,
    stats: { kills: 2, deaths: 0, bosses: 0, duelsWon: 0 }, createdAt: 0,
  });
  const r = say('!profile', 'old');
  assert.match(r.text, /Level \*3\*/);
  const p = store.get('old');
  assert.deepEqual(p.pets, []);
  assert.equal(p.stats.quests, 0);
  assert.equal(p.stats.kills, 2);
});

test('classes unlock at level 5, change stats, and cost coins to switch', () => {
  const { say, hero } = setup();
  const p = hero();
  assert.match(say('!class mage').text, /level 5/);
  p.level = 5;
  const atkBefore = attack(p);
  assert.match(say('!class mage').text, /now a \*Mage\*/);
  assert.ok(attack(p) > atkBefore);
  assert.match(say('!class warrior').text, /costs 2,000/);
  p.coins = 2500;
  const hpBefore = maxHp(p);
  assert.match(say('!class warrior').text, /Warrior\* for 💰 2,000/);
  assert.equal(p.coins, 500);
  assert.ok(maxHp(p) > hpBefore);
  assert.match(say('!class').text, /✅ _\(yours\)_/);
});

test('hatch a pet, make it active, feed it to level up', () => {
  const { say, hero } = setup();
  const p = hero();
  assert.match(say('!hatch').text, /no pet eggs/);
  p.inventory.pet_egg = 2;
  assert.match(say('!hatch').text, /hatched/);
  assert.equal(p.pets.length, 1);
  assert.equal(p.activePet, p.pets[0].id);
  say('!hatch');
  assert.match(say('!pet 2').text, /now your active pet/);
  assert.equal(p.activePet, p.pets[1].id);

  p.inventory.fish = 10;
  const r = say('!feed 10');
  assert.match(r.text, /grew to level/);
  assert.ok(p.pets[1].level >= 3);
  assert.equal(p.inventory.fish, undefined);
  assert.match(say('!pets').text, /YOUR PETS\* \(2\/6\)/);
  assert.match(say('!pet name 1 Rex').text, /called \*Rex\*/);
  assert.match(say('!pet release 1').text, /can't be undone/);
  assert.match(say('!pet release 1 confirm').text, /released \*Rex\*/);
  assert.equal(p.pets.length, 1);
});

test('a dragon pet boosts attack, defense and HP', () => {
  const { hero } = setup();
  const p = hero();
  const before = [attack(p), defense(p), maxHp(p)];
  p.level = 20;
  const leveled = [attack(p), defense(p), maxHp(p)];
  p.pets = [{ id: 1, type: 'dragon', name: 'Smaug', level: 10, xp: 0 }];
  p.activePet = 1;
  assert.ok(attack(p) > leveled[0] && defense(p) > leveled[1] && maxHp(p) > leveled[2]);
  assert.ok(leveled[0] > before[0]);
});

test('daily quests: three a day, progress, rewards and the all-done chest', () => {
  const { say, hero, clock } = setup();
  const p = hero();
  assert.match(say('!quests').text, /DAILY QUESTS/);
  assert.equal(p.quests.list.length, QUESTS_PER_DAY);
  // Make the quests predictable.
  p.quests.list = [
    { type: 'work', need: 1, have: 0, done: false },
    { type: 'potion', need: 1, have: 0, done: false },
    { type: 'kill', need: 99, have: 0, done: false },
  ];
  const coins = p.coins;
  const w = say('!chop');
  assert.match(w.text, /Quest complete/);
  assert.ok(p.coins > coins);
  p.hp = 10;
  p.lastRegen = clock.now();
  say('!heal');
  p.quests.list[2].need = p.quests.list[2].have + 1;
  p.hp = maxHp(p);
  clock.advance(COOLDOWNS.hunt);
  const h = say('!hunt');
  if (/won in/.test(h.text)) {
    assert.match(h.text, /All daily quests done/);
    assert.equal(p.inventory.rare_box >= 1, true);
  }
  clock.advance(DAY);
  say('!quests');
  assert.ok(p.quests.list.every((q) => !q.done), 'new day, new quests');
});

test('chests give coins and loot', () => {
  const { say, hero } = setup();
  const p = hero();
  assert.match(say('!open').text, /no chests/);
  p.inventory.common_box = 3;
  p.inventory.epic_box = 1;
  assert.match(say('!open').text, /Your chests/);
  const coins = p.coins;
  const r = say('!open common all');
  assert.match(r.text, /opened \*3\* Common Chests/);
  assert.ok(p.coins > coins);
  assert.equal(p.inventory.common_box, undefined);
  assert.equal(p.stats.boxes, 3);
  assert.match(say('!use epic chest').text, /Epic Chest/);
  assert.ok(p.inventory.gem >= 1, 'epic chests always have a gem');
});

test('enhance gear: costs coins and ore, raises the stat, and is capped', () => {
  const { say, hero } = setup();
  const p = hero();
  assert.match(say('!enhance').text, /No weapon equipped/);
  p.inventory.iron_sword = 1;
  p.equipped.weapon = 'iron_sword';
  assert.match(say('!enhance weapon').text, /You need/);
  p.coins = 1_000_000;
  p.inventory.ore = 1000;
  const atk = attack(p);
  assert.match(say('!enhance weapon').text, /Success/); // +1 always works
  assert.equal(p.enhance.iron_sword, 1);
  assert.ok(attack(p) > atk);
  assert.match(say('!inv').text, /Iron Sword \*\+1\*/);
  for (let i = 0; i < 200 && p.enhance.iron_sword < ENHANCE.max; i++) say('!enhance weapon');
  assert.equal(p.enhance.iron_sword, ENHANCE.max);
  assert.match(say('!enhance weapon').text, /maximum/);
  assert.ok(p.achievements.includes('master_smith'));
});

test('rebirth needs Champion, resets progress, and gives a permanent bonus', () => {
  const { say, hero } = setup();
  const p = hero();
  assert.match(say('!rebirth').text, /Needs: beat the final boss/);
  Object.assign(p, { champion: true, level: 30, coins: 10000, maxArea: 5, area: 5, class: 'mage' });
  p.inventory.iron_sword = 1;
  p.equipped.weapon = 'iron_sword';
  p.pets = [{ id: 1, type: 'dog', name: 'Dog', level: 1, xp: 0 }];
  assert.match(say('!rebirth').text, /rebirth confirm/);
  const coinsBefore = p.coins; // includes achievement coins from the line above
  assert.match(say('!rebirth confirm').text, /reborn/);
  assert.equal(p.level, 1);
  assert.equal(p.maxArea, 1);
  assert.equal(p.coins, 20 + Math.floor(coinsBefore * 0.1) + 3000); // + the "Reborn" achievement
  assert.equal(p.equipped.weapon, null);
  assert.equal(p.pets.length, 1);
  assert.equal(p.class, 'mage');
  assert.equal(p.rebirths, 1);
  assert.ok(p.achievements.includes('reborn'));
  assert.match(say('!profile').text, /Rebirth ⭐ \(\+10%\)/);
});

test('XP scroll doubles XP for a while', () => {
  const { say, hero, store, clock } = setup();
  const p = hero();
  p.inventory.xp_scroll = 1;
  assert.match(say('!use xp scroll').text, /30m/);
  assert.match(say('!cd').text, /\+100% XP/);
  const plain = hero('u2');
  plain.level = p.level;
  p.xp = 0;
  plain.xp = 0;
  say('!daily');
  say('!daily', 'u2');
  assert.equal(store.get('u1').xp, 2 * store.get('u2').xp);
  clock.advance(31 * MINUTE);
  assert.doesNotMatch(say('!cd').text, /\+100% XP/);
});

test('achievements are awarded once, and can be shown as a title', () => {
  const { say, hero, clock } = setup();
  const p = hero();
  assert.match(say('!title Hunter').text, /haven't earned/);
  let r;
  for (let i = 0; i < 20; i++) {
    r = say('!hunt');
    if (p.stats.kills >= 1) break;
    clock.advance(COOLDOWNS.hunt);
  }
  assert.match(r.text, /Achievement unlocked:.*First Blood/);
  assert.equal(p.achievements.filter((a) => a === 'first_blood').length, 1);
  assert.match(say('!title first blood').text, /now 🩸 \*First Blood\*/);
  assert.match(say('!profile').text, /First Blood/);
  assert.match(say('!achievements').text, /✅ 🩸/);
});

test('raids: group only, shared fight, rewards for everyone who helped', () => {
  const { say, hero, store, clock } = setup();
  const a = hero('a');
  const b = hero('b');
  for (const p of [a, b]) {
    Object.assign(p, { level: 40, maxArea: 1 });
    p.hp = maxHp(p);
  }
  assert.match(say('!raid', 'a', { isGroup: false, chatId: 'a' }).text, /group chats/);
  assert.match(say('!attack', 'a').text, /no raid boss/);
  const start = say('!raid', 'a');
  assert.match(start.text, new RegExp(RAID_BOSSES[0].name));
  assert.match(say('!raid', 'b').text, /RAID BOSS/);

  let last;
  for (let i = 0; i < 100; i++) {
    for (const id of ['a', 'b']) {
      store.get(id).hp = maxHp(store.get(id));
      last = say('!attack', id);
      if (/HAS FALLEN/.test(last.text)) break;
    }
    if (/HAS FALLEN/.test(last.text)) break;
    assert.match(say('!attack', 'a').text, /again in/);
    clock.advance(COOLDOWNS.raidAttack);
  }
  assert.match(last.text, /HAS FALLEN/);
  assert.equal(a.stats.raids, 1);
  assert.equal(b.stats.raids, 1);
  assert.equal((a.inventory.epic_box || 0) + (b.inventory.epic_box || 0), 1);
  assert.equal((a.inventory.rare_box || 0) + (b.inventory.rare_box || 0), 1);
  assert.match(say('!raid', 'a').text, /next raid boss can be called/);
});

test('a raid nobody finishes runs away', () => {
  const { say, hero, clock } = setup();
  const a = hero('a');
  a.level = 10;
  say('!raid', 'a');
  clock.advance(COOLDOWNS.raidLength + 1);
  assert.match(say('!attack', 'a').text, /got away/);
  clock.advance(HOUR);
  assert.match(say('!raid', 'a').text, /called a raid boss/);
});

test('casino: bets are checked and coins move correctly', () => {
  const { say, hero } = setup();
  const p = hero();
  p.coins = 1000;
  p.achievements.push('lucky'); // so its coin reward doesn't skew the sums
  assert.match(say('!coinflip').text, /Usage/);
  assert.match(say('!coinflip 5').text, /minimum/);
  assert.match(say('!slots 5000').text, /only have/);
  for (let i = 0; i < 30; i++) {
    const before = p.coins;
    if (before < 10) break;
    const r = say('!coinflip 10 tails');
    assert.equal(Math.abs(p.coins - before), 10);
    assert.match(r.text, /tails/);
  }
  for (let i = 0; i < 30 && p.coins >= 10; i++) {
    const before = p.coins;
    const r = say('!slots 10');
    const won = r.text.match(/win 💰 ([\d,]+)/);
    assert.equal(p.coins, before - 10 + (won ? Number(won[1].replace(/,/g, '')) : 0));
  }
});

test('slots pay back a bit under 100% over many spins', () => {
  const { say, hero } = setup({ rng: Math.random });
  const p = hero();
  p.coins = 10_000_000;
  for (let i = 0; i < 4000; i++) say('!slots 100');
  const rtp = (p.coins - 10_000_000 + 400_000) / 400_000;
  assert.ok(rtp > 0.85 && rtp < 1.1, `return ${rtp}`);
});

test('give items to another player', () => {
  const { say, hero } = setup();
  const a = hero('a');
  const b = hero('b');
  a.inventory.wood = 10;
  assert.match(say('!give @b 4 wood', 'a', { mentions: ['b'] }).text, /gave 🪵 4x Wood/);
  assert.equal(a.inventory.wood, 6);
  assert.equal(b.inventory.wood, 4);
  a.inventory.iron_sword = 1;
  a.equipped.weapon = 'iron_sword';
  assert.match(say('!give @b 1 iron sword', 'a', { mentions: ['b'] }).text, /the one you wear stays/);
});

test('daily streak grows, resets after a gap, and pays a chest every 7 days', () => {
  const { say, hero, clock } = setup();
  const p = hero();
  for (let day = 1; day <= 7; day++) {
    const r = say('!daily');
    assert.match(r.text, new RegExp(`Streak: \\*${day}\\*`));
    clock.advance(COOLDOWNS.daily);
  }
  assert.equal(p.inventory.rare_box, 1);
  clock.advance(3 * DAY);
  assert.match(say('!daily').text, /Streak: \*1\*/);
});

test('leaderboards by coins and kills', () => {
  const { say, hero } = setup();
  hero('a').coins = 5;
  hero('b').coins = 900;
  const r = say('!top coins', 'a');
  assert.match(r.text, /RICHEST/);
  assert.ok(r.text.indexOf('*b*') < r.text.indexOf('*a*'));
  assert.match(say('!top kills', 'a').text, /MONSTER SLAYERS/);
});

test('class bonuses work in combat: rogues land critical hits', () => {
  const { say, hero, clock } = setup();
  const p = hero();
  Object.assign(p, { level: 15, class: 'rogue' });
  let crits = 0;
  for (let i = 0; i < 30; i++) {
    p.hp = maxHp(p);
    if (/critical hit/.test(say('!hunt').text)) crits++;
    clock.advance(COOLDOWNS.hunt);
  }
  assert.ok(crits > 0);
  assert.ok(xpToNext(1) > 0);
});
