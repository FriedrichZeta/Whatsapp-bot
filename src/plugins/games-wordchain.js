// Word chain (sambung kata): reply with a word that starts with the last letter of the previous word.
// No repeats. Each turn has a timer: when it runs out, whoever played the last word wins.
// In a private chat the bot plays against you.
import {
  begin, finish, award, prizeText, normalize, restartTimer, tag, shuffle,
} from './lib/games-engine.js';
import { CHAIN_EN, CHAIN_ID } from './data/games-wordlists.js';

export const TURN_MS = 30_000;
export const PER_WORD = 5;
export const WIN_BONUS = 40;
export const MIN_LEN = 3;

const lastLetter = (w) => w.at(-1);

export default {
  category: 'game',
  commands: [
    {
      name: 'wordchain',
      aliases: ['sambungkata'],
      desc: 'Word chain: each word starts with the last letter of the one before',
      async run(ctx) {
        const indo = ctx.command === 'sambungkata';
        const list = indo ? CHAIN_ID : CHAIN_EN;
        const start = list[Math.floor(ctx.rng() * list.length)];
        const s = {
          game: 'wordchain',
          title: indo ? 'Sambung Kata' : 'Word Chain',
          emoji: '🔗',
          last: start,
          lastBy: 'bot',
          used: new Set([start]),
          scores: {},
          chain: 1,
          hints: 0,
          timeoutMs: TURN_MS,
        };
        const need = () => lastLetter(s.last).toUpperCase();
        const status = () => `🔗 Last word: *${s.last.toUpperCase()}* → next starts with *${need()}*`;
        s.question = status();

        const botWord = (c) => shuffle(list, c.rng).find((w) => w[0] === lastLetter(s.last) && !s.used.has(w));

        const finalText = (c, header) => {
          const lines = [header];
          const winner = s.lastBy !== 'bot' && !s.gaveUp ? s.lastBy : null;
          if (s.gaveUp) {
            lines.push('No winner this round.');
          } else if (winner) {
            const paid = award(c, winner, 'wordchain', WIN_BONUS);
            lines.push(`🏆 ${tag(winner)} played the last word (*${s.last.toUpperCase()}*) and wins!`, prizeText(c, paid, WIN_BONUS));
          } else if (Object.keys(s.scores).length && !c.isGroup) {
            lines.push(`🤖 The bot played the last word (*${s.last.toUpperCase()}*). Bot wins this time!`);
          } else {
            lines.push('😴 Nobody played a word.');
          }
          const ranked = Object.entries(s.scores).sort((a, b) => b[1] - a[1]);
          if (ranked.length) lines.push('', `📊 Chain length: *${s.chain}*`, ...ranked.map(([id, n]) => `• ${tag(id)}: ${n} word${n > 1 ? 's' : ''}`));
          return { text: lines.join('\n'), mentions: Object.keys(s.scores) };
        };

        s.answer = async (c) => {
          const t = normalize(c.text);
          if (!/^[a-z]+$/.test(t) || t[0] !== lastLetter(s.last)) return false;
          if (t.length < MIN_LEN) {
            await c.reply(`✋ Words need at least ${MIN_LEN} letters.`);
            return true;
          }
          if (s.used.has(t)) {
            await c.reply(`🔁 *${t.toUpperCase()}* was already used! Try another word starting with *${need()}*.`);
            return true;
          }
          if (c.isGroup && s.lastBy === c.userId) {
            await c.reply(`✋ ${tag(c.userId)}, let someone else go first!`);
            return true;
          }
          s.used.add(t);
          s.last = t;
          s.lastBy = c.userId;
          s.chain += 1;
          s.scores[c.userId] = (s.scores[c.userId] || 0) + 1;
          award(c, c.userId, 'wordchain', PER_WORD, { win: false });
          if (!c.isGroup) {
            const reply = botWord(c);
            if (!reply) {
              finish(c, s);
              await c.reply(finalText(c, `🤯 I can't think of a word starting with *${need()}*... you beat me!`));
              return true;
            }
            s.used.add(reply);
            s.last = reply;
            s.lastBy = 'bot';
            s.chain += 1;
            restartTimer(c, s, TURN_MS);
            s.question = status();
            await c.reply(`✅ *${t.toUpperCase()}*! My turn: 🤖 *${reply.toUpperCase()}*\n➡️ Your word starts with *${need()}* · ⏱️ ${TURN_MS / 1000}s`);
            return true;
          }
          restartTimer(c, s, TURN_MS);
          s.question = status();
          await c.reply({ text: `✅ ${tag(c.userId)}: *${t.toUpperCase()}* (+${PER_WORD})\n➡️ Next starts with *${need()}* · ⏱️ ${TURN_MS / 1000}s`, mentions: [c.userId] });
          return true;
        };
        s.hint = (c) => {
          if (s.hints >= 2) return '🙅 No more hints!';
          const w = botWord(c);
          if (!w) return '🙅 Even I have no idea for this one!';
          s.hints += 1;
          return `💡 *Hint ${s.hints}/2:* try a word like *${w[0].toUpperCase()}${w.slice(1, 2)}${'_'.repeat(w.length - 2)}*`;
        };
        s.giveup = (c) => {
          s.gaveUp = true; // giving up means no winner
          return finalText(c, `🏳️ ${tag(c.userId)} ended the chain.`);
        };
        s.timeout = () => finalText(ctx, "⏰ *Time's up!*");

        if (!(await begin(ctx, s))) return false;
        await ctx.reply(
          `🔗 *${s.title.toUpperCase()}*\n\n` +
            `Reply with a word that starts with the *last letter* of the previous word. No repeats, ${MIN_LEN}+ letters.\n` +
            `${ctx.isGroup ? "You can't go twice in a row." : "You're playing against me! 🤖"}\n\n` +
            `🤖 First word: *${start.toUpperCase()}* → starts with *${need()}*\n\n` +
            `⏱️ ${TURN_MS / 1000}s per turn · 💰 ${PER_WORD}/word, last word standing wins 💰 ${WIN_BONUS} · 🏳️ \`${ctx.prefix}giveup\``,
        );
      },
    },
  ],
};
