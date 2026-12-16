// Guilds: groups of players with a shared bank. Upgrading the guild boosts every member's XP and coins.
import { GUILD } from '../data.js';
import { normalize, notify } from '../player.js';
import { num } from '../format.js';

const guildsOf = (store) => {
  store.world.guilds ??= {};
  return store.world.guilds;
};

/** Extra XP and coins a player gets from their guild (0.04 = +4%). */
export function guildBonus(store, p) {
  const g = p.guild && store.world?.guilds?.[p.guild];
  return g ? g.level * GUILD.bonusPerLevel : 0;
}

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function registerGuilds({ def, store, firstMention }) {
  const find = (query) => {
    const guilds = guildsOf(store);
    return guilds[slug(query)] || Object.values(guilds).find((g) => g.name.toLowerCase() === query.toLowerCase()) || null;
  };
  const nameOf = (id) => store.get(id)?.name || 'Someone';
  const pct = (g) => Math.round(g.level * GUILD.bonusPerLevel * 100);

  function info(g, x) {
    const members = [...g.members].sort((a, b) => (g.contributions[b] || 0) - (g.contributions[a] || 0));
    return [
      `🏰 *${g.name}* · Level ${g.level}/${GUILD.maxLevel}`,
      '',
      `👑 Leader: ${nameOf(g.leader)}`,
      `👥 Members: ${g.members.length}/${GUILD.maxMembers(g.level)}`,
      `🏦 Bank: 💰 ${num(g.bank)}`,
      `✨ Bonus for every member: +${pct(g)}% XP and coins`,
      g.level < GUILD.maxLevel ? `⬆️ Next level costs 💰 ${num(GUILD.upgradeCost(g.level))} from the bank` : '🌟 Max level!',
      '',
      '*Members* (by coins donated)',
      ...members.map((id, i) => `${i + 1}. ${nameOf(id)}${id === g.leader ? ' 👑' : ''} · 💰 ${num(g.contributions[id] || 0)}`),
      '',
      `\`${x}guild deposit <coins>\` · \`${x}guild upgrade\` · \`${x}guild leave\``,
    ].join('\n');
  }

  function leave(p, g) {
    g.members = g.members.filter((m) => m !== p.id);
    p.guild = null;
    if (!g.members.length) {
      delete guildsOf(store)[g.id];
      return `🏚️ You left, and *${g.name}* was disbanded. Its bank of 💰 ${num(g.bank)} is gone.`;
    }
    if (g.leader === p.id) {
      g.leader = [...g.members].sort((a, b) => (g.contributions[b] || 0) - (g.contributions[a] || 0))[0];
      const heir = store.get(g.leader);
      if (heir) notify(heir, `👑 You are now the leader of *${g.name}*.`);
    }
    return `👋 You left *${g.name}*.`;
  }

  def(['guild', 'clan', 'gd'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const [first = '', ...rest] = ctx.args;
    const sub = first.toLowerCase();
    const arg = rest.join(' ').trim();
    const guilds = guildsOf(store);
    const mine = p.guild ? guilds[p.guild] : null;
    if (p.guild && !mine) p.guild = null; // the guild was disbanded

    if (sub === 'create' || sub === 'new') {
      if (mine) return `🏰 You're already in *${mine.name}*. Leave it first.`;
      if (p.level < GUILD.minLevel && !p.rebirths) return `🔒 You need level ${GUILD.minLevel} to create a guild.`;
      if (arg.length < 3 || arg.length > 20 || !slug(arg)) return `✏️ Usage: \`${x}guild create <name>\` (3-20 letters)`;
      if (find(arg)) return `❌ There's already a guild called *${find(arg).name}*.`;
      if (p.coins < GUILD.createCost) return `💸 Creating a guild costs ${num(GUILD.createCost)} coins. You have ${num(p.coins)}.`;
      p.coins -= GUILD.createCost;
      const g = { id: slug(arg), name: arg, leader: p.id, members: [p.id], level: 1, bank: 0, contributions: {}, created: ctx.t };
      guilds[g.id] = g;
      p.guild = g.id;
      return `🏰 You founded *${g.name}*! Members get +${pct(g)}% XP and coins.\nFriends join with \`${x}guild join ${g.name}\`.`;
    }

    if (sub === 'join') {
      if (mine) return `🏰 You're already in *${mine.name}*.`;
      const g = arg && find(arg);
      if (!g) return `❓ No guild called "${arg}". See \`${x}guild list\`.`;
      if (g.members.length >= GUILD.maxMembers(g.level)) return `🏰 *${g.name}* is full. It can grow when the leader upgrades it.`;
      g.members.push(p.id);
      p.guild = g.id;
      const leader = store.get(g.leader);
      if (leader) notify(leader, `🏰 *${p.name}* joined *${g.name}*.`);
      return `🎉 Welcome to *${g.name}*! You now get +${pct(g)}% XP and coins.`;
    }

    if (sub === 'list' || sub === 'top') {
      const all = Object.values(guilds).sort((a, b) => b.level - a.level || b.bank - a.bank);
      if (!all.length) return `🏰 No guilds yet. Create one with \`${x}guild create <name>\` (level ${GUILD.minLevel}+, ${num(GUILD.createCost)} coins).`;
      const medals = ['🥇', '🥈', '🥉'];
      return ['🏰 *GUILDS*', '', ...all.slice(0, 10).map((g, i) =>
        `${medals[i] || `${i + 1}.`} *${g.name}* · Lv ${g.level} · 👥 ${g.members.length}/${GUILD.maxMembers(g.level)} · 🏦 ${num(g.bank)}`),
      '', `Join one: \`${x}guild join <name>\``].join('\n');
    }

    if (!mine) {
      return [
        "🏰 *GUILDS*", '', "You're not in a guild.",
        `• \`${x}guild list\`: see guilds`,
        `• \`${x}guild join <name>\`: join one`,
        `• \`${x}guild create <name>\`: found your own (level ${GUILD.minLevel}+, 💰 ${num(GUILD.createCost)})`,
        '', 'Members share a bank. Upgrading the guild gives everyone more XP and coins.',
      ].join('\n');
    }

    if (sub === 'leave') return leave(p, mine);

    if (sub === 'deposit' || sub === 'donate' || sub === 'dep') {
      const amount = rest[0] === 'all' ? p.coins : Number(rest[0]);
      if (!amount || amount < 1) return `🏦 Usage: \`${x}guild deposit <coins>\``;
      if (amount > p.coins) return `💸 You only have ${num(p.coins)} coins.`;
      p.coins -= amount;
      mine.bank += amount;
      mine.contributions[p.id] = (mine.contributions[p.id] || 0) + amount;
      return `🏦 You deposited 💰 ${num(amount)} into the *${mine.name}* bank (now ${num(mine.bank)}).`;
    }

    if (sub === 'upgrade' || sub === 'levelup') {
      if (mine.leader !== p.id) return '👑 Only the guild leader can upgrade the guild.';
      if (mine.level >= GUILD.maxLevel) return '🌟 Your guild is already at the max level!';
      const cost = GUILD.upgradeCost(mine.level);
      if (mine.bank < cost) return `🏦 Upgrading costs 💰 ${num(cost)} from the bank, which has ${num(mine.bank)}.`;
      mine.bank -= cost;
      mine.level += 1;
      for (const id of mine.members) {
        const m = store.get(id);
        if (m && m !== p) notify(m, `⬆️ *${mine.name}* reached level ${mine.level}! Everyone now gets +${pct(mine)}% XP and coins.`);
      }
      return `⬆️ *${mine.name}* is now level *${mine.level}*! Every member gets +${pct(mine)}% XP and coins, and the guild fits ${GUILD.maxMembers(mine.level)} members.`;
    }

    if (sub === 'kick') {
      if (mine.leader !== p.id) return '👑 Only the guild leader can kick members.';
      const targetId = firstMention(ctx);
      if (!targetId || !mine.members.includes(targetId)) return `❓ Usage: \`${x}guild kick @member\``;
      const target = normalize(store.get(targetId));
      mine.members = mine.members.filter((m) => m !== targetId);
      target.guild = null;
      notify(target, `🚪 You were removed from *${mine.name}*.`);
      return { text: `🚪 *${target.name}* was removed from *${mine.name}*.`, mentions: [targetId] };
    }

    if (sub === 'leader' || sub === 'transfer') {
      if (mine.leader !== p.id) return '👑 Only the guild leader can pass on leadership.';
      const targetId = firstMention(ctx);
      if (!targetId || !mine.members.includes(targetId) || targetId === p.id) return `❓ Usage: \`${x}guild leader @member\``;
      mine.leader = targetId;
      notify(store.get(targetId), `👑 You are now the leader of *${mine.name}*.`);
      return { text: `👑 *${nameOf(targetId)}* is the new leader of *${mine.name}*.`, mentions: [targetId] };
    }

    return info(mine, x);
  });
}
