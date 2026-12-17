// DeepSeek support: the bot's AI features talk to DeepSeek through a small translator.
// A fake fetch stands in for DeepSeek's server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/bot.js';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { clientFromConfig, keyFileFor } from '../src/features/ai.js';
import { createDeepSeekClient, DEEPSEEK_URL, toDeepSeek, fromDeepSeek } from '../src/features/deepseek.js';
import { harness, media } from './helpers/harness.js';
import aiTools from '../src/plugins/ai-tools.js';

const PREFIXES = ['rpg ', '!'];

/** A fake DeepSeek: records requests and answers with the queued replies. */
function fakeDeepSeek(...replies) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const r = replies.shift() ?? { text: 'ok' };
    if (r.throw) throw new Error(r.throw);
    const status = r.status || 200;
    const data = status === 200 ? { choices: [{ message: { role: 'assistant', content: r.text }, finish_reason: r.finish || 'stop' }] } : { error: { message: 'nope' } };
    return { ok: status === 200, status, json: async () => data, text: async () => JSON.stringify(data) };
  };
  return { fetch, calls };
}

function chatBot(client) {
  const sent = [];
  const bot = createBot({
    game: createGame({ store: new MemoryStore(), prefixes: PREFIXES }),
    ai: { client, model: 'claude-opus-5-5' },
    prefixes: PREFIXES,
  });
  const say = (text, extra = {}) =>
    bot.handle({ userId: 'u1', userName: 'Budi', chatId: 'c1', text, mentions: [], ...extra }, async (r) => sent.push(r));
  return { say, sent };
}

test('picks DeepSeek from the config, with its own key file', () => {
  const ai = { provider: 'deepseek', keyFile: 'anthropic-key.txt', deepseek: { keyFile: 'deepseek-key.txt', model: 'deepseek-chat' } };
  assert.equal(clientFromConfig(ai, { readFile: () => { throw new Error('no file'); } }), null);
  const client = clientFromConfig(ai, { readFile: (f) => (f === 'deepseek-key.txt' ? ' sk-ds\n' : '') });
  assert.equal(client.provider, 'deepseek');
  assert.equal(client.model, 'deepseek-chat');
  assert.equal(keyFileFor(ai), 'deepseek-key.txt');
  assert.equal(keyFileFor({ keyFile: 'anthropic-key.txt' }), 'anthropic-key.txt');
});

test('turns Claude-style requests and replies into DeepSeek ones and back', () => {
  const body = toDeepSeek(
    {
      system: 'be nice',
      max_tokens: 16000,
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: [{ type: 'text', text: 'hello' }] },
        { role: 'user', content: [{ type: 'text', text: 'again' }] },
      ],
    },
    'deepseek-chat',
  );
  assert.deepEqual(body, {
    model: 'deepseek-chat',
    stream: false,
    max_tokens: 8192,
    messages: [
      { role: 'system', content: 'be nice' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
      { role: 'user', content: 'again' },
    ],
  });
  assert.deepEqual(fromDeepSeek({ choices: [{ message: { content: 'yo' }, finish_reason: 'length' }] }), {
    content: [{ type: 'text', text: 'yo' }],
    stop_reason: 'max_tokens',
  });
});

test('!ai chats through DeepSeek and remembers the conversation', async () => {
  const ds = fakeDeepSeek({ text: 'Halo Budi!' }, { text: 'Kamu bilang halo.' });
  const { say, sent } = chatBot(createDeepSeekClient({ apiKey: 'sk-ds', fetch: ds.fetch }));
  await say('!ai halo');
  assert.equal(sent[0].text, '🤖 Halo Budi!');
  await say('!ai tadi aku bilang apa?');
  assert.equal(sent[1].text, '🤖 Kamu bilang halo.');
  assert.equal(ds.calls[0].url, DEEPSEEK_URL);
  assert.equal(ds.calls[0].headers.Authorization, 'Bearer sk-ds');
  assert.equal(ds.calls[1].body.model, 'deepseek-chat');
  assert.deepEqual(ds.calls[1].body.messages.slice(1).map((m) => m.content), ['halo', 'Halo Budi!', 'tadi aku bilang apa?']);
});

test('clear messages for a wrong key, no balance, and no connection', async () => {
  const ds = fakeDeepSeek({ status: 401 }, { status: 402 }, { throw: 'ECONNRESET' }, { text: 'back' });
  const { say, sent } = chatBot(createDeepSeekClient({ apiKey: 'bad', fetch: ds.fetch }));
  await say('!ai a');
  assert.match(sent[0].text, /DeepSeek API key is wrong/);
  await say('!ai b');
  assert.match(sent[1].text, /run out of balance/);
  await say('!ai c');
  assert.match(sent[2].text, /can't reach the AI/);
  await say('!ai d');
  assert.equal(sent[3].text, '🤖 back');
  // failed questions were left out of the conversation
  assert.deepEqual(ds.calls[3].body.messages.slice(1).map((m) => m.content), ['d']);
});

test('photos get a clear "DeepSeek can\'t see pictures" answer without calling DeepSeek', async () => {
  const ds = fakeDeepSeek();
  const { say, sent } = chatBot(createDeepSeekClient({ apiKey: 'k', fetch: ds.fetch }));
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  await say('!ai what is this', { attachments: { self: media('image', jpeg), quoted: null } });
  assert.match(sent[0].text, /DeepSeek can't look at pictures/);
  assert.equal(ds.calls.length, 0);
});

test('AI tools like !translate work with DeepSeek', async () => {
  const ds = fakeDeepSeek({ text: 'Hello world' });
  const h = harness({ plugins: [aiTools], services: { ai: createDeepSeekClient({ apiKey: 'k', fetch: ds.fetch }), aiModel: 'x' } });
  await h.say('!translate en halo dunia');
  assert.match(h.lastText(), /Hello world/);
  assert.equal(ds.calls[0].body.messages[0].role, 'system');
  const err = fakeDeepSeek({ status: 402 });
  const h2 = harness({ plugins: [aiTools], services: { ai: createDeepSeekClient({ apiKey: 'k', fetch: err.fetch }), aiModel: 'x' } });
  await h2.say('!translate en halo');
  assert.match(h2.lastText(), /run out of balance/);
  assert.equal(h2.db.user('alice').limit.used, 0); // no limit used when it failed
});
