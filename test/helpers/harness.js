// Runs plugins the way the real bot does, without WhatsApp. Used by the plugin tests.
//
//   const h = harness({ plugins: [myPlugin] });
//   await h.say('!calc 1+1');                       // as "alice" in group "g1@g.us"
//   await h.say('!kick @bob', { user: 'carol', mentions: ['bob'] });
//   h.last()      -> the last reply (object)
//   h.lastText()  -> its text
//   h.sentTo      -> messages sent to other chats [{chatId, reply}]
//   await h.advance(60_000)  -> moves time forward, running timers
import { createBot } from '../../src/bot.js';
import { createGame } from '../../src/game/engine.js';
import { MemoryStore } from '../../src/game/storage.js';
import { createDb } from '../../src/core/db.js';
import { createPlugins } from '../../src/core/plugins.js';
import { createFakeTimers, createFakeWa } from '../../src/core/fake-wa.js';

export const PREFIXES = ['rpg ', '!'];
export const GROUP = 'g1@g.us';
const START = Date.UTC(2026, 0, 5, 10, 0, 0); // a Monday, 10:00 UTC

/**
 * @param {object} [opts]
 * @param {object[]} [opts.plugins] plugin modules (the default export of a plugin file)
 * @param {object} [opts.config] extra config (owners default to ['owner'])
 * @param {object} [opts.services] e.g. { ai, ffmpeg, fetch }
 * @param {() => number} [opts.rng]
 */
export function harness({ plugins = [], config = {}, services = {}, rng = Math.random } = {}) {
  const timers = createFakeTimers();
  const now = () => START + timers.now();
  const db = createDb();
  const wa = createFakeWa();
  const sent = [];
  const sentTo = [];
  const store = new MemoryStore();
  const fullConfig = { prefixes: PREFIXES, owners: ['owner'], botName: 'Test Bot', limits: { daily: 5 }, ...config };
  const router = createPlugins({
    plugins: plugins.map((p, i) => ({ file: p.file || `plugin${i}.js`, ...p })),
    db,
    config: fullConfig,
    wa,
    services: { rpgStore: store, fetch: async () => { throw new Error('no network in tests'); }, ...services },
    sendTo: async (chatId, reply) => sentTo.push({ chatId, reply }),
    now,
    rng,
    timers,
  });
  const game = createGame({ store, prefixes: PREFIXES, now, rng });
  const bot = createBot({ game, plugins: router, prefixes: PREFIXES, config: fullConfig });

  /**
   * Sends a message to the bot. Returns whether it was handled as a command or taken by a plugin.
   * @param {string} text
   * @param {{user?, chat?, isGroup?, mentions?, quoted?, attachments?, name?}} [o]
   */
  async function say(text, o = {}) {
    const user = o.user || 'alice';
    const chatId = o.chat || (o.isGroup === false ? user : GROUP);
    const isGroup = o.isGroup ?? chatId.endsWith('@g.us');
    if (isGroup && !wa.group(chatId).members.has(user)) wa.addMember(chatId, user);
    const msg = {
      userId: user,
      userName: o.name || user,
      chatId,
      isGroup,
      text,
      mentions: o.mentions || [],
      attachments: o.attachments || { self: null, quoted: null },
      quoted: o.quoted || null,
      key: { id: `m${sent.length}`, remoteJid: chatId, participant: user },
      fromMe: false,
    };
    const send = async (r) => sent.push(r);
    if (await bot.observe(msg, send)) return true;
    return bot.handle(msg, send);
  }

  return {
    say,
    sent,
    sentTo,
    db,
    wa,
    store,
    router,
    timers,
    now,
    last: () => sent.at(-1),
    lastText: () => sent.at(-1)?.text ?? sent.at(-1)?.caption ?? '',
    texts: () => sent.map((r) => r.text ?? r.caption ?? ''),
    advance: (ms) => timers.advance(ms),
    /** Simulates someone joining/leaving: action 'add' | 'remove' | 'promote' | 'demote'. */
    groupUpdate: (action, participants, chatId = GROUP, author = null) =>
      router.onGroupUpdate({ chatId, action, participants, author }),
  };
}

/** A fake media attachment, like the real bot gives plugins. */
export const media = (type, buffer = Buffer.from('fake')) => ({ type, size: buffer.length, download: async () => buffer });
