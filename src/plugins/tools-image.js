// Photo tools: resize, mirror, grayscale, blur, invert, rotate, compress. Work on photos and stickers.
import { stickerToImage } from '../features/sticker-maker.js';
import { ffmpegFile, formatBytes, mediaFailed, mediaJob } from './lib/tools-media.js';

const MAX_SIDE = 4096;

/**
 * Turns a tool's arguments into an ffmpeg video filter.
 * @returns {{filter?: string, quality?: number, error?: string, label?: string}}
 */
export function imageFilter(tool, args = []) {
  const a = (args[0] || '').toLowerCase();
  switch (tool) {
    case 'resize': {
      const m = a.match(/^(\d{1,5})(?:[x×*:](\d{1,5}))?$/);
      if (!m) return { error: 'size' };
      const w = Number(m[1]);
      const h = m[2] ? Number(m[2]) : null;
      if ([w, h ?? w].some((n) => n < 16 || n > MAX_SIDE)) return { error: 'range' };
      return { filter: `scale=${w}:${h ?? -1}:flags=lanczos`, label: h ? `${w}×${h}` : `${w}px wide` };
    }
    case 'mirror':
      return ['v', 'vertical', 'up', 'atas'].includes(a) ? { filter: 'vflip' } : { filter: 'hflip' };
    case 'grayscale':
      return { filter: 'hue=s=0' };
    case 'blur': {
      const n = a ? Number(a) : 10;
      if (!Number.isFinite(n) || n < 1 || n > 50) return { error: 'blur' };
      return { filter: `gblur=sigma=${n}`, label: `strength ${n}` };
    }
    case 'invert':
      return { filter: 'negate' };
    case 'rotate': {
      const deg = (((a ? Number(a) : 90) % 360) + 360) % 360;
      const filters = { 90: 'transpose=clock', 180: 'hflip,vflip', 270: 'transpose=cclock' };
      return filters[deg] ? { filter: filters[deg], label: `${deg}°` } : { error: 'rotate' };
    }
    case 'compress': {
      const level = a ? Number(a) : 6;
      if (!Number.isInteger(level) || level < 1 || level > 10) return { error: 'compress' };
      // JPEG quality scale: 2 (best) .. 31 (worst). Big photos are also scaled down a bit.
      return { filter: "scale='min(iw,1600)':-2", quality: Math.round(4 + level * 2.7), label: `level ${level}` };
    }
    default:
      return { error: 'unknown' };
  }
}

const TOOLS = [
  { name: 'resize', aliases: ['scale'], desc: 'Resize a photo, e.g. 512x512 (or just a width)', usage: '<width>x<height>', emoji: '📐' },
  { name: 'mirror', aliases: ['cermin'], desc: 'Mirror a photo left-right (add "v" to flip upside down)', usage: '[v]', emoji: '🪞' },
  { name: 'grayscale', aliases: ['gray', 'bw', 'hitamputih'], desc: 'Make a photo black and white', emoji: '🌑' },
  { name: 'blur', aliases: ['buram'], desc: 'Blur a photo (strength 1-50)', usage: '[strength]', emoji: '🌫️' },
  { name: 'invert', aliases: ['negative'], desc: 'Invert the colours of a photo', emoji: '🔁' },
  { name: 'rotate', aliases: ['putar'], desc: 'Rotate a photo 90, 180 or 270 degrees', usage: '[90|180|270]', emoji: '🔃' },
  { name: 'compress', aliases: ['kompres'], desc: 'Make a photo smaller (lower quality JPEG, level 1-10)', usage: '[level]', emoji: '🗜️' },
];

const ERRORS = {
  size: (x) => `Give a size like \`${x}resize 512x512\` or just a width: \`${x}resize 800\`.`,
  range: () => `Sizes must be between 16 and ${MAX_SIDE} pixels.`,
  blur: (x) => `Blur strength is 1 to 50, like \`${x}blur 15\`.`,
  rotate: (x) => `Rotate by 90, 180 or 270 degrees, like \`${x}rotate 180\`.`,
  compress: (x) => `Level is 1 (light) to 10 (tiny file), like \`${x}compress 8\`.`,
};

function imageCommand(tool) {
  return {
    ...tool,
    limit: 1,
    async run(ctx) {
      const opts = imageFilter(tool.name, ctx.args);
      if (opts.error) {
        await ctx.reply(`${tool.emoji} ${ERRORS[opts.error]?.(ctx.prefix) || 'That option is not valid.'}`);
        return false;
      }
      const job = await mediaJob(ctx, ['image', 'sticker'], tool.usage);
      if (!job) return false;
      try {
        let input = await job.media.download();
        const fromSticker = job.media.type === 'sticker';
        if (fromSticker) input = await stickerToImage(job.ffmpeg, input);
        const jpeg = tool.name === 'compress' || !fromSticker; // stickers keep their transparency as PNG
        const out = await ffmpegFile(job.ffmpeg, input, {
          args: ['-vf', opts.filter, '-frames:v', '1', '-update', '1', ...(jpeg ? ['-q:v', String(opts.quality ?? 3)] : [])],
          out: jpeg ? 'out.jpg' : 'out.png',
        });
        let caption = `${tool.emoji} Done${opts.label ? ` (${opts.label})` : ''}!`;
        if (tool.name === 'compress') caption = `${tool.emoji} ${formatBytes(input.length)} → ${formatBytes(out.length)} (${opts.label})`;
        await ctx.reply({ image: out, caption });
      } catch (err) {
        return mediaFailed(ctx, err);
      }
    },
  };
}

export default {
  category: 'tools',
  commands: TOOLS.map(imageCommand),
};
