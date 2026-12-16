// Tebak Angka: the bot thinks of a number from 1 to 100; type numbers and it says higher or lower.
// Plain numbers are only taken while a game runs in that chat (so Tic Tac Toe moves still work otherwise).
import {
  begin, finish, award, prizeText, winnerLine, randInt, restartTimer,
} from './lib/games-engine.js';

export const MAX = 100;
export const BASE_PRIZE = 60;
const TIMEOUT = 120_000;

/** Prize after `tries` guesses: full for a quick guess, less the more guesses it took. */
export const prizeFor = (tries, hints = 0) => Math.max(10, BASE_PRIZE - 5 * Math.max(0, tries - 3) - 10 * hints);

export default {
  category: 'game',
  commands: [
    {
      name: 'tebakangka',
      aliases: ['guessnumber', 'angka'],
      desc: 'Guess the number from 1 to 100 (higher or lower)',
      async run(ctx) {
        const secret = randInt(ctx.rng, 1, MAX);
        const s = {
          game: 'tebakangka',
          title: 'Tebak Angka',
          emoji: '🔢',
          secret,
          low: 1,
          high: MAX,
          tries: 0,
          hints: 0,
          timeoutMs: TIMEOUT,
        };
        const range = () => `🎯 Between *${s.low}* and *${s.high}*`;
        s.question = `I'm thinking of a number from 1 to ${MAX}. ${range()}`;

        s.answer = async (c) => {
          const t = c.text.trim();
          if (!/^\d{1,3}$/.test(t)) return false;
          const n = Number(t);
          if (n < 1 || n > MAX) return false;
          s.tries += 1;
          if (n === s.secret) {
            finish(c, s);
            const prize = prizeFor(s.tries, s.hints);
            const paid = award(c, c.userId, 'tebakangka', prize);
            await c.reply({
              text: `🎉 *${n}* is right! ${winnerLine(c, c.userId)} guessed it in ${s.tries} ${s.tries === 1 ? 'try' : 'tries'}!\n${prizeText(c, paid, prize)}`,
              mentions: c.isGroup ? [c.userId] : [],
            });
            return true;
          }
          if (n < s.secret) s.low = Math.max(s.low, n + 1);
          else s.high = Math.min(s.high, n - 1);
          s.question = `I'm thinking of a number from 1 to ${MAX}. ${range()}`;
          // Each guess gives a little more time, so a lively game doesn't get cut off.
          if (s.endsAt - c.now() < 30_000) restartTimer(c, s, 30_000);
          await c.reply(`${n < s.secret ? '⬆️ *Higher!*' : '⬇️ *Lower!*'} (${n})\n${range()} · tries: ${s.tries}`);
          return true;
        };
        s.hint = () => {
          if (s.hints >= 2) return '🙅 No more hints!';
          s.hints += 1;
          if (s.hints === 1) return `💡 *Hint 1/2:* it's an *${s.secret % 2 ? 'odd' : 'even'}* number. (prize −10)`;
          return `💡 *Hint 2/2:* it's ${s.secret % 5 === 0 ? '' : '*not* '}a multiple of 5, and ${s.secret > 50 ? 'above' : 'at most'} 50. (prize −10)`;
        };
        s.giveup = (c) => `🏳️ ${winnerLine(c, c.userId)} gave up. The number was *${s.secret}*.`;
        s.timeout = () => `⏰ *Time's up!* The number was *${s.secret}* (${s.tries} guesses made).`;

        if (!(await begin(ctx, s))) return false;
        await ctx.reply(
          `🔢 *TEBAK ANGKA*\n\n🤫 I'm thinking of a number from *1* to *${MAX}*.\nJust type a number in the chat, I'll say higher or lower!\n\n` +
            `⏱️ ${TIMEOUT / 1000}s · 💰 up to ${BASE_PRIZE} coins · 💡 \`${ctx.prefix}hint\` · 🏳️ \`${ctx.prefix}giveup\``,
        );
      },
    },
  ],
};
