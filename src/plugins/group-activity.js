// Chat activity: counts messages per member in each group, and shows the most active people.
import { tag, isBot } from './lib/group-utils.js';

const MEDALS = ['🥇', '🥈', '🥉'];

export default {
  category: 'group',
  commands: [
    {
      name: 'topchat',
      aliases: ['statsgc', 'topchats', 'chatstats'],
      desc: 'The 10 most active members (messages sent)',
      group: true,
      async run(ctx) {
        const rows = Object.entries(ctx.group.chats).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
        if (!rows.length) return ctx.reply("📊 I haven't counted any messages in this group yet. Start chatting!");
        const total = rows.reduce((s, [, n]) => s + n, 0);
        const top = rows.slice(0, 10);
        const lines = top.map(([id, n], i) => `${MEDALS[i] || `${i + 1}.`} ${tag(id)}: *${n}* (${Math.round((n / total) * 100)}%)`);
        await ctx.reply({
          text: `📊 *Top chatters*\n\n${lines.join('\n')}\n\n💬 Total: *${total}* messages from *${rows.length}* member${rows.length === 1 ? '' : 's'}`,
          mentions: top.map(([id]) => id),
        });
      },
    },
  ],

  async onMessage(ctx) {
    if (!ctx.isGroup || !ctx.group || ctx.msg.fromMe || isBot(ctx, ctx.userId)) return false;
    ctx.group.chats[ctx.userId] = (ctx.group.chats[ctx.userId] || 0) + 1;
    return false; // never take the message: just counting
  },
};
