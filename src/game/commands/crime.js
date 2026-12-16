// Crime: robbing players, jail and bail, wanted levels, police arrests and bounties.
import { CRIME, JOBS } from '../data.js';
import { attack, defense, normalize, notify } from '../player.js';
import { duration, num } from '../format.js';

/** Commands you can't use from a jail cell (main names). */
export const JAIL_BLOCKED = new Set([
  'hunt', 'adventure', 'dungeon', 'chop', 'fish', 'mine', 'kerja', 'gajian', 'rob', 'arrest', 'duel',
  'coinflip', 'slots', 'raid', 'attack', 'airdrop', 'harvest', 'plant', 'collect', 'buystock', 'sellstock',
  'market', 'lottery', 'bounty',
]);

export const jailLeft = (p, t) => Math.max(0, (p.crime?.jailUntil || 0) - t);

/** Lowers the wanted level by one for every few hours that passed. */
export function decayWanted(p, t) {
  const c = p.crime;
  if (c.wanted <= 0) {
    c.wanted = 0;
    c.lastDecay = t;
    return;
  }
  const steps = Math.floor((t - c.lastDecay) / CRIME.wantedDecay);
  if (steps < 1) return;
  c.wanted = Math.max(0, c.wanted - steps);
  c.lastDecay += steps * CRIME.wantedDecay;
}

function addWanted(p, n, t) {
  if (p.crime.wanted <= 0) p.crime.lastDecay = t;
  p.crime.wanted = Math.min(CRIME.wantedMax, p.crime.wanted + n);
  p.crime.sins += n;
}

const jailTime = (p) => Math.min(CRIME.jailMax, CRIME.jailBase + CRIME.jailPerWanted * p.crime.wanted);
const stars = (n) => (n > 0 ? '⭐'.repeat(Math.min(n, CRIME.wantedMax)) : 'none');

/** 0-1 odds that `a` beats `b` in a scuffle: stronger stats help, but nothing is certain. */
function odds(a, b, base, min, max) {
  const atk = attack(a);
  const def = defense(b) * 1.5;
  return Math.max(min, Math.min(max, base + 0.3 * ((atk - def) / (atk + def || 1))));
}

export function registerCrime({ def, store, rng, reward, cooldownLeft, waitMsg, firstMention, playerFrom }) {
  const bounties = () => {
    store.world.bounties ??= {};
    return store.world.bounties;
  };

  /** Gives `collector` every bounty on `target`. Returns a line of text, or ''. */
  function collectBounty(collector, target) {
    const b = bounties()[target.id];
    if (!b || collector.id === target.id) return '';
    delete bounties()[target.id];
    collector.coins += b.total;
    normalize(collector);
    collector.stats.bountiesClaimed += 1;
    notify(target, `🎯 *${collector.name}* claimed the 💰 ${num(b.total)} bounty on your head.`);
    return `🎯 *Bounty claimed!* ${collector.name} collects 💰 ${num(b.total)} for taking down ${target.name}.`;
  }

  function sendToJail(p, t) {
    p.crime.jailUntil = t + jailTime(p);
    p.stats.jailed += 1;
    return p.crime.jailUntil - t;
  }

  const bailCost = (p, t) => Math.ceil(jailLeft(p, t) / 60000) * CRIME.bailPerMinute * p.maxArea;

  // ---------- robbing ----------

  def(['rob', 'maling', 'rampok'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const t = ctx.t;
    const targetId = firstMention(ctx);
    if (!targetId) return `🦹 Usage: \`${x}rob @user\`\nSteal part of someone's wallet. If you get caught, you go to jail.`;
    const v = playerFrom(ctx, targetId);
    if (!v) return '❓ That player has not started playing yet.';
    normalize(v);
    if (p.level < CRIME.robMinLevel) return `🔒 You need level ${CRIME.robMinLevel} to rob people. Train a bit first!`;
    const left = cooldownLeft(p, 'rob', t);
    if (left) return waitMsg('try another robbery', left);
    if (v.createdAt && t - v.createdAt < CRIME.newbieProtection) return `🍼 *${v.name}* is a new player and protected for ${duration(CRIME.newbieProtection - (t - v.createdAt))}.`;
    if (v.insuranceUntil > t) return `☂️ *${v.name}* is insured. Robbing them is pointless.`;
    if (v.crime.protectedUntil > t) return `🚓 *${v.name}* was robbed recently and the police are watching them. Try in ${duration(v.crime.protectedUntil - t)}.`;
    if (v.coins < CRIME.minWallet) return `👛 *${v.name}* has less than ${num(CRIME.minWallet)} coins in their wallet. Not worth it.`;
    p.cooldowns.rob = t + CRIME.robCooldown;

    let chance = odds(p, v, 0.4, 0.15, 0.8);
    if (p.class === 'rogue') chance = Math.min(0.85, chance + 0.1);
    if (rng() < chance) {
      const pct = CRIME.stealMin + rng() * (CRIME.stealMax - CRIME.stealMin);
      const amount = Math.max(1, Math.min(Math.floor(v.coins * pct), CRIME.stealCap(p.maxArea)));
      v.coins -= amount;
      p.coins += amount;
      v.crime.protectedUntil = t + CRIME.victimProtection;
      addWanted(p, 1, t);
      p.stats.robs += 1;
      ctx.track('rob');
      notify(v, `🦹 *${p.name}* robbed you and ran off with 💰 ${num(amount)}! Keep coins safe with \`${x}deposit\` or \`${x}insurance\`.`);
      const bounty = collectBounty(p, v);
      store.set(v);
      return {
        text: [
          `🦹 *ROBBERY* · ${p.name} → ${v.name}`,
          '',
          `💰 Success! You snatched *${num(amount)}* coins (${Math.round(pct * 100)}% of their wallet).`,
          `🚨 Wanted level: ${stars(p.crime.wanted)}`,
          ...(bounty ? ['', bounty] : []),
        ].join('\n'),
        mentions: [targetId],
      };
    }

    const fine = Math.min(p.coins, Math.max(CRIME.fineMin, Math.floor(p.coins * CRIME.finePct)));
    p.coins -= fine;
    const comp = Math.floor(fine / 2);
    v.coins += comp;
    addWanted(p, 2, t);
    p.stats.robFails += 1;
    const time = sendToJail(p, t);
    notify(v, `🚓 *${p.name}* tried to rob you but got caught! You received 💰 ${num(comp)} from their fine.`);
    store.set(v);
    return {
      text: [
        `🚨 *CAUGHT!* ${p.name} tried to rob ${v.name} and was tackled by the police.`,
        '',
        `💸 Fine: ${num(fine)} coins (${num(comp)} go to ${v.name})`,
        `⛓️ Jail: *${duration(time)}* · Wanted: ${stars(p.crime.wanted)}`,
        `Get out early: \`${x}bail\` (💰 ${num(bailCost(p, t))})`,
      ].join('\n'),
      mentions: [targetId],
    };
  });

  // ---------- jail ----------

  def(['jail', 'penjara', 'prison'], (ctx) => {
    const p = ctx.p;
    const left = jailLeft(p, ctx.t);
    if (!left) return `🕊️ You are a free citizen. Wanted level: ${stars(p.crime.wanted)}`;
    return [
      '⛓️ *You are in jail.*',
      '',
      `⏳ Time left: *${duration(left)}*`,
      `💰 Bail: ${num(bailCost(p, ctx.t))} coins · \`${ctx.prefix}bail\``,
      '_You can\'t hunt, work, rob or gamble until you are out._',
    ].join('\n');
  });

  def(['bail', 'tebus'], (ctx) => {
    const p = ctx.p;
    const left = jailLeft(p, ctx.t);
    if (!left) return '🕊️ You are not in jail.';
    const cost = bailCost(p, ctx.t);
    if (p.coins < cost) return `💸 Bail is ${num(cost)} coins and you have ${num(p.coins)} in your wallet. Withdraw from the bank, or wait ${duration(left)}.`;
    p.coins -= cost;
    p.crime.jailUntil = 0;
    return `🔓 You paid 💰 ${num(cost)} bail and walk out free. Behave!`;
  });

  // ---------- wanted level ----------

  def(['sins', 'wanted', 'dosa'], (ctx) => {
    const targetId = firstMention(ctx);
    const p = targetId ? playerFrom(ctx, targetId) : ctx.p;
    if (!p) return '❓ That player has not started playing yet.';
    normalize(p);
    decayWanted(p, ctx.t);
    const c = p.crime;
    return [
      `🚨 *${p.name}'s record*`,
      '',
      `Wanted level: ${stars(c.wanted)} (${c.wanted}/${CRIME.wantedMax})`,
      `Total sins: *${num(c.sins)}* · Robberies: ${p.stats.robs} ✅ / ${p.stats.robFails} ❌ · Jailed ${p.stats.jailed}x`,
      jailLeft(p, ctx.t) ? `⛓️ In jail for ${duration(jailLeft(p, ctx.t))}` : '',
      c.wanted ? `_One star fades every ${duration(CRIME.wantedDecay)}. Police can \`${ctx.prefix}arrest\` wanted players._` : '_Clean record._',
    ].filter(Boolean).join('\n');
  });

  def(['topdosa', 'topsins'], (ctx) => {
    const all = store.all().map(normalize).filter((p) => p.crime.sins > 0)
      .sort((a, b) => b.crime.sins - a.crime.sins || b.crime.wanted - a.crime.wanted);
    if (!all.length) return '😇 Nobody has committed a crime yet. What a peaceful town.';
    const medals = ['🥇', '🥈', '🥉'];
    const lines = ['😈 *MOST WANTED*', ''];
    all.slice(0, 10).forEach((p, i) => lines.push(`${medals[i] || `${i + 1}.`} *${p.name}* · ${num(p.crime.sins)} sins · ${stars(p.crime.wanted)}`));
    return lines.join('\n');
  });

  // ---------- police ----------

  def(['arrest', 'tangkap'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    if (p.job?.id !== 'polisi') return `👮 Only police officers can arrest people. Join the force: \`${x}apply polisi\` (level ${JOBS.polisi.minLevel}).`;
    const targetId = firstMention(ctx);
    if (!targetId) return `👮 Usage: \`${x}arrest @user\` (they need a wanted level)`;
    const v = playerFrom(ctx, targetId);
    if (!v) return '❓ That player has not started playing yet.';
    normalize(v);
    decayWanted(v, ctx.t);
    if (!v.crime.wanted) return `😇 *${v.name}* is not wanted. You can't arrest innocent people.`;
    if (jailLeft(v, ctx.t)) return `⛓️ *${v.name}* is already in jail.`;
    const left = cooldownLeft(p, 'arrest', ctx.t);
    if (left) return waitMsg('make another arrest', left);
    p.cooldowns.arrest = ctx.t + CRIME.arrestCooldown;
    if (rng() >= odds(p, v, 0.55, 0.3, 0.9)) {
      notify(v, `🏃 Officer *${p.name}* tried to arrest you, but you got away!`);
      store.set(v);
      return { text: `🏃 *${v.name}* slipped away from you! Try again in ${duration(CRIME.arrestCooldown)}.`, mentions: [targetId] };
    }
    const wanted = v.crime.wanted;
    const time = sendToJail(v, ctx.t);
    const fine = Math.floor(v.coins * 0.1);
    v.coins -= fine;
    v.crime.wanted = 0;
    p.stats.arrests += 1;
    const { coins } = reward(ctx, { coins: CRIME.arrestReward * wanted * p.maxArea });
    notify(v, `🚓 Officer *${p.name}* arrested you! Jail: ${duration(time)}, fine: 💰 ${num(fine)}.`);
    const bounty = collectBounty(p, v);
    store.set(v);
    return {
      text: [
        `🚓 *ARREST!* Officer ${p.name} arrested ${v.name} (${stars(wanted)}).`,
        `⛓️ ${v.name} is jailed for ${duration(time)} and fined 💰 ${num(fine)}.`,
        `💰 Reward: +${num(coins)} coins`,
        ...(bounty ? ['', bounty] : []),
      ].join('\n'),
      mentions: [targetId],
    };
  });

  // ---------- bounties ----------

  def(['bounty', 'sayembara'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const targetId = firstMention(ctx);
    const amount = Number(ctx.args.find((a) => /^\d+$/.test(a)));
    if (!targetId || !amount) return `🎯 Usage: \`${x}bounty @user <coins>\`\nWhoever robs, arrests or beats them in a duel collects it. See \`${x}bounties\`.`;
    const v = playerFrom(ctx, targetId);
    if (!v) return '❓ That player has not started playing yet.';
    if (v.id === p.id) return '🎯 You can\'t put a bounty on yourself.';
    if (amount < CRIME.bountyMin) return `🎯 The smallest bounty is ${num(CRIME.bountyMin)} coins.`;
    if (p.coins < amount) return `💸 You only have ${num(p.coins)} coins in your wallet.`;
    p.coins -= amount;
    const b = bounties()[v.id] ??= { total: 0, by: {}, since: ctx.t };
    b.total += amount;
    b.by[p.id] = (b.by[p.id] || 0) + amount;
    notify(v, `🎯 Someone put a 💰 ${num(amount)} bounty on your head! Total: ${num(b.total)}.`);
    store.set(v);
    return { text: `🎯 You put 💰 ${num(amount)} on *${v.name}*'s head. Total bounty: *${num(b.total)}*.`, mentions: [targetId] };
  });

  def(['bounties', 'buronan'], () => {
    const list = Object.entries(bounties()).sort((a, b) => b[1].total - a[1].total).slice(0, 10);
    if (!list.length) return '🎯 No bounties right now.';
    const lines = ['🎯 *BOUNTY BOARD*', ''];
    list.forEach(([id, b], i) => lines.push(`${i + 1}. *${store.get(id)?.name || 'Someone'}* · 💰 ${num(b.total)}`));
    lines.push('', '_Rob, arrest or beat them in a duel to collect._');
    return lines.join('\n');
  });

  /** Runs before every command. */
  function before(ctx) {
    decayWanted(ctx.p, ctx.t);
  }

  /** The jail message if this command is blocked, else null. */
  function blocked(ctx, cmd) {
    const left = jailLeft(ctx.p, ctx.t);
    if (!left || !JAIL_BLOCKED.has(cmd)) return null;
    return `⛓️ You are in jail for another *${duration(left)}*. You can't do that from a cell.\nPay \`${ctx.prefix}bail\` (💰 ${num(bailCost(ctx.p, ctx.t))}) or wait it out.`;
  }

  return { before, blocked, collectBounty };
}
