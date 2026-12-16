import { AREAS, ITEMS, WORK, COOLDOWNS } from './data.js';
import {
  newPlayer, maxHp, attack, defense, xpToNext, addXp, regen,
  countOf, addItem, removeItem, die,
} from './player.js';
import { fight, spawn } from './combat.js';
import { bar, duration, itemLabel, num, findItem } from './format.js';

const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const areaOf = (id) => AREAS[id - 1];

/**
 * The whole game, with no WhatsApp code in it. Give it a message, get a reply.
 *
 * @param {object} opts
 * @param {{get, set, all, save}} opts.store where players are kept
 * @param {string[]} opts.prefixes e.g. ['rpg ', '!']
 * @param {() => number} [opts.now] clock, swappable for tests
 * @param {() => number} [opts.rng] random source, swappable for tests
 */
export function createGame({ store, prefixes, now = Date.now, rng = Math.random }) {
  const commands = {};
  const aliases = {};
  const def = (names, fn) => {
    const [main, ...rest] = names;
    commands[main] = fn;
    for (const a of rest) aliases[a] = main;
  };

  // ---------- helpers ----------

  function cooldownLeft(p, key, t) {
    const until = p.cooldowns[key] || 0;
    return until > t ? until - t : 0;
  }

  const waitMsg = (what, ms) => `⏳ You can ${what} again in *${duration(ms)}*.`;

  function levelUpText(p, gained) {
    if (!gained) return '';
    return `\n\n🎉 *LEVEL UP!* You are now level *${p.level}*! ` +
      `(❤️ ${maxHp(p)} · ⚔️ ${attack(p)} · 🛡️ ${defense(p)})`;
  }

  function stats(p) {
    return { hp: p.hp, atk: attack(p), def: defense(p) };
  }

  function playerFrom(ctx, id) {
    return id === ctx.p.id ? ctx.p : store.get(id);
  }

  function firstMention(ctx) {
    return ctx.mentions.find((m) => m !== ctx.p.id) || null;
  }

  // ---------- info ----------

  def(['help', 'h', 'commands', 'menu'], (ctx) => {
    const x = ctx.prefix;
    return [
      '📜 *RPG COMMANDS*',
      '',
      '*Profile*',
      `${x}profile [@user] · ${x}inventory · ${x}cooldowns · ${x}name <new name>`,
      '',
      '*Fighting*',
      `${x}hunt (1m) · ${x}adventure (1h, risky) · ${x}heal · ${x}dungeon (boss, unlocks next area)`,
      '',
      '*Working*',
      `${x}chop · ${x}fish · ${x}mine (5m, shared)`,
      '',
      '*Rewards*',
      `${x}daily · ${x}weekly`,
      '',
      '*Items*',
      `${x}shop · ${x}buy <item> [amount] · ${x}sell <item> [amount|all]`,
      `${x}recipes · ${x}craft <item> · ${x}equip <item>`,
      '',
      '*World*',
      `${x}area [number] · ${x}areas`,
      '',
      '*Players*',
      `${x}duel @user · ${x}give @user <coins> · ${x}top`,
    ].join('\n');
  });

  def(['start'], (ctx) => {
    if (!ctx.isNew) return `You already have a hero, *${ctx.p.name}*! Type \`${ctx.prefix}profile\` to see them.`;
    return [
      `⚔️ Welcome, *${ctx.p.name}*! Your adventure begins in ${areaOf(1).emoji} *${areaOf(1).name}*.`,
      '',
      `You start with ${num(ctx.p.coins)} coins and 2 potions.`,
      `Try \`${ctx.prefix}hunt\` to fight your first monster, or \`${ctx.prefix}help\` for every command.`,
    ].join('\n');
  });

  def(['profile', 'p', 'stats', 'me'], (ctx) => {
    const targetId = firstMention(ctx);
    const p = targetId ? store.get(targetId) : ctx.p;
    if (!p) return '❓ That player has not started playing yet.';
    const area = areaOf(p.area);
    const w = p.equipped.weapon ? itemLabel(p.equipped.weapon) : 'none';
    const a = p.equipped.armor ? itemLabel(p.equipped.armor) : 'none';
    return [
      `👤 *${p.name}*${p.champion ? ' 🏆 _Champion_' : ''}`,
      '',
      `⭐ Level *${p.level}*`,
      `✨ XP ${bar(p.xp, xpToNext(p.level))} ${num(p.xp)}/${num(xpToNext(p.level))}`,
      `❤️ HP ${bar(p.hp, maxHp(p))} ${p.hp}/${maxHp(p)}`,
      `⚔️ Attack *${attack(p)}* · 🛡️ Defense *${defense(p)}*`,
      `💰 Coins *${num(p.coins)}*`,
      `🗺️ Area ${area.emoji} *${area.name}* (${p.area}) · unlocked up to ${p.maxArea}`,
      '',
      `Weapon: ${w}`,
      `Armor: ${a}`,
      '',
      `☠️ Kills ${num(p.stats.kills)} · 💀 Deaths ${num(p.stats.deaths)} · 👑 Bosses ${p.stats.bosses} · 🤺 Duels won ${p.stats.duelsWon}`,
    ].join('\n');
  });

  def(['inventory', 'inv', 'i', 'bag'], (ctx) => {
    const p = ctx.p;
    const groups = { consumable: [], material: [], weapon: [], armor: [] };
    for (const [id, n] of Object.entries(p.inventory)) {
      if (ITEMS[id]) groups[ITEMS[id].type].push(itemLabel(id, n));
    }
    const lines = [`🎒 *${p.name}'s inventory* · 💰 ${num(p.coins)} coins`];
    const titles = { consumable: 'Consumables', material: 'Materials', weapon: 'Weapons', armor: 'Armor' };
    let empty = true;
    for (const [type, list] of Object.entries(groups)) {
      if (!list.length) continue;
      empty = false;
      lines.push('', `*${titles[type]}*`, ...list);
    }
    if (empty) lines.push('', '_Empty. Go hunt or work for some loot!_');
    return lines.join('\n');
  });

  def(['cooldowns', 'cd', 'cds'], (ctx) => {
    const p = ctx.p;
    const t = ctx.t;
    const row = (label, key) => {
      const left = cooldownLeft(p, key, t);
      return left ? `⏳ ${label}: ${duration(left)}` : `✅ ${label}: ready`;
    };
    return [
      `⏱️ *Cooldowns for ${p.name}*`,
      '',
      row('Hunt', 'hunt'),
      row('Adventure', 'adventure'),
      row('Chop / Fish / Mine', 'work'),
      row('Daily', 'daily'),
      row('Weekly', 'weekly'),
      row('Duel', 'duel'),
      row('Dungeon', 'dungeon'),
    ].join('\n');
  });

  def(['name', 'rename'], (ctx) => {
    const name = ctx.args.join(' ').trim().slice(0, 24);
    if (!name) return `✏️ Usage: \`${ctx.prefix}name <new name>\``;
    ctx.p.name = name;
    return `✏️ Your hero is now called *${name}*.`;
  });

  // ---------- fighting ----------

  function resolveFight(ctx, monster, { kind, rewardMult }) {
    const p = ctx.p;
    const before = p.hp;
    const result = fight(stats(p), monster, rng);
    p.hp = result.hpLeft;
    const header = `${monster.emoji} ${kind === 'adventure' ? 'An *elite* ' : 'A '}*${monster.name}* appeared!`;

    if (!result.won) {
      const { lostCoins, lostXp } = die(p);
      return [
        header,
        '',
        `💀 *${p.name}* was defeated after ${result.rounds} rounds...`,
        `You lost ${num(lostXp)} XP and ${num(lostCoins)} coins. You wake up back at full HP.`,
        `_Tip: \`${ctx.prefix}heal\` before risky fights, and craft better gear._`,
      ].join('\n');
    }

    p.stats.kills += 1;
    const xp = Math.round(monster.xp * rewardMult * (0.9 + rng() * 0.2));
    const coins = Math.round(monster.coins * rewardMult * (0.8 + rng() * 0.4));
    p.coins += coins;
    const loot = [];
    const area = areaOf(p.area);
    const dropCount = kind === 'adventure' ? randInt(rng, 2, 4) : rng() < 0.35 ? 1 : 0;
    if (dropCount) {
      addItem(p, area.drop, dropCount);
      loot.push(itemLabel(area.drop, dropCount));
    }
    if (kind === 'adventure' && rng() < 0.25) {
      addItem(p, 'potion', 1);
      loot.push(itemLabel('potion', 1));
    }
    const gained = addXp(p, xp);
    const lost = before - result.hpLeft;
    const lines = [
      header,
      '',
      `⚔️ *${p.name}* won in ${result.rounds} rounds, losing ${lost} HP.`,
      `❤️ ${bar(p.hp, maxHp(p))} ${p.hp}/${maxHp(p)}`,
      `✨ +${num(xp)} XP · 💰 +${num(coins)} coins`,
    ];
    if (loot.length) lines.push(`🎁 Loot: ${loot.join(', ')}`);
    if (p.hp < maxHp(p) * 0.3) lines.push('', `⚠️ Low HP! Use \`${ctx.prefix}heal\`.`);
    return lines.join('\n') + levelUpText(p, gained);
  }

  def(['hunt', 'hu'], (ctx) => {
    const left = cooldownLeft(ctx.p, 'hunt', ctx.t);
    if (left) return waitMsg('hunt', left);
    ctx.p.cooldowns.hunt = ctx.t + COOLDOWNS.hunt;
    const monster = spawn(pick(rng, areaOf(ctx.p.area).monsters), rng);
    return resolveFight(ctx, monster, { kind: 'hunt', rewardMult: 1 });
  });

  def(['adventure', 'adv'], (ctx) => {
    const left = cooldownLeft(ctx.p, 'adventure', ctx.t);
    if (left) return waitMsg('go on an adventure', left);
    ctx.p.cooldowns.adventure = ctx.t + COOLDOWNS.adventure;
    const monster = spawn(pick(rng, areaOf(ctx.p.area).monsters), rng, 1.5);
    return resolveFight(ctx, monster, { kind: 'adventure', rewardMult: 4 });
  });

  def(['heal', 'potion'], (ctx) => {
    const p = ctx.p;
    if (p.hp >= maxHp(p)) return '❤️ You are already at full HP.';
    if (!countOf(p, 'potion')) {
      return `🧪 You have no potions. Buy some with \`${ctx.prefix}buy potion\` (${ITEMS.potion.buy} coins).`;
    }
    removeItem(p, 'potion');
    const healed = maxHp(p) - p.hp;
    p.hp = maxHp(p);
    return `🧪 You drank a potion and recovered ${healed} HP. ❤️ ${p.hp}/${maxHp(p)} · Potions left: ${countOf(p, 'potion')}`;
  });

  def(['dungeon', 'boss', 'dg'], (ctx) => {
    const p = ctx.p;
    const left = cooldownLeft(p, 'dungeon', ctx.t);
    if (left) return waitMsg('enter the dungeon', left);
    const area = areaOf(p.maxArea);
    const rematch = p.maxArea === AREAS.length && p.champion;
    if (p.area !== p.maxArea) {
      return `🚪 The next dungeon is in ${area.emoji} *${area.name}*. Travel there first: \`${ctx.prefix}area ${p.maxArea}\``;
    }
    if (p.level < area.dungeonLevel) {
      return `🔒 The ${area.boss.emoji} *${area.boss.name}* is too strong. Reach level *${area.dungeonLevel}* first (you are ${p.level}).`;
    }

    const boss = { ...area.boss };
    const result = fight(stats(p), boss, rng);
    const header = `🏰 *DUNGEON* · ${boss.emoji} *${boss.name}*`;

    if (!result.won) {
      p.hp = 1;
      p.cooldowns.dungeon = ctx.t + COOLDOWNS.dungeonLoss;
      return [
        header,
        '',
        `💥 The ${boss.name} crushed you after ${result.rounds} rounds. It had ${result.enemyHpLeft}/${boss.hp} HP left.`,
        `You crawl out with 1 HP. Try again in ${duration(COOLDOWNS.dungeonLoss)}.`,
        `_Tip: heal first, and craft stronger gear with \`${ctx.prefix}recipes\`._`,
      ].join('\n');
    }

    p.hp = result.hpLeft;
    p.stats.bosses += 1;
    const coins = rematch ? Math.round(boss.coins / 2) : boss.coins;
    const xp = rematch ? Math.round(boss.xp / 2) : boss.xp;
    p.coins += coins;
    const gained = addXp(p, xp);
    const lines = [
      header,
      '',
      `🏆 *${p.name}* defeated the ${boss.name} in ${result.rounds} rounds!`,
      `❤️ ${p.hp}/${maxHp(p)} · ✨ +${num(xp)} XP · 💰 +${num(coins)} coins`,
    ];
    if (rematch) {
      p.cooldowns.dungeon = ctx.t + COOLDOWNS.dungeonRematch;
      lines.push('', `You can challenge it again in ${duration(COOLDOWNS.dungeonRematch)}.`);
    } else if (p.maxArea < AREAS.length) {
      p.maxArea += 1;
      p.area = p.maxArea;
      const next = areaOf(p.area);
      lines.push('', `🗺️ *New area unlocked:* ${next.emoji} *${next.name}*! You travel there now.`);
    } else {
      p.champion = true;
      p.cooldowns.dungeon = ctx.t + COOLDOWNS.dungeonRematch;
      lines.push('', '🌟 *You have conquered the realm!* You earned the title 🏆 *Champion*.');
    }
    return lines.join('\n') + levelUpText(p, gained);
  });

  // ---------- working ----------

  for (const [cmd, w] of Object.entries(WORK)) {
    def([cmd], (ctx) => {
      const p = ctx.p;
      const left = cooldownLeft(p, 'work', ctx.t);
      if (left) return waitMsg('work', left);
      p.cooldowns.work = ctx.t + COOLDOWNS.work;
      const n = randInt(rng, 1, 3) + (p.area - 1);
      addItem(p, w.item, n);
      const lines = [`${w.emoji} *${p.name}* ${w.verb} ${itemLabel(w.item, n)}!`];
      if (w.rare && rng() < w.rare.chance) {
        addItem(p, w.rare.item, 1);
        lines.push(`✨ Lucky! You also found ${itemLabel(w.rare.item, 1)}!`);
      }
      return lines.join('\n');
    });
  }

  // ---------- rewards ----------

  def(['daily'], (ctx) => {
    const p = ctx.p;
    const left = cooldownLeft(p, 'daily', ctx.t);
    if (left) return waitMsg('claim your daily reward', left);
    p.cooldowns.daily = ctx.t + COOLDOWNS.daily;
    const coins = 50 + p.maxArea * 50;
    const xp = p.level * 10;
    p.coins += coins;
    addItem(p, 'potion', 2);
    const gained = addXp(p, xp);
    return `🎁 *Daily reward!* 💰 +${num(coins)} coins · ${itemLabel('potion', 2)} · ✨ +${num(xp)} XP` + levelUpText(p, gained);
  });

  def(['weekly'], (ctx) => {
    const p = ctx.p;
    const left = cooldownLeft(p, 'weekly', ctx.t);
    if (left) return waitMsg('claim your weekly reward', left);
    p.cooldowns.weekly = ctx.t + COOLDOWNS.weekly;
    const coins = 500 * p.maxArea;
    p.coins += coins;
    addItem(p, 'potion', 5);
    addItem(p, 'gem', 1);
    return `🎁 *Weekly reward!* 💰 +${num(coins)} coins · ${itemLabel('potion', 5)} · ${itemLabel('gem', 1)}`;
  });

  // ---------- items ----------

  def(['shop', 'store'], (ctx) => {
    const lines = ['🏪 *SHOP*', ''];
    for (const [id, it] of Object.entries(ITEMS)) {
      if (it.buy) lines.push(`${itemLabel(id)} · 💰 ${num(it.buy)}${it.desc ? ` · _${it.desc}_` : ''}`);
    }
    lines.push('', `Buy: \`${ctx.prefix}buy <item> [amount]\``, `Sell loot: \`${ctx.prefix}sell <item> [amount|all]\``);
    lines.push(`💰 You have ${num(ctx.p.coins)} coins.`);
    return lines.join('\n');
  });

  /** Splits "iron sword 3" into ["iron sword", "3"]. */
  function itemAndAmount(args) {
    const last = args[args.length - 1];
    if (args.length > 1 && (/^\d+$/.test(last) || last === 'all')) {
      return [args.slice(0, -1).join(' '), last];
    }
    return [args.join(' '), null];
  }

  def(['buy'], (ctx) => {
    const [query, amt] = itemAndAmount(ctx.args);
    const id = findItem(query);
    if (!id || !ITEMS[id].buy) return `❓ That is not sold here. See \`${ctx.prefix}shop\`.`;
    const n = amt === 'all' ? Math.floor(ctx.p.coins / ITEMS[id].buy) : Number(amt || 1);
    if (n < 1) return `💸 You can't afford any ${ITEMS[id].name}.`;
    const cost = ITEMS[id].buy * n;
    if (ctx.p.coins < cost) return `💸 That costs ${num(cost)} coins, but you only have ${num(ctx.p.coins)}.`;
    ctx.p.coins -= cost;
    addItem(ctx.p, id, n);
    return `🛒 Bought ${itemLabel(id, n)} for ${num(cost)} coins. 💰 ${num(ctx.p.coins)} left.`;
  });

  def(['sell'], (ctx) => {
    const [query, amt] = itemAndAmount(ctx.args);
    const id = findItem(query);
    if (!id) return `❓ Usage: \`${ctx.prefix}sell <item> [amount|all]\``;
    if (!ITEMS[id].sell) return `🚫 The shop won't buy ${ITEMS[id].name}.`;
    const have = countOf(ctx.p, id);
    const n = amt === 'all' ? have : Number(amt || 1);
    if (n < 1 || have < n) return `🎒 You only have ${have} ${ITEMS[id].name}.`;
    removeItem(ctx.p, id, n);
    const earned = ITEMS[id].sell * n;
    ctx.p.coins += earned;
    return `💰 Sold ${itemLabel(id, n)} for ${num(earned)} coins. You now have ${num(ctx.p.coins)}.`;
  });

  const recipeText = (p, recipe) =>
    Object.entries(recipe)
      .map(([id, n]) => `${countOf(p, id) >= n ? '✅' : '❌'} ${n} ${ITEMS[id].name} (${countOf(p, id)})`)
      .join(', ');

  def(['recipes', 'recipe', 'crafts'], (ctx) => {
    const lines = ['🔨 *RECIPES*'];
    for (const type of ['weapon', 'armor']) {
      lines.push('', type === 'weapon' ? '*Weapons*' : '*Armor*');
      for (const [id, it] of Object.entries(ITEMS)) {
        if (it.type !== type) continue;
        const stat = it.atk ? `⚔️ +${it.atk}` : `🛡️ +${it.def}`;
        const owned = countOf(ctx.p, id) ? ' _(owned)_' : '';
        lines.push(`${itemLabel(id)} ${stat}${owned}`, `   ${recipeText(ctx.p, it.recipe)}`);
      }
    }
    lines.push('', `Craft: \`${ctx.prefix}craft <item>\``);
    return lines.join('\n');
  });

  function isBetter(p, id) {
    const it = ITEMS[id];
    const cur = p.equipped[it.type];
    if (!cur) return true;
    return it.type === 'weapon' ? it.atk > ITEMS[cur].atk : it.def > ITEMS[cur].def;
  }

  def(['craft', 'make'], (ctx) => {
    const p = ctx.p;
    const id = findItem(ctx.args.join(' '));
    if (!id || !ITEMS[id].recipe) return `❓ Unknown recipe. See \`${ctx.prefix}recipes\`.`;
    const it = ITEMS[id];
    if (countOf(p, id)) return `🎒 You already own a ${it.name}.`;
    const missing = Object.entries(it.recipe).filter(([mat, n]) => countOf(p, mat) < n);
    if (missing.length) {
      return `🔨 Not enough materials for ${itemLabel(id)}:\n${recipeText(p, it.recipe)}`;
    }
    for (const [mat, n] of Object.entries(it.recipe)) removeItem(p, mat, n);
    addItem(p, id, 1);
    let msg = `🔨 You crafted ${itemLabel(id)}!`;
    if (isBetter(p, id)) {
      p.equipped[it.type] = id;
      msg += ` It's better than your current ${it.type}, so you equipped it. ` +
        `(⚔️ ${attack(p)} · 🛡️ ${defense(p)})`;
    }
    return msg;
  });

  def(['equip', 'eq', 'wear'], (ctx) => {
    const p = ctx.p;
    const id = findItem(ctx.args.join(' '));
    if (!id || !['weapon', 'armor'].includes(ITEMS[id].type)) return `❓ Usage: \`${ctx.prefix}equip <weapon or armor>\``;
    if (!countOf(p, id)) return `🎒 You don't own a ${ITEMS[id].name}. Craft it first.`;
    p.equipped[ITEMS[id].type] = id;
    return `🧰 Equipped ${itemLabel(id)}. (⚔️ ${attack(p)} · 🛡️ ${defense(p)})`;
  });

  // ---------- world ----------

  def(['areas', 'map'], (ctx) => {
    const lines = ['🗺️ *AREAS*', ''];
    for (const a of AREAS) {
      const status = a.id === ctx.p.area ? '📍' : a.id <= ctx.p.maxArea ? '✅' : '🔒';
      lines.push(`${status} ${a.id}. ${a.emoji} *${a.name}* · boss needs Lv ${a.dungeonLevel}`);
    }
    lines.push('', `Travel: \`${ctx.prefix}area <number>\` · Unlock the next one with \`${ctx.prefix}dungeon\`.`);
    return lines.join('\n');
  });

  def(['area', 'travel', 'go'], (ctx) => {
    const n = Number(ctx.args[0]);
    if (!n) return commands.areas(ctx);
    if (!areaOf(n)) return `❓ There are only ${AREAS.length} areas.`;
    if (n > ctx.p.maxArea) return `🔒 Area ${n} is locked. Beat the dungeon boss of area ${ctx.p.maxArea} first.`;
    ctx.p.area = n;
    const a = areaOf(n);
    return `🧭 You travel to ${a.emoji} *${a.name}*.`;
  });

  // ---------- players ----------

  def(['duel', 'pvp', 'fight'], (ctx) => {
    const p = ctx.p;
    const targetId = firstMention(ctx);
    if (!targetId) return `🤺 Usage: \`${ctx.prefix}duel @user\``;
    const foe = playerFrom(ctx, targetId);
    if (!foe) return '❓ That player has not started playing yet.';
    const left = cooldownLeft(p, 'duel', ctx.t);
    if (left) return waitMsg('duel', left);
    p.cooldowns.duel = ctx.t + COOLDOWNS.duel;

    // Duels are friendly: both fight at full HP and nobody really gets hurt.
    const result = fight(
      { hp: maxHp(p), atk: attack(p), def: defense(p) },
      { hp: maxHp(foe), atk: attack(foe), def: defense(foe) },
      rng,
    );
    const winner = result.won ? p : foe;
    const loser = result.won ? foe : p;
    winner.stats.duelsWon += 1;
    const xp = loser.level * 5;
    const gained = addXp(winner, xp);
    if (winner !== p) store.set(winner);
    return {
      text: `🤺 *DUEL* · ${p.name} vs ${foe.name}\n\n` +
        `🏆 *${winner.name}* wins after ${result.rounds} rounds and earns ✨ ${num(xp)} XP!` +
        (gained ? `\n🎉 ${winner.name} reached level *${winner.level}*!` : ''),
      mentions: [targetId],
    };
  });

  def(['give', 'pay', 'send'], (ctx) => {
    const targetId = firstMention(ctx);
    const amount = Number(ctx.args.find((a) => /^\d+$/.test(a)));
    if (!targetId || !amount) return `💸 Usage: \`${ctx.prefix}give @user <coins>\``;
    const to = playerFrom(ctx, targetId);
    if (!to) return '❓ That player has not started playing yet.';
    if (ctx.p.coins < amount) return `💸 You only have ${num(ctx.p.coins)} coins.`;
    ctx.p.coins -= amount;
    to.coins += amount;
    store.set(to);
    return { text: `💸 *${ctx.p.name}* gave 💰 ${num(amount)} coins to *${to.name}*.`, mentions: [targetId] };
  });

  def(['top', 'leaderboard', 'lb', 'rank'], (ctx) => {
    const ranked = store.all()
      .sort((a, b) => b.level - a.level || b.xp - a.xp)
      .slice(0, 10);
    const medals = ['🥇', '🥈', '🥉'];
    const lines = ['🏆 *LEADERBOARD*', ''];
    ranked.forEach((p, i) => {
      lines.push(`${medals[i] || `${i + 1}.`} *${p.name}* · Lv ${p.level} · Area ${p.maxArea}${p.champion ? ' 🏆' : ''}`);
    });
    const rank = store.all().sort((a, b) => b.level - a.level || b.xp - a.xp).findIndex((p) => p.id === ctx.p.id) + 1;
    lines.push('', `You are #${rank} of ${store.all().length}.`);
    return lines.join('\n');
  });

  // ---------- entry point ----------

  function parse(text) {
    if (!text) return null;
    const lower = text.toLowerCase();
    const prefix = prefixes.find((x) => lower.startsWith(x));
    if (!prefix) return null;
    const parts = text.slice(prefix.length).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return null;
    const name = parts[0].toLowerCase();
    const cmd = commands[name] ? name : aliases[name];
    if (!cmd) return null;
    // Drop @mention tokens from args; mentions arrive separately.
    const args = parts.slice(1).filter((a) => !a.startsWith('@'));
    return { cmd, args, prefix };
  }

  /**
   * @param {{userId:string, userName?:string, text:string, mentions?:string[]}} msg
   * @returns {{text:string, mentions:string[]} | null} null if the message was not a game command
   */
  function handle({ userId, userName, text, mentions = [] }) {
    const parsed = parse(text);
    if (!parsed) return null;
    const t = now();
    let p = store.get(userId);
    const isNew = !p;
    if (isNew) {
      p = newPlayer(userId, userName, t);
      store.set(p);
    }
    regen(p, t);
    const ctx = { p, t, args: parsed.args, prefix: parsed.prefix, mentions, isNew };
    const raw = commands[parsed.cmd](ctx);
    const out = typeof raw === 'string' ? { text: raw, mentions: [] } : raw;
    if (isNew && parsed.cmd !== 'start') {
      out.text = `👋 Welcome, *${p.name}*! A new hero has been created for you.\n\n${out.text}`;
    }
    store.save();
    return out;
  }

  return { handle };
}
