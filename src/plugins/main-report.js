// Send a bug report or a feature request straight to the bot owner(s).
import { formatDuration } from '../core/plugins.js';
import { ownerNumbers, privateId, tag } from './lib/main-util.js';

const COOLDOWN = 5 * 60 * 1000;
const MIN_TEXT = 5;
const MAX_TEXT = 1000;

function forwarder(kind) {
  const title = kind === 'report' ? '🐞 *Bug report*' : '💡 *Request*';
  return async (ctx) => {
    const x = ctx.prefix;
    const text = ctx.text.slice(0, MAX_TEXT);
    if (text.length < MIN_TEXT) {
      const example = kind === 'report' ? 'the sticker command sends a blank image' : 'please add a weather command';
      await ctx.reply(`✍️ Tell us a bit more: \`${x}${ctx.command} <message>\`\nExample: \`${x}${ctx.command} ${example}\``);
      return false;
    }
    const owners = ownerNumbers(ctx.config);
    if (!owners.length) {
      await ctx.reply('😕 This bot has no owner number set up, so there is nobody to send it to.');
      return false;
    }
    const data = (ctx.user.data.main ||= {});
    const wait = (data.lastReport || 0) + COOLDOWN - ctx.now();
    if (wait > 0 && !ctx.isOwner) {
      await ctx.reply(`⏳ You just sent one. You can send another in ${formatDuration(wait)}.`);
      return false;
    }
    let where = 'private chat';
    if (ctx.isGroup) {
      const meta = await ctx.groupMeta().catch(() => null);
      where = `group *${meta?.subject || 'unknown'}* (${ctx.chatId})`;
    }
    const msg = [title, '', `👤 From: ${tag(ctx.userId)} (${ctx.userName})`, `📍 Where: ${where}`, '', text].join('\n');
    for (const n of owners) await ctx.sendTo(privateId(n), { text: msg, mentions: [ctx.userId] });
    data.lastReport = ctx.now();
    ctx.db.save();
    await ctx.reply(
      kind === 'report'
        ? '✅ Thanks! Your report was sent to the owner. 🛠️'
        : '✅ Thanks! Your idea was sent to the owner. 💡',
    );
  };
}

export default {
  category: 'main',
  commands: [
    {
      name: 'report',
      aliases: ['bug'],
      desc: 'Report a bug or problem to the owner',
      usage: '<what went wrong>',
      run: forwarder('report'),
    },
    {
      name: 'request',
      aliases: ['saran'],
      desc: 'Suggest a feature to the owner',
      usage: '<your idea>',
      run: forwarder('request'),
    },
  ],
};
