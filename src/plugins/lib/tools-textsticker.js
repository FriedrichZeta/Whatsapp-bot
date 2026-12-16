// Text → sticker pictures, drawn by ffmpeg's subtitle renderer (libass) with a bundled font
// (assets/fonts, SIL Open Font License), so it works on servers that have no fonts installed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpegFile, filterPath } from './tools-media.js';

export const FONT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/fonts');
export const FONT_NAME = 'Liberation Sans';
const SIZE = 512;

export const fontAvailable = () => fs.existsSync(path.join(FONT_DIR, 'LiberationSans-Regular.ttf'));

/** Makes user text safe inside an ASS subtitle line (no override tags, real line breaks). */
export function assText(text) {
  return String(text)
    .replace(/\\/g, '/')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, '\\N');
}

/** A font size that lets the text fill the square without overflowing. */
export function fitFontSize(text, { max = 150, min = 26, box = 450 } = {}) {
  const lines = String(text).split('\n');
  const chars = Math.max(1, lines.join(' ').length);
  const longestWord = Math.max(1, ...lines.flatMap((l) => l.split(/\s+/)).map((w) => [...w].length));
  const byWord = box / (longestWord * 0.6); // the longest word fits on one line
  const byArea = Math.sqrt((box * box) / (chars * 0.6 * 1.3)); // all the text fits in the box
  return Math.round(Math.max(min, Math.min(max, byWord, byArea, box / (lines.length * 1.25))));
}

const RAINBOW = ['&H0000FF&', '&H0080FF&', '&H00FFFF&', '&H00FF00&', '&HFFFF00&', '&HFF0000&', '&HFF00FF&'];

/**
 * Builds the .ass subtitle file for a style: 'ttp' | 'attp' | 'brat'.
 * mask: everything white, used as the transparency of see-through stickers (libass can't write alpha).
 */
export function buildAss(style, text, { mask = false } = {}) {
  const brat = style === 'brat';
  const size = fitFontSize(text, brat ? { max: 120, box: 460 } : {});
  // Colours are &HAABBGGRR. ttp/attp: white text, black outline, centred. brat: black on white, top left.
  const st = brat
    ? `Style: T,${FONT_NAME},${size},&H00000000,&H00000000,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,26,26,26,1`
    : `Style: T,${FONT_NAME},${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(size / 14))},0,5,20,20,20,1`;
  let tags = brat ? '{\\blur1.2}' : '';
  if (mask) return buildAssLines(st.replace(/&H00[0-9A-F]{6}/g, '&H00FFFFFF'), '', text);
  if (style === 'attp') {
    const step = 250;
    tags = `{\\c${RAINBOW[0]}${RAINBOW.slice(1).map((c, i) => `\\t(${i * step},${(i + 1) * step},\\c${c})`).join('')}}`;
  }
  return buildAssLines(st, tags, text);
}

function buildAssLines(st, tags, text) {
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${SIZE}`,
    `PlayResY: ${SIZE}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    st,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    `Dialogue: 0,0:00:00.00,0:00:10.00,T,,0,0,0,,${tags}${assText(text)}`,
    '',
  ].join('\n');
}

/**
 * ffmpeg arguments that draw the text; the .ass files and fonts are given as paths.
 * See-through styles draw the text on black, draw a white mask of it, and use the mask as alpha.
 */
export function textStickerArgs(style, assFile, maskFile, fontDir = FONT_DIR) {
  const animated = style === 'attp';
  const opaque = style === 'brat';
  const bg = opaque ? 'white' : 'black';
  const seconds = animated ? (RAINBOW.length * 250) / 1000 : 0.1;
  const src = `color=c=${bg}:s=${SIZE}x${SIZE}:r=${animated ? 12 : 10}:d=${seconds},format=rgb24`;
  const ass = (f) => `ass=filename=${filterPath(f)}:fontsdir=${filterPath(fontDir)}`;
  const graph = opaque
    ? `[0:v]${ass(assFile)}[out]`
    : `[0:v]split[a][b];[a]${ass(assFile)}[c];[b]${ass(maskFile)},format=gray[m];[c][m]alphamerge,format=rgba[out]`;
  return {
    inputs: ['-f', 'lavfi', '-i', src],
    args: [
      '-filter_complex', graph, '-map', '[out]',
      ...(animated ? ['-loop', '0'] : ['-frames:v', '1']),
      '-c:v', 'libwebp', '-lossless', '0', '-q:v', '75', '-preset', animated ? 'default' : 'picture',
    ],
  };
}

/** Renders the text sticker as WebP (no pack info yet). */
export async function renderTextSticker(ffmpeg, style, text) {
  return ffmpegFile(ffmpeg, null, {
    out: 'out.webp',
    // The .ass file lives in the job's temp folder, so the input and output options are built here.
    inputs: (dir) => {
      const assFile = path.join(dir, 'text.ass');
      const maskFile = path.join(dir, 'mask.ass');
      fs.writeFileSync(assFile, buildAss(style, text));
      fs.writeFileSync(maskFile, buildAss(style, text, { mask: true }));
      const { inputs, args } = textStickerArgs(style, assFile, maskFile);
      return [...inputs, ...args];
    },
  });
}
