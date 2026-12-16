import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWerewolf, wolvesFor } from '../src/features/werewolf.js';
import { werewolfOptions } from '../src/features/werewolf-setup.js';
import { MemoryStore } from '../src/game/storage.js';
import { newPlayer } from '../src/game/player.js';

const GROUP = 'group@g.us';

function fakeTimers() {
  let next = 1;
  const pending = new Map();
  return {
    set: (fn, ms) => {
      const id = next++;
      pending.set(id, { fn, ms });
      return id;
    },
    clear: (id) => pending.delete(id),
    // Runs the timer that would fire next (the one with the shortest delay).
    async fireNext() {
      const [id, t] = [...pending.entries()].sort((a, b) => a[1].ms - b[1].ms)[0] || [];
      assert.ok(id, 'no timer is pending');
      pending.delete(id);
      t.fn();
      await new Promise((r) => setImmediate(r));
    },
    get count() {
      return pending.size;
    },
  };
}

function setup(opts = {}) {
  const sent = []; // proactive messages: { chatId, text }
  const timers = fakeTimers();
  const wins = [];
  const ww = createWerewolf({
    send: async (chatId, text) => { sent.push({ chatId, text }); },
    onWin: (ids) => wins.push(ids),
    rng: () => 0,
    timers,
    ...opts,
  });
  const say = async (userId, text, { isGroup = true } = {}) => {
    const [name, ...rest] = text.split(' ');
    const replies = [];
    await ww.run(name, rest.join(' '), { userId, userName: userId, chatId: isGroup ? GROUP : userId, isGroup }, async (r) => replies.push(r.text), '!');
    return replies.join('\n');
  };
  const dm = (userId, text) => say(userId, text, { isGroup: false });
  return { ww, sent, timers, wins, say, dm };
}

async function startedGame(n = 5, opts) {
  const t = setup(opts);
  await t.say('p1', 'ww new');
  for (let i = 2; i <= n; i++) await t.say(`p${i}`, 'ww join');
  await t.say('p1', 'ww start');
  const game = t.ww._games.get(GROUP);
  const num = (p) => game.players.indexOf(p) + 1;
  const withRole = (role) => game.players.filter((p) => p.role === role);
  const villager = () => withRole('villager')[0];
  return { ...t, game, num, withRole, villager };
}

test('wolf count grows with the group', () => {
  assert.equal(wolvesFor(5), 1);
  assert.equal(wolvesFor(7), 2);
  assert.equal(wolvesFor(11), 3);
});

test('lobby: open, join, minimum players, host only start', async () => {
  const t = setup();
  assert.match(await t.say('p1', 'ww new'), /opened a Werewolf game/);
  assert.match(await t.say('p1', 'ww join'), /already in/);
  assert.match(await t.say('p2', 'ww join'), /2 players.*Need 3 more/);
  assert.match(await t.say('p1', 'ww start'), /at least 5/);
  for (const p of ['p3', 'p4', 'p5']) await t.say(p, 'ww join');
  assert.match(await t.say('p2', 'ww start'), /Only the host/);
  assert.match(await t.dm('p6', 'ww new'), /played in a group/);
});

test('start deals one role to each player and sends roles privately', async () => {
  const { game, sent, withRole } = await startedGame();
  assert.equal(withRole('werewolf').length, 1);
  assert.equal(withRole('seer').length, 1);
  assert.equal(withRole('doctor').length, 1);
  assert.equal(withRole('villager').length, 2);
  for (const p of game.players) {
    assert.ok(sent.some((m) => m.chatId === p.id && m.text.includes(`You are the *`)), `no role sent to ${p.id}`);
  }
  assert.equal(game.phase, 'night');
  assert.ok(sent.some((m) => m.chatId === GROUP && m.text.includes('Night 1')));
});

test('werewolves in a bigger game learn who their partners are', async () => {
  const { sent, withRole } = await startedGame(7);
  const [a, b] = withRole('werewolf');
  assert.ok(sent.some((m) => m.chatId === a.id && m.text.includes(`fellow werewolves: *${b.name}*`)));
});

test('night actions must be sent privately and only by the right role', async () => {
  const { say, dm, withRole, villager, num } = await startedGame();
  const wolf = withRole('werewolf')[0];
  assert.match(await say(wolf.id, `kill ${num(villager())}`), /private chat/);
  assert.match(await dm(villager().id, `kill 1`), /Only the Werewolf/);
  assert.match(await dm(wolf.id, `kill ${num(wolf)}`), /another werewolf/);
  assert.match(await dm(wolf.id, 'kill 99'), /number from the list/);
  assert.match(await dm('stranger', 'see 1'), /not in a running/);
});

test('the night ends early once everyone has acted, and the victim dies', async () => {
  const { dm, game, sent, withRole, villager, num } = await startedGame();
  const [wolf] = withRole('werewolf');
  const [seer] = withRole('seer');
  const [doctor] = withRole('doctor');
  const victim = villager();

  assert.match(await dm(seer.id, `see ${num(wolf)}`), /WEREWOLF/);
  assert.match(await dm(seer.id, `see ${num(victim)}`), /already used/);
  await dm(doctor.id, `save ${num(doctor)}`);
  assert.equal(game.phase, 'night');
  await dm(wolf.id, `kill ${num(victim)}`);

  assert.equal(victim.alive, false);
  assert.equal(game.phase, 'day');
  assert.ok(sent.some((m) => m.chatId === GROUP && m.text.includes(`*${victim.name}* was found dead`)));
});

test('the doctor can save the victim, but not the same person two nights running', async () => {
  const { dm, say, game, sent, withRole, villager, num, timers } = await startedGame();
  const [wolf] = withRole('werewolf');
  const [seer] = withRole('seer');
  const [doctor] = withRole('doctor');
  const target = villager();

  await dm(seer.id, `see ${num(target)}`);
  await dm(doctor.id, `save ${num(target)}`);
  await dm(wolf.id, `kill ${num(target)}`);
  assert.equal(target.alive, true);
  assert.ok(sent.some((m) => m.text.includes('Doctor saved their victim')));

  // Nobody votes; the day times out (the 30-second warning fires first).
  assert.equal(game.phase, 'day');
  await timers.fireNext();
  assert.ok(sent.some((m) => m.text.includes('30 seconds left')));
  await timers.fireNext();
  assert.ok(sent.some((m) => m.text.includes('Nobody voted')));
  assert.equal(game.phase, 'night');

  assert.match(await dm(doctor.id, `save ${num(target)}`), /last night/);
  await say(wolf.id, 'ww players');
});

test('night times out even if nobody acts', async () => {
  const { game, sent, timers } = await startedGame();
  await timers.fireNext();
  assert.equal(game.phase, 'day');
  assert.ok(sent.some((m) => m.text.includes('quiet night')));
});

test('a tied vote sends nobody out', async () => {
  const { say, game, timers, sent, num } = await startedGame();
  await timers.fireNext(); // quiet night
  const [a, b, c, d, e] = game.players;
  await say(a.id, `vote ${num(b)}`);
  await say(b.id, `vote ${num(a)}`);
  await say(c.id, 'vote skip');
  await say(d.id, 'vote skip');
  assert.match(await say(a.id, `vote ${num(c)}`), /4\/5 voted/); // changing a vote is allowed
  await say(e.id, `vote ${num(a)}`);
  assert.equal(game.phase, 'night');
  assert.ok(game.players.every((p) => p.alive));
  assert.ok(sent.some((m) => m.text.includes('No clear decision')));
});

test('voting out the only werewolf wins for the village', async () => {
  const { say, dm, game, timers, sent, wins, withRole, num } = await startedGame();
  await timers.fireNext(); // quiet night
  const [wolf] = withRole('werewolf');
  assert.match(await dm(game.players[0].id, `vote ${num(wolf)}`), /in the group/);
  for (const p of game.players) await say(p.id, `vote ${num(wolf)}`);
  assert.ok(sent.some((m) => m.text.includes('THE VILLAGE WINS')));
  assert.deepEqual(wins[0].sort(), game.players.filter((p) => p.role !== 'werewolf').map((p) => p.id).sort());
  assert.equal(timers.count, 0);
  // The group can play again right away.
  assert.match(await say('p1', 'ww new'), /opened/);
});

test('the werewolves win once they equal the villagers', async () => {
  const { dm, say, game, timers, sent, wins, withRole, num } = await startedGame();
  const [wolf] = withRole('werewolf');
  const others = game.players.filter((p) => p.role !== 'werewolf');
  // Night 1: kill one. Day 1: the village votes out another innocent. Night 2: kill a third.
  await dm(wolf.id, `kill ${num(others[0])}`);
  await timers.fireNext();
  for (const p of game.players.filter((x) => x.alive)) await say(p.id, `vote ${num(others[1])}`);
  assert.equal(game.phase, 'night');
  // The seer and doctor are gone, so the wolf's pick ends the night at once.
  await dm(wolf.id, `kill ${num(others[2])}`);
  assert.ok(sent.some((m) => m.text.includes('THE WEREWOLVES WIN')));
  assert.deepEqual(wins[0], [wolf.id]);
});

test('the dead cannot vote or act', async () => {
  const { dm, say, withRole, villager, num, timers } = await startedGame();
  const [wolf] = withRole('werewolf');
  const victim = villager();
  await dm(wolf.id, `kill ${num(victim)}`);
  await timers.fireNext();
  assert.match(await say(victim.id, 'vote 1'), /dead can't vote/);
});

test('the lobby closes by itself if nobody starts', async () => {
  const t = setup();
  await t.say('p1', 'ww new');
  await t.timers.fireNext();
  assert.ok(t.sent.some((m) => m.text.includes('Nobody started')));
  assert.match(await t.say('p1', 'ww join'), /No Werewolf game here/);
});

test('only the host can stop a game, and stopping frees the players', async () => {
  const { say, ww } = await startedGame();
  assert.match(await say('p2', 'ww stop'), /Only the host/);
  assert.match(await say('p1', 'ww stop'), /stopped/);
  assert.equal(ww._games.size, 0);
  assert.equal((await say('p2', 'ww new')).includes('opened'), true);
});

test('winners get RPG coins through the setup helper', () => {
  const store = new MemoryStore();
  store.set(newPlayer('a', 'A', 0));
  const before = store.get('a').coins;
  const opts = werewolfOptions({ enabled: true, rewardCoins: 100, nightSeconds: 60, daySeconds: 120, minPlayers: 5 }, { send: async () => {}, store });
  assert.equal(opts.rewardText, '+100 RPG coins');
  opts.onWin(['a', 'not-a-hero']);
  assert.equal(store.get('a').coins, before + 100);
  assert.equal(store.get('not-a-hero'), null);
  assert.equal(werewolfOptions({ enabled: false }, { send: async () => {}, store }), null);
});
