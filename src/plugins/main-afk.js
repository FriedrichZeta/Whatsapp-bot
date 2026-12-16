// AFK: tell the group you're away. When someone tags you (or replies to you) the bot says you're AFK;
// your next message brings you back.
import { formatDuration } from '../core/plugins.js';
import { tag } from './lib/main-util.js';

const NOTICE_EVERY = 60_000; // tell a chat about the same AFK person at most once a minute
const MAX_REASON = 200;

// chat|person -> when we last said they're AFK. Kept per bot database, so separate bots don't share it.
const noticed = new WeakMap();
function lastNotices(db) {
  if (!noticed.has(db)) noticed.set(db, new Map());
  return noticed.get(db);
}

const reasonText = (afk) => (afk.reason ? `\n📝 Reason: ${afk.reason}` : '');

export default {
  category: 'main',
  commands: [
    {
      name: 'afk',
      desc: "Go AFK: the bot tells people who tag you that you're away",
      usage: '[reason]',
      async run(ctx) {
        const reason = ctx.text.slice(0, MAX_REASON);
        ctx.user.afk = { since: ctx.now(), reason };
        ctx.db.save();
        await ctx.reply({
          text: `😴 ${tag(ctx.userId)} is now AFK.${reason ? `\n📝 Reason: ${reason}` : ''}\n_Send any message to come back._`,
          mentions: [ctx.userId],
        });
      },
    },
    {
      name: 'listafk',
      aliases: ['afklist'],
      desc: 'Who is AFK in this group',
      group: true,
      async run(ctx) {
        const meta = await ctx.groupMeta(true).catch(() => null); // fresh: new members may be AFK too
        const people = (meta?.participants || [])
          .map((p) => {
            const u = (p.ids || [p.id]).map((id) => ctx.db.findUser(id)).find((x) => x?.afk);
            return u ? { id: p.id, afk: u.afk } : null;
          })
          .filter(Boolean)
          .sort((a, b) => a.afk.since - b.afk.since);
        if (!people.length) {
          await ctx.reply('😃 Nobody here is AFK right now.');
          return;
        }
        const rows = people.map(
          (p, i) => `${i + 1}. ${tag(p.id)} · ${formatDuration(ctx.now() - p.afk.since)}${p.afk.reason ? `\n   📝 ${p.afk.reason}` : ''}`,
        );
        await ctx.reply({ text: `😴 *AFK in this group* (${people.length})\n\n${rows.join('\n')}`, mentions: people.map((p) => p.id) });
      },
    },
  ],

  async onMessage(ctx) {
    if (ctx.user.banned || (ctx.settings.self && !ctx.isOwner)) return false; // the bot ignores them anyway
    // Back from AFK (but not when the message is the !afk command itself).
    if (ctx.user.afk && !(ctx.isCommand && ctx.plugins.find(ctx.command || '')?.name === 'afk')) {
      const away = formatDuration(ctx.now() - ctx.user.afk.since);
      ctx.user.afk = null;
      ctx.db.save();
      await ctx.reply({ text: `👋 Welcome back, ${tag(ctx.userId)}! You were AFK for ${away}.`, mentions: [ctx.userId] });
    }

    // Someone tagged an AFK person or replied to one of their messages.
    const ids = [...new Set([...(ctx.mentions || []), ctx.quoted?.sender].filter(Boolean))].filter(
      (id) => id !== ctx.userId,
    );
    if (!ids.length) return false;
    const seen = lastNotices(ctx.db);
    for (const id of ids) {
      const afk = ctx.db.findUser(id)?.afk;
      if (!afk) continue;
      const key = `${ctx.chatId}|${id}`;
      if (ctx.now() - (seen.get(key) ?? -Infinity) < NOTICE_EVERY) continue;
      seen.set(key, ctx.now());
      await ctx.reply({
        text: `🤫 ${tag(id)} is AFK (for ${formatDuration(ctx.now() - afk.since)}).${reasonText(afk)}`,
        mentions: [id],
      });
    }
    return false;
  },
};
