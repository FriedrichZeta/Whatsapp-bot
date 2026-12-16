// Truth or dare and "would you rather". Indonesian by default, add "en" for English: !truth en
import { TRUTHS, DARES, WYR } from './data/fun-tod.js';
import { tag } from './lib/fun-utils.js';

// Remembers what each chat got recently so the same question doesn't come back too soon.
const recent = new Map(); // `${chatId}:${bank}` -> [indexes]

function fresh(ctx, bankName, bank) {
  const key = `${ctx.chatId}:${bankName}`;
  const seen = recent.get(key) || [];
  const keep = Math.min(20, Math.floor(bank.length / 2));
  let i;
  for (let tries = 0; tries < 20; tries++) {
    i = Math.floor(ctx.rng() * bank.length);
    if (!seen.includes(i)) break;
  }
  seen.push(i);
  while (seen.length > keep) seen.shift();
  recent.set(key, seen);
  return bank[i];
}

const langOf = (ctx) => (/^(en|eng|english|inggris)$/i.test(ctx.args[0] || '') ? 'en' : 'id');

async function sendTod(ctx, kind) {
  const lang = langOf(ctx);
  const item = kind === 'truth' ? fresh(ctx, 'truth', TRUTHS) : fresh(ctx, 'dare', DARES);
  const head = kind === 'truth' ? '🗣️ *TRUTH*' : '🔥 *DARE*';
  const hint = lang === 'id' ? `_English: \`${ctx.prefix}${ctx.command} en\`_` : `_Bahasa Indonesia: \`${ctx.prefix}${ctx.command}\`_`;
  await ctx.reply({ text: `${head}\n\n${ctx.isGroup ? `${tag(ctx.userId)}, ` : ''}${item[lang]}\n\n${hint}`, mentions: ctx.isGroup ? [ctx.userId] : [] });
}

export default {
  category: 'fun',
  commands: [
    {
      name: 'truth',
      aliases: ['jujur'],
      desc: 'Get a truth question (add "en" for English)',
      usage: '[en]',
      run: (ctx) => sendTod(ctx, 'truth'),
    },
    {
      name: 'dare',
      aliases: ['tantangan'],
      desc: 'Get a dare (add "en" for English)',
      usage: '[en]',
      run: (ctx) => sendTod(ctx, 'dare'),
    },
    {
      name: 'tod',
      aliases: ['truthordare'],
      desc: 'Truth or dare: the bot picks one for you',
      usage: '[en]',
      run: (ctx) => sendTod(ctx, ctx.rng() < 0.5 ? 'truth' : 'dare'),
    },
    {
      name: 'wyr',
      aliases: ['wouldyourather', 'pilihmana'],
      desc: 'A "would you rather" question as a poll',
      async run(ctx) {
        const [a, b] = fresh(ctx, 'wyr', WYR);
        const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
        await ctx.reply({ poll: { name: '🤔 Would you rather...', values: [cap(a), cap(b)] } });
      },
    },
  ],
};
