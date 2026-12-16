// The media tools with a real ffmpeg. Skipped when ffmpeg isn't installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { harness, media } from './helpers/harness.js';
import { findFfmpeg, run } from '../src/features/ffmpeg.js';
import { isAnimatedWebp, readStickerInfo, videoToSticker, imageToSticker } from '../src/features/sticker-maker.js';
import imageTools from '../src/plugins/tools-image.js';
import convertTools from '../src/plugins/tools-convert.js';
import textStickers from '../src/plugins/tools-textsticker.js';
import audioEffects from '../src/plugins/audio-effects.js';

const ffmpeg = await findFfmpeg();
const skip = () => !ffmpeg && 'ffmpeg not installed';
const PLUGINS = [imageTools, convertTools, textStickers, audioEffects];
let dir;
const files = {};

before(async () => {
  if (!ffmpeg) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tools-test-'));
  const make = async (name, args) => {
    const file = path.join(dir, name);
    const r = await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args, file]);
    assert.equal(r.code, 0, r.stderr);
    files[name] = fs.readFileSync(file);
  };
  await make('photo.png', ['-f', 'lavfi', '-i', 'testsrc2=size=320x240', '-frames:v', '1']);
  await make('voice.ogg', ['-f', 'lavfi', '-i', 'sine=frequency=300:duration=3', '-ac', '1', '-c:a', 'libopus']);
  await make('song.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=5', '-c:a', 'libmp3lame']);
  await make('clip.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=10', '-f', 'lavfi', '-i', 'sine=frequency=440',
    '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
  await make('silent.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=10', '-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);
  files['anim.webp'] = await videoToSticker(ffmpeg, files['clip.mp4'], { pack: 'p' }, { maxSeconds: 1 });
  files['still.webp'] = await imageToSticker(ffmpeg, files['photo.png'], { pack: 'p' });
});

after(() => dir && fs.rmSync(dir, { recursive: true, force: true }));

const setup = () => harness({ plugins: PLUGINS, services: { ffmpeg: async () => ffmpeg }, config: { owners: [] } });
const att = (type, name) => ({ attachments: { self: null, quoted: media(type, files[name]) } });
const isMp3 = (b) => b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
const isOgg = (b) => b.toString('latin1', 0, 4) === 'OggS';
const isMp4 = (b) => b.toString('latin1', 4, 8) === 'ftyp';

async function infoOf(buf) {
  const f = path.join(dir, `probe-${Math.random()}`);
  fs.writeFileSync(f, buf);
  const r = await run(ffmpeg, ['-hide_banner', '-i', f]);
  return r.stderr;
}

test('audio effects keep voice notes as voice notes and songs as MP3', { skip: skip() }, async () => {
  const h = setup();
  await h.say('!nightcore', att('audio', 'voice.ogg'));
  assert.equal(h.last().ptt, true);
  assert.ok(isOgg(h.last().audio));
  await h.say('!bass', att('audio', 'song.mp3'));
  assert.ok(!h.last().ptt);
  assert.ok(isMp3(h.last().audio));
  await h.say('!8d', att('audio', 'voice.ogg')); // stereo effect: always MP3
  assert.ok(isMp3(h.last().audio));
  assert.match(await infoOf(h.last().audio), /stereo/);
  assert.equal(h.db.user('alice').limit.used, 3);
});

test('!cutaudio and !volume', { skip: skip() }, async () => {
  const h = setup();
  await h.say('!cutaudio 1 2.5', att('audio', 'song.mp3'));
  assert.match(await infoOf(h.last().audio), /Duration: 00:00:01\.[45]/);
  await h.say('!cutaudio 0:30 0:40', att('audio', 'song.mp3'));
  assert.match(h.lastText(), /no sound in that part/);
  await h.say('!volume 50', att('video', 'clip.mp4'));
  assert.ok(isMp3(h.last().audio));
});

test('photo tools on photos (JPEG) and stickers (PNG)', { skip: skip() }, async () => {
  const h = setup();
  await h.say('!resize 100x50', att('image', 'photo.png'));
  assert.equal(h.last().image[0], 0xff); // JPEG
  assert.match(await infoOf(h.last().image), /100x50/);
  await h.say('!grayscale', att('sticker', 'still.webp'));
  assert.equal(h.last().image.toString('latin1', 1, 4), 'PNG');
  await h.say('!compress 10', att('image', 'photo.png'));
  assert.match(h.lastText(), /KB → \d+ KB \(level 10\)/);
});

test('!tovideo / !togif turn animated stickers into MP4', { skip: skip() }, async () => {
  const h = setup();
  await h.say('!tovideo', att('sticker', 'anim.webp'));
  assert.ok(isMp4(h.last().video));
  assert.equal(h.last().gif, false);
  await h.say('!togif', att('sticker', 'anim.webp'));
  assert.equal(h.last().gif, true);
  await h.say('!tovideo', att('sticker', 'still.webp'));
  assert.match(h.lastText(), /isn't animated.*toimg/);
  assert.equal(h.db.user('alice').limit.used, 2);
});

test('!tomp3, !tovn, !mutevideo and !reversevideo', { skip: skip() }, async () => {
  const h = setup();
  await h.say('!tomp3', att('video', 'clip.mp4'));
  assert.ok(isMp3(h.last().audio));
  await h.say('!tovn', att('audio', 'song.mp3'));
  assert.equal(h.last().ptt, true);
  assert.ok(isOgg(h.last().audio));
  await h.say('!tomp3', att('video', 'silent.mp4'));
  assert.match(h.lastText(), /no sound/);
  await h.say('!mutevideo', att('video', 'clip.mp4'));
  assert.ok(isMp4(h.last().video));
  assert.doesNotMatch(await infoOf(h.last().video), /Audio:/);
  await h.say('!reversevideo', att('video', 'silent.mp4'));
  assert.ok(isMp4(h.last().video));
  assert.equal(h.db.user('alice').limit.used, 4);
});

test('!ttp, !attp and !brat draw text stickers with the bundled font', { skip: skip() }, async () => {
  const h = setup();
  await h.say('!ttp halo dunia');
  const still = h.last().sticker;
  assert.equal(still.toString('latin1', 8, 12), 'WEBP');
  assert.ok(!isAnimatedWebp(still));
  assert.equal((await readStickerInfo(still))['sticker-pack-name'], 'Test Bot');
  await h.say('!attp gas');
  assert.ok(isAnimatedWebp(h.last().sticker));
  await h.say('!brat aku capek');
  assert.ok(h.last().sticker.length > 500);
});
