// Use the bot in your terminal, no WhatsApp needed. Handy for testing changes.
//   npm run play                  -> plays as "you"
//   npm run play -- --as alice    -> plays as another player
// Mention other players with @their-id, e.g. "rpg duel @alice".
// Attach files by starting the line with +path. The first is "sent with" the command,
// a second one is the message being "replied to":
//   +cat.jpg !sticker             -> photo with caption !sticker
//   +cat.jpg +song.mp3 !sa        -> photo with caption !sa, replying to a song
// Anything the bot sends back (videos, stickers, images) is saved to downloads/.
// You are in a group chat by default. Start a line with "dm " to message the bot privately,
// and switch player with "/as <name>" (handy for trying Werewolf on your own).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { config } from './config.js';
import { createBot } from './bot.js';
import { createGame } from './game/engine.js';
import { JsonStore } from './game/storage.js';
import { createDownloader } from './features/downloader.js';
import { findFfmpeg } from './features/ffmpeg.js';
import { clientFromConfig } from './features/ai.js';
import { werewolfOptions } from './features/werewolf-setup.js';
import { tictactoeOptions } from './features/tictactoe.js';
import { createDb } from './core/db.js';
import { createPlugins, loadPlugins } from './core/plugins.js';
import { createFakeWa } from './core/fake-wa.js';

const asIndex = process.argv.indexOf('--as');
let user = asIndex > -1 ? process.argv[asIndex + 1] : 'you';
const GROUP = 'group';
const store = new JsonStore(process.env.RPG_DATA_FILE || 'data/cli-players.json');
const dl = config.downloads;
const st = config.stickers;
// In the terminal you ("you") are the bot owner and an admin of the pretend group.
const cliConfig = { ...config, owners: [...config.owners, 'you'] };
const wa = createFakeWa();
wa.addMember(GROUP, 'you', 'admin');
const aiClient = config.ai.enabled ? clientFromConfig(config.ai) : null;
const plugins = config.plugins.enabled
  ? createPlugins({
    plugins: await loadPlugins(),
    db: createDb({ file: process.env.BOT_DATA_FILE || 'data/cli-bot-db.json' }),
    config: cliConfig,
    wa,
    sendTo: async (chatId, reply) => {
      console.log(chatId === GROUP ? '\n[group]' : `\n[to ${chatId}]`);
      await send(reply);
    },
    services: {
      ai: aiClient,
      aiModel: config.ai.model,
      ffmpeg: () => findFfmpeg(dl.ffmpegPath),
      rpgStore: store,
      fetch: globalThis.fetch,
    },
  })
  : null;
const bot = createBot({
  plugins,
  config: cliConfig,
  game: createGame({ store, prefixes: config.prefixes }),
  downloader: dl.enabled ? createDownloader({ ...dl }) : null,
  stickers: st.enabled ? { ffmpeg: () => findFfmpeg(dl.ffmpegPath), ...st } : null,
  ai: config.ai.enabled
    ? { ...config.ai, client: aiClient, ffmpeg: () => findFfmpeg(dl.ffmpegPath) }
    : null,
  werewolf: werewolfOptions(config.werewolf, {
    send: async (chatId, text) => console.log(`\n${chatId === GROUP ? '[group]' : `[private to ${chatId}]`}\n${text}\n`),
    store,
  }),
  tictactoe: tictactoeOptions(config.tictactoe, { store }),
  prefixes: config.prefixes,
  mediaOptions: dl,
});

const TYPES = {
  image: /\.(jpe?g|png|bmp)$/i,
  video: /\.(mp4|mov|mkv|webm|gif|avi)$/i,
  sticker: /\.webp$/i,
  audio: /\.(mp3|m4a|ogg|opus|wav|aac|flac)$/i,
};
function attach(file) {
  const type = Object.keys(TYPES).find((t) => TYPES[t].test(file));
  if (!type) throw new Error(`Don't know what kind of file ${file} is`);
  return { type, size: fs.statSync(file).size, download: async () => fs.readFileSync(file) };
}

let saved = 0;
/** Saves a Buffer (with the given extension) or copies a file, into downloads/. */
function save(data, ext) {
  fs.mkdirSync('downloads', { recursive: true });
  const isBuf = Buffer.isBuffer(data);
  const dest = path.join('downloads', `bot-${Date.now()}-${saved++}${isBuf ? `.${ext}` : path.extname(data)}`);
  if (isBuf) fs.writeFileSync(dest, data);
  else fs.copyFileSync(data, dest);
  return dest;
}

async function send(reply) {
  if (reply.text !== undefined && !reply.image && !reply.video) return console.log(`\n${reply.text}\n`);
  if (reply.poll) return console.log(`\n📊 ${reply.poll.name}\n${reply.poll.values.map((v) => `◯ ${v}`).join('\n')}\n`);
  if (reply.contact) return console.log(`\n👤 ${reply.contact.name}: +${reply.contact.number}\n`);
  if (reply.document) return console.log(`\n📄 File saved to ${save(reply.document, (reply.fileName || 'file.bin').split('.').pop())}\n`);
  if (reply.sticker) {
    const where = save(reply.sticker, 'webp');
    const sound = reply.sound ? ` + sound ${save(reply.sound, 'ogg')}` : '';
    return console.log(`\n🎨 Sticker saved to ${where}${sound}\n`);
  }
  if (reply.image && !Buffer.isBuffer(reply.image)) return console.log(`\n🖼️ Image: ${reply.image}\n${reply.caption || ''}\n`);
  if (reply.image) return console.log(`\n🖼️ Image saved to ${save(reply.image, 'png')}\n`);
  const file = reply.video || reply.audio;
  if (Buffer.isBuffer(file)) {
    return console.log(`\n📎 ${reply.video ? 'Video' : 'Audio'} saved to ${save(file, reply.video ? 'mp4' : reply.ptt ? 'ogg' : 'mp3')}\n`);
  }
  const kind = reply.video ? (reply.asDocument ? 'Document' : 'Video') : 'Audio';
  console.log(`\n📎 ${kind} saved to ${save(file)}${reply.caption ? `\n${reply.caption}` : ''}\n`);
}

console.log(`Playing as "${user}". Type "rpg help" (or "!help"). Ctrl+C to quit.\n`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
let pending = Promise.resolve();
rl.prompt();
rl.on('line', (line) => {
  pending = pending
    .then(async () => {
      const files = [];
      let text = line.trim();
      if (text.startsWith('/as ')) {
        user = text.slice(4).trim();
        return console.log(`(now playing as "${user}")`);
      }
      const isPrivate = text.startsWith('dm ');
      if (isPrivate) text = text.slice(3).trim();
      const chatId = isPrivate ? user : GROUP;
      if (bot.wantsBareMove(chatId, user, text)) text = `${config.prefixes[0]}ttt ${text}`;
      while (text.startsWith('+')) {
        const [token] = text.split(/\s+/);
        files.push(attach(token.slice(1)));
        text = text.slice(token.length).trim();
      }
      const mentions = (text.match(/@(\S+)/g) || []).map((m) => m.slice(1));
      for (const m of [user, ...mentions]) if (!isPrivate && !wa.group(GROUP).members.has(m)) wa.addMember(GROUP, m);
      const attachments = { self: files[0] || null, quoted: files[1] || null };
      const msg = { userId: user, userName: user, chatId, isGroup: !isPrivate, text, mentions, attachments, key: { id: String(Date.now()) } };
      if (await bot.observe(msg, send)) return;
      await bot.handle(msg, send);
    })
    .catch((err) => console.error(err.message))
    .finally(() => rl.prompt());
});
rl.on('close', () => pending.then(() => process.exit(0)));
