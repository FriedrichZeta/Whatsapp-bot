// Text → sticker: !ttp (white outlined text), !attp (rainbow animated text), !brat (plain black on white).
import { setStickerInfo } from '../features/sticker-maker.js';
import { mediaFailed, needFfmpeg } from './lib/tools-media.js';
import { fontAvailable, renderTextSticker } from './lib/tools-textsticker.js';

const MAX_CHARS = { ttp: 80, attp: 60, brat: 150 };

function textStickerCommand({ name, aliases, desc }) {
  return {
    name,
    aliases,
    desc,
    usage: '<text>',
    limit: 1,
    async run(ctx) {
      const text = (ctx.text || ctx.quoted?.text || '').trim();
      if (!text) {
        await ctx.reply(`🎨 Type the sticker text: \`${ctx.prefix}${ctx.command} hello world\``);
        return false;
      }
      if ([...text].length > MAX_CHARS[name]) {
        await ctx.reply(`🎨 That's too long for a sticker (max ${MAX_CHARS[name]} characters).`);
        return false;
      }
      if (!fontAvailable()) {
        await ctx.reply("🎨 The sticker font is missing on this server (assets/fonts). Ask the bot owner to restore it.");
        return false;
      }
      const ffmpeg = await needFfmpeg(ctx);
      if (!ffmpeg) return false;
      try {
        const webp = await renderTextSticker(ffmpeg, name, text);
        const pack = ctx.config.stickers?.packName || ctx.config.botName || 'Stickers';
        await ctx.reply({ sticker: await setStickerInfo(webp, { pack, author: ctx.userName || '' }) });
      } catch (err) {
        return mediaFailed(ctx, err);
      }
    },
  };
}

export default {
  category: 'sticker',
  commands: [
    textStickerCommand({ name: 'ttp', aliases: ['texttosticker'], desc: 'Make a sticker from text (white with outline)' }),
    textStickerCommand({ name: 'attp', aliases: ['animtext'], desc: 'Make an animated rainbow text sticker' }),
    textStickerCommand({ name: 'brat', aliases: ['bratsticker'], desc: 'Make a plain black-on-white text sticker' }),
  ],
};
