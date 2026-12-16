// Pets: hatch eggs, pick an active pet, feed it to level it up.
import { PETS, PET_RARITY, PET_MAX_LEVEL, PET_MAX_OWNED, PET_FOOD, STAT_NAMES } from '../data.js';
import { countOf, removeItem, petBonus, activePet } from '../player.js';
import { bar, itemLabel, num } from '../format.js';

export const petXpToNext = (level) => level * 15;
const RELEASE_COINS = { common: 200, rare: 500, epic: 1500, legendary: 5000 };

export function petLine(pet) {
  const d = PETS[pet.type];
  const stat = d.stat === 'all' ? 'all' : d.stat;
  const pct = Math.round(petBonus(pet, d.stat === 'all' ? 'atk' : d.stat) * 1000) / 10;
  const kind = pet.name !== d.name ? ` the ${d.name}` : '';
  return `${d.emoji} *${pet.name}*${kind} · ${PET_RARITY[d.rarity].emoji} ${d.rarity} · Lv ${pet.level} · +${pct}% ${STAT_NAMES[stat]}`;
}

export function registerPets({ def, rng }) {
  function rollPet() {
    const total = Object.values(PET_RARITY).reduce((s, r) => s + r.weight, 0);
    let roll = rng() * total;
    let rarity = 'common';
    for (const [name, r] of Object.entries(PET_RARITY)) {
      roll -= r.weight;
      if (roll < 0) {
        rarity = name;
        break;
      }
    }
    const types = Object.keys(PETS).filter((k) => PETS[k].rarity === rarity);
    return types[Math.floor(rng() * types.length)];
  }

  const byNumber = (p, n) => p.pets[Number(n) - 1] || null;

  def(['pets', 'pet'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const [first = '', second = '', ...rest] = ctx.args;
    const sub = first.toLowerCase();

    if (/^\d+$/.test(sub)) {
      const pet = byNumber(p, sub);
      if (!pet) return `❓ You don't have pet #${sub}. See \`${x}pets\`.`;
      p.activePet = pet.id;
      return `🐾 *${pet.name}* is now your active pet!\n${petLine(pet)}`;
    }
    if (sub === 'name' || sub === 'rename') {
      const pet = byNumber(p, second);
      const name = rest.join(' ').trim().slice(0, 20);
      if (!pet || !name) return `✏️ Usage: \`${x}pet name <number> <new name>\``;
      pet.name = name;
      return `✏️ Your ${PETS[pet.type].name} is now called *${name}*.`;
    }
    if (sub === 'release' || sub === 'free') {
      const pet = byNumber(p, second);
      if (!pet) return `❓ Usage: \`${x}pet release <number>\``;
      if ((rest[0] || '').toLowerCase() !== 'confirm') {
        return `⚠️ Release *${pet.name}* for 💰 ${num(RELEASE_COINS[PETS[pet.type].rarity])}? This can't be undone.\nType \`${x}pet release ${second} confirm\``;
      }
      p.pets = p.pets.filter((x2) => x2 !== pet);
      if (p.activePet === pet.id) p.activePet = p.pets[0]?.id ?? null;
      const coins = RELEASE_COINS[PETS[pet.type].rarity];
      p.coins += coins;
      return `👋 You released *${pet.name}* into the wild and got 💰 ${num(coins)} coins.`;
    }

    if (!p.pets.length) {
      return [
        '🐾 *PETS*',
        '',
        "You don't have a pet yet.",
        `Get a ${itemLabel('pet_egg')} from chests or adventures (or buy one in the \`${x}shop\`), then \`${x}hatch\` it.`,
        '',
        'Pets boost your attack, defense, HP, XP, coins or loot. Rarer pets are stronger.',
      ].join('\n');
    }
    const active = activePet(p);
    const lines = [`🐾 *YOUR PETS* (${p.pets.length}/${PET_MAX_OWNED})`, ''];
    p.pets.forEach((pet, i) => {
      const xpLine = pet.level < PET_MAX_LEVEL ? `\n   ✨ ${bar(pet.xp, petXpToNext(pet.level), 8)} ${pet.xp}/${petXpToNext(pet.level)}` : '\n   🌟 Max level';
      lines.push(`${i + 1}. ${petLine(pet)}${pet === active ? ' ✅' : ''}${xpLine}`);
    });
    lines.push('', `Pick: \`${x}pet <number>\` · Feed: \`${x}feed\` · Rename: \`${x}pet name <n> <name>\` · Release: \`${x}pet release <n>\``);
    return lines.join('\n');
  });

  def(['hatch'], (ctx) => {
    const p = ctx.p;
    if (!countOf(p, 'pet_egg')) return `🥚 You have no pet eggs. Find them in chests and adventures, or buy one in the \`${ctx.prefix}shop\`.`;
    if (p.pets.length >= PET_MAX_OWNED) return `🐾 You have the maximum of ${PET_MAX_OWNED} pets. Release one first: \`${ctx.prefix}pet release <number>\``;
    removeItem(p, 'pet_egg');
    const type = rollPet();
    const d = PETS[type];
    const pet = { id: (p.pets.reduce((m, x) => Math.max(m, x.id), 0) || 0) + 1, type, name: d.name, level: 1, xp: 0 };
    p.pets.push(pet);
    p.stats.hatched += 1;
    if (!p.activePet) p.activePet = pet.id;
    const hype = { common: '', rare: ' Nice!', epic: ' 🎉 Amazing!', legendary: ' 🌟🌟 *LEGENDARY!* 🌟🌟' }[d.rarity];
    return [
      `🥚 ... 🐣 The egg hatched!${hype}`,
      '',
      petLine(pet),
      '',
      p.activePet === pet.id ? `It's your active pet. Feed it fish to level it up: \`${ctx.prefix}feed\`` : `Make it your active pet: \`${ctx.prefix}pet ${p.pets.length}\``,
    ].join('\n');
  });

  def(['feed'], (ctx) => {
    const p = ctx.p;
    const pet = activePet(p);
    if (!pet) return `🐾 You don't have an active pet. See \`${ctx.prefix}pets\`.`;
    if (pet.level >= PET_MAX_LEVEL) return `🌟 *${pet.name}* is already at max level!`;
    const food = ctx.args.join(' ').toLowerCase().includes('golden') ? 'golden_fish' : 'fish';
    const wanted = Number(ctx.args.find((a) => /^\d+$/.test(a))) || 5;
    const n = Math.min(wanted, countOf(p, food));
    if (!n) return `🐟 You have no ${food === 'fish' ? 'fish' : 'golden fish'}. Catch some with \`${ctx.prefix}fish\`.`;
    let used = 0;
    const before = pet.level;
    while (used < n && pet.level < PET_MAX_LEVEL) {
      used += 1;
      pet.xp += PET_FOOD[food];
      while (pet.level < PET_MAX_LEVEL && pet.xp >= petXpToNext(pet.level)) {
        pet.xp -= petXpToNext(pet.level);
        pet.level += 1;
      }
    }
    if (pet.level >= PET_MAX_LEVEL) pet.xp = 0;
    removeItem(p, food, used);
    ctx.track('feed');
    const lines = [`🍽️ *${pet.name}* ate ${itemLabel(food, used)}. Yum!`];
    if (pet.level > before) lines.push(`🎉 *${pet.name}* grew to level *${pet.level}*!`, petLine(pet));
    else lines.push(`✨ ${bar(pet.xp, petXpToNext(pet.level), 8)} ${pet.xp}/${petXpToNext(pet.level)} to level ${pet.level + 1}`);
    return lines.join('\n');
  });
}
