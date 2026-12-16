// Farming (plant seeds, harvest crops in real time) and ranching (animals that make products while fed).
import { ITEMS, SEEDS, FARM, ANIMALS, RANCH } from '../data.js';
import { addItem, countOf, removeItem } from '../player.js';
import { duration, itemLabel, num, findItem } from '../format.js';

const CROP_TO_SEED = Object.fromEntries(Object.entries(SEEDS).map(([seed, s]) => [s.crop, seed]));

/** "corn", "corn seed" or "jagung" -> "corn_seed". */
const SEED_WORDS = { padi: 'rice_seed', beras: 'rice_seed', jagung: 'corn_seed', tomat: 'tomato_seed', cabai: 'chili_seed', cabe: 'chili_seed', semangka: 'melon_seed', melon: 'melon_seed' };
export function findSeed(query) {
  const q = (query || '').toLowerCase().trim();
  if (!q) return null;
  if (SEED_WORDS[q]) return SEED_WORDS[q];
  const id = findItem(q) || findItem(`${q}_seed`);
  if (id && SEEDS[id]) return id;
  if (id && CROP_TO_SEED[id]) return CROP_TO_SEED[id];
  return null;
}

const ANIMAL_WORDS = { ayam: 'chicken', chickens: 'chicken', kambing: 'goat', goats: 'goat', domba: 'sheep', sapi: 'cow', cows: 'cow' };
const findAnimal = (q) => {
  const k = (q || '').toLowerCase().trim();
  return ANIMALS[k] ? k : ANIMAL_WORDS[k] || (ANIMALS[k.replace(/s$/, '')] ? k.replace(/s$/, '') : null);
};

/** Moves finished batches into `pending`. Animals only produce while fed, and storage is limited. */
export function settleAnimal(r, a, t) {
  const fedEnd = Math.min(t, r.fedUntil);
  const cap = RANCH.store * r.count;
  r.pending ??= 0;
  if (fedEnd > r.last) {
    const batches = Math.floor((fedEnd - r.last) / a.every);
    r.pending = Math.min(cap, r.pending + batches * r.count);
    r.last += batches * a.every;
    if (r.pending >= cap) r.last = fedEnd;
  }
}

export function registerFarm({ def, rng, randInt }) {
  const growTime = (p, seed) => Math.round(SEEDS[seed].grow * (p.job?.id === 'petani' ? FARM.farmerSpeed : 1));

  // ---------- seeds & farm ----------

  def(['seeds', 'bibit'], (ctx) => {
    const lines = ['🌱 *SEEDS*', ''];
    for (const [id, s] of Object.entries(SEEDS)) {
      const crop = ITEMS[s.crop];
      lines.push(`${itemLabel(id)} · 💰 ${ITEMS[id].buy} · ⏳ ${duration(growTime(ctx.p, id))}`,
        `   → ${s.yield[0]}-${s.yield[1]} ${crop.emoji} ${crop.name} (sells for ${crop.sell} each)${countOf(ctx.p, id) ? ` · you have ${countOf(ctx.p, id)}` : ''}`);
    }
    lines.push('', `Buy: \`${ctx.prefix}buy corn seed 5\` · Plant: \`${ctx.prefix}plant corn\``);
    return lines.join('\n');
  });

  function farmText(ctx) {
    const p = ctx.p;
    const x = ctx.prefix;
    const plots = p.farm.plots;
    const lines = [`🌾 *${p.name}'s farm* · ${plots.length}/${FARM.maxPlots} plots`, ''];
    plots.forEach((pl, i) => {
      if (!pl) return lines.push(`${i + 1}. 🟫 _empty_`);
      const crop = ITEMS[SEEDS[pl.seed].crop];
      const left = pl.ready - ctx.t;
      return lines.push(`${i + 1}. ${crop.emoji} ${crop.name} · ${left > 0 ? `⏳ ${duration(left)}` : '✅ *ready!*'}`);
    });
    lines.push('', `\`${x}plant <seed> [plot|all]\` · \`${x}harvest\` · \`${x}seeds\``);
    if (plots.length < FARM.maxPlots) lines.push(`More land: \`${x}farm expand\` (💰 ${num(FARM.plotCost(plots.length))})`);
    if (p.job?.id === 'petani') lines.push('👨‍🌾 Farmer perk: faster growth and +1 crop per plot.');
    return lines.join('\n');
  }

  def(['farm', 'kebun', 'ladang'], (ctx) => {
    const p = ctx.p;
    const sub = (ctx.args[0] || '').toLowerCase();
    if (['expand', 'buy', 'plot', 'beli'].includes(sub)) {
      const n = p.farm.plots.length;
      if (n >= FARM.maxPlots) return `🌾 Your farm is already the biggest it can be (${FARM.maxPlots} plots).`;
      const cost = FARM.plotCost(n);
      if (p.coins < cost) return `💸 A new plot costs ${num(cost)} coins. You have ${num(p.coins)}.`;
      p.coins -= cost;
      p.farm.plots.push(null);
      return `🚜 You bought plot #${n + 1} for 💰 ${num(cost)}. You now have ${n + 1} plots.`;
    }
    if (sub === 'plant' || sub === 'tanam') return plant({ ...ctx, args: ctx.args.slice(1) });
    if (sub === 'harvest' || sub === 'panen') return harvest(ctx);
    return farmText(ctx);
  });

  function plant(ctx) {
    const p = ctx.p;
    const x = ctx.prefix;
    const last = (ctx.args[ctx.args.length - 1] || '').toLowerCase();
    const hasSpot = ctx.args.length > 1 && (/^\d+$/.test(last) || last === 'all' || last === 'semua');
    const seed = findSeed(hasSpot ? ctx.args.slice(0, -1).join(' ') : ctx.args.join(' '));
    if (!seed) return `🌱 Usage: \`${x}plant <seed> [plot|all]\`, like \`${x}plant corn all\`. See \`${x}seeds\`.`;
    const have = countOf(p, seed);
    if (!have) return `🌱 You have no ${ITEMS[seed].name}s. Buy some: \`${x}buy ${ITEMS[seed].name.toLowerCase()} 3\` (💰 ${ITEMS[seed].buy} each)`;
    const plots = p.farm.plots;
    const empty = plots.map((pl, i) => (pl ? -1 : i)).filter((i) => i >= 0);
    if (!empty.length) return `🌾 All your plots are busy. \`${x}harvest\` when they're ready, or \`${x}farm expand\`.`;
    let spots;
    if (hasSpot && /^\d+$/.test(last)) {
      const i = Number(last) - 1;
      if (i < 0 || i >= plots.length) return `🌾 You only have ${plots.length} plots.`;
      if (plots[i]) return `🌾 Plot ${i + 1} is already growing something.`;
      spots = [i];
    } else {
      spots = hasSpot ? empty.slice(0, have) : [empty[0]];
    }
    const grow = growTime(p, seed);
    for (const i of spots) plots[i] = { seed, at: ctx.t, ready: ctx.t + grow };
    removeItem(p, seed, spots.length);
    const crop = ITEMS[SEEDS[seed].crop];
    return `🌱 Planted ${crop.emoji} *${crop.name}* in plot${spots.length > 1 ? 's' : ''} ${spots.map((i) => i + 1).join(', ')}. Ready in *${duration(grow)}*.`;
  }

  function harvest(ctx) {
    const p = ctx.p;
    const got = {};
    let total = 0;
    p.farm.plots.forEach((pl, i) => {
      if (!pl || pl.ready > ctx.t) return;
      const s = SEEDS[pl.seed];
      const n = randInt(rng, ...s.yield) + (p.job?.id === 'petani' ? 1 : 0);
      addItem(p, s.crop, n);
      got[s.crop] = (got[s.crop] || 0) + n;
      total += n;
      p.farm.plots[i] = null;
    });
    if (!total) {
      const next = p.farm.plots.filter(Boolean).map((pl) => pl.ready - ctx.t).sort((a, b) => a - b)[0];
      return next ? `⏳ Nothing is ready yet. Next harvest in *${duration(next)}*.` : `🌾 Nothing is planted. Try \`${ctx.prefix}plant corn\`.`;
    }
    p.stats.harvested += total;
    ctx.track('harvest', total);
    const worth = Object.entries(got).reduce((a, [id, n]) => a + ITEMS[id].sell * n, 0);
    return `🧺 *Harvest!* ${Object.entries(got).map(([id, n]) => itemLabel(id, n)).join(', ')}\n_Worth 💰 ${num(worth)} at the shop (\`${ctx.prefix}sell <crop> all\`), or cook with them._`;
  }

  def(['plant', 'tanam'], plant);
  def(['harvest', 'panen'], harvest);

  // ---------- ranch ----------

  function ranchText(ctx) {
    const p = ctx.p;
    const x = ctx.prefix;
    const lines = [`🐄 *${p.name}'s ranch*`, ''];
    const owned = Object.entries(p.ranch).filter(([, r]) => r.count > 0);
    if (!owned.length) lines.push('_No animals yet._');
    for (const [type, r] of owned) {
      const a = ANIMALS[type];
      settleAnimal(r, a, ctx.t);
      const fed = r.fedUntil > ctx.t ? `🍽️ fed ${duration(r.fedUntil - ctx.t)}` : '😟 *hungry* (no products)';
      lines.push(`${a.emoji} ${r.count}x ${a.name} · ${fed}`, `   ${ITEMS[a.product].emoji} ${r.pending} ${ITEMS[a.product].name} waiting (max ${RANCH.store * r.count})`);
    }
    lines.push('', '*Animals for sale*');
    for (const [id, a] of Object.entries(ANIMALS)) {
      lines.push(`${a.emoji} ${a.name} (\`${id}\`) · 💰 ${num(a.price)} · 1 ${ITEMS[a.product].name} every ${duration(a.every)} · food 💰 ${a.feed}/day`);
    }
    lines.push('', `\`${x}ranch buy <animal> [amount]\` · \`${x}collect\` · \`${x}feedanimals\``);
    return lines.join('\n');
  }

  def(['ranch', 'ternak', 'kandang'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const sub = (ctx.args[0] || '').toLowerCase();
    if (sub === 'collect') return collect(ctx);
    if (sub === 'feed') return feed(ctx);
    if (sub !== 'buy' && sub !== 'beli') return ranchText(ctx);
    const type = findAnimal(ctx.args[1]);
    if (!type) return `🐄 Usage: \`${x}ranch buy <chicken|goat|sheep|cow> [amount]\``;
    const a = ANIMALS[type];
    const r = p.ranch[type] ??= { count: 0, last: ctx.t, fedUntil: ctx.t + RANCH.fedFor, pending: 0 };
    settleAnimal(r, a, ctx.t);
    const room = RANCH.maxPerType - r.count;
    if (room <= 0) return `🐄 Your ranch has no room for more ${a.name.toLowerCase()}s (max ${RANCH.maxPerType}).`;
    const n = Math.min(room, Math.max(1, Number(ctx.args[2]) || 1));
    const cost = a.price * n;
    if (p.coins < cost) {
      if (!r.count) delete p.ranch[type];
      return `💸 ${n} ${a.name}${n > 1 ? 's' : ''} cost${n > 1 ? '' : 's'} ${num(cost)} coins. You have ${num(p.coins)}.`;
    }
    p.coins -= cost;
    if (!r.count) Object.assign(r, { last: ctx.t, fedUntil: ctx.t + RANCH.fedFor, pending: 0 });
    r.count += n;
    return `${a.emoji} You bought ${n} ${a.name}${n > 1 ? 's' : ''} for 💰 ${num(cost)}. You have ${r.count}. Keep them fed with \`${x}feedanimals\`!`;
  });

  function collect(ctx) {
    const p = ctx.p;
    const got = [];
    let total = 0;
    for (const [type, r] of Object.entries(p.ranch)) {
      if (!r.count) continue;
      const a = ANIMALS[type];
      settleAnimal(r, a, ctx.t);
      if (!r.pending) continue;
      addItem(p, a.product, r.pending);
      got.push(itemLabel(a.product, r.pending));
      total += r.pending;
      r.pending = 0;
    }
    if (!Object.values(p.ranch).some((r) => r.count)) return `🐄 You have no animals. See \`${ctx.prefix}ranch\`.`;
    if (!total) return `🐄 Nothing to collect yet.${Object.values(p.ranch).some((r) => r.count && r.fedUntil <= ctx.t) ? ` Some animals are hungry: \`${ctx.prefix}feedanimals\`` : ''}`;
    p.stats.collected += total;
    ctx.track('collect', total);
    return `🧺 You collected ${got.join(', ')} from your ranch.`;
  }

  function feed(ctx) {
    const p = ctx.p;
    const owned = Object.entries(p.ranch).filter(([, r]) => r.count > 0);
    if (!owned.length) return `🐄 You have no animals to feed. See \`${ctx.prefix}ranch\`.`;
    const cost = owned.reduce((s, [type, r]) => s + ANIMALS[type].feed * r.count, 0);
    if (p.coins < cost) return `💸 Feeding everyone for a day costs ${num(cost)} coins. You have ${num(p.coins)}.`;
    p.coins -= cost;
    for (const [type, r] of owned) {
      settleAnimal(r, ANIMALS[type], ctx.t);
      if (r.fedUntil <= ctx.t) r.last = ctx.t; // hungry time makes nothing
      r.fedUntil = ctx.t + RANCH.fedFor;
    }
    return `🍽️ You fed all your animals for 💰 ${num(cost)}. They're happy for the next ${duration(RANCH.fedFor)}.`;
  }

  def(['collect', 'ambil'], collect);
  def(['feedanimals', 'pakan', 'feedranch'], feed);
}
