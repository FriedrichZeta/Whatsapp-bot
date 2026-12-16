// Werewolf: a social deduction party game for WhatsApp groups.
// The group is the village. Roles and night actions happen in private chats with the bot.

export const ROLES = {
  werewolf: {
    name: 'Werewolf', emoji: '🐺', team: 'wolves',
    goal: 'Kill the villagers without getting caught.',
    how: 'Each night, send me `!kill <number>` here to choose who the werewolves attack.',
  },
  seer: {
    name: 'Seer', emoji: '🔮', team: 'village',
    goal: 'Help the village find the werewolves.',
    how: "Each night, send me `!see <number>` here to learn if that player is a werewolf.",
  },
  doctor: {
    name: 'Doctor', emoji: '💉', team: 'village',
    goal: 'Keep the villagers alive.',
    how: 'Each night, send me `!save <number>` here to protect someone. You can save yourself, but not the same person two nights in a row.',
  },
  villager: {
    name: 'Villager', emoji: '👨‍🌾', team: 'village',
    goal: 'Find the werewolves and vote them out during the day.',
    how: 'You have no night power. Talk, find clues, and vote wisely!',
  },
};

const COMMANDS = ['ww', 'vote', 'kill', 'see', 'save'];
const ALIASES = { werewolf: 'ww', wolf: 'ww' };
const SUBCOMMANDS = {
  new: 'new', create: 'new', open: 'new', play: 'new',
  join: 'join', leave: 'leave', start: 'start',
  stop: 'stop', end: 'stop', cancel: 'stop',
  players: 'players', list: 'players', status: 'players',
  help: 'help', rules: 'help',
};

export const wolvesFor = (n) => (n >= 11 ? 3 : n >= 7 ? 2 : 1);
const roleLabel = (role) => `${ROLES[role].emoji} ${ROLES[role].name}`;

/**
 * @param {object} opts
 * @param {(chatId: string, text: string) => Promise<void>} opts.send sends a message to any chat (group or private)
 * @param {(winnerIds: string[]) => void} [opts.onWin] called when a game ends, e.g. to give RPG rewards
 * @param {string} [opts.rewardText] shown to winners, e.g. "+100 RPG coins"
 */
export function createWerewolf({
  send,
  onWin = () => {},
  rewardText = '',
  nightSeconds = 60,
  daySeconds = 120,
  minPlayers = 5,
  maxPlayers = 16,
  lobbyMinutes = 10,
  rng = Math.random,
  timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) },
}) {
  minPlayers = Math.max(3, minPlayers || 5); // a wolf, a seer and a doctor at the very least
  const games = new Map(); // group chat id → game
  const playerGame = new Map(); // user id → group chat id

  const resolve = (name) => (COMMANDS.includes(name) ? name : ALIASES[name]) || null;
  const say = (game, text) => send(game.chatId, text).catch((e) => console.error('Werewolf send failed:', e?.message));
  const dm = (player, text) => send(player.id, text).catch((e) => console.error('Werewolf DM failed:', e?.message));
  const alive = (game) => game.players.filter((p) => p.alive);
  const numberOf = (game, p) => game.players.indexOf(p) + 1;
  const byNumber = (game, n) => game.players[Number(n) - 1] || null;

  function schedule(game, key, seconds, fn) {
    timers.clear(game.timers[key]);
    game.timers[key] = timers.set(() => {
      Promise.resolve(fn()).catch((e) => console.error('Werewolf timer error:', e));
    }, seconds * 1000);
  }
  function clearTimers(game) {
    for (const h of Object.values(game.timers)) timers.clear(h);
    game.timers = {};
  }

  function playerList(game, { showDead = true } = {}) {
    return game.players
      .map((p, i) => {
        if (p.alive) return `${i + 1}. ${p.name}`;
        return showDead ? `${i + 1}. 💀 ~${p.name}~ (${roleLabel(p.role)})` : null;
      })
      .filter(Boolean)
      .join('\n');
  }

  function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function helpText(x) {
    return [
      '🐺 *WEREWOLF* (group game, 5+ players)',
      `${x}ww new · open a game · ${x}ww join · ${x}ww start`,
      `${x}ww players · ${x}ww leave · ${x}ww stop · ${x}ww rules`,
      `Day: ${x}vote <number> or ${x}vote skip`,
      `Night (in private chat with me): ${x}kill · ${x}see · ${x}save <number>`,
    ].join('\n');
  }

  function rulesText(x) {
    return [
      '🐺 *HOW TO PLAY WEREWOLF*',
      '',
      'Some players are secretly werewolves. Everyone else is the village.',
      '',
      `🌙 *Night* (${nightSeconds}s): the werewolves pick someone to kill. The 🔮 Seer checks one player, and the 💉 Doctor protects one. All of this happens in private chat with me.`,
      `☀️ *Day* (${daySeconds}s): the village discusses and votes. Whoever gets the most votes is out. A tie means nobody is out.`,
      '',
      '🏆 The village wins when every werewolf is gone. The werewolves win when they equal or outnumber the villagers.',
      '',
      `Start with \`${x}ww new\`. You need at least ${minPlayers} players.`,
      "Tip: everyone should message me privately once first, so my messages don't land in spam.",
    ].join('\n');
  }

  // ---------- lobby ----------

  function newGame(msg, reply, x) {
    if (games.has(msg.chatId)) return reply(`🐺 A game is already running here. Join with \`${x}ww join\`.`);
    if (playerGame.has(msg.userId)) return reply('🐺 You are already in a Werewolf game in another group.');
    const game = {
      chatId: msg.chatId,
      host: msg.userId,
      phase: 'lobby',
      round: 0,
      players: [],
      timers: {},
      lastSaved: null,
    };
    games.set(msg.chatId, game);
    addPlayer(game, msg);
    schedule(game, 'lobby', lobbyMinutes * 60, () => {
      if (game.phase !== 'lobby') return;
      finish(game);
      return say(game, `🐺 Nobody started the Werewolf game, so I closed it. Open a new one with \`${x}ww new\`.`);
    });
    return reply([
      `🐺 *${msg.userName || 'Someone'}* opened a Werewolf game!`,
      '',
      `Join with \`${x}ww join\`. ${minPlayers}-${maxPlayers} players.`,
      `The host starts it with \`${x}ww start\`. New to the game? \`${x}ww rules\``,
    ].join('\n'));
  }

  function addPlayer(game, msg) {
    game.players.push({ id: msg.userId, name: (msg.userName || `Player ${game.players.length + 1}`).slice(0, 25), role: null, alive: true });
    playerGame.set(msg.userId, game.chatId);
  }

  function join(game, msg, reply, x) {
    if (game.phase !== 'lobby') return reply('🐺 This game has already started. Wait for the next one!');
    if (game.players.some((p) => p.id === msg.userId)) return reply("🐺 You're already in.");
    if (playerGame.has(msg.userId)) return reply('🐺 You are already in a Werewolf game in another group.');
    if (game.players.length >= maxPlayers) return reply(`🐺 The game is full (${maxPlayers} players).`);
    addPlayer(game, msg);
    const n = game.players.length;
    const more = n < minPlayers ? `Need ${minPlayers - n} more to start.` : `Ready! The host can \`${x}ww start\`.`;
    return reply(`🐺 *${msg.userName || 'A player'}* joined (${n} players). ${more}`);
  }

  function leave(game, msg, reply) {
    if (game.phase !== 'lobby') return reply("🐺 You can't leave a game in progress.");
    const i = game.players.findIndex((p) => p.id === msg.userId);
    if (i === -1) return reply("🐺 You're not in this game.");
    game.players.splice(i, 1);
    playerGame.delete(msg.userId);
    if (!game.players.length) {
      finish(game);
      return reply('🐺 Everyone left, so the game is closed.');
    }
    if (game.host === msg.userId) game.host = game.players[0].id;
    return reply(`🐺 *${msg.userName || 'A player'}* left (${game.players.length} players).`);
  }

  async function start(game, msg, reply, x) {
    if (game.phase !== 'lobby') return reply('🐺 The game has already started.');
    if (msg.userId !== game.host) {
      const host = game.players.find((p) => p.id === game.host);
      return reply(`🐺 Only the host (${host?.name}) can start the game.`);
    }
    if (game.players.length < minPlayers) {
      return reply(`🐺 Need at least ${minPlayers} players (now ${game.players.length}). Invite friends to \`${x}ww join\`!`);
    }

    const n = game.players.length;
    const wolves = wolvesFor(n);
    const roles = [...Array(wolves).fill('werewolf'), 'seer', 'doctor', ...Array(n - wolves - 2).fill('villager')];
    shuffle(roles).forEach((role, i) => {
      game.players[i].role = role;
    });
    timers.clear(game.timers.lobby);

    await say(game, [
      `🐺 *The game begins!* ${n} players: ${wolves} ${wolves > 1 ? 'werewolves' : 'werewolf'}, 1 seer, 1 doctor and ${n - wolves - 2} villagers.`,
      '',
      "📩 I've sent everyone their secret role in a private message. Don't show it to anyone!",
      "If you didn't get one, check your message requests.",
    ].join('\n'));

    const wolfNames = game.players.filter((p) => p.role === 'werewolf').map((p) => p.name);
    for (const p of game.players) {
      const r = ROLES[p.role];
      const partners = p.role === 'werewolf' && wolves > 1
        ? `\n\n🐺 Your fellow werewolves: *${wolfNames.filter((w) => w !== p.name).join(', ')}*`
        : '';
      await dm(p, `${r.emoji} You are the *${r.name}*.\n\n${r.goal}\n${r.how}${partners}`);
    }
    return beginNight(game);
  }

  // ---------- night ----------

  async function beginNight(game) {
    game.phase = 'night';
    game.round += 1;
    game.wolfVotes = new Map();
    game.seerChecked = false;
    game.saved = null;
    clearTimers(game);

    await say(game, `🌙 *Night ${game.round}.* The village sleeps... Werewolves, Seer and Doctor: check your private chat with me. (${nightSeconds}s)`);
    const list = playerList(game, { showDead: false });
    for (const p of alive(game)) {
      if (p.role === 'werewolf') await dm(p, `🌙 *Night ${game.round}.* Who do you attack? Send \`!kill <number>\`:\n\n${list}`);
      if (p.role === 'seer') await dm(p, `🌙 *Night ${game.round}.* Whose role do you check? Send \`!see <number>\`:\n\n${list}`);
      if (p.role === 'doctor') {
        const not = game.lastSaved ? `\n(Not ${game.lastSaved.name} again tonight.)` : '';
        await dm(p, `🌙 *Night ${game.round}.* Who do you protect? Send \`!save <number>\`:${not}\n\n${list}`);
      }
    }
    const round = game.round;
    schedule(game, 'phase', nightSeconds, () => game.phase === 'night' && game.round === round && endNight(game));
  }

  function nightDone(game) {
    const living = alive(game);
    const wolvesDone = living.filter((p) => p.role === 'werewolf').every((p) => game.wolfVotes.has(p.id));
    const seerDone = !living.some((p) => p.role === 'seer') || game.seerChecked;
    const doctorDone = !living.some((p) => p.role === 'doctor') || game.saved;
    return wolvesDone && seerDone && doctorDone;
  }

  async function nightAction(kind, msg, rest, reply) {
    const chatId = playerGame.get(msg.userId);
    const game = chatId && games.get(chatId);
    if (!game || game.phase === 'lobby' || game.phase === 'over') return reply("🐺 You're not in a running Werewolf game.");
    if (msg.isGroup) return reply('🤫 Send that to me in a *private chat*, so nobody sees it!');
    const me = game.players.find((p) => p.id === msg.userId);
    if (!me.alive) return reply('💀 You are dead. You can watch, but not act.');
    if (game.phase !== 'night') return reply('☀️ It is daytime. Night actions happen at night.');
    const needed = { kill: 'werewolf', see: 'seer', save: 'doctor' }[kind];
    if (me.role !== needed) return reply(`🙅 Only the ${ROLES[needed].name} can do that.`);
    const target = byNumber(game, rest.trim().split(/\s+/)[0]);
    if (!target || !target.alive) return reply(`❓ Send a number from the list of living players, like \`!${kind} 2\`.`);

    if (kind === 'kill') {
      if (target.role === 'werewolf') return reply("🐺 You can't attack another werewolf.");
      game.wolfVotes.set(me.id, target);
      await reply(`🐺 You chose to attack *${target.name}*.`);
      for (const w of alive(game)) {
        if (w.role === 'werewolf' && w !== me) await dm(w, `🐺 *${me.name}* wants to attack *${target.name}* (#${numberOf(game, target)}).`);
      }
    } else if (kind === 'see') {
      if (game.seerChecked) return reply('🔮 You already used your vision tonight.');
      if (target === me) return reply('🔮 You already know your own role!');
      game.seerChecked = true;
      await reply(target.role === 'werewolf'
        ? `🔮 Your vision is clear: *${target.name}* is a 🐺 *WEREWOLF*!`
        : `🔮 *${target.name}* is *not* a werewolf.`);
    } else {
      if (game.lastSaved && target === game.lastSaved) return reply(`💉 You protected ${target.name} last night. Choose someone else.`);
      game.saved = target;
      await reply(`💉 You will protect *${target.name}* tonight.`);
    }
    if (nightDone(game)) return endNight(game);
  }

  function wolfTarget(game) {
    const counts = new Map();
    for (const t of game.wolfVotes.values()) counts.set(t, (counts.get(t) || 0) + 1);
    if (!counts.size) return null;
    const top = Math.max(...counts.values());
    const tied = [...counts.keys()].filter((t) => counts.get(t) === top);
    return tied[Math.floor(rng() * tied.length)];
  }

  async function endNight(game) {
    if (game.phase !== 'night') return;
    game.phase = 'resolving';
    clearTimers(game);
    const target = wolfTarget(game);
    game.lastSaved = game.saved;
    let text;
    if (target && target !== game.saved) {
      target.alive = false;
      text = `☀️ *Morning comes.* *${target.name}* was found dead, killed by the werewolves. 😱\nThey were a ${roleLabel(target.role)}.`;
    } else if (target) {
      text = '☀️ *Morning comes.* The werewolves attacked, but the Doctor saved their victim! Nobody died. 💉';
    } else {
      text = '☀️ *Morning comes.* A quiet night... nobody died.';
    }
    await say(game, text);
    if (await checkWin(game)) return;
    return beginDay(game);
  }

  // ---------- day ----------

  async function beginDay(game) {
    game.phase = 'day';
    game.votes = new Map();
    clearTimers(game);
    await say(game, [
      `☀️ *Day ${game.round}.* Discuss who might be a werewolf, then vote!`,
      `Send \`!vote <number>\` or \`!vote skip\`. (${daySeconds}s)`,
      '',
      playerList(game),
    ].join('\n'));
    const round = game.round;
    schedule(game, 'phase', daySeconds, () => game.phase === 'day' && game.round === round && endDay(game));
    if (daySeconds > 40) {
      schedule(game, 'warn', daySeconds - 30, () => game.phase === 'day' && game.round === round
        && say(game, `⏳ 30 seconds left to vote! ${game.votes.size}/${alive(game).length} have voted.`));
    }
  }

  function tally(game) {
    const counts = new Map();
    for (const t of game.votes.values()) counts.set(t, (counts.get(t) || 0) + 1);
    return counts;
  }

  async function vote(msg, rest, reply) {
    const game = games.get(msg.chatId);
    if (!game || game.phase !== 'day') return reply('🗳️ There is no Werewolf vote happening here right now.');
    const me = game.players.find((p) => p.id === msg.userId);
    if (!me) return reply("🗳️ You're not playing in this game.");
    if (!me.alive) return reply("💀 The dead can't vote.");
    const arg = rest.trim().split(/\s+/)[0]?.toLowerCase();
    let choice;
    if (arg === 'skip' || arg === '0') {
      choice = 'skip';
    } else {
      choice = byNumber(game, arg);
      if (!choice || !choice.alive) return reply('❓ Vote with a number from the list, like `!vote 3`, or `!vote skip`.');
    }
    game.votes.set(me.id, choice);
    const counts = tally(game);
    const label = choice === 'skip' ? '⏭️ skip' : `*${choice.name}*`;
    await reply(`🗳️ *${me.name}* votes for ${label} (${counts.get(choice)} vote${counts.get(choice) > 1 ? 's' : ''}). ${game.votes.size}/${alive(game).length} voted.`);
    if (game.votes.size >= alive(game).length) return endDay(game);
  }

  async function endDay(game) {
    if (game.phase !== 'day') return;
    game.phase = 'resolving';
    clearTimers(game);
    const counts = tally(game);
    let out = null;
    if (counts.size) {
      const top = Math.max(...counts.values());
      const tied = [...counts.keys()].filter((k) => counts.get(k) === top);
      if (tied.length === 1 && tied[0] !== 'skip') out = tied[0];
    }
    if (out) {
      out.alive = false;
      await say(game, `⚖️ The village has decided: *${out.name}* is out! They were a ${roleLabel(out.role)}.`);
    } else {
      await say(game, `⚖️ ${counts.size ? 'No clear decision' : 'Nobody voted'}, so nobody is out today.`);
    }
    if (await checkWin(game)) return;
    return beginNight(game);
  }

  // ---------- end ----------

  async function checkWin(game) {
    const living = alive(game);
    const wolves = living.filter((p) => p.role === 'werewolf').length;
    const others = living.length - wolves;
    if (wolves === 0) return endGame(game, 'village');
    if (wolves >= others) return endGame(game, 'wolves');
    return false;
  }

  async function endGame(game, team) {
    game.phase = 'over';
    clearTimers(game);
    const winners = game.players.filter((p) => ROLES[p.role].team === team);
    const roles = game.players.map((p, i) => `${i + 1}. ${p.alive ? '' : '💀 '}${p.name}: ${roleLabel(p.role)}`).join('\n');
    await say(game, [
      team === 'village' ? '🎉 *THE VILLAGE WINS!* Every werewolf has been found.' : '🐺 *THE WEREWOLVES WIN!* The village has fallen.',
      '',
      '*Roles:*',
      roles,
      '',
      `🏆 Winners: ${winners.map((p) => p.name).join(', ')}${rewardText ? ` (${rewardText} each)` : ''}`,
      'Play again with `!ww new`',
    ].join('\n'));
    try {
      onWin(winners.map((p) => p.id));
    } catch (e) {
      console.error('Werewolf reward failed:', e);
    }
    finish(game);
    return true;
  }

  function finish(game) {
    clearTimers(game);
    game.phase = 'over';
    for (const p of game.players) playerGame.delete(p.id);
    games.delete(game.chatId);
  }

  // ---------- entry point ----------

  async function run(name, rest, msg, send, prefix) {
    const reply = (text) => send({ text });
    const cmd = resolve(name);
    if (cmd === 'kill' || cmd === 'see' || cmd === 'save') return nightAction(cmd, msg, rest, reply);
    if (cmd === 'vote') {
      if (!msg.isGroup) return reply('🗳️ Vote in the group, so everyone can see.');
      return vote(msg, rest, reply);
    }

    const [subWord = '', ...more] = rest.trim().split(/\s+/);
    const sub = SUBCOMMANDS[subWord.toLowerCase()] || (subWord ? null : 'players');
    // "!ww kill 3" etc. also work, for people who type it that way.
    if (['kill', 'see', 'save'].includes(subWord.toLowerCase())) return nightAction(subWord.toLowerCase(), msg, more.join(' '), reply);
    if (subWord.toLowerCase() === 'vote') return run('vote', more.join(' '), msg, send, prefix);
    if (sub === 'help' || !sub) return reply(`${rulesText(prefix)}\n\n${helpText(prefix)}`);
    if (!msg.isGroup) return reply('🐺 Werewolf is played in a group. Add me to a group and type `!ww new` there.');

    const game = games.get(msg.chatId);
    if (sub === 'new') return newGame(msg, reply, prefix);
    if (!game) return reply(`🐺 No Werewolf game here. Open one with \`${prefix}ww new\`!`);
    if (sub === 'join') return join(game, msg, reply, prefix);
    if (sub === 'leave') return leave(game, msg, reply);
    if (sub === 'start') return start(game, msg, reply, prefix);
    if (sub === 'stop') {
      if (msg.userId !== game.host) return reply('🐺 Only the host can stop the game.');
      finish(game);
      return reply('🐺 The Werewolf game was stopped.');
    }
    // players / status
    const phase = { lobby: '🕐 Waiting for players', night: `🌙 Night ${game.round}`, day: `☀️ Day ${game.round}` }[game.phase] || '';
    return reply(`🐺 *Werewolf* · ${phase}\n\n${playerList(game)}`);
  }

  return { has: (name) => Boolean(resolve(name)), run, helpText, _games: games };
}
