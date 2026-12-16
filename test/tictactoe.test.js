import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTicTacToe, tictactoeOptions, winner, bestMoves, renderBoard } from '../src/features/tictactoe.js';
import { createBot } from '../src/bot.js';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { newPlayer } from '../src/game/player.js';

const GROUP = 'group@g.us';
const _ = null;

function fakeTimers() {
  let next = 1;
  const pending = new Map();
  return {
    set: (fn, ms) => { pending.set(next, { fn, ms }); return next++; },
    clear: (id) => pending.delete(id),
    async fireNext() {
      const [id, t] = [...pending.entries()].sort((a, b) => a[1].ms - b[1].ms)[0] || [];
      assert.ok(id, 'no timer is pending');
      pending.delete(id);
      await t.fn();
    },
    get count() { return pending.size; },
  };
}

// rng that returns the given values first, then 0.9 (no blunders, no swapping who starts).
const seq = (...values) => () => (values.length ? values.shift() : 0.9);

function setup({ rng = seq(), store = null } = {}) {
  const timers = fakeTimers();
  const ttt = createTicTacToe({ store, rng, timers });
  const last = { reply: null };
  const say = async (userId, text, { isGroup = true } = {}) => {
    const [name, ...rest] = text.split(' ');
    const mentions = (text.match(/@(\S+)/g) || []).map((m) => m.slice(1));
    let out = null;
    await ttt.run(name, rest.join(' '), { userId, userName: userId, chatId: isGroup ? GROUP : userId, isGroup, mentions },
      async (r) => { out = r; last.reply = r; }, '!');
    return out;
  };
  return { ttt, timers, say, last };
}

function heroes(coins) {
  const store = new MemoryStore();
  for (const id of ['alice', 'bob']) {
    const p = newPlayer(id, id, 0);
    p.coins = coins;
    store.set(p);
  }
  return store;
}

test('winner spots rows, columns, diagonals and draws', () => {
  assert.equal(winner([0, 0, 0, _, _, _, _, _, _]), 0);
  assert.equal(winner([1, _, _, 1, _, _, 1, _, _]), 1);
  assert.equal(winner([_, _, 0, _, 0, _, 0, _, _]), 0);
  assert.equal(winner([0, 1, 0, 0, 1, 1, 1, 0, 0]), 'draw');
  assert.equal(winner(Array(9).fill(null)), null);
});

test('the perfect bot takes a win, and blocks one', () => {
  assert.deepEqual(bestMoves([1, 1, _, 0, 0, _, _, _, _], 1), [2]);
  assert.deepEqual(bestMoves([0, 0, _, _, 1, _, _, _, _], 1), [2]);
});

test('the hard bot never loses, whoever starts', () => {
  let rand = 12345;
  const random = () => ((rand = (rand * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let g = 0; g < 400; g++) {
    const board = Array(9).fill(null);
    const botMark = g % 2;
    let turn = 0;
    while (winner(board) === null) {
      const free = board.map((s, i) => (s === null ? i : -1)).filter((i) => i >= 0);
      const options = turn === botMark ? bestMoves(board, turn) : free;
      board[options[Math.floor(random() * options.length)]] = turn;
      turn = 1 - turn;
    }
    assert.notEqual(winner(board), 1 - botMark, `bot lost:\n${renderBoard(board)}`);
  }
});

test('challenge, accept and win a game between two players', async () => {
  const { say, ttt } = setup();
  const c = await say('alice', 'ttt @bob');
  assert.match(c.text, /@alice challenges @bob/);
  assert.deepEqual(c.mentions, ['alice', 'bob']);
  assert.match((await say('carol', 'ttt accept')).text, /Only @bob/);
  const started = await say('bob', 'ttt accept');
  assert.match(started.text, /accepted/);
  assert.match(started.text, /@alice's turn/);

  assert.equal(ttt.wantsMove(GROUP, 'alice'), true);
  assert.equal(ttt.wantsMove(GROUP, 'bob'), false);
  assert.match((await say('bob', 'ttt 5')).text, /Wait for @alice/);

  await say('alice', 'ttt 1');
  assert.match((await say('bob', 'ttt 1')).text, /taken/);
  await say('bob', 'ttt 4');
  await say('alice', 'ttt 2');
  await say('bob', 'ttt 5');
  const end = await say('alice', 'ttt 3');
  assert.match(end.text, /@alice \*wins!\*/);
  assert.match(end.text, /❌ ❌ ❌/);
  assert.equal(ttt._games.size, 0);
});

test('a draw', async () => {
  const { say } = setup();
  await say('alice', 'ttt @bob');
  await say('bob', 'ttt accept');
  const moves = [['alice', 1], ['bob', 2], ['alice', 3], ['bob', 5], ['alice', 4], ['bob', 6], ['alice', 8], ['bob', 7]];
  for (const [who, n] of moves) await say(who, `ttt ${n}`);
  assert.match((await say('alice', 'ttt 9')).text, /draw/);
});

test('bets are held during the game and paid to the winner', async () => {
  const store = heroes(500);
  const { say } = setup({ store });
  assert.match((await say('alice', 'ttt @bob 1000')).text, /only have 500/);
  await say('alice', 'ttt @bob 100');
  await say('bob', 'ttt accept');
  assert.equal(store.get('alice').coins, 400);
  assert.equal(store.get('bob').coins, 400);
  const quit = await say('alice', 'ttt quit');
  assert.match(quit.text, /@alice gave up. @bob wins!/);
  assert.match(quit.text, /200\* coins/);
  assert.equal(store.get('alice').coins, 400);
  assert.equal(store.get('bob').coins, 600);
});

test('a draw returns the bets', async () => {
  const store = heroes(100);
  const { say } = setup({ store });
  await say('alice', 'ttt @bob 50');
  await say('bob', 'ttt accept');
  for (const [who, n] of [['alice', 1], ['bob', 2], ['alice', 3], ['bob', 5], ['alice', 4], ['bob', 6], ['alice', 8], ['bob', 7], ['alice', 9]]) {
    await say(who, `ttt ${n}`);
  }
  assert.equal(store.get('alice').coins, 100);
  assert.equal(store.get('bob').coins, 100);
});

test('betting needs an RPG hero, and is off without a store', async () => {
  const store = new MemoryStore();
  assert.match((await setup({ store }).say('alice', 'ttt @bob 10')).text, /need an RPG hero/);
  assert.match((await setup().say('alice', 'ttt @bob 10')).text, /Betting is turned off/);
});

test('a slow player loses, and an unanswered challenge is cancelled', async () => {
  const store = heroes(100);
  const t = setup({ store });
  await t.say('alice', 'ttt @bob 10');
  await t.say('bob', 'ttt accept');
  await t.say('alice', 'ttt 5');
  await t.timers.fireNext(); // bob never moves
  assert.match(t.last.reply.text, /@bob took too long, so @alice wins!/);
  assert.equal(store.get('alice').coins, 110);
  assert.equal(t.ttt._games.size, 0);

  await t.say('alice', 'ttt @bob');
  await t.timers.fireNext();
  assert.match(t.last.reply.text, /didn't answer/);
  assert.equal(t.ttt._games.size, 0);
});

test('play the bot in a private chat', async () => {
  // First rng call decides who starts: 0.1 → the player goes first.
  const { say, ttt } = setup({ rng: seq(0.1) });
  const start = await say('alice', 'ttt bot hard', { isGroup: false });
  assert.match(start.text, /never lose/);
  assert.match(start.text, /@alice's turn/);
  assert.equal(ttt.wantsMove('alice', 'alice'), true);
  const after = await say('alice', 'ttt 1', { isGroup: false });
  // The bot answered right away, so it's the player's turn again with two marks on the board.
  assert.equal(ttt._games.get('alice').board.filter((x) => x !== null).length, 2);
  assert.match(after.text, /@alice's turn/);
  assert.match((await say('alice', 'ttt @bob', { isGroup: false })).text, /already going on/);
  assert.match((await say('alice', 'ttt quit', { isGroup: false })).text, /bot wins/);
});

test('challenges need a group and someone other than yourself', async () => {
  const { say } = setup();
  assert.match((await say('alice', 'ttt @bob', { isGroup: false })).text, /in a group/);
  assert.match((await say('alice', 'ttt @alice')).text, /against yourself/);
  assert.match((await say('alice', 'ttt')).text, /TIC TAC TOE/);
});

test('the bot router counts a bare number as a move only on your turn', async () => {
  const store = new MemoryStore();
  const bot = createBot({ game: createGame({ store, prefixes: ['!'] }), tictactoe: tictactoeOptions({ enabled: true, allowBets: true }, { store }), prefixes: ['!'] });
  const replies = [];
  const send = async (r) => replies.push(r);
  const msg = (userId, text, mentions = []) => ({ userId, userName: userId, chatId: GROUP, isGroup: true, text, mentions });
  await bot.handle(msg('alice', '!ttt @bob', ['bob']), send);
  await bot.handle(msg('bob', '!ttt accept'), send);
  const first = /@(\w+)'s turn/.exec(replies.at(-1).text)[1];
  const second = first === 'alice' ? 'bob' : 'alice';
  assert.equal(bot.wantsBareMove(GROUP, first, '5'), true);
  assert.equal(bot.wantsBareMove(GROUP, second, '5'), false);
  assert.equal(bot.wantsBareMove(GROUP, first, '55'), false);
  assert.equal(tictactoeOptions({ enabled: false }, { store }), null);
});
