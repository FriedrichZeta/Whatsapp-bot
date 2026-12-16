// Sticker commands: make stickers, stickers with sound, sticker → image, and renaming a sticker's pack.
import { createLimiter } from './limit.js';
import {
  StickerError, imageToSticker, videoToSticker, audioToStickerSound, stickerToImage, setStickerInfo,
} from './sticker-maker.js';

const COMMANDS = ['sticker', 'stickeraudio', 'toimg', 'take'];
const ALIASES = {
  s: 'sticker', stiker: 'sticker', stick: 'sticker', stk: 'sticker',
  sa: 'stickeraudio', sas: 'stickeraudio', ssound: 'stickeraudio', soundsticker: 'stickeraudio',
  stickersound: 'stickeraudio', stikeraudio: 'stickeraudio', audiosticker: 'stickeraudio',
  toimage: 'toimg', topng: 'toimg',
  wm: 'take', steal: 'take', rename: 'take',
};

const SOUND_MEMORY_MS = 5 * 60 * 1000;
const MAX_VIDEO_BYTES = 30 * 1024 * 1024;

/**
 * Media attached to a message. The WhatsApp side fills these in:
 *   msg.attachments = { self: Media | null, quoted: Media | null }
 *   Media = { type: 'image'|'video'|'sticker'|'audio', size?: number, download(): Promise<Buffer> }
 * `self` is media sent with the command (as the caption), `quoted` is the message it replies to.
 */
function pick(attachments = {}, types) {
  for (const m of [attachments.self, attachments.quoted]) if (m && types.includes(m.type)) return m;
  return null;
}

/** "My Pack | My Name" → { pack, author } */
function parsePackInfo(rest, defaults) {
  const text = rest.trim();
  if (!text) return defaults;
  const [pack, author] = text.split('|').map((s) => s.trim());
  return { pack: pack || defaults.pack, author: author ?? defaults.author };
}

export function createStickerCommands({ ffmpeg, packName = 'WhatsApp Bot', maxConcurrent = 2, maxSeconds = 8 }) {
  const limit = createLimiter(maxConcurrent);
  const pendingSounds = new Map(); // userId → { sound, expires }

  const resolve = (name) => (COMMANDS.includes(name) ? name : ALIASES[name]) || null;

  function helpText(x) {
    return [
      '🎨 *STICKERS*',
      `${x}sticker · send or reply to a photo, video or GIF`,
      `${x}sticker Pack | Author · same, with your own pack name`,
      `${x}sa · sticker with sound 🔊 (see below)`,
      `${x}toimg · reply to a sticker to get the image`,
      `${x}take Pack | Author · reply to a sticker to rename its pack`,
      '',
      '🔊 *Sticker with sound*',
      `• Reply to a video with ${x}sa → sticker that plays the video's sound`,
      `• Send a photo with caption ${x}sa while replying to a voice note or song`,
      `• Or: reply to a voice note/song with ${x}sa, then reply to a photo, video or sticker with ${x}sa`,
    ].join('\n');
  }

  async function needFfmpeg() {
    const f = await ffmpeg();
    if (!f) throw new StickerError('no ffmpeg');
    return f;
  }

  async function toSticker(media, info) {
    if (media.type === 'video' && media.size > MAX_VIDEO_BYTES) throw new StickerError('too big');
    const buf = await media.download();
    if (media.type === 'sticker') return setStickerInfo(buf, info);
    const f = await needFfmpeg();
    return media.type === 'video' ? videoToSticker(f, buf, info, { maxSeconds }) : imageToSticker(f, buf, info);
  }

  function savedSound(userId) {
    const saved = pendingSounds.get(userId);
    if (!saved) return null;
    if (saved.expires < Date.now()) {
      pendingSounds.delete(userId);
      return null;
    }
    return saved.sound;
  }

  const commands = {
    async sticker({ msg, rest, send, defaults, prefix }) {
      const media = pick(msg.attachments, ['image', 'video', 'sticker']);
      if (!media) {
        return send({ text: `🎨 Send a photo, video or GIF with the caption \`${prefix}sticker\`, or reply to one with it.` });
      }
      const sticker = await limit(() => toSticker(media, parsePackInfo(rest, defaults)));
      return send({ sticker });
    },

    async stickeraudio({ msg, rest, send, defaults, prefix }) {
      const visual = pick(msg.attachments, ['image', 'video', 'sticker']);
      const audioMedia = pick(msg.attachments, ['audio']);

      // Step 1 of the two-step way: remember the sound for a few minutes.
      if (audioMedia && !visual) {
        const f = await needFfmpeg();
        const sound = await limit(async () => audioToStickerSound(f, await audioMedia.download()));
        pendingSounds.set(msg.userId, { sound, expires: Date.now() + SOUND_MEMORY_MS });
        return send({ text: `🔊 Sound saved! Now reply to a photo, video or sticker with \`${prefix}sa\` within 5 minutes.` });
      }
      if (!visual) {
        return send({ text: helpText(prefix).split('\n').slice(-4).join('\n') });
      }

      const info = parsePackInfo(rest, defaults);
      const result = await limit(async () => {
        const f = await needFfmpeg();
        let sound = audioMedia ? await audioToStickerSound(f, await audioMedia.download()) : savedSound(msg.userId);
        let visualBuffer;
        if (!sound && visual.type === 'video') {
          // Use the video's own soundtrack.
          if (visual.size > MAX_VIDEO_BYTES) throw new StickerError('too big');
          visualBuffer = await visual.download();
          sound = await audioToStickerSound(f, visualBuffer);
        }
        if (!sound) return null;
        let sticker;
        if (visual.type === 'sticker') sticker = await setStickerInfo(await visual.download(), info);
        else if (visual.type === 'video') sticker = await videoToSticker(f, visualBuffer || (await visual.download()), info, { maxSeconds });
        else sticker = await imageToSticker(f, await visual.download(), info);
        return { sticker, sound };
      });
      if (!result) {
        return send({
          text: `🔊 No sound to add. Reply to a voice note or song with \`${prefix}sa\` first, then try again.`,
        });
      }
      pendingSounds.delete(msg.userId);
      return send(result);
    },

    async toimg({ msg, send, prefix }) {
      const media = pick(msg.attachments, ['sticker']);
      if (!media) return send({ text: `🖼️ Reply to a sticker with \`${prefix}toimg\`.` });
      const f = await needFfmpeg();
      const image = await limit(async () => stickerToImage(f, await media.download()));
      return send({ image });
    },

    async take({ msg, rest, send, defaults, prefix }) {
      const media = pick(msg.attachments, ['sticker']);
      if (!media) return send({ text: `🏷️ Reply to a sticker with \`${prefix}take Pack | Author\`.` });
      const sticker = await setStickerInfo(await media.download(), parsePackInfo(rest, defaults));
      return send({ sticker });
    },
  };

  async function run(name, rest, msg, send, prefix) {
    const defaults = { pack: packName, author: msg.userName || '' };
    try {
      await commands[resolve(name)]({ msg, rest, send, defaults, prefix });
    } catch (err) {
      const reason = err instanceof StickerError ? err.message : '';
      const text = {
        'too big': '❌ That video is too long or too detailed for a sticker. Try a shorter clip (under 8 seconds works best).',
        'no audio': `❌ That has no sound. Reply to a voice note or song with \`${prefix}sa\` first, then try again.`,
        'no ffmpeg': '❌ Stickers need ffmpeg, which is missing on this server. Run `npm install` again, or install ffmpeg.',
      }[reason];
      if (!text) console.error('Sticker failed:', err);
      await send({ text: text || "❌ Couldn't make that sticker. Try another photo or video." });
    }
  }

  return { has: (name) => Boolean(resolve(name)), run, helpText };
}
