import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { maxHp, die } from '../src/game/player.js';
import { ACHIEVEMENTS } from '../src/game/achievements.js';
import {
  DAY, HOUR, MINUTE, BANK, JOBS, JOB, CRIME, LOAN, SEEDS, ANIMALS, RANCH, STOCK_TICK, STOCK_FEE, MARRIAGE,
  AIRDROP_COOLDOWN, HOUSES, ITEMS,
} from '../src/game/data.js';
import { marketState } from '../src/game/commands/stocks.js';
import { coupleBonus } from '../src/game/commands/family.js';

function seeded(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const START = 1_000_000_000_000;

/** A game whose random numbers can be forced: push values into `forced` and they are used first. */
function setup({ store = new MemoryStore() } = {}) {
  let t = START;
  const clock = { now: () => t, advance: (ms) => (t += ms) };
  const base = seeded();
  const forced = [];
  const rng = () => (forced.length ? forced.shift() : base());
  const game = createGame({ store, prefixes: ['!'], now: clock.now, rng });
  const say = (text, userId = 'u1', mentions = []) => game.handle({ userId, userName: userId, text, mentions, chatId: 'g', isGroup: true });
  // Heroes already have every achievement, so achievement coins don't skew the sums.
  const hero = (id = 'u1', extra = {}) => {
    say('!start', id);
    const p = store.get(id);
    p.achievements = ACHIEVEMENTS.map((a) => a.id);
    Object.assign(p, extra);
    return p;
  };
  const noQuests = () => ({ day: Math.floor(t / DAY), list: [], bonusClaimed: true });
  return { store, clock, say, hero, forced, noQuests };
}

// ---------- bank ----------

test('bank: deposit, withdraw, capacity and upgrades', () => {
  const { say, hero } = setup();
  const p = hero('u1', { coins: 10000 });
  assert.match(say('!bank').text, /Balance: \*0\* \/ 5,000/);
  assert.match(say('!deposit').text, /Usage/);
  assert.match(say('!deposit 3k').text, /Deposited 💰 3,000/);
  assert.equal(p.coins, 7000);
  assert.equal(p.bank.balance, 3000);
  assert.match(say('!deposit 2500').text, /only has room for 2,000/);
  assert.match(say('!depo all').text, /Deposited 💰 2,000/);
  assert.match(say('!deposit 10').text, /bank is full/);
  assert.match(say('!withdraw 1500').text, /Withdrew 💰 1,500/);
  assert.match(say('!tarik 99999').text, /only have 3,500 coins in the bank/);
  assert.equal(p.coins, 6500);
  assert.match(say('!bankup').text, /level \*2\*/);
  assert.equal(p.coins, 6500 - BANK.upgradeCost(1));
  assert.match(say('!bank deposit all').text, /Deposited 💰 4,000/);
  assert.equal(p.bank.balance, 7500);
});

test('bank: daily interest is paid when you play, capped, and bank money survives death', () => {
  const { say, hero, clock } = setup();
  const p = hero('u1', { coins: 4000 });
  say('!deposit 2000');
  clock.advance(DAY);
  const r = say('!bank');
  assert.match(r.text, /paid 💰 30 interest/);
  assert.equal(p.bank.balance, 2030);
  assert.doesNotMatch(say('!bank').text, /interest\. Balance/, 'only once a day');
  // Three days away: three payments.
  clock.advance(3 * DAY);
  say('!profile');
  assert.ok(p.bank.balance > 2030 + 90);
  // A big balance hits the daily cap.
  p.bank.level = 10;
  p.bank.balance = 400000;
  clock.advance(DAY);
  say('!bank');
  assert.equal(p.bank.balance, 400000 + BANK.interestCap(10));
  p.coins = 1000;
  die(p);
  assert.equal(p.coins, 900);
  assert.equal(p.bank.balance, 400000 + BANK.interestCap(10));
});

// ---------- jobs ----------

test('jobs: apply, work shifts, get promoted, salary and resign', () => {
  const { say, hero, clock, forced } = setup();
  const p = hero();
  assert.match(say('!jobs').text, /JOB BOARD/);
  assert.match(say('!kerja').text, /need a job/);
  assert.match(say('!apply programmer').text, /needs level 20/);
  assert.match(say('!apply banana').text, /Usage/);
  assert.match(say('!apply driver').text, /hired as 🛵 \*Ojek Driver\*/);
  assert.equal(p.job.id, 'ojek');
  assert.match(say('!apply nelayan').text, /resign/);

  p.quests = { day: Math.floor(clock.now() / DAY), list: [], bonusClaimed: true };
  const before = p.coins;
  forced.push(0.5, 0); // pay roll (exactly base pay), job XP roll (8)
  const r = say('!kerja');
  assert.match(r.text, /worked a shift as Ojek Driver/);
  assert.equal(p.coins - before, JOBS.ojek.pay);
  assert.equal(p.job.xp, 8);
  assert.match(say('!shift').text, /work another shift again in/);

  // Promotion.
  p.job.xp = JOB.xpToNext(1) - 1;
  clock.advance(JOB.shiftCooldown);
  assert.match(say('!kerja').text, /Promotion!.*level 2/);
  assert.equal(p.job.level, 2);

  assert.match(say('!gajian').text, /at least 3 shifts/);
  clock.advance(JOB.shiftCooldown);
  say('!kerja');
  p.quests = { day: Math.floor(clock.now() / DAY), list: [], bonusClaimed: true };
  const c0 = p.coins;
  assert.match(say('!salary').text, /Payday!/);
  assert.equal(p.coins - c0, Math.round(JOBS.ojek.pay * (1 + JOB.levelBonus)) * JOB.salaryShifts);
  assert.match(say('!gajian').text, /again in/);

  assert.match(say('!resign').text, /resign confirm/);
  assert.match(say('!resign confirm').text, /quit your job/);
  assert.equal(p.job, null);
  assert.match(say('!apply ojek').text, /wait a bit/);
  clock.advance(JOB.switchCooldown);
  assert.match(say('!apply ojek').text, /hired/);
  assert.equal(p.job.level, 1);
});

test('job perks: fishers catch more, doctors buy cheaper potions, scavengers find things', () => {
  const { say, hero, forced } = setup();
  const p = hero('u1', { level: 15, coins: 1000 });
  say('!apply nelayan');
  forced.push(0); // 1 fish from the roll
  say('!fish');
  assert.equal(p.inventory.fish, 3);
  say('!resign');
  p.cooldowns.jobswitch = 0;
  say('!apply dokter');
  assert.match(say('!buy potion 2').text, /for 30 coins/);
  say('!resign');
  p.cooldowns.jobswitch = 0;
  say('!apply mulung');
  forced.push(0.5, 0, 0.5); // pay, item roll (gem), job xp
  assert.match(say('!kerja').text, /Found: 💎 1x Gem/);
});

// ---------- crime ----------

function robbers() {
  const s = setup();
  const a = s.hero('a', { level: 10, coins: 200 });
  const b = s.hero('b', { coins: 1000 });
  const c = s.hero('c', { level: 10 });
  s.clock.advance(CRIME.newbieProtection);
  return { ...s, a, b, c };
}

test('rob: success steals a share of the wallet and protects the victim for a while', () => {
  const { say, a, b, c, forced } = robbers();
  assert.match(say('!rob', 'a').text, /Usage/);
  forced.push(0, 0); // success, steal the minimum share (10%)
  const r = say('!rob @b', 'a', ['b']);
  assert.match(r.text, /Success! You snatched \*100\* coins/);
  assert.deepEqual(r.mentions, ['b']);
  assert.equal(a.coins, 300);
  assert.equal(b.coins, 900);
  assert.equal(a.crime.wanted, 1);
  assert.equal(a.stats.robs, 1);
  assert.match(say('!rob @b', 'a', ['b']).text, /try another robbery again in/);
  assert.match(say('!rob @b', 'c', ['b']).text, /robbed recently/);
  assert.match(say('!inv', 'b').text, /robbed you and ran off with 💰 100/);
  assert.match(say('!topdosa', 'b').text, /MOST WANTED[\s\S]*\*a\*/);
  assert.match(say('!wanted @a', 'b', ['a']).text, /Wanted level: ⭐/);
});

test('rob: failing means a fine, jail, and no money-making until bail or release', () => {
  const { say, a, b, clock, forced } = robbers();
  forced.push(0.99); // caught
  const r = say('!rob @b', 'a', ['b']);
  assert.match(r.text, /CAUGHT!/);
  assert.equal(a.coins, 150, 'fined the minimum of 50');
  assert.equal(b.coins, 1025, 'half the fine goes to the victim');
  assert.equal(a.crime.wanted, 2);
  assert.equal(a.stats.jailed, 1);
  const time = CRIME.jailBase + 2 * CRIME.jailPerWanted;
  assert.equal(a.crime.jailUntil, clock.now() + time);

  for (const cmd of ['!hunt', '!chop', '!kerja', '!coinflip 10', '!airdrop', '!harvest']) {
    assert.match(say(cmd, 'a').text, /You are in jail/, `${cmd} should be blocked`);
  }
  assert.match(say('!profile', 'a').text, /In jail/);
  assert.match(say('!bank', 'a').text, /bank account/, 'banking still works');
  assert.match(say('!jail', 'a').text, /Time left/);
  assert.match(say('!bail', 'a').text, /Bail is .* you have 150/);
  a.coins = 5000;
  const cost = Math.ceil(time / MINUTE) * CRIME.bailPerMinute * a.maxArea;
  assert.match(say('!bail', 'a').text, /You paid 💰 .* bail/);
  assert.equal(a.coins, 5000 - cost);
  assert.match(say('!hunt', 'a').text, /appeared/);

  // Jail also ends by itself.
  a.crime.jailUntil = clock.now() + 10 * MINUTE;
  assert.match(say('!chop', 'a').text, /in jail/);
  clock.advance(10 * MINUTE);
  assert.match(say('!chop', 'a').text, /chopped/);
});

test('rob: new players and insured players cannot be robbed; tiny wallets are not worth it', () => {
  const { say, hero, a, b } = robbers();
  hero('newbie', { coins: 5000 });
  assert.match(say('!rob @newbie', 'a', ['newbie']).text, /new player and protected/);
  b.coins = 5000;
  say('!insurance 2', 'b');
  assert.ok(b.insuranceUntil > 0);
  assert.match(say('!rob @b', 'a', ['b']).text, /insured/);
  assert.match(say('!insurance', 'b').text, /You are insured for/);
  b.insuranceUntil = 0;
  b.coins = 50;
  assert.match(say('!rob @b', 'a', ['b']).text, /Not worth it/);
  a.level = 1;
  b.coins = 5000;
  assert.match(say('!rob @b', 'a', ['b']).text, /level 3/);
});

test('wanted level fades over time and police can arrest wanted players', () => {
  const { say, a, b, clock, forced } = robbers();
  a.crime.wanted = 3;
  a.crime.lastDecay = clock.now();
  clock.advance(CRIME.wantedDecay);
  say('!profile', 'a');
  assert.equal(a.crime.wanted, 2);

  assert.match(say('!arrest @a', 'b', ['a']).text, /Only police/);
  b.level = 10;
  say('!apply polisi', 'b');
  assert.match(say('!arrest @c', 'b', ['c']).text, /not wanted/);
  b.coins = 0;
  a.coins = 1000;
  forced.push(0); // the arrest works
  const r = say('!arrest @a', 'b', ['a']);
  assert.match(r.text, /ARREST!/);
  assert.equal(a.crime.wanted, 0);
  assert.ok(a.crime.jailUntil > clock.now());
  assert.equal(a.coins, 900);
  assert.ok(b.coins >= CRIME.arrestReward * 2);
  assert.equal(b.stats.arrests, 1);
});

// ---------- loans ----------

test('loans: borrow within the limit, repay, and overdue loans are collected automatically', () => {
  const { say, hero, clock } = setup();
  const p = hero('u1', { coins: 0 });
  assert.match(say('!loan').text, /borrow up to 💰 \*500\*/);
  assert.match(say('!loan 1000').text, /limit is 💰 500/);
  p.level = 4;
  assert.match(say('!pinjam 1000').text, /borrowed 💰 \*1,000\*/);
  assert.equal(p.coins, 1000);
  assert.equal(p.loan.owed, 1000 * (1 + LOAN.interest));
  assert.match(say('!loan 10').text, /already owe/);
  assert.match(say('!repay 500').text, /Still owed: 💰 600/);
  assert.equal(p.coins, 500);

  p.coins = 100;
  p.bank.balance = 1000;
  p.bank.lastInterest = clock.now() + LOAN.term; // no interest in this test
  clock.advance(LOAN.term);
  const r = say('!profile');
  assert.match(r.text, /loan was overdue/);
  // 600 + 10% late fee = 660: 100 from the wallet, 560 from the bank.
  assert.equal(p.coins, 0);
  assert.equal(p.bank.balance, 440);
  assert.equal(p.loan, null);
  assert.match(say('!repay').text, /no loan/);
});

test('loans: an unpaid overdue loan keeps being taken from new coins', () => {
  const { say, hero, clock } = setup();
  const p = hero('u1', { coins: 0, level: 4 });
  say('!loan 1000');
  p.coins = 0;
  clock.advance(LOAN.term);
  assert.match(say('!bank').text, /overdue![\s\S]*still owe 💰 1,210/);
  p.coins = 300;
  say('!inv');
  assert.equal(p.coins, 0);
  assert.equal(p.loan.owed, 910);
  p.coins = 1000;
  assert.match(say('!repay all').text, /no loan[\s\S]*loan is now paid off/, 'auto-collect runs first and pays it off');
  assert.equal(p.coins, 90);
});

// ---------- farm & ranch ----------

test('farm: buy seeds, plant, wait, harvest and sell', () => {
  const { say, hero, clock } = setup();
  const p = hero('u1', { coins: 1000 });
  assert.match(say('!farm').text, /3\/8 plots/);
  assert.match(say('!plant corn').text, /no Corn Seeds/);
  assert.match(say('!buy corn seed 2').text, /Bought 🌱 2x Corn Seed for 40/);
  assert.match(say('!plant jagung all').text, /plots 1, 2\. Ready in \*1h\*/);
  assert.equal(p.inventory.corn_seed, undefined);
  assert.match(say('!harvest').text, /Nothing is ready yet/);
  assert.match(say('!farm').text, /⏳/);
  clock.advance(SEEDS.corn_seed.grow);
  assert.match(say('!farm').text, /ready!/);
  const r = say('!panen');
  assert.match(r.text, /Harvest!.*Corn/);
  assert.ok(p.inventory.corn >= 6 && p.inventory.corn <= 10);
  assert.equal(p.stats.harvested, p.inventory.corn);
  assert.ok(p.farm.plots.every((x) => x === null));
  const corn = p.inventory.corn;
  const coins = p.coins;
  say('!sell corn all');
  assert.equal(p.coins, coins + corn * ITEMS.corn.sell);
  // Plant into a chosen plot, and expand the farm.
  p.inventory.rice_seed = 1;
  assert.match(say('!plant rice 3').text, /plot 3/);
  assert.match(say('!plant rice 3').text, /no Rice Seeds/);
  p.coins = 5000;
  assert.match(say('!farm expand').text, /plot #4/);
  assert.equal(p.farm.plots.length, 4);
});

test('farm: farmers grow crops faster and harvest more', () => {
  const { say, hero, clock, forced } = setup();
  const p = hero();
  say('!apply petani');
  p.inventory.corn_seed = 1;
  say('!plant corn');
  clock.advance(SEEDS.corn_seed.grow * 0.75);
  forced.push(0); // lowest yield (3) + 1 farmer bonus
  say('!harvest');
  assert.equal(p.inventory.corn, 4);
});

test('ranch: animals make products over time while fed, and can be fed again', () => {
  const { say, hero, clock } = setup();
  const p = hero('u1', { coins: 3000 });
  assert.match(say('!collect').text, /no animals/);
  assert.match(say('!ranch buy chicken 2').text, /bought 2 Chickens/);
  assert.equal(p.coins, 3000 - 2 * ANIMALS.chicken.price);
  assert.match(say('!collect').text, /Nothing to collect/);
  clock.advance(2 * ANIMALS.chicken.every);
  assert.match(say('!collect').text, /collected 🥚 4x Egg/);
  assert.equal(p.inventory.egg, 4);
  // Left alone for two days: they only produce while fed (24h), and storage is limited.
  clock.advance(2 * DAY);
  assert.match(say('!ranch').text, /hungry/);
  say('!collect');
  assert.equal(p.inventory.egg, 4 + Math.min(RANCH.store * 2, 2 * ((RANCH.fedFor / ANIMALS.chicken.every) - 2)));
  // Feeding restarts production from now; hungry time makes nothing.
  p.coins = 100;
  assert.match(say('!feedanimals').text, /fed all your animals for 💰 20/);
  assert.equal(p.coins, 80);
  assert.match(say('!collect').text, /Nothing to collect/);
  clock.advance(ANIMALS.chicken.every);
  say('!collect');
  assert.equal(p.stats.collected, p.inventory.egg);
});

// ---------- stocks ----------

test('stocks: shared prices move over time; buy and sell with a fee', () => {
  const { say, hero, clock, store } = setup();
  const p = hero('u1', { coins: 5000 });
  assert.match(say('!stocks').text, /STOCK MARKET[\s\S]*KOPI/);
  assert.match(say('!buystock XXX 1').text, /Usage/);
  assert.match(say('!buystock kopi 10').text, /Bought \*10\* ☕ KOPI at 100\.00 for 💰 1,010/);
  assert.equal(p.coins, 3990);
  assert.equal(p.stocks.KOPI.shares, 10);
  assert.match(say('!portfolio').text, /KOPI\* · 10 shares/);
  assert.match(say('!sellstock kopi 11').text, /only own 10/);

  clock.advance(20 * STOCK_TICK);
  const price = marketState(store, clock.now()).prices.KOPI;
  assert.notEqual(price, 100);
  // Every store computes the same prices for the same time.
  const other = new MemoryStore();
  marketState(other, START);
  assert.equal(marketState(other, clock.now()).prices.KOPI, price);

  const r = say('!sellstock kopi all');
  assert.match(r.text, /Sold \*10\* KOPI/);
  assert.equal(p.coins, 3990 + Math.floor(price * 10 * (1 - STOCK_FEE)));
  assert.equal(p.stocks.KOPI, undefined);
  assert.equal(p.stats.stockTrades, 2);
  assert.match(say('!top net').text, /NET WORTH/);
});

// ---------- family ----------

test('marriage: propose with a ring, accept, couple bonus, divorce', () => {
  const { say, hero, store, clock } = setup();
  const a = hero('a', { coins: 10000 });
  const b = hero('b');
  assert.match(say('!marry @b', 'a', ['b']).text, /need a 💍 Wedding Ring/);
  say('!buy wedding ring', 'a');
  assert.match(say('!marry @b', 'a', ['b']).text, /proposes to \*b\*/);
  assert.match(say('!partner', 'b').text, /proposed to you/);
  assert.match(say('!accept', 'b').text, /said YES/);
  assert.equal(a.partner, 'b');
  assert.equal(b.partner, 'a');
  assert.equal(a.inventory.wedding_ring, undefined);
  assert.match(say('!partner', 'a').text, /Couple bonus active/);
  assert.equal(coupleBonus(store, a, clock.now()), MARRIAGE.coupleBonus);
  assert.match(say('!profile', 'a').text, /Partner: \*b\*/);
  // The bonus needs both of you to be playing.
  clock.advance(2 * DAY);
  assert.equal(coupleBonus(store, a, clock.now()), 0);
  // Divorce.
  assert.match(say('!cerai', 'a').text, /divorce confirm/);
  assert.match(say('!divorce confirm', 'a').text, /divorced/);
  assert.equal(a.partner, null);
  assert.equal(b.partner, null);
  assert.equal(a.coins, 10000 - ITEMS.wedding_ring.buy - MARRIAGE.divorceCost);
});

test('marriage: proposals can be declined and expire', () => {
  const { say, hero, clock } = setup();
  const a = hero('a');
  hero('b');
  a.inventory.wedding_ring = 1;
  say('!marry @b', 'a', ['b']);
  assert.match(say('!decline', 'b').text, /declined/);
  assert.match(say('!accept', 'b').text, /Nobody has proposed/);
  say('!marry @b', 'a', ['b']);
  clock.advance(MARRIAGE.proposalTime + 1);
  assert.match(say('!terima', 'b').text, /expired/);
  assert.equal(a.inventory.wedding_ring, 1);
});

test('houses pay daily rent and speed up HP regen', () => {
  const { say, hero, clock } = setup();
  const p = hero('u1', { coins: 6000 });
  assert.match(say('!house buy hut').text, /Bamboo Hut/);
  assert.equal(p.coins, 1000);
  clock.advance(2 * DAY);
  assert.match(say('!rumah').text, /earned 💰 240 rent/);
  assert.equal(p.coins, 1000 + 2 * HOUSES.hut.rent);
  p.hp = 10;
  p.lastRegen = clock.now();
  clock.advance(10 * MINUTE);
  say('!profile');
  assert.equal(p.hp, Math.min(maxHp(p), 10 + 10 * Math.round(maxHp(p) * 0.02 * (1 + HOUSES.hut.regen))));
  assert.match(say('!house buy hut').text, /already live/);
});

// ---------- claims ----------

test('airdrop has a cooldown; monthly reward', () => {
  const { say, hero, clock } = setup();
  const p = hero();
  assert.match(say('!airdrop').text, /Airdrop!/);
  assert.match(say('!airdrop').text, /again in/);
  clock.advance(AIRDROP_COOLDOWN);
  assert.match(say('!airdrop').text, /Airdrop!/);
  assert.equal(p.stats.airdrops, 2);
  assert.match(say('!monthly').text, /Monthly reward!/);
  assert.match(say('!bulanan').text, /again in/);
  assert.equal(p.inventory.epic_box, 1);
});

test('bounties: placed on a player and collected by whoever robs or out-duels them', () => {
  const { say, a, b, c, forced, store } = robbers();
  a.coins = 1000;
  assert.match(say('!bounty @b 50', 'a', ['b']).text, /smallest bounty/);
  assert.match(say('!bounty @b 500', 'a', ['b']).text, /Total bounty: \*500\*/);
  assert.equal(a.coins, 500);
  assert.match(say('!bounties', 'c').text, /\*b\* · 💰 500/);
  forced.push(0, 0);
  const r = say('!rob @b', 'c', ['b']);
  assert.match(r.text, /Bounty claimed!.*💰 500/);
  assert.equal(c.coins, 20 + 100 + 500);
  assert.deepEqual(store.world.bounties, {});

  // Duels: the winner collects.
  say('!bounty @b 200', 'a', ['b']);
  c.level = 60;
  const d = say('!duel @b', 'c', ['b']);
  assert.match(d.text, /\*c\* wins[\s\S]*Bounty claimed/);
  assert.equal(c.stats.bountiesClaimed, 2);
});

test('redeem codes: valid, used twice, max uses, expired, unknown', () => {
  const { say, hero, store, clock } = setup();
  const a = hero('a', { coins: 0 });
  const b = hero('b', { coins: 0 });
  store.world.redeemCodes = {
    WELCOME: { coins: 500, xp: 10, items: { potion: 3, not_an_item: 2 }, uses: 0, usedBy: [], expires: 0 },
    ONCE: { coins: 100, uses: 1, usedBy: [], expires: 0 },
    OLD: { coins: 100, uses: 0, usedBy: [], expires: clock.now() - 1 },
  };
  assert.match(say('!redeem', 'a').text, /Usage/);
  const r = say('!redeem welcome', 'a');
  assert.match(r.text, /redeemed![\s\S]*500 coins[\s\S]*10 XP[\s\S]*3x Potion/);
  assert.equal(a.coins, 500);
  assert.equal(a.inventory.potion, 5);
  assert.deepEqual(store.world.redeemCodes.WELCOME.usedBy, ['a']);
  assert.match(say('!redeem WELCOME', 'a').text, /already used/);
  assert.match(say('!redeem ONCE', 'a').text, /redeemed/);
  assert.match(say('!redeem ONCE', 'b').text, /used up/);
  assert.match(say('!redeem OLD', 'b').text, /expired/);
  assert.match(say('!redeem NOPE', 'b').text, /does not exist/);
  assert.equal(b.coins, 0);
});

// ---------- integration ----------

test('old saves get the life fields, and the profile shows them', () => {
  const { store, say } = setup();
  store.set({
    id: 'old', name: 'Oldie', level: 3, xp: 0, hp: 50, coins: 10, area: 1, maxArea: 1, champion: false,
    inventory: { potion: 1 }, equipped: { weapon: null, armor: null }, cooldowns: {}, lastRegen: 0,
    stats: { kills: 2, deaths: 0, bosses: 0, duelsWon: 0 }, createdAt: 0,
  });
  const r = say('!profile', 'old');
  assert.match(r.text, /Bank \*0\*\/5,000/);
  assert.match(r.text, /Job: none/);
  const p = store.get('old');
  assert.equal(p.bank.balance, 0);
  assert.equal(p.farm.plots.length, 3);
  assert.equal(p.crime.wanted, 0);
});

test('life quests show up once you use those systems', () => {
  const { say, hero } = setup();
  const p = hero();
  say('!apply ojek');
  p.quests = null;
  say('!quests');
  // With a job, shift quests are possible; over several days one should appear.
  let seen = false;
  for (let i = 0; i < 20 && !seen; i++) {
    p.quests = null;
    say('!quests');
    seen = p.quests.list.some((q) => q.type === 'shift');
  }
  assert.ok(seen);
});

test('top bank and the life help section', () => {
  const { say, hero } = setup();
  hero('a').bank.balance = 10;
  hero('b').bank.balance = 900;
  const r = say('!top bank', 'a');
  assert.match(r.text, /BIGGEST SAVERS/);
  assert.ok(r.text.indexOf('*b*') < r.text.indexOf('*a*'));
  assert.match(say('!help').text, /\*Life\*[\s\S]*!bank[\s\S]*\*Crime\*[\s\S]*!rob/);
  assert.match(say('!cd', 'a').text, /Airdrop/);
  assert.match(say('!seeds').text, /Durian/);
  assert.equal(HOUR, 60 * MINUTE);
});
