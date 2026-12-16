// Antilink: deletes invite links to other WhatsApp groups, warns the sender (or removes them in kick mode).
import { tag, addWarn, isBot, groupData } from './lib/group-utils.js';

const INVITE = /chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,})/gi;

/** Invite codes found in a text. */
export function inviteCodes(text) {
  return [...String(text || '').matchAll(INVITE)].map((m) => m[1]);
}

/** This group's own invite code, if the bot can know it. Asked fresh each time (links are rare, and it can be reset). */
async function ownCode(ctx) {
  const d = groupData(ctx.group);
  try {
    d.inviteCode = await ctx.wa.inviteCode(ctx.chatId);
  } catch {
    // couldn't ask: use the last one we saw
  }
  return d.inviteCode || null;
}

export default {
  category: 'group',
  commands: [
    {
      name: 'antilink',
      aliases: ['antilinkgc', 'antilinkgroup'],
      desc: 'Delete links to other WhatsApp groups (kick mode removes the sender)',
      usage: 'on|off|kick',
      group: true,
      admin: true,
      async run(ctx) {
        const g = ctx.group;
        const word = (ctx.args[0] || '').toLowerCase();
        if (['on', 'aktif', 'delete', 'warn'].includes(word)) {
          g.antilink = true;
          g.antilinkKick = false;
        } else if (['kick', 'tendang'].includes(word)) {
          g.antilink = true;
          g.antilinkKick = true;
        } else if (['off', 'mati'].includes(word)) {
          g.antilink = false;
          g.antilinkKick = false;
        } else {
          const now = g.antilink ? (g.antilinkKick ? '✅ on (kick)' : '✅ on (delete + warn)') : '❌ off';
          return ctx.reply([
            `🔗 Antilink: ${now}`,
            '',
            `\`${ctx.prefix}antilink on\` · delete group links and warn the sender`,
            `\`${ctx.prefix}antilink kick\` · delete and remove the sender`,
            `\`${ctx.prefix}antilink off\``,
            '_Admins can always post links. The bot must be admin to delete messages._',
          ].join('\n')), false;
        }
        ctx.db.save();
        const warnAdmin = g.antilink && !(await ctx.isBotAdmin()) ? '\n⚠️ Make me an admin so I can delete the links.' : '';
        await ctx.reply(
          (!g.antilink ? '❌ Antilink is *off*.' : g.antilinkKick ? '✅ Antilink is *on* (kick mode): group links get deleted and the sender removed.' : '✅ Antilink is *on*: group links get deleted and the sender warned.') + warnAdmin,
        );
      },
    },
  ],

  async onMessage(ctx) {
    const g = ctx.group;
    if (!g?.antilink || !ctx.wa || ctx.msg.fromMe) return false;
    const codes = inviteCodes(ctx.text);
    if (!codes.length) return false;
    const id = ctx.userId;
    if (ctx.isOwner || isBot(ctx, id) || (await ctx.isAdmin())) return false;
    const botAdmin = await ctx.isBotAdmin();
    if (botAdmin) {
      const own = await ownCode(ctx);
      if (own && codes.every((c) => c === own)) return false; // only this group's own link
    }
    if (!botAdmin) {
      await ctx.reply({ text: `🔗 ${tag(id)}, links to other groups aren't allowed here.\n_(Make me an admin so I can delete them.)_`, mentions: [id] });
      return true;
    }
    if (ctx.msg.key) await ctx.wa.deleteMessage(ctx.chatId, ctx.msg.key).catch(() => {});
    if (g.antilinkKick) {
      const [r] = await ctx.wa.participants(ctx.chatId, [id], 'remove').catch(() => [{ ok: false }]);
      ctx.plugins.clearMetaCache(ctx.chatId);
      await ctx.reply({
        text: r?.ok ? `🔗 ${tag(id)} sent a link to another group and was removed. 👢` : `🔗 Deleted a group link from ${tag(id)}, but I couldn't remove them.`,
        mentions: [id],
      });
      return true;
    }
    const res = await addWarn(ctx, id, 'sent a group link');
    const lines = [`🔗 ${tag(id)}, links to other groups aren't allowed here. Message deleted.`, `⚠️ Warning *${res.count}/${res.max}*`];
    if (res.kicked) lines.push('👢 That was the last warning, so they were removed.');
    await ctx.reply({ text: lines.join('\n'), mentions: [id] });
    return true;
  },
};
