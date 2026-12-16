// AI chat tests. They use the real Anthropic SDK pointed at a fake local server,
// so they check exactly what would be sent to the API without needing a key.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { createBot } from '../src/bot.js';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { clientFromConfig } from '../src/features/ai.js';

const PREFIXES = ['rpg ', '!'];
let server;
let baseURL;
const requests = []; // { headers, body }
const replies = []; // queued fake responses: { status, body }

const message = (text, { stop = 'end_turn', thinking = true } = {}) => ({
  id: `msg_${requests.length}`,
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [
    ...(thinking ? [{ type: 'thinking', thinking: '', signature: `sig-${requests.length}` }] : []),
    ...(text ? [{ type: 'text', text }] : []),
  ],
  stop_reason: stop,
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
});

before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      requests.push({ headers: req.headers, body: JSON.parse(raw) });
      const r = replies.shift() || { status: 200, body: message('ok') };
      res.writeHead(r.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseURL = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function setup(aiOptions = {}) {
  requests.length = 0;
  replies.length = 0;
  let t = Date.UTC(2026, 11, 16, 12);
  const clock = { now: () => t, advance: (ms) => (t += ms) };
  const client = new Anthropic({ apiKey: 'test-key', baseURL, maxRetries: 0 });
  const bot = createBot({
    game: createGame({ store: new MemoryStore(), prefixes: PREFIXES }),
    ai: { client, model: 'claude-opus-5-5', now: clock.now, ...aiOptions },
    prefixes: PREFIXES,
  });
  const sent = [];
  const say = (text, extra = {}) =>
    bot.handle({ userId: 'u1', userName: 'Budi', chatId: 'chat1', text, mentions: [], ...extra }, async (r) => sent.push(r));
  return { say, sent, clock };
}

test('sends a well-formed request and replies with the text', async () => {
  const { say, sent } = setup();
  replies.push({ status: 200, body: message('Halo Budi!') });
  await say('!ai halo');
  const { headers, body } = requests[0];
  assert.ok(headers['x-api-key'] === 'test-key' || headers.authorization === 'Bearer test-key', 'sends the API key');
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.fallbacks, 'default');
  assert.deepEqual(body.output_config, { effort: 'low' });
  assert.deepEqual(body.cache_control, { type: 'ephemeral' });
  assert.equal(body.max_tokens, 16000);
  assert.match(body.system, /WhatsApp/);
  assert.match(body.system, /Budi/);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'halo' }]);
  assert.equal(body.betas, undefined, 'betas go in the header, not the body');
  assert.equal(sent[0].text, '🤖 Halo Budi!');
});

test('remembers the conversation, keeping full replies and a fixed system prompt', async () => {
  const { say, sent } = setup();
  replies.push({ status: 200, body: message('Nice to meet you') });
  replies.push({ status: 200, body: message('Your name is Budi') });
  await say('!ai my name is Budi');
  await say('!ask what is my name?');
  const second = requests[1].body;
  assert.equal(second.system, requests[0].body.system);
  assert.equal(second.messages.length, 3);
  assert.equal(second.messages[1].role, 'assistant');
  // The thinking block is passed back unchanged, not stripped.
  assert.deepEqual(second.messages[1].content[0], { type: 'thinking', thinking: '', signature: 'sig-0' });
  assert.equal(sent[1].text, '🤖 Your name is Budi');
});

test('each person and each chat has a separate conversation', async () => {
  const { say } = setup();
  await say('!ai one');
  await say('!ai two', { userId: 'u2' });
  await say('!ai three', { chatId: 'chat2' });
  for (const r of requests) assert.equal(r.body.messages.length, 1);
});

test('!aireset forgets the conversation', async () => {
  const { say, sent } = setup();
  await say('!ai one');
  await say('!aireset');
  await say('!ai two');
  assert.match(sent[1].text, /forgotten/);
  assert.equal(requests[1].body.messages.length, 1);
});

test('a declined question is left out of the history', async () => {
  const { say, sent } = setup();
  replies.push({ status: 200, body: message('', { stop: 'refusal', thinking: false }) });
  await say('!ai something not allowed');
  assert.match(sent[0].text, /can't help with that/);
  await say('!ai hello');
  assert.deepEqual(requests[1].body.messages, [{ role: 'user', content: 'hello' }]);
});

test('API errors give friendly messages and keep the history clean', async () => {
  const { say, sent } = setup();
  replies.push({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
  await say('!ai hi');
  assert.match(sent[0].text, /AI key is wrong/);
  replies.push({ status: 429, body: { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } } });
  await say('!ai hi again');
  assert.match(sent[1].text, /too many questions/);
  await say('!ai third');
  assert.deepEqual(requests[2].body.messages, [{ role: 'user', content: 'third' }]);
});

test('daily limit per person', async () => {
  const { say, sent, clock } = setup({ dailyLimit: 2 });
  await say('!ai 1');
  await say('!ai 2');
  await say('!ai 3');
  assert.match(sent[2].text, /today's limit of 2/);
  assert.equal(requests.length, 2);
  clock.advance(24 * 60 * 60 * 1000);
  await say('!ai next day');
  assert.equal(requests.length, 3);
});

test('a long conversation restarts fresh, with a note', async () => {
  const { say, sent } = setup({ maxMessages: 4 });
  await say('!ai 1');
  await say('!ai 2');
  await say('!ai 3');
  assert.equal(requests[2].body.messages.length, 1);
  assert.match(sent[2].text, /started a fresh one/);
});

test('idle conversations are forgotten', async () => {
  const { say, clock } = setup({ idleMinutes: 10 });
  await say('!ai 1');
  clock.advance(11 * 60 * 1000);
  await say('!ai 2');
  assert.equal(requests[1].body.messages.length, 1);
});

test('questions about a photo send the image', async () => {
  const { say } = setup();
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(20)]);
  const photo = { type: 'image', size: png.length, download: async () => png };
  await say('!ai what is this?', { attachments: { quoted: photo } });
  const [img, txt] = requests[0].body.messages[0].content;
  assert.equal(img.type, 'image');
  assert.equal(img.source.media_type, 'image/png');
  assert.equal(img.source.data, png.toString('base64'));
  assert.deepEqual(txt, { type: 'text', text: 'what is this?' });
  // A photo alone gets a default question.
  await say('!ai', { attachments: { self: photo } });
  assert.equal(requests[1].body.messages.at(-1).content[1].text, 'What is in this picture?');
});

test('no question and no photo gives an example', async () => {
  const { say, sent } = setup();
  await say('!ai');
  assert.match(sent[0].text, /Ask me something/);
  assert.equal(requests.length, 0);
});

test('shows typing while waiting', async () => {
  const { say } = setup();
  let typed = 0;
  await say('!ai hi', { typing: () => typed++ });
  assert.equal(typed, 1);
});

test('without a key, AI explains how to set it up', async () => {
  const bot = createBot({
    game: createGame({ store: new MemoryStore(), prefixes: PREFIXES }),
    ai: { client: null, model: 'claude-opus-5-5' },
    prefixes: PREFIXES,
  });
  const sent = [];
  await bot.handle({ userId: 'u', text: '!ai hi', mentions: [] }, async (r) => sent.push(r));
  assert.match(sent[0].text, /isn't set up yet/);
});

test('the key is read from config, then from the key file', () => {
  assert.equal(clientFromConfig({ apiKey: '', keyFile: 'missing.txt' }, { readFile: () => { throw new Error(); } }), null);
  assert.ok(clientFromConfig({ apiKey: 'sk-ant-x' }) instanceof Anthropic);
  assert.ok(clientFromConfig({ apiKey: '', keyFile: 'k.txt' }, { readFile: () => ' sk-ant-y\n' }) instanceof Anthropic);
});
