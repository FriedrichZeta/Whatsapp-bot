// Bank, loans, insurance and free reward claims (airdrop, monthly, redeem codes).
import {
  BANK, LOAN, INSURANCE, AIRDROP_COOLDOWN, MONTHLY_COOLDOWN, DAY, ITEMS, SEEDS,
} from '../data.js';
import { addItem, addXp } from '../player.js';
import { duration, itemLabel, num } from '../format.js';

export const bankCap = (p) => BANK.capacity(p.bank.level);

/**
 * Reads an amount like "500", "2.5k", "1m", "all" or "half". `all` is what "all" means here.
 * Returns a whole number, or null if the text is not an amount.
 */
export function parseAmount(arg, all) {
  const a = String(arg || '').toLowerCase().replace(/[,_]/g, '');
  if (['all', 'semua', 'max', 'allin'].includes(a)) return Math.max(0, Math.floor(all));
  if (['half', 'setengah'].includes(a)) return Math.max(0, Math.floor(all / 2));
  const m = a.match(/^(\d+(?:\.\d+)?)(k|rb|m|jt)?$/);
  if (!m) return null;
  const mult = { k: 1e3, rb: 1e3, m: 1e6, jt: 1e6 }[m[2]] || 1;
  return Math.floor(Number(m[1]) * mult);
}

/** Pays the interest the bank owes since the player last played. Returns coins paid. */
export function payInterest(p, t) {
  const b = p.bank;
  if (!b.lastInterest || b.balance <= 0) {
    b.lastInterest = t;
    return 0;
  }
  const days = Math.floor((t - b.lastInterest) / DAY);
  if (days < 1) return 0;
  b.lastInterest += days * DAY;
  let paid = 0;
  for (let i = 0; i < Math.min(days, BANK.maxDays); i++) {
    const gain = Math.min(Math.floor(b.balance * BANK.interest), BANK.interestCap(b.level), bankCap(p) - b.balance);
    if (gain <= 0) break;
    b.balance += gain;
    paid += gain;
  }
  return paid;
}

/** Takes an overdue loan back from the wallet, then the bank. Returns a note, or null. */
export function collectLoan(p, t) {
  const l = p.loan;
  if (!l || t < l.due) return null;
  let penalty = '';
  if (!l.late) {
    l.late = true;
    const extra = Math.ceil(l.owed * LOAN.latePenalty);
    l.owed += extra;
    penalty = ` A late fee of 💰 ${num(extra)} was added.`;
  }
  const wallet = Math.min(p.coins, l.owed);
  p.coins -= wallet;
  l.owed -= wallet;
  const bank = Math.min(p.bank.balance, l.owed);
  p.bank.balance -= bank;
  l.owed -= bank;
  if (!wallet && !bank && !penalty) return null;
  const took = [wallet && `💰 ${num(wallet)} from your wallet`, bank && `💰 ${num(bank)} from your bank`].filter(Boolean).join(' and ');
  if (l.owed <= 0) {
    p.loan = null;
    return `🏦 *Your loan was overdue.*${penalty} The bank took ${took}. The loan is now paid off.`;
  }
  return `🏦 *Your loan is overdue!*${penalty}${took ? ` The bank took ${took}.` : ''} You still owe 💰 ${num(l.owed)}. It is taken automatically whenever you have coins.`;
}

export const loanLimit = (p) => Math.min(LOAN.max, LOAN.perLevel * p.level * (1 + (p.rebirths || 0)));

export function registerEconomy({ def, rng, randInt, reward, cooldownLeft, waitMsg, store }) {
  const areaMult = (p) => p.maxArea;

  // ---------- bank ----------

  function bankText(ctx) {
    const p = ctx.p;
    const x = ctx.prefix;
    const b = p.bank;
    const cap = bankCap(p);
    const next = b.balance > 0 && b.lastInterest ? duration(Math.max(0, b.lastInterest + DAY - ctx.t)) : null;
    const lines = [
      `🏦 *${p.name}'s bank account*`,
      '',
      `💳 Balance: *${num(b.balance)}* / ${num(cap)}`,
      `👛 Wallet: ${num(p.coins)}`,
      `🏷️ Account level ${b.level}/${BANK.maxLevel}`,
      `📈 Interest: ${BANK.interest * 100}% a day (up to 💰 ${num(BANK.interestCap(b.level))})${next ? ` · next in ${next}` : ''}`,
      '🛡️ Bank money is safe from robbers and from dying.',
    ];
    if (p.loan) lines.push(`💸 Loan: you owe 💰 ${num(p.loan.owed)}${p.loan.late ? ' (*overdue!*)' : ` · due in ${duration(p.loan.due - ctx.t)}`}`);
    if (p.insuranceUntil > ctx.t) lines.push(`☂️ Insured for ${duration(p.insuranceUntil - ctx.t)}`);
    lines.push('', `\`${x}deposit <amount|all>\` · \`${x}withdraw <amount|all>\``);
    if (b.level < BANK.maxLevel) lines.push(`Bigger account: \`${x}bankup\` (💰 ${num(BANK.upgradeCost(b.level))} → holds ${num(BANK.capacity(b.level + 1))})`);
    return lines.join('\n');
  }

  def(['bank', 'atm', 'rekening'], (ctx) => {
    const sub = (ctx.args[0] || '').toLowerCase();
    const rest = { ...ctx, args: ctx.args.slice(1) };
    if (['deposit', 'depo', 'dep', 'put', 'nabung'].includes(sub)) return deposit(rest);
    if (['withdraw', 'wd', 'tarik', 'take'].includes(sub)) return withdraw(rest);
    if (['up', 'upgrade', 'level'].includes(sub)) return bankUp(ctx);
    return bankText(ctx);
  });

  function deposit(ctx) {
    const p = ctx.p;
    const room = bankCap(p) - p.bank.balance;
    const n = parseAmount(ctx.args[0], Math.min(p.coins, room));
    if (n === null) return `🏦 Usage: \`${ctx.prefix}deposit <amount|all>\`\nYou have 💰 ${num(p.coins)} in your wallet.`;
    if (n < 1 || room <= 0) return room <= 0 ? `🏦 Your bank is full (${num(bankCap(p))}). Upgrade it with \`${ctx.prefix}bankup\`.` : '👛 Your wallet is empty.';
    if (n > p.coins) return `💸 You only have ${num(p.coins)} coins in your wallet.`;
    if (n > room) return `🏦 Your bank only has room for ${num(room)} more coins. Upgrade it with \`${ctx.prefix}bankup\`.`;
    if (!p.bank.balance) p.bank.lastInterest = ctx.t;
    p.coins -= n;
    p.bank.balance += n;
    return `🏦 Deposited 💰 ${num(n)}. Bank: *${num(p.bank.balance)}*/${num(bankCap(p))} · Wallet: ${num(p.coins)}`;
  }

  function withdraw(ctx) {
    const p = ctx.p;
    const n = parseAmount(ctx.args[0], p.bank.balance);
    if (n === null) return `🏦 Usage: \`${ctx.prefix}withdraw <amount|all>\`\nYou have 💰 ${num(p.bank.balance)} in the bank.`;
    if (n < 1) return '🏦 Your bank account is empty.';
    if (n > p.bank.balance) return `🏦 You only have ${num(p.bank.balance)} coins in the bank.`;
    p.bank.balance -= n;
    p.coins += n;
    return `🏧 Withdrew 💰 ${num(n)}. Wallet: *${num(p.coins)}* · Bank: ${num(p.bank.balance)}`;
  }

  function bankUp(ctx) {
    const p = ctx.p;
    const lvl = p.bank.level;
    if (lvl >= BANK.maxLevel) return `🏦 Your account is already at the top level (${BANK.maxLevel}).`;
    const cost = BANK.upgradeCost(lvl);
    if (p.coins < cost) return `💸 Upgrading your account costs ${num(cost)} coins (wallet). You have ${num(p.coins)}.`;
    p.coins -= cost;
    p.bank.level += 1;
    return `🏦 Account upgraded to level *${p.bank.level}* for 💰 ${num(cost)}! It now holds ${num(bankCap(p))} coins and pays up to 💰 ${num(BANK.interestCap(p.bank.level))} interest a day.`;
  }

  def(['deposit', 'depo', 'nabung'], deposit);
  def(['withdraw', 'tarik'], withdraw);
  def(['bankup', 'upbank'], bankUp);

  // ---------- loans ----------

  def(['loan', 'pinjam', 'borrow'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const limit = loanLimit(p);
    const pct = Math.round(LOAN.interest * 100);
    if (!ctx.args[0]) {
      const lines = ['💸 *LOANS*', ''];
      if (p.loan) lines.push(`You owe 💰 *${num(p.loan.owed)}*${p.loan.late ? ' (*overdue*)' : `, due in ${duration(p.loan.due - ctx.t)}`}.`, `Pay back: \`${x}repay <amount|all>\``);
      else lines.push(`You can borrow up to 💰 *${num(limit)}* (grows with your level).`, `Interest: ${pct}%, pay back within ${duration(LOAN.term)}.`, `Late loans get a ${Math.round(LOAN.latePenalty * 100)}% fee and are taken from your wallet and bank automatically.`, '', `Borrow: \`${x}loan <amount>\``);
      return lines.join('\n');
    }
    if (p.loan) return `💸 You already owe 💰 ${num(p.loan.owed)}. Pay it back first with \`${x}repay\`.`;
    const n = parseAmount(ctx.args[0], limit);
    if (!n || n < 1) return `💸 Usage: \`${x}loan <amount>\` (up to ${num(limit)})`;
    if (n > limit) return `💸 Your limit is 💰 ${num(limit)}. Level up to borrow more.`;
    const owed = Math.ceil(n * (1 + LOAN.interest));
    p.loan = { owed, principal: n, takenAt: ctx.t, due: ctx.t + LOAN.term, late: false };
    p.coins += n;
    return `💸 You borrowed 💰 *${num(n)}*. Pay back 💰 ${num(owed)} within ${duration(LOAN.term)} with \`${x}repay\`.\n👛 Wallet: ${num(p.coins)}`;
  });

  def(['repay', 'bayar', 'payback'], (ctx) => {
    const p = ctx.p;
    if (!p.loan) return '💸 You have no loan to pay back. 🎉';
    const n = parseAmount(ctx.args[0], Math.min(p.coins, p.loan.owed));
    if (n === null) return `💸 Usage: \`${ctx.prefix}repay <amount|all>\` · You owe 💰 ${num(p.loan.owed)}.`;
    if (n < 1) return `👛 You have no coins to pay with. Withdraw some: \`${ctx.prefix}withdraw <amount>\``;
    if (n > p.coins) return `💸 You only have ${num(p.coins)} coins in your wallet.`;
    const paid = Math.min(n, p.loan.owed);
    p.coins -= paid;
    p.loan.owed -= paid;
    if (p.loan.owed <= 0) {
      p.loan = null;
      return `✅ You paid 💰 ${num(paid)} and your loan is fully paid off! 👛 ${num(p.coins)} left.`;
    }
    return `💸 You paid 💰 ${num(paid)}. Still owed: 💰 ${num(p.loan.owed)}.`;
  });

  // ---------- insurance ----------

  def(['insurance', 'asuransi', 'insure'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const perDay = INSURANCE.pricePerDay * areaMult(p);
    const left = Math.max(0, p.insuranceUntil - ctx.t);
    const days = Number(ctx.args[0]);
    if (!days || days < 1) {
      return [
        '☂️ *INSURANCE*',
        '',
        'While insured, nobody can rob you.',
        `💰 ${num(perDay)} a day (up to ${INSURANCE.maxDays} days).`,
        left ? `✅ You are insured for ${duration(left)}.` : '❌ You are not insured.',
        '',
        `Buy: \`${x}insurance <days>\``,
      ].join('\n');
    }
    const maxMore = Math.floor((INSURANCE.maxDays * DAY - left) / DAY);
    if (maxMore < 1) return `☂️ You are already insured for ${duration(left)}, the most allowed.`;
    const n = Math.min(Math.floor(days), maxMore);
    const cost = perDay * n;
    if (p.coins < cost) return `💸 ${n} day${n > 1 ? 's' : ''} of insurance costs ${num(cost)} coins. You have ${num(p.coins)}.`;
    p.coins -= cost;
    p.insuranceUntil = Math.max(ctx.t, p.insuranceUntil) + n * DAY;
    return `☂️ Insured for ${n} more day${n > 1 ? 's' : ''} (💰 ${num(cost)}). Protected for *${duration(p.insuranceUntil - ctx.t)}*.`;
  });

  // ---------- airdrop & monthly ----------

  const AIRDROP_LOOT = [
    { weight: 30, give: () => ['potion', 2] },
    { weight: 25, give: () => [Object.keys(SEEDS)[Math.floor(rng() * 4)], 3] },
    { weight: 25, give: () => ['common_box', 1] },
    { weight: 6, give: () => ['rare_box', 1] },
    { weight: 5, give: () => ['lucky_clover', 1] },
    { weight: 5, give: () => ['xp_scroll', 1] },
    { weight: 4, give: () => ['gem', 1] },
  ];

  def(['airdrop', 'crate'], (ctx) => {
    const p = ctx.p;
    const left = cooldownLeft(p, 'airdrop', ctx.t);
    if (left) return waitMsg('catch an airdrop', left);
    p.cooldowns.airdrop = ctx.t + AIRDROP_COOLDOWN;
    const { coins } = reward(ctx, { coins: randInt(rng, 40, 120) * areaMult(p) });
    const total = AIRDROP_LOOT.reduce((a, l) => a + l.weight, 0);
    let roll = rng() * total;
    const [item, n] = (AIRDROP_LOOT.find((l) => (roll -= l.weight) < 0) || AIRDROP_LOOT[0]).give();
    addItem(p, item, n);
    p.stats.airdrops += 1;
    return `🪂 *Airdrop!* A crate lands next to you.\n💰 +${num(coins)} coins · ${itemLabel(item, n)}\n_Next one in ${duration(AIRDROP_COOLDOWN)}._`;
  });

  def(['monthly', 'bulanan'], (ctx) => {
    const p = ctx.p;
    const left = cooldownLeft(p, 'monthly', ctx.t);
    if (left) return waitMsg('claim your monthly reward', left);
    p.cooldowns.monthly = ctx.t + MONTHLY_COOLDOWN;
    const { coins, xp, gained } = reward(ctx, { coins: 3000 * areaMult(p), xp: 50 * p.level });
    addItem(p, 'epic_box', 1);
    addItem(p, 'gem', 3);
    return `🗓️ *Monthly reward!* 💰 +${num(coins)} · ✨ +${num(xp)} XP · ${itemLabel('epic_box', 1)} · ${itemLabel('gem', 3)}` +
      (gained ? `\n🎉 You reached level *${p.level}*!` : '');
  });

  // ---------- redeem codes (written by the bot owner into store.world.redeemCodes) ----------

  def(['redeem', 'kode'], (ctx) => {
    const p = ctx.p;
    const q = (ctx.args[0] || '').trim();
    if (!q) return `🎟️ Usage: \`${ctx.prefix}redeem <code>\`\nCodes are shared by the bot owner during events.`;
    const codes = store.world.redeemCodes || {};
    const key = codes[q] ? q : Object.keys(codes).find((k) => k.toLowerCase() === q.toLowerCase());
    const c = key && codes[key];
    if (!c) return '❌ That code does not exist. Check the spelling.';
    c.usedBy ??= [];
    if (c.expires && ctx.t > c.expires) return '⌛ That code has expired.';
    if (c.usedBy.includes(p.id)) return '🔁 You already used that code.';
    if (c.uses && c.usedBy.length >= c.uses) return '🚫 That code has been used up.';
    c.usedBy.push(p.id);
    const got = [];
    if (c.coins > 0) {
      p.coins += Math.floor(c.coins);
      got.push(`💰 ${num(Math.floor(c.coins))} coins`);
    }
    let gained = 0;
    if (c.xp > 0) {
      gained = addXp(p, Math.floor(c.xp));
      got.push(`✨ ${num(Math.floor(c.xp))} XP`);
    }
    for (const [id, n] of Object.entries(c.items || {})) {
      if (!ITEMS[id] || !(n > 0)) continue;
      addItem(p, id, Math.floor(n));
      got.push(itemLabel(id, Math.floor(n)));
    }
    return `🎉 Code *${key}* redeemed!${got.length ? `\n${got.map((g) => `• ${g}`).join('\n')}` : ''}` +
      (gained ? `\n🎉 You reached level *${p.level}*!` : '');
  });

  /** Runs before every command: interest and overdue loans. */
  function before(ctx) {
    const paid = payInterest(ctx.p, ctx.t);
    if (paid) ctx.notes.push(`🏦 Your bank paid 💰 ${num(paid)} interest. Balance: ${num(ctx.p.bank.balance)}`);
    const loanNote = collectLoan(ctx.p, ctx.t);
    if (loanNote) ctx.notes.push(loanNote);
  }

  return { before };
}
