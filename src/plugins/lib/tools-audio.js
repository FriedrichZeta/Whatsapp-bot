// Audio effects (one table) and the ffmpeg arguments to turn audio/video into MP3s and voice notes.
import { MAX_MEDIA_SECONDS, ffmpegFile, isVoiceNote } from './tools-media.js';

const SR = 44100;
/** Changes pitch by `factor`; tempo changes too unless `keepTempo`. */
const pitch = (factor, keepTempo = false) =>
  `aresample=${SR},asetrate=${Math.round(SR * factor)},aresample=${SR}${keepTempo ? `,${tempo(1 / factor)}` : ''}`;
/** atempo only takes 0.5-2 per step (older ffmpeg), so big changes are chained. */
function tempo(f) {
  const parts = [];
  let left = f;
  while (left > 2) {
    parts.push('atempo=2');
    left /= 2;
  }
  while (left < 0.5) {
    parts.push('atempo=0.5');
    left /= 0.5;
  }
  parts.push(`atempo=${Number(left.toFixed(4))}`);
  return parts.join(',');
}
// Keeps loud effects from clipping: peaks never go above this (about -1 dBFS).
const LIMIT = 'alimiter=limit=0.89:level=disabled';

/**
 * Every effect: command name, aliases, description and the ffmpeg audio filter.
 * stereo: the effect needs two channels, so it is always sent as MP3 (voice notes are mono).
 */
export const EFFECTS = [
  { name: 'bass', aliases: ['bassboost'], desc: 'Boost the bass', af: `bass=g=14:f=110:w=0.6,${LIMIT}` },
  { name: 'blown', aliases: ['distort'], desc: 'Blown-out speaker sound', af: `acrusher=level_in=4:level_out=1:bits=6:mode=log:aa=1,lowpass=f=5000,${LIMIT}` },
  { name: 'deep', aliases: ['deepvoice'], desc: 'Deeper voice, same speed', af: pitch(0.78, true) },
  // Very loud and crunchy, but capped by the limiter so it can't go past full scale.
  { name: 'earrape', aliases: ['loud'], desc: 'Very loud and crunchy (volume is capped)', af: `volume=8,acrusher=bits=8:mode=lin:mix=0.4,${LIMIT}` },
  { name: 'fast', aliases: ['speedup'], desc: 'Speed it up (1.5x)', af: tempo(1.5) },
  { name: 'fat', aliases: ['chubby'], desc: 'Low, slow and chunky', af: `${pitch(0.72)},${tempo(1.12)}` },
  { name: 'nightcore', aliases: ['nc'], desc: 'Higher and faster, nightcore style', af: pitch(1.25) },
  { name: 'reverse', aliases: ['reverseaudio'], desc: 'Play it backwards', af: 'areverse' },
  {
    name: 'robot',
    aliases: ['robotic'],
    desc: 'Robot voice',
    af: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
  },
  { name: 'slow', aliases: ['slowdown'], desc: 'Slow it down (0.75x)', af: tempo(0.75) },
  { name: 'smooth', aliases: ['soft'], desc: 'Softer and warmer, with a light echo', af: 'highpass=f=60,lowpass=f=4500,aecho=0.8:0.85:40|80:0.25|0.15' },
  { name: 'tupai', aliases: ['chipmunk', 'squirrel'], desc: 'Squeaky chipmunk voice', af: pitch(1.6, true) },
  { name: 'vibra', aliases: ['vibrato'], desc: 'Wobbly vibrato', af: 'vibrato=f=6:d=0.6' },
  { name: 'echo', aliases: ['gema'], desc: 'Echo, like in a big hall', af: 'aecho=0.8:0.9:250|500:0.4|0.25' },
  { name: '8d', aliases: ['8daudio'], desc: '8D audio: the sound circles your head (use earphones)', af: 'aformat=channel_layouts=stereo,apulsator=hz=0.125', stereo: true },
];

/** Volume filter for a percentage: 1-500. Anything louder than 100% gets the limiter. */
export function volumeFilter(percent) {
  const v = Number(percent) / 100;
  return v > 1 ? `volume=${v},${LIMIT}` : `volume=${v}`;
}

/** Output options: MP3, or an Ogg Opus voice note. */
export function audioOutArgs({ ptt = false, filter = null, seconds = MAX_MEDIA_SECONDS } = {}) {
  return [
    '-t', String(seconds), '-vn', '-map', '0:a:0',
    ...(filter ? ['-af', filter] : []),
    ...(ptt
      ? ['-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg']
      : ['-ar', String(SR), '-c:a', 'libmp3lame', '-b:a', '160k']),
  ];
}

/**
 * Runs an audio job and builds the reply. Voice notes come back as voice notes, everything else as MP3.
 * @returns {Promise<object>} the reply ({audio, ptt, mimetype})
 */
export async function processAudio(ffmpeg, input, { filter = null, before = [], ptt, stereo = false, seconds } = {}) {
  const asVoice = ptt ?? (isVoiceNote(input) && !stereo);
  const out = await ffmpegFile(ffmpeg, input, {
    before,
    args: audioOutArgs({ ptt: asVoice, filter, seconds }),
    out: asVoice ? 'out.ogg' : 'out.mp3',
  });
  return asVoice
    ? { audio: out, ptt: true, mimetype: 'audio/ogg; codecs=opus' }
    : { audio: out, mimetype: 'audio/mpeg' };
}
