// Shared helpers for the media commands (image, video and audio tools): finding the photo/video
// someone sent or replied to, checking ffmpeg is there, and running ffmpeg on temporary files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from '../../features/ffmpeg.js';

export const MAX_INPUT_BYTES = 50 * 1024 * 1024; // don't download anything bigger than this
export const MAX_MEDIA_SECONDS = 10 * 60; // audio/video tools only work on the first 10 minutes

/** A problem we can show the user as-is. */
export class MediaError extends Error {}

const NAMES = { image: 'photo', video: 'video', sticker: 'sticker', audio: 'voice note or song' };

/** The attachment of one of these types: the one sent with the command first, else the replied-to one. */
export function pickMedia(ctx, types) {
  const { self, quoted } = ctx.attachments || {};
  return [self, quoted].find((m) => m && types.includes(m.type)) || null;
}

/** Explains how to use a media command. */
export function mediaHint(ctx, types, usage = '') {
  const names = types.map((t) => NAMES[t] || t);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];
  const what = `${/^[aeiou]/.test(list) ? 'an' : 'a'} ${list}`;
  const cmd = `${ctx.prefix}${ctx.command}${usage ? ` ${usage}` : ''}`;
  return `📎 Send ${what} with \`${cmd}\` as the caption, or reply to one with \`${cmd}\`.`;
}

/**
 * Gets the attachment and a working ffmpeg, or replies why not (and returns null).
 * @returns {Promise<{media: object, ffmpeg: string} | null>}
 */
export async function mediaJob(ctx, types, usage = '') {
  const media = pickMedia(ctx, types);
  if (!media) {
    await ctx.reply(mediaHint(ctx, types, usage));
    return null;
  }
  if (media.size && media.size > MAX_INPUT_BYTES) {
    await ctx.reply(`📦 That file is too big (max ${MAX_INPUT_BYTES / 1024 / 1024} MB).`);
    return null;
  }
  const ffmpeg = await needFfmpeg(ctx);
  return ffmpeg ? { media, ffmpeg } : null;
}

/** Returns the ffmpeg path, or tells the user it isn't installed and returns null. */
export async function needFfmpeg(ctx) {
  const ffmpeg = await Promise.resolve(ctx.services?.ffmpeg?.()).catch(() => null);
  if (!ffmpeg) {
    await ctx.reply("🛠️ ffmpeg isn't installed on this server, so media tools don't work yet. The bot owner needs to install ffmpeg.");
    return null;
  }
  return ffmpeg;
}

/** Runs fn with a fresh temporary folder, removed afterwards. */
export async function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-tools-'));
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Makes a path safe to use inside an ffmpeg filter option, e.g. ass=filename='...'. */
export function filterPath(p) {
  return `'${String(p).replace(/\\/g, '/').replace(/'/g, "'\\''").replace(/:/g, '\\:')}'`;
}

/**
 * Runs ffmpeg on one input buffer and returns the output file.
 * @param {string} ffmpeg
 * @param {Buffer|null} input written to a temp file and given as the first -i (null: no input file)
 * @param {object} o
 * @param {string[]} [o.before] options before -i (e.g. -ss)
 * @param {string[]} o.args output options
 * @param {string} o.out output file name (its extension picks the format)
 * @param {(dir: string) => string[]} [o.inputs] replaces the default `-i <input>` (for lavfi sources...)
 * @param {Buffer} [o.stdin]
 */
export async function ffmpegFile(ffmpeg, input, { before = [], args = [], out, inputs, stdin, timeoutMs = 180000 }) {
  return withTempDir(async (dir) => {
    const inFile = path.join(dir, 'in');
    const outFile = path.join(dir, out);
    if (input) fs.writeFileSync(inFile, input);
    const inArgs = inputs ? inputs(dir) : [...before, '-i', inFile];
    const res = await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...inArgs, ...args, outFile], {
      timeoutMs,
      input: stdin,
    });
    if (res.code !== 0 || !fs.existsSync(outFile) || fs.statSync(outFile).size === 0) {
      const err = res.stderr.trim();
      if (/does not contain any stream|matches no streams|Output file.*does not contain/i.test(err)) {
        throw new MediaError('That file has no sound.');
      }
      if (/No such filter|Unknown encoder|Encoder not found/i.test(err)) {
        throw new MediaError("This server's ffmpeg is missing a feature this command needs.");
      }
      if (/Invalid data found|could not find codec|moov atom not found/i.test(err)) {
        throw new MediaError("I couldn't read that file.");
      }
      throw new Error(`ffmpeg failed: ${err.slice(-300) || `exit code ${res.code}`}`);
    }
    return fs.readFileSync(outFile);
  });
}

/** Turns a failed media job into a reply. Returns false so no limit is charged. */
export async function mediaFailed(ctx, err) {
  if (err instanceof MediaError) await ctx.reply(`⚠️ ${err.message}`);
  else {
    console.error(`Media tool !${ctx.command} failed:`, err?.message || err);
    await ctx.reply("❌ Sorry, I couldn't process that file. Try another one.");
  }
  return false;
}

/** Is this an Ogg Opus file (a WhatsApp voice note)? */
export const isVoiceNote = (buf) => buf.toString('latin1', 0, 4) === 'OggS' && buf.includes(Buffer.from('OpusHead'));

/** "90", "1:30", "01:02:03", "1m30s", "1.5" → seconds, or null. */
export function parseTimestamp(s) {
  const t = String(s || '').trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(t)) {
    const parts = t.split(':').map(Number);
    if (parts.slice(1).some((p) => p >= 60)) return null;
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?$/);
  if (m && (m[1] || m[2] || m[3])) return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  return null;
}

export function formatBytes(n) {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
