// Small group tools: delete a message, make a poll, see someone's profile picture.
import { tag, canAdmin } from './lib/group-utils.js';

export default {
  category: 'group',
  commands: [
    {
      name: 'del',
      aliases: ['delete', 'hapus', 'unsend'],
      desc: 'Delete the message you reply to',
      usage: '(reply to a message)',
      async run(ctx) {
        const q = ctx.quoted;
        if (!q?.key) return ctx.reply(`🗑️ Reply to a message with \`${ctx.prefix}del\` to delete it.`), false;
        if (!ctx.wa) return ctx.reply("❌ I can't delete messages here."), false;
        if (ctx.isGroup) {
          if (!(await canAdmin(ctx))) return ctx.reply('🛡️ Only group admins can delete messages.'), false;
          if (!q.fromBot && !(await ctx.isBotAdmin())) return ctx.reply("🛡️ Make me a group admin so I can delete other people's messages."), false;
        } else if (!q.fromBot) {
          return ctx.reply('🗑️ I can only delete my own messages here.'), false;
        }
        await ctx.wa.deleteMessage(ctx.chatId, q.key);
      },
    },
    {
      name: 'poll',
      aliases: ['polling', 'survey', 'voting'],
      desc: 'Make a poll (2 to 12 options)',
      usage: '<question> | <option 1> | <option 2> ...',
      example: 'poll Movie night? | Friday | Saturday | Sunday',
      async run(ctx) {
        const parts = ctx.text.split('|').map((s) => s.trim()).filter(Boolean);
        const [name, ...rest] = parts;
        const values = [...new Set(rest)];
        if (!name || values.length < 2 || values.length > 12) {
          return ctx.reply([
            '📊 Write a question and 2 to 12 options, separated by `|`.',
            `Example: \`${ctx.prefix}poll Movie night? | Friday | Saturday | Sunday\``,
          ].join('\n')), false;
        }
        if (name.length > 255 || values.some((v) => v.length > 100)) {
          return ctx.reply('📊 Keep the question under 255 characters and each option under 100.'), false;
        }
        await ctx.reply({ poll: { name, values } });
      },
    },
    {
      name: 'pp',
      aliases: ['getpp', 'pfp', 'profilepic'],
      desc: "Show someone's profile picture",
      usage: '[@user]',
      async run(ctx) {
        const id = ctx.target() || ctx.userId;
        if (!ctx.wa) return ctx.reply("❌ I can't look up profile pictures here."), false;
        const url = await ctx.wa.profilePicture(id);
        if (!url) return ctx.reply({ text: `🙈 ${tag(id)} has no profile picture, or it's private.`, mentions: [id] }), false;
        await ctx.reply({ image: url, caption: `🖼️ Profile picture of ${tag(id)}`, mentions: [id] });
      },
    },
  ],
};
