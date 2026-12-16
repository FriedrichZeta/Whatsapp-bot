import {
  AREAS, ITEMS, WORK, COOLDOWNS, CLASSES, PETS, PET_RARITY, REBIRTH, HUNT_EVENT_CHANCE, HUNT_EVENTS, STAT_NAMES,
  JOBS, HOUSES, BANK, DOCTOR_POTION_DISCOUNT, CRIME,
} from './data.js';
import {
  newPlayer, normalize, maxHp, attack, defense, xpToNext, addXp, regen,
  countOf, addItem, removeItem, die, fighter, rewardMult, activePet, itemStat, buffAmount,
} from './player.js';
import { fight, spawn } from './combat.js';
import { bar, duration, itemLabel, num, findItem } from './format.js';
import { trackQuest, questText, questReward } from './quests.js';
import { checkAchievements, achievementById } from './achievements.js';
import { registerProgression } from './commands/progression.js';
import { registerPets } from './commands/pets.js';
import { registerLoot } from './commands/loot.js';
import { registerRaids } from './commands/raids.js';
import { registerCasino } from './commands/casino.js';
import { registerGuilds, guildBonus } from './commands/guilds.js';
import { registerMarket } from './commands/market.js';
import { registerLottery } from './commands/lottery.js';
import { registerCooking } from './commands/cooking.js';
import { registerEconomy } from './commands/economy.js';
import { registerJobs } from './commands/jobs.js';
import { registerCrime, jailLeft } from './commands/crime.js';
import { registerFarm } from './commands/farm.js';
import { registerStocks, stockValue } from './commands/stocks.js';
import { registerFamily } from './commands/family.js';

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

  const stats = (p) => fighter(p);

  /** An item name with its enhance level, like "⚔️ Iron Sword +3". */
  const gearLabel = (p, id) => `${itemLabel(id)}${p.enhance[id] ? ` *+${p.enhance[id]}*` : ''}`;

  /** Loot luck multiplier: drop chances are multiplied by this. */
  const luck = (p, t) => rewardMult(p, 'luck', t);
  const chance = (ctx, base, cap = 0.9) => rng() < Math.min(cap, base * luck(ctx.p, ctx.t));

  /**
   * Gives XP and coins with every bonus applied (class, pet, rebirth, buffs).
   * Returns what was actually given.
   */
  function reward(ctx, { xp = 0, coins = 0 }, { target = ctx.p, track = true } = {}) {
    const guild = guildBonus(store, target);
    const couple = life.coupleBonus ? life.coupleBonus(target, ctx.t) : 0;
    const xpGain = Math.round(xp * (rewardMult(target, 'xp', ctx.t) + guild));
    const coinGain = Math.round(coins * (rewardMult(target, 'coins', ctx.t) + guild + couple));
    target.coins += coinGain;
    const gained = addXp(target, xpGain);
    if (track && target === ctx.p && coinGain) ctx.track('coins', coinGain);
    return { xp: xpGain, coins: coinGain, gained };
  }

  /** Records quest progress; finished quests pay out right away and are listed under the reply. */
  function track(ctx, event, n = 1) {
    const p = ctx.p;
    const { completed, allDone } = trackQuest(p, event, n, ctx.t, rng);
    for (const q of completed) {
      p.stats.quests += 1;
      const r = reward(ctx, questReward(p), { track: false });
      ctx.notes.push(`📋 *Quest complete:* ${questText(q)}! 💰 +${num(r.coins)} · ✨ +${num(r.xp)} XP${levelUpText(p, r.gained)}`);
    }
    if (allDone) {
      addItem(p, 'rare_box', 1);
      ctx.notes.push(`🌟 *All daily quests done!* Bonus: ${itemLabel('rare_box', 1)}. Open it with \`${ctx.prefix}open rare\`.`);
    }
  }

  /** Hooks from the life-sim modules (filled in below, once they are registered). */
  const life = {};

  /** Wallet + bank + shares. */
  const netWorth = (p, t) => p.coins + (p.bank?.balance || 0) + stockValue(store, p, t);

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
      `${x}achievements · ${x}title <name>`,
      '',
      '*Fighting*',
      `${x}hunt (1m) · ${x}adventure (1h, risky) · ${x}heal · ${x}dungeon (boss, unlocks next area)`,
      `${x}raid · ${x}attack (group boss, everyone fights together)`,
      '',
      '*Working*',
      `${x}chop · ${x}fish · ${x}mine (5m, shared)`,
      '',
      '*Rewards*',
      `${x}daily (streak bonus) · ${x}weekly · ${x}quests · ${x}open <chest>`,
      '',
      '*Items & gear*',
      `${x}shop · ${x}buy <item> [amount] · ${x}sell <item> [amount|all] · ${x}use <item>`,
      `${x}recipes · ${x}craft <item> · ${x}equip <item> · ${x}enhance <weapon|armor>`,
      `${x}cook <food> · ${x}market · ${x}lottery`,
      '',
      '*Hero*',
      `${x}class (from level 5) · ${x}pets · ${x}hatch · ${x}feed · ${x}rebirth · ${x}guild`,
      '',
      '*World*',
      `${x}area [number] · ${x}areas`,
      '',
      '*Players*',
      `${x}duel @user · ${x}give @user <coins | amount item> · ${x}top [coins|kills|rebirth]`,
      '',
      '*Casino*',
      `${x}coinflip <bet> · ${x}slots <bet>`,
      '',
      '*Life*',
      `${x}bank · ${x}deposit <amount|all> · ${x}withdraw <amount|all> · ${x}bankup · ${x}loan · ${x}repay`,
      `${x}jobs · ${x}apply <job> · ${x}kerja (30m shift) · ${x}gajian (weekly) · ${x}resign`,
      `${x}farm · ${x}seeds · ${x}plant <seed> [plot|all] · ${x}harvest`,
      `${x}ranch · ${x}collect · ${x}feedanimals`,
      `${x}stocks · ${x}buystock <code> <n> · ${x}sellstock <code> <n> · ${x}portfolio`,
      `${x}marry @user · ${x}accept · ${x}decline · ${x}partner · ${x}divorce · ${x}house`,
      `${x}airdrop (4h) · ${x}monthly · ${x}redeem <code> · ${x}insurance <days>`,
      '',
      '*Crime*',
      `${x}rob @user · ${x}jail · ${x}bail · ${x}wanted · ${x}topdosa · ${x}arrest @user (police)`,
      `${x}bounty @user <coins> · ${x}bounties`,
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
    normalize(p);
    const area = areaOf(p.area);
    const w = p.equipped.weapon ? gearLabel(p, p.equipped.weapon) : 'none';
    const a = p.equipped.armor ? gearLabel(p, p.equipped.armor) : 'none';
    const acc = p.equipped.accessory ? `${itemLabel(p.equipped.accessory)} (${ITEMS[p.equipped.accessory].desc})` : 'none';
    const guild = p.guild ? store.world?.guilds?.[p.guild] : null;
    const title = p.title ? achievementById(p.title) : null;
    const cls = p.class ? CLASSES[p.class] : null;
    const pet = activePet(p);
    return [
      `👤 *${p.name}*${p.champion ? ' 🏆 _Champion_' : ''}${title ? `\n🏅 _${title.emoji} ${title.name}_` : ''}`,
      '',
      `⭐ Level *${p.level}*${p.rebirths ? ` · 🔁 Rebirth ${'⭐'.repeat(p.rebirths)} (+${Math.round(p.rebirths * REBIRTH.bonus * 100)}%)` : ''}`,
      `🎭 Class: ${cls ? `${cls.emoji} *${cls.name}*` : `none (\`${ctx.prefix}class\` at level 5)`}`,
      ...(guild ? [`🏰 Guild: *${guild.name}* (Lv ${guild.level})`] : []),
      `🐾 Pet: ${pet ? `${PETS[pet.type].emoji} *${pet.name}* (${PET_RARITY[PETS[pet.type].rarity].emoji} Lv ${pet.level})` : 'none'}`,
      `✨ XP ${bar(p.xp, xpToNext(p.level))} ${num(p.xp)}/${num(xpToNext(p.level))}`,
      `❤️ HP ${bar(p.hp, maxHp(p))} ${p.hp}/${maxHp(p)}`,
      `⚔️ Attack *${attack(p)}* · 🛡️ Defense *${defense(p)}*`,
      `💰 Coins *${num(p.coins)}* · 🏦 Bank *${num(p.bank.balance)}*/${num(BANK.capacity(p.bank.level))}`,
      `💼 Job: ${p.job ? `${JOBS[p.job.id].emoji} *${JOBS[p.job.id].name}* (Lv ${p.job.level})` : 'none'}`,
      `💞 Partner: ${p.partner ? `*${store.get(p.partner)?.name || 'someone'}*` : 'single'} · 🏠 House: ${p.house ? `${HOUSES[p.house].emoji} ${HOUSES[p.house].name}` : 'none'}`,
      ...(p.crime.wanted ? [`🚨 Wanted ${'⭐'.repeat(Math.min(p.crime.wanted, CRIME.wantedMax))}`] : []),
      ...(jailLeft(p, ctx.t) ? [`⛓️ In jail for ${duration(jailLeft(p, ctx.t))}`] : []),
      `🗺️ Area ${area.emoji} *${area.name}* (${p.area}) · unlocked up to ${p.maxArea}`,
      '',
      `Weapon: ${w}`,
      `Armor: ${a}`,
      `Accessory: ${acc}`,
      '',
      `☠️ Kills ${num(p.stats.kills)} · 💀 Deaths ${num(p.stats.deaths)} · 👑 Bosses ${p.stats.bosses} · 🤺 Duels won ${p.stats.duelsWon}`,
      `🔥 Daily streak ${p.streak.count} · 🏅 Achievements ${p.achievements.length}`,
    ].join('\n');
  });

  def(['inventory', 'inv', 'i', 'bag'], (ctx) => {
    const p = ctx.p;
    const groups = { consumable: [], food: [], box: [], special: [], material: [], seed: [], crop: [], weapon: [], armor: [], accessory: [] };
    for (const [id, n] of Object.entries(p.inventory)) {
      if (!ITEMS[id]) continue;
      const gear = ['weapon', 'armor'].includes(ITEMS[id].type);
      groups[ITEMS[id].type].push(gear ? gearLabel(p, id) : itemLabel(id, n));
    }
    const lines = [`🎒 *${p.name}'s inventory* · 💰 ${num(p.coins)} coins`];
    const titles = {
      consumable: 'Consumables', food: 'Food', box: 'Chests', special: 'Special', material: 'Materials', seed: 'Seeds', crop: 'Farm goods',
      weapon: 'Weapons', armor: 'Armor', accessory: 'Accessories',
    };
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
      row('Raid attack', 'raid'),
      ...(p.job ? [row('Job shift', 'shift'), row('Salary', 'salary')] : []),
      row('Airdrop', 'airdrop'),
      row('Monthly', 'monthly'),
      row('Rob', 'rob'),
      ...(jailLeft(p, t) ? [`⛓️ Jail: ${duration(jailLeft(p, t))}`] : []),
    ].concat(
      Object.keys(p.buffs).filter((b) => buffAmount(p, b, t))
        .map((b) => `✨ +${Math.round(buffAmount(p, b, t) * 100)}% ${STAT_NAMES[b]}: ${duration(p.buffs[b].until - t)} left`),
    ).join('\n');
  });

  def(['name', 'rename'], (ctx) => {
    const name = ctx.args.join(' ').trim().slice(0, 24);
    if (!name) return `✏️ Usage: \`${ctx.prefix}name <new name>\``;
    ctx.p.name = name;
    return `✏️ Your hero is now called *${name}*.`;
  });

  // ---------- fighting ----------

  function resolveFight(ctx, monster, { kind, mult }) {
    const p = ctx.p;
    const before = p.hp;
    const result = fight(stats(p), monster, rng);
    p.hp = result.hpLeft;
    const header = `${monster.emoji} ${kind === 'adventure' ? 'An *elite* ' : 'A '}*${monster.name}* appeared!`;
    const crits = result.crits ? ` (💥 ${result.crits} critical hit${result.crits > 1 ? 's' : ''})` : '';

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
    const { xp, coins, gained } = reward(ctx, {
      xp: monster.xp * mult * (0.9 + rng() * 0.2),
      coins: monster.coins * mult * (0.8 + rng() * 0.4),
    });
    const loot = [];
    const give = (id, n = 1) => {
      addItem(p, id, n);
      loot.push(itemLabel(id, n));
    };
    const area = areaOf(p.area);
    const dropCount = kind === 'adventure' ? randInt(rng, 2, 4) : chance(ctx, 0.35) ? 1 : 0;
    if (dropCount) give(area.drop, dropCount);
    if (kind === 'adventure') {
      if (rng() < 0.25) give('potion');
      if (chance(ctx, 0.3)) give('common_box');
      if (chance(ctx, 0.06)) give('rare_box');
      if (chance(ctx, 0.02)) give('pet_egg');
    } else if (chance(ctx, 0.04)) {
      give('common_box');
    }
    ctx.track('kill');
    if (kind === 'adventure') ctx.track('adventure');
    const event = kind === 'hunt' && rng() < HUNT_EVENT_CHANCE ? huntEvent(ctx) : null;
    const lost = Math.max(0, before - result.hpLeft);
    const lines = [
      header,
      '',
      `⚔️ *${p.name}* won in ${result.rounds} rounds, losing ${lost} HP.${crits}`,
      `❤️ ${bar(p.hp, maxHp(p))} ${p.hp}/${maxHp(p)}`,
      `✨ +${num(xp)} XP · 💰 +${num(coins)} coins`,
    ];
    if (loot.length) lines.push(`🎁 Loot: ${loot.join(', ')}`);
    if (event) lines.push('', event);
    if (p.hp < maxHp(p) * 0.3) lines.push('', `⚠️ Low HP! Use \`${ctx.prefix}heal\`.`);
    return lines.join('\n') + levelUpText(p, gained);
  }

  /** Something unexpected on the way back from a hunt. Returns the text to show. */
  function huntEvent(ctx) {
    const p = ctx.p;
    p.stats.events += 1;
    const total = Object.values(HUNT_EVENTS).reduce((a, b) => a + b, 0);
    let roll = rng() * total;
    const kind = Object.keys(HUNT_EVENTS).find((k) => (roll -= HUNT_EVENTS[k]) < 0) || 'treasure';
    if (kind === 'treasure') {
      const { coins } = reward(ctx, { coins: randInt(rng, 20, 50) * p.maxArea });
      return `💰 *Lucky find!* You spot a buried pouch with ${num(coins)} coins.`;
    }
    if (kind === 'chest') {
      addItem(p, 'common_box', 1);
      return `📦 *A lost chest!* Someone left a ${itemLabel('common_box')} behind. It's yours now.`;
    }
    if (kind === 'spring') {
      p.hp = maxHp(p);
      return `⛲ *Healing spring!* You drink from a clear spring and recover all your HP.`;
    }
    if (kind === 'trap') {
      const lost = Math.min(p.hp - 1, Math.round(maxHp(p) * 0.15));
      p.hp -= lost;
      return `🪤 *A trap!* You step on a hidden snare and lose ${lost} HP.`;
    }
    addItem(p, 'pet_egg', 1);
    return `🪺 *An abandoned nest!* You find a ${itemLabel('pet_egg')}. Hatch it with \`${ctx.prefix}hatch\`!`;
  }

  def(['hunt', 'hu'], (ctx) => {
    const left = cooldownLeft(ctx.p, 'hunt', ctx.t);
    if (left) return waitMsg('hunt', left);
    ctx.p.cooldowns.hunt = ctx.t + COOLDOWNS.hunt;
    const monster = spawn(pick(rng, areaOf(ctx.p.area).monsters), rng);
    return resolveFight(ctx, monster, { kind: 'hunt', mult: 1 });
  });

  def(['adventure', 'adv'], (ctx) => {
    const left = cooldownLeft(ctx.p, 'adventure', ctx.t);
    if (left) return waitMsg('go on an adventure', left);
    ctx.p.cooldowns.adventure = ctx.t + COOLDOWNS.adventure;
    const monster = spawn(pick(rng, areaOf(ctx.p.area).monsters), rng, 1.5);
    return resolveFight(ctx, monster, { kind: 'adventure', mult: 4 });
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
    ctx.track('potion');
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
    const { xp, coins, gained } = reward(ctx, rematch ? { xp: boss.xp / 2, coins: boss.coins / 2 } : boss);
    const chest = rematch ? 'rare_box' : 'epic_box';
    addItem(p, chest, 1);
    const lines = [
      header,
      '',
      `🏆 *${p.name}* defeated the ${boss.name} in ${result.rounds} rounds!`,
      `❤️ ${p.hp}/${maxHp(p)} · ✨ +${num(xp)} XP · 💰 +${num(coins)} coins`,
      `🎁 Loot: ${itemLabel(chest, 1)}`,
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
      const n = randInt(rng, 1, 3) + (p.area - 1) + (cmd === 'fish' && p.job?.id === 'nelayan' ? 2 : 0);
      addItem(p, w.item, n);
      const lines = [`${w.emoji} *${p.name}* ${w.verb} ${itemLabel(w.item, n)}!`];
      if (w.rare && chance(ctx, w.rare.chance)) {
        addItem(p, w.rare.item, 1);
        lines.push(`✨ Lucky! You also found ${itemLabel(w.rare.item, 1)}!`);
      }
      ctx.track('work');
      return lines.join('\n');
    });
  }

  // ---------- rewards ----------

  def(['daily'], (ctx) => {
    const p = ctx.p;
    const left = cooldownLeft(p, 'daily', ctx.t);
    if (left) return waitMsg('claim your daily reward', left);
    p.cooldowns.daily = ctx.t + COOLDOWNS.daily;
    // Claiming again within 2 days keeps the streak going: +10% per day, up to +60%.
    p.streak.count = p.streak.last && ctx.t - p.streak.last <= 2 * COOLDOWNS.daily ? p.streak.count + 1 : 1;
    p.streak.last = ctx.t;
    const streakBonus = 1 + 0.1 * Math.min(p.streak.count - 1, 6);
    addItem(p, 'potion', 2);
    const { xp, coins, gained } = reward(ctx, { coins: (50 + p.maxArea * 50) * streakBonus, xp: p.level * 10 });
    const lines = [
      `🎁 *Daily reward!* 💰 +${num(coins)} coins · ${itemLabel('potion', 2)} · ✨ +${num(xp)} XP`,
      `🔥 Streak: *${p.streak.count}* day${p.streak.count > 1 ? 's' : ''}${streakBonus > 1 ? ` (+${Math.round((streakBonus - 1) * 100)}% coins)` : ''}`,
    ];
    if (p.streak.count % 7 === 0) {
      addItem(p, 'rare_box', 1);
      lines.push(`🎉 ${p.streak.count}-day streak bonus: ${itemLabel('rare_box', 1)}!`);
    } else {
      lines.push('_Come back tomorrow to keep your streak!_');
    }
    return lines.join('\n') + levelUpText(p, gained);
  });

  def(['weekly'], (ctx) => {
    const p = ctx.p;
    const left = cooldownLeft(p, 'weekly', ctx.t);
    if (left) return waitMsg('claim your weekly reward', left);
    p.cooldowns.weekly = ctx.t + COOLDOWNS.weekly;
    const { coins } = reward(ctx, { coins: 500 * p.maxArea });
    addItem(p, 'potion', 5);
    addItem(p, 'gem', 1);
    addItem(p, 'rare_box', 1);
    return `🎁 *Weekly reward!* 💰 +${num(coins)} coins · ${itemLabel('potion', 5)} · ${itemLabel('gem', 1)} · ${itemLabel('rare_box', 1)}`;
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
    const price = id === 'potion' && ctx.p.job?.id === 'dokter' ? Math.ceil(ITEMS[id].buy * (1 - DOCTOR_POTION_DISCOUNT)) : ITEMS[id].buy;
    const n = amt === 'all' ? Math.floor(ctx.p.coins / price) : Number(amt || 1);
    if (n < 1) return `💸 You can't afford any ${ITEMS[id].name}.`;
    const cost = price * n;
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
    for (const type of ['weapon', 'armor', 'accessory']) {
      lines.push('', { weapon: '*Weapons*', armor: '*Armor*', accessory: '*Accessories*' }[type]);
      for (const [id, it] of Object.entries(ITEMS)) {
        if (it.type !== type) continue;
        const stat = it.atk ? `⚔️ +${itemStat(ctx.p, id)}` : it.def ? `🛡️ +${itemStat(ctx.p, id)}` : `_${it.desc}_`;
        const owned = countOf(ctx.p, id) ? ' _(owned)_' : '';
        lines.push(`${gearLabel(ctx.p, id)} ${stat}${owned}`, `   ${recipeText(ctx.p, it.recipe)}`);
      }
    }
    lines.push('', `Craft: \`${ctx.prefix}craft <item>\` · Food recipes: \`${ctx.prefix}cook\``);
    return lines.join('\n');
  });

  function isBetter(p, id) {
    const it = ITEMS[id];
    const cur = p.equipped[it.type];
    if (!cur) return true;
    if (it.type === 'accessory') return false; // accessories do different things, so the player chooses
    return itemStat(p, id) > itemStat(p, cur);
  }

  def(['craft', 'make'], (ctx) => {
    const p = ctx.p;
    const id = findItem(ctx.args.join(' '));
    if (id && ITEMS[id].cook) return commands.cook(ctx);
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
      const had = p.equipped[it.type];
      p.equipped[it.type] = id;
      msg += (had ? ` It's better than your current ${it.type}, so you equipped it.` : ' You equipped it.') +
        ` (⚔️ ${attack(p)} · 🛡️ ${defense(p)})`;
    } else if (it.type === 'accessory') {
      msg += ` Wear it with \`${ctx.prefix}equip ${it.name.toLowerCase()}\`.`;
    }
    return msg;
  });

  def(['equip', 'eq', 'wear'], (ctx) => {
    const p = ctx.p;
    const id = findItem(ctx.args.join(' '));
    if (!id || !['weapon', 'armor', 'accessory'].includes(ITEMS[id].type)) return `❓ Usage: \`${ctx.prefix}equip <weapon, armor or accessory>\``;
    if (!countOf(p, id)) return `🎒 You don't own a ${ITEMS[id].name}. Craft it first.`;
    p.equipped[ITEMS[id].type] = id;
    return `🧰 Equipped ${gearLabel(p, id)}. (⚔️ ${attack(p)} · 🛡️ ${defense(p)})`;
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
    normalize(foe);
    const result = fight(fighter(p, maxHp(p)), fighter(foe, maxHp(foe)), rng);
    const winner = result.won ? p : foe;
    const loser = result.won ? foe : p;
    winner.stats.duelsWon += 1;
    const xp = loser.level * 5;
    const gained = addXp(winner, xp);
    const bounty = life.collectBounty(winner, loser);
    if (winner !== p) store.set(winner);
    return {
      text: `🤺 *DUEL* · ${p.name} vs ${foe.name}\n\n` +
        `🏆 *${winner.name}* wins after ${result.rounds} rounds and earns ✨ ${num(xp)} XP!` +
        (gained ? `\n🎉 ${winner.name} reached level *${winner.level}*!` : '') +
        (bounty ? `\n\n${bounty}` : ''),
      mentions: [targetId],
    };
  });

  def(['give', 'pay', 'send'], (ctx) => {
    const p = ctx.p;
    const targetId = firstMention(ctx);
    const amountArg = ctx.args.find((a) => /^\d+$/.test(a));
    const amount = Number(amountArg);
    const itemQuery = ctx.args.filter((a) => a !== amountArg).join(' ');
    if (!targetId || !amount) return `💸 Usage: \`${ctx.prefix}give @user <coins>\` or \`${ctx.prefix}give @user <amount> <item>\``;
    const to = playerFrom(ctx, targetId);
    if (!to) return '❓ That player has not started playing yet.';
    if (to === p) return "💸 You can't give things to yourself.";

    if (itemQuery) {
      const id = findItem(itemQuery);
      if (!id) return `❓ Unknown item "${itemQuery}".`;
      const equipped = Object.values(p.equipped).includes(id) ? 1 : 0;
      if (countOf(p, id) - equipped < amount) {
        return `🎒 You only have ${countOf(p, id) - equipped} ${ITEMS[id].name} to give${equipped ? ' (the one you wear stays)' : ''}.`;
      }
      removeItem(p, id, amount);
      addItem(to, id, amount);
      store.set(to);
      return { text: `🎁 *${p.name}* gave ${itemLabel(id, amount)} to *${to.name}*.`, mentions: [targetId] };
    }

    if (p.coins < amount) return `💸 You only have ${num(p.coins)} coins.`;
    p.coins -= amount;
    to.coins += amount;
    store.set(to);
    return { text: `💸 *${p.name}* gave 💰 ${num(amount)} coins to *${to.name}*.`, mentions: [targetId] };
  });

  const BOARDS = {
    level: { title: 'LEVEL', sort: (a, b) => (b.rebirths || 0) - (a.rebirths || 0) || b.level - a.level || b.xp - a.xp, show: (p) => `Lv ${p.level}${p.rebirths ? ` 🔁${p.rebirths}` : ''} · Area ${p.maxArea}${p.champion ? ' 🏆' : ''}` },
    coins: { title: 'RICHEST', sort: (a, b) => b.coins - a.coins, show: (p) => `💰 ${num(p.coins)}` },
    kills: { title: 'MONSTER SLAYERS', sort: (a, b) => b.stats.kills - a.stats.kills, show: (p) => `☠️ ${num(p.stats.kills)} kills` },
    rebirth: { title: 'REBIRTHS', sort: (a, b) => (b.rebirths || 0) - (a.rebirths || 0) || b.level - a.level, show: (p) => `🔁 ${p.rebirths || 0} · Lv ${p.level}` },
    bank: { title: 'BIGGEST SAVERS', sort: (a, b) => b.bank.balance - a.bank.balance, show: (p) => `🏦 ${num(p.bank.balance)}` },
    net: { title: 'NET WORTH', sort: (a, b) => b.net - a.net, show: (p) => `💎 ${num(p.net)}` },
  };
  const BOARD_ALIASES = {
    lvl: 'level', xp: 'level', money: 'coins', coin: 'coins', rich: 'coins', kill: 'kills', rebirths: 'rebirth', reborn: 'rebirth',
    savings: 'bank', tabungan: 'bank', networth: 'net', worth: 'net', kekayaan: 'net',
  };

  def(['top', 'leaderboard', 'lb', 'rank'], (ctx) => {
    const arg = (ctx.args[0] || 'level').toLowerCase();
    const key = BOARDS[arg] ? arg : BOARD_ALIASES[arg] || 'level';
    const board = BOARDS[key];
    const all = store.all().map(normalize);
    if (key === 'net') for (const p of all) p.net = netWorth(p, ctx.t);
    all.sort(board.sort);
    const medals = ['🥇', '🥈', '🥉'];
    const lines = [`🏆 *LEADERBOARD · ${board.title}*`, ''];
    all.slice(0, 10).forEach((p, i) => {
      lines.push(`${medals[i] || `${i + 1}.`} *${p.name}* · ${board.show(p)}`);
    });
    const rank = all.findIndex((p) => p.id === ctx.p.id) + 1;
    if (key === 'net') for (const p of all) delete p.net;
    lines.push('', `You are #${rank} of ${all.length}.`, `Other boards: \`${ctx.prefix}top coins\` · \`${ctx.prefix}top kills\` · \`${ctx.prefix}top rebirth\` · \`${ctx.prefix}top bank\` · \`${ctx.prefix}top net\``);
    return lines.join('\n');
  });

  // ---------- systems in their own files ----------

  const helpers = {
    def, commands, store, rng, randInt, pick, areaOf, cooldownLeft, waitMsg, levelUpText,
    reward, chance, gearLabel, playerFrom, firstMention,
    netWorth, stockValue: (p, t) => stockValue(store, p, t),
  };
  registerProgression(helpers);
  registerPets(helpers);
  registerLoot(helpers);
  registerRaids(helpers);
  registerCasino(helpers);
  registerGuilds(helpers);
  registerMarket(helpers);
  registerCooking(helpers);
  const lottery = registerLottery(helpers);
  registerJobs(helpers);
  registerFarm(helpers);
  registerStocks(helpers);
  const economy = registerEconomy(helpers);
  const crime = registerCrime(helpers);
  const family = registerFamily(helpers);
  Object.assign(life, { coupleBonus: family.coupleBonus, collectBounty: crime.collectBounty });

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
   * @param {{userId:string, userName?:string, text:string, mentions?:string[], chatId?:string, isGroup?:boolean}} msg
   * @returns {{text:string, mentions:string[]} | null} null if the message was not a game command
   */
  function handle({ userId, userName, text, mentions = [], chatId = null, isGroup = false }) {
    const parsed = parse(text);
    if (!parsed) return null;
    const t = now();
    let p = store.get(userId);
    const isNew = !p;
    if (isNew) {
      p = newPlayer(userId, userName, t);
      store.set(p);
    }
    normalize(p);
    regen(p, t);
    lottery.drawIfDue(t);
    const ctx = { p, t, args: parsed.args, prefix: parsed.prefix, mentions, isNew, chatId: chatId || userId, isGroup, notes: [] };
    ctx.track = (event, n) => track(ctx, event, n);
    p.lastActive = t;
    economy.before(ctx);
    crime.before(ctx);
    family.before(ctx);
    const raw = crime.blocked(ctx, parsed.cmd) || commands[parsed.cmd](ctx);
    const out = typeof raw === 'string' ? { text: raw, mentions: [] } : raw;
    if (p.inbox.length) {
      ctx.notes.unshift(`📬 *While you were away:*\n${p.inbox.map((m) => `• ${m}`).join('\n')}`);
      p.inbox = [];
    }
    for (const a of checkAchievements(p)) {
      ctx.notes.push(`🏅 *Achievement unlocked:* ${a.emoji} *${a.name}* (${a.desc}) · 💰 +${num(a.coins)}\nShow it on your profile: \`${ctx.prefix}title ${a.name}\``);
    }
    if (ctx.notes.length) out.text += `\n\n${ctx.notes.join('\n\n')}`;
    if (isNew && parsed.cmd !== 'start') {
      out.text = `👋 Welcome, *${p.name}*! A new hero has been created for you.\n\n${out.text}`;
    }
    store.save();
    return out;
  }

  return { handle, has: (name) => Boolean(commands[name] || aliases[name]), names: () => [...Object.keys(commands), ...Object.keys(aliases)] };
}
