// Owner tools for people: premium, bans and limits.
import { formatDuration } from '../core/plugins.js';
import { dayOf } from '../core/db.js';
import { DAY, dateTimeOf, parseTarget, tag } from './lib/main-util.js';

const PERMANENT = new Set(['permanent', 'perm', 'permanen', 'forever', 'lifetime', '-1']);
const MAX_DAYS = 3650;

/** Reads the person a command is for, or replies with the usage and returns null. */
async function targetOrHint(ctx, usage) {
  const t = parseTarget(ctx);
  if (!t.id) {
    await ctx.reply(`${t.error ? `❌ ${t.error}\n` : ''}👉 \`${ctx.prefix}${ctx.command} ${usage}\`\nTag someone, reply to their message, or type their number.`);
    return null;
  }
  return t;
}

const timeLeft = (ctx, u) => (u.premiumUntil === -1 ? 'permanent' : `${formatDuration(u.premiumUntil - ctx.now())} left`);

export default {
  category: 'owner',
  commands: [
    {
      name: 'addprem',
      aliases: ['addpremium'],
      desc: 'Give someone premium for some days (or permanent)',
      usage: '@user|number <days|permanent>',
      owner: true,
      async run(ctx) {
        const t = await targetOrHint(ctx, '@user|number <days|permanent>');
        if (!t) return false;
        const arg = (t.rest[0] || '').toLowerCase();
        const days = Number(arg);
        if (!PERMANENT.has(arg) && !(Number.isInteger(days) && days > 0 && days <= MAX_DAYS)) {
          await ctx.reply(`👉 \`${ctx.prefix}addprem @user <days|permanent>\` (days: 1-${MAX_DAYS})`);
          return false;
        }
        const u = ctx.db.user(t.id);
        if (PERMANENT.has(arg)) {
          u.premiumUntil = -1;
        } else if (u.premiumUntil === -1) {
          await ctx.reply(`⭐ ${tag(t.id)} already has permanent premium.`);
          return false;
        } else {
          const from = Math.max(ctx.now(), u.premiumUntil || 0); // extends an active premium
          u.premiumUntil = from + days * DAY;
        }
        ctx.db.save();
        const how = u.premiumUntil === -1 ? '*permanent* premium' : `premium until *${dateTimeOf(u.premiumUntil)}*`;
        await ctx.reply({ text: `⭐ ${tag(t.id)} now has ${how}.`, mentions: [t.id] });
        await ctx
          .sendTo(t.id, `🎉 You got ${how} on ${ctx.config.botName || 'the bot'}!\nNo more daily limit, and ⭐ commands are unlocked. Enjoy! ✨`)
          .catch(() => {});
      },
    },
    {
      name: 'delprem',
      aliases: ['delpremium'],
      desc: "Remove someone's premium",
      usage: '@user|number',
      owner: true,
      async run(ctx) {
        const t = await targetOrHint(ctx, '@user|number');
        if (!t) return false;
        const u = ctx.db.findUser(t.id);
        if (!u || !ctx.isPremiumUser(u)) {
          await ctx.reply({ text: `${tag(t.id)} doesn't have premium.`, mentions: [t.id] });
          return false;
        }
        u.premiumUntil = 0;
        ctx.db.save();
        await ctx.reply({ text: `🗑️ Premium removed from ${tag(t.id)}.`, mentions: [t.id] });
        await ctx.sendTo(t.id, '⭐ Your premium has ended. Thanks for your support! 💛').catch(() => {});
      },
    },
    {
      name: 'listprem',
      aliases: ['premlist'],
      desc: 'Everyone with premium',
      owner: true,
      async run(ctx) {
        const list = ctx.db.users().filter((u) => ctx.isPremiumUser(u));
        if (!list.length) {
          await ctx.reply('⭐ Nobody has premium yet.');
          return;
        }
        list.sort((a, b) => (a.premiumUntil === -1 ? Infinity : a.premiumUntil) - (b.premiumUntil === -1 ? Infinity : b.premiumUntil));
        const rows = list.map((u, i) => `${i + 1}. ${tag(u.id)} · ${timeLeft(ctx, u)}`);
        await ctx.reply({ text: `⭐ *Premium users* (${list.length})\n\n${rows.join('\n')}`, mentions: list.map((u) => u.id) });
      },
    },
    {
      name: 'ban',
      desc: 'Ban someone from using the bot',
      usage: '@user|number [reason]',
      owner: true,
      async run(ctx) {
        const t = await targetOrHint(ctx, '@user|number [reason]');
        if (!t) return false;
        if (ctx.isOwnerId(t.id) || ctx.wa?.botIds().includes(t.id)) {
          await ctx.reply("🙅 You can't ban an owner or the bot itself.");
          return false;
        }
        const u = ctx.db.user(t.id);
        if (u.banned) {
          await ctx.reply({ text: `🚫 ${tag(t.id)} is already banned.`, mentions: [t.id] });
          return false;
        }
        u.banned = true;
        u.banReason = t.rest.join(' ').slice(0, 200);
        ctx.db.save();
        await ctx.reply({
          text: `🚫 ${tag(t.id)} is banned and will be ignored by the bot.${u.banReason ? `\n📝 Reason: ${u.banReason}` : ''}`,
          mentions: [t.id],
        });
      },
    },
    {
      name: 'unban',
      desc: 'Let a banned person use the bot again',
      usage: '@user|number',
      owner: true,
      async run(ctx) {
        const t = await targetOrHint(ctx, '@user|number');
        if (!t) return false;
        const u = ctx.db.findUser(t.id);
        if (!u?.banned) {
          await ctx.reply({ text: `${tag(t.id)} isn't banned.`, mentions: [t.id] });
          return false;
        }
        u.banned = false;
        u.banReason = '';
        ctx.db.save();
        await ctx.reply({ text: `✅ ${tag(t.id)} can use the bot again.`, mentions: [t.id] });
      },
    },
    {
      name: 'listban',
      aliases: ['banlist'],
      desc: 'Everyone who is banned',
      owner: true,
      async run(ctx) {
        const list = ctx.db.users().filter((u) => u.banned);
        if (!list.length) {
          await ctx.reply('✅ Nobody is banned.');
          return;
        }
        const rows = list.map((u, i) => `${i + 1}. ${tag(u.id)}${u.banReason ? ` · ${u.banReason}` : ''}`);
        await ctx.reply({ text: `🚫 *Banned* (${list.length})\n\n${rows.join('\n')}`, mentions: list.map((u) => u.id) });
      },
    },
    {
      name: 'addlimit',
      desc: 'Give someone bonus limit',
      usage: '@user|number <amount>',
      owner: true,
      async run(ctx) {
        const t = await targetOrHint(ctx, '@user|number <amount>');
        if (!t) return false;
        const n = Number(t.rest[0]);
        if (!Number.isInteger(n) || n < 1 || n > 100000) {
          await ctx.reply(`👉 \`${ctx.prefix}addlimit @user <amount>\` (1-100000)`);
          return false;
        }
        const u = ctx.db.user(t.id);
        u.bonusLimit = (u.bonusLimit || 0) + n;
        ctx.db.save();
        await ctx.reply({ text: `🎟️ Gave ${tag(t.id)} *${n}* bonus limit (now ${u.bonusLimit} bonus).`, mentions: [t.id] });
      },
    },
    {
      name: 'resetlimit',
      desc: "Refill someone's daily limit (or everyone's)",
      usage: '[@user|number|all]',
      owner: true,
      async run(ctx) {
        const today = dayOf(ctx.now());
        const t = parseTarget(ctx);
        if (t.error) {
          await ctx.reply(`❌ ${t.error}`);
          return false;
        }
        if (!t.id) {
          if (ctx.args[0] && ctx.args[0].toLowerCase() !== 'all') {
            await ctx.reply(`👉 \`${ctx.prefix}resetlimit @user\` or \`${ctx.prefix}resetlimit all\``);
            return false;
          }
          const users = ctx.db.users();
          for (const u of users) u.limit = { day: today, used: 0 };
          ctx.db.save();
          await ctx.reply(`🔄 Daily limit refilled for everyone (${users.length} users).`);
          return;
        }
        const u = ctx.db.user(t.id);
        u.limit = { day: today, used: 0 };
        ctx.db.save();
        await ctx.reply({ text: `🔄 Daily limit refilled for ${tag(t.id)}.`, mentions: [t.id] });
      },
    },
  ],
};
