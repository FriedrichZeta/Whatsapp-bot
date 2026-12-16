// Registering with the bot (name and age), unregistering, and a quick look at your own record.
import { formatDuration } from '../core/plugins.js';
import { dateOf, premiumLine, serialOf } from './lib/main-util.js';

const MIN_AGE = 5;
const MAX_AGE = 100;
const MAX_NAME = 30;

export default {
  category: 'main',
  commands: [
    {
      name: 'register',
      aliases: ['daftar', 'reg', 'verify'],
      desc: 'Register with your name and age',
      usage: '<name>.<age>',
      example: 'register Budi.17',
      async run(ctx) {
        const x = ctx.prefix;
        if (ctx.user.registered) {
          await ctx.reply(
            `✅ You're already registered as *${ctx.user.name}*.\nWant to start over? \`${x}unreg ${serialOf(ctx.userId)}\``,
          );
          return false;
        }
        const hint = `📝 Register like this: \`${x}register <name>.<age>\`\nExample: \`${x}register Budi.17\``;
        const dot = ctx.text.lastIndexOf('.');
        if (dot < 0) {
          await ctx.reply(hint);
          return false;
        }
        const name = ctx.text.slice(0, dot).replace(/\s+/g, ' ').trim();
        const ageText = ctx.text.slice(dot + 1).trim();
        if (!name || !/^\d+$/.test(ageText)) {
          await ctx.reply(hint);
          return false;
        }
        if (name.length > MAX_NAME) {
          await ctx.reply(`📝 That name is too long (max ${MAX_NAME} letters).`);
          return false;
        }
        const age = Number(ageText);
        if (age < MIN_AGE || age > MAX_AGE) {
          await ctx.reply(`📝 Age must be between ${MIN_AGE} and ${MAX_AGE}.`);
          return false;
        }
        Object.assign(ctx.user, { registered: true, name, age, regTime: ctx.now() });
        ctx.db.save();
        const serial = serialOf(ctx.userId);
        await ctx.reply(
          [
            '🎉 *Registered!*',
            '',
            `👤 Name: ${name}`,
            `🎂 Age: ${age}`,
            `🔑 Serial: \`${serial}\``,
            '',
            `Keep your serial: you need it to unregister (\`${x}unreg ${serial}\`).`,
            `See your info any time with \`${x}myinfo\`.`,
          ].join('\n'),
        );
      },
    },
    {
      name: 'unreg',
      aliases: ['unregister'],
      desc: 'Remove your registration',
      usage: '<serial>',
      async run(ctx) {
        const x = ctx.prefix;
        if (!ctx.user.registered) {
          await ctx.reply(`📝 You're not registered. Register with \`${x}register <name>.<age>\``);
          return false;
        }
        const serial = serialOf(ctx.userId);
        if (!ctx.args[0]) {
          await ctx.reply(`🔑 Type your serial to confirm: \`${x}unreg <serial>\`\nYour serial is in \`${x}myinfo\`.`);
          return false;
        }
        if (ctx.args[0].toUpperCase() !== serial) {
          await ctx.reply(`❌ That serial is wrong. Check it with \`${x}myinfo\`.`);
          return false;
        }
        Object.assign(ctx.user, { registered: false, age: 0, regTime: 0 });
        ctx.db.save();
        await ctx.reply(`👋 Your registration is removed. Come back any time with \`${x}register\`.`);
      },
    },
    {
      name: 'myinfo',
      aliases: ['cekme'],
      desc: 'Your profile: registration, premium, limit, stats',
      async run(ctx) {
        const u = ctx.user;
        const left = ctx.limitLeft();
        const lines = [
          '🪪 *Your info*',
          '',
          `👤 Name: ${ctx.userName}`,
          u.registered
            ? `📝 Registered: yes (since ${dateOf(u.regTime)})\n🎂 Age: ${u.age}\n🔑 Serial: \`${serialOf(ctx.userId)}\``
            : `📝 Registered: no (\`${ctx.prefix}register <name>.<age>\`)`,
          premiumLine(ctx, u, ctx.isOwner),
          `🎟️ Limit left: ${left === Infinity ? '∞' : left}${u.bonusLimit ? ` (incl. ${u.bonusLimit} bonus)` : ''}`,
          `📊 Commands used: ${u.commands}`,
          `🚫 Banned: ${u.banned ? 'yes' : 'no'}`,
          `😴 AFK: ${u.afk ? `yes, for ${formatDuration(ctx.now() - u.afk.since)}` : 'no'}`,
        ];
        await ctx.reply(lines.join('\n'));
      },
    },
  ],
};
