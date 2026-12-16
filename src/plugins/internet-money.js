// Money: crypto prices (CoinGecko) and currency conversion (open.er-api.com). Both free, no key.
import { NetError, enc, getJson, request, safeRun, usage } from './lib/net-http.js';

const COINS = {
  btc: 'bitcoin', bitcoin: 'bitcoin', eth: 'ethereum', ethereum: 'ethereum', bnb: 'binancecoin', sol: 'solana',
  xrp: 'ripple', ada: 'cardano', doge: 'dogecoin', dot: 'polkadot', trx: 'tron', ltc: 'litecoin', matic: 'matic-network',
  usdt: 'tether', usdc: 'usd-coin', ton: 'the-open-network', shib: 'shiba-inu', avax: 'avalanche-2', link: 'chainlink',
  pepe: 'pepe', xlm: 'stellar', near: 'near', atom: 'cosmos', sui: 'sui',
};

const money = (n, currency, locale) => {
  const digits = n !== 0 && Math.abs(n) < 1 ? 8 : 2;
  return Number(n).toLocaleString(locale, { style: 'currency', currency, maximumFractionDigits: digits });
};

/** "1.000.000" -> 1000000, "1,5" -> 1.5, "2.5" -> 2.5, "1.234,56" -> 1234.56 */
export function parseAmount(s) {
  let t = String(s).trim();
  if (t.includes('.') && t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (t.includes(',')) t = t.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

/** "100 usd idr", "usd idr", "100 usd to idr", "50 eur ke jpy" -> { amount, from, to } or null. */
export function parseKurs(args) {
  const words = args.filter((w) => !/^(to|ke|in|=)$/i.test(w));
  let amount = 1;
  if (words.length === 3) {
    amount = parseAmount(words.shift());
    if (Number.isNaN(amount)) return null;
  }
  if (words.length !== 2 || !words.every((w) => /^[a-z]{3}$/i.test(w))) return null;
  return { amount, from: words[0].toUpperCase(), to: words[1].toUpperCase() };
}

export default {
  category: 'internet',
  commands: [
    {
      name: 'crypto',
      aliases: ['kripto', 'cg'],
      desc: 'Crypto price in IDR and USD',
      usage: '<coin>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const q = ctx.text.trim().toLowerCase();
        if (!q) return usage(ctx, '🪙', '<coin>', 'btc');
        const service = 'CoinGecko';
        let id = COINS[q];
        let name = null;
        if (!id) {
          const found = await getJson(ctx, `https://api.coingecko.com/api/v3/search?query=${enc(q)}`, { service });
          const coin = found?.coins?.[0];
          id = coin?.id;
          name = coin ? `${coin.name} (${String(coin.symbol).toUpperCase()})` : null;
        }
        if (!id) {
          await ctx.reply(`🪙 I couldn't find a coin called "${q}".`);
          return false;
        }
        const prices = await getJson(ctx, `https://api.coingecko.com/api/v3/simple/price?ids=${enc(id)}&vs_currencies=idr,usd&include_24hr_change=true`, { service });
        const p = prices?.[id];
        if (!p || p.usd == null) {
          await ctx.reply(`🪙 No price available for "${q}" right now.`);
          return false;
        }
        const change = p.usd_24h_change;
        const trend = change == null ? '' : `\n${change >= 0 ? '📈' : '📉'} 24h: ${change >= 0 ? '+' : ''}${change.toFixed(2)}%`;
        await ctx.reply(`🪙 *${name || id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}*\n\n🇮🇩 ${money(p.idr, 'IDR', 'id-ID')}\n🇺🇸 ${money(p.usd, 'USD', 'en-US')}${trend}\n\n_Source: CoinGecko_`);
      }),
    },
    {
      name: 'kurs',
      aliases: ['convert', 'currency', 'exchange'],
      desc: 'Convert money between currencies',
      usage: '[amount] <from> <to>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const k = parseKurs(ctx.args);
        if (!k) return usage(ctx, '💱', '[amount] <from> <to>', '100 usd idr');
        const r = await request(ctx, `https://open.er-api.com/v6/latest/${k.from}`, { service: 'the exchange rate service' });
        if (r.status >= 500 || (!r.data && !r.ok)) throw new NetError('😕 The exchange rate service had a problem. Try again later.');
        if (r.data?.result !== 'success') {
          await ctx.reply(`💱 I don't know the currency "${k.from}". Use 3-letter codes like USD, IDR, EUR, JPY, SGD, MYR.`);
          return false;
        }
        const rate = r.data.rates?.[k.to];
        if (rate == null) {
          await ctx.reply(`💱 I don't know the currency "${k.to}". Use 3-letter codes like USD, IDR, EUR, JPY, SGD, MYR.`);
          return false;
        }
        const fmt = (n, c) => {
          try {
            return Number(n).toLocaleString('en-US', { style: 'currency', currency: c, maximumFractionDigits: n !== 0 && Math.abs(n) < 1 ? 6 : 2 });
          } catch {
            return `${n} ${c}`;
          }
        };
        await ctx.reply(`💱 *${fmt(k.amount, k.from)}* = *${fmt(k.amount * rate, k.to)}*\n\n1 ${k.from} = ${rate} ${k.to}\n_Updated: ${r.data.time_last_update_utc || 'today'}_`);
      }),
    },
  ],
};
