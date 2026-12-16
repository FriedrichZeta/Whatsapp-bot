// Raids: a big boss for a whole group chat. Everyone attacks it; rewards are shared by damage dealt.
import { RAID_BOSSES, RAID_MIN_LEVEL, RAID_ROUNDS, COOLDOWNS } from '../data.js';
import { addItem, fighter, maxHp, normalize } from '../player.js';
import { strike } from '../combat.js';
import { bar, duration, itemLabel, num } from '../format.js';

export function registerRaids({ def, store, rng, cooldownLeft, waitMsg, reward, levelUpText }) {
  const raids = new Map(); // chat id → raid
  const nextRaid = new Map(); // chat id → time the next raid may start

  const nameOf = (id) => store.get(id)?.name || 'Someone';

  function ranking(raid) {
    return [...raid.damage.entries()].sort((a, b) => b[1] - a[1]);
  }

  function statusText(raid, t, x) {
    const b = raid.boss;
    const top = ranking(raid).slice(0, 5).map(([id, d], i) => `${i + 1}. ${nameOf(id)} · ${num(d)}`);
    return [
      `${b.emoji} *RAID BOSS: ${b.name}*`,
      `❤️ ${bar(raid.hp, raid.maxHp, 12)} ${num(raid.hp)}/${num(raid.maxHp)}`,
      `⏳ ${duration(raid.endsAt - t)} left`,
      '',
      top.length ? `*Damage*\n${top.join('\n')}` : '_Nobody has attacked yet._',
      '',
      `Attack with \`${x}attack\` (every ${duration(COOLDOWNS.raidAttack)}). Everyone who helps gets a reward!`,
    ].join('\n');
  }

  /** Ends a raid that ran out of time. Returns the message, or null if it's still going. */
  function expire(chatId, t) {
    const raid = raids.get(chatId);
    if (!raid || raid.endsAt > t) return null;
    raids.delete(chatId);
    nextRaid.set(chatId, t + COOLDOWNS.raidSpawn);
    return `⌛ The ${raid.boss.emoji} *${raid.boss.name}* got away with ${num(raid.hp)} HP left. Better luck next time!`;
  }

  def(['raid', 'worldboss', 'wb'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    if (!ctx.isGroup) return '🐲 Raids happen in group chats. Gather your friends and type `raid` there!';
    const expired = expire(ctx.chatId, ctx.t);
    const raid = raids.get(ctx.chatId);
    if (raid) return statusText(raid, ctx.t, x);

    const wait = (nextRaid.get(ctx.chatId) || 0) - ctx.t;
    if (wait > 0) return `${expired ? `${expired}\n\n` : ''}🐲 The next raid boss can be called in *${duration(wait)}*.`;
    if (p.level < RAID_MIN_LEVEL && !p.rebirths) return `🔒 You need level ${RAID_MIN_LEVEL} to call a raid boss.`;

    const tier = Math.min(p.maxArea, RAID_BOSSES.length) - 1;
    const boss = RAID_BOSSES[tier];
    const created = { boss, hp: boss.hp, maxHp: boss.hp, damage: new Map(), endsAt: ctx.t + COOLDOWNS.raidLength };
    raids.set(ctx.chatId, created);
    return [
      `🚨 *${p.name}* called a raid boss!`,
      '',
      statusText(created, ctx.t, x),
      '',
      `Defeat it within ${duration(COOLDOWNS.raidLength)}. The top damage dealer gets an ${itemLabel('epic_box')}!`,
    ].join('\n');
  });

  def(['attack', 'hit', 'strike'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const expired = expire(ctx.chatId, ctx.t);
    if (expired) return expired;
    const raid = raids.get(ctx.chatId);
    if (!raid) return `🐲 There is no raid boss here. ${ctx.isGroup ? `Call one with \`${x}raid\`!` : 'Raids happen in groups.'}`;
    const left = cooldownLeft(p, 'raid', ctx.t);
    if (left) return waitMsg('attack the raid boss', left);
    if (p.hp < maxHp(p) * 0.15) return `🩹 You are too hurt to fight (${p.hp} HP). Use \`${x}heal\` first.`;

    const me = fighter(p);
    const boss = raid.boss;
    let dealt = 0;
    let crits = 0;
    let knockedOut = false;
    for (let round = 0; round < RAID_ROUNDS && raid.hp > 0; round++) {
      const hit = strike(me, boss, rng);
      dealt += hit.damage;
      if (hit.crit) crits += 1;
      raid.hp -= hit.damage;
      if (me.lifesteal) me.hp = Math.min(me.max, me.hp + Math.round(hit.damage * me.lifesteal));
      if (raid.hp <= 0) break;
      me.hp -= strike(boss, me, rng).damage;
      if (me.hp <= 0) {
        knockedOut = true;
        break;
      }
    }
    raid.hp = Math.max(0, raid.hp);
    raid.damage.set(p.id, (raid.damage.get(p.id) || 0) + dealt);
    p.hp = knockedOut ? 1 : me.hp;
    p.cooldowns.raid = ctx.t + (knockedOut ? COOLDOWNS.raidKnockout : COOLDOWNS.raidAttack);

    const lines = [
      `⚔️ *${p.name}* hits the ${boss.emoji} ${boss.name} for *${num(dealt)}* damage!${crits ? ` (💥 ${crits} crit${crits > 1 ? 's' : ''})` : ''}`,
      knockedOut
        ? `😵 ${p.name} was knocked out! Back in the fight in ${duration(COOLDOWNS.raidKnockout)}.`
        : `❤️ You: ${p.hp}/${maxHp(p)}`,
    ];
    if (raid.hp > 0) {
      lines.push(`🐲 Boss: ${bar(raid.hp, raid.maxHp, 12)} ${num(raid.hp)}/${num(raid.maxHp)}`);
      return lines.join('\n');
    }

    // Victory: everyone who dealt damage shares the rewards.
    raids.delete(ctx.chatId);
    nextRaid.set(ctx.chatId, ctx.t + COOLDOWNS.raidSpawn);
    const ranked = ranking(raid);
    const total = ranked.reduce((s, [, d]) => s + d, 0);
    lines.push('', `🎉 *THE ${boss.name.toUpperCase()} HAS FALLEN!*`, '', '*Rewards*');
    ranked.forEach(([id, d], i) => {
      const player = id === p.id ? p : store.get(id);
      if (!player) return;
      normalize(player);
      const share = d / total;
      const r = reward(ctx, { xp: boss.xp * (0.3 + 0.7 * share), coins: boss.coins * (0.3 + 0.7 * share) }, { target: player, track: player === p });
      const chest = i === 0 ? 'epic_box' : 'rare_box';
      addItem(player, chest, 1);
      player.stats.raids += 1;
      if (player !== p) store.set(player);
      lines.push(`${i === 0 ? '👑' : '•'} *${player.name}* (${Math.round(share * 100)}%): ✨ ${num(r.xp)} · 💰 ${num(r.coins)} · ${itemLabel(chest, 1)}${r.gained ? ` · 🎉 Lv ${player.level}` : ''}`);
      if (player === p && r.gained) lines.push(levelUpText(p, r.gained).trim());
    });
    return lines.join('\n');
  });
}
