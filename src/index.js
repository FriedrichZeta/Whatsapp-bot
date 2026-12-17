// WhatsApp side of the bot, using Baileys. Commands are handled in ./bot.js.
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  getContentType,
  jidNormalizedUser,
  normalizeMessageContent,
  useMultiFileAuthState,
} from 'baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { config } from './config.js';
import { createBot } from './bot.js';
import { createGame } from './game/engine.js';
import { JsonStore } from './game/storage.js';
import { createDownloader } from './features/downloader.js';
import { findFfmpeg } from './features/ffmpeg.js';
import { AI_MARK, clientFromConfig, keyFileFor } from './features/ai.js';
import { werewolfOptions } from './features/werewolf-setup.js';
import { tictactoeOptions } from './features/tictactoe.js';
import { askNumber, cleanNumber, formatCode } from './login.js';
import { createDb } from './core/db.js';
import { createPlugins, loadPlugins } from './core/plugins.js';
import { createWa, toWhatsApp } from './core/wa.js';

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });
const store = new JsonStore(config.dataFile);
const game = createGame({ store, prefixes: config.prefixes });

// The live connection. Games like Werewolf send messages on their own (timers, private messages),
// so they need a way to send that keeps working after a reconnect.
let currentSock = null;
const sendTo = async (jid, text) => {
  if (!currentSock) throw new Error('not connected');
  await currentSock.sendMessage(jid, { text });
};
const sendReply = async (jid, reply) => {
  if (!currentSock) throw new Error('not connected');
  return currentSock.sendMessage(jid, toWhatsApp(reply));
};

/** Turns a LID into the phone-number id when WhatsApp has told us the mapping. */
async function toPhoneId(jid) {
  if (!jid) return null;
  if (jid.endsWith('@lid') && currentSock) {
    try {
      const pn = await currentSock.signalRepository.lidMapping.getPNForLID(jid);
      if (pn) return jidNormalizedUser(pn);
    } catch {
      // No mapping known yet; use the LID as-is.
    }
  }
  return jidNormalizedUser(jid);
}

const dl = config.downloads;
const downloader = dl.enabled
  ? createDownloader({ maxMB: dl.maxMB, cookiesFile: dl.cookiesFile, ytDlpPath: dl.ytDlpPath, ffmpegPath: dl.ffmpegPath })
  : null;
const st = config.stickers;
const ai = config.ai;
const aiClient = ai.enabled ? clientFromConfig(ai) : null;
if (ai.enabled && !aiClient) console.log(`⚠️ AI chat has no API key yet: add ${keyFileFor(ai)} (see README).`);
if (aiClient) console.log(`🤖 AI: ${aiClient.provider === 'deepseek' ? `DeepSeek (${aiClient.model})` : `Claude (${ai.model})`}`);
// Bot-wide data (limits, premium, groups) and the commands in src/plugins/.
const db = createDb({ file: config.botDataFile });
const wa = createWa(() => currentSock, toPhoneId);
const plugins = config.plugins.enabled
  ? createPlugins({
    plugins: await loadPlugins(),
    db,
    config,
    wa,
    sendTo: sendReply,
    services: {
      ai: aiClient,
      aiModel: ai.model,
      ffmpeg: () => findFfmpeg(dl.ffmpegPath),
      downloader,
      rpgStore: store,
      fetch: globalThis.fetch,
    },
  })
  : null;
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    db.flush();
    store.save?.();
    process.exit(0);
  });
}

const bot = createBot({
  game,
  plugins,
  config,
  downloader,
  stickers: st.enabled
    ? { ffmpeg: () => findFfmpeg(dl.ffmpegPath), packName: st.packName, maxSeconds: st.maxSeconds }
    : null,
  ai: ai.enabled
    ? {
      client: aiClient,
      model: ai.model,
      effort: ai.effort,
      dailyLimit: ai.dailyLimit,
      maxMessages: ai.maxMessages,
      idleMinutes: ai.idleMinutes,
      ffmpeg: () => findFfmpeg(dl.ffmpegPath),
    }
    : null,
  werewolf: werewolfOptions(config.werewolf, { send: sendTo, store }),
  tictactoe: tictactoeOptions(config.tictactoe, { store }),
  prefixes: config.prefixes,
  mediaOptions: { maxVideoMB: dl.maxVideoMB, maxConcurrent: dl.maxConcurrent, maxSongMinutes: dl.maxSongMinutes },
});
downloader?.prepare().catch((err) => console.error(`⚠️ Downloader not ready: ${err.message}`));

// Linking: with an 8-digit pairing code by default. The number comes from config.js / PHONE_NUMBER,
// or is asked for in the console the first time.
const useQr = String(config.loginMethod).toLowerCase() === 'qr';
let pairingNumber = null;

async function getPairingNumber() {
  if (pairingNumber) return pairingNumber;
  if (config.pairingNumber) {
    const { number, error } = cleanNumber(config.pairingNumber);
    if (error) {
      console.log(`❌ pairingNumber in src/config.js is wrong: ${error}`);
      process.exit(1);
    }
    return (pairingNumber = number);
  }
  const typed = await askNumber();
  if (!typed) {
    console.log("❌ Couldn't read the number from the console. Put it in src/config.js as pairingNumber: '6281234567890' and start again.");
    process.exit(1);
  }
  return (pairingNumber = typed);
}

const lastCommandAt = new Map(); // simple anti-spam: one command per user every 1.5s
const SPAM_GAP_MS = 1500;

// Messages can be wrapped (disappearing, view-once, sound stickers...). This unwraps them.
const contentOf = (message) => normalizeMessageContent(message) || null;

function textOf(content) {
  if (!content) return '';
  const type = getContentType(content);
  if (type === 'conversation') return content.conversation || '';
  const m = content[type];
  return m?.text || m?.caption || '';
}

const contextOf = (content) => (content ? content[getContentType(content)]?.contextInfo : null) || null;

const MEDIA_TYPES = { imageMessage: 'image', videoMessage: 'video', stickerMessage: 'sticker', audioMessage: 'audio' };

/** Describes the photo/video/sticker/audio in a message, with a function to download it. */
function mediaOf(content, download) {
  if (!content) return null;
  const ctype = getContentType(content);
  const m = content[ctype];
  let type = MEDIA_TYPES[ctype];
  if (!type && ctype === 'documentMessage') type = (m?.mimetype || '').split('/')[0]; // files sent as documents
  if (!['image', 'video', 'sticker', 'audio'].includes(type)) return null;
  return { type, size: Number(m.fileLength || 0), download };
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(config.authFolder);
  const needsLink = !state.creds.registered;
  // Ask for the number before connecting, so the pairing code can be requested right away.
  if (needsLink && !useQr) await getPairingNumber();
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch {
    // Fall back to the version bundled with Baileys.
  }

  console.log('🔌 Connecting to WhatsApp...');
  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });

  currentSock = sock;
  sock.ev.on('creds.update', saveCreds);

  let pairingRequested = false;
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && needsLink) {
      if (useQr) {
        console.log('\n📱 Scan this QR code: WhatsApp → Linked devices → Link a device\n');
        qrcode.generate(qr, { small: true });
      } else if (!pairingRequested) {
        pairingRequested = true;
        try {
          const code = await sock.requestPairingCode(pairingNumber);
          console.log(`\n🔑 Pairing code for +${pairingNumber}:  ${formatCode(code)}\n`);
          console.log('On the bot\'s phone, open WhatsApp → Linked devices → Link a device');
          console.log('→ "Link with phone number instead", and type the code.');
          console.log("If the code stops working, wait: a new one appears here by itself.\n");
        } catch (err) {
          pairingRequested = false;
          console.log(`⚠️ Couldn't get a pairing code (${err.message}). Trying again...`);
        }
      }
    }
    if (connection === 'open') {
      console.log(`✅ Connected as ${sock.user?.id}. The bot is running.`);
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log(`❌ Logged out. Delete the "${config.authFolder}" folder and start again to re-link.`);
        process.exit(1);
      }
      console.log(`⚠️ Connection closed (${code ?? 'unknown'}). Reconnecting...`);
      setTimeout(() => start().catch(console.error), 3000);
    }
  });

  /** Turns a JID or LID into the player's phone-number JID, so saves stay stable. */
  async function playerId(jid, alt) {
    for (const j of [jid, alt]) {
      if (j && j.endsWith('@s.whatsapp.net')) return jidNormalizedUser(j);
    }
    return toPhoneId(jid);
  }

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      // Not awaited: a slow download must not hold up everyone else's commands.
      onMessage(msg).catch((err) => console.error('Error handling message:', err));
    }
  });

  // Someone joined, left, was promoted or demoted: for welcome/goodbye messages.
  sock.ev.on('group-participants.update', async ({ id, author, authorPn, participants, action }) => {
    if (!plugins) return;
    try {
      const ids = await Promise.all(
        participants.map((p) => (typeof p === 'string' ? playerId(p) : playerId(p.phoneNumber || p.id, p.id))),
      );
      await plugins.onGroupUpdate({
        chatId: id,
        action,
        participants: ids.filter(Boolean),
        author: author ? await playerId(authorPn || author, author) : null,
      });
    } catch (err) {
      console.error('Error handling group update:', err);
    }
  });

  async function onMessage(msg) {
    const chat = msg.key.remoteJid;
    if (!chat || chat === 'status@broadcast' || chat.endsWith('@newsletter')) return;
    if (msg.key.fromMe && !config.allowSelf) return;
    if (config.allowedChats.length && !config.allowedChats.includes(chat)) return;

    const content = contentOf(msg.message);
    if (!content || content.protocolMessage || content.reactionMessage) return;
    let text = textOf(content).trim();
    const ctx = contextOf(content);
    const quotedContent = contentOf(ctx?.quotedMessage);
    const isGroup = chat.endsWith('@g.us');

    const userId = msg.key.fromMe
      ? jidNormalizedUser(sock.user.id)
      : isGroup
        ? await playerId(msg.key.participant, msg.key.participantAlt)
        : await playerId(chat, msg.key.remoteJidAlt);
    if (!userId) return;

    const botIds = new Set([sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j)));
    const quotedSender = ctx?.participant ? await playerId(ctx.participant) : null;
    const fromBot = ctx?.participant && botIds.has(jidNormalizedUser(ctx.participant));
    const mentions = (await Promise.all((ctx?.mentionedJid || []).map((m) => playerId(m)))).filter(Boolean);

    const fetchMedia = (m) => () => downloadMediaMessage(m, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
    const quotedMsg = quotedContent && {
      key: { remoteJid: chat, id: ctx.stanzaId, participant: ctx.participant, fromMe: Boolean(fromBot) },
      message: quotedContent,
    };
    const attachments = {
      self: mediaOf(content, fetchMedia({ ...msg, message: content })),
      quoted: quotedMsg ? mediaOf(quotedContent, fetchMedia(quotedMsg)) : null,
    };
    const send = (reply) => sock.sendMessage(chat, toWhatsApp(reply), { quoted: msg });
    const message = {
      userId,
      userName: msg.pushName || undefined,
      chatId: chat,
      isGroup,
      text,
      mentions,
      attachments,
      key: msg.key,
      fromMe: Boolean(msg.key.fromMe),
      quoted: quotedMsg ? { sender: quotedSender, text: textOf(quotedContent), key: quotedMsg.key, fromBot: Boolean(fromBot) } : null,
      typing: () => sock.sendPresenceUpdate('composing', chat).catch(() => {}),
    };

    // The plugins see every message first: quiz answers, AFK, antilink, chat counts...
    if (await bot.observe(message, send)) return;

    // Messages without a command prefix are ignored, except Tic Tac Toe moves and a few ways of talking to the AI.
    const bareMove = /^[1-9]$/.test(text);
    if (bareMove) {
      if (!bot.wantsBareMove(chat, userId, text)) return;
      text = `${config.prefixes[0]}ttt ${text}`;
    } else if (!config.prefixes.some((p) => text.toLowerCase().startsWith(p))) {
      const asAi = (question) => `${config.prefixes[0]}ai ${question}`;
      const mentionsBot = (ctx?.mentionedJid || []).some((j) => botIds.has(jidNormalizedUser(j)));
      if (!ai.enabled || !text) return;
      if (fromBot && textOf(quotedContent).startsWith(AI_MARK)) {
        text = asAi(text); // a reply to one of the AI's answers continues the conversation
      } else if (isGroup && ai.answerMentions && mentionsBot) {
        text = asAi(text.replace(/@\d+/g, '').trim());
      } else if (!isGroup && ai.chatInPrivate && !msg.key.fromMe) {
        text = asAi(text);
      } else {
        return;
      }
    }

    const now = Date.now();
    if (now - (lastCommandAt.get(userId) || 0) < SPAM_GAP_MS) return;
    lastCommandAt.set(userId, now);

    await bot.handle({ ...message, text }, send);
  }
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
