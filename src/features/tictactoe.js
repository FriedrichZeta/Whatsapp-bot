// Tic Tac Toe: challenge a friend (optionally betting RPG coins) or play against the bot.
// While it's your turn you can just send the square number, like "5".

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const MARKS = ['❌', '⭕'];
const SQUARES = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];
const NAMES = ['ttt', 'tictactoe', 'xo', 'tic'];
const LEVELS = { easy: 'easy', normal: 'normal', medium: 'normal', hard: 'hard', impossible: 'hard' };
const BLUNDER = { easy: 1, normal: 0.35, hard: 0 }; // chance the bot plays a random move

export function winner(board) {
  for (const [a, b, c] of LINES) {
    if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every((s) => s !== null) ? 'draw' : null;
}

const free = (board) => board.map((s, i) => (s === null ? i : -1)).filter((i) => i >= 0);

// Value of the position for the player about to move: +10 win, 0 draw, -10 loss.
// Scores shrink by 1 per move, so quicker wins (and slower losses) are preferred. Cached: there are few positions.
const memo = new Map();
function negamax(board, turn) {
  const w = winner(board);
  if (w === 'draw') return 0;
  if (w !== null) return -10; // the player who just moved has won
  const key = board.map((x) => (x === null ? '-' : x)).join('') + turn;
  if (memo.has(key)) return memo.get(key);
  let best = -Infinity;
  for (const i of free(board)) {
    board[i] = turn;
    best = Math.max(best, shrink(-negamax(board, 1 - turn)));
    board[i] = null;
  }
  memo.set(key, best);
  return best;
}
const shrink = (v) => (v > 0 ? v - 1 : v < 0 ? v + 1 : 0);

/** The squares that play perfectly for `mark` (0 or 1). */
export function bestMoves(board, mark) {
  const options = free(board).map((i) => {
    const b = [...board];
    b[i] = mark;
    return { i, score: -negamax(b, 1 - mark) };
  });
  const top = Math.max(...options.map((o) => o.score));
  return options.filter((o) => o.score === top).map((o) => o.i);
}

export function renderBoard(board) {
  const cell = (i) => (board[i] === null ? SQUARES[i] : MARKS[board[i]]);
  return [0, 3, 6].map((r) => `${cell(r)} ${cell(r + 1)} ${cell(r + 2)}`).join('\n');
}

/**
 * @param {object} opts
 * @param {{get: Function, save?: Function}} [opts.store] RPG save store, for coin bets; leave out to turn bets off
 */
/** Builds the Tic Tac Toe options from config; null when it's turned off. */
export function tictactoeOptions(cfg, { store }) {
  if (!cfg?.enabled) return null;
  return {
    store: cfg.allowBets ? store : null,
    turnSeconds: cfg.turnSeconds,
    challengeSeconds: cfg.challengeSeconds,
  };
}

export function createTicTacToe({
  store = null,
  rng = Math.random,
  challengeSeconds = 120,
  turnSeconds = 300,
  // unref: a game timer alone shouldn't keep the process running.
  timers = { set: (fn, ms) => setTimeout(fn, ms).unref?.() ?? null, clear: (h) => clearTimeout(h) },
} = {}) {
  const games = new Map(); // chat id → game

  const tag = (p) => (p.bot ? '🤖 *Bot*' : `@${p.id.split('@')[0]}`);
  const mentionsOf = (game) => game.players.filter((p) => !p.bot).map((p) => p.id);
  const hero = (id) => store?.get(id) || null;
  const saveStore = () => store?.save?.();

  function helpText(x) {
    return [
      '⭕ *TIC TAC TOE*',
      `${x}ttt @friend · challenge someone · ${x}ttt @friend 100 · bet 100 RPG coins`,
      `${x}ttt bot [easy|normal|hard] · play against me`,
      `${x}ttt accept · ${x}ttt decline · ${x}ttt quit`,
      'On your turn, just send the square number (1-9).',
    ].join('\n');
  }

  function setTimer(game, seconds, fn) {
    timers.clear(game.timer);
    game.timer = timers.set(() => {
      Promise.resolve(fn()).catch((e) => console.error('Tic Tac Toe timer error:', e));
    }, seconds * 1000);
  }

  function end(game) {
    timers.clear(game.timer);
    games.delete(game.chatId);
  }

  // Bets are taken from both players when the game starts and paid out at the end.
  function refund(game) {
    if (!game.bet || !game.escrowed) return;
    for (const p of game.players) {
      const h = hero(p.id);
      if (h) h.coins += game.bet;
    }
    saveStore();
  }
  function payOut(game, winnerP) {
    if (!game.bet || !game.escrowed) return '';
    const h = hero(winnerP.id);
    if (h) h.coins += game.bet * 2;
    saveStore();
    return `\n💰 ${tag(winnerP)} wins *${game.bet * 2}* coins!`;
  }

  function status(game, prefix = '') {
    const current = game.players[game.turn];
    return [
      `${prefix}⭕ *TIC TAC TOE*${game.bet ? ` · 💰 ${game.bet} coins each` : ''}`,
      `${MARKS[0]} ${tag(game.players[0])} vs ${MARKS[1]} ${tag(game.players[1])}`,
      '',
      renderBoard(game.board),
      '',
      `${MARKS[game.turn]} ${tag(current)}'s turn. Send a number from 1 to 9.`,
    ].join('\n');
  }

  function armTurnTimer(game) {
    const moves = game.moves;
    setTimer(game, turnSeconds, () => {
      if (games.get(game.chatId) !== game || game.moves !== moves) return null;
      const slow = game.players[game.turn];
      const other = game.players[1 - game.turn];
      end(game);
      if (other.bot) return game.send({ text: `⌛ ${tag(slow)} took too long, so the game against the bot is over.`, mentions: mentionsOf(game) });
      const prize = payOut(game, other);
      return game.send({ text: `⌛ ${tag(slow)} took too long, so ${tag(other)} wins!${prize}`, mentions: mentionsOf(game) });
    });
  }

  function finishText(game, result) {
    const board = renderBoard(game.board);
    if (result === 'draw') {
      refund(game);
      return `${board}\n\n🤝 *It's a draw!*${game.bet ? ' Bets are returned.' : ''}`;
    }
    const w = game.players[result];
    if (w.bot) return `${board}\n\n🤖 *The bot wins!* Better luck next time.`;
    const vsBot = game.players.some((p) => p.bot);
    const prize = payOut(game, w);
    return `${board}\n\n🏆 ${tag(w)} *wins!*${vsBot ? ` You beat the ${game.level} bot!` : ''}${prize}`;
  }

  function botMove(game) {
    const options = rng() < BLUNDER[game.level] ? free(game.board) : bestMoves(game.board, game.turn);
    return options[Math.floor(rng() * options.length)];
  }

  // Plays a move; then lets the bot answer if it's the bot's turn. Returns the reply text.
  function play(game, square) {
    game.board[square] = game.turn;
    game.moves += 1;
    let result = winner(game.board);
    if (result === null) {
      game.turn = 1 - game.turn;
      if (game.players[game.turn].bot) {
        game.board[botMove(game)] = game.turn;
        game.moves += 1;
        result = winner(game.board);
        if (result === null) game.turn = 1 - game.turn;
      }
    }
    if (result !== null) {
      end(game);
      return finishText(game, result);
    }
    armTurnTimer(game);
    return status(game);
  }

  function startGame(game) {
    game.state = 'playing';
    if (game.bet) {
      for (const p of game.players) hero(p.id).coins -= game.bet;
      game.escrowed = true;
      saveStore();
    }
    // The bot moves first half the time.
    if (game.players[0].bot) {
      game.board[botMove(game)] = 0;
      game.moves += 1;
      game.turn = 1;
    }
    armTurnTimer(game);
    return status(game, game.players.some((p) => p.bot) ? '' : '✅ Challenge accepted!\n\n');
  }

  // ---------- commands ----------

  function vsBot(msg, words, reply) {
    const level = LEVELS[words[1]?.toLowerCase()] || 'normal';
    const me = { id: msg.userId, name: msg.userName };
    const bot = { id: 'bot', bot: true };
    const players = rng() < 0.5 ? [me, bot] : [bot, me];
    const game = { chatId: msg.chatId, players, board: Array(9).fill(null), turn: 0, moves: 0, level, bet: 0, send: reply };
    games.set(msg.chatId, game);
    const intro = level === 'hard' ? "🤖 Hard mode: I never lose. Try to get a draw!\n\n" : `🤖 Playing against the bot (${level}).\n\n`;
    return reply({ text: intro + startGame(game), mentions: [msg.userId] });
  }

  function challenge(msg, words, reply, x) {
    const foeId = msg.mentions?.find((m) => m !== msg.userId);
    if (!foeId) return reply({ text: "⭕ You can't play against yourself. Mention someone else, or play the bot." });
    if (!msg.isGroup) return reply({ text: `⭕ Challenge friends in a group. Here you can play me with \`${x}ttt bot\`.` });
    const bet = Number(words.find((w) => /^\d+$/.test(w)) || 0);
    if (bet) {
      if (!store) return reply({ text: '⭕ Betting is turned off.' });
      const me = hero(msg.userId);
      if (!me) return reply({ text: `💰 You need an RPG hero to bet. Type \`${x}start\` first.` });
      if (me.coins < bet) return reply({ text: `💰 You only have ${me.coins} coins.` });
      if (!hero(foeId)) return reply({ text: '💰 That player has no RPG hero, so they cannot bet. Challenge them without a bet.' });
    }
    const game = {
      chatId: msg.chatId,
      state: 'pending',
      players: [{ id: msg.userId, name: msg.userName }, { id: foeId }],
      board: Array(9).fill(null),
      turn: 0,
      moves: 0,
      bet,
      send: reply,
    };
    games.set(msg.chatId, game);
    setTimer(game, challengeSeconds, () => {
      if (games.get(game.chatId) !== game || game.state !== 'pending') return null;
      end(game);
      return reply({ text: `⌛ ${tag(game.players[1])} didn't answer, so the challenge is cancelled.`, mentions: mentionsOf(game) });
    });
    return reply({
      text: [
        `⭕ ${tag(game.players[0])} challenges ${tag(game.players[1])} to Tic Tac Toe!${bet ? ` 💰 Bet: *${bet}* coins each.` : ''}`,
        '',
        `${tag(game.players[1])}, reply \`${x}ttt accept\` or \`${x}ttt decline\`.`,
      ].join('\n'),
      mentions: mentionsOf(game),
    });
  }

  function accept(game, msg, reply) {
    if (game.state !== 'pending') return reply({ text: '⭕ The game has already started.' });
    if (msg.userId !== game.players[1].id) return reply({ text: `⭕ Only ${tag(game.players[1])} can accept.`, mentions: [game.players[1].id] });
    game.players[1].name = msg.userName;
    if (game.bet) {
      for (const p of game.players) {
        const h = hero(p.id);
        if (!h || h.coins < game.bet) {
          end(game);
          return reply({ text: `💰 ${tag(p)} doesn't have ${game.bet} coins anymore, so the challenge is cancelled.`, mentions: mentionsOf(game) });
        }
      }
    }
    if (rng() < 0.5) game.players.reverse(); // random first player
    game.send = reply;
    return reply({ text: startGame(game), mentions: mentionsOf(game) });
  }

  function move(game, msg, square, reply) {
    if (game.state !== 'playing') return reply({ text: '⭕ Waiting for the challenge to be accepted.' });
    const i = game.players.findIndex((p) => p.id === msg.userId);
    if (i === -1) return reply({ text: "⭕ You're not in this game." });
    if (i !== game.turn) return reply({ text: `⭕ Wait for ${tag(game.players[game.turn])}.`, mentions: mentionsOf(game) });
    if (game.board[square] !== null) return reply({ text: `⭕ Square ${square + 1} is taken. Pick an empty one.` });
    game.send = reply;
    return reply({ text: play(game, square), mentions: mentionsOf(game) });
  }

  function quit(game, msg, reply) {
    const i = game.players.findIndex((p) => p.id === msg.userId);
    if (i === -1) return reply({ text: "⭕ You're not in this game." });
    end(game);
    if (game.state === 'pending') {
      return reply({ text: i === 0 ? '⭕ Challenge cancelled.' : `⭕ ${tag(game.players[1])} declined the challenge.`, mentions: mentionsOf(game) });
    }
    const other = game.players[1 - i];
    if (other.bot) return reply({ text: '🏳️ You gave up. The bot wins!' });
    const prize = payOut(game, other);
    return reply({ text: `🏳️ ${tag(game.players[i])} gave up. ${tag(other)} wins!${prize}`, mentions: mentionsOf(game) });
  }

  async function run(name, rest, msg, send, x) {
    const reply = (r) => send(r);
    const words = rest.replace(/@\S+/g, '').trim().split(/\s+/).filter(Boolean);
    const sub = (words[0] || '').toLowerCase();
    const game = games.get(msg.chatId);

    if (/^[1-9]$/.test(sub)) {
      if (!game) return reply({ text: `⭕ No game here. Start one with \`${x}ttt bot\` or \`${x}ttt @friend\`.` });
      return move(game, msg, Number(sub) - 1, reply);
    }
    if (['accept', 'yes', 'y', 'ok'].includes(sub)) {
      if (!game) return reply({ text: '⭕ There is no challenge to accept.' });
      return accept(game, msg, reply);
    }
    if (['decline', 'no', 'n', 'quit', 'stop', 'resign', 'giveup', 'cancel', 'leave'].includes(sub)) {
      if (!game) return reply({ text: '⭕ There is no game here.' });
      return quit(game, msg, reply);
    }
    if (sub === 'help' || sub === 'rules') return reply({ text: helpText(x) });

    const wantsNew = sub === 'bot' || sub === 'ai' || msg.mentions?.length;
    if (game && wantsNew) {
      return reply({ text: `⭕ A game is already going on here. Finish it, or quit with \`${x}ttt quit\`.\n\n${game.state === 'playing' ? status(game) : ''}`.trim(), mentions: mentionsOf(game) });
    }
    if (sub === 'bot' || sub === 'ai') return vsBot(msg, words, reply);
    if (msg.mentions?.length) return challenge(msg, words, reply, x);
    if (game?.state === 'playing') return reply({ text: status(game), mentions: mentionsOf(game) });
    return reply({ text: helpText(x) });
  }

  return {
    has: (name) => NAMES.includes(name),
    run,
    helpText,
    /** Whether a bare "1"-"9" from this user in this chat should count as a move. */
    wantsMove: (chatId, userId) => {
      const g = games.get(chatId);
      return Boolean(g && g.state === 'playing' && g.players[g.turn].id === userId);
    },
    _games: games,
  };
}
