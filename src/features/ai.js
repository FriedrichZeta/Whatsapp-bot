// AI chat with Claude (Anthropic) or DeepSeek. Each person has their own conversation per chat,
// so the bot remembers what you said earlier until you reset it or it goes idle.
import fs from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { createLimiter } from './limit.js';
import { isAnimatedWebp, stickerToImage } from './sticker-maker.js';
import { createDeepSeekClient } from './deepseek.js';

const COMMANDS = ['ai', 'aireset'];
const ALIASES = {
  ask: 'ai', claude: 'ai', chat: 'ai',
  newchat: 'aireset', resetai: 'aireset', clearai: 'aireset', forget: 'aireset',
};
export const AI_MARK = '🤖'; // every AI answer starts with this, so replies to it can continue the chat
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const BASE_PROMPT = `You are a friendly, helpful assistant inside a WhatsApp chat. Reply in the same language the person writes in.
Keep answers short and easy to read on a phone: a few sentences or a short list, unless the person asks for more detail.
Format only with WhatsApp's style: *bold*, _italic_, ~strikethrough~, \`\`\`code\`\`\`, and "- " or "1. " for lists. Do not use # headings, tables or [links](url); write links out in full.
The bot you are part of also runs an RPG game and has download and sticker commands. If someone asks about them, tell them to type !help.`;

function imageType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * @param {object} opts
 * @param {Anthropic | null} opts.client null when no API key is set up
 * @param {string} opts.model
 * @param {string} [opts.effort] how hard the model thinks: low | medium | high
 * @param {number} [opts.maxMessages] start a fresh conversation after this many messages
 * @param {number} [opts.idleMinutes] forget a conversation after this long without messages
 * @param {number} [opts.dailyLimit] questions per person per day, 0 = unlimited
 * @param {() => Promise<string|null>} [opts.ffmpeg] used to read animated stickers
 */
export function createAiChat({
  client, model, effort = 'low', maxMessages = 40, idleMinutes = 60, dailyLimit = 50, maxConcurrent = 4,
  ffmpeg = async () => null, now = Date.now,
}) {
  const conversations = new Map(); // `${chat}|${user}` → { system, messages, lastUsed, queue }
  const usage = new Map(); // user → { day, count }
  const limit = createLimiter(maxConcurrent);
  const resolve = (name) => (COMMANDS.includes(name) ? name : ALIASES[name]) || null;

  function helpText(x) {
    return [
      `${AI_MARK} *AI CHAT*`,
      `${x}ai <question> · ask anything, it remembers the conversation`,
      `${x}ai <question> on a photo · ask about a picture (send it with the caption, or reply to it)`,
      `Reply to an ${AI_MARK} answer to keep chatting · ${x}aireset to start over`,
    ].join('\n');
  }

  function conversationFor(msg) {
    const key = `${msg.chatId || 'chat'}|${msg.userId}`;
    let convo = conversations.get(key);
    let note = '';
    const idle = convo && now() - convo.lastUsed > idleMinutes * 60 * 1000;
    const full = convo && convo.messages.length >= maxMessages;
    if (!convo || idle || full) {
      if (full) note = '\n\n_🧹 That conversation got long, so I started a fresh one._';
      // The system prompt is fixed for the whole conversation: changing it mid-way would
      // make Claude's earlier reasoning invalid and waste the prompt cache.
      const who = msg.userName ? `You are talking with ${msg.userName}` : 'You are talking with a WhatsApp user';
      const where = msg.isGroup ? ' in a group chat' : ' in a private chat';
      const date = new Date(now()).toISOString().slice(0, 10);
      convo = {
        system: `${BASE_PROMPT}\n${who}${where}. This conversation started on ${date}.`,
        messages: [],
        queue: Promise.resolve(),
        lastUsed: now(),
      };
      conversations.set(key, convo);
    }
    return { convo, note };
  }

  function overDailyLimit(userId) {
    if (!dailyLimit) return false;
    const day = new Date(now()).toISOString().slice(0, 10);
    const u = usage.get(userId);
    if (!u || u.day !== day) {
      usage.set(userId, { day, count: 1 });
      return false;
    }
    if (u.count >= dailyLimit) return true;
    u.count += 1;
    return false;
  }

  async function imageBlock(media) {
    if (media.size > MAX_IMAGE_BYTES) throw Object.assign(new Error('image too big'), { userMessage: 'That picture is too big.' });
    let buf = await media.download();
    if (media.type === 'sticker' && isAnimatedWebp(buf)) {
      const f = await ffmpeg();
      if (!f) throw Object.assign(new Error('no ffmpeg'), { userMessage: "I can't read animated stickers on this server." });
      buf = await stickerToImage(f, buf);
    }
    const mediaType = imageType(buf);
    if (!mediaType) throw Object.assign(new Error('unknown image'), { userMessage: "I couldn't read that picture." });
    return { type: 'image', source: { type: 'base64', media_type: mediaType, data: buf.toString('base64') } };
  }

  function errorText(err) {
    if (err.userMessage) return err.userMessage;
    if (err instanceof Anthropic.AuthenticationError) return 'The AI key is wrong. The bot owner needs to fix it (see README).';
    if (err instanceof Anthropic.PermissionDeniedError) return "The AI account isn't allowed to do this. The bot owner should check it.";
    if (err instanceof Anthropic.RateLimitError) return "I'm getting too many questions right now. Try again in a minute.";
    if (err instanceof Anthropic.APIConnectionError) return "I can't reach the AI right now. Try again later.";
    if (err instanceof Anthropic.APIError) return 'The AI had a problem answering. Try again later.';
    return 'Something went wrong. Try again later.';
  }

  async function ask(msg, question, send) {
    const image = [msg.attachments?.self, msg.attachments?.quoted].find((m) => m && ['image', 'sticker'].includes(m.type));
    if (!question && !image) {
      return send({ text: `${AI_MARK} Ask me something, like: \`!ai explain black holes simply\`` });
    }
    if (!client) {
      return send({ text: `${AI_MARK} AI chat isn't set up yet. The bot owner needs to add an AI API key (see README).` });
    }
    if (overDailyLimit(msg.userId)) {
      return send({ text: `${AI_MARK} You've reached today's limit of ${dailyLimit} questions. Come back tomorrow!` });
    }

    const { convo, note } = conversationFor(msg);
    // One question at a time per conversation, so answers stay in order.
    const job = convo.queue.then(() => limit(async () => {
      let content;
      try {
        content = image
          ? [await imageBlock(image), { type: 'text', text: question || 'What is in this picture?' }]
          : question;
      } catch (err) {
        return send({ text: `${AI_MARK} ${errorText(err)}` });
      }
      convo.messages.push({ role: 'user', content });
      convo.lastUsed = now();
      msg.typing?.();
      try {
        const params = {
          model,
          max_tokens: 16000,
          system: convo.system,
          messages: convo.messages,
          output_config: { effort },
          cache_control: { type: 'ephemeral' }, // reuse the conversation so far: cheaper and faster
        };
        // Claude: if the model declines for safety reasons, Anthropic retries on a suitable backup model.
        // DeepSeek has no such option, so it gets the plain request.
        const response = client.beta?.messages
          ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
          : await client.messages.create(params);
        if (response.stop_reason === 'refusal') {
          convo.messages.pop(); // leave the declined question out of the history
          return send({ text: `${AI_MARK} Sorry, I can't help with that one.` });
        }
        // Keep Claude's whole reply (not just the text) so the conversation stays valid.
        convo.messages.push({ role: 'assistant', content: response.content });
        let answer = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        if (response.stop_reason === 'max_tokens') answer += '\n\n_(answer cut off)_';
        return send({ text: `${AI_MARK} ${answer || '(no answer)'}${note}` });
      } catch (err) {
        convo.messages.pop();
        if (!(err instanceof Anthropic.RateLimitError)) console.error('AI request failed:', err?.message || err);
        return send({ text: `${AI_MARK} ${errorText(err)}` });
      }
    }));
    convo.queue = job.catch(() => {});
    return job;
  }

  async function run(name, rest, msg, send) {
    if (resolve(name) === 'aireset') {
      conversations.delete(`${msg.chatId || 'chat'}|${msg.userId}`);
      return send({ text: `${AI_MARK} Done! I've forgotten our conversation. Ask me anything new.` });
    }
    return ask(msg, rest.trim(), send);
  }

  return { has: (name) => Boolean(resolve(name)), run, helpText };
}

/** Reads a key from the setting, or else from the key file. */
function readKey(apiKey, keyFile, readFile) {
  let key = (apiKey || '').trim();
  if (!key && keyFile) {
    try {
      key = readFile(keyFile).trim();
    } catch {
      // no key file
    }
  }
  return key;
}

/**
 * Builds the AI client from config.ai: Claude, or DeepSeek when provider is 'deepseek'.
 * Returns null (AI off) when no key is found.
 */
export function clientFromConfig(ai, { readFile = (f) => fs.readFileSync(f, 'utf8'), fetch } = {}) {
  if (String(ai.provider || 'claude').toLowerCase() === 'deepseek') {
    const ds = ai.deepseek || {};
    const key = readKey(ds.apiKey, ds.keyFile, readFile);
    return key ? createDeepSeekClient({ apiKey: key, model: ds.model, ...(fetch ? { fetch } : {}) }) : null;
  }
  const key = readKey(ai.apiKey, ai.keyFile, readFile);
  if (!key) return null;
  return new Anthropic({ apiKey: key });
}

/** Which key file the owner should create for the chosen AI. */
export function keyFileFor(ai) {
  return String(ai.provider || 'claude').toLowerCase() === 'deepseek' ? ai.deepseek?.keyFile || 'deepseek-key.txt' : ai.keyFile || 'anthropic-key.txt';
}
