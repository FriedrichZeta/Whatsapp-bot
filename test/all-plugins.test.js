// Loads every real plugin together with all built-in features, like the real bot does.
// Fails if two commands share a name, or a command is missing its description.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPlugins, createPlugins } from '../src/core/plugins.js';
import { createDb } from '../src/core/db.js';
import { createBot } from '../src/bot.js';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';

const PREFIXES = ['rpg ', '!'];

test('all plugins load together with the built-in features, with no name clashes', async () => {
  const plugins = createPlugins({ plugins: await loadPlugins(), db: createDb(), config: { prefixes: PREFIXES } });
  const store = new MemoryStore();
  assert.doesNotThrow(() =>
    createBot({
      game: createGame({ store, prefixes: PREFIXES }),
      downloader: { download: async () => ({}) },
      stickers: { ffmpeg: async () => null },
      ai: { client: null },
      werewolf: { send: async () => {} },
      tictactoe: { store },
      plugins,
      prefixes: PREFIXES,
    }),
  );
  for (const c of plugins.commandList()) {
    assert.ok(c.desc, `!${c.name} has no description`);
    assert.ok(c.category, `!${c.name} has no category`);
  }
  assert.ok(plugins.commandList().length > 50);
});
