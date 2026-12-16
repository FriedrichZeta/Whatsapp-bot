// Reminders: "!remind 30m drink water" pings you in the same chat later.
// Saved in the bot data, so they survive a restart (late ones are sent as soon as the bot is back).
const MINUTE = 60 * 1000;
const UNITS = {
  s: 1000, sec: 1000, secs: 1000, second: 1000, seconds: 1000, detik: 1000, dtk: 1000,
  m: MINUTE, min: MINUTE, mins: MINUTE, minute: MINUTE, minutes: MINUTE, menit: MINUTE, mnt: MINUTE,
  h: 60 * MINUTE, hr: 60 * MINUTE, hrs: 60 * MINUTE, hour: 60 * MINUTE, hours: 60 * MINUTE, j: 60 * MINUTE, jam: 60 * MINUTE,
  d: 24 * 60 * MINUTE, day: 24 * 60 * MINUTE, days: 24 * 60 * MINUTE, hari: 24 * 60 * MINUTE,
};
export const MIN_MS = MINUTE;
export const MAX_MS = 7 * 24 * 60 * MINUTE;
export const MAX_PER_USER = 10;
const MAX_TEXT = 500;

/** "10m", "2h", "1d", "1h30m", "90s" → milliseconds, or null. */
export function parseDelay(s) {
  const t = String(s || '').toLowerCase();
  if (!/^(\d+(\.\d+)?[a-z]+)+$/.test(t)) return null;
  let total = 0;
  for (const [, n, unit] of t.matchAll(/(\d+(?:\.\d+)?)([a-z]+)/g)) {
    if (!UNITS[unit]) return null;
    total += Number(n) * UNITS[unit];
  }
  return Math.round(total);
}

/** 5400000 → "1h 30m" */
export function formatDelay(ms) {
  let s = Math.max(0, Math.round(ms / 1000));
  const parts = [];
  for (const [unit, size] of [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]]) {
    const n = Math.floor(s / size);
    s -= n * size;
    if (n) parts.push(`${n}${unit}`);
  }
  return parts.slice(0, 2).join(' ') || '0s';
}

const digits = (id) => String(id).split('@')[0].split(':')[0];
const armedByDb = new WeakMap(); // db → Map(reminder id → timer)

function store(db) {
  const data = (db.settings.data.reminders ||= { nextId: 1, list: [] });
  data.list ||= [];
  return data;
}

/** Starts the timers for saved reminders that don't have one yet (after a restart, or for new ones). */
function arm(ctx) {
  let timers = armedByDb.get(ctx.db);
  if (!timers) armedByDb.set(ctx.db, (timers = new Map()));
  for (const r of store(ctx.db).list) {
    if (timers.has(r.id)) continue;
    const wait = Math.max(0, r.at - ctx.now());
    const fire = async () => {
      timers.delete(r.id);
      const data = store(ctx.db);
      if (!data.list.some((x) => x.id === r.id)) return; // deleted meanwhile
      data.list = data.list.filter((x) => x.id !== r.id);
      ctx.db.save();
      const late = ctx.now() - r.at > 5 * MINUTE ? '\n_(a bit late: the bot was offline)_' : '';
      await ctx.sendTo(r.chatId, {
        text: `⏰ *Reminder* for @${digits(r.userId)}\n\n${r.text}${late}`,
        mentions: [r.userId],
      }).catch((err) => console.error('Reminder failed to send:', err?.message || err));
    };
    timers.set(r.id, ctx.timers.set(fire, wait));
  }
}

function unarm(ctx, id) {
  const timers = armedByDb.get(ctx.db);
  if (timers?.has(id)) {
    ctx.timers.clear(timers.get(id));
    timers.delete(id);
  }
}

const mine = (ctx) => store(ctx.db).list.filter((r) => r.userId === ctx.userId && r.chatId === ctx.chatId).sort((a, b) => a.at - b.at);

export default {
  category: 'tools',
  // Re-arms saved reminders after a restart, on the first message the bot sees.
  async onMessage(ctx) {
    if (!armedByDb.has(ctx.db)) arm(ctx);
    return false;
  },
  commands: [
    {
      name: 'remind',
      aliases: ['remindme', 'reminder', 'ingatkan'],
      desc: 'Remind you of something later (up to 7 days)',
      usage: '<time> <text>',
      async run(ctx) {
        const delay = parseDelay(ctx.args[0]);
        const text = ctx.args.slice(1).join(' ').trim() || ctx.quoted?.text?.trim() || '';
        if (!delay || !text) {
          await ctx.reply([
            '⏰ *Reminders*',
            `\`${ctx.prefix}remind 10m check the oven\``,
            `\`${ctx.prefix}remind 2h30m meeting with Budi\``,
            `\`${ctx.prefix}remind 1d pay the bills\``,
            '_Units: s, m, h, d (or detik, menit, jam, hari). Up to 7 days._',
            `See yours: \`${ctx.prefix}reminders\` · delete one: \`${ctx.prefix}delremind <number>\``,
          ].join('\n'));
          return false;
        }
        if (delay < MIN_MS || delay > MAX_MS) {
          await ctx.reply('⏰ The time must be between 1 minute and 7 days.');
          return false;
        }
        if (text.length > MAX_TEXT) {
          await ctx.reply(`⏰ That reminder is too long (max ${MAX_TEXT} characters).`);
          return false;
        }
        const data = store(ctx.db);
        if (data.list.filter((r) => r.userId === ctx.userId).length >= MAX_PER_USER) {
          await ctx.reply(`⏰ You already have ${MAX_PER_USER} reminders. Delete one first with \`${ctx.prefix}delremind <number>\`.`);
          return false;
        }
        const r = { id: data.nextId++, userId: ctx.userId, chatId: ctx.chatId, at: ctx.now() + delay, text, created: ctx.now() };
        data.list.push(r);
        ctx.db.save();
        arm(ctx); // starts this one (and any saved ones from before a restart)
        await ctx.reply(`⏰ Okay! I'll remind you in *${formatDelay(delay)}*:\n_${text}_`);
      },
    },
    {
      name: 'reminders',
      aliases: ['myreminders', 'listremind'],
      desc: 'See your reminders in this chat',
      async run(ctx) {
        arm(ctx);
        const list = mine(ctx);
        if (!list.length) {
          await ctx.reply(`⏰ You have no reminders here. Make one: \`${ctx.prefix}remind 10m stretch\``);
          return;
        }
        const lines = list.map((r, i) => `*${i + 1}.* in ${formatDelay(r.at - ctx.now())} · ${r.text.length > 60 ? `${r.text.slice(0, 60)}…` : r.text}`);
        await ctx.reply(`⏰ *Your reminders*\n\n${lines.join('\n')}\n\n_Delete one: \`${ctx.prefix}delremind <number>\`_`);
      },
    },
    {
      name: 'delremind',
      aliases: ['unremind', 'cancelremind'],
      desc: 'Delete one of your reminders',
      usage: '<number>',
      async run(ctx) {
        const list = mine(ctx);
        const n = Number(ctx.args[0]);
        if (!Number.isInteger(n) || n < 1 || n > list.length) {
          await ctx.reply(list.length
            ? `⏰ Give the number from \`${ctx.prefix}reminders\`, from 1 to ${list.length}.`
            : '⏰ You have no reminders here.');
          return false;
        }
        const r = list[n - 1];
        const data = store(ctx.db);
        data.list = data.list.filter((x) => x.id !== r.id);
        unarm(ctx, r.id);
        ctx.db.save();
        await ctx.reply(`🗑️ Deleted reminder: _${r.text}_`);
      },
    },
  ],
};
