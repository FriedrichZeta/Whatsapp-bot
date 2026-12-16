// Shared helpers for the group admin plugins: tagging people, picking targets, protected members, warns.
import { participantHas } from '../../core/plugins.js';

/** The part of an id before the '@' (what you write after @ to tag someone). */
export const short = (id) => String(id || '').split('@')[0].split(':')[0];
/** "@628123..." for a message text. Put the id in `mentions` too so WhatsApp turns it into a tag. */
export const tag = (id) => `@${short(id)}`;

/** Turns "+62 812-3456-7890" into "6281234567890@s.whatsapp.net", or null if it isn't a phone number. */
export function toJid(input) {
  const d = String(input || '').replace(/\D/g, '');
  if (d.length < 7 || d.length > 15) return null;
  return `${d}@s.whatsapp.net`;
}

/** Everyone a command is aimed at: all @mentions, else the replied-to sender, else numbers typed in the text. */
export function targets(ctx) {
  if (ctx.mentions.length) return [...new Set(ctx.mentions)];
  if (ctx.quoted?.sender) return [ctx.quoted.sender];
  const fromText = (ctx.args || []).filter((a) => /^\+?[\d\s-]{7,}$/.test(a)).map(toJid).filter(Boolean);
  return [...new Set(fromText)];
}

export const botIds = (ctx) => ctx.wa?.botIds?.() || [];
export const isBot = (ctx, id) => botIds(ctx).includes(id);
export const findMember = (meta, id) => meta?.participants.find((p) => participantHas(p, id)) || null;

/** Admins of the group (participants with an admin role). */
export const adminsOf = (meta) => (meta?.participants || []).filter((p) => p.admin);

/** Why this person can't be kicked/warned, or null if they can. */
export function protectedReason(ctx, meta, id) {
  if (isBot(ctx, id)) return "that's me 🤖";
  if (ctx.isOwnerId(id)) return "they're the bot owner 👑";
  const p = findMember(meta, id);
  if (meta?.owner && (meta.owner === id || (p && participantHas(p, meta.owner)))) return "they're the group creator";
  if (p?.admin) return "they're an admin 🛡️";
  return null;
}

/** Can the sender use admin-only actions? (Owners always can.) */
export const canAdmin = async (ctx) => ctx.isOwner || (await ctx.isAdmin());

/** Forget cached group info (after someone's role or membership changed). */
export const refreshMeta = (ctx) => ctx.plugins?.clearMetaCache?.(ctx.chatId);

/** This area's own data in the group record. */
export function groupData(group) {
  group.data.group ||= {};
  const d = group.data.group;
  d.warnReasons ||= {}; // userId -> [reason, ...]
  return d;
}

/**
 * Gives someone a warning. At the group's max they're kicked (if the bot is admin) and their warns reset.
 * @returns {Promise<{count: number, max: number, kicked: boolean, kickFailed: boolean}>}
 */
export async function addWarn(ctx, id, reason = '') {
  const g = ctx.group;
  const d = groupData(g);
  const max = g.maxWarns || 3;
  g.warns[id] = (g.warns[id] || 0) + 1;
  (d.warnReasons[id] ||= []).push(reason || 'no reason given');
  d.warnReasons[id] = d.warnReasons[id].slice(-10);
  const count = g.warns[id];
  let kicked = false;
  let kickFailed = false;
  if (count >= max) {
    if (await ctx.isBotAdmin()) {
      const [r] = await ctx.wa.participants(ctx.chatId, [id], 'remove').catch(() => [{ ok: false }]);
      kicked = Boolean(r?.ok);
      kickFailed = !kicked;
      if (kicked) {
        delete g.warns[id];
        delete d.warnReasons[id];
        refreshMeta(ctx);
      }
    } else {
      kickFailed = true;
    }
  }
  ctx.db.save();
  return { count, max, kicked, kickFailed };
}

/** The text that goes with a warning. */
export function warnText(id, res, reason) {
  const lines = [`⚠️ ${tag(id)} got a warning! (*${res.count}/${res.max}*)`];
  if (reason) lines.push(`📝 Reason: ${reason}`);
  if (res.kicked) lines.push('👢 That was the last one, so they were removed from the group.');
  else if (res.count >= res.max) lines.push("🚨 They reached the limit, but I couldn't remove them (am I an admin?).");
  else if (res.count === res.max - 1) lines.push('One more and they are out!');
  return lines.join('\n');
}

/** Replaces @user, @group, @desc and @count in a welcome/goodbye text. */
export function fillPlaceholders(text, { user, group = '', desc = '', count = 0 }) {
  return String(text).replace(/@(user|group|desc|count)\b/gi, (_, key) => {
    const k = key.toLowerCase();
    if (k === 'user') return tag(user);
    if (k === 'group') return group;
    if (k === 'desc') return desc || '(no description)';
    return String(count);
  });
}

/** "on"/"off" words, Indonesian too. Returns true, false or null. */
export function onOff(word) {
  const w = String(word || '').toLowerCase();
  if (['on', 'enable', 'yes', 'aktif', 'nyala', '1', 'true'].includes(w)) return true;
  if (['off', 'disable', 'no', 'mati', 'nonaktif', '0', 'false'].includes(w)) return false;
  return null;
}

export const yesNo = (b) => (b ? '✅ on' : '❌ off');
