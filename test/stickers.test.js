import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBot } from '../src/bot.js';
import { createGame } from '../src/game/engine.js';
import { MemoryStore } from '../src/game/storage.js';
import { findFfmpeg, run } from '../src/features/ffmpeg.js';
import { readStickerInfo, isAnimatedWebp, stickerExif } from '../src/features/sticker-maker.js';

const PREFIXES = ['rpg ', '!'];
const ffmpeg = await findFfmpeg();
let dir;
const files = {};

// Makes small test files with ffmpeg's built-in test patterns.
before(async () => {
  if (!ffmpeg) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stk-test-'));
  const make = async (name, args) => {
    files[name] = path.join(dir, name);
    const r = await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args, files[name]]);
    assert.equal(r.code, 0, r.stderr);
  };
  await make('photo.png', ['-f', 'lavfi', '-i', 'testsrc2=size=800x600', '-frames:v', '1']);
  await make('clip.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440',
    '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
  await make('silent.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);
  await make('song.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=330:duration=40', '-c:a', 'libmp3lame']);
});

after(() => dir && fs.rmSync(dir, { recursive: true, force: true }));

const media = (type, name) => ({ type, size: fs.statSync(files[name]).size, download: async () => fs.readFileSync(files[name]) });
const asMedia = (type, buf) => ({ type, size: buf.length, download: async () => buf });

function setup() {
  const game = createGame({ store: new MemoryStore(), prefixes: PREFIXES });
  const bot = createBot({ game, stickers: { ffmpeg: async () => ffmpeg, packName: 'Test Pack' }, prefixes: PREFIXES });
  const sent = [];
  const say = (text, attachments = {}, userId = 'u1') =>
    bot.handle({ userId, userName: 'Budi', text, mentions: [], attachments }, async (r) => sent.push(r));
  return { say, sent };
}

const skip = () => !ffmpeg && 'ffmpeg not installed';

test('sticker exif holds the pack and author', () => {
  const exif = stickerExif({ pack: 'P', author: 'A' });
  assert.equal(exif.readUInt32LE(14), exif.length - 22);
  assert.match(exif.toString(), /"sticker-pack-name":"P"/);
});

test('!sticker on a photo makes a still sticker with default pack info', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!sticker', { self: media('image', 'photo.png') });
  const s = sent[0].sticker;
  assert.ok(Buffer.isBuffer(s));
  assert.equal(s.toString('latin1', 8, 12), 'WEBP');
  assert.equal(isAnimatedWebp(s), false);
  const info = await readStickerInfo(s);
  assert.equal(info['sticker-pack-name'], 'Test Pack');
  assert.equal(info['sticker-pack-publisher'], 'Budi');
});

test('!s with "Pack | Author" on a replied video makes an animated sticker', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!s My Pack | Me', { quoted: media('video', 'clip.mp4') });
  assert.equal(isAnimatedWebp(sent[0].sticker), true);
  const info = await readStickerInfo(sent[0].sticker);
  assert.equal(info['sticker-pack-name'], 'My Pack');
  assert.equal(info['sticker-pack-publisher'], 'Me');
});

test('!sa on a video uses its own sound', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!sa', { quoted: media('video', 'clip.mp4') });
  assert.ok(sent[0].sticker);
  assert.equal(sent[0].sound.toString('latin1', 0, 4), 'OggS');
});

test('!sa on a photo replying to a song adds the song (cut to 30s)', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!sa', { self: media('image', 'photo.png'), quoted: media('audio', 'song.mp3') });
  assert.ok(sent[0].sticker);
  const { getAudioDuration } = await import('baileys');
  const secs = await getAudioDuration(sent[0].sound);
  assert.ok(secs <= 30.05, `sound is ${secs}s`);
});

test('!sa two-step: save a sound, then apply it to a sticker', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!sa', { quoted: media('audio', 'song.mp3') });
  assert.match(sent[0].text, /Sound saved/);
  await say('!sticker', { self: media('image', 'photo.png') });
  const still = sent[1].sticker;
  await say('!sa', { quoted: asMedia('sticker', still) });
  assert.ok(sent[2].sticker);
  assert.ok(sent[2].sound);
  // The saved sound is used up.
  await say('!sa', { quoted: asMedia('sticker', still) });
  assert.match(sent[3].text, /No sound to add/);
});

test('!sa on a silent video explains what to do', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!sa', { quoted: media('video', 'silent.mp4') });
  assert.match(sent[0].text, /has no sound/);
});

test('!toimg turns still and animated stickers back into PNGs', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!sticker', { self: media('image', 'photo.png') });
  await say('!sticker', { self: media('video', 'clip.mp4') });
  await say('!toimg', { quoted: asMedia('sticker', sent[0].sticker) });
  await say('!toimg', { quoted: asMedia('sticker', sent[1].sticker) });
  assert.equal(sent[2].image.toString('latin1', 1, 4), 'PNG');
  assert.equal(sent[3].image.toString('latin1', 1, 4), 'PNG');
});

test('!take renames a sticker pack', { skip: skip() }, async () => {
  const { say, sent } = setup();
  await say('!sticker', { self: media('image', 'photo.png') });
  await say('!take Renamed | Someone', { quoted: asMedia('sticker', sent[0].sticker) });
  const info = await readStickerInfo(sent[1].sticker);
  assert.equal(info['sticker-pack-name'], 'Renamed');
  assert.equal(info['sticker-pack-publisher'], 'Someone');
});

test('helpful replies when nothing is attached', async () => {
  const { say, sent } = setup();
  await say('!sticker');
  await say('!toimg');
  await say('!take A | B');
  await say('!sa');
  assert.match(sent[0].text, /Send a photo/);
  assert.match(sent[1].text, /Reply to a sticker/);
  assert.match(sent[2].text, /Reply to a sticker/);
  assert.match(sent[3].text, /Sticker with sound|Reply to a video/);
});

test('help lists the sticker commands', async () => {
  const { say, sent } = setup();
  await say('!help');
  assert.match(sent[0].text, /STICKERS/);
});

test('missing ffmpeg gives a clear message', async () => {
  const game = createGame({ store: new MemoryStore(), prefixes: PREFIXES });
  const bot = createBot({ game, stickers: { ffmpeg: async () => null }, prefixes: PREFIXES });
  const sent = [];
  await bot.handle(
    { userId: 'u', text: '!sticker', mentions: [], attachments: { self: asMedia('image', Buffer.from('x')) } },
    async (r) => sent.push(r),
  );
  assert.match(sent[0].text, /need ffmpeg/);
});
