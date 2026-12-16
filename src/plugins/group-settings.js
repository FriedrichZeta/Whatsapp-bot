// Group settings: open/close the chat, lock info, name, description, picture, invite link, group info.
import { tag, short, adminsOf, yesNo, isBot } from './lib/group-utils.js';

const MODES = {
  open: ['not_announcement', '🔓 The group is *open*: everyone can send messages.'],
  buka: 'open',
  unmute: 'open',
  close: ['announcement', '🔒 The group is *closed*: only admins can send messages.'],
  tutup: 'close',
  mute: 'close',
  lock: ['locked', '🔐 Group info is *locked*: only admins can edit it.'],
  kunci: 'lock',
  unlock: ['unlocked', '🔓 Group info is *unlocked*: everyone can edit it.'],
  bukakunci: 'unlock',
};
const link = (code) => `https://chat.whatsapp.com/${code}`;
const fmtDate = (sec) => (sec ? new Date(sec * 1000).toISOString().slice(0, 10) : 'unknown');

export default {
  category: 'group',
  commands: [
    {
      name: 'group',
      aliases: ['gc', 'grup', 'gcset'],
      desc: 'Open/close the chat or lock/unlock group info',
      usage: 'open|close|lock|unlock',
      group: true,
      admin: true,
      botAdmin: true,
      async run(ctx) {
        const word = (ctx.args[0] || '').toLowerCase();
        let mode = MODES[word];
        if (typeof mode === 'string') mode = MODES[mode];
        if (!mode) {
          const meta = await ctx.groupMeta(true);
          return ctx.reply([
            '⚙️ *Group settings*',
            `💬 Chat: ${meta?.announce ? '🔒 closed (admins only)' : '🔓 open'}`,
            `✏️ Info: ${meta?.restrict ? '🔐 locked (admins only)' : '🔓 anyone can edit'}`,
            '',
            `\`${ctx.prefix}group open\` · everyone can chat`,
            `\`${ctx.prefix}group close\` · only admins can chat`,
            `\`${ctx.prefix}group lock\` · only admins edit info`,
            `\`${ctx.prefix}group unlock\` · everyone edits info`,
          ].join('\n')), false;
        }
        await ctx.wa.setting(ctx.chatId, mode[0]);
        ctx.plugins.clearMetaCache(ctx.chatId);
        await ctx.reply(mode[1]);
      },
    },
    {
      name: 'setname',
      aliases: ['setnamegc', 'setsubject', 'gantinama'],
      desc: 'Change the group name',
      usage: '<new name>',
      group: true,
      admin: true,
      botAdmin: true,
      async run(ctx) {
        const name = ctx.text || ctx.quoted?.text?.trim();
        if (!name) return ctx.reply(`✏️ What should the group be called?\nExample: \`${ctx.prefix}setname Weekend Squad\``), false;
        if (name.length > 100) return ctx.reply('✏️ That name is too long (100 characters max).'), false;
        await ctx.wa.setSubject(ctx.chatId, name);
        await ctx.reply(`✅ Group name changed to *${name}*`);
      },
    },
    {
      name: 'setdesc',
      aliases: ['setdescgc', 'setdeskripsi', 'setdescription'],
      desc: 'Change the group description',
      usage: '<text>',
      group: true,
      admin: true,
      botAdmin: true,
      async run(ctx) {
        const desc = ctx.text || ctx.quoted?.text?.trim();
        if (!desc) return ctx.reply(`📝 Write the new description.\nExample: \`${ctx.prefix}setdesc Be kind. No spam.\``), false;
        if (desc.length > 2048) return ctx.reply('📝 That description is too long (2048 characters max).'), false;
        await ctx.wa.setDescription(ctx.chatId, desc);
        await ctx.reply('✅ Group description updated.');
      },
    },
    {
      name: 'setppgc',
      aliases: ['setppgroup', 'setgcpp', 'setgroupicon'],
      desc: 'Change the group picture (send or reply to an image)',
      usage: '(reply to an image)',
      group: true,
      admin: true,
      botAdmin: true,
      async run(ctx) {
        const img = [ctx.attachments.self, ctx.attachments.quoted].find((a) => a?.type === 'image');
        if (!img) return ctx.reply(`🖼️ Send an image with \`${ctx.prefix}setppgc\` as the caption, or reply to one.`), false;
        const buffer = await img.download();
        await ctx.wa.setPicture(ctx.chatId, buffer);
        await ctx.reply('✅ Group picture updated.');
      },
    },
    {
      name: 'linkgc',
      aliases: ['linkgroup', 'gclink', 'linkgrup'],
      desc: 'Get the group invite link',
      group: true,
      botAdmin: true,
      async run(ctx) {
        const code = await ctx.wa.inviteCode(ctx.chatId);
        const meta = await ctx.groupMeta();
        await ctx.reply(`🔗 *${meta?.subject || 'Group'}* invite link:\n${link(code)}`);
      },
    },
    {
      name: 'revoke',
      aliases: ['resetlink', 'revokelink', 'newlink'],
      desc: 'Reset the invite link (the old one stops working)',
      group: true,
      admin: true,
      botAdmin: true,
      async run(ctx) {
        const code = await ctx.wa.revokeInvite(ctx.chatId);
        await ctx.reply(`♻️ The old link no longer works. New link:\n${link(code || (await ctx.wa.inviteCode(ctx.chatId)))}`);
      },
    },
    {
      name: 'groupinfo',
      aliases: ['infogc', 'gcinfo', 'infogrup', 'infogroup'],
      desc: 'Info about this group and the bot settings here',
      group: true,
      async run(ctx) {
        const meta = await ctx.groupMeta(true);
        if (!meta) return ctx.reply("❌ I can't read this group's info right now."), false;
        const g = ctx.group;
        const admins = adminsOf(meta);
        const mentions = meta.owner ? [meta.owner] : [];
        const text = [
          `👥 *${meta.subject}*`,
          meta.desc ? `📝 ${meta.desc.length > 300 ? `${meta.desc.slice(0, 300)}…` : meta.desc}` : '📝 _No description_',
          '',
          `👤 Members: *${meta.participants.length}*`,
          `🛡️ Admins: *${admins.length}*`,
          `👑 Created by: ${meta.owner ? tag(meta.owner) : 'unknown'}`,
          `📅 Created: ${fmtDate(meta.creation)}`,
          `💬 Chat: ${meta.announce ? 'admins only' : 'everyone'} · ✏️ Info: ${meta.restrict ? 'admins only' : 'everyone'}`,
          '',
          '⚙️ *Bot settings here*',
          `👋 Welcome: ${yesNo(g.welcome)} · Goodbye: ${yesNo(g.goodbye)}`,
          `🔗 Antilink: ${g.antilink ? (g.antilinkKick ? '✅ on (kick)' : '✅ on') : '❌ off'}`,
          `🔇 Admin-only bot: ${yesNo(g.muted)}`,
          `⚠️ Max warns: *${g.maxWarns}*`,
          `🚫 Turned off: ${g.disabled.length ? g.disabled.map((c) => `\`${c}\``).join(', ') : 'nothing'}`,
        ].join('\n');
        await ctx.reply({ text, mentions });
      },
    },
    {
      name: 'listadmin',
      aliases: ['adminlist', 'listadmins'],
      desc: 'List the group admins (without tagging them)',
      group: true,
      async run(ctx) {
        const meta = await ctx.groupMeta();
        const admins = adminsOf(meta);
        if (!admins.length) return ctx.reply('🛡️ This group has no admins.'), false;
        const rows = admins.map((p, i) => `${i + 1}. ${short(p.id)}${p.admin === 'superadmin' ? ' 👑' : ''}${isBot(ctx, p.id) ? ' 🤖 (me)' : ''}`);
        await ctx.reply(`🛡️ *Admins of ${meta.subject}* (${admins.length})\n${rows.join('\n')}\n\nNeed them? \`${ctx.prefix}tagadmin <problem>\``);
      },
    },
  ],
};
