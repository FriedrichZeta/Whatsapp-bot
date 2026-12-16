// Bot-wide data that isn't part of the RPG: users (limits, premium, bans, AFK...), groups (welcome,
// antilink, warns...) and global settings. Saved as one JSON file.
import fs from 'node:fs';
import path from 'node:path';

const DAY = 24 * 60 * 60 * 1000;
export const dayOf = (t) => Math.floor(t / DAY);

export function newUser(id) {
  return {
    id,
    name: '',
    registered: false,
    age: 0,
    regTime: 0,
    banned: false,
    banReason: '',
    premiumUntil: 0, // ms timestamp; 0 = not premium
    limit: { day: 0, used: 0 },
    bonusLimit: 0, // extra limit given by the owner, used after the daily one
    afk: null, // { since, reason }
    commands: 0,
    lastSeen: 0,
    data: {}, // free space for plugins: data.<plugin> = {...}
  };
}

export function newGroup(id) {
  return {
    id,
    welcome: false,
    welcomeText: '',
    goodbye: false,
    goodbyeText: '',
    antilink: false,
    antilinkKick: false,
    muted: false, // only admins can use the bot
    disabled: [], // command names turned off in this group
    warns: {}, // userId -> count
    maxWarns: 3,
    chats: {}, // userId -> message count
    data: {}, // free space for plugins
  };
}

const SETTINGS = () => ({
  self: false, // only owners can use the bot
  disabled: [], // commands turned off everywhere
  redeemCodes: {},
  data: {},
});

/** Fills in fields added in newer versions. */
function fill(obj, defaults) {
  for (const [k, v] of Object.entries(defaults)) if (obj[k] === undefined) obj[k] = v;
  return obj;
}

/**
 * @param {object} [opts]
 * @param {string} [opts.file] JSON file to keep the data in; leave out to keep it in memory only (tests)
 * @param {number} [opts.saveDelayMs] writes are batched; this is how long to wait
 */
export function createDb({ file, saveDelayMs = 2000 } = {}) {
  let data = { users: {}, groups: {}, settings: SETTINGS() };
  if (file && fs.existsSync(file)) {
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      console.error(`⚠️ Couldn't read ${file} (${err.message}). Starting with empty bot data.`);
    }
  }
  data.users ||= {};
  data.groups ||= {};
  fill((data.settings ||= {}), SETTINGS());

  let timer = null;
  function writeNow() {
    timer = null;
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
  }

  return {
    /** The user's record, created on first use. */
    user(id) {
      return fill((data.users[id] ||= newUser(id)), newUser(id));
    },
    /** The user's record or null, without creating it. */
    findUser: (id) => (data.users[id] ? fill(data.users[id], newUser(id)) : null),
    group(id) {
      return fill((data.groups[id] ||= newGroup(id)), newGroup(id));
    },
    users: () => Object.values(data.users),
    groups: () => Object.values(data.groups),
    get settings() {
      return data.settings;
    },
    /** Saves soon (batched). */
    save() {
      if (!file || timer) return;
      timer = setTimeout(writeNow, saveDelayMs);
      timer.unref?.();
    },
    /** Saves right away (on shutdown, or for a backup). */
    flush() {
      if (timer) clearTimeout(timer);
      writeNow();
    },
    /** The whole data as JSON (for !backup). */
    dump: () => JSON.stringify(data, null, 2),
  };
}
