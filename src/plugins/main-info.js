// About the bot and about you: owner contact, ping, uptime, bot stats, your limit, top users, premium.
import { formatDuration } from '../core/plugins.js';
import { formatBytes, nextMidnight, ownerNumbers, premiumLine, tag, dateTimeOf } from './lib/main-util.js';

const limitText = (n) => (n === Infinity ? '∞' : String(n));

export default {
  category: 'main',
  commands: [
    {
      name: 'owner',
      aliases: ['creator'],
      desc: "Get the bot owner's contact",
      async run(ctx) {
        const numbers = ownerNumbers(ctx.config);
        if (!numbers.length) {
          await ctx.reply('👑 No owner number is set up for this bot yet.');
          return false;
        }
        const name = ctx.config.ownerName || 'Owner';
        for (const number of numbers) await ctx.reply({ contact: { name, number } });
        await ctx.reply(`👆 That's my owner. Be nice, and please don't spam calls! 🙏`);
      },
    },
    {
      name: 'ping',
      aliases: ['speed'],
      desc: 'Check how fast the bot answers',
      async run(ctx) {
        const t0 = ctx.now();
        // Real messages carry a WhatsApp timestamp (seconds); then we can show the full delay too.
        const ts = Number(ctx.msg.timestamp || 0);
        const sentAt = ts ? (ts < 1e12 ? ts * 1000 : ts) : 0;
        const mem = process.memoryUsage();
        const took = ctx.now() - t0;
        const lines = [
          '🏓 *Pong!*',
          sentAt ? `📨 Message delay: ${Math.max(0, t0 - sentAt)} ms` : null,
          `⚡ Reply time: ${took} ms`,
          `💾 Memory: ${formatBytes(mem.rss)} (heap ${formatBytes(mem.heapUsed)})`,
          `⏱️ Bot online: ${formatDuration(ctx.plugins.uptime())}`,
          `🖥️ Process up: ${formatDuration(process.uptime() * 1000)}`,
        ];
        await ctx.reply(lines.filter(Boolean).join('\n'));
      },
    },
    {
      name: 'runtime',
      aliases: ['uptime'],
      desc: 'How long the bot has been online',
      async run(ctx) {
        await ctx.reply(`⏱️ I've been online for *${formatDuration(ctx.plugins.uptime())}* without a break.`);
      },
    },
    {
      name: 'botinfo',
      aliases: ['infobot'],
      desc: 'Stats about the bot',
      async run(ctx) {
        const users = ctx.db.users();
        let groups = ctx.db.groups().length;
        try {
          if (ctx.wa) groups = (await ctx.wa.groups()).length;
        } catch {
          // not connected: fall back to the groups we know about
        }
        const registered = users.filter((u) => u.registered).length;
        const premium = users.filter((u) => ctx.isPremiumUser(u)).length;
        const used = users.reduce((n, u) => n + (u.commands || 0), 0);
        const mem = process.memoryUsage();
        const lines = [
          `🤖 *${ctx.config.botName || 'WhatsApp Bot'}*`,
          '',
          `👤 Users: ${users.length}`,
          `📝 Registered: ${registered}`,
          `⭐ Premium: ${premium}`,
          `👥 Groups: ${groups}`,
          `📊 Commands used: ${used}`,
          `📚 Plugin commands: ${ctx.plugins.commandList().length}`,
          `⏱️ Online: ${formatDuration(ctx.plugins.uptime())}`,
          `🟢 Node.js ${process.version}`,
          `💾 Memory: ${formatBytes(mem.rss)}`,
          ctx.settings.self ? '🔒 Mode: self (owner only)' : '🌍 Mode: public',
        ];
        await ctx.reply(lines.join('\n'));
      },
    },
    {
      name: 'limit',
      aliases: ['ceklimit'],
      desc: 'See how much limit you have left today',
      async run(ctx) {
        const left = ctx.limitLeft();
        const daily = ctx.plugins.dailyLimit();
        const reset = nextMidnight(ctx.now());
        if (left === Infinity) {
          await ctx.reply(
            `🎟️ *Your limit*\n\nLeft: *∞*\n${ctx.isOwner ? '👑 Owners' : '⭐ Premium users'} never run out. Enjoy! ✨`,
          );
          return;
        }
        const usedToday = Math.min(daily, ctx.user.limit.used);
        const lines = [
          '🎟️ *Your limit*',
          '',
          `Left: *${limitText(left)}*`,
          `Daily: ${daily - usedToday}/${daily}`,
          `Bonus: ${ctx.user.bonusLimit || 0}`,
          `🔄 Refills in ${formatDuration(reset - ctx.now())} (${dateTimeOf(reset)})`,
          '',
          `_Commands marked 🎟️ use 1 limit. Premium has no limit: \`${ctx.prefix}premium\`_`,
        ];
        await ctx.reply(lines.join('\n'));
      },
    },
    {
      name: 'topuser',
      aliases: ['topusers'],
      desc: 'The 10 people who used the bot the most',
      async run(ctx) {
        const top = ctx.db
          .users()
          .filter((u) => u.commands > 0 && !u.id.endsWith('@g.us'))
          .sort((a, b) => b.commands - a.commands)
          .slice(0, 10);
        if (!top.length) {
          await ctx.reply('📊 Nobody has used any commands yet. Be the first!');
          return;
        }
        const medals = ['🥇', '🥈', '🥉'];
        const rows = top.map((u, i) => `${medals[i] || `${i + 1}.`} ${tag(u.id)} · ${u.commands} commands`);
        await ctx.reply({ text: `📊 *Top users*\n\n${rows.join('\n')}`, mentions: top.map((u) => u.id) });
      },
    },
    {
      name: 'premium',
      aliases: ['prem'],
      desc: 'Your premium status and how to get premium',
      async run(ctx) {
        const lines = [
          '⭐ *Premium*',
          '',
          premiumLine(ctx, ctx.user, ctx.isOwner),
          '',
          '*What you get:*',
          '• No daily limit on 🎟️ commands',
          '• Access to commands marked ⭐',
          '',
          `*How to get it:* contact the owner with \`${ctx.prefix}owner\` and ask about premium.`,
        ];
        await ctx.reply(lines.join('\n'));
      },
    },
  ],
};
