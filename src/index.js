// WhatsApp side of the bot, using Baileys. Commands are handled in ./bot.js.
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  getContentType,
  jidNormalizedUser,
  useMultiFileAuthState,
} from 'baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { config } from './config.js';
import { createBot } from './bot.js';
import { createGame } from './game/engine.js';
import { JsonStore } from './game/storage.js';
import { createDownloader } from './features/downloader.js';

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });
const game = createGame({ store: new JsonStore(config.dataFile), prefixes: config.prefixes });

const dl = config.downloads;
const downloader = dl.enabled
  ? createDownloader({ maxMB: dl.maxMB, cookiesFile: dl.cookiesFile, ytDlpPath: dl.ytDlpPath, ffmpegPath: dl.ffmpegPath })
  : null;
const bot = createBot({
  game,
  downloader,
  prefixes: config.prefixes,
  mediaOptions: { maxVideoMB: dl.maxVideoMB, maxConcurrent: dl.maxConcurrent, maxSongMinutes: dl.maxSongMinutes },
});
downloader?.prepare().catch((err) => console.error(`⚠️ Downloader not ready: ${err.message}`));

// Optional: link with an 8-digit pairing code instead of a QR code (set in config.js or PHONE_NUMBER).
const pairingNumber = String(config.pairingNumber || '').replace(/\D/g, '');

const lastCommandAt = new Map(); // simple anti-spam: one command per user every 1.5s
const MIME_VIDEO = 'video/mp4';

/** Turns a reply from bot.js into a Baileys message. */
function toWhatsApp(reply) {
  if (reply.text) return { text: reply.text };
  if (reply.audio) return { audio: { url: reply.audio }, mimetype: reply.mimetype };
  if (reply.video && reply.asDocument) {
    return { document: { url: reply.video }, mimetype: MIME_VIDEO, fileName: reply.fileName, caption: reply.caption };
  }
  if (reply.video) return { video: { url: reply.video }, mimetype: MIME_VIDEO, caption: reply.caption };
  throw new Error(`unknown reply ${JSON.stringify(reply)}`);
}
const SPAM_GAP_MS = 1500;

function textOf(message) {
  if (!message) return '';
  const type = getContentType(message);
  const m = message[type];
  if (type === 'conversation') return message.conversation || '';
  return m?.text || m?.caption || '';
}

function mentionsOf(message) {
  if (!message) return [];
  const m = message[getContentType(message)];
  return m?.contextInfo?.mentionedJid || [];
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(config.authFolder);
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

  sock.ev.on('creds.update', saveCreds);

  let pairingRequested = false;
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (pairingNumber && !pairingRequested) {
        pairingRequested = true;
        const code = await sock.requestPairingCode(pairingNumber);
        console.log(`\n🔑 Pairing code: ${code}`);
        console.log('On your phone: WhatsApp → Linked devices → Link a device → Link with phone number instead.\n');
      } else if (!pairingNumber) {
        console.log('\n📱 Scan this QR code: WhatsApp → Linked devices → Link a device\n');
        qrcode.generate(qr, { small: true });
      }
    }
    if (connection === 'open') {
      console.log(`✅ Connected as ${sock.user?.id}. The RPG bot is running.`);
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
    if (jid && jid.endsWith('@lid')) {
      try {
        const pn = await sock.signalRepository.lidMapping.getPNForLID(jid);
        if (pn) return jidNormalizedUser(pn);
      } catch {
        // No mapping known yet; use the LID as-is.
      }
    }
    return jid ? jidNormalizedUser(jid) : null;
  }

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      // Not awaited: a slow download must not hold up everyone else's commands.
      onMessage(msg).catch((err) => console.error('Error handling message:', err));
    }
  });

  async function onMessage(msg) {
    const chat = msg.key.remoteJid;
    if (!chat || chat === 'status@broadcast' || chat.endsWith('@newsletter')) return;
    if (msg.key.fromMe && !config.allowSelf) return;
    if (config.allowedChats.length && !config.allowedChats.includes(chat)) return;

    const text = textOf(msg.message).trim();
    // Only look at messages that start with a command prefix; normal chat is ignored.
    if (!config.prefixes.some((p) => text.toLowerCase().startsWith(p))) return;

    const isGroup = chat.endsWith('@g.us');
    const userId = msg.key.fromMe
      ? jidNormalizedUser(sock.user.id)
      : isGroup
        ? await playerId(msg.key.participant, msg.key.participantAlt)
        : await playerId(chat, msg.key.remoteJidAlt);
    if (!userId) return;

    const mentions = await Promise.all(mentionsOf(msg.message).map((m) => playerId(m)));

    const now = Date.now();
    if (now - (lastCommandAt.get(userId) || 0) < SPAM_GAP_MS) return;
    lastCommandAt.set(userId, now);

    const send = (reply) => sock.sendMessage(chat, toWhatsApp(reply), { quoted: msg });
    await bot.handle({ userId, userName: msg.pushName || undefined, text, mentions: mentions.filter(Boolean) }, send);
  }
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
