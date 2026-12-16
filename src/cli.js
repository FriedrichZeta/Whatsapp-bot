// Play the game in your terminal, no WhatsApp needed. Handy for testing changes.
//   npm run play                  -> plays as "you"
//   npm run play -- --as alice    -> plays as another player
// Mention other players with @their-id, e.g. "rpg duel @alice".
import readline from 'node:readline';
import { config } from './config.js';
import { createGame } from './game/engine.js';
import { JsonStore } from './game/storage.js';

const asIndex = process.argv.indexOf('--as');
const user = asIndex > -1 ? process.argv[asIndex + 1] : 'you';
const store = new JsonStore(process.env.RPG_DATA_FILE || 'data/cli-players.json');
const game = createGame({ store, prefixes: config.prefixes });

console.log(`Playing as "${user}". Type "rpg help" (or "!help"). Ctrl+C to quit.\n`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
rl.prompt();
rl.on('line', (line) => {
  const mentions = (line.match(/@(\S+)/g) || []).map((m) => m.slice(1));
  const reply = game.handle({ userId: user, userName: user, text: line.trim(), mentions });
  if (reply) console.log(`\n${reply.text}\n`);
  rl.prompt();
});
