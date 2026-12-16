// Small helpers shared by the main and owner plugins: who a command is aimed at, tagging people, dates.
import { createHash } from 'node:crypto';
import { formatDuration } from '../../core/plugins.js';

export const DAY = 24 * 60 * 60 * 1000;

/** The number part of an id ("62812...@s.whatsapp.net" -> "62812..."). Plain test ids stay as they are. */
export const numberOf = (id) => String(id || '').split('@')[0].split(':')[0];

/** "@62812..." for writing in a message (put the id in `mentions` too). */
export const tag = (id) => `@${numberOf(id)}`;

/** Digits of every configured owner number (names without digits are skipped). */
export const ownerNumbers = (config) =>
  [...new Set((config.owners || []).map((o) => String(o).split('@')[0].replace(/\D/g, '')).filter(Boolean))];

/** The user's own private chat id for an owner number. */
export const privateId = (number) => `${number}@s.whatsapp.net`;

/** A short, stable serial for a user (shown on register, needed to unregister). */
export const serialOf = (id) => createHash('sha256').update(String(id)).digest('hex').slice(0, 10).toUpperCase();

/** "2026-01-05" (UTC). */
export const dateOf = (t) => new Date(t).toISOString().slice(0, 10);

/** "2026-01-05 10:00 UTC". */
export const dateTimeOf = (t) => `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/** The ms timestamp of the next midnight UTC (when daily limits refill). */
export const nextMidnight = (t) => (Math.floor(t / DAY) + 1) * DAY;

export function formatBytes(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

// A typed phone number: one token like "6281234567890" / "+62812-3456-7890", or split over a few
// tokens like "+62 812 3456 7890". Must include the country code (local "0812..." numbers are refused).
function readNumber(tokens) {
  if (!/^\+?[\d()-]+$/.test(tokens[0] || '') || !/\d/.test(tokens[0])) return null;
  let raw = tokens[0];
  let used = 1;
  const count = () => raw.replace(/\D/g, '').length;
  while (used < tokens.length && /^[\d()-]+$/.test(tokens[used]) && (count() < 10 || tokens[used].includes('-'))) {
    raw += tokens[used];
    used++;
  }
  return { raw, digits: raw.replace(/\D/g, ''), used };
}

/**
 * Who an owner/admin command is aimed at: an @mention, a replied-to message, or a typed number.
 * @returns {{id: string|null, rest: string[], error?: string}} rest = the other words (mention/number removed)
 */
export function parseTarget(ctx) {
  const words = (ctx.text || '').split(/\s+/).filter(Boolean);
  const mention = ctx.mentions?.[0];
  if (mention) return { id: mention, rest: words.filter((w) => !w.startsWith('@')) };
  const num = readNumber(words);
  let error = null;
  if (num) {
    if (num.digits.startsWith('0')) error = 'Type the number with its country code, like `6281234567890` (not `0812...`).';
    else if (num.digits.length < 8 || num.digits.length > 15) error = `\`${num.raw}\` doesn't look like a phone number.`;
    else return { id: privateId(num.digits), rest: words.slice(num.used) };
  }
  // A short number next to a reply is the amount ("!addlimit 10" while replying), not a phone number.
  if (ctx.quoted?.sender) return { id: ctx.quoted.sender, rest: words };
  if (error && num.digits.length >= 5) return { id: null, rest: words, error };
  return { id: null, rest: words };
}

/** "⭐ Premium: 3d 4h left" / "permanent" / "no" (owners: no limits). */
export function premiumLine(ctx, user, owner = ctx.isOwnerId(user.id)) {
  if (owner) return '👑 Owner (no limits)';
  if (user.premiumUntil === -1) return '⭐ Premium: permanent';
  if (ctx.isPremiumUser(user)) return `⭐ Premium: ${formatDuration(user.premiumUntil - ctx.now())} left`;
  return '⭐ Premium: no';
}
