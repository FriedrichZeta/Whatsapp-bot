// HTTP helpers for the internet commands: every request goes through ctx.services.fetch with a timeout,
// and failures turn into friendly messages instead of stack traces.

export const TIMEOUT_MS = 15000;
const UA = 'WhatsAppBot/1.0';

/** An error whose message is safe to show to the user. */
export class NetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NetError';
  }
}

/**
 * Fetches a URL. Returns { ok, status, data } where data is the parsed JSON (or text with `as: 'text'`).
 * Throws NetError when the network is down, the request times out, or fetch isn't available.
 */
export async function request(ctx, url, { method = 'GET', headers = {}, body, as = 'json', service = 'the service' } = {}) {
  const fetch = ctx.services?.fetch;
  if (typeof fetch !== 'function') throw new NetError('🌐 Internet features are not available on this bot right now.');
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { 'User-Agent': UA, Accept: as === 'json' ? 'application/json' : '*/*', ...headers },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new NetError(timedOut ? `⌛ ${service} took too long to answer. Try again in a bit.` : `🌐 Couldn't reach ${service} right now. Try again later.`);
  }
  let data = null;
  try {
    data = as === 'text' ? await res.text() : await res.json();
  } catch {
    data = null;
  }
  return { ok: Boolean(res.ok), status: res.status, data };
}

/** GET JSON and insist on success: 404 → null, other failures → NetError. */
export async function getJson(ctx, url, opts = {}) {
  const r = await request(ctx, url, opts);
  if (r.status === 404) return null;
  if (r.status === 429) throw new NetError(`🐢 ${opts.service || 'The service'} is busy (too many requests). Try again in a minute.`);
  if (!r.ok || r.data === null) throw new NetError(`😕 ${opts.service || 'The service'} had a problem (HTTP ${r.status}). Try again later.`);
  return r.data;
}

/**
 * Wraps a command's run(): NetErrors become a friendly reply and the limit isn't charged.
 * Other errors are logged and also answered politely.
 */
export function safeRun(fn) {
  return async (ctx) => {
    try {
      return await fn(ctx);
    } catch (err) {
      if (!(err instanceof NetError)) console.error(`Error in ${ctx.command}:`, err);
      await ctx.reply(err instanceof NetError ? err.message : '❌ Something went wrong while fetching that. Try again later.');
      return false;
    }
  };
}

/** Usage hint helper: replies and returns false (no limit charged). */
export async function usage(ctx, emoji, args, example) {
  await ctx.reply(`${emoji} Usage: \`${ctx.prefix}${ctx.cmd?.name || ctx.command} ${args}\`${example ? `\nExample: \`${ctx.prefix}${ctx.cmd?.name || ctx.command} ${example}\`` : ''}`);
  return false;
}

/** Cuts text to `max` characters on a word boundary. */
export function trim(text = '', max = 600) {
  const s = String(text).replace(/[ \t]+\n/g, '\n').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40))}…`;
}

export const fmtNum = (n, digits = 0) =>
  Number(n).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export const enc = encodeURIComponent;
