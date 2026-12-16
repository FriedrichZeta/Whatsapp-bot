import fs from 'node:fs';
import path from 'node:path';

/** Saves every player to one JSON file. Fine for hundreds of players. */
export class JsonStore {
  constructor(file) {
    this.file = file;
    this.players = {};
    if (fs.existsSync(file)) {
      this.players = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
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
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.players, null, 2));
    fs.renameSync(tmp, this.file); // atomic, so a crash never leaves a half-written save
  }
}

/** In-memory store for tests. */
export class MemoryStore {
  constructor() {
    this.players = {};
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
