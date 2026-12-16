import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, GROUP } from './helpers/harness.js';
import { createPlugins } from '../src/core/plugins.js';
import { createDb } from '../src/core/db.js';
import { toWhatsApp } from '../src/core/wa.js';

const echo = {
  category: 'tools',
  commands: [
    {
      name: 'echo', aliases: ['say'], desc: 'Repeat text', usage: '<text>', limit: 1,
      async run(ctx) {
        if (!ctx.text) {
          await ctx.reply('usage');
          return false;
        }
        await ctx.reply(ctx.text);
      },
    },
    { name: 'secret', desc: 'owner only', owner: true, run: (ctx) => ctx.reply('ok owner') },
    { name: 'vip', desc: 'premium only', premium: true, run: (ctx) => ctx.reply('ok vip') },
    { name: 'mod', desc: 'admin only', group: true, admin: true, run: (ctx) => ctx.reply('ok admin') },
    { name: 'boom', desc: 'throws', run: () => { throw new Error('kaboom'); } },
  ],
};

test('runs plugin commands and aliases', async () => {
  const h = harness({ plugins: [echo] });
  await h.say('!echo hello');
  assert.equal(h.lastText(), 'hello');
  await h.say('!say hi');
  assert.equal(h.lastText(), 'hi');
});

test('limit is charged only when the command did something', async () => {
  const h = harness({ plugins: [echo] }); // daily limit 5 in the harness
  await h.say('!echo');
  assert.equal(h.db.user('alice').limit.used, 0);
  for (let i = 0; i < 5; i++) await h.say('!echo x');
  await h.say('!echo x');
  assert.match(h.lastText(), /used all your limit/);
  await h.say('!echo x', { user: 'owner' });
  assert.equal(h.lastText(), 'x');
});

test('limit refills the next day and bonus limit is used after the daily one', async () => {
  const h = harness({ plugins: [echo] });
  h.db.user('alice').bonusLimit = 1;
  for (let i = 0; i < 6; i++) await h.say('!echo x');
  assert.equal(h.lastText(), 'x');
  assert.equal(h.db.user('alice').bonusLimit, 0);
  await h.say('!echo x');
  assert.match(h.lastText(), /used all your limit/);
  await h.advance(24 * 60 * 60 * 1000);
  await h.say('!echo again');
  assert.equal(h.lastText(), 'again');
});

test('owner, premium and admin checks', async () => {
  const h = harness({ plugins: [echo] });
  await h.say('!secret');
  assert.match(h.lastText(), /Only the bot owner/);
  await h.say('!secret', { user: 'owner' });
  assert.equal(h.lastText(), 'ok owner');
  await h.say('!vip');
  assert.match(h.lastText(), /premium/);
  h.db.user('alice').premiumUntil = h.now() + 1000;
  await h.say('!vip');
  assert.equal(h.lastText(), 'ok vip');
  await h.say('!mod');
  assert.match(h.lastText(), /Only group admins/);
  h.wa.addMember(GROUP, 'alice', 'admin');
  h.router.clearMetaCache(GROUP);
  await h.say('!mod');
  assert.equal(h.lastText(), 'ok admin');
  await h.say('!mod', { isGroup: false });
  assert.match(h.lastText(), /only works in groups/);
});

test('banned users, self mode, muted groups and disabled commands', async () => {
  const h = harness({ plugins: [echo] });
  h.db.user('alice').banned = true;
  const before = h.sent.length;
  await h.say('!echo hi');
  await h.say('!hunt');
  assert.equal(h.sent.length, before);
  h.db.user('alice').banned = false;

  h.db.settings.self = true;
  await h.say('!echo hi');
  assert.equal(h.sent.length, before);
  await h.say('!echo boss', { user: 'owner' });
  assert.equal(h.lastText(), 'boss');
  h.db.settings.self = false;

  h.db.group(GROUP).muted = true;
  await h.say('!echo hi');
  assert.equal(h.lastText(), 'boss');
  h.db.group(GROUP).muted = false;

  h.db.group(GROUP).disabled.push('echo');
  await h.say('!say hi');
  assert.match(h.lastText(), /turned off in this group/);
});

test('errors in a command are reported, not thrown', async () => {
  const h = harness({ plugins: [echo] });
  await h.say('!boom');
  assert.match(h.lastText(), /Something went wrong: kaboom/);
});

test('menu lists categories, a category, and one command', async () => {
  const h = harness({ plugins: [echo] });
  await h.say('!menu');
  assert.match(h.lastText(), /TEST BOT/);
  assert.match(h.lastText(), /!menu tools/);
  assert.match(h.lastText(), /!menu rpg/);
  await h.say('!menu tools');
  assert.match(h.lastText(), /!echo <text>/);
  await h.say('!menu say');
  assert.match(h.lastText(), /Repeat text/);
  assert.match(h.lastText(), /Uses 1 limit/);
  await h.say('rpg help');
  assert.match(h.lastText(), /RPG COMMANDS/);
  await h.say('!rpg');
  assert.match(h.lastText(), /RPG COMMANDS/);
});

test('onMessage sees every message and can take it', async () => {
  const seen = [];
  const watcher = {
    commands: [],
    async onMessage(ctx) {
      seen.push([ctx.text, ctx.isCommand]);
      if (ctx.text === 'secret word') {
        await ctx.reply('you found it');
        return true;
      }
      return false;
    },
  };
  const h = harness({ plugins: [watcher, echo] });
  assert.equal(await h.say('just chatting'), false);
  assert.equal(await h.say('secret word'), true);
  assert.equal(h.lastText(), 'you found it');
  await h.say('!echo x');
  assert.deepEqual(seen, [['just chatting', false], ['secret word', false], ['!echo x', true]]);
});

test('group updates reach plugins', async () => {
  const joins = [];
  const welcome = { commands: [], onGroupUpdate: async (ctx) => { joins.push(ctx.event); await ctx.send(`hi ${ctx.event.participants[0]}`); } };
  const h = harness({ plugins: [welcome] });
  await h.groupUpdate('add', ['bob']);
  assert.equal(joins[0].action, 'add');
  assert.deepEqual(h.sentTo[0], { chatId: GROUP, reply: { text: 'hi bob' } });
});

test('duplicate command names are refused', () => {
  const a = { file: 'a.js', commands: [{ name: 'x', run() {} }] };
  const b = { file: 'b.js', commands: [{ name: 'y', aliases: ['x'], run() {} }] };
  assert.throws(() => createPlugins({ plugins: [a, b], db: createDb(), config: {} }), /used twice/);
});

test('plugin names may not clash with built-in commands', () => {
  const bad = { commands: [{ name: 'hunt', run() {} }] };
  assert.throws(() => harness({ plugins: [bad] }), /clash/);
});

test('owners can be phone numbers in any format', () => {
  const p = createPlugins({ plugins: [], db: createDb(), config: { owners: ['+62 812-3456-789'] } });
  assert.equal(p.isOwnerId('628123456789@s.whatsapp.net'), true);
  assert.equal(p.isOwnerId('628123456780@s.whatsapp.net'), false);
});

test('replies become Baileys messages', () => {
  assert.deepEqual(toWhatsApp({ text: 'hi', mentions: ['a'] }), { text: 'hi', mentions: ['a'] });
  assert.deepEqual(toWhatsApp({ image: 'http://x/y.png', caption: 'c' }), { image: { url: 'http://x/y.png' }, caption: 'c' });
  const buf = Buffer.from('a');
  assert.deepEqual(toWhatsApp({ audio: buf, ptt: true }), { audio: buf, mimetype: 'audio/ogg; codecs=opus', ptt: true });
  assert.equal(toWhatsApp({ document: buf, fileName: 'a.json', mimetype: 'application/json' }).fileName, 'a.json');
  assert.deepEqual(toWhatsApp({ poll: { name: 'Q', values: ['a', 'b'] } }), { poll: { name: 'Q', values: ['a', 'b'], selectableCount: 1 } });
  assert.match(toWhatsApp({ contact: { name: 'Boss', number: '62812' } }).contacts.contacts[0].vcard, /waid=62812/);
});
