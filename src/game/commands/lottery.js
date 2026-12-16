// Daily lottery: buy tickets; at midnight UTC one ticket wins the pot. More tickets, better odds.
import { LOTTERY, DAY } from '../data.js';
import { notify } from '../player.js';
import { duration, num } from '../format.js';

export function registerLottery({ def, store, rng }) {
  const today = (t) => Math.floor(t / DAY);
  const state = (t) => {
    store.world.lottery ??= { day: today(t), tickets: {}, pot: LOTTERY.seed, last: null };
    return store.world.lottery;
  };
  const totalTickets = (l) => Object.values(l.tickets).reduce((a, b) => a + b, 0);

  /** Runs the draw once a day has passed. Called before every command. */
  function drawIfDue(t) {
    const l = state(t);
    if (l.day >= today(t)) return;
    const total = totalTickets(l);
    if (total) {
      let roll = rng() * total;
      const winnerId = Object.keys(l.tickets).find((id) => (roll -= l.tickets[id]) < 0) || Object.keys(l.tickets)[0];
      const winner = store.get(winnerId);
      if (winner) {
        winner.coins += l.pot;
        winner.stats.lotteryWins = (winner.stats.lotteryWins || 0) + 1;
        notify(winner, `🎟️ *You won the lottery!* 💰 ${num(l.pot)} coins with ${l.tickets[winnerId]} of ${total} tickets!`);
      }
      l.last = { name: winner?.name || 'Someone', pot: l.pot, tickets: total };
      l.pot = LOTTERY.seed;
    }
    // With no tickets sold, the pot carries over.
    l.tickets = {};
    l.day = today(t);
  }

  def(['lottery', 'lotto', 'ticket', 'tickets'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const l = state(ctx.t);
    const sub = (ctx.args[0] || '').toLowerCase();
    const mine = l.tickets[p.id] || 0;

    if (sub === 'buy' || /^\d+$/.test(sub)) {
      const n = Number(/^\d+$/.test(sub) ? sub : ctx.args[1]) || 1;
      const room = LOTTERY.maxTickets - mine;
      if (room <= 0) return `🎟️ You already have the maximum of ${LOTTERY.maxTickets} tickets for today's draw.`;
      const buy = Math.min(n, room);
      const cost = buy * LOTTERY.price;
      if (p.coins < cost) return `💸 ${buy > 1 ? `${buy} tickets cost` : 'A ticket costs'} ${num(cost)} coins. You have ${num(p.coins)}.`;
      p.coins -= cost;
      l.tickets[p.id] = mine + buy;
      l.pot += Math.floor(cost * LOTTERY.potShare);
      const total = totalTickets(l);
      return `🎟️ You bought ${buy} ticket${buy > 1 ? 's' : ''} for 💰 ${num(cost)}. You have ${l.tickets[p.id]} of ${total} (${Math.round((l.tickets[p.id] / total) * 100)}% chance).\n💰 Pot: ${num(l.pot)}`;
    }

    const total = totalTickets(l);
    return [
      '🎟️ *DAILY LOTTERY*',
      '',
      `💰 Pot: *${num(l.pot)}* coins`,
      `🎫 Tickets sold: ${total}${mine ? ` · yours: ${mine} (${Math.round((mine / total) * 100)}% chance)` : ''}`,
      `⏳ Draw in ${duration((l.day + 1) * DAY - ctx.t)} (midnight UTC)`,
      l.last ? `🏆 Last winner: *${l.last.name}* won 💰 ${num(l.last.pot)}` : '',
      '',
      `Buy: \`${x}lottery buy <amount>\` (💰 ${LOTTERY.price} each, up to ${LOTTERY.maxTickets} a day)`,
    ].filter((line, i, a) => line !== '' || a[i - 1] !== '').join('\n');
  });

  return { drawIfDue };
}
