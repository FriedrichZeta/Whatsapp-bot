// Turns images, videos and audio into WhatsApp stickers (and back), using ffmpeg.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebP from 'node-webpmux';
import { run } from './ffmpeg.js';

const SIZE = 512;
// Fit inside 512x512, keep the shape, fill the rest with transparency.
const FIT = `scale=${SIZE}:${SIZE}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,` +
  `pad=${SIZE}:${SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;

const MAX_ANIMATED_BYTES = 900 * 1024; // WhatsApp rejects bigger animated stickers
const MAX_SOUND_SECONDS = 30; // WhatsApp's limit for sticker sounds
const MAX_SOUND_BYTES = 1_000_000;

export class StickerError extends Error {}

/** ffmpeg works on files, so each job gets its own temporary folder. */
async function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-stk-'));
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function ffmpegToFile(ffmpeg, input, args, outName) {
  return withTempDir(async (dir) => {
    const inFile = path.join(dir, 'in');
    const outFile = path.join(dir, outName);
    fs.writeFileSync(inFile, input);
    const res = await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', inFile, ...args, outFile], {
      timeoutMs: 120000,
    });
    if (res.code !== 0 || !fs.existsSync(outFile)) {
      throw new StickerError(`ffmpeg failed: ${res.stderr.trim().slice(-300)}`);
    }
    return fs.readFileSync(outFile);
  });
}

/** WhatsApp reads the pack name and author from an EXIF chunk inside the WebP. */
export function stickerExif({ pack = '', author = '', emojis = [] } = {}) {
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': crypto.randomUUID(),
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis,
  }));
  const header = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  header.writeUInt32LE(json.length, 14);
  return Buffer.concat([header, json]);
}

export async function setStickerInfo(webp, info) {
  const img = new WebP.Image();
  await img.load(webp);
  img.exif = stickerExif(info);
  return img.save(null);
}

export async function readStickerInfo(webp) {
  const img = new WebP.Image();
  await img.load(webp);
  if (!img.exif) return null;
  const start = img.exif.indexOf('{');
  return start === -1 ? null : JSON.parse(img.exif.subarray(start).toString());
}

export const isAnimatedWebp = (buf) =>
  buf.toString('latin1', 0, 4) === 'RIFF' && buf.includes(Buffer.from('ANIM'));

/** Photo (or a still sticker) → still sticker. */
export async function imageToSticker(ffmpeg, input, info) {
  const webp = await ffmpegToFile(ffmpeg, input, [
    '-vf', FIT, '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', '80', '-preset', 'picture',
  ], 'out.webp');
  return setStickerInfo(webp, info);
}

/** Video or GIF → animated sticker. Lowers quality until it fits WhatsApp's size limit. */
export async function videoToSticker(ffmpeg, input, info, { maxSeconds = 8 } = {}) {
  const attempts = [
    { fps: 15, q: 60, secs: maxSeconds },
    { fps: 12, q: 40, secs: maxSeconds },
    { fps: 10, q: 25, secs: Math.min(maxSeconds, 6) },
    { fps: 8, q: 15, secs: Math.min(maxSeconds, 4) },
  ];
  let webp;
  for (const a of attempts) {
    webp = await ffmpegToFile(ffmpeg, input, [
      '-t', String(a.secs), '-an', '-vf', `fps=${a.fps},${FIT}`,
      '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(a.q), '-compression_level', '4',
      '-loop', '0', '-preset', 'default',
    ], 'out.webp');
    if (webp.length <= MAX_ANIMATED_BYTES) break;
  }
  if (webp.length > MAX_ANIMATED_BYTES) throw new StickerError('too big');
  return setStickerInfo(webp, info);
}

/** Any audio (or a video's soundtrack) → Ogg Opus sound for a sticker, max 30 seconds. */
export async function audioToStickerSound(ffmpeg, input) {
  let ogg;
  for (const bitrate of ['64k', '32k', '16k']) {
    ogg = await ffmpegToFile(ffmpeg, input, [
      '-t', String(MAX_SOUND_SECONDS), '-vn', '-ac', '1', '-ar', '48000',
      '-c:a', 'libopus', '-b:a', bitrate, '-f', 'ogg',
    ], 'out.ogg').catch((err) => {
      if (/does not contain any stream|matches no streams|Output file.*does not contain/i.test(err.message)) {
        throw new StickerError('no audio');
      }
      throw err;
    });
    if (ogg.length <= MAX_SOUND_BYTES) break;
  }
  // A video with no sound gives an Ogg with no audio packets: a few hundred bytes.
  if (ogg.length < 1000) throw new StickerError('no audio');
  return ogg;
}

/** Sticker → PNG image. Animated stickers give their first frame. */
export async function stickerToImage(ffmpeg, webp) {
  let still = webp;
  if (isAnimatedWebp(webp)) {
    // ffmpeg can't read animated WebP, so cut the first frame out as its own still WebP.
    const img = new WebP.Image();
    await img.load(webp);
    [still] = await img.demux({ buffers: true, frame: 0 });
  }
  return ffmpegToFile(ffmpeg, still, ['-frames:v', '1'], 'out.png');
}
