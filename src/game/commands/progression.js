// Classes, gear enhancing, rebirth, using items, titles and achievements.
import {
  ITEMS, CLASSES, CLASS_LEVEL, CLASS_CHANGE_COST, ENHANCE, REBIRTH, AREAS, STAT_NAMES,
} from '../data.js';
import { maxHp, attack, defense, countOf, removeItem, itemStat, addBuff } from '../player.js';
import { ACHIEVEMENTS, achievementById, findAchievement } from '../achievements.js';
import { duration, itemLabel, num, findItem } from '../format.js';

export function registerProgression({ def, commands, rng, gearLabel, stockValue }) {
  // ---------- classes ----------

  const findClass = (q) => Object.keys(CLASSES).find((k) => k === q || CLASSES[k].name.toLowerCase() === q) || null;

  def(['class', 'classes', 'job'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const choice = findClass((ctx.args[0] || '').toLowerCase());
    if (!choice) {
      const lines = ['🎭 *CLASSES*', ''];
      for (const [id, c] of Object.entries(CLASSES)) {
        lines.push(`${c.emoji} *${c.name}*${p.class === id ? ' ✅ _(yours)_' : ''}\n   ${c.desc}`);
      }
      lines.push('');
      if (p.level < CLASS_LEVEL && !p.rebirths) lines.push(`🔒 Reach level ${CLASS_LEVEL} to choose (you are ${p.level}).`);
      else if (!p.class) lines.push(`Choose one for free: \`${x}class warrior\``);
      else lines.push(`Change class: \`${x}class <name>\` (costs 💰 ${num(CLASS_CHANGE_COST)})`);
      return lines.join('\n');
    }
    if (p.level < CLASS_LEVEL && !p.rebirths) return `🔒 You can choose a class at level ${CLASS_LEVEL}. You are level ${p.level}.`;
    if (p.class === choice) return `🎭 You are already a ${CLASSES[choice].name}.`;
    let cost = '';
    if (p.class) {
      if (p.coins < CLASS_CHANGE_COST) return `💸 Changing class costs ${num(CLASS_CHANGE_COST)} coins. You have ${num(p.coins)}.`;
      p.coins -= CLASS_CHANGE_COST;
      cost = ` for 💰 ${num(CLASS_CHANGE_COST)}`;
    }
    p.class = choice;
    p.hp = Math.min(p.hp, maxHp(p));
    const c = CLASSES[choice];
    return `${c.emoji} You are now a *${c.name}*${cost}! ${c.desc}.\n(❤️ ${maxHp(p)} · ⚔️ ${attack(p)} · 🛡️ ${defense(p)})`;
  });

  // ---------- enhancing ----------

  function enhanceInfo(p, id) {
    const lvl = p.enhance[id] || 0;
    if (lvl >= ENHANCE.max) return `${gearLabel(p, id)} is at the maximum, +${ENHANCE.max}.`;
    const stat = ITEMS[id].atk ? '⚔️' : '🛡️';
    return `${gearLabel(p, id)} (${stat} ${itemStat(p, id)}) → +${lvl + 1}: 💰 ${num(ENHANCE.coins(lvl))} + 🪨 ${ENHANCE.ore(lvl)} ore · ${Math.round(ENHANCE.chance(lvl) * 100)}% success`;
  }

  def(['enhance', 'upgrade', 'enh'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const q = ctx.args.join(' ').toLowerCase();
    const id = q === 'weapon' || q === 'armor' ? p.equipped[q] : findItem(q);
    if (!q || !id) {
      const lines = ['🔨 *ENHANCE GEAR*', '', 'Each + adds 10% to the item\'s power. A failed try uses up the coins and ore, but the item is safe.', ''];
      for (const slot of ['weapon', 'armor']) {
        lines.push(p.equipped[slot] ? `• ${enhanceInfo(p, p.equipped[slot])}` : `• No ${slot} equipped.`);
      }
      lines.push('', `Try it: \`${x}enhance weapon\` or \`${x}enhance armor\``);
      return lines.join('\n');
    }
    if (!['weapon', 'armor'].includes(ITEMS[id].type)) return '🔨 Only weapons and armor can be enhanced.';
    if (!countOf(p, id)) return `🎒 You don't own a ${ITEMS[id].name}.`;
    const lvl = p.enhance[id] || 0;
    if (lvl >= ENHANCE.max) return `✨ ${gearLabel(p, id)} is already at the maximum, +${ENHANCE.max}!`;
    const coins = ENHANCE.coins(lvl);
    const ore = ENHANCE.ore(lvl);
    if (p.coins < coins || countOf(p, 'ore') < ore) {
      return `🔨 You need 💰 ${num(coins)} and 🪨 ${ore} ore (you have ${num(p.coins)} and ${countOf(p, 'ore')}).`;
    }
    p.coins -= coins;
    removeItem(p, 'ore', ore);
    ctx.track('enhance');
    if (rng() >= ENHANCE.chance(lvl)) {
      return `💥 The enhancement *failed*! ${gearLabel(p, id)} is unharmed, but the materials are gone.\nTry again: \`${x}enhance ${ITEMS[id].type}\``;
    }
    p.enhance[id] = lvl + 1;
    return `✨ *Success!* ${gearLabel(p, id)} is now stronger. (⚔️ ${attack(p)} · 🛡️ ${defense(p)})` +
      (lvl + 1 < ENHANCE.max ? `\nNext: ${Math.round(ENHANCE.chance(lvl + 1) * 100)}% chance for +${lvl + 2}.` : '\n🌟 Maximum level reached!');
  });

  // ---------- rebirth ----------

  def(['rebirth', 'prestige', 'reborn'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const pct = Math.round(REBIRTH.bonus * 100);
    const info = [
      '🔁 *REBIRTH*',
      '',
      `Start over from level 1 in exchange for a permanent *+${pct}%* attack, defense, HP, XP and coins (stacks up to ${REBIRTH.max} times).`,
      'You *keep*: pets, class, achievements, titles, stats, your job, farm, ranch, house and partner, and 10% of your money (wallet, bank and stocks).',
      'You *lose*: levels, areas, items, gear and enhancements.',
      '',
      `Needs: beat the final boss (🏆 Champion) and reach level ${REBIRTH.minLevel}.`,
      `You have rebirthed ${p.rebirths} time${p.rebirths === 1 ? '' : 's'}.`,
    ];
    if (p.rebirths >= REBIRTH.max) return `🔁 You have reached the maximum of ${REBIRTH.max} rebirths. Legendary!`;
    if (!p.champion || p.level < REBIRTH.minLevel) return info.join('\n');
    if ((ctx.args[0] || '').toLowerCase() !== 'confirm') {
      return `${info.join('\n')}\n\n✅ You are ready! Type \`${x}rebirth confirm\` to be reborn.`;
    }
    const keptCoins = Math.floor((p.coins + p.bank.balance + stockValue(p, ctx.t)) * 0.1);
    p.bank.balance = 0;
    p.stocks = {};
    Object.assign(p, {
      level: 1, xp: 0, area: 1, maxArea: 1, champion: false, coins: 20 + keptCoins,
      inventory: { potion: 3 }, equipped: { weapon: null, armor: null, accessory: null }, enhance: {},
      rebirths: p.rebirths + 1,
    });
    delete p.cooldowns.dungeon;
    p.hp = maxHp(p);
    return [
      `🌅 *${p.name} has been reborn!* ${'⭐'.repeat(p.rebirths)}`,
      '',
      `Permanent bonus: *+${p.rebirths * pct}%* attack, defense, HP, XP and coins.`,
      `You kept 💰 ${num(keptCoins)} coins. Your journey begins again in ${AREAS[0].emoji} *${AREAS[0].name}*.`,
    ].join('\n');
  });

  // ---------- using items ----------

  def(['use', 'drink', 'eat'], (ctx) => {
    const p = ctx.p;
    const query = ctx.args.filter((a) => !/^(\d+|all)$/.test(a)).join(' ');
    const id = findItem(query) || findItem(`${query}_box`);
    if (!id) return `❓ Usage: \`${ctx.prefix}use <item>\`, like \`${ctx.prefix}use potion\` or \`${ctx.prefix}use xp scroll\`.`;
    const it = ITEMS[id];
    if (!countOf(p, id)) return `🎒 You don't have a ${it.name}.`;
    if (id === 'potion') return commands.heal(ctx);
    if (it.type === 'box') return commands.open(ctx);
    if (id === 'pet_egg') return commands.hatch(ctx);
    if (it.buff) {
      const { stat, minutes } = it.buff;
      const b = addBuff(p, stat, 1, minutes, ctx.t);
      removeItem(p, id);
      return `${it.emoji} You used a ${it.name}! ${it.desc.replace(/ for .*/, '')} for *${duration(b.until - ctx.t)}*.`;
    }
    if (it.food) {
      removeItem(p, id);
      const healed = Math.min(maxHp(p) - p.hp, Math.round(maxHp(p) * (it.food.heal || 0)));
      p.hp += healed;
      const lines = [`${it.emoji} You ate a ${it.name}. Delicious!${healed ? ` ❤️ +${healed} HP (${p.hp}/${maxHp(p)})` : ''}`];
      for (const f of it.food.buffs || []) {
        const b = addBuff(p, f.stat, f.amount, f.minutes, ctx.t);
        lines.push(`✨ +${Math.round(b.amount * 100)}% ${STAT_NAMES[f.stat]} for ${duration(b.until - ctx.t)}`);
      }
      return lines.join('\n');
    }
    return `🤔 You can't use ${itemLabel(id)} directly.`;
  });

  // ---------- titles & achievements ----------

  def(['achievements', 'ach', 'achievement', 'badges'], (ctx) => {
    const p = ctx.p;
    const lines = [`🏅 *ACHIEVEMENTS* · ${p.achievements.length}/${ACHIEVEMENTS.length}`, ''];
    for (const a of ACHIEVEMENTS) {
      const done = p.achievements.includes(a.id);
      lines.push(`${done ? '✅' : '🔒'} ${a.emoji} *${a.name}*: ${a.desc} · 💰 ${num(a.coins)}`);
    }
    lines.push('', `Each one is a title. Show it with \`${ctx.prefix}title <name>\`.`);
    return lines.join('\n');
  });

  def(['title', 'titles'], (ctx) => {
    const p = ctx.p;
    const q = ctx.args.join(' ');
    if (!q) {
      const owned = p.achievements.map(achievementById).filter(Boolean);
      if (!owned.length) return `🏅 You have no titles yet. Earn achievements to get them: \`${ctx.prefix}achievements\``;
      return ['🏅 *Your titles*', '', ...owned.map((a) => `${a.emoji} ${a.name}${p.title === a.id ? ' ✅' : ''}`), '',
        `Set one: \`${ctx.prefix}title <name>\` · Remove: \`${ctx.prefix}title none\``].join('\n');
    }
    if (['none', 'off', 'remove'].includes(q.toLowerCase())) {
      p.title = null;
      return '🏅 Title removed.';
    }
    const a = findAchievement(q);
    if (!a) return `❓ No title called "${q}". See \`${ctx.prefix}title\`.`;
    if (!p.achievements.includes(a.id)) return `🔒 You haven't earned *${a.name}* yet: ${a.desc}.`;
    p.title = a.id;
    return `🏅 Your title is now ${a.emoji} *${a.name}*.`;
  });
}
