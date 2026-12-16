// Family 100: one survey question, many answers. Everyone in the chat can score.
import {
  begin, finish, award, isMatch, pick, tag, timeLeft,
} from './lib/games-engine.js';
import { FAMILY100 } from './data/games-family100.js';

export const PER_ANSWER = 15;
export const TOP_BONUS = 40;
const TIMEOUT = 90_000;

function boardText(s, revealAll = false) {
  return s.answers
    .map((a, i) => {
      const who = s.found[i];
      if (who) return `${i + 1}. ✅ *${a[0]}* — ${tag(who)}`;
      return revealAll ? `${i + 1}. ❌ ${a[0]}` : `${i + 1}. ${'▢ '.repeat(Math.min(a[0].length, 10)).trim()}`;
    })
    .join('\n');
}

function finalText(ctx, s, header) {
  const scores = {};
  for (const who of Object.values(s.found)) scores[who] = (scores[who] || 0) + 1;
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const lines = [header, '', `❓ *${s.q}*`, '', boardText(s, true)];
  if (ranked.length) {
    const best = ranked[0][1];
    const top = ranked.filter(([, n]) => n === best).map(([id]) => id);
    const paid = top.map((id) => award(ctx, id, 'family100', TOP_BONUS));
    lines.push('', `🏆 Top finder${top.length > 1 ? 's' : ''}: ${top.map(tag).join(', ')} (${best} answer${best > 1 ? 's' : ''})`);
    lines.push(paid.some(Boolean) ? `💰 Bonus +${TOP_BONUS} coins · 🏅 +1 point` : `🏅 +1 point`);
  } else {
    lines.push('', '😅 Nobody found anything this time!');
  }
  return { text: lines.join('\n'), mentions: [...new Set(Object.values(s.found))] };
}

export default {
  category: 'game',
  commands: [
    {
      name: 'family100',
      aliases: ['f100', 'survei'],
      desc: 'Survey game: find all the popular answers together',
      async run(ctx) {
        const e = pick(ctx, 'family100', FAMILY100);
        const s = {
          game: 'family100',
          title: 'Family 100',
          emoji: '👨‍👩‍👧‍👦',
          q: e.q,
          answers: e.a,
          found: {}, // index -> userId
          timeoutMs: TIMEOUT,
          hints: 0,
        };
        s.question = `❓ *${e.q}*\n\n${boardText(s)}`;

        s.answer = async (c) => {
          const i = s.answers.findIndex((a) => isMatch(c.text, a));
          if (i < 0) return false;
          if (s.found[i]) {
            await c.reply(`😅 *${s.answers[i][0]}* was already found by ${tag(s.found[i])}!`);
            return true;
          }
          s.found[i] = c.userId;
          const paid = award(c, c.userId, 'family100', PER_ANSWER, { win: false });
          const left = s.answers.length - Object.keys(s.found).length;
          s.question = `❓ *${e.q}*\n\n${boardText(s)}`;
          if (!left) {
            finish(c, s);
            await c.reply(finalText(c, s, '🎉 *ALL ANSWERS FOUND!* 🎉'));
            return true;
          }
          await c.reply({
            text: `✅ ${tag(c.userId)} found *${s.answers[i][0]}*! ${paid ? `💰 +${paid}` : ''}\n\n${boardText(s)}\n\n🔎 ${left} left · ⏱️ ${timeLeft(c, s)}`,
            mentions: [c.userId],
          });
          return true;
        };
        s.hint = (c) => {
          const i = s.answers.findIndex((_, k) => !s.found[k]);
          if (s.hints >= 3 || i < 0) return '🙅 No more hints!';
          s.hints += 1;
          const a = s.answers[i][0];
          return `💡 *Hint ${s.hints}/3:* answer #${i + 1} starts with *${a[0].toUpperCase()}* and has ${a.replace(/ /g, '').length} letters.`;
        };
        s.giveup = (c) => finalText(c, s, `🏳️ ${tag(c.userId)} ended the game.`);
        s.timeout = () => finalText(ctx, s, "⏰ *Time's up!*");

        if (!(await begin(ctx, s))) return false;
        await ctx.reply(
          `${s.emoji} *FAMILY 100*\n\n${s.question}\n\n` +
            `Type your answers in the chat! Each one found = 💰 ${PER_ANSWER} coins, top finder gets 💰 ${TOP_BONUS} more.\n` +
            `⏱️ ${TIMEOUT / 1000}s · 💡 \`${ctx.prefix}hint\` · 🏳️ \`${ctx.prefix}giveup\``,
        );
      },
    },
  ],
};
