// Lets the bot use DeepSeek instead of Claude. DeepSeek's API has a different shape, so this
// wraps it to look like the Claude client the AI features already use: messages.create(params)
// returning { content: [{ type: 'text', text }], stop_reason }.
// DeepSeek's chat models can't read pictures, so questions about photos get a clear message.

export const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const MAX_OUTPUT = 8192; // deepseek-chat answers at most this many tokens

export class DeepSeekError extends Error {
  constructor(message, userMessage, status = 0) {
    super(message);
    this.userMessage = userMessage;
    this.status = status;
  }
}

const NO_PICTURES = "DeepSeek can't look at pictures, so I can only answer text questions. (The bot owner can switch the AI to Claude for photos.)";

/** Turns Claude-style content (a string, or a list of blocks) into plain text. */
function textOf(content) {
  if (typeof content === 'string') return content;
  return (content || [])
    .map((b) => {
      if (b.type === 'image') throw new DeepSeekError('image not supported', NO_PICTURES);
      return b.type === 'text' ? b.text : '';
    })
    .filter(Boolean)
    .join('\n');
}

/** Claude-style request → DeepSeek request body. */
export function toDeepSeek(params, model) {
  const messages = [];
  if (params.system) messages.push({ role: 'system', content: typeof params.system === 'string' ? params.system : textOf(params.system) });
  for (const m of params.messages || []) messages.push({ role: m.role, content: textOf(m.content) });
  return { model, messages, max_tokens: Math.min(params.max_tokens || MAX_OUTPUT, MAX_OUTPUT), stream: false };
}

const STOP = { stop: 'end_turn', length: 'max_tokens', content_filter: 'refusal' };

/** DeepSeek response → Claude-style response. */
export function fromDeepSeek(data) {
  const choice = data?.choices?.[0];
  const text = choice?.message?.content || '';
  return { content: text ? [{ type: 'text', text }] : [], stop_reason: STOP[choice?.finish_reason] || 'end_turn' };
}

function httpError(status, body) {
  const userMessage = {
    401: 'The DeepSeek API key is wrong. The bot owner needs to fix it (see README).',
    402: 'The DeepSeek account has run out of balance. The bot owner needs to top it up.',
    429: "I'm getting too many questions right now. Try again in a minute.",
  }[status] || (status >= 500 ? 'DeepSeek is busy or down right now. Try again later.' : 'The AI had a problem answering. Try again later.');
  return new DeepSeekError(`DeepSeek ${status}: ${String(body).slice(0, 200)}`, userMessage, status);
}

/**
 * @param {object} opts
 * @param {string} opts.apiKey
 * @param {string} [opts.model] 'deepseek-chat' (fast) or 'deepseek-reasoner' (thinks first, slower)
 * @param {typeof fetch} [opts.fetch]
 */
export function createDeepSeekClient({ apiKey, model = 'deepseek-chat', fetch = globalThis.fetch, timeoutMs = 120_000 }) {
  return {
    provider: 'deepseek',
    model,
    messages: {
      async create(params) {
        const body = toDeepSeek(params, model); // throws for pictures before anything is sent
        let res;
        try {
          res = await fetch(DEEPSEEK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
          });
        } catch (err) {
          throw new DeepSeekError(`DeepSeek unreachable: ${err.message}`, "I can't reach the AI right now. Try again later.");
        }
        if (!res.ok) throw httpError(res.status, await res.text().catch(() => ''));
        return fromDeepSeek(await res.json());
      },
    },
  };
}
