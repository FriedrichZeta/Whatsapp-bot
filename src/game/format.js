import { ITEMS } from './data.js';

export function bar(current, max, length = 10) {
  const filled = Math.max(0, Math.min(length, Math.round((current / max) * length)));
  return '▰'.repeat(filled) + '▱'.repeat(length - filled);
}

export function duration(ms) {
  let s = Math.ceil(ms / 1000);
  const d = Math.floor(s / 86400);
  s %= 86400;
  const h = Math.floor(s / 3600);
  s %= 3600;
  const m = Math.floor(s / 60);
  s %= 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s || !parts.length) parts.push(`${s}s`);
  return parts.join(' ');
}

export const itemLabel = (id, n) => {
  const it = ITEMS[id];
  return `${it.emoji} ${n !== undefined ? `${n}x ` : ''}${it.name}`;
};

export const num = (n) => n.toLocaleString('en-US');

/** Turns "Iron Sword", "iron_sword" or "potions" into an item id, or null. */
export function findItem(query) {
  if (!query) return null;
  const q = query.toLowerCase().trim().replace(/[\s-]+/g, '_').replace(/_?chests?$/, '_box').replace(/^_/, '');
  for (const candidate of [q, q.replace(/s$/, ''), q.replace(/es$/, ''), `${q}_box`]) {
    if (ITEMS[candidate]) return candidate;
  }
  return null;
}
