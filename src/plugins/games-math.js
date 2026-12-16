// Quick maths: a random sum, harder levels pay more.
import { startQuiz } from './lib/games-quiz.js';
import { randInt } from './lib/games-engine.js';

export const LEVELS = {
  easy: { prize: 15, timeoutMs: 30_000, emoji: '🟢' },
  medium: { prize: 35, timeoutMs: 45_000, emoji: '🟡' },
  hard: { prize: 80, timeoutMs: 60_000, emoji: '🟠' },
  extreme: { prize: 160, timeoutMs: 90_000, emoji: '🔴' },
};
const LEVEL_ALIASES = { e: 'easy', mudah: 'easy', gampang: 'easy', m: 'medium', sedang: 'medium', normal: 'medium', h: 'hard', sulit: 'hard', susah: 'hard', x: 'extreme', ekstrem: 'extreme', extrem: 'extreme', impossible: 'extreme' };

/** Makes a question for a level: { text, answer } (answer is always a whole number). */
export function makeProblem(level, rng) {
  const r = (a, b) => randInt(rng, a, b);
  const pickOne = (...fns) => fns[Math.floor(rng() * fns.length)]();
  switch (level) {
    case 'easy':
      return pickOne(
        () => { const a = r(1, 20), b = r(1, 20); return { text: `${a} + ${b}`, answer: a + b }; },
        () => { const a = r(5, 30), b = r(1, a); return { text: `${a} - ${b}`, answer: a - b }; },
        () => { const a = r(2, 10), b = r(2, 10); return { text: `${a} × ${b}`, answer: a * b }; },
      );
    case 'medium':
      return pickOne(
        () => { const a = r(12, 25), b = r(3, 12); return { text: `${a} × ${b}`, answer: a * b }; },
        () => { const b = r(3, 12), q = r(4, 20); return { text: `${b * q} ÷ ${b}`, answer: q }; },
        () => { const a = r(50, 500), b = r(50, 500), c = r(10, 99); return { text: `${a} + ${b} - ${c}`, answer: a + b - c }; },
      );
    case 'hard':
      return pickOne(
        () => { const a = r(12, 40), b = r(12, 40), c = r(10, 200); return { text: `${a} × ${b} + ${c}`, answer: a * b + c }; },
        () => { const a = r(10, 60), b = r(10, 60), c = r(3, 15); return { text: `(${a} + ${b}) × ${c}`, answer: (a + b) * c }; },
        () => { const a = r(13, 30); return { text: `${a}²`, answer: a * a }; },
        () => { const b = r(6, 25), q = r(12, 60), c = r(5, 50); return { text: `${b * q} ÷ ${b} - ${c}`, answer: q - c }; },
      );
    default: // extreme
      return pickOne(
        () => { const a = r(25, 99), b = r(25, 99), c = r(11, 60), d = r(11, 60); return { text: `${a} × ${b} - ${c} × ${d}`, answer: a * b - c * d }; },
        () => { const a = r(101, 999), b = r(11, 99); return { text: `${a} × ${b}`, answer: a * b }; },
        () => { const a = r(31, 99); return { text: `${a}² - ${a}`, answer: a * a - a }; },
        () => { const a = r(5, 15); return { text: `${a}³`, answer: a * a * a }; },
        () => { const b = r(12, 40), q = r(25, 150), c = r(2, 9); return { text: `(${b * q} ÷ ${b}) × ${c} - ${b}`, answer: q * c - b }; },
      );
  }
}

/** Reads a number answer: "1,234", "1.234" and "1 234" all count. */
export function readNumber(text) {
  const t = String(text).trim().replace(/[\s.,]/g, '');
  return /^-?\d+$/.test(t) ? Number(t) : null;
}

export default {
  category: 'game',
  commands: [
    {
      name: 'math',
      aliases: ['mtk', 'matematika'],
      desc: 'Solve a quick sum. Harder levels pay more',
      usage: '[easy|medium|hard|extreme]',
      async run(ctx) {
        const want = (ctx.args[0] || 'easy').toLowerCase();
        const level = LEVELS[want] ? want : LEVEL_ALIASES[want];
        if (!level) {
          const list = Object.entries(LEVELS).map(([k, v]) => `${v.emoji} \`${k}\` · 💰 ${v.prize}`).join('\n');
          await ctx.reply(`🧮 Pick a level:\n${list}\n\nExample: \`${ctx.prefix}math hard\``);
          return false;
        }
        const cfg = LEVELS[level];
        const p = makeProblem(level, ctx.rng);
        const answer = String(p.answer);
        return startQuiz(ctx, {
          game: 'math',
          title: `Math (${level})`,
          emoji: '🧮',
          question: `${cfg.emoji} *${p.text} = ?*`,
          answers: [answer],
          prize: cfg.prize,
          timeoutMs: cfg.timeoutMs,
          check: (text) => readNumber(text) === p.answer,
          hint: (_c, s) => {
            if (s.hints === 0) return `The answer has *${answer.replace('-', '').length}* digit(s)${p.answer < 0 ? ' and is negative' : ''}.`;
            if (s.hints === 1) return `It ends in *${answer.at(-1)}*.`;
            if (s.hints === 2 && answer.replace('-', '').length > 2) return `It starts with *${answer.replace('-', '')[0]}*.`;
            return null;
          },
        });
      },
    },
  ],
};
