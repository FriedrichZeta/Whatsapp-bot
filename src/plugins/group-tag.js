// Tagging: call everyone (with or without a visible list), re-send a message tagging everyone, call the admins.
import { tag, adminsOf, isBot } from './lib/group-utils.js';

/** Every member except the bot. */
async function everyone(ctx) {
  const meta = await ctx.groupMeta();
  return (meta?.participants || []).filter((p) => !isBot(ctx, p.id) && !p.ids?.some((id) => isBot(ctx, id))).map((p) => p.id);
}

export default {
  category: 'group',
  commands: [
    {
      name: 'tagall',
      aliases: ['everyone', 'tagsemua', 'mentionall'],
      desc: 'Tag every member with a list',
      usage: '[message]',
      group: true,
      admin: true,
      async run(ctx) {
        const ids = await everyone(ctx);
        if (!ids.length) return ctx.reply('👥 There is nobody to tag here.'), false;
        const lines = ['📢 *Attention, everyone!*'];
        if (ctx.text) lines.push('', `💬 ${ctx.text}`);
        lines.push('', ...ids.map((id) => `• ${tag(id)}`), '', `_${ids.length} member${ids.length === 1 ? '' : 's'} · called by ${ctx.userName}_`);
        const text = lines.join('\n');
        await ctx.reply({ text, mentions: ids });
      },
    },
    {
      name: 'hidetag',
      aliases: ['ht', 'announce', 'pengumuman'],
      desc: 'Send a message that notifies everyone, without a visible list',
      usage: '<message>',
      group: true,
      admin: true,
      async run(ctx) {
        const text = ctx.text || ctx.quoted?.text;
        if (!text) return ctx.reply(`📣 What should I announce?\nExample: \`${ctx.prefix}hidetag Meeting at 8pm!\``), false;
        await ctx.reply({ text, mentions: await everyone(ctx) });
      },
    },
    {
      name: 'totag',
      aliases: ['retag'],
      desc: 'Re-send the message you reply to, tagging everyone',
      usage: '(reply to a message)',
      group: true,
      admin: true,
      async run(ctx) {
        const text = ctx.quoted?.text?.trim();
        if (!text) return ctx.reply(`↩️ Reply to a text message with \`${ctx.prefix}totag\` and I'll send it again, notifying everyone.`), false;
        await ctx.reply({ text, mentions: await everyone(ctx) });
      },
    },
    {
      name: 'tagadmin',
      aliases: ['admins', 'calladmin', 'panggiladmin'],
      desc: 'Call the admins (for reporting a problem)',
      usage: '[what happened]',
      group: true,
      async run(ctx) {
        const meta = await ctx.groupMeta();
        const ids = adminsOf(meta).map((p) => p.id).filter((id) => !isBot(ctx, id));
        if (!ids.length) return ctx.reply('🛡️ There are no admins to call here.'), false;
        const lines = [`🚨 *${ctx.userName}* is calling the admins!`];
        if (ctx.text) lines.push(`💬 ${ctx.text}`);
        lines.push('', ...ids.map((id) => `🛡️ ${tag(id)}`));
        await ctx.reply({ text: lines.join('\n'), mentions: ids });
      },
    },
  ],
};
