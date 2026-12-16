import fs from 'node:fs';
import path from 'node:path';

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file); // atomic, so a crash never leaves a half-written save
}

/**
 * Saves every player to one JSON file. Fine for hundreds of players.
 * Shared game data (guilds, market, lottery) goes in `world`, saved next to it as <name>-world.json.
 */
export class JsonStore {
  constructor(file) {
    this.file = file;
    this.worldFile = file.replace(/(\.json)?$/, '-world.json');
    this.players = readJson(file, {});
    this.world = readJson(this.worldFile, {});
  }

  get(id) {
    return this.players[id] || null;
  }

  set(player) {
    this.players[player.id] = player;
  }

  all() {
    return Object.values(this.players);
  }

  save() {
    writeJson(this.file, this.players);
    writeJson(this.worldFile, this.world);
  }
}

/** In-memory store for tests. */
export class MemoryStore {
  constructor() {
    this.players = {};
    this.world = {};
  }
  get(id) {
    return this.players[id] || null;
  }
  set(player) {
    this.players[player.id] = player;
  }
  all() {
    return Object.values(this.players);
  }
  save() {}
}
