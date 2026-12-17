// One-shot AI requests for the AI tools (translate, OCR, summaries...). Calls Claude the same way
// as the AI chat (src/features/ai.js): low effort, safety fallbacks, prompt caching.
import Anthropic from '@anthropic-ai/sdk';
import { isAnimatedWebp, stickerToImage } from '../../features/sticker-maker.js';

export const AI_MARK = '🤖';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const STYLE = `You are a tool inside a WhatsApp bot. Keep replies short and easy to read on a phone.
Format only with WhatsApp's style: *bold*, _italic_, ~strikethrough~, \`\`\`code\`\`\`, and "- " or "1. " for lists. Never use # headings, tables or [links](url).
Do not add greetings, explanations of what you are doing, or offers of more help.`;

export class AiError extends Error {}

export function imageType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** A photo or sticker → an image content block. Animated stickers are turned into their first frame. */
export async function imageBlock(ctx, media) {
  if (media.size > MAX_IMAGE_BYTES) throw new AiError('That picture is too big (max 5 MB).');
  let buf = await media.download();
  if (media.type === 'sticker' && isAnimatedWebp(buf)) {
    const ffmpeg = await Promise.resolve(ctx.services?.ffmpeg?.()).catch(() => null);
    if (!ffmpeg) throw new AiError("I can't read animated stickers on this server.");
    buf = await stickerToImage(ffmpeg, buf);
  }
  const mediaType = imageType(buf);
  if (!mediaType) throw new AiError("I couldn't read that picture.");
  return { type: 'image', source: { type: 'base64', media_type: mediaType, data: buf.toString('base64') } };
}

function errorText(err) {
  if (err instanceof AiError) return err.message;
  if (err.userMessage) return err.userMessage; // e.g. DeepSeek problems
  if (err instanceof Anthropic.AuthenticationError) return 'The AI key is wrong. The bot owner needs to fix it.';
  if (err instanceof Anthropic.PermissionDeniedError) return "The AI account isn't allowed to do this. The bot owner should check it.";
  if (err instanceof Anthropic.RateLimitError) return "I'm getting too many requests right now. Try again in a minute.";
  if (err instanceof Anthropic.APIConnectionError) return "I can't reach the AI right now. Try again later.";
  if (err instanceof Anthropic.APIError) return 'The AI had a problem answering. Try again later.';
  return 'Something went wrong. Try again later.';
}

/** Says AI isn't set up (and returns false) when there is no client. */
export async function needAi(ctx) {
  if (ctx.services?.ai) return true;
  await ctx.reply(`${AI_MARK} AI isn't set up on this bot yet. The bot owner needs to add an Anthropic API key.`);
  return false;
}

/**
 * Asks Claude once and returns the answer text, or replies with the problem and returns null.
 * @param {object} ctx plugin context (uses ctx.services.ai and ctx.services.aiModel)
 * @param {{task: string, content: string|object[], maxTokens?: number}} o task = what the tool does (system prompt)
 */
export async function askAi(ctx, { task, content, maxTokens = 16000 }) {
  const client = ctx.services?.ai;
  if (!client) {
    await needAi(ctx);
    return null;
  }
  const params = {
    model: ctx.services.aiModel,
    max_tokens: maxTokens,
    system: `${STYLE}\n\n${task}`,
    messages: [{ role: 'user', content }],
    output_config: { effort: ctx.config?.ai?.effort || 'low' },
    cache_control: { type: 'ephemeral' },
  };
  try {
    ctx.msg?.typing?.();
    // Like the AI chat: if the model declines for safety reasons, Anthropic retries on a backup model.
    const response = client.beta?.messages
      ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await client.messages.create(params);
    if (response.stop_reason === 'refusal') {
      await ctx.reply(`${AI_MARK} Sorry, I can't help with that one.`);
      return null;
    }
    let text = (response.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    if (!text) {
      await ctx.reply(`${AI_MARK} I didn't get an answer. Try again.`);
      return null;
    }
    if (response.stop_reason === 'max_tokens') text += '\n\n_(cut off)_';
    return text;
  } catch (err) {
    if (!(err instanceof Anthropic.RateLimitError) && !(err instanceof AiError) && !err.userMessage) {
      console.error(`AI tool !${ctx.command} failed:`, err?.message || err);
    }
    await ctx.reply(`${AI_MARK} ${errorText(err)}`);
    return null;
  }
}

/** Runs askAi with an image, turning picture problems into a reply. */
export async function askAiWithImage(ctx, media, { task, question }) {
  let block;
  try {
    block = await imageBlock(ctx, media);
  } catch (err) {
    await ctx.reply(`${AI_MARK} ${errorText(err)}`);
    return null;
  }
  return askAi(ctx, { task, content: [block, { type: 'text', text: question }] });
}
