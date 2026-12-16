// Routes each command to the right feature: downloads, AI, stickers, party games or the RPG game.
import { createMediaCommands } from './features/media.js';
import { createStickerCommands } from './features/stickers.js';
import { createAiChat } from './features/ai.js';
import { createWerewolf } from './features/werewolf.js';
import { createTicTacToe } from './features/tictactoe.js';
import { createMenu } from './core/menu.js';

const HELP = new Set(['help', 'h', 'commands', 'menu']);

export function parseCommand(text, prefixes) {
  if (!text) return null;
  const prefix = prefixes.find((p) => text.toLowerCase().startsWith(p));
  if (!prefix) return null;
  const body = text.slice(prefix.length).trim();
  const match = body.match(/^(\S+)\s*([\s\S]*)$/);
  if (!match) return null;
  return { prefix, name: match[1].toLowerCase(), rest: match[2] };
}

/**
 * @param {object} opts
 * @param {{handle: Function}} opts.game
 * @param {{download: Function}} [opts.downloader] leave out to turn downloads off
 * @param {{ffmpeg: () => Promise<string|null>, packName?: string}} [opts.stickers] leave out to turn stickers off
 * @param {object} [opts.ai] options for createAiChat; leave out to turn AI chat off
 * @param {object} [opts.werewolf] options for createWerewolf (needs a `send` function); leave out to turn it off
 * @param {object} [opts.tictactoe] options for createTicTacToe; leave out to turn it off
 * @param {ReturnType<import('./core/plugins.js').createPlugins>} [opts.plugins] commands from src/plugins; leave out for none
 * @param {string[]} opts.prefixes
 */
export function createBot({ game, downloader, stickers, ai, werewolf, tictactoe, plugins, prefixes, mediaOptions = {}, config = {} }) {
  const media = downloader ? createMediaCommands({ downloader, ...mediaOptions }) : null;
  const stickerCmds = stickers ? createStickerCommands(stickers) : null;
  const aiChat = ai ? createAiChat(ai) : null;
  const wolf = werewolf ? createWerewolf(werewolf) : null;
  const ttt = tictactoe ? createTicTacToe(tictactoe) : null;
  const builtIns = [media, aiChat, wolf, ttt, stickerCmds, game].filter(Boolean);

  // Plugin command names must not clash with the built-in features (or each other: checked when loading).
  if (plugins) {
    const clashes = plugins.names().filter((n) => HELP.has(n) || builtIns.some((f) => f.has?.(n)));
    if (clashes.length) throw new Error(`Plugin commands clash with built-in ones: ${clashes.join(', ')}`);
  }
  const menu = plugins
    ? createMenu({
      plugins,
      config,
      extras: [
        { category: 'rpg', text: (x) => `The adventure game has its own guide: \`rpg help\` (or \`${x}rpg\`). Start with \`${x}start\`.` },
        media && { category: 'download', text: (x) => media.helpText(x) },
        stickerCmds && { category: 'sticker', text: (x) => stickerCmds.helpText(x) },
        aiChat && { category: 'ai', text: (x) => aiChat.helpText(x) },
        ttt && { category: 'game', text: (x) => ttt.helpText(x) },
        wolf && { category: 'game', text: (x) => wolf.helpText(x) },
      ].filter(Boolean),
    })
    : null;

  /**
   * Shows a message to the plugins first (quiz answers, AFK, antilink, chat counts...). Call it for every
   * message, commands or not, before handle(). Returns true if a plugin took the message.
   */
  async function observe(msg, send) {
    if (!plugins) return false;
    const cmd = parseCommand(msg.text, prefixes);
    return plugins.onMessage(msg, send, { isCommand: Boolean(cmd), command: cmd?.name || null });
  }

  /**
   * @param {{userId, userName, chatId?, isGroup?, text, mentions, attachments?, typing?}} msg
   * @param {(reply: object) => Promise<void>} send
   * @returns {Promise<boolean>} whether the message was a command
   */
  async function handle(msg, send) {
    const cmd = parseCommand(msg.text, prefixes);
    if (!cmd) return false;

    if (plugins) {
      const gate = await plugins.gate(msg, cmd.name);
      if (!gate.ok) {
        if (gate.reply) await send({ text: gate.reply });
        return true;
      }
      // !menu / !help show the bot's menu; "rpg help" and "!rpg" still show the RPG guide.
      if (HELP.has(cmd.name) && cmd.prefix.trim() !== 'rpg') {
        await send({ text: menu.render(plugins.contextFor(msg, send), cmd.rest, cmd.prefix) });
        return true;
      }
      if (cmd.name === 'rpg' && !cmd.rest.trim()) msg = { ...msg, text: `${cmd.prefix}help` };
    }
    const charge = (when) => {
      if (!plugins || !when) return true;
      const r = plugins.chargeLimit({ ...msg, prefix: cmd.prefix }, 1);
      if (!r.ok) send({ text: r.reply });
      return r.ok;
    };

    if (media?.has(cmd.name)) {
      if (!charge(cmd.rest.trim())) return true;
      await media.run(cmd.name, cmd.rest, msg.userId, send, cmd.prefix);
      return true;
    }
    if (aiChat?.has(cmd.name)) {
      await aiChat.run(cmd.name, cmd.rest, msg, send);
      return true;
    }
    if (wolf?.has(cmd.name)) {
      await wolf.run(cmd.name, cmd.rest, msg, send, cmd.prefix);
      return true;
    }
    if (ttt?.has(cmd.name)) {
      await ttt.run(cmd.name, cmd.rest, msg, send, cmd.prefix);
      return true;
    }
    if (stickerCmds?.has(cmd.name)) {
      if (!charge(msg.attachments?.self || msg.attachments?.quoted)) return true;
      await stickerCmds.run(cmd.name, cmd.rest, msg, send, cmd.prefix);
      return true;
    }
    if (plugins?.has(cmd.name)) return plugins.run(cmd.name, cmd.rest, msg, send, cmd.prefix);

    const reply = game.handle(msg);
    if (!reply) return false;
    let text = reply.text;
    if (HELP.has(cmd.name)) {
      if (ttt) text += `\n\n${ttt.helpText(cmd.prefix)}`;
      if (wolf) text += `\n\n${wolf.helpText(cmd.prefix)}`;
      if (aiChat) text += `\n\n${aiChat.helpText(cmd.prefix)}`;
      if (stickerCmds) text += `\n\n${stickerCmds.helpText(cmd.prefix)}`;
      if (media) text += `\n\n${media.helpText(cmd.prefix)}`;
    }
    await send(reply.mentions?.length ? { text, mentions: reply.mentions } : { text });
    return true;
  }

  /** A bare "1"-"9" message counts as a Tic Tac Toe move when it's that player's turn. */
  const wantsBareMove = (chatId, userId, text) => Boolean(ttt && /^[1-9]$/.test(text.trim()) && ttt.wantsMove(chatId, userId));

  return { handle, observe, wantsBareMove };
}
