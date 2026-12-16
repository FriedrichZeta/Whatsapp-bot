// One-question-one-answer quizzes (tebak kata, trivia, flags, math...): build a command from a question bank.
import {
  begin, finish, award, prizeText, winnerLine, isMatch, pick, maskAnswer, revealMore,
} from './games-engine.js';

export const MAX_HINTS = 3;

const secs = (ms) => `${Math.round(ms / 1000)}s`;

/** The footer under every question: time, prize and how to get help. */
export function footer(ctx, { timeoutMs, prize, hint = true }) {
  const x = ctx.prefix || '!';
  return `⏱️ ${secs(timeoutMs)} · 💰 ${prize} coins${hint ? ` · 💡 \`${x}hint\`` : ''} · 🏳️ \`${x}giveup\``;
}

/**
 * Makes a single-answer session.
 * @param {object} ctx
 * @param {object} q
 * @param {string} q.game stats key, like "tebakkata"
 * @param {string} q.title shown name, like "Tebak Kata"
 * @param {string} q.emoji
 * @param {string} q.question the full question text (shown again if someone tries to start another game)
 * @param {string[]} q.answers accepted answers (the first one is shown)
 * @param {number} q.prize coins
 * @param {number} [q.timeoutMs]
 * @param {string} [q.explain] said after the answer is revealed
 * @param {boolean|((ctx, s) => string)} [q.hint] false = no hints; a function = custom hint text
 * @param {(input: string) => boolean} [q.check] custom answer check (math)
 */
export function quizSession(ctx, q) {
  const display = q.display || q.answers[0];
  const timeoutMs = q.timeoutMs || 60_000;
  const s = {
    game: q.game,
    title: q.title,
    emoji: q.emoji,
    question: q.question,
    solution: display,
    accepted: q.answers,
    timeoutMs,
    base: q.prize,
    prize: q.prize,
    hints: 0,
    shown: new Set(),
  };
  const explain = q.explain ? `\n💡 ${q.explain}` : '';
  const check = q.check || ((text) => isMatch(text, q.answers));

  s.answer = async (c) => {
    if (!check(c.text)) return false;
    finish(c, s);
    const paid = award(c, c.userId, q.game, s.prize);
    await c.reply({
      text: `🎉 *Correct!* ${winnerLine(c, c.userId)} got it!\n✅ Answer: *${display}*${explain}\n${prizeText(c, paid, s.prize)}`,
      mentions: c.isGroup ? [c.userId] : [],
    });
    return true;
  };

  s.hint = (c) => {
    if (q.hint === false) return '🙅 No hints for this one. You can do it!';
    if (s.hints >= MAX_HINTS) return `🙅 That's all the hints (${MAX_HINTS}/${MAX_HINTS}). Give it a go, or \`${c.prefix}giveup\`.`;
    let text;
    if (typeof q.hint === 'function') {
      text = q.hint(c, s);
      if (!text) return '🙅 No more hints for this one.';
    } else {
      if (!revealMore(display, s.shown, c.rng)) return '🙅 No more hints for this one.';
      text = `\`${maskAnswer(display, s.shown)}\``;
    }
    s.hints += 1;
    s.prize = Math.max(1, Math.round(s.base * (1 - 0.25 * s.hints)));
    return `💡 *Hint ${s.hints}/${MAX_HINTS}:* ${text}\n💰 Prize is now *${s.prize}* coins.`;
  };

  s.giveup = (c) => `🏳️ ${winnerLine(c, c.userId)} gave up!\n✅ The answer was *${display}*.${explain}`;
  s.timeout = () => `⏰ *Time's up!* Nobody got it.\n✅ The answer was *${display}*.${explain}`;
  return s;
}

/** Starts a quiz session and asks the question. Returns false if another game is running. */
export async function startQuiz(ctx, q) {
  const s = quizSession(ctx, q);
  if (!(await begin(ctx, s))) return false;
  await ctx.reply(`${q.emoji} *${q.title.toUpperCase()}*\n\n${q.question}\n\n${footer(ctx, { timeoutMs: s.timeoutMs, prize: q.prize, hint: q.hint !== false })}`);
  return true;
}

/**
 * A command that asks a random question from a bank.
 * @param {object} def {name, aliases, desc, game, title, emoji, bank, prize, timeoutMs?, ask(entry) => question text,
 *   answers(entry) => string[], explain?(entry) => string}
 */
export function quizCommand(def) {
  return {
    name: def.name,
    aliases: def.aliases || [],
    desc: def.desc,
    async run(ctx) {
      const entry = pick(ctx, def.game, def.bank);
      const answers = def.answers(entry);
      return startQuiz(ctx, {
        game: def.game,
        title: def.title,
        emoji: def.emoji,
        question: def.ask(entry, ctx),
        answers,
        display: def.display?.(entry),
        prize: def.prize,
        timeoutMs: def.timeoutMs,
        explain: def.explain?.(entry),
      });
    },
  };
}
