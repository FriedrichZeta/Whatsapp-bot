// Hangman: guess the word one letter at a time (type a single letter), 6 lives.
// `hangman` uses English words, `tebakhuruf` Indonesian ones.
import {
  begin, finish, award, prizeText, winnerLine, pick, restartTimer, normalize, tag,
} from './lib/games-engine.js';
import { HANGMAN_EN, HANGMAN_ID } from './data/games-wordlists.js';

export const LIVES = 6;
export const PRIZE = 60;
const TIMEOUT = 180_000;

const GALLOWS = [
  ['  +---+', '  |   |', '      |', '      |', '      |', '      |', '========='],
  ['  +---+', '  |   |', '  O   |', '      |', '      |', '      |', '========='],
  ['  +---+', '  |   |', '  O   |', '  |   |', '      |', '      |', '========='],
  ['  +---+', '  |   |', '  O   |', ' /|   |', '      |', '      |', '========='],
  ['  +---+', '  |   |', '  O   |', ' /|\\  |', '      |', '      |', '========='],
  ['  +---+', '  |   |', '  O   |', ' /|\\  |', ' /    |', '      |', '========='],
  ['  +---+', '  |   |', '  O   |', ' /|\\  |', ' / \\  |', '      |', '========='],
];

export const gallows = (wrong) => '```\n' + GALLOWS[Math.min(wrong, LIVES)].join('\n') + '\n```';

function view(s) {
  const word = [...s.word].map((ch) => (s.guessed.has(ch) ? ch.toUpperCase() : '_')).join(' ');
  const misses = [...s.guessed].filter((ch) => !s.word.includes(ch));
  return [
    gallows(misses.length),
    `🔤 *${word}*`,
    `🏷️ ${s.cat} · ❤️ ${'♥'.repeat(LIVES - misses.length)}${'♡'.repeat(misses.length)}`,
    misses.length ? `❌ ${misses.map((m) => m.toUpperCase()).join(' ')}` : '',
  ].filter(Boolean).join('\n');
}

export default {
  category: 'game',
  commands: [
    {
      name: 'hangman',
      aliases: ['tebakhuruf'],
      desc: 'Guess the word letter by letter before the stick figure is complete',
      async run(ctx) {
        const indo = ctx.command === 'tebakhuruf';
        const e = pick(ctx, indo ? 'hangman-id' : 'hangman-en', indo ? HANGMAN_ID : HANGMAN_EN);
        const s = {
          game: 'hangman',
          title: indo ? 'Tebak Huruf' : 'Hangman',
          emoji: '🪢',
          word: e.word.toLowerCase(),
          cat: e.cat,
          guessed: new Set(),
          timeoutMs: TIMEOUT,
          hints: 0,
        };
        const misses = () => [...s.guessed].filter((ch) => !s.word.includes(ch)).length;
        const solved = () => [...s.word].every((ch) => s.guessed.has(ch));
        const prize = () => Math.max(10, PRIZE - 15 * s.hints);
        s.question = view(s);

        const win = async (c) => {
          finish(c, s);
          const p = prize();
          const paid = award(c, c.userId, 'hangman', p);
          await c.reply({
            text: `🎉 ${winnerLine(c, c.userId)} solved it: *${s.word.toUpperCase()}*!\n${prizeText(c, paid, p)}`,
            mentions: c.isGroup ? [c.userId] : [],
          });
        };

        s.answer = async (c) => {
          const t = normalize(c.text);
          // A full-word guess: only taken when it's right, so normal chat isn't eaten.
          if (t.length > 1) {
            if (t.replace(/ /g, '') !== s.word) return false;
            await win(c);
            return true;
          }
          if (!/^[a-z]$/.test(t)) return false;
          if (s.guessed.has(t)) {
            await c.reply(`🔁 *${t.toUpperCase()}* was already guessed.`);
            return true;
          }
          s.guessed.add(t);
          restartTimer(c, s, TIMEOUT);
          if (solved()) {
            await win(c);
            return true;
          }
          if (misses() >= LIVES) {
            finish(c, s);
            await c.reply(`${gallows(LIVES)}\n💀 *Game over!* The word was *${s.word.toUpperCase()}*.`);
            return true;
          }
          s.question = view(s);
          const good = s.word.includes(t);
          await c.reply({
            text: `${good ? `✅ Yes, *${t.toUpperCase()}* is in it!` : `❌ No *${t.toUpperCase()}*. ${tag(c.userId)} lost a life.`}\n\n${view(s)}`,
            mentions: good ? [] : [c.userId],
          });
          return true;
        };
        s.hint = () => {
          const hidden = [...new Set(s.word)].filter((ch) => !s.guessed.has(ch));
          if (s.hints >= 2 || hidden.length <= 1) return '🙅 No more hints!';
          s.hints += 1;
          const ch = hidden[0];
          s.guessed.add(ch);
          s.question = view(s);
          return `💡 *Hint ${s.hints}/2:* I filled in the letter *${ch.toUpperCase()}*. (prize now 💰 ${prize()})\n\n${view(s)}`;
        };
        s.giveup = (c) => `🏳️ ${winnerLine(c, c.userId)} gave up. The word was *${s.word.toUpperCase()}*.`;
        s.timeout = () => `⏰ *Time's up!* The word was *${s.word.toUpperCase()}*.`;

        if (!(await begin(ctx, s))) return false;
        await ctx.reply(
          `🪢 *${s.title.toUpperCase()}*\n\n${view(s)}\n\nType *one letter* to guess (or the whole word).\n` +
            `⏱️ ${TIMEOUT / 60_000} min per move · 💰 ${PRIZE} coins · 💡 \`${ctx.prefix}hint\` · 🏳️ \`${ctx.prefix}giveup\``,
        );
      },
    },
  ],
};
