// Small helpers shared by the fun commands: seeded randomness, picking, bars and @tags.
import { dayOf } from '../../core/db.js';

/** A 32-bit hash of a string (FNV-1a). */
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A tiny seeded random generator (mulberry32): same seed, same numbers. */
export function seeded(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed));
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random generator that gives the same results all day for the same key (UTC days). */
export const dailyRng = (ctx, ...key) => seeded(`${key.join(':')}:${dayOf(ctx.now())}`);

/** 0..100, the same all day for this key. */
export const dailyPercent = (ctx, ...key) => Math.floor(dailyRng(ctx, ...key)() * 101);

export const pick = (list, rng = Math.random) => list[Math.floor(rng() * list.length)];

/** Picks `n` different items. */
export function pickMany(list, n, rng = Math.random) {
  const copy = [...list];
  const out = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(rng() * copy.length), 1)[0]);
  return out;
}

/** ▰▰▰▰▱▱▱▱▱▱ style bar for a 0-100 value. */
export function bar(percent, size = 10) {
  const full = Math.round((Math.max(0, Math.min(100, percent)) / 100) * size);
  return '▰'.repeat(full) + '▱'.repeat(size - full);
}

/** "@628123" for an id, the way WhatsApp tags people (the id needs to be in `mentions` too). */
export const tag = (id) => `@${String(id).split('@')[0].split(':')[0]}`;

/** Whom a rate is about: the mentioned/quoted person, or the sender. */
export const rateTarget = (ctx) => ctx.target() || ctx.userId;

/** A readable name for someone: their saved bot name if we know it, otherwise null. */
export function knownName(ctx, id) {
  if (id === ctx.userId) return ctx.userName;
  const name = ctx.db.findUser(id)?.name;
  return name && !/^\d+$/.test(name) ? name : null;
}
