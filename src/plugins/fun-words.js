// Text fun: quotes, pantun, jokes, fun facts, pickup lines, light roasts and sweet quotes.
import { QUOTES, PANTUN, JOKES, FACTS, GOMBAL, ROASTS, BUCIN } from './data/fun-words.js';
import { pick, tag } from './lib/fun-utils.js';

const simple = (name, aliases, desc, make) => ({
  name,
  aliases,
  desc,
  async run(ctx) {
    await ctx.reply(make(ctx));
  },
});

export default {
  category: 'fun',
  commands: [
    simple('quotes', ['quote', 'katabijak', 'motivasi'], 'A motivational quote', (ctx) => {
      const q = pick(QUOTES, ctx.rng);
      return `💭 _"${q.text}"_${q.by ? `\n\n— *${q.by}*` : ''}`;
    }),
    simple('pantun', [], 'A random Indonesian pantun', (ctx) => `📜 *PANTUN*\n\n${pick(PANTUN, ctx.rng).join('\n')}`),
    simple('joke', ['jokes', 'lawak', 'receh', 'tebakan'], 'A corny joke or riddle', (ctx) => {
      const [q, a] = pick(JOKES, ctx.rng);
      return `😂 *${q}*\n\n${a}`;
    }),
    simple('fakta', ['fact', 'funfact'], 'A fun fact', (ctx) => `💡 *FAKTA UNIK*\n\n${pick(FACTS, ctx.rng)}`),
    simple('gombal', ['gombalan', 'pickupline'], 'A cheesy pickup line', (ctx) => `😘 ${pick(GOMBAL, ctx.rng)}`),
    simple('bucinquote', ['bucinkata', 'katabucin'], 'A sweet lovey-dovey quote', (ctx) => `💗 _${pick(BUCIN, ctx.rng)}_`),
    {
      name: 'roast',
      aliases: ['ejek'],
      desc: 'A light, friendly roast for you or someone',
      usage: '[@user]',
      async run(ctx) {
        const who = ctx.target() || ctx.userId;
        await ctx.reply({ text: `🔥 ${tag(who)}\n${pick(ROASTS, ctx.rng)}\n\n_Bercanda ya, peace!_ ✌️`, mentions: [who] });
      },
    },
  ],
};
