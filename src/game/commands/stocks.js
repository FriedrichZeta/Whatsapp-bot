// Stock market: shared prices that move on their own over time. Buy low, sell high.
// Prices follow a random walk computed from the tick number, so they only depend on time
// (no game randomness is used, and every player sees the same market).
import { STOCKS, STOCK_TICK, STOCK_FEE } from '../data.js';
import { num } from '../format.js';

/** Small seeded generator: the same (code, tick) always gives the same numbers. */
function noise(code, tick) {
  let h = 2166136261;
  for (const ch of `${code}:${tick}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const next = () => {
    h = (h + 0x6d2b79f5) | 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const u = Math.max(next(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next()); // standard normal
}

const MAX_STEPS = 2000; // after a very long break only the most recent ticks are simulated
const round2 = (n) => Math.round(n * 100) / 100;

export function marketState(store, t) {
  const tick = Math.floor(t / STOCK_TICK);
  const s = store.world.stocks ??= { tick, prices: {}, prev: {} };
  for (const [code, st] of Object.entries(STOCKS)) {
    s.prices[code] ??= st.base;
    s.prev[code] ??= s.prices[code];
  }
  if (tick > s.tick) {
    for (let k = Math.max(s.tick + 1, tick - MAX_STEPS + 1); k <= tick; k++) {
      for (const [code, st] of Object.entries(STOCKS)) {
        const price = s.prices[code];
        if (k === tick) s.prev[code] = price;
        const drift = 0.05 * Math.log(st.base / price); // pulls prices back toward the base
        const next = price * Math.exp(drift + st.vol * noise(code, k));
        s.prices[code] = round2(Math.min(st.base * 5, Math.max(st.base * 0.2, next)));
      }
    }
    s.tick = tick;
  }
  return s;
}

/** What a player's shares are worth right now. */
export function stockValue(store, p, t) {
  const s = marketState(store, t);
  return Math.floor(Object.entries(p.stocks || {}).reduce((sum, [code, h]) => sum + (s.prices[code] || 0) * h.shares, 0));
}

const findCode = (q) => {
  const c = (q || '').toUpperCase();
  return STOCKS[c] ? c : Object.keys(STOCKS).find((k) => STOCKS[k].name.toUpperCase().startsWith(c) && c.length >= 3) || null;
};

const change = (now, before) => {
  const pct = before ? ((now - before) / before) * 100 : 0;
  return `${pct > 0 ? '🟢 +' : pct < 0 ? '🔴 ' : '⚪ '}${pct.toFixed(1)}%`;
};

export function registerStocks({ def, store }) {
  def(['stocks', 'saham', 'stock'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const s = marketState(store, ctx.t);
    const next = (s.tick + 1) * STOCK_TICK - ctx.t;
    const lines = ['📈 *STOCK MARKET*', ''];
    for (const [code, st] of Object.entries(STOCKS)) {
      const own = p.stocks[code]?.shares ? ` · you: ${num(p.stocks[code].shares)}` : '';
      lines.push(`${st.emoji} *${code}* ${st.name}`, `   💰 ${s.prices[code].toFixed(2)} ${change(s.prices[code], s.prev[code])}${own}`);
    }
    lines.push('', `⏱️ Prices move every ${Math.round(STOCK_TICK / 60000)} minutes (next in ${Math.ceil(next / 60000)}m); % is the last move. Fee: ${STOCK_FEE * 100}% per trade.`,
      `\`${x}buystock <code> <amount|max>\` · \`${x}sellstock <code> <amount|all>\` · \`${x}portfolio\``);
    return lines.join('\n');
  });

  def(['buystock', 'belisaham'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const code = findCode(ctx.args[0]);
    if (!code) return `📈 Usage: \`${x}buystock <code> <amount|max>\`. Codes: ${Object.keys(STOCKS).join(', ')}`;
    const s = marketState(store, ctx.t);
    const price = s.prices[code];
    const unit = price * (1 + STOCK_FEE);
    const arg = (ctx.args[1] || '1').toLowerCase();
    const n = ['max', 'all'].includes(arg) ? Math.floor(p.coins / unit) : Math.floor(Number(arg));
    if (!n || n < 1) return Number.isNaN(n) ? `📈 Usage: \`${x}buystock ${code} <amount|max>\`` : `💸 You can't afford a share of ${code} (💰 ${unit.toFixed(2)}).`;
    const cost = Math.ceil(unit * n);
    if (p.coins < cost) return `💸 ${num(n)} ${code} cost ${num(cost)} coins (with fee). You have ${num(p.coins)}.`;
    p.coins -= cost;
    const h = p.stocks[code] ??= { shares: 0, cost: 0 };
    h.shares += n;
    h.cost += cost;
    p.stats.stockTrades += 1;
    return `📈 Bought *${num(n)}* ${STOCKS[code].emoji} ${code} at ${price.toFixed(2)} for 💰 ${num(cost)}. You own ${num(h.shares)}.`;
  });

  def(['sellstock', 'jualsaham'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const code = findCode(ctx.args[0]);
    if (!code) return `📉 Usage: \`${x}sellstock <code> <amount|all>\``;
    const h = p.stocks[code];
    if (!h?.shares) return `📉 You don't own any ${code}.`;
    const arg = (ctx.args[1] || 'all').toLowerCase();
    const n = ['all', 'max'].includes(arg) ? h.shares : Math.floor(Number(arg));
    if (!n || n < 1) return `📉 Usage: \`${x}sellstock ${code} <amount|all>\``;
    if (n > h.shares) return `📉 You only own ${num(h.shares)} ${code}.`;
    const price = marketState(store, ctx.t).prices[code];
    const got = Math.floor(price * n * (1 - STOCK_FEE));
    const basis = Math.round((h.cost * n) / h.shares);
    h.shares -= n;
    h.cost -= basis;
    if (!h.shares) delete p.stocks[code];
    p.coins += got;
    p.stats.stockTrades += 1;
    const pl = got - basis;
    return `📉 Sold *${num(n)}* ${code} at ${price.toFixed(2)} for 💰 ${num(got)}. ${pl >= 0 ? `🟢 Profit +${num(pl)}` : `🔴 Loss ${num(pl)}`}`;
  });

  def(['portfolio', 'porto'], (ctx) => {
    const p = ctx.p;
    const s = marketState(store, ctx.t);
    const held = Object.entries(p.stocks).filter(([, h]) => h.shares > 0);
    if (!held.length) return `💼 You don't own any stocks. See \`${ctx.prefix}stocks\`.`;
    let value = 0;
    let cost = 0;
    const lines = [`💼 *${p.name}'s portfolio*`, ''];
    for (const [code, h] of held) {
      const v = Math.floor(s.prices[code] * h.shares);
      value += v;
      cost += h.cost;
      lines.push(`${STOCKS[code].emoji} *${code}* · ${num(h.shares)} shares · 💰 ${num(v)} (${change(v, h.cost)})`);
    }
    lines.push('', `Total value: 💰 *${num(value)}* · paid ${num(cost)} · ${value >= cost ? '🟢' : '🔴'} ${num(value - cost)}`);
    return lines.join('\n');
  });
}
