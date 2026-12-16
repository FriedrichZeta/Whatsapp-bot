import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, GROUP, media } from './helpers/harness.js';
import members, { parseNumbers } from '../src/plugins/group-members.js';
import settings from '../src/plugins/group-settings.js';
import tagging from '../src/plugins/group-tag.js';
import warn from '../src/plugins/group-warn.js';
import welcome from '../src/plugins/group-welcome.js';
import antilink, { inviteCodes } from '../src/plugins/group-antilink.js';
import control from '../src/plugins/group-control.js';
import activity from '../src/plugins/group-activity.js';
import misc from '../src/plugins/group-misc.js';
import { fillPlaceholders, toJid } from '../src/plugins/lib/group-utils.js';

const ALL = [
  { file: 'group-activity.js', ...activity },
  { file: 'group-antilink.js', ...antilink },
  { file: 'group-control.js', ...control },
  { file: 'group-members.js', ...members },
  { file: 'group-misc.js', ...misc },
  { file: 'group-settings.js', ...settings },
  { file: 'group-tag.js', ...tagging },
  { file: 'group-warn.js', ...warn },
  { file: 'group-welcome.js', ...welcome },
];

/** A harness where "boss" is a group admin and alice/bob/carol are members. */
function setup(opts = {}) {
  const h = harness({ plugins: ALL, ...opts });
  h.wa.addMember(GROUP, 'boss', 'admin');
  for (const u of ['alice', 'bob', 'carol']) h.wa.addMember(GROUP, u);
  const calls = (name) => h.wa.calls.filter((c) => c.name === name);
  return { h, calls };
}

test('helpers: numbers, placeholders, invite codes', () => {
  assert.equal(toJid('+62 812-3456-7890'), '6281234567890@s.whatsapp.net');
  assert.equal(toJid('12'), null);
  assert.deepEqual(parseNumbers('6281111111 6282222222'), ['6281111111@s.whatsapp.net', '6282222222@s.whatsapp.net']);
  assert.deepEqual(parseNumbers('+62 812 3456 7890, +1 555 010 0000'), ['6281234567890@s.whatsapp.net', '15550100000@s.whatsapp.net']);
  assert.equal(
    fillPlaceholders('Hi @user, welcome to @group (@count) - @desc', { user: '628@s.whatsapp.net', group: 'Fans', desc: 'Be nice', count: 7 }),
    'Hi @628, welcome to Fans (7) - Be nice',
  );
  assert.deepEqual(inviteCodes('join https://chat.whatsapp.com/AbCdEfGhIj123 now'), ['AbCdEfGhIj123']);
  assert.deepEqual(inviteCodes('https://example.com/chat'), []);
});

test('admin commands are refused for members and allowed for admins and the owner', async () => {
  const { h, calls } = setup();
  await h.say('!kick @bob', { user: 'alice', mentions: ['bob'] });
  assert.match(h.lastText(), /Only group admins/);
  assert.equal(calls('participants').length, 0);

  await h.say('!kick @bob', { user: 'boss', mentions: ['bob'] });
  assert.match(h.lastText(), /Kicked @bob/);
  assert.deepEqual(calls('participants')[0].args, [GROUP, ['bob'], 'remove']);
  assert.equal(h.wa.group(GROUP).members.has('bob'), false);

  await h.say('!kick @carol', { user: 'owner', mentions: ['carol'] });
  assert.match(h.lastText(), /Kicked @carol/);
});

test('kick refuses admins, the owner and the bot; works on a replied-to message', async () => {
  const { h, calls } = setup();
  h.wa.addMember(GROUP, 'owner');
  await h.say('!kick @boss', { user: 'boss', mentions: ['boss'] });
  assert.match(h.lastText(), /Can't kick @boss: they're an admin/);
  await h.say('!kick @owner', { user: 'boss', mentions: ['owner'] });
  assert.match(h.lastText(), /bot owner/);
  await h.say('!kick @bot', { user: 'boss', mentions: ['bot@s.whatsapp.net'] });
  assert.match(h.lastText(), /that's me/);
  assert.equal(calls('participants').length, 0);

  await h.say('!kick', { user: 'boss', quoted: { sender: 'alice', text: 'hi', key: { id: 'x' } } });
  assert.match(h.lastText(), /Kicked @alice/);
});

test('kick needs the bot to be admin', async () => {
  const { h } = setup();
  h.wa.addMember(GROUP, 'bot@s.whatsapp.net', null);
  await h.say('!kick @bob', { user: 'boss', mentions: ['bob'] });
  assert.match(h.lastText(), /Make the bot a group admin/);
});

test('promote and demote several people, and the router sees the new admin', async () => {
  const { h } = setup();
  await h.say('!promote @alice @bob', { user: 'boss', mentions: ['alice', 'bob'] });
  assert.match(h.lastText(), /@alice is now an admin/);
  assert.match(h.lastText(), /@bob is now an admin/);
  assert.equal(h.wa.group(GROUP).members.get('alice'), 'admin');
  // the plugin clears the cached group info, so alice can use admin commands right away
  await h.say('!setname New Name', { user: 'alice' });
  assert.match(h.lastText(), /New Name/);

  await h.say('!demote @alice', { user: 'boss', mentions: ['alice'] });
  assert.match(h.lastText(), /no longer an admin/);
  await h.say('!demote @carol', { user: 'boss', mentions: ['carol'] });
  assert.match(h.lastText(), /isn't an admin/);
});

test('add normalizes the number and reports each result', async () => {
  const { h, calls } = setup();
  await h.say('!add +62 812-3456-7890', { user: 'boss' });
  assert.deepEqual(calls('participants')[0].args, [GROUP, ['6281234567890@s.whatsapp.net'], 'add']);
  assert.match(h.lastText(), /@6281234567890 ✅ added/);

  h.wa.participants = async (chatId, ids) => ids.map((id) => ({ id, ok: false, status: '403' }));
  await h.say('!add 6289999999', { user: 'boss' });
  assert.match(h.lastText(), /privacy settings/);

  await h.say('!add hello', { user: 'boss' });
  assert.match(h.lastText(), /country code/);
});

test('group open/close/lock and settings commands call WhatsApp', async () => {
  const { h, calls } = setup();
  await h.say('!gc close', { user: 'boss' });
  assert.equal(h.wa.group(GROUP).announce, true);
  assert.match(h.lastText(), /closed/);
  await h.say('!group open', { user: 'boss' });
  assert.equal(h.wa.group(GROUP).announce, false);
  await h.say('!group lock', { user: 'boss' });
  assert.equal(h.wa.group(GROUP).restrict, true);
  await h.say('!group', { user: 'boss' });
  assert.match(h.lastText(), /locked/);

  await h.say('!setdesc Be kind', { user: 'boss' });
  assert.equal(h.wa.group(GROUP).desc, 'Be kind');
  await h.say('!setppgc', { user: 'boss', attachments: { self: null, quoted: media('image', Buffer.from('img')) } });
  assert.deepEqual(calls('setPicture')[0].args, [GROUP, 3]);
  await h.say('!setppgc', { user: 'boss' });
  assert.match(h.lastText(), /reply to one/);

  await h.say('!linkgc', { user: 'alice' });
  assert.match(h.lastText(), /https:\/\/chat\.whatsapp\.com\/INVITE123/);
  await h.say('!revoke', { user: 'boss' });
  assert.equal(calls('revokeInvite').length, 1);
  assert.match(h.lastText(), /https:\/\/chat\.whatsapp\.com\/NEW/);
});

test('groupinfo and listadmin', async () => {
  const { h } = setup();
  h.db.group(GROUP).welcome = true;
  await h.say('!groupinfo');
  const t = h.lastText();
  assert.match(t, /Test group/);
  assert.match(t, /Members: \*5\*/);
  assert.match(t, /Admins: \*2\*/);
  assert.match(t, /Welcome: ✅ on/);
  assert.match(t, /Max warns: \*3\*/);
  await h.say('!listadmin');
  assert.match(h.lastText(), /boss/);
  assert.equal(h.last().mentions, undefined);
});

test('tagall tags everyone except the bot; members cannot use it', async () => {
  const { h } = setup();
  await h.say('!tagall', { user: 'alice' });
  assert.match(h.lastText(), /Only group admins/);
  await h.say('!tagall meeting now', { user: 'boss' });
  const r = h.last();
  assert.deepEqual(r.mentions.sort(), ['alice', 'bob', 'boss', 'carol']);
  assert.match(r.text, /meeting now/);
  assert.match(r.text, /@carol/);
  assert.doesNotMatch(r.text, /@bot/);
});

test('hidetag and totag tag everyone without a list; tagadmin works for anyone', async () => {
  const { h } = setup();
  await h.say('!hidetag Party at 8', { user: 'boss' });
  assert.equal(h.last().text, 'Party at 8');
  assert.equal(h.last().mentions.length, 4);
  await h.say('!totag', { user: 'boss', quoted: { sender: 'bob', text: 'Read the rules', key: {} } });
  assert.equal(h.last().text, 'Read the rules');
  assert.equal(h.last().mentions.length, 4);
  await h.say('!admins someone is spamming', { user: 'alice' });
  assert.deepEqual(h.last().mentions, ['boss']);
  assert.match(h.lastText(), /someone is spamming/);
});

test('warns add up and kick at the max, then reset', async () => {
  const { h, calls } = setup();
  await h.say('!setmaxwarn 2', { user: 'boss' });
  await h.say('!warn @bob spamming', { user: 'boss', mentions: ['bob'] });
  assert.match(h.lastText(), /1\/2/);
  assert.match(h.lastText(), /spamming/);
  assert.equal(h.db.group(GROUP).warns.bob, 1);
  await h.say('!warns @bob', { user: 'alice', mentions: ['bob'] });
  assert.match(h.lastText(), /1\/2/);
  await h.say('!warn @bob', { user: 'boss', mentions: ['bob'] });
  assert.match(h.lastText(), /removed/);
  assert.deepEqual(calls('participants')[0].args, [GROUP, ['bob'], 'remove']);
  assert.equal(h.db.group(GROUP).warns.bob, undefined);

  await h.say('!warn @boss', { user: 'boss', mentions: ['boss'] });
  assert.match(h.lastText(), /Can't warn/);
  await h.say('!warn @carol', { user: 'boss', mentions: ['carol'] });
  await h.say('!unwarn @carol', { user: 'boss', mentions: ['carol'] });
  assert.equal(h.db.group(GROUP).warns.carol, undefined);
  await h.say('!warn @carol', { user: 'boss', mentions: ['carol'] });
  await h.say('!resetwarn', { user: 'boss' });
  assert.deepEqual(h.db.group(GROUP).warns, {});
});

test('welcome and goodbye messages fill in the placeholders', async () => {
  const { h } = setup();
  await h.groupUpdate('add', ['dave']);
  assert.equal(h.sentTo.length, 0, 'welcome is off by default');

  await h.say('!welcome on', { user: 'boss' });
  await h.say('!setwelcome Hi @user! Welcome to @group, member @count. Rules: @desc', { user: 'boss' });
  h.wa.group(GROUP).desc = 'no spam';
  h.wa.addMember(GROUP, 'dave');
  await h.groupUpdate('add', ['dave']);
  assert.equal(h.sentTo.length, 1);
  assert.equal(h.sentTo[0].chatId, GROUP);
  assert.equal(h.sentTo[0].reply.text, 'Hi @dave! Welcome to Test group, member 6. Rules: no spam');
  assert.deepEqual(h.sentTo[0].reply.mentions, ['dave']);

  await h.groupUpdate('remove', ['dave']);
  assert.equal(h.sentTo.length, 1, 'goodbye is off');
  await h.say('!goodbye on', { user: 'boss' });
  await h.groupUpdate('remove', ['dave']);
  assert.match(h.sentTo.at(-1).reply.text, /@dave has left \*Test group\*/);

  await h.groupUpdate('promote', ['carol']);
  assert.match(h.sentTo.at(-1).reply.text, /@carol is now admin/);

  await h.say('!welcome test', { user: 'boss' });
  assert.match(h.lastText(), /Hi @boss! Welcome to Test group/);
  await h.say('!setwelcome reset', { user: 'boss' });
  await h.say('!welcome test', { user: 'boss' });
  assert.match(h.lastText(), /welcome to \*Test group\*/);
});

test('antilink deletes other groups\' links and warns; admins and the own link are fine', async () => {
  const { h, calls } = setup();
  await h.say('!antilink on', { user: 'boss' });
  assert.equal(h.db.group(GROUP).antilink, true);

  const took = await h.say('join us https://chat.whatsapp.com/OtherGroup1234', { user: 'alice' });
  assert.equal(took, true);
  assert.equal(calls('deleteMessage').length, 1);
  assert.equal(calls('deleteMessage')[0].args[0], GROUP);
  assert.equal(calls('deleteMessage')[0].args[1].participant, 'alice');
  assert.match(h.lastText(), /Warning \*1\/3\*/);
  assert.equal(h.db.group(GROUP).warns.alice, 1);

  await h.say('https://chat.whatsapp.com/OtherGroup1234', { user: 'boss' });
  await h.say('https://chat.whatsapp.com/INVITE1234567', { user: 'owner' });
  h.wa.group(GROUP).invite = 'OwnGroupCode99';
  await h.say('our link: https://chat.whatsapp.com/OwnGroupCode99', { user: 'bob' });
  assert.equal(calls('deleteMessage').length, 1);

  await h.say('!antilink kick', { user: 'boss' });
  await h.say('https://chat.whatsapp.com/OtherGroup1234', { user: 'carol' });
  assert.equal(calls('deleteMessage').length, 2);
  assert.equal(h.wa.group(GROUP).members.has('carol'), false);
  assert.match(h.lastText(), /removed/);
});

test('disable and enable block a command in this group, resolving aliases', async () => {
  const { h } = setup();
  await h.say('!disable everyone', { user: 'boss' });
  assert.deepEqual(h.db.group(GROUP).disabled, ['tagall']);
  await h.say('!tagall', { user: 'boss' });
  assert.match(h.lastText(), /`tagall` is turned off in this group/);
  await h.say('!disabled');
  assert.match(h.lastText(), /tagall/);
  await h.say('!disable menu', { user: 'boss' });
  assert.match(h.lastText(), /can't be turned off/);
  await h.say('!disable sticker', { user: 'boss' });
  assert.ok(h.db.group(GROUP).disabled.includes('sticker'));
  await h.say('!enable tagall', { user: 'boss' });
  await h.say('!tagall', { user: 'boss' });
  assert.match(h.lastText(), /Attention/);
});

test('mutebot: only admins can use the bot', async () => {
  const { h } = setup();
  await h.say('!mutebot on', { user: 'boss' });
  const before = h.sent.length;
  await h.say('!topchat', { user: 'alice' });
  assert.equal(h.sent.length, before);
  await h.say('!topchat', { user: 'boss' });
  assert.equal(h.sent.length, before + 1);
});

test('del deletes the replied message (admins only for others\' messages)', async () => {
  const { h, calls } = setup();
  const quoted = { sender: 'bob', text: 'oops', key: { id: 'q1' }, fromBot: false };
  await h.say('!del', { user: 'alice', quoted });
  assert.match(h.lastText(), /Only group admins/);
  await h.say('!del', { user: 'boss', quoted });
  assert.deepEqual(calls('deleteMessage')[0].args, [GROUP, { id: 'q1' }]);
  await h.say('!del', { user: 'alice', isGroup: false, quoted: { ...quoted, fromBot: true, key: { id: 'q2' } } });
  assert.deepEqual(calls('deleteMessage')[1].args[1], { id: 'q2' });
});

test('poll makes a poll reply and checks the options', async () => {
  const { h } = setup();
  await h.say('!poll Movie night? | Friday | Saturday | Sunday');
  assert.deepEqual(h.last(), { poll: { name: 'Movie night?', values: ['Friday', 'Saturday', 'Sunday'] } });
  await h.say('!poll Only one | yes');
  assert.match(h.lastText(), /2 to 12 options/);
  const many = Array.from({ length: 13 }, (_, i) => `o${i}`).join(' | ');
  await h.say(`!poll Q | ${many}`);
  assert.match(h.lastText(), /2 to 12 options/);
});

test('topchat counts group messages per person', async () => {
  const { h } = setup();
  for (let i = 0; i < 3; i++) await h.say('hello', { user: 'bob' });
  await h.say('hey', { user: 'carol' });
  await h.say('!topchat', { user: 'alice' });
  const r = h.last();
  assert.match(r.text, /🥇 @bob: \*3\*/);
  assert.match(r.text, /@carol: \*1\*/);
  assert.match(r.text, /Total: \*5\*/); // alice's command counts too
  assert.deepEqual(r.mentions, ['bob', 'carol', 'alice']);
});

test('pp shows the picture, or says it is hidden', async () => {
  const { h } = setup();
  await h.say('!pp @bob', { mentions: ['bob'] });
  assert.match(h.lastText(), /no profile picture, or it's private/);
  h.wa.profilePicture = async (id) => `https://pics.example/${id}.jpg`;
  await h.say('!getpp @bob', { mentions: ['bob'] });
  assert.equal(h.last().image, 'https://pics.example/bob.jpg');
});

test('group-only commands refuse in private chat', async () => {
  const { h } = setup();
  await h.say('!tagadmin', { isGroup: false });
  assert.match(h.lastText(), /only works in groups/);
});
