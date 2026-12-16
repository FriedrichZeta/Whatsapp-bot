// Player market: list items for other players to buy. Sales are paid out even while the seller is offline.
import { ITEMS, MARKET, DAY } from '../data.js';
import { addItem, countOf, removeItem, notify } from '../player.js';
import { itemLabel, num, findItem } from '../format.js';

export function registerMarket({ def, store }) {
  const market = () => {
    store.world.market ??= { nextId: 1, listings: [] };
    return store.world.market;
  };
  const nameOf = (id) => store.get(id)?.name || 'Someone';
  const line = (l) => `#${l.id} ${itemLabel(l.item, l.qty)} · 💰 ${num(l.price)} each · by ${nameOf(l.seller)}`;

  /** Returns unsold items from old listings to their sellers. */
  function expire(t) {
    const m = market();
    const keep = [];
    for (const l of m.listings) {
      if (t - l.created < MARKET.days * DAY) {
        keep.push(l);
        continue;
      }
      const seller = store.get(l.seller);
      if (seller) {
        addItem(seller, l.item, l.qty);
        notify(seller, `📦 Your market listing of ${itemLabel(l.item, l.qty)} expired, so the items came back to you.`);
      }
    }
    m.listings = keep;
  }

  def(['market', 'mk', 'auction', 'ah'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    expire(ctx.t);
    const m = market();
    const [first = '', ...rest] = ctx.args;
    const sub = first.toLowerCase();

    if (sub === 'sell' || sub === 'list') {
      const nums = rest.filter((a) => /^\d+$/.test(a));
      const query = rest.filter((a) => !/^\d+$/.test(a)).join(' ');
      const id = findItem(query);
      if (!id || nums.length < 2) return `🏪 Usage: \`${x}market sell <item> <amount> <price each>\`\nExample: \`${x}market sell gem 2 400\``;
      const [qty, price] = nums.map(Number);
      if (qty < 1 || price < 1) return '❓ Amount and price must be at least 1.';
      const worn = Object.values(p.equipped).includes(id) ? 1 : 0;
      if (countOf(p, id) - worn < qty) return `🎒 You only have ${countOf(p, id) - worn} ${ITEMS[id].name} to sell${worn ? ' (not counting the one you wear)' : ''}.`;
      if (m.listings.filter((l) => l.seller === p.id).length >= MARKET.maxListings) return `🏪 You can have ${MARKET.maxListings} listings at once. Cancel one first.`;
      removeItem(p, id, qty);
      const listing = { id: m.nextId++, seller: p.id, item: id, qty, price, created: ctx.t };
      m.listings.push(listing);
      return `🏪 Listed! ${line(listing)}\nThe market keeps ${Math.round(MARKET.fee * 100)}% of the sale. Listings last ${MARKET.days} days.`;
    }

    if (sub === 'buy') {
      const listing = m.listings.find((l) => l.id === Number(rest[0]));
      if (!listing) return `❓ Usage: \`${x}market buy <listing number> [amount]\`. See \`${x}market\`.`;
      if (listing.seller === p.id) return `🙃 That's your own listing. Use \`${x}market cancel ${listing.id}\` to take it back.`;
      const qty = Math.min(listing.qty, Number(rest[1]) || listing.qty);
      const cost = qty * listing.price;
      if (p.coins < cost) return `💸 ${qty} costs 💰 ${num(cost)}, but you have ${num(p.coins)}. Try a smaller amount: \`${x}market buy ${listing.id} 1\``;
      p.coins -= cost;
      addItem(p, listing.item, qty);
      listing.qty -= qty;
      if (!listing.qty) m.listings = m.listings.filter((l) => l !== listing);
      const earned = Math.floor(cost * (1 - MARKET.fee));
      const seller = store.get(listing.seller);
      if (seller) {
        seller.coins += earned;
        seller.stats.marketSales = (seller.stats.marketSales || 0) + 1;
        notify(seller, `💰 *${p.name}* bought ${itemLabel(listing.item, qty)} from you on the market. You got ${num(earned)} coins.`);
      }
      return `🛒 You bought ${itemLabel(listing.item, qty)} for 💰 ${num(cost)} from ${nameOf(listing.seller)}.`;
    }

    if (sub === 'cancel' || sub === 'remove') {
      const listing = m.listings.find((l) => l.id === Number(rest[0]) && l.seller === p.id);
      if (!listing) return `❓ Usage: \`${x}market cancel <listing number>\`. See \`${x}market mine\`.`;
      m.listings = m.listings.filter((l) => l !== listing);
      addItem(p, listing.item, listing.qty);
      return `↩️ Listing #${listing.id} cancelled. ${itemLabel(listing.item, listing.qty)} returned to your bag.`;
    }

    if (sub === 'mine' || sub === 'my') {
      const own = m.listings.filter((l) => l.seller === p.id);
      if (!own.length) return `🏪 You have no listings. Sell with \`${x}market sell <item> <amount> <price each>\``;
      return ['🏪 *Your listings*', '', ...own.map(line), '', `Cancel: \`${x}market cancel <number>\``].join('\n');
    }

    // Browse, optionally filtered by item: "market gem"
    const filterId = first ? findItem(ctx.args.join(' ')) : null;
    if (first && !filterId) return `❓ Unknown item "${ctx.args.join(' ')}".`;
    const shown = m.listings.filter((l) => !filterId || l.item === filterId).sort((a, b) => a.price - b.price).slice(0, 15);
    return [
      `🏪 *PLAYER MARKET*${filterId ? ` · ${ITEMS[filterId].name}` : ''}`,
      '',
      ...(shown.length ? shown.map(line) : ['_Nothing for sale right now._']),
      '',
      `Buy: \`${x}market buy <number> [amount]\` · Sell: \`${x}market sell <item> <amount> <price each>\``,
      `Search: \`${x}market <item>\` · Yours: \`${x}market mine\``,
    ].join('\n');
  });
}
