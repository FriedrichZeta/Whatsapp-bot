// Use the bot in your terminal, no WhatsApp needed. Handy for testing changes.
//   npm run play                  -> plays as "you"
//   npm run play -- --as alice    -> plays as another player
// Mention other players with @their-id, e.g. "rpg duel @alice".
// Downloads are saved to the downloads/ folder.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { config } from './config.js';
import { createBot } from './bot.js';
import { createGame } from './game/engine.js';
import { JsonStore } from './game/storage.js';
import { createDownloader } from './features/downloader.js';

const asIndex = process.argv.indexOf('--as');
const user = asIndex > -1 ? process.argv[asIndex + 1] : 'you';
const store = new JsonStore(process.env.RPG_DATA_FILE || 'data/cli-players.json');
const dl = config.downloads;
const bot = createBot({
  game: createGame({ store, prefixes: config.prefixes }),
  downloader: dl.enabled ? createDownloader({ ...dl }) : null,
  prefixes: config.prefixes,
  mediaOptions: dl,
});

async function send(reply) {
  if (reply.text) return console.log(`\n${reply.text}\n`);
  const file = reply.video || reply.audio;
  fs.mkdirSync('downloads', { recursive: true });
  const dest = path.join('downloads', path.basename(file));
  fs.copyFileSync(file, dest);
  console.log(`\n📎 ${reply.video ? (reply.asDocument ? 'Document' : 'Video') : 'Audio'} saved to ${dest}${reply.caption ? `\n${reply.caption}` : ''}\n`);
}

console.log(`Playing as "${user}". Type "rpg help" (or "!help"). Ctrl+C to quit.\n`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
let pending = Promise.resolve();
rl.prompt();
rl.on('line', (line) => {
  const mentions = (line.match(/@(\S+)/g) || []).map((m) => m.slice(1));
  pending = pending
    .then(() => bot.handle({ userId: user, userName: user, text: line.trim(), mentions }, send))
    .catch((err) => console.error(err))
    .finally(() => rl.prompt());
});
rl.on('close', () => pending.then(() => process.exit(0)));
