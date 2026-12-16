import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, GROUP } from './helpers/harness.js';
import funRates, { twoNames } from '../src/plugins/fun-rates.js';
import funAsk from '../src/plugins/fun-ask.js';
import funTod from '../src/plugins/fun-tod.js';
import funWords from '../src/plugins/fun-words.js';
import funRandom, { splitChoices, findSign } from '../src/plugins/fun-random.js';
import { TRUTHS, DARES, WYR } from '../src/plugins/data/fun-tod.js';
import { QUOTES, PANTUN, JOKES, FACTS, GOMBAL, ROASTS, BUCIN } from '../src/plugins/data/fun-words.js';
import { KHODAM, TRAITS } from '../src/plugins/data/fun-misc.js';
import { seeded, bar, hash } from '../src/plugins/lib/fun-utils.js';

const DAY = 24 * 60 * 60 * 1000;
const plugins = [funRates, funAsk, funTod, funWords, funRandom];
const setup = (opts = {}) => harness({ plugins, ...opts });
const percentOf = (text) => Number(text.match(/\*(\d+)%\*/)[1]);

test('seeded random and bar helpers', () => {
  const a = seeded('x');
  const b = seeded('x');
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.notEqual(seeded('x')(), seeded('y')());
  assert.equal(bar(0), '▱'.repeat(10));
  assert.equal(bar(100), '▰'.repeat(10));
  assert.equal(bar(50), '▰'.repeat(5) + '▱'.repeat(5));
  assert.equal(hash('abc'), hash('abc'));
});

test('rates are the same all day and change on other days', async () => {
  const h = setup();
  await h.say('!cekganteng');
  const first = percentOf(h.lastText());
  await h.say('!cekganteng');
  assert.equal(percentOf(h.lastText()), first);
  assert.deepEqual(h.last().mentions, ['alice']);
  const seen = new Set([first]);
  for (let i = 0; i < 10; i++) {
    await h.advance(DAY);
    await h.say('!ganteng');
    seen.add(percentOf(h.lastText()));
  }
  assert.ok(seen.size > 1, 'should change across days');
});

test('rates target the mentioned person and differ per person', async () => {
  const h = setup();
  const scores = new Set();
  for (const who of ['bob', 'carol', 'dave', 'erin', 'frank']) {
    await h.say(`!cekhoki @${who}`, { mentions: [who] });
    assert.match(h.lastText(), new RegExp(`@${who}`));
    assert.deepEqual(h.last().mentions, [who]);
    scores.add(percentOf(h.lastText()));
  }
  assert.ok(scores.size > 1);
  for (const cmd of ['cekcantik', 'cekpintar', 'cekbucin', 'cekwibu', 'cekkaya', 'ceksifat', 'cekkhodam']) {
    await h.say(`!${cmd}`);
    assert.match(h.lastText(), /CEK/);
  }
  await h.say('!cekkhodam');
  const k1 = h.lastText();
  await h.say('!khodam');
  assert.equal(h.lastText(), k1);
  assert.ok(KHODAM.some((k) => k1.includes(k)));
});

test('rate needs something to rate', async () => {
  const h = setup();
  await h.say('!rate');
  assert.match(h.lastText(), /Usage/);
  await h.say('!rate nasi goreng');
  const a = h.lastText();
  assert.match(a, /\/10/);
  await h.say('!rate Nasi Goreng');
  assert.equal(h.lastText(), a.replace('nasi goreng', 'Nasi Goreng'));
});

test('ship and jodoh mention both people, order does not matter', async () => {
  const h = setup();
  await h.say('!ship');
  assert.match(h.lastText(), /Usage/);
  await h.say('!ship @bob @carol', { mentions: ['bob', 'carol'] });
  assert.deepEqual(h.last().mentions, ['bob', 'carol']);
  assert.match(h.lastText(), /@bob ❤️ @carol/);
  const p = percentOf(h.lastText());
  await h.say('!ship @carol @bob', { mentions: ['carol', 'bob'] });
  assert.equal(percentOf(h.lastText()), p);

  await h.say('!jodoh @bob', { mentions: ['bob'] });
  assert.deepEqual(h.last().mentions, ['alice', 'bob']);
  assert.match(h.lastText(), /CEK JODOH/);
  await h.say('!ship', { quoted: { sender: 'dave', text: 'hi' } });
  assert.deepEqual(h.last().mentions, ['alice', 'dave']);
});

test('ship shows a couple name when both names are known', async () => {
  const h = setup();
  await h.say('!cekhoki', { user: 'siti', name: 'Siti' });
  await h.say('!ship @siti', { name: 'Budi', mentions: ['siti'] });
  assert.match(h.lastText(), /Couple name: \*Buti\*/);
});

test('love calculator takes two names', async () => {
  const h = setup();
  assert.deepEqual(twoNames('Budi & Siti'), ['Budi', 'Siti']);
  assert.deepEqual(twoNames('budi dan siti'), ['budi', 'siti']);
  assert.deepEqual(twoNames('romeo juliet'), ['romeo', 'juliet']);
  assert.equal(twoNames('only'), null);
  await h.say('!love');
  assert.match(h.lastText(), /Usage/);
  await h.say('!love Budi & Siti');
  const a = percentOf(h.lastText());
  await h.say('!love siti | budi');
  assert.equal(percentOf(h.lastText()), a);
});

test('siapa picks a group member (never the bot) and only works in groups', async () => {
  const h = setup({ rng: () => 0.99 });
  h.wa.addMember(GROUP, 'bob');
  h.wa.addMember(GROUP, 'carol');
  await h.say('!siapa yang paling rajin?');
  const who = h.last().mentions[0];
  assert.ok(['alice', 'bob', 'carol'].includes(who));
  assert.match(h.lastText(), new RegExp(`@${who}`));
  await h.say('!siapa');
  assert.match(h.lastText(), /Usage/);
  await h.say('!siapa test', { isGroup: false });
  assert.match(h.lastText(), /only works in groups/);
});

test('ask commands answer questions', async () => {
  const h = setup();
  for (const c of ['8ball', 'apakah', 'kapan', 'bisakah', 'berapa']) {
    await h.say(`!${c} aku bakal sukses?`);
    assert.match(h.lastText(), /Jawaban/);
  }
  await h.say('!kapan');
  assert.match(h.lastText(), /Usage/);
});

test('question banks are big enough and have no duplicates', () => {
  const check = (list, min, key = (x) => x) => {
    assert.ok(list.length >= min, `need ${min}, got ${list.length}`);
    const keys = list.map(key);
    assert.equal(new Set(keys).size, keys.length, 'duplicates found');
    for (const k of keys) assert.ok(String(k).trim().length > 0);
  };
  check(TRUTHS, 60, (t) => t.id);
  check(TRUTHS, 60, (t) => t.en);
  check(DARES, 60, (d) => d.id);
  check(DARES, 60, (d) => d.en);
  check(WYR, 40, (w) => w.join('|'));
  check(PANTUN, 30, (p) => p.join('\n'));
  for (const p of PANTUN) assert.equal(p.length, 4);
  check(JOKES, 40, (j) => j[0]);
  check(FACTS, 50);
  check(GOMBAL, 30);
  check(ROASTS, 30);
  check(BUCIN, 20);
  check(QUOTES, 30, (q) => q.text);
  check(TRAITS, 20);
  check(KHODAM, 30);
});

test('truth, dare, tod and wyr', async () => {
  const h = setup();
  await h.say('!truth');
  assert.ok(TRUTHS.some((t) => h.lastText().includes(t.id)));
  await h.say('!truth en');
  assert.ok(TRUTHS.some((t) => h.lastText().includes(t.en)));
  await h.say('!dare');
  assert.ok(DARES.some((d) => h.lastText().includes(d.id)));
  await h.say('!tod');
  assert.match(h.lastText(), /TRUTH|DARE/);
  await h.say('!wyr');
  assert.equal(h.last().poll.values.length, 2);
});

test('truths do not repeat right away in a chat', async () => {
  const h = setup();
  const seen = [];
  for (let i = 0; i < 15; i++) {
    await h.say('!truth en', { chat: 'norepeat@g.us' });
    seen.push(h.lastText());
  }
  assert.equal(new Set(seen).size, seen.length);
});

test('word commands reply with text', async () => {
  const h = setup();
  for (const c of ['quotes', 'quote', 'pantun', 'joke', 'fakta', 'fact', 'gombal', 'bucinquote']) {
    await h.say(`!${c}`);
    assert.ok(h.lastText().length > 10, c);
  }
  await h.say('!roast @bob', { mentions: ['bob'] });
  assert.deepEqual(h.last().mentions, ['bob']);
});

test('pilih chooses one of the options', async () => {
  const h = setup();
  assert.deepEqual(splitChoices('a | b | c'), ['a', 'b', 'c']);
  assert.deepEqual(splitChoices('nasi, mie'), ['nasi', 'mie']);
  assert.deepEqual(splitChoices('teh atau kopi'), ['teh', 'kopi']);
  await h.say('!pilih nasi goreng');
  assert.match(h.lastText(), /Usage/);
  await h.say('!pilih nasi goreng | mie ayam | bakso');
  assert.match(h.lastText(), /\*(nasi goreng|mie ayam|bakso)\*/);
});

test('dice stays in range, coin and random work', async () => {
  const h = setup();
  for (let i = 0; i < 30; i++) {
    await h.say('!dadu');
    const n = Number(h.lastText().match(/\*(\d+)\*/)[1]);
    assert.ok(n >= 1 && n <= 6);
  }
  for (let i = 0; i < 30; i++) {
    await h.say('!dice 20');
    const n = Number(h.lastText().match(/\*(\d+)\*/)[1]);
    assert.ok(n >= 1 && n <= 20);
  }
  await h.say('!dadu 1');
  assert.match(h.lastText(), /Usage/);
  await h.say('!koin');
  assert.match(h.lastText(), /GAMBAR|ANGKA/);
  for (let i = 0; i < 20; i++) {
    await h.say('!random 10 5');
    const n = Number(h.lastText().match(/: \*(\d+)\*/)[1]);
    assert.ok(n >= 5 && n <= 10);
  }
  await h.say('!random abc');
  assert.match(h.lastText(), /Usage/);
});

test('zodiak by sign or birth date, the same all day', async () => {
  const h = setup();
  assert.equal(findSign('17-08').key, 'leo');
  assert.equal(findSign('1/1/2000').key, 'capricorn');
  assert.equal(findSign('25/12').key, 'capricorn');
  assert.equal(findSign('kanker').key, 'cancer');
  assert.equal(findSign('20-02').key, 'pisces');
  assert.equal(findSign('nope'), null);
  await h.say('!zodiak');
  assert.match(h.lastText(), /Usage/);
  await h.say('!zodiak leo');
  const a = h.lastText();
  assert.match(a, /LEO/);
  await h.say('!zodiac 17-08');
  assert.equal(h.lastText(), a);
});

test('artinama is stable for a name', async () => {
  const h = setup();
  await h.say('!artinama Budi');
  const a = h.lastText();
  await h.advance(3 * DAY);
  await h.say('!artinama budi');
  assert.equal(h.lastText().replace('budi', 'Budi').replace('BUDI', 'BUDI'), a);
  await h.say('!artinama');
  assert.match(h.lastText(), /Usage/);
});

test('fun commands cost no limit', async () => {
  const h = setup();
  for (let i = 0; i < 8; i++) await h.say('!joke');
  assert.equal(h.db.user('alice').limit.used, 0);
});
