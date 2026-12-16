// Ask the bot: yes/no (8ball/apakah), when (kapan), can (bisakah), how many (berapa), who (siapa).
import { ANSWERS_YESNO, ANSWERS_WHEN, ANSWERS_CAN } from './data/fun-misc.js';
import { pick, tag } from './lib/fun-utils.js';

function askCommand(name, aliases, desc, answer, emoji = '🎱') {
  return {
    name,
    aliases,
    desc,
    usage: '<question>',
    async run(ctx) {
      const q = ctx.text.trim();
      if (!q) {
        await ctx.reply(`${emoji} Usage: \`${ctx.prefix}${ctx.command} <question>\`, e.g. \`${ctx.prefix}${ctx.command} aku bakal kaya?\``);
        return false;
      }
      const word = /^(8ball|magicball)$/.test(ctx.command) ? '' : `${ctx.command} `;
      await ctx.reply(`${emoji} *Pertanyaan:* ${word}${q}\n💬 *Jawaban:* ${answer(ctx)}`);
    },
  };
}

export default {
  category: 'fun',
  commands: [
    askCommand('8ball', ['apakah', 'magicball'], 'Ask a yes/no question', (ctx) => pick(ANSWERS_YESNO, ctx.rng)),
    askCommand('kapan', ['when'], 'Ask when something will happen', (ctx) => pick(ANSWERS_WHEN, ctx.rng), '📅'),
    askCommand('bisakah', ['bisa'], 'Ask if something is possible', (ctx) => pick(ANSWERS_CAN, ctx.rng), '🤔'),
    askCommand('berapa', ['howmany'], 'Ask how many / how much', (ctx) => {
      const n = ctx.rng() < 0.85 ? Math.floor(ctx.rng() * 101) : Math.floor(ctx.rng() * 10000);
      return `*${n.toLocaleString('id-ID')}* 🔢`;
    }, '🔢'),
    {
      name: 'siapa',
      aliases: ['who'],
      desc: 'Ask "who...?" and the bot picks someone in the group',
      usage: '<question>',
      group: true,
      async run(ctx) {
        const q = ctx.text.trim();
        if (!q) {
          await ctx.reply(`👀 Usage: \`${ctx.prefix}siapa <question>\`, e.g. \`${ctx.prefix}siapa yang paling rajin?\``);
          return false;
        }
        const meta = await ctx.groupMeta().catch(() => null);
        const bots = ctx.wa?.botIds?.() || [];
        const people = (meta?.participants || []).filter((p) => !(p.ids || [p.id]).some((id) => bots.includes(id)));
        if (!people.length) {
          await ctx.reply("😅 I couldn't see the group members right now. Try again in a moment.");
          return false;
        }
        const chosen = pick(people, ctx.rng).id;
        await ctx.reply({ text: `👀 *Pertanyaan:* siapa ${q}\n💬 *Jawaban:* ${tag(chosen)}`, mentions: [chosen] });
      },
    },
  ],
};
