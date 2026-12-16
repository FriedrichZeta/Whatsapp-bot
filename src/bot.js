// Routes each command to the right feature: downloads or the RPG game.
import { createMediaCommands } from './features/media.js';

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
 * @param {string[]} opts.prefixes
 */
export function createBot({ game, downloader, prefixes, mediaOptions = {} }) {
  const media = downloader ? createMediaCommands({ downloader, ...mediaOptions }) : null;

  /**
   * @param {{userId, userName, text, mentions}} msg
   * @param {(reply: object) => Promise<void>} send
   * @returns {Promise<boolean>} whether the message was a command
   */
  async function handle(msg, send) {
    const cmd = parseCommand(msg.text, prefixes);
    if (!cmd) return false;

    if (media?.has(cmd.name)) {
      await media.run(cmd.name, cmd.rest, msg.userId, send, cmd.prefix);
      return true;
    }

    const reply = game.handle(msg);
    if (!reply) return false;
    let text = reply.text;
    if (media && HELP.has(cmd.name)) text += `\n\n${media.helpText(cmd.prefix)}`;
    await send({ text });
    return true;
  }

  return { handle };
}
