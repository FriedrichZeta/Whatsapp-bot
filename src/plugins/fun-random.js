// Random helpers: choose, dice, coin toss, random number, daily zodiac and (made-up) name meanings.
import { ZODIAC, HOROSCOPE, LUCKY_COLORS, NAME_MEANINGS, NAME_STRENGTHS, NAME_WEAKNESSES } from './data/fun-misc.js';
import { bar, dailyRng, pick, pickMany, seeded } from './lib/fun-utils.js';

const DICE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

/** "a | b | c", "a, b, c", "a atau b", "a or b" -> options. */
export function splitChoices(text) {
  const sep = /\|/.test(text) ? /\s*\|\s*/ : /,/.test(text) ? /\s*,\s*/ : /\s+(?:atau|or)\s+/i;
  return text.split(sep).map((s) => s.trim()).filter(Boolean);
}

/** Finds a zodiac sign from a name ("leo", "kanker") or a birth date ("17-08", "17/08/1945"). */
export function findSign(input) {
  const s = input.trim().toLowerCase();
  const byName = ZODIAC.find((z) => [z.key, z.id, z.en.toLowerCase()].includes(s));
  if (byName) return byName;
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.]\d{2,4})?$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const v = month * 100 + day;
  return ZODIAC.find((z) => {
    const from = z.from[0] * 100 + z.from[1];
    const to = z.to[0] * 100 + z.to[1];
    return from <= to ? v >= from && v <= to : v >= from || v <= to;
  });
}

export default {
  category: 'fun',
  commands: [
    {
      name: 'pilih',
      aliases: ['choose', 'pilihin'],
      desc: 'Let the bot choose for you',
      usage: '<a> | <b> | <c>',
      async run(ctx) {
        const options = splitChoices(ctx.text);
        if (options.length < 2) {
          await ctx.reply(`🤔 Usage: \`${ctx.prefix}pilih nasi goreng | mie ayam | bakso\``);
          return false;
        }
        await ctx.reply(`🤔 Dari ${options.length} pilihan, aku pilih:\n👉 *${pick(options, ctx.rng)}*`);
      },
    },
    {
      name: 'dadu',
      aliases: ['dice', 'roll'],
      desc: 'Roll a dice (6 sides, or choose)',
      usage: '[sides]',
      async run(ctx) {
        const sides = ctx.args[0] ? Number(ctx.args[0]) : 6;
        if (!Number.isInteger(sides) || sides < 2 || sides > 1000) {
          await ctx.reply(`🎲 Usage: \`${ctx.prefix}dadu [sides]\` with 2 to 1000 sides, e.g. \`${ctx.prefix}dadu 20\``);
          return false;
        }
        const n = 1 + Math.floor(ctx.rng() * sides);
        await ctx.reply(`🎲 You rolled a *${n}*${sides === 6 ? ` ${DICE[n - 1]}` : ` (d${sides})`}`);
      },
    },
    {
      name: 'koin',
      aliases: ['toss', 'lempar'],
      desc: 'Toss a coin: heads or tails',
      async run(ctx) {
        const heads = ctx.rng() < 0.5;
        await ctx.reply(`🪙 The coin spins... and lands on *${heads ? 'GAMBAR (heads)' : 'ANGKA (tails)'}*!`);
      },
    },
    {
      name: 'random',
      aliases: ['acak'],
      desc: 'A random number (1-100, or between two numbers)',
      usage: '[min] [max]',
      async run(ctx) {
        const nums = ctx.args.map(Number);
        if (nums.some((n) => !Number.isSafeInteger(n)) || nums.length > 2) {
          await ctx.reply(`🔢 Usage: \`${ctx.prefix}random <min> <max>\`, e.g. \`${ctx.prefix}random 1 50\``);
          return false;
        }
        let [min, max] = nums.length === 2 ? nums : nums.length === 1 ? [1, nums[0]] : [1, 100];
        if (min > max) [min, max] = [max, min];
        const n = min + Math.floor(ctx.rng() * (max - min + 1));
        await ctx.reply(`🔢 Random number between ${min} and ${max}: *${n}*`);
      },
    },
    {
      name: 'zodiak',
      aliases: ['zodiac', 'horoscope', 'ramalan'],
      desc: "Today's horoscope for a sign or birth date",
      usage: '<sign | dd-mm>',
      async run(ctx) {
        const sign = ctx.text ? findSign(ctx.text) : null;
        if (!sign) {
          const names = ZODIAC.map((z) => z.id).join(', ');
          await ctx.reply(`♈ Usage: \`${ctx.prefix}zodiak <sign>\` or \`${ctx.prefix}zodiak <dd-mm>\`, e.g. \`${ctx.prefix}zodiak leo\` or \`${ctx.prefix}zodiak 17-08\`\nSigns: ${names}`);
          return false;
        }
        const rng = dailyRng(ctx, 'zodiak', sign.key);
        const mood = 40 + Math.floor(rng() * 61);
        const range = `${sign.from[1]}/${sign.from[0]} - ${sign.to[1]}/${sign.to[0]}`;
        await ctx.reply(
          [
            `${sign.emoji} *ZODIAK ${sign.en.toUpperCase()}* (${range})`,
            '',
            `💕 *Cinta:* ${pick(HOROSCOPE.love, rng)}`,
            `💼 *Karier:* ${pick(HOROSCOPE.work, rng)}`,
            `💰 *Keuangan:* ${pick(HOROSCOPE.money, rng)}`,
            `🩺 *Kesehatan:* ${pick(HOROSCOPE.health, rng)}`,
            '',
            `🔢 Angka hoki: *${1 + Math.floor(rng() * 99)}*`,
            `🎨 Warna hoki: *${pick(LUCKY_COLORS, rng)}*`,
            `😊 Mood: *${mood}%* ${bar(mood)}`,
            '',
            '_Just for fun! A new reading every day._',
          ].join('\n'),
        );
      },
    },
    {
      name: 'artinama',
      aliases: ['namemeaning'],
      desc: 'A fun (made-up) meaning of a name',
      usage: '<name>',
      async run(ctx) {
        const name = ctx.text.trim();
        if (!name || name.length > 50) {
          await ctx.reply(`📛 Usage: \`${ctx.prefix}artinama <name>\`, e.g. \`${ctx.prefix}artinama Budi\``);
          return false;
        }
        const rng = seeded(`artinama:${name.toLowerCase().replace(/\s+/g, ' ')}`);
        const [s1, s2] = pickMany(NAME_STRENGTHS, 2, rng);
        await ctx.reply(
          [
            `📛 *ARTI NAMA: ${name.toUpperCase()}*`,
            '',
            `Nama *${name}* artinya _${pick(NAME_MEANINGS, rng)}_.`,
            `✅ Kelebihan: ${s1} dan ${s2}`,
            `⚠️ Kekurangan: ${pick(NAME_WEAKNESSES, rng)}`,
            '',
            '_Cuma hiburan, bukan arti sebenarnya!_ 😄',
          ].join('\n'),
        );
      },
    },
  ],
};
