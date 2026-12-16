import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/harness.js';
import { parseTarget, serialOf } from '../src/plugins/lib/main-util.js';
import info from '../src/plugins/main-info.js';
import profile from '../src/plugins/main-profile.js';
import afk from '../src/plugins/main-afk.js';
import report from '../src/plugins/main-report.js';
import ownerUsers from '../src/plugins/owner-users.js';

const plugins = [info, profile, afk, report, ownerUsers];
const OWNER_NUMBER = '6281111111111';
const make = (opts = {}) => harness({ plugins, ...opts });

test('owner sends a contact card for each owner number', async () => {
  const h = make({ config: { owners: ['owner', OWNER_NUMBER, '+62 822-2222-2222'], ownerName: 'Boss' } });
  await h.say('!owner');
  const cards = h.sent.filter((r) => r.contact);
  assert.deepEqual(cards.map((r) => r.contact), [
    { name: 'Boss', number: OWNER_NUMBER },
    { name: 'Boss', number: '6282222222222' },
  ]);
});

test('owner says so when no number is set up', async () => {
  const h = make();
  await h.say('!creator');
  assert.match(h.lastText(), /No owner number/);
  assert.ok(!h.sent.some((r) => r.contact));
});

test('ping, runtime and botinfo answer', async () => {
  const h = make();
  await h.say('!ping');
  assert.match(h.lastText(), /Pong/);
  await h.advance(90_000);
  await h.say('!uptime');
  assert.match(h.lastText(), /1m 30s/);
  await h.say('!register Ana.20', { user: 'ana' });
  await h.say('!infobot');
  const t = h.lastText();
  assert.match(t, /Users: 2/);
  assert.match(t, /Registered: 1/);
  assert.match(t, /Plugin commands: \d+/);
  assert.match(t, /Node\.js v\d+/);
});

test('limit shows what is left, the bonus and when it refills', async () => {
  const h = make();
  await h.say('!limit');
  const t = h.lastText();
  assert.match(t, /Left: \*5\*/);
  assert.match(t, /Bonus: 0/);
  assert.match(t, /Refills in 14h 0m/);
  await h.say('!limit', { user: 'owner' });
  assert.match(h.lastText(), /∞/);
});

test('register, myinfo and unreg', async () => {
  const h = make();
  await h.say('!register');
  assert.match(h.lastText(), /register <name>\.<age>/);
  await h.say('!daftar Budi.3');
  assert.match(h.lastText(), /between 5 and 100/);
  assert.equal(h.db.user('alice').registered, false);

  await h.say('!reg Dr. Budi.17');
  const u = h.db.user('alice');
  assert.equal(u.registered, true);
  assert.equal(u.name, 'Dr. Budi');
  assert.equal(u.age, 17);
  assert.equal(u.regTime, h.now());
  const serial = serialOf('alice');
  assert.match(h.lastText(), new RegExp(serial));

  await h.say('!verify Other.30');
  assert.match(h.lastText(), /already registered/);
  assert.equal(h.db.user('alice').name, 'Dr. Budi');

  await h.say('!cekme');
  assert.match(h.lastText(), /Name: Dr\. Budi/);
  assert.match(h.lastText(), /Age: 17/);

  await h.say('!unreg WRONG');
  assert.match(h.lastText(), /wrong/);
  assert.equal(h.db.user('alice').registered, true);
  await h.say(`!unreg ${serial.toLowerCase()}`);
  assert.equal(h.db.user('alice').registered, false);
});

test('afk: set, notice on mention and reply, then cleared on the next message', async () => {
  const h = make();
  await h.say('!afk sleeping', { user: 'bob' });
  assert.deepEqual(h.db.user('bob').afk, { since: h.now(), reason: 'sleeping' });

  await h.advance(5 * 60_000);
  await h.say('hey @bob', { user: 'alice', mentions: ['bob'] });
  assert.match(h.lastText(), /@bob is AFK \(for 5m 0s\)/);
  assert.match(h.lastText(), /sleeping/);
  assert.deepEqual(h.last().mentions, ['bob']);

  // Not again within a minute (reply to bob counts as the same notice)...
  const before = h.sent.length;
  await h.say('you there?', { user: 'carol', quoted: { sender: 'bob', text: 'hi' } });
  assert.equal(h.sent.length, before);
  // ...but again after a minute, for a reply too.
  await h.advance(61_000);
  await h.say('you there?', { user: 'carol', quoted: { sender: 'bob', text: 'hi' } });
  assert.match(h.lastText(), /@bob is AFK/);

  await h.say('i am back', { user: 'bob' });
  assert.match(h.lastText(), /Welcome back, @bob! You were AFK for 6m 1s/);
  assert.equal(h.db.user('bob').afk, null);

  const count = h.sent.length;
  await h.say('hey @bob', { user: 'alice', mentions: ['bob'] });
  assert.equal(h.sent.length, count);
});

test('listafk shows AFK members of the group', async () => {
  const h = make();
  await h.say('!listafk');
  assert.match(h.lastText(), /Nobody here is AFK/);
  await h.say('!afk lunch', { user: 'bob' });
  await h.say('!listafk', { user: 'carol' });
  assert.match(h.lastText(), /@bob/);
  assert.match(h.lastText(), /lunch/);
  assert.deepEqual(h.last().mentions, ['bob']);
});

test('report and request reach every owner, once per 5 minutes', async () => {
  const h = make({ config: { owners: ['owner', OWNER_NUMBER] } });
  await h.say('!report hi');
  assert.match(h.lastText(), /Tell us a bit more/);
  assert.equal(h.sentTo.length, 0);

  await h.say('!bug the sticker command is broken');
  assert.equal(h.sentTo.length, 1);
  assert.equal(h.sentTo[0].chatId, `${OWNER_NUMBER}@s.whatsapp.net`);
  assert.match(h.sentTo[0].reply.text, /Bug report/);
  assert.match(h.sentTo[0].reply.text, /@alice/);
  assert.match(h.sentTo[0].reply.text, /sticker command is broken/);
  assert.match(h.sentTo[0].reply.text, /g1@g\.us/);

  await h.say('!saran add a weather command');
  assert.match(h.lastText(), /send another in/);
  assert.equal(h.sentTo.length, 1);

  await h.advance(5 * 60_000);
  await h.say('!request add a weather command', { isGroup: false });
  assert.equal(h.sentTo.length, 2);
  assert.match(h.sentTo[1].reply.text, /Request/);
  assert.match(h.sentTo[1].reply.text, /private chat/);
});

test('topuser and premium', async () => {
  const h = make();
  for (let i = 0; i < 3; i++) await h.say('!runtime', { user: 'bob' });
  await h.say('!runtime', { user: 'carol' });
  await h.say('!topuser');
  const t = h.lastText();
  assert.ok(t.indexOf('@bob') < t.indexOf('@carol'));
  assert.ok(h.last().mentions.includes('bob'));

  await h.say('!prem');
  assert.match(h.lastText(), /Premium: no/);
  assert.match(h.lastText(), /!owner/);
});

test('parseTarget reads mentions, replies and numbers with a country code', () => {
  const ctx = (text, extra = {}) => ({ text, mentions: [], quoted: null, ...extra });
  assert.deepEqual(parseTarget(ctx('@bob 7', { mentions: ['bob'] })), { id: 'bob', rest: ['7'] });
  assert.deepEqual(parseTarget(ctx('6281234567890 30')), { id: '6281234567890@s.whatsapp.net', rest: ['30'] });
  assert.deepEqual(parseTarget(ctx('+62 812-3456-7890 30')), { id: '6281234567890@s.whatsapp.net', rest: ['30'] });
  assert.deepEqual(parseTarget(ctx('10', { quoted: { sender: 'bob' } })), { id: 'bob', rest: ['10'] });
  assert.match(parseTarget(ctx('081234567890')).error, /country code/);
  assert.equal(parseTarget(ctx('')).id, null);
});
