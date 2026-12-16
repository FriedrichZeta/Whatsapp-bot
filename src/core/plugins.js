// Plugin system: every file in src/plugins/ adds commands to the bot.
//
// A plugin file looks like this:
//
//   export default {
//     category: 'tools',                       // which menu it shows up in
//     commands: [
//       {
//         name: 'calc', aliases: ['kalkulator'],
//         desc: 'Do some maths', usage: '<sum>',
//         limit: 1,          // costs 1 daily limit (premium and owners don't pay)
//         premium: false,    // premium users only
//         owner: false,      // bot owners only
//         group: false,      // only in groups
//         private: false,    // only in private chat
//         admin: false,      // group admins only
//         botAdmin: false,   // the bot must be a group admin
//         async run(ctx) { await ctx.reply('42'); },   // return false = nothing happened, don't charge
//       },
//     ],
//     async onMessage(ctx) {},       // every message (commands too, see ctx.isCommand). Return true to stop it there.
//     async onGroupUpdate(ctx) {},   // someone joined/left/was promoted... (ctx.event)
//   };
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dayOf } from './db.js';

export const CATEGORIES = {
  main: { emoji: '🏠', title: 'Main', desc: 'Profile, limit, register, AFK, bot info' },
  ai: { emoji: '🤖', title: 'AI', desc: 'Chat with AI, translate, read text from photos' },
  group: { emoji: '👥', title: 'Group', desc: 'Admin tools, welcome, antilink, warns' },
  game: { emoji: '🎮', title: 'Games', desc: 'Quizzes, guessing games, party games' },
  rpg: { emoji: '⚔️', title: 'RPG', desc: 'The adventure game, jobs, bank, farm' },
  fun: { emoji: '🎉', title: 'Fun', desc: 'Rates, ship, truth or dare, quotes' },
  tools: { emoji: '🧰', title: 'Tools', desc: 'Calculator, QR, text and image tools' },
  audio: { emoji: '🎧', title: 'Audio', desc: 'Voice effects and audio converters' },
  sticker: { emoji: '🎨', title: 'Stickers', desc: 'Make stickers, sound stickers' },
  download: { emoji: '📥', title: 'Download', desc: 'YouTube, TikTok, Instagram and more' },
  internet: { emoji: '🌐', title: 'Internet', desc: 'Weather, Wikipedia, lyrics, search' },
  owner: { emoji: '👑', title: 'Owner', desc: 'Bot owner controls' },
};

export const TAGS = { limit: '🎟️', premium: '⭐', owner: '👑', group: '👥', admin: '🛡️' };
export const TAG_LEGEND = `${TAGS.limit} uses limit · ${TAGS.premium} premium · ${TAGS.owner} owner · ${TAGS.group} groups only · ${TAGS.admin} admins only`;

const HOUR = 60 * 60 * 1000;
const realTimers = {
  set: (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref?.();
    return t;
  },
  clear: (t) => clearTimeout(t),
};

/** Loads every plugin file in a folder (sorted by name). */
export async function loadPlugins(dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugins')) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
  const out = [];
  for (const f of files) {
    const mod = await import(pathToFileURL(path.join(dir, f)).href);
    out.push({ file: f, ...(mod.default || mod) });
  }
  return out;
}

const digits = (id) => String(id || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const asReply = (r) => (typeof r === 'string' ? { text: r } : r);

/** Does a group participant (from wa.groupMetadata) have this id? Matches phone-number ids and LIDs. */
export function participantHas(p, id) {
  return (p.ids || [p.id]).includes(id);
}

export function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

/**
 * @param {object} opts
 * @param {object[]} opts.plugins plugin modules (see loadPlugins)
 * @param {ReturnType<import('./db.js').createDb>} opts.db
 * @param {object} opts.config the bot config (owners, botName, limits...)
 * @param {object} [opts.wa] WhatsApp adapter (group tools); see src/core/wa.js
 * @param {object} [opts.services] shared helpers for plugins (ai client, ffmpeg, fetch, rpg store, downloader...)
 * @param {(chatId: string, reply: object) => Promise<any>} [opts.sendTo] send to any chat
 */
export function createPlugins({ plugins = [], db, config, wa = null, services = {}, sendTo = async () => {}, now = Date.now, rng = Math.random, timers = realTimers }) {
  const commands = new Map(); // name -> command
  const aliases = new Map(); // alias -> name
  const startedAt = now();

  for (const plugin of plugins) {
    for (const cmd of plugin.commands || []) {
      if (!cmd.name || typeof cmd.run !== 'function') throw new Error(`Bad command in ${plugin.file || 'a plugin'}: ${cmd.name}`);
      cmd.category ||= plugin.category || 'main';
      cmd.plugin = plugin.file || plugin.name || '?';
      for (const n of [cmd.name, ...(cmd.aliases || [])]) {
        const key = n.toLowerCase();
        if (commands.has(key) || aliases.has(key)) {
          const other = commands.get(key) || commands.get(aliases.get(key));
          throw new Error(`Command name "${key}" is used twice (${other.plugin} and ${cmd.plugin})`);
        }
        if (n === cmd.name) commands.set(key, cmd);
        else aliases.set(key, cmd.name.toLowerCase());
      }
    }
  }
  const find = (name) => commands.get(name) || commands.get(aliases.get(name)) || null;

  // Owners are phone numbers (any format); plain names work too, for the terminal and tests.
  const ownerKeys = new Set((config.owners || []).map((o) => digits(o) || String(o)));
  const isOwnerId = (id, fromMe = false) => fromMe || ownerKeys.has(digits(id) || String(id));
  const dailyLimit = () => config.limits?.daily ?? 25;

  function isPremium(user, t = now()) {
    return user.premiumUntil === -1 || user.premiumUntil > t;
  }

  /** How many limit points the user has left today. Infinity for owners and premium users. */
  function limitLeft(user, owner = false) {
    if (owner || isPremium(user)) return Infinity;
    const today = dayOf(now());
    if (user.limit.day !== today) user.limit = { day: today, used: 0 };
    return Math.max(0, dailyLimit() - user.limit.used) + (user.bonusLimit || 0);
  }

  function useLimit(user, n, owner = false) {
    if (!n || owner || isPremium(user)) return;
    limitLeft(user);
    const fromDaily = Math.min(n, Math.max(0, dailyLimit() - user.limit.used));
    user.limit.used += fromDaily;
    user.bonusLimit = Math.max(0, (user.bonusLimit || 0) - (n - fromDaily));
    db.save();
  }

  const metaCache = new Map(); // chatId -> { at, meta }
  async function groupMeta(chatId, fresh = false) {
    if (!wa || !chatId) return null;
    const hit = metaCache.get(chatId);
    if (!fresh && hit && now() - hit.at < 60_000) return hit.meta;
    const meta = await wa.groupMetadata(chatId);
    metaCache.set(chatId, { at: now(), meta });
    return meta;
  }

  async function isAdminIn(chatId, id) {
    const meta = await groupMeta(chatId).catch(() => null);
    const p = meta?.participants.find((x) => participantHas(x, id));
    return Boolean(p?.admin);
  }

  async function botIsAdmin(chatId) {
    if (!wa) return false;
    const ids = wa.botIds();
    const meta = await groupMeta(chatId).catch(() => null);
    return Boolean(meta?.participants.some((p) => p.admin && ids.some((id) => participantHas(p, id))));
  }

  /** Builds what a plugin sees. */
  function makeCtx(msg, send, extra = {}) {
    const owner = isOwnerId(msg.userId, msg.fromMe);
    const user = db.user(msg.userId);
    if (msg.userName && !user.registered) user.name = msg.userName;
    const group = msg.isGroup ? db.group(msg.chatId) : null;
    const ctx = {
      msg,
      userId: msg.userId,
      userName: user.registered ? user.name : msg.userName || user.name || digits(msg.userId),
      chatId: msg.chatId,
      isGroup: Boolean(msg.isGroup),
      mentions: msg.mentions || [],
      quoted: msg.quoted || null,
      attachments: msg.attachments || {},
      user,
      group,
      db,
      settings: db.settings,
      config,
      wa,
      services,
      timers,
      isOwner: owner,
      isPremium: owner || isPremium(user),
      now,
      rng,
      startedAt,
      reply: (r) => send(asReply(r)),
      send: (r) => send(asReply(r)),
      sendTo: (chatId, r) => sendTo(chatId, asReply(r)),
      react: (emoji) => (wa && msg.key ? wa.react(msg.chatId, msg.key, emoji).catch(() => {}) : Promise.resolve()),
      groupMeta: (fresh) => groupMeta(msg.chatId, fresh),
      isAdmin: (id = msg.userId) => (msg.isGroup ? isAdminIn(msg.chatId, id) : Promise.resolve(false)),
      isBotAdmin: () => (msg.isGroup ? botIsAdmin(msg.chatId) : Promise.resolve(false)),
      /** The person a command is aimed at: the first @mention, or the sender of the replied-to message. */
      target: () => (msg.mentions || [])[0] || msg.quoted?.sender || null,
      limitLeft: () => limitLeft(user, owner),
      isOwnerId: (id) => isOwnerId(id),
      isPremiumUser: (u) => isPremium(u),
      plugins: api,
      ...extra,
    };
    return ctx;
  }

  /**
   * Checks that apply to every command, the bot's built-in ones too.
   * @returns {Promise<{ok: true} | {ok: false, reply?: string}>}
   */
  async function gate(msg, name) {
    const owner = isOwnerId(msg.userId, msg.fromMe);
    if (owner) return { ok: true };
    const user = db.findUser(msg.userId);
    if (user?.banned) return { ok: false };
    if (db.settings.self) return { ok: false };
    if (msg.isGroup) {
      const group = db.group(msg.chatId);
      if (group.muted && !(await isAdminIn(msg.chatId, msg.userId))) return { ok: false };
      const real = find(name)?.name || name;
      if (group.disabled.includes(real)) return { ok: false, reply: `🚫 \`${real}\` is turned off in this group.` };
    }
    const real = find(name)?.name || name;
    if (db.settings.disabled.includes(real)) return { ok: false, reply: `🚫 \`${real}\` is turned off for now.` };
    return { ok: true };
  }

  /** For built-in features (downloads, stickers): takes `cost` limit, or says why not. */
  function chargeLimit(msg, cost = 1) {
    const owner = isOwnerId(msg.userId, msg.fromMe);
    const user = db.user(msg.userId);
    if (limitLeft(user, owner) < cost) return { ok: false, reply: noLimitText(msg.prefix || '!') };
    useLimit(user, cost, owner);
    return { ok: true };
  }

  const noLimitText = (x) =>
    `🎟️ You've used all your limit for today. It refills at midnight (UTC).\nPremium users have no limit: ask the owner (\`${x}owner\`).`;

  /**
   * Runs a plugin command.
   * @returns {Promise<boolean>} true if `name` is a plugin command (even if it was refused)
   */
  async function run(name, rest, msg, send, prefix = '!') {
    const cmd = find(name);
    if (!cmd) return false;
    const ctx = makeCtx(msg, send, {
      command: name,
      cmd,
      prefix,
      text: rest.trim(),
      args: rest.trim().split(/\s+/).filter(Boolean),
      isCommand: true,
    });
    const say = (t) => send({ text: t });
    if (cmd.owner && !ctx.isOwner) return say('👑 Only the bot owner can use this.'), true;
    if (cmd.group && !ctx.isGroup) return say('👥 This only works in groups.'), true;
    if (cmd.private && ctx.isGroup) return say('🔒 Use this in a private chat with the bot.'), true;
    if (cmd.premium && !ctx.isPremium) return say(`⭐ This is for premium users. Ask the owner: \`${prefix}owner\``), true;
    if (cmd.admin && !ctx.isOwner && !(await ctx.isAdmin())) return say('🛡️ Only group admins can use this.'), true;
    if (cmd.botAdmin && !(await ctx.isBotAdmin())) return say('🛡️ Make the bot a group admin first.'), true;
    const cost = cmd.limit || 0;
    if (cost && ctx.limitLeft() < cost) return say(noLimitText(prefix)), true;

    try {
      msg.typing?.();
      const result = await cmd.run(ctx);
      if (result !== false) {
        useLimit(ctx.user, cost, ctx.isOwner);
        ctx.user.commands += 1;
        ctx.user.lastSeen = now();
        db.save();
      }
    } catch (err) {
      console.error(`Error in !${cmd.name}:`, err);
      await say(`❌ Something went wrong: ${err.message}`).catch(() => {});
    }
    return true;
  }

  /** Every message goes through the plugins' onMessage first. Returns true if one of them took it. */
  async function onMessage(msg, send, { isCommand = false, command = null } = {}) {
    let taken = false;
    for (const plugin of plugins) {
      if (!plugin.onMessage) continue;
      try {
        const ctx = makeCtx(msg, send, { isCommand, command, text: msg.text || '', prefix: config.prefixes?.at(-1) || '!' });
        if (await plugin.onMessage(ctx)) {
          taken = true;
          break;
        }
      } catch (err) {
        console.error(`Error in ${plugin.file} onMessage:`, err);
      }
    }
    db.save();
    return taken;
  }

  /** Someone joined, left, was promoted or demoted. event: {chatId, action, participants: [ids], author} */
  async function onGroupUpdate(event) {
    metaCache.delete(event.chatId);
    for (const plugin of plugins) {
      if (!plugin.onGroupUpdate) continue;
      try {
        const send = (r) => sendTo(event.chatId, asReply(r));
        const ctx = makeCtx({ userId: event.author || event.chatId, chatId: event.chatId, isGroup: true, mentions: [] }, send, {
          event,
        });
        await plugin.onGroupUpdate(ctx);
      } catch (err) {
        console.error(`Error in ${plugin.file} onGroupUpdate:`, err);
      }
    }
    db.save();
  }

  function commandList() {
    return [...commands.values()];
  }

  function tags(cmd) {
    const t = [];
    if (cmd.limit) t.push(TAGS.limit);
    if (cmd.premium) t.push(TAGS.premium);
    if (cmd.owner) t.push(TAGS.owner);
    if (cmd.group) t.push(TAGS.group);
    if (cmd.admin) t.push(TAGS.admin);
    return t.join('');
  }

  const api = {
    has: (name) => Boolean(find(name)),
    find,
    run,
    gate,
    chargeLimit,
    onMessage,
    onGroupUpdate,
    commandList,
    names: () => [...commands.keys(), ...aliases.keys()],
    tags,
    isOwnerId,
    isPremium,
    limitLeft,
    dailyLimit,
    startedAt,
    uptime: () => now() - startedAt,
    clearMetaCache: (chatId) => metaCache.delete(chatId),
    /** What a plugin would see for this message (used by the menu). */
    contextFor: (msg, send) => makeCtx(msg, send),
  };
  return api;
}

export { HOUR };
