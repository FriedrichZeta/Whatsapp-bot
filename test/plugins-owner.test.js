import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, media } from './helpers/harness.js';
import info from '../src/plugins/main-info.js';
import ownerUsers from '../src/plugins/owner-users.js';
import ownerBot from '../src/plugins/owner-bot.js';
import ownerCodes from '../src/plugins/owner-codes.js';

const plugins = [info, ownerUsers, ownerBot, ownerCodes];
const DAY = 24 * 60 * 60 * 1000;
const make = (opts = {}) => harness({ plugins, ...opts });
const asOwner = { user: 'owner' };

/** Runs a command that waits on timers (broadcasts), moving fake time until it finishes. */
async function sayAndWait(h, text, o) {
  let done = false;
  const p = h.say(text, o).then((r) => {
    done = true;
    return r;
  });
  for (let i = 0; i < 200 && !done; i++) {
    await new Promise((r) => setImmediate(r));
    await h.advance(1000);
  }
  return p;
}

test('every owner command refuses non-owners', async () => {
  const h = make();
  const owner = h.router.commandList().filter((c) => c.category === 'owner');
  assert.ok(owner.length >= 25);
  for (const c of owner) {
    assert.equal(c.owner, true, `${c.name} must be owner-only`);
    await h.say(`!${c.name} @bob 5`, { mentions: ['bob'] });
    assert.match(h.lastText(), /Only the bot owner/, c.name);
  }
  assert.equal(h.db.findUser('bob'), null);
});

test('addprem makes someone premium (extends), notifies them, and limit shows ∞', async () => {
  const h = make();
  await h.say('!addprem @bob 30', { ...asOwner, mentions: ['bob'] });
  const bob = h.db.user('bob');
  assert.equal(bob.premiumUntil, h.now() + 30 * DAY);
  assert.equal(h.sentTo.at(-1).chatId, 'bob');
  assert.match(h.sentTo.at(-1).reply.text, /premium/);

  await h.say('!addpremium @bob 10', { ...asOwner, mentions: ['bob'] });
  assert.equal(h.db.user('bob').premiumUntil, h.now() + 40 * DAY);

  await h.say('!limit', { user: 'bob' });
  assert.match(h.lastText(), /Left: \*∞\*/);

  await h.say('!listprem', asOwner);
  assert.match(h.lastText(), /@bob · 40d 0h left/);

  await h.say('!addprem 6281234567890 permanent', asOwner);
  assert.equal(h.db.user('6281234567890@s.whatsapp.net').premiumUntil, -1);

  await h.say('!delprem @bob', { ...asOwner, mentions: ['bob'] });
  assert.equal(h.db.user('bob').premiumUntil, 0);
  await h.say('!limit', { user: 'bob' });
  assert.match(h.lastText(), /Left: \*5\*/);

  await h.say('!addprem @bob soon', { ...asOwner, mentions: ['bob'] });
  assert.match(h.lastText(), /addprem @user <days\|permanent>/);
});

test('ban makes the bot ignore someone, unban lets them back; owners can not be banned', async () => {
  const h = make();
  await h.say('!ban @bob spamming', { ...asOwner, mentions: ['bob'] });
  assert.equal(h.db.user('bob').banned, true);
  assert.equal(h.db.user('bob').banReason, 'spamming');

  const before = h.sent.length;
  assert.equal(await h.say('!runtime', { user: 'bob' }), true);
  assert.equal(h.sent.length, before, 'banned users get no reply');

  await h.say('!listban', asOwner);
  assert.match(h.lastText(), /@bob · spamming/);

  await h.say('!unban', { ...asOwner, quoted: { sender: 'bob', text: 'sorry' } });
  assert.equal(h.db.user('bob').banned, false);
  await h.say('!runtime', { user: 'bob' });
  assert.match(h.lastText(), /online/);

  await h.say('!ban @owner', { ...asOwner, mentions: ['owner'] });
  assert.match(h.lastText(), /can't ban an owner/);
  assert.equal(h.db.user('owner').banned, false);
});

test('addlimit gives bonus limit and resetlimit refills', async () => {
  const h = make();
  await h.say('!addlimit @bob 10', { ...asOwner, mentions: ['bob'] });
  assert.equal(h.db.user('bob').bonusLimit, 10);
  await h.say('!limit', { user: 'bob' });
  assert.match(h.lastText(), /Left: \*15\*/);
  assert.match(h.lastText(), /Bonus: 10/);

  await h.say('!addlimit @bob lots', { ...asOwner, mentions: ['bob'] });
  assert.match(h.lastText(), /addlimit @user <amount>/);

  h.db.user('bob').limit.used = 5;
  h.db.user('carol').limit = { day: h.db.user('bob').limit.day, used: 3 };
  await h.say('!resetlimit @bob', { ...asOwner, mentions: ['bob'] });
  assert.equal(h.db.user('bob').limit.used, 0);
  assert.equal(h.db.user('carol').limit.used, 3);
  await h.say('!resetlimit all', asOwner);
  assert.equal(h.db.user('carol').limit.used, 0);
});

test('self mode ignores everyone but owners; public opens it again', async () => {
  const h = make();
  await h.say('!self', asOwner);
  assert.equal(h.db.settings.self, true);
  const before = h.sent.length;
  await h.say('!runtime', { user: 'bob' });
  assert.equal(h.sent.length, before);
  await h.say('!runtime', asOwner);
  assert.match(h.lastText(), /online/);
  await h.say('!public', asOwner);
  assert.equal(h.db.settings.self, false);
  await h.say('!runtime', { user: 'bob' });
  assert.match(h.lastText(), /online/);
});

test('globaloff blocks a command (aliases too), globalon brings it back', async () => {
  const h = make();
  await h.say('!globaloff uptime', asOwner);
  assert.deepEqual(h.db.settings.disabled, ['runtime']);
  await h.say('!runtime', { user: 'bob' });
  assert.match(h.lastText(), /turned off/);
  await h.say('!uptime', { user: 'bob' });
  assert.match(h.lastText(), /turned off/);
  await h.say('!runtime', asOwner);
  assert.match(h.lastText(), /online/);
  await h.say('!listoff', asOwner);
  assert.match(h.lastText(), /`runtime`/);
  await h.say('!globalon runtime', asOwner);
  assert.deepEqual(h.db.settings.disabled, []);
  await h.say('!runtime', { user: 'bob' });
  assert.match(h.lastText(), /online/);
});

test('broadcast sends to every group with a pause between them', async () => {
  const h = make();
  h.wa.group('g2@g.us');
  h.wa.group('g3@g.us');
  await h.say('hi', { chat: 'g1@g.us' });
  await sayAndWait(h, '!bc Server maintenance tonight', { ...asOwner, isGroup: false });
  assert.deepEqual(h.sentTo.map((s) => s.chatId).sort(), ['g1@g.us', 'g2@g.us', 'g3@g.us']);
  assert.ok(h.sentTo.every((s) => /Server maintenance tonight/.test(s.reply.text)));
  assert.match(h.lastText(), /sent to 3\/3 groups/);
  assert.ok(h.now() - Date.UTC(2026, 0, 5, 10) >= 5000, 'waits between sends');
});

test('bcuser sends to recently active users, skipping banned ones', async () => {
  const h = make();
  await h.say('!runtime', { user: 'bob' });
  await h.say('!runtime', { user: 'carol' });
  await h.say('!runtime', { user: 'dave' });
  h.db.user('dave').banned = true;
  h.db.user('old').lastSeen = h.now() - 40 * DAY;
  await sayAndWait(h, '!bcuser New features are here', asOwner);
  assert.deepEqual(h.sentTo.map((s) => s.chatId).sort(), ['bob', 'carol']);
  assert.match(h.lastText(), /Sent to 2\/2 users/);
});

test('group tools: join, listgc, leave, block, setbotname, setppbot', async () => {
  const h = make();
  await h.say('!join https://chat.whatsapp.com/AbCdEfGhIj123', asOwner);
  assert.deepEqual(h.wa.calls.at(-1), { name: 'acceptInvite', args: ['AbCdEfGhIj123'] });

  await h.say('hello', { chat: 'g2@g.us' });
  await h.say('!listgroup', { ...asOwner, isGroup: false });
  assert.match(h.lastText(), /Groups\* \(2\)/);
  assert.match(h.lastText(), /g2@g\.us/);

  await h.say('!out', asOwner);
  assert.match(h.texts().at(-1), /Bye everyone/);
  assert.deepEqual(h.wa.calls.at(-1), { name: 'leave', args: ['g1@g.us'] });
  await h.say('!leave g2@g.us', { ...asOwner, isGroup: false });
  assert.deepEqual(h.wa.calls.at(-1), { name: 'leave', args: ['g2@g.us'] });

  await h.say('!block 6281234567890', asOwner);
  assert.deepEqual(h.wa.calls.at(-1), { name: 'block', args: ['6281234567890@s.whatsapp.net'] });
  await h.say('!unblock 6281234567890', asOwner);
  assert.deepEqual(h.wa.calls.at(-1), { name: 'unblock', args: ['6281234567890@s.whatsapp.net'] });

  await h.say('!setbotname Helper Bot', asOwner);
  assert.deepEqual(h.wa.calls.at(-1), { name: 'setName', args: ['Helper Bot'] });

  await h.say('!setppbot', asOwner);
  assert.match(h.lastText(), /Send an image/);
  await h.say('!setppbot', { ...asOwner, attachments: { self: media('image', Buffer.from('pic')), quoted: null } });
  assert.deepEqual(h.wa.calls.at(-1), { name: 'setPicture', args: ['bot@s.whatsapp.net', 3] });
});

test('backup sends the database as a JSON document, only in private', async () => {
  const h = make();
  await h.say('!backup', asOwner);
  assert.match(h.lastText(), /private chat/);
  await h.say('!backup', { ...asOwner, isGroup: false });
  const doc = h.last();
  assert.equal(doc.fileName, 'bot-db-2026-01-05.json');
  assert.equal(doc.mimetype, 'application/json');
  assert.ok(JSON.parse(doc.document.toString()).users.owner);
});

test('restart saves and exits through the stubbed exit', async () => {
  const codes = [];
  const h = make({ services: { exit: (c) => codes.push(c) } });
  await h.say('!restart', asOwner);
  assert.match(h.lastText(), /Restarting/);
  assert.deepEqual(codes, []);
  await h.advance(2000);
  assert.deepEqual(codes, [0]);
});

test('addcode writes the redeem code shape the RPG reads; delcode and listcode', async () => {
  const h = make();
  await h.say('!addcode newyear 5000 100 7', asOwner);
  assert.deepEqual(h.store.world.redeemCodes.NEWYEAR, {
    coins: 5000,
    xp: 0,
    items: {},
    uses: 100,
    usedBy: [],
    expires: h.now() + 7 * DAY,
  });
  await h.say('!createcode GIFT 250', asOwner);
  assert.deepEqual(h.store.world.redeemCodes.GIFT, { coins: 250, xp: 0, items: {}, uses: 0, usedBy: [], expires: 0 });

  await h.say('!addcode BAD', asOwner);
  assert.match(h.lastText(), /addcode <CODE> <coins>/);

  await h.say('!listcode', asOwner);
  assert.match(h.lastText(), /NEWYEAR/);
  assert.match(h.lastText(), /GIFT/);

  await h.say('!delcode gift', asOwner);
  assert.equal(h.store.world.redeemCodes.GIFT, undefined);
  assert.ok(h.store.world.redeemCodes.NEWYEAR);
});
