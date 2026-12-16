// Cooking: turn fish and materials into food that heals and gives timed boosts.
import { ITEMS } from '../data.js';
import { addItem, countOf, removeItem } from '../player.js';
import { itemLabel, findItem } from '../format.js';

export function registerCooking({ def }) {
  const foods = () => Object.entries(ITEMS).filter(([, it]) => it.cook);
  const needs = (p, recipe, n = 1) => Object.entries(recipe)
    .map(([id, k]) => `${countOf(p, id) >= k * n ? '✅' : '❌'} ${k * n} ${ITEMS[id].name} (${countOf(p, id)})`)
    .join(', ');

  def(['cook', 'kitchen', 'bake'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const amountArg = ctx.args.find((a) => /^\d+$/.test(a));
    const id = findItem(ctx.args.filter((a) => a !== amountArg).join(' '));
    if (!id || !ITEMS[id].cook) {
      const lines = ['🍳 *COOKING*', ''];
      for (const [fid, it] of foods()) lines.push(`${itemLabel(fid)}: _${it.desc}_`, `   ${needs(p, it.cook)}`);
      lines.push('', `Cook: \`${x}cook <food> [amount]\` · Eat: \`${x}use <food>\``);
      return lines.join('\n');
    }
    const it = ITEMS[id];
    const n = Math.max(1, Math.min(20, Number(amountArg) || 1));
    if (Object.entries(it.cook).some(([mat, k]) => countOf(p, mat) < k * n)) {
      return `🍳 Not enough ingredients for ${n > 1 ? `${n}x ` : ''}${itemLabel(id)}:\n${needs(p, it.cook, n)}`;
    }
    for (const [mat, k] of Object.entries(it.cook)) removeItem(p, mat, k * n);
    addItem(p, id, n);
    p.stats.cooked += n;
    ctx.track('cook', n);
    return `🍳 You cooked ${itemLabel(id, n)}! ${it.desc}. Eat it with \`${x}use ${it.name.toLowerCase()}\`.`;
  });
}
