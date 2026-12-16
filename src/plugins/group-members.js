// Group members: kick, add, promote and demote people.
import { tag, short, targets, toJid, protectedReason, findMember, refreshMeta, isBot } from './lib/group-utils.js';

// What WhatsApp's status codes mean when adding someone.
const ADD_STATUS = {
  200: '✅ added',
  403: "🔒 couldn't be added because of their privacy settings. Send them the group link instead",
  408: '⏳ left the group recently, so they must be added later or join with the link',
  409: '👥 is already in the group',
  401: '🚫 has blocked the bot',
  404: "❓ isn't on WhatsApp",
  500: '📦 the group is full',
};

const pickHint = (x, cmd) => `Tag someone or reply to their message.\nExample: \`${x}${cmd} @someone\``;

export default {
  category: 'group',
  commands: [
    {
      name: 'kick',
      aliases: ['tendang', 'kik', 'remove'],
      desc: 'Remove people from the group',
      usage: '@user (or reply)',
      group: true,
      admin: true,
      botAdmin: true,
      async run(ctx) {
        const ids = targets(ctx);
        if (!ids.length) return ctx.reply(`👢 Who should I kick?\n${pickHint(ctx.prefix, 'kick')}`), false;
        const meta = await ctx.groupMeta(true);
        const lines = [];
        const mentions = [];
        const toKick = [];
        for (const id of ids) {
          mentions.push(id);
          const why = protectedReason(ctx, meta, id);
          if (why) lines.push(`🛡️ Can't kick ${tag(id)}: ${why}.`);
          else if (!findMember(meta, id)) lines.push(`❓ ${tag(id)} isn't in this group.`);
          else toKick.push(id);
        }
        if (toKick.length) {
          const res = await ctx.wa.participants(ctx.chatId, toKick, 'remove');
          for (const r of res) lines.push(r.ok ? `👢 Kicked ${tag(r.id)}.` : `❌ Couldn't kick ${tag(r.id)} (code ${r.status}).`);
          refreshMeta(ctx);
        }
        await ctx.reply({ text: lines.join('\n'), mentions });
        return toKick.length > 0;
      },
    },
    {
      name: 'add',
      aliases: ['tambah'],
      desc: 'Add people to the group by phone number',
      usage: '<number> [number...]',
      example: 'add 6281234567890',
      group: true,
      admin: true,
      botAdmin: true,
      async run(ctx) {
        const numbers = parseNumbers(ctx.text);
        if (!numbers.length) {
          return ctx.reply(`➕ Give me a phone number with its country code.\nExample: \`${ctx.prefix}add 6281234567890\``), false;
        }
        const lines = [];
        const mentions = [];
        const toAdd = [];
        for (const jid of numbers) {
          const real = ctx.wa.onWhatsApp ? await ctx.wa.onWhatsApp(short(jid)).catch(() => jid) : jid;
          if (!real) lines.push(`❓ +${short(jid)} isn't on WhatsApp.`);
          else toAdd.push(real);
        }
        if (toAdd.length) {
          const res = await ctx.wa.participants(ctx.chatId, toAdd, 'add');
          for (const r of res) {
            mentions.push(r.id);
            lines.push(`${tag(r.id)} ${ADD_STATUS[r.status] || `couldn't be added (code ${r.status})`}`);
          }
          refreshMeta(ctx);
        }
        await ctx.reply({ text: `➕ *Adding members*\n${lines.join('\n')}`, mentions });
        return toAdd.length > 0;
      },
    },
    {
      name: 'promote',
      aliases: ['jadiadmin', 'makeadmin'],
      desc: 'Make people group admins',
      usage: '@user (or reply)',
      group: true,
      admin: true,
      botAdmin: true,
      run: (ctx) => changeRole(ctx, 'promote'),
    },
    {
      name: 'demote',
      aliases: ['unadmin', 'copotadmin'],
      desc: 'Take admin away from people',
      usage: '@user (or reply)',
      group: true,
      admin: true,
      botAdmin: true,
      run: (ctx) => changeRole(ctx, 'demote'),
    },
  ],
};

/** Numbers from "628123 628456", "+62 812-3456-7890, +1 555 0100"... (commas or new lines separate spaced numbers). */
export function parseNumbers(text) {
  const out = [];
  for (const piece of String(text).split(/[,;\n]+/)) {
    const joined = piece.replace(/[\s+\-()]/g, '');
    const parts = /^\d{7,15}$/.test(joined) ? [joined] : piece.split(/\s+/);
    for (const p of parts) {
      const jid = toJid(p);
      if (jid && !out.includes(jid)) out.push(jid);
    }
  }
  return out;
}

async function changeRole(ctx, action) {
  const ids = targets(ctx);
  const up = action === 'promote';
  if (!ids.length) return ctx.reply(`${up ? '⬆️' : '⬇️'} Who?\n${pickHint(ctx.prefix, action)}`), false;
  const meta = await ctx.groupMeta(true);
  const lines = [];
  const todo = [];
  for (const id of ids) {
    const p = findMember(meta, id);
    if (isBot(ctx, id)) lines.push("🤖 I can't change my own role.");
    else if (!p) lines.push(`❓ ${tag(id)} isn't in this group.`);
    else if (up && p.admin) lines.push(`🛡️ ${tag(id)} is already an admin.`);
    else if (!up && !p.admin) lines.push(`👤 ${tag(id)} isn't an admin.`);
    else if (!up && p.admin === 'superadmin') lines.push(`👑 ${tag(id)} created the group, so they stay admin.`);
    else todo.push(id);
  }
  if (todo.length) {
    const res = await ctx.wa.participants(ctx.chatId, todo, action);
    for (const r of res) {
      if (!r.ok) lines.push(`❌ Couldn't ${action} ${tag(r.id)} (code ${r.status}).`);
      else lines.push(up ? `⬆️ ${tag(r.id)} is now an admin.` : `⬇️ ${tag(r.id)} is no longer an admin.`);
    }
    refreshMeta(ctx);
  }
  await ctx.reply({ text: lines.join('\n'), mentions: ids });
  return todo.length > 0;
}
