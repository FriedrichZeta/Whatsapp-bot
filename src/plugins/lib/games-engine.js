// The quiz engine every game in the "game" menu is built on.
//
// - One running game ("session") per chat. Sessions live in memory (per bot database, so tests stay apart).
// - Players answer by just typing: the games plugin's onMessage hands each plain message to the session.
// - Each session has its own timer (ctx.timers), and can offer `hint` and `giveup`.
// - Winners get RPG coins (if they have a hero) and a point in user.data.games.
import { formatDuration } from '../../core/plugins.js';

const stores = new WeakMap(); // db -> { sessions: Map(chatId -> session), recent: Map(key -> [index]) }

function store(ctx) {
  let s = stores.get(ctx.db);
  if (!s) stores.set(ctx.db, (s = { sessions: new Map(), recent: new Map(), extra: new Map() }));
  return s;
}

/** A per-bot scratch map for games that don't fit the one-session-per-chat model (like rps duels). */
export function scratch(ctx, name) {
  const s = store(ctx).extra;
  if (!s.has(name)) s.set(name, new Map());
  return s.get(name);
}

// ---------- text helpers ----------

/** Lowercase, no accents, no punctuation, single spaces. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const squash = (s) => s.replace(/ /g, '');

/** Edit distance between two strings. */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Is `input` one of the accepted answers? Ignores case, accents, punctuation and spaces,
 * and forgives one typo when the answer has 6 or more letters.
 */
export function isMatch(input, answers) {
  const n = normalize(input);
  if (!n) return false;
  const ns = squash(n);
  return [answers].flat().some((a) => {
    const na = normalize(a);
    if (!na) return false;
    const as = squash(na);
    if (n === na || ns === as) return true;
    return as.length >= 6 && levenshtein(ns, as) <= 1;
  });
}

/** Shuffles a copy of an array with the bot's rng. */
export function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

/** Picks a random entry from a bank, avoiding the ones asked recently in this chat. */
export function pick(ctx, key, bank) {
  const recent = store(ctx).recent;
  const k = `${ctx.chatId}:${key}`;
  const seen = recent.get(k) || [];
  const memory = Math.min(Math.floor(bank.length / 2), 25);
  const choices = bank.map((_, i) => i).filter((i) => !seen.includes(i));
  const i = choices[Math.floor(ctx.rng() * choices.length)] ?? 0;
  recent.set(k, [...seen, i].slice(-memory));
  return bank[i];
}

/** "K _ _ _ C _ N G" style mask of an answer, showing the letters at the `shown` positions. */
export function maskAnswer(answer, shown = new Set()) {
  return [...answer]
    .map((ch, i) => (ch === ' ' ? '  ' : /[\p{L}\p{N}]/u.test(ch) && !shown.has(i) ? '_' : ch))
    .join(' ')
    .replace(/ {3,}/g, '   ');
}

/** Reveals a few more letters of `answer` (always the first letter first). Mutates `shown`. */
export function revealMore(answer, shown, rng, fraction = 0.25) {
  const letters = [...answer].map((ch, i) => (/[\p{L}\p{N}]/u.test(ch) ? i : -1)).filter((i) => i >= 0);
  const hidden = letters.filter((i) => !shown.has(i));
  if (!hidden.length) return 0;
  let n = Math.max(1, Math.round(letters.length * fraction));
  if (hidden.length <= 1) return 0; // never give the whole answer away
  n = Math.min(n, hidden.length - 1);
  const before = shown.size;
  if (!shown.has(letters[0])) {
    shown.add(letters[0]);
    n--;
  }
  for (const i of shuffle(letters.filter((x) => !shown.has(x)), rng).slice(0, Math.max(0, n))) shown.add(i);
  return shown.size - before;
}

// ---------- people ----------

export const tag = (id) => `@${String(id).split('@')[0].split(':')[0]}`;
export const timeLeft = (ctx, s) => formatDuration(Math.max(0, s.endsAt - ctx.now()));

// ---------- sessions ----------

/** The game running in this chat, or null. */
export function current(ctx, chatId = ctx.chatId) {
  return store(ctx).sessions.get(chatId) || null;
}

/** What to say when someone starts a game while another one runs. */
export function busyText(ctx, s) {
  const x = ctx.prefix || '!';
  return [
    `⏳ *${s.emoji || '🎮'} ${s.title}* is still running here (⏱️ ${timeLeft(ctx, s)} left).`,
    s.question ? `\n${s.question}\n` : '',
    `Answer it first, or type \`${x}giveup\` to reveal the answer.`,
  ].filter(Boolean).join('\n');
}

/**
 * Starts a session in this chat. Returns false (after replying) if one is already running.
 * @param {object} ctx
 * @param {object} s the session: {game, title, emoji, timeoutMs, question?, answer(ctx) => bool,
 *   hint?(ctx) => string, giveup(ctx) => string, timeout() => string}
 */
export async function begin(ctx, s) {
  const running = current(ctx);
  if (running) {
    await ctx.reply(busyText(ctx, running));
    return false;
  }
  s.chatId = ctx.chatId;
  s.startedBy = ctx.userId;
  s.startedAt = ctx.now();
  s.send = ctx.send; // to talk in this chat later (timeouts)
  s.ctx = ctx;
  store(ctx).sessions.set(ctx.chatId, s);
  restartTimer(ctx, s, s.timeoutMs || 60_000);
  return true;
}

/** Starts (or restarts) the session's countdown. When it runs out, s.timeout() is said and the game ends. */
export function restartTimer(ctx, s, ms) {
  if (s.timer) ctx.timers.clear(s.timer);
  s.endsAt = ctx.now() + ms;
  s.timer = ctx.timers.set(async () => {
    s.timer = null;
    if (current(ctx, s.chatId) !== s) return;
    finish(ctx, s);
    const out = await s.timeout?.();
    if (out) await s.send(typeof out === 'string' ? { text: out } : out);
  }, ms);
}

/** Ends the session (no message). */
export function finish(ctx, s) {
  if (s.timer) ctx.timers.clear(s.timer);
  s.timer = null;
  s.over = true;
  const map = store(ctx).sessions;
  if (map.get(s.chatId) === s) map.delete(s.chatId);
}

// ---------- prizes and stats ----------

/** The user's game stats (created on first use). */
export function statsOf(user) {
  const g = (user.data.games ||= {});
  g.total ??= 0;
  g.wins ??= {};
  g.coins ??= 0;
  return g;
}

/**
 * Gives a prize. Coins go to the RPG hero (if the player has one). With `win`, the game counts as won
 * (user.data.games and this group's leaderboard).
 * @returns {number} coins actually paid
 */
export function award(ctx, userId, game, coins, { win = true } = {}) {
  const user = ctx.db.user(userId);
  const g = statsOf(user);
  if (win) {
    g.total += 1;
    g.wins[game] = (g.wins[game] || 0) + 1;
    if (ctx.isGroup) {
      const gd = (ctx.db.group(ctx.chatId).data.games ||= {});
      gd.wins ||= {};
      gd.wins[userId] = (gd.wins[userId] || 0) + 1;
    }
  }
  let paid = 0;
  const rpg = ctx.services?.rpgStore;
  const hero = rpg?.get?.(userId);
  coins = Math.max(0, Math.round(coins));
  if (hero && coins > 0) {
    hero.coins += coins;
    rpg.save?.();
    paid = coins;
    g.coins += paid;
  }
  ctx.db.save();
  return paid;
}

/** "💰 +50 coins" or a nudge to make an RPG hero. */
export function prizeText(ctx, paid, coins, { point = true } = {}) {
  if (paid) return `💰 +${paid} coins${point ? ' · 🏅 +1 point' : ''}`;
  const x = ctx.prefix || '!';
  return `${point ? '🏅 +1 point' : '🏅 Nice!'} _(make an RPG hero with \`${x}start\` to also win 💰 ${coins} coins)_`;
}

/** Display name for a win message. */
export const winnerLine = (ctx, userId) => (ctx.isGroup ? tag(userId) : `*${ctx.userName}*`);
