// WhatsApp side of the bot, using Baileys. All game logic is in ./game.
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
import { createGame } from './game/engine.js';
import { JsonStore } from './game/storage.js';

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });
const game = createGame({ store: new JsonStore(config.dataFile), prefixes: config.prefixes });

// Optional: link with an 8-digit pairing code instead of a QR code.
// Set PHONE_NUMBER to the bot's number with country code, digits only (e.g. 6281234567890).
const pairingNumber = (process.env.PHONE_NUMBER || '').replace(/\D/g, '');

const lastCommandAt = new Map(); // simple anti-spam: one command per user every 1.5s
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
      try {
        await onMessage(msg);
      } catch (err) {
        console.error('Error handling message:', err);
      }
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

    const reply = game.handle({
      userId,
      userName: msg.pushName || undefined,
      text,
      mentions: mentions.filter(Boolean),
    });
    if (!reply) return;
    lastCommandAt.set(userId, now);

    await sock.sendMessage(chat, { text: reply.text }, { quoted: msg });
  }
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
