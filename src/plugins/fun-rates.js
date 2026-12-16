// Rates (cekganteng, cekhoki...), personality, khodam, ship, jodoh and the love calculator.
// Results are seeded by person + day, so asking twice on the same day gives the same answer.
import { RATES, RATE_GENERIC, KHODAM, TRAITS, SHIP_LINES, JODOH_LINES } from './data/fun-misc.js';
import { bar, dailyPercent, dailyRng, hash, knownName, pick, pickMany, rateTarget, tag } from './lib/fun-utils.js';

const lineFor = (lines, p) => lines[Math.min(lines.length - 1, Math.floor((p / 101) * lines.length))];

const RATE_ALIASES = {
  cekganteng: ['ganteng'],
  cekcantik: ['cantik'],
  cekpintar: ['pintar'],
  cekhoki: ['hoki', 'ceklucky'],
  cekbucin: ['bucin'],
  cekwibu: ['wibu'],
  cekkaya: ['kaya', 'sultan'],
};

function rateCommand(name, rate) {
  return {
    name,
    aliases: RATE_ALIASES[name] || [],
    desc: `How ${rate.label.toLowerCase()} are you today? (fun)`,
    usage: '[@user]',
    async run(ctx) {
      const who = rateTarget(ctx);
      const p = dailyPercent(ctx, name, who);
      await ctx.reply({
        text: [
          `${rate.emoji} *CEK ${rate.label.toUpperCase()}*`,
          `👤 ${tag(who)}`,
          `📊 *${p}%* ${bar(p)}`,
          `💬 ${lineFor(rate.lines, p)}`,
          '',
          '_Just for fun! Results change every day._',
        ].join('\n'),
        mentions: [who],
      });
    },
  };
}

/** The two people a ship is about: two mentions, or you + the mentioned/quoted person. */
function pairOf(ctx) {
  const m = [...new Set(ctx.mentions)];
  if (m.length >= 2) return [m[0], m[1]];
  const t = ctx.target();
  if (t && t !== ctx.userId) return [ctx.userId, t];
  return null;
}

/** "Budi" + "Siti" -> "Buti". Null if we don't know their names. */
function coupleName(a, b) {
  if (!a || !b) return null;
  const left = a.slice(0, Math.ceil(a.length / 2));
  const right = b.slice(Math.floor(b.length / 2));
  const name = `${left}${right}`.toLowerCase();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function pairPercent(ctx, salt, a, b) {
  const [x, y] = [a, b].sort();
  return dailyPercent(ctx, salt, x, y);
}

async function shipReply(ctx, { salt, title, emoji, lines }) {
  const pair = pairOf(ctx);
  if (!pair) {
    await ctx.reply(`${emoji} Usage: \`${ctx.prefix}${ctx.command} @someone\` or \`${ctx.prefix}${ctx.command} @person1 @person2\``);
    return false;
  }
  const [a, b] = pair;
  const p = pairPercent(ctx, salt, a, b);
  const couple = coupleName(knownName(ctx, a)?.split(' ')[0], knownName(ctx, b)?.split(' ')[0]);
  await ctx.reply({
    text: [
      `${emoji} *${title}*`,
      `${tag(a)} ❤️ ${tag(b)}`,
      `📊 *${p}%* ${bar(p)}`,
      couple ? `💑 Couple name: *${couple}*` : '',
      `💬 ${lineFor(lines, p)}`,
    ].filter(Boolean).join('\n'),
    mentions: [a, b],
  });
}

/** Splits "budi & siti", "budi dan siti", "budi | siti" or "budi siti" into two names. */
export function twoNames(text) {
  const parts = text.split(/\s*(?:&|\+|\||,|\bdan\b|\band\b|\bx\b)\s*/i).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 2) return parts;
  const words = text.trim().split(/\s+/);
  return words.length === 2 ? words : null;
}

export default {
  category: 'fun',
  commands: [
    ...Object.entries(RATES).map(([name, rate]) => rateCommand(name, rate)),
    {
      name: 'rate',
      aliases: ['nilai'],
      desc: 'Rate anything out of 100 (fun)',
      usage: '<anything>',
      async run(ctx) {
        const thing = ctx.text.trim();
        if (!thing) {
          await ctx.reply(`⭐ Usage: \`${ctx.prefix}rate <anything>\`, e.g. \`${ctx.prefix}rate my cooking\``);
          return false;
        }
        const target = ctx.mentions[0];
        const p = target ? dailyPercent(ctx, 'rate-person', target) : dailyPercent(ctx, 'rate', thing.toLowerCase());
        const score = Math.round(p / 10);
        await ctx.reply({
          text: `⭐ *RATE*\n📝 ${thing}\n📊 *${score}/10* ${bar(p)}\n💬 ${lineFor(RATE_GENERIC, p)}`,
          mentions: target ? [target] : [],
        });
      },
    },
    {
      name: 'ceksifat',
      aliases: ['sifat'],
      desc: 'Reveal your (random) personality traits today',
      usage: '[@user]',
      async run(ctx) {
        const who = rateTarget(ctx);
        const rng = dailyRng(ctx, 'sifat', who);
        const traits = pickMany(TRAITS, 4, rng);
        const p = Math.floor(rng() * 101);
        await ctx.reply({
          text: [
            '🧩 *CEK SIFAT*',
            `👤 ${tag(who)}`,
            ...traits.map((t) => `• ${t}`),
            `😇 Kebaikan: *${p}%* ${bar(p)}`,
            '',
            '_Just for fun! Results change every day._',
          ].join('\n'),
          mentions: [who],
        });
      },
    },
    {
      name: 'cekkhodam',
      aliases: ['khodam'],
      desc: 'Find out your (silly) spirit companion today',
      usage: '[@user]',
      async run(ctx) {
        const who = rateTarget(ctx);
        const rng = dailyRng(ctx, 'khodam', who);
        const khodam = pick(KHODAM, rng);
        const power = Math.floor(rng() * 101);
        await ctx.reply({
          text: [
            '👻 *CEK KHODAM*',
            `👤 ${tag(who)}`,
            `✨ Khodam: *${khodam}*`,
            `⚡ Kekuatan: *${power}%* ${bar(power)}`,
            '',
            '_Cuma hiburan, jangan dibawa serius ya!_ 😆',
          ].join('\n'),
          mentions: [who],
        });
      },
    },
    {
      name: 'ship',
      desc: 'How well do two people match? (love meter)',
      usage: '@user [@user2]',
      run: (ctx) => shipReply(ctx, { salt: 'ship', title: 'SHIP METER', emoji: '💘', lines: SHIP_LINES }),
    },
    {
      name: 'jodoh',
      aliases: ['cekjodoh'],
      desc: 'Are two people meant to be? (fun)',
      usage: '@user [@user2]',
      run: (ctx) => shipReply(ctx, { salt: 'jodoh', title: 'CEK JODOH', emoji: '💍', lines: JODOH_LINES }),
    },
    {
      name: 'love',
      aliases: ['lovecalc', 'cinta'],
      desc: 'Love calculator for two names',
      usage: '<name1> & <name2>',
      async run(ctx) {
        const names = twoNames(ctx.text);
        if (!names) {
          await ctx.reply(`💞 Usage: \`${ctx.prefix}love <name1> & <name2>\`, e.g. \`${ctx.prefix}love Budi & Siti\``);
          return false;
        }
        const [a, b] = names;
        const key = [a.toLowerCase(), b.toLowerCase()].sort().join('+');
        const p = hash(`love:${key}`) % 101;
        await ctx.reply(
          [
            '💞 *LOVE CALCULATOR*',
            `${a} ❤️ ${b}`,
            `📊 *${p}%* ${bar(p)}`,
            `💑 Couple name: *${coupleName(a.split(' ')[0], b.split(' ')[0])}*`,
            `💬 ${lineFor(SHIP_LINES, p)}`,
          ].join('\n'),
        );
      },
    },
  ],
};
