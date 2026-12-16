import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBot, parseCommand } from '../src/bot.js';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { ytDlpAssetName, friendlyError, createDownloader } from '../src/features/downloader.js';

const PREFIXES = ['rpg ', '!'];

function fakeDownloader(result = {}) {
  const calls = [];
  let cleaned = 0;
  return {
    calls,
    cleaned: () => cleaned,
    async download(url, opts) {
      calls.push({ url, ...opts });
      if (result.wait) await result.wait;
      if (result.ok === false) return { ok: false, error: result.error || 'nope' };
      return {
        ok: true,
        file: '/tmp/x.' + (opts.audio ? 'mp3' : 'mp4'),
        title: 'My Video',
        ext: opts.audio ? 'mp3' : 'mp4',
        size: result.size ?? 1000,
        cleanup: () => cleaned++,
      };
    },
  };
}

function setup(result) {
  const downloader = fakeDownloader(result);
  const game = createGame({ store: new MemoryStore(), prefixes: PREFIXES });
  const bot = createBot({ game, downloader, prefixes: PREFIXES });
  const sent = [];
  const say = (text, userId = 'u1') => bot.handle({ userId, userName: userId, text, mentions: [] }, async (r) => sent.push(r));
  return { bot, downloader, sent, say };
}

test('parseCommand splits prefix, name and the rest', () => {
  assert.deepEqual(parseCommand('!yt https://youtu.be/abc', PREFIXES), { prefix: '!', name: 'yt', rest: 'https://youtu.be/abc' });
  assert.deepEqual(parseCommand('RPG Play some song', PREFIXES), { prefix: 'rpg ', name: 'play', rest: 'some song' });
  assert.equal(parseCommand('hello', PREFIXES), null);
});

test('!yt downloads a YouTube video and cleans up', async () => {
  const { say, sent, downloader } = setup();
  assert.equal(await say('!yt https://www.youtube.com/watch?v=abc'), true);
  assert.equal(downloader.calls[0].url, 'https://www.youtube.com/watch?v=abc');
  assert.equal(downloader.calls[0].audio, false);
  assert.match(sent[0].text, /Downloading YouTube video/);
  assert.equal(sent[1].video, '/tmp/x.mp4');
  assert.equal(sent[1].asDocument, false);
  assert.equal(downloader.cleaned(), 1);
});

test('!ytmp3 and !play send audio; !play searches YouTube', async () => {
  const { say, sent, downloader } = setup();
  await say('!ytmp3 https://youtu.be/abc');
  assert.equal(downloader.calls[0].audio, true);
  assert.equal(sent[1].mimetype, 'audio/mpeg');
  await say('!play never gonna give you up');
  assert.equal(downloader.calls[1].url, 'ytsearch1:never gonna give you up');
  assert.ok(downloader.calls[1].maxSeconds > 0);
  assert.match(sent.at(-1).text, /My Video/);
});

test('site commands reject links from other sites', async () => {
  const { say, sent, downloader } = setup();
  await say('!ig https://www.youtube.com/watch?v=abc');
  assert.match(sent[0].text, /isn't from Instagram/);
  await say('!yt not-a-link');
  assert.match(sent[1].text, /full link/);
  await say('!tt');
  assert.match(sent[2].text, /Usage/);
  assert.equal(downloader.calls.length, 0);
});

test('ig, tt and dl accept their links', async () => {
  const { say, downloader } = setup();
  await say('!ig https://www.instagram.com/reel/xyz/');
  await say('!tiktok https://vt.tiktok.com/ZS123/');
  await say('!dl https://example.com/clip.mp4');
  assert.deepEqual(downloader.calls.map((c) => c.url), [
    'https://www.instagram.com/reel/xyz/',
    'https://vt.tiktok.com/ZS123/',
    'https://example.com/clip.mp4',
  ]);
});

test('big videos are sent as documents', async () => {
  const { say, sent } = setup({ size: 80 * 1024 * 1024 });
  await say('!yt https://youtu.be/abc');
  assert.equal(sent[1].asDocument, true);
  assert.equal(sent[1].fileName, 'My Video.mp4');
});

test('download errors are reported', async () => {
  const { say, sent } = setup({ ok: false, error: 'That video is private.' });
  await say('!yt https://youtu.be/abc');
  assert.equal(sent[1].text, '❌ That video is private.');
});

test('one download per user at a time', async () => {
  let release;
  const wait = new Promise((r) => (release = r));
  const { say, sent } = setup({ wait });
  const first = say('!yt https://youtu.be/a');
  await new Promise((r) => setImmediate(r));
  await say('!yt https://youtu.be/b');
  assert.match(sent.at(-1).text, /previous download is still going/);
  release();
  await first;
});

test('game commands still work, and help lists downloads', async () => {
  const { say, sent } = setup();
  await say('!hunt');
  assert.match(sent[0].text, /appeared/);
  await say('!menu');
  assert.match(sent[1].text, /RPG COMMANDS/);
  assert.match(sent[1].text, /DOWNLOADS/);
  assert.equal(await say('just chatting'), false);
});

test('picks the right yt-dlp build', () => {
  assert.equal(ytDlpAssetName('linux', 'x64', false), 'yt-dlp_linux');
  assert.equal(ytDlpAssetName('linux', 'arm64', false), 'yt-dlp_linux_aarch64');
  assert.equal(ytDlpAssetName('linux', 'x64', true), 'yt-dlp_musllinux');
  assert.equal(ytDlpAssetName('win32', 'x64'), 'yt-dlp.exe');
  assert.equal(ytDlpAssetName('darwin', 'arm64'), 'yt-dlp_macos');
  assert.equal(ytDlpAssetName('android', 'arm64'), 'yt-dlp');
});

test('yt-dlp errors become friendly messages', () => {
  assert.match(friendlyError("ERROR: [youtube] x: Sign in to confirm you're not a bot"), /cookies/);
  assert.match(friendlyError('ERROR: [Instagram] x: Requested content is not available, rate-limit reached or login required'), /login/);
  assert.match(friendlyError('ERROR: Unsupported URL: https://x'), /isn't supported/);
  assert.match(friendlyError('ERROR: Private video'), /private/);
  assert.match(friendlyError('weird'), /Couldn't download/);
});

test('download arguments depend on ffmpeg and limits', () => {
  const d = createDownloader({ maxMB: 50 });
  const video = d.buildArgs({ url: 'u', audio: false, outDir: '/o', hasFfmpeg: '/bin/ffmpeg' });
  assert.ok(video.includes('--merge-output-format'));
  assert.ok(video.includes('50M'));
  assert.equal(video.at(-1), 'u');
  const plain = d.buildArgs({ url: 'u', audio: false, outDir: '/o', hasFfmpeg: null });
  assert.ok(!plain.includes('--merge-output-format'));
  const song = d.buildArgs({ url: 'u', audio: true, outDir: '/o', hasFfmpeg: '/bin/ffmpeg', maxSeconds: 600 });
  assert.ok(song.includes('mp3'));
  assert.ok(song.includes('duration < 600'));
});
