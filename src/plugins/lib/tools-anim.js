// Animated sticker → video. ffmpeg can't read animated WebP, so the frames are decoded with
// node-webpmux (it ships libwebp), put together here, saved as PNGs and joined by ffmpeg.
import fs from 'node:fs';
import path from 'node:path';
import WebP from 'node-webpmux';
import { ffmpegFile } from './tools-media.js';
import { COLOR, encodePng } from './tools-png.js';

const MIN_VIDEO_MS = 3000; // short stickers are looped to at least this long
const MAX_LOOPS = 4;

/** An RGBA canvas → RGB PNG, with see-through parts shown on a white background. */
export function canvasToPng(rgba, width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const a = rgba[i + 3] / 255;
      const o = row + 1 + x * 3;
      raw[o] = Math.round(rgba[i] * a + 255 * (1 - a));
      raw[o + 1] = Math.round(rgba[i + 1] * a + 255 * (1 - a));
      raw[o + 2] = Math.round(rgba[i + 2] * a + 255 * (1 - a));
    }
  }
  return encodePng(raw, width, height, COLOR.rgb, 1);
}

/** Draws one decoded frame onto the canvas (WebP rules: offsets are stored halved, blend or replace). */
export function drawFrame(canvas, cw, frame, pixels) {
  const fx = frame.x * 2;
  const fy = frame.y * 2;
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      const s = (y * frame.width + x) * 4;
      const d = ((fy + y) * cw + fx + x) * 4;
      if (d < 0 || d + 3 >= canvas.length) continue;
      const sa = pixels[s + 3] / 255;
      if (!frame.blend || sa === 1) {
        canvas[d] = pixels[s];
        canvas[d + 1] = pixels[s + 1];
        canvas[d + 2] = pixels[s + 2];
        canvas[d + 3] = pixels[s + 3];
        continue;
      }
      if (sa === 0) continue;
      const da = canvas[d + 3] / 255;
      const oa = sa + da * (1 - sa);
      for (let k = 0; k < 3; k += 1) canvas[d + k] = Math.round((pixels[s + k] * sa + canvas[d + k] * da * (1 - sa)) / oa);
      canvas[d + 3] = Math.round(oa * 255);
    }
  }
}

function clearRect(canvas, cw, frame) {
  for (let y = 0; y < frame.height; y += 1) {
    const start = ((frame.y * 2 + y) * cw + frame.x * 2) * 4;
    canvas.fill(0, start, start + frame.width * 4);
  }
}

/** Decodes an animated WebP into full PNG frames with their delays (ms). Returns null for a still WebP. */
export async function webpToPngFrames(webp) {
  await WebP.Image.initLib();
  const img = new WebP.Image();
  await img.load(webp);
  if (!img.hasAnim || !img.frames?.length) return null;
  const { width, height } = img;
  const canvas = new Uint8ClampedArray(width * height * 4);
  const out = [];
  let prev = null;
  for (let i = 0; i < img.frames.length; i += 1) {
    const frame = img.frames[i];
    if (prev?.dispose) clearRect(canvas, width, prev);
    drawFrame(canvas, width, frame, await img.getFrameData(i));
    out.push({ png: canvasToPng(canvas, width, height), delay: Math.max(20, frame.delay || 100) });
    prev = frame;
  }
  return { width, height, frames: out };
}

/** The concat list for ffmpeg: each frame shown for its delay, looped so short stickers last a while. */
export function concatList(frames) {
  const once = frames.reduce((t, f) => t + f.delay, 0);
  const loops = Math.max(1, Math.min(MAX_LOOPS, Math.ceil(MIN_VIDEO_MS / Math.max(1, once))));
  const lines = [];
  for (let l = 0; l < loops; l += 1) {
    frames.forEach((f, i) => lines.push(`file 'f${i}.png'`, `duration ${(f.delay / 1000).toFixed(3)}`));
  }
  lines.push(`file 'f${frames.length - 1}.png'`); // the concat demuxer needs the last frame again
  return lines.join('\n');
}

export const VIDEO_OUT_ARGS = [
  '-vf', 'fps=25,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-movflags', '+faststart', '-an',
];

/** Animated sticker → MP4. Returns null if the sticker isn't animated. */
export async function animatedStickerToMp4(ffmpeg, webp) {
  const decoded = await webpToPngFrames(webp);
  if (!decoded) return null;
  return ffmpegFile(ffmpeg, null, {
    out: 'out.mp4',
    inputs: (dir) => {
      decoded.frames.forEach((f, i) => fs.writeFileSync(path.join(dir, `f${i}.png`), f.png));
      const list = path.join(dir, 'list.txt');
      fs.writeFileSync(list, concatList(decoded.frames));
      return ['-f', 'concat', '-safe', '0', '-i', list];
    },
    args: VIDEO_OUT_ARGS,
  });
}
