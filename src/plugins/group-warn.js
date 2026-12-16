// Warnings: admins warn people; at the group's limit they're removed (when the bot is admin).
import { tag, addWarn, warnText, groupData, protectedReason } from './lib/group-utils.js';

/** The reason after the @mention(s), e.g. "!warn @bob spamming" -> "spamming". */
const reasonOf = (ctx) => ctx.args.filter((a) => !a.startsWith('@')).join(' ').trim();

export default {
  category: 'group',
  commands: [
    {
      name: 'warn',
      aliases: ['peringatan'],
      desc: 'Give someone a warning (too many and they are removed)',
      usage: '@user [reason]',
      example: 'warn @someone spamming links',
      group: true,
      admin: true,
      async run(ctx) {
        const id = ctx.target();
        if (!id) return ctx.reply(`⚠️ Tag someone or reply to their message.\nExample: \`${ctx.prefix}warn @someone spamming\``), false;
        const why = protectedReason(ctx, await ctx.groupMeta(), id);
        if (why) return ctx.reply({ text: `🛡️ Can't warn ${tag(id)}: ${why}.`, mentions: [id] }), false;
        const reason = reasonOf(ctx);
        const res = await addWarn(ctx, id, reason);
        await ctx.reply({ text: warnText(id, res, reason), mentions: [id] });
      },
    },
    {
      name: 'unwarn',
      aliases: ['delwarn', 'hapuswarn'],
      desc: 'Take back one warning',
      usage: '@user',
      group: true,
      admin: true,
      async run(ctx) {
        const id = ctx.target();
        if (!id) return ctx.reply(`Tag someone or reply to their message.\nExample: \`${ctx.prefix}unwarn @someone\``), false;
        const g = ctx.group;
        if (!g.warns[id]) return ctx.reply({ text: `😇 ${tag(id)} has no warnings.`, mentions: [id] }), false;
        g.warns[id] -= 1;
        groupData(g).warnReasons[id]?.pop();
        if (!g.warns[id]) delete g.warns[id];
        ctx.db.save();
        await ctx.reply({ text: `↩️ Removed a warning from ${tag(id)}. Now: *${g.warns[id] || 0}/${g.maxWarns}*`, mentions: [id] });
      },
    },
    {
      name: 'warns',
      aliases: ['cekwarn', 'warnings', 'listwarn'],
      desc: "See someone's warnings, or everyone with warnings",
      usage: '[@user]',
      group: true,
      async run(ctx) {
        const g = ctx.group;
        const reasons = groupData(g).warnReasons;
        const id = ctx.target();
        if (id) {
          const n = g.warns[id] || 0;
          const list = (reasons[id] || []).map((r, i) => `${i + 1}. ${r}`);
          const text = n
            ? `⚠️ ${tag(id)} has *${n}/${g.maxWarns}* warnings.${list.length ? `\n${list.join('\n')}` : ''}`
            : `😇 ${tag(id)} has no warnings.`;
          return ctx.reply({ text, mentions: [id] });
        }
        const rows = Object.entries(g.warns).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
        if (!rows.length) return ctx.reply(`😇 Nobody here has a warning. Limit: *${g.maxWarns}*.`);
        await ctx.reply({
          text: `⚠️ *Warnings* (limit ${g.maxWarns})\n${rows.map(([u, n]) => `• ${tag(u)}: ${n}`).join('\n')}`,
          mentions: rows.map(([u]) => u),
        });
      },
    },
    {
      name: 'setmaxwarn',
      aliases: ['maxwarn', 'setwarnlimit'],
      desc: 'How many warnings before someone is removed',
      usage: '<1-20>',
      group: true,
      admin: true,
      async run(ctx) {
        const n = Number(ctx.args[0]);
        if (!Number.isInteger(n) || n < 1 || n > 20) {
          return ctx.reply(`⚠️ Now: *${ctx.group.maxWarns}* warnings.\nChange it: \`${ctx.prefix}setmaxwarn <1-20>\``), false;
        }
        ctx.group.maxWarns = n;
        ctx.db.save();
        await ctx.reply(`✅ People are now removed at *${n}* warnings.`);
      },
    },
    {
      name: 'resetwarn',
      aliases: ['clearwarn', 'resetwarns'],
      desc: "Clear someone's warnings (or everyone's)",
      usage: '[@user]',
      group: true,
      admin: true,
      async run(ctx) {
        const g = ctx.group;
        const d = groupData(g);
        const id = ctx.target();
        if (id) {
          delete g.warns[id];
          delete d.warnReasons[id];
          ctx.db.save();
          return ctx.reply({ text: `🧹 ${tag(id)}'s warnings were cleared.`, mentions: [id] });
        }
        g.warns = {};
        d.warnReasons = {};
        ctx.db.save();
        await ctx.reply('🧹 Everyone\'s warnings in this group were cleared.');
      },
    },
  ],
};
