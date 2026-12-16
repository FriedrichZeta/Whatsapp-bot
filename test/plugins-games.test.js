import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, GROUP } from './helpers/harness.js';
import { newPlayer } from '../src/game/player.js';
import core from '../src/plugins/games-core.js';
import quizzes, { scramble } from '../src/plugins/games-quizzes.js';
import math, { makeProblem, readNumber, LEVELS } from '../src/plugins/games-math.js';
import family100 from '../src/plugins/games-family100.js';
import tebakangka from '../src/plugins/games-tebakangka.js';
import hangman from '../src/plugins/games-hangman.js';
import wordchain from '../src/plugins/games-wordchain.js';
import rps, { duelResult, readMove } from '../src/plugins/games-rps.js';
import { current, isMatch, normalize, levenshtein, maskAnswer } from '../src/plugins/lib/games-engine.js';
import { TEBAK_KATA, SUSUN_KATA } from '../src/plugins/data/games-words.js';
import { ASAH_OTAK, CAK_LONTONG, SIAPAKAH_AKU } from '../src/plugins/data/games-riddles.js';
import { COUNTRIES } from '../src/plugins/data/games-countries.js';
import { ELEMENTS } from '../src/plugins/data/games-elements.js';
import { TEBAK_EMOJI } from '../src/plugins/data/games-emoji.js';
import { PERIBAHASA } from '../src/plugins/data/games-peribahasa.js';
import { TRIVIA } from '../src/plugins/data/games-trivia.js';
import { FAMILY100 } from '../src/plugins/data/games-family100.js';
import { HANGMAN_EN, HANGMAN_ID, CHAIN_EN, CHAIN_ID } from '../src/plugins/data/games-wordlists.js';

const ALL = [core, quizzes, math, family100, tebakangka, hangman, wordchain, rps];

function setup({ rng = () => 0, heroes = ['alice', 'bob'] } = {}) {
  const h = harness({ plugins: ALL, rng });
  for (const id of heroes) {
    const p = newPlayer(id, id, 0);
    p.coins = 100;
    h.store.set(p);
  }
  const session = (chatId = GROUP) => current({ db: h.db, chatId });
  const coins = (id) => h.store.get(id).coins;
  return { h, session, coins };
}

test('answer matching ignores case, accents, punctuation and small typos', () => {
  assert.equal(normalize('  Côte  d\'Ivoire!! '), 'cote d ivoire');
  assert.ok(isMatch('KUALA-lumpur', ['Kuala Lumpur']));
  assert.ok(isMatch('kualalumpur', ['Kuala Lumpur']));
  assert.ok(isMatch('sepedaa', ['sepeda'])); // one typo, long answer
  assert.ok(!isMatch('sepdea', ['sepeda'])); // two edits
  assert.ok(!isMatch('kopo', ['kopi'])); // short answers must be exact
  assert.ok(!isMatch('', ['kopi']));
  assert.equal(levenshtein('kitten', 'sitting'), 3);
  assert.equal(maskAnswer('ab cd', new Set([0])), 'a _   _ _');
});

test('every question bank is big enough', () => {
  for (const [name, bank, min] of [
    ['tebakkata', TEBAK_KATA, 40], ['susunkata', SUSUN_KATA, 40], ['asahotak', ASAH_OTAK, 40],
    ['caklontong', CAK_LONTONG, 40], ['siapakahaku', SIAPAKAH_AKU, 40], ['countries', COUNTRIES, 100],
    ['elements', ELEMENTS, 80], ['emoji', TEBAK_EMOJI, 40], ['peribahasa', PERIBAHASA, 40], ['trivia', TRIVIA, 40],
    ['family100', FAMILY100, 40], ['hangman en', HANGMAN_EN, 40], ['hangman id', HANGMAN_ID, 40],
    ['chain en', CHAIN_EN, 100], ['chain id', CHAIN_ID, 100],
  ]) {
    assert.ok(bank.length >= min, `${name} has only ${bank.length}`);
  }
  for (const f of FAMILY100) assert.ok(f.a.length >= 5 && f.a.length <= 8, f.q);
  for (const w of [...HANGMAN_EN, ...HANGMAN_ID]) assert.match(w.word, /^[a-z]+$/);
  for (const w of [...CHAIN_EN, ...CHAIN_ID]) assert.match(w, /^[a-z]+$/);
});

test('a correct answer wins coins and a point; wrong answers are left alone', async () => {
  const { h, session, coins } = setup();
  await h.say('!tebakkata');
  assert.match(h.lastText(), /TEBAK KATA/);
  assert.match(h.lastText(), /💰 40 coins/);
  const s = session();
  assert.equal(s.solution, TEBAK_KATA[0].answer);

  assert.equal(await h.say('hmm what is it'), false, 'normal chat is not taken');
  assert.equal(await h.say('mobil', { user: 'bob' }), false);
  assert.equal(await h.say(`${s.solution.toUpperCase()}!`, { user: 'bob' }), true);
  assert.match(h.lastText(), /Correct!/);
  assert.match(h.lastText(), /@bob/);
  assert.deepEqual(h.last().mentions, ['bob']);
  assert.equal(coins('bob'), 140);
  const g = h.db.user('bob').data.games;
  assert.equal(g.total, 1);
  assert.equal(g.wins.tebakkata, 1);
  assert.equal(g.coins, 40);
  assert.equal(h.db.group(GROUP).data.games.wins.bob, 1);
  assert.equal(session(), null);
  assert.equal(await h.say(s.solution), false, 'the game is over');
});

test('players without an RPG hero still get a point', async () => {
  const { h, session } = setup({ heroes: [] });
  await h.say('!trivia');
  await h.say(session().solution, { user: 'carol' });
  assert.match(h.lastText(), /\+1 point/);
  assert.match(h.lastText(), /!start/);
  assert.equal(h.db.user('carol').data.games.total, 1);
});

test('timeout reveals the answer', async () => {
  const { h, session } = setup();
  await h.say('!asahotak');
  const answer = session().solution;
  await h.advance(59_000);
  assert.ok(session(), 'still running');
  await h.advance(1_000);
  assert.match(h.lastText(), /Time's up/);
  assert.ok(h.lastText().includes(answer));
  assert.equal(session(), null);
});

test('caklontong explains the joke after the answer', async () => {
  const { h, session } = setup();
  await h.say('!caklontong');
  await h.say(session().solution, { user: 'bob' });
  assert.ok(h.lastText().includes(CAK_LONTONG[0].why));
});

test('hint shows letters and lowers the prize; giveup reveals', async () => {
  const { h, session, coins } = setup();
  await h.say('!tebakibukota');
  const s = session();
  await h.say('!hint');
  assert.match(h.lastText(), /Hint 1\/3/);
  assert.match(h.lastText(), /now \*23\* coins/);
  assert.ok(h.lastText().includes(s.solution[0]), 'first letter is shown');
  await h.say('!clue');
  await h.say('!bantuan');
  await h.say('!hint');
  assert.match(h.lastText(), /all the hints/);
  await h.say(s.solution, { user: 'bob' });
  assert.equal(coins('bob'), 108); // 30 * 25%

  await h.say('!tebakkimia');
  const answer = session().solution;
  assert.match(answer, /\(/, 'shows both names');
  await h.say('!nyerah', { user: 'bob' });
  assert.match(h.lastText(), /gave up/);
  assert.ok(h.lastText().includes(answer));
  assert.equal(session(), null);
  await h.say('!giveup');
  assert.match(h.lastText(), /No game is running/);
});

test('starting a game while one runs says what is running', async () => {
  const { h, session } = setup();
  await h.say('!tebakbendera');
  await h.say('!trivia', { user: 'bob' });
  assert.match(h.lastText(), /Tebak Bendera\* is still running/);
  assert.match(h.lastText(), /left/);
  assert.equal(session().game, 'tebakbendera');
  // Another chat is free.
  await h.say('!trivia', { chat: 'other@g.us' });
  assert.match(h.lastText(), /TRIVIA/);
});

test('every quiz command starts and can be answered', async () => {
  const { h, session } = setup();
  for (const cmd of ['tebakkata', 'asahotak', 'caklontong', 'susunkata', 'tebakbendera', 'tebakibukota', 'tebakkimia', 'tebakemoji', 'siapakahaku', 'lengkapikalimat', 'trivia', 'guessword', 'unscramble', 'guessflag', 'capital', 'element', 'emojiquiz', 'whoami', 'peribahasa', 'quiz']) {
    await h.say(`!${cmd}`);
    const s = session();
    assert.ok(s, cmd);
    assert.equal(await h.say(s.accepted[0], { user: 'bob' }), true, cmd);
  }
  assert.equal(h.db.user('bob').data.games.total, 20);
});

test('susunkata scrambles letters', () => {
  let i = 0;
  const rng = () => [0.9, 0.1, 0.5, 0.3][i++ % 4];
  const s = scramble('jendela', rng);
  assert.notEqual(s, 'jendela');
  assert.deepEqual([...s].sort(), [...'jendela'].sort());
  assert.match(scramble('sikat gigi', rng), / \/ /);
});

test('math: levels, answer check and prizes', async () => {
  for (const level of Object.keys(LEVELS)) {
    for (let i = 0; i < 50; i++) {
      const p = makeProblem(level, Math.random);
      assert.ok(Number.isInteger(p.answer), `${level}: ${p.text}`);
    }
  }
  assert.equal(readNumber(' 1,234 '), 1234);
  assert.equal(readNumber('-5'), -5);
  assert.equal(readNumber('five'), null);

  const { h, session, coins } = setup();
  await h.say('!math extreme');
  assert.match(h.lastText(), /💰 160 coins/);
  const answer = Number(session().solution);
  assert.equal(await h.say(String(answer + 1), { user: 'bob' }), false);
  await h.say('!hint');
  assert.match(h.lastText(), /digit/);
  assert.equal(await h.say(String(answer), { user: 'bob' }), true);
  assert.equal(coins('bob'), 100 + 120);

  await h.say('!mtk lol');
  assert.match(h.lastText(), /Pick a level/);
  await h.say('!math');
  assert.match(h.lastText(), /Math \(easy\)/i);
});

test('family100: several people score, duplicates are noted, board at the end', async () => {
  const { h, session, coins } = setup();
  await h.say('!family100');
  assert.match(h.lastText(), /FAMILY 100/);
  const q = FAMILY100[0];
  assert.equal(session().q, q.q);

  assert.equal(await h.say(q.a[0][0], { user: 'alice' }), true);
  assert.match(h.lastText(), /found \*kompor\*/);
  assert.equal(await h.say('wajan', { user: 'bob' }), true);
  assert.equal(await h.say('penggorengan', { user: 'bob' }), true);
  assert.match(h.lastText(), /already found/);
  assert.equal(await h.say('nice weather', { user: 'bob' }), false);
  assert.equal(coins('alice'), 115);

  for (const a of [q.a[1], ...q.a.slice(3, -1)]) await h.say(a[0], { user: 'bob' });
  assert.ok(session(), 'one answer left');
  await h.say(q.a.at(-1)[0], { user: 'bob' });
  assert.equal(session(), null);
  assert.match(h.lastText(), /ALL ANSWERS FOUND/);
  assert.match(h.lastText(), /Top finder: @bob/);
  assert.equal(h.db.user('bob').data.games.wins.family100, 1);
  assert.equal(h.db.user('alice').data.games.total, 0);
});

test('family100 times out after 90s and shows the board', async () => {
  const { h, session } = setup();
  await h.say('!f100');
  await h.say('kompor', { user: 'bob' });
  await h.advance(90_000);
  assert.equal(session(), null);
  assert.match(h.lastText(), /Time's up/);
  assert.match(h.lastText(), /❌ panci/);
  assert.match(h.lastText(), /Top finder: @bob/);
});

test('tebakangka says higher or lower and only takes numbers while running', async () => {
  const { h, coins } = setup({ rng: () => 0.5 }); // secret = 51
  assert.equal(await h.say('5'), false, 'no game: numbers are not taken');
  await h.say('!tebakangka');
  assert.equal(await h.say('30'), true);
  assert.match(h.lastText(), /Higher/);
  assert.match(h.lastText(), /\*31\* and \*100\*/);
  assert.equal(await h.say('70', { user: 'bob' }), true);
  assert.match(h.lastText(), /Lower/);
  assert.equal(await h.say('500'), false);
  assert.equal(await h.say('I think 40'), false);
  assert.equal(await h.say('51', { user: 'bob' }), true);
  assert.match(h.lastText(), /3 tries/);
  assert.equal(coins('bob'), 160);
  assert.equal(await h.say('51'), false);
});

test('hangman: letters, lives, win and game over', async () => {
  const { h, session, coins } = setup(); // rng 0 -> first word: elephant
  await h.say('!hangman');
  assert.match(h.lastText(), /HANGMAN/);
  assert.equal(session().word, 'elephant');
  assert.equal(await h.say('e'), true);
  assert.match(h.lastText(), /E _ E _ _ _ _ _/);
  assert.equal(await h.say('z', { user: 'bob' }), true);
  assert.match(h.lastText(), /lost a life/);
  assert.match(h.lastText(), /  O   \|/);
  await h.say('e');
  assert.match(h.lastText(), /already guessed/);
  assert.equal(await h.say('hello there'), false, 'chat is not taken');
  for (const ch of 'lpha') await h.say(ch);
  await h.say('n', { user: 'bob' });
  await h.say('t', { user: 'bob' });
  assert.match(h.lastText(), /solved it: \*ELEPHANT\*/);
  assert.equal(coins('bob'), 160);

  await h.say('!tebakhuruf');
  assert.match(h.lastText(), /TEBAK HURUF/);
  for (const ch of 'qwxyzv') await h.say(ch);
  assert.match(h.lastText(), /Game over/);
  assert.equal(session(), null);
});

test('hangman: guessing the whole word wins', async () => {
  const { h } = setup();
  await h.say('!hangman');
  assert.equal(await h.say('Elephant', { user: 'bob' }), true);
  assert.match(h.lastText(), /solved/);
});

test('wordchain in a group: chain rules and last word wins on timeout', async () => {
  const { h, session, coins } = setup(); // first word: apple
  await h.say('!wordchain');
  assert.match(h.lastText(), /APPLE/);
  assert.equal(await h.say('eagle', { user: 'bob' }), true);
  assert.match(h.lastText(), /starts with \*E\*/);
  assert.equal(await h.say('egg', { user: 'bob' }), true);
  assert.match(h.lastText(), /someone else/);
  assert.equal(await h.say('apple', { user: 'alice' }), false, 'wrong first letter: just chat');
  assert.equal(await h.say('eagle', { user: 'alice' }), true);
  assert.match(h.lastText(), /already used/);
  assert.equal(await h.say('ex', { user: 'alice' }), true);
  assert.match(h.lastText(), /at least 3/);
  assert.equal(await h.say('energy', { user: 'alice' }), true);
  assert.equal(session().last, 'energy');
  await h.advance(30_000);
  assert.equal(session(), null);
  assert.match(h.lastText(), /@alice played the last word/);
  assert.equal(coins('alice'), 100 + 5 + 40);
  assert.equal(coins('bob'), 105);
});

test('wordchain in private: the bot plays back', async () => {
  const { h, session } = setup();
  await h.say('!sambungkata', { isGroup: false });
  assert.match(h.lastText(), /SAMBUNG KATA/);
  const s = session('alice');
  const letter = s.last.at(-1);
  const word = `${letter}aaa`;
  assert.equal(await h.say(word, { isGroup: false }), true);
  assert.match(h.lastText(), /My turn/);
  assert.notEqual(s.last, word);
  assert.equal(s.lastBy, 'bot');
  await h.say('!giveup', { isGroup: false });
  assert.match(h.lastText(), /No winner/);
});

test('rps against the bot', async () => {
  assert.equal(readMove('Batu'), 'rock');
  assert.equal(readMove('gunting'), 'scissors');
  assert.equal(duelResult('paper', 'rock'), 1);
  assert.equal(duelResult('rock', 'paper'), -1);
  assert.equal(duelResult('rock', 'rock'), 0);

  const { h, coins } = setup(); // rng 0 -> bot plays rock
  await h.say('!rps paper');
  assert.match(h.lastText(), /You win/);
  assert.equal(coins('alice'), 115);
  await h.say('!suit gunting');
  assert.match(h.lastText(), /I win/);
  await h.say('!rps batu');
  assert.match(h.lastText(), /Draw/);
  assert.equal(coins('alice'), 115);
  assert.equal(h.db.user('alice').data.games.wins.rps, 1);
  await h.say('!rps');
  assert.match(h.lastText(), /ROCK PAPER SCISSORS/);
});

test('rps duel: both pick in private, result goes to the group', async () => {
  const { h, coins } = setup();
  await h.say('!rps @bob', { mentions: ['bob'] });
  assert.match(h.lastText(), /challenges @bob/);
  await h.say('!rps pick rock', { user: 'bob' });
  assert.match(h.lastText(), /private chat/);
  await h.say('!rps pick rock', { isGroup: false });
  assert.match(h.lastText(), /Waiting/);
  await h.say('!rps pick scissors', { user: 'bob', isGroup: false });
  const result = h.sentTo.at(-1);
  assert.equal(result.chatId, GROUP);
  assert.match(result.reply.text, /@alice wins/);
  assert.equal(coins('alice'), 130);
  assert.equal(h.db.group(GROUP).data.games.wins.alice, 1);
  await h.say('!rps pick paper', { isGroup: false });
  assert.match(h.lastText(), /no rps duel/);
});

test('rps duel expires', async () => {
  const { h } = setup();
  await h.say('!rps @bob', { mentions: ['bob'] });
  await h.say('!rps pick rock', { isGroup: false });
  await h.advance(120_000);
  assert.match(h.lastText(), /expired/);
  assert.match(h.lastText(), /@bob didn't pick/);
});

test('leaderboard and stats', async () => {
  const { h, session } = setup();
  await h.say('!topgame');
  assert.match(h.lastText(), /Nobody has won/);
  for (const who of ['bob', 'bob', 'alice']) {
    await h.say('!trivia');
    await h.say(session().solution, { user: who });
  }
  await h.say('!trivia', { chat: 'other@g.us' });
  await h.say(session('other@g.us').solution, { user: 'carol', chat: 'other@g.us' });

  await h.say('!topgame');
  assert.match(h.lastText(), /THIS GROUP/);
  assert.match(h.lastText(), /🥇 @bob — \*2\* wins\n🥈 @alice — \*1\* wins/);
  assert.ok(!h.lastText().includes('carol'));
  await h.say('!topquiz global');
  assert.match(h.lastText(), /GLOBAL/);
  assert.match(h.lastText(), /@carol/);

  await h.say('!gamestats', { user: 'bob' });
  assert.match(h.lastText(), /Total wins: \*2\* \(rank #1\)/);
  assert.match(h.lastText(), /Trivia: \*2\*/);
  await h.say('!gamestats @alice', { user: 'bob', mentions: ['alice'] });
  assert.match(h.lastText(), /@alice's game stats/);
});

test('hints reveal letters but never the whole answer', async () => {
  const { revealMore } = await import('../src/plugins/lib/games-engine.js');
  const shown = new Set();
  assert.equal(revealMore('lilin', shown, () => 0), 1);
  assert.ok(shown.has(0));
  let total = 1;
  for (let i = 0; i < 10; i++) total += revealMore('lilin', shown, () => 0);
  assert.equal(total, 4, 'one letter stays hidden');
  assert.equal(revealMore('ab', new Set([0]), () => 0), 0);
});
