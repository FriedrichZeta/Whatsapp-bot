// Family life: proposals, marriage, divorce, the couple bonus, and houses that pay rent.
import { MARRIAGE, HOUSES, HOUSE_RENT_MAX_DAYS, DAY } from '../data.js';
import { countOf, removeItem, normalize, notify } from '../player.js';
import { duration, itemLabel, num } from '../format.js';

/** Extra coins (0.05 = +5%) for married players when both played recently. */
export function coupleBonus(store, p, t) {
  if (!p.partner) return 0;
  const partner = store.get(p.partner);
  if (!partner || partner.partner !== p.id) return 0;
  const recent = (x) => t - (x.lastActive || 0) <= MARRIAGE.activeWindow;
  return recent(p) && recent(partner) ? MARRIAGE.coupleBonus : 0;
}

/** Pays the daily rent of a player's house. Returns coins paid. */
export function payRent(p, t) {
  if (!p.house) return 0;
  if (!p.lastRent) {
    p.lastRent = t;
    return 0;
  }
  const days = Math.floor((t - p.lastRent) / DAY);
  if (days < 1) return 0;
  p.lastRent += days * DAY;
  const paid = HOUSES[p.house].rent * Math.min(days, HOUSE_RENT_MAX_DAYS);
  p.coins += paid;
  return paid;
}

const findHouse = (q) => {
  const k = (q || '').toLowerCase();
  const words = { gubuk: 'hut', rumah: 'house', home: 'house' };
  return HOUSES[k] ? k : words[k] || Object.keys(HOUSES).find((id) => HOUSES[id].name.toLowerCase().includes(k) && k.length >= 3) || null;
};

export function registerFamily({ def, store, firstMention, playerFrom }) {
  const proposals = () => {
    store.world.proposals ??= {};
    return store.world.proposals;
  };
  const pendingFor = (id, t) => {
    const pr = proposals()[id];
    if (pr && t - pr.at > MARRIAGE.proposalTime) {
      delete proposals()[id];
      return null;
    }
    return pr || null;
  };

  def(['marry', 'nikah', 'propose'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const targetId = firstMention(ctx);
    if (!targetId) return `💍 Usage: \`${x}marry @user\` (you need a ${itemLabel('wedding_ring')} from the \`${x}shop\`)`;
    const v = playerFrom(ctx, targetId);
    if (!v) return '❓ That player has not started playing yet.';
    normalize(v);
    if (p.partner) return `💞 You are already married to *${store.get(p.partner)?.name || 'someone'}*.`;
    if (v.partner) return `💔 *${v.name}* is already married.`;
    if (!countOf(p, 'wedding_ring')) return `💍 You need a ${itemLabel('wedding_ring')} to propose. Buy one: \`${x}buy wedding ring\``;
    const other = pendingFor(v.id, ctx.t);
    if (other && other.from !== p.id) return `⏳ Someone else is already waiting for *${v.name}*'s answer. Try later.`;
    proposals()[v.id] = { from: p.id, at: ctx.t };
    notify(v, `💍 *${p.name}* proposed to you! Answer with \`${x}accept\` or \`${x}decline\`.`);
    store.set(v);
    return {
      text: `💍 *${p.name}* kneels and proposes to *${v.name}*! 💐\n${v.name}, answer with \`${x}accept\` or \`${x}decline\` within ${duration(MARRIAGE.proposalTime)}.`,
      mentions: [targetId],
    };
  });

  def(['accept', 'terima'], (ctx) => {
    const p = ctx.p;
    const pr = pendingFor(p.id, ctx.t);
    if (!pr) return '💌 Nobody has proposed to you (or the proposal expired).';
    delete proposals()[p.id];
    const from = store.get(pr.from);
    if (!from) return '💔 The person who proposed is gone.';
    normalize(from);
    if (p.partner || from.partner) return '💔 One of you is already married.';
    if (!countOf(from, 'wedding_ring')) return `💔 *${from.name}* no longer has a wedding ring, so the wedding is off.`;
    removeItem(from, 'wedding_ring');
    p.partner = from.id;
    from.partner = p.id;
    p.marriedAt = ctx.t;
    from.marriedAt = ctx.t;
    notify(from, `💒 *${p.name}* said yes! You are now married.`);
    store.set(from);
    return {
      text: `💒 *${p.name}* said YES! *${from.name}* and *${p.name}* are now married! 🎉\n💞 Couple bonus: +${Math.round(MARRIAGE.coupleBonus * 100)}% coins while you both play.`,
      mentions: [from.id],
    };
  });

  def(['decline', 'tolak'], (ctx) => {
    const p = ctx.p;
    const pr = pendingFor(p.id, ctx.t);
    if (!pr) return '💌 You have no proposal to decline.';
    delete proposals()[p.id];
    const from = store.get(pr.from);
    if (from) notify(from, `💔 *${p.name}* declined your proposal. You keep the ring.`);
    return `🙅 You declined *${from?.name || 'the'}*'s proposal.`;
  });

  def(['divorce', 'cerai'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    if (!p.partner) return '💔 You are not married.';
    const ex = store.get(p.partner);
    if ((ctx.args[0] || '').toLowerCase() !== 'confirm') {
      return `⚠️ Divorcing *${ex?.name || 'your partner'}* costs 💰 ${num(MARRIAGE.divorceCost)} in lawyer fees. Type \`${x}divorce confirm\` to go ahead.`;
    }
    if (p.coins < MARRIAGE.divorceCost) return `💸 The lawyer wants ${num(MARRIAGE.divorceCost)} coins. You have ${num(p.coins)}.`;
    p.coins -= MARRIAGE.divorceCost;
    p.partner = null;
    p.marriedAt = 0;
    if (ex && ex.partner === p.id) {
      ex.partner = null;
      ex.marriedAt = 0;
      notify(ex, `💔 *${p.name}* filed for divorce. You are single again.`);
      store.set(ex);
    }
    return `💔 You and *${ex?.name || 'your partner'}* are divorced. (💰 ${num(MARRIAGE.divorceCost)} paid)`;
  });

  def(['partner', 'pasangan', 'spouse'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const pr = pendingFor(p.id, ctx.t);
    if (!p.partner) {
      return `💔 You are single.${pr ? `\n💍 *${store.get(pr.from)?.name || 'Someone'}* proposed to you! \`${x}accept\` or \`${x}decline\`` : `\nPropose with \`${x}marry @user\` and a ${itemLabel('wedding_ring')}.`}`;
    }
    const s = store.get(p.partner);
    const bonus = coupleBonus(store, p, ctx.t);
    return [
      `💞 *${p.name}* ❤️ *${s?.name || 'someone'}*`,
      '',
      `💒 Married for ${duration(Math.max(1000, ctx.t - p.marriedAt))}`,
      s ? `⭐ Partner level ${s.level} · ${s.house ? `${HOUSES[s.house].emoji} ${HOUSES[s.house].name}` : 'no house'}` : '',
      bonus ? `✨ Couple bonus active: +${Math.round(bonus * 100)}% coins` : `💤 Couple bonus inactive (both must play within ${duration(MARRIAGE.activeWindow)})`,
    ].filter(Boolean).join('\n');
  });

  // ---------- houses ----------

  def(['house', 'rumah', 'home'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const sub = (ctx.args[0] || '').toLowerCase();
    const current = p.house ? HOUSES[p.house] : null;
    const tradeIn = current ? Math.floor(current.price / 2) : 0;
    if (sub === 'buy' || sub === 'beli') {
      const id = findHouse(ctx.args[1]);
      if (!id) return `🏠 Usage: \`${x}house buy <${Object.keys(HOUSES).join('|')}>\``;
      const h = HOUSES[id];
      if (p.house === id) return `🏠 You already live in a ${h.name}.`;
      if (current && h.price <= current.price) return `🏠 Your ${current.name} is already better than a ${h.name}.`;
      const cost = h.price - tradeIn;
      if (p.coins < cost) return `💸 A ${h.name} costs ${num(cost)} coins${tradeIn ? ` (after 💰 ${num(tradeIn)} for your old home)` : ''}. You have ${num(p.coins)}.`;
      p.coins -= cost;
      p.house = id;
      p.lastRent = ctx.t;
      return `${h.emoji} Welcome to your new *${h.name}*! (💰 ${num(cost)})\n💵 Rent: ${num(h.rent)} coins a day · ❤️ +${Math.round(h.regen * 100)}% HP regen`;
    }
    if (sub === 'sell' || sub === 'jual') {
      if (!current) return '🏠 You don\'t own a house.';
      p.coins += tradeIn;
      p.house = null;
      return `🏚️ You sold your ${current.name} for 💰 ${num(tradeIn)}.`;
    }
    const lines = ['🏠 *HOUSES*', ''];
    lines.push(current ? `You live in a ${current.emoji} *${current.name}*. Next rent in ${duration(Math.max(0, p.lastRent + DAY - ctx.t))}.` : 'You are homeless. 🥲', '');
    for (const [id, h] of Object.entries(HOUSES)) {
      lines.push(`${h.emoji} *${h.name}* (\`${id}\`)${p.house === id ? ' ✅' : ''} · 💰 ${num(h.price)}`, `   💵 ${num(h.rent)}/day rent · ❤️ +${Math.round(h.regen * 100)}% HP regen`);
    }
    lines.push('', `Buy: \`${x}house buy <type>\`${current ? ` (your home counts for 💰 ${num(tradeIn)})` : ''} · Sell: \`${x}house sell\``, `_Rent piles up for up to ${HOUSE_RENT_MAX_DAYS} days and is paid when you play._`);
    return lines.join('\n');
  });

  function before(ctx) {
    const paid = payRent(ctx.p, ctx.t);
    if (paid) ctx.notes.push(`🏠 Your ${HOUSES[ctx.p.house].name} earned 💰 ${num(paid)} rent.`);
  }

  return { before, coupleBonus: (p, t) => coupleBonus(store, p, t) };
}
