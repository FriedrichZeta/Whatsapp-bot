// Daily quests and chests.
import { ITEMS, BOXES, AREAS } from '../data.js';
import { addItem, countOf, removeItem } from '../player.js';
import { ensureQuests, questText, questReward, nextReset } from '../quests.js';
import { bar, duration, itemLabel, num, findItem } from '../format.js';

const MAX_OPEN = 50;

export function registerLoot({ def, rng, randInt, reward, chance }) {
  def(['quests', 'quest', 'q', 'missions'], (ctx) => {
    const p = ctx.p;
    const quests = ensureQuests(p, ctx.t, rng);
    const r = questReward(p);
    const lines = ['📋 *DAILY QUESTS*', ''];
    for (const q of quests.list) {
      lines.push(`${q.done ? '✅' : '⬜'} ${questText(q)}`, `   ${bar(q.have, q.need, 8)} ${num(q.have)}/${num(q.need)}`);
    }
    lines.push(
      '',
      `Each quest: 💰 ${num(r.coins)} · ✨ ${num(r.xp)} XP (plus your bonuses)`,
      `All ${quests.list.length}: ${itemLabel('rare_box', 1)}${quests.bonusClaimed ? ' ✅' : ''}`,
      `🕛 New quests in ${duration(nextReset(ctx.t) - ctx.t)}`,
    );
    return lines.join('\n');
  });

  function findBox(query) {
    if (!query) return null;
    const id = findItem(query) || findItem(`${query}_box`) || findItem(query.replace(/chests?$/i, 'box').trim());
    return id && ITEMS[id].type === 'box' ? id : null;
  }

  function openOne(ctx, id, loot) {
    const p = ctx.p;
    const box = BOXES[id];
    const add = (item, n) => {
      if (n <= 0) return;
      addItem(p, item, n);
      loot[item] = (loot[item] || 0) + n;
    };
    loot.coins = (loot.coins || 0) + Math.round(randInt(rng, ...box.coins) * p.maxArea);
    add('potion', randInt(rng, ...box.potions));
    const material = AREAS[p.maxArea - 1].drop;
    add(material, randInt(rng, ...box.materials));
    add('ore', randInt(rng, ...box.materials));
    if (box.gem >= 1) add('gem', randInt(rng, 1, 2));
    else if (chance(ctx, box.gem)) add('gem', 1);
    if (chance(ctx, box.egg)) add('pet_egg', 1);
    if (box.extra && chance(ctx, box.extra.chance)) add(box.extra.item, 1);
  }

  def(['open', 'chest', 'chests', 'box'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const amountArg = ctx.args.find((a) => /^(\d+|all)$/i.test(a));
    const query = ctx.args.filter((a) => a !== amountArg).join(' ');
    const owned = Object.keys(BOXES).filter((id) => countOf(p, id));
    const id = findBox(query) || (!query && owned.length === 1 ? owned[0] : null);
    if (!id) {
      if (!owned.length) return `📦 You have no chests. Get them from adventures, dungeons, quests and your daily streak, or buy a ${itemLabel('common_box')} in the \`${x}shop\`.`;
      return ['📦 *Your chests*', '', ...owned.map((b) => itemLabel(b, countOf(p, b))), '', `Open: \`${x}open <common|rare|epic> [amount|all]\``].join('\n');
    }
    const have = countOf(p, id);
    if (!have) return `📦 You don't have a ${ITEMS[id].name}.`;
    const n = Math.min(MAX_OPEN, have, amountArg?.toLowerCase() === 'all' ? have : Number(amountArg || 1));
    removeItem(p, id, n);
    const loot = {};
    for (let i = 0; i < n; i++) openOne(ctx, id, loot);
    const { coins } = reward(ctx, { coins: loot.coins });
    delete loot.coins;
    p.stats.boxes += n;
    ctx.track('open', n);
    const items = Object.entries(loot).map(([item, k]) => itemLabel(item, k));
    return [
      `${ITEMS[id].emoji} You opened ${n > 1 ? `*${n}* ${ITEMS[id].name}s` : `a *${ITEMS[id].name}*`}!`,
      '',
      `💰 +${num(coins)} coins`,
      ...items.map((t) => `• ${t}`),
      ...(loot.pet_egg ? ['', `🥚 A pet egg! Hatch it with \`${x}hatch\``] : []),
    ].join('\n');
  });
}
