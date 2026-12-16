// Casino games for RPG coins (no real money): coinflip and slots.
import { CASINO, SLOTS } from '../data.js';
import { num } from '../format.js';

export function registerCasino({ def, rng }) {
  /** Reads a bet like "100", "all" or "half". Returns { bet } or { error }. */
  function parseBet(p, args, x, cmd) {
    const raw = (args.find((a) => /^(\d+|all|half|max)$/i.test(a)) || '').toLowerCase();
    if (!raw) return { error: `🎲 Usage: \`${x}${cmd} <bet>\` (${num(CASINO.minBet)} to ${num(CASINO.maxBet)} coins)` };
    let bet = raw === 'all' || raw === 'max' ? p.coins : raw === 'half' ? Math.floor(p.coins / 2) : Number(raw);
    bet = Math.min(bet, CASINO.maxBet);
    if (bet < CASINO.minBet) return { error: `🎲 The minimum bet is ${num(CASINO.minBet)} coins.` };
    if (bet > p.coins) return { error: `💸 You only have ${num(p.coins)} coins.` };
    return { bet };
  }

  def(['coinflip', 'cf', 'flip'], (ctx) => {
    const p = ctx.p;
    const { bet, error } = parseBet(p, ctx.args, ctx.prefix, 'coinflip');
    if (error) return `${error}${error.startsWith('🎲 Usage') ? `\nPick a side if you like: \`${ctx.prefix}coinflip 100 tails\`` : ''}`;
    const call = ctx.args.some((a) => /^t(ails?)?$/i.test(a)) ? 'tails' : 'heads';
    const result = rng() < 0.5 ? 'heads' : 'tails';
    const won = result === call;
    p.coins += won ? bet : -bet;
    if (won) p.stats.gambleWins += 1;
    return [
      `🪙 You bet 💰 ${num(bet)} on *${call}*... the coin lands on *${result}*!`,
      won ? `🎉 You win 💰 ${num(bet)}!` : `😢 You lose 💰 ${num(bet)}.`,
      `💰 Balance: ${num(p.coins)}`,
    ].join('\n');
  });

  def(['slots', 'slot', 'spin'], (ctx) => {
    const p = ctx.p;
    const { bet, error } = parseBet(p, ctx.args, ctx.prefix, 'slots');
    if (error) return error;
    const reels = [0, 1, 2].map(() => SLOTS.symbols[Math.floor(rng() * SLOTS.symbols.length)]);
    const counts = {};
    for (const r of reels) counts[r] = (counts[r] || 0) + 1;
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    let mult = 0;
    if (best[1] === 3) mult = SLOTS.three[best[0]] || SLOTS.threeDefault;
    else if (best[1] === 2) mult = SLOTS.two;
    const payout = Math.floor(bet * mult);
    p.coins += payout - bet;
    if (payout > bet) p.stats.gambleWins += 1;
    const verdict = mult >= 10 ? `💥 *JACKPOT!* You win 💰 ${num(payout)}!`
      : mult > 1 ? `🎉 You win 💰 ${num(payout)}!`
        : `😢 No luck. You lose 💰 ${num(bet)}.`;
    return [`🎰 *SLOTS* · bet 💰 ${num(bet)}`, '', `┃ ${reels.join(' ┃ ')} ┃`, '', verdict, `💰 Balance: ${num(p.coins)}`].join('\n');
  });
}
