// Voice and music effects: reply to a voice note, song or video with !bass, !nightcore, !8d...
// Plus !cutaudio to trim and !volume to make it louder or quieter. The effects live in lib/tools-audio.js.
import { EFFECTS, processAudio, volumeFilter } from './lib/tools-audio.js';
import { MAX_MEDIA_SECONDS, mediaFailed, mediaHint, mediaJob, parseTimestamp, pickMedia } from './lib/tools-media.js';

const TYPES = ['audio', 'video'];

function effectCommand(effect) {
  return {
    name: effect.name,
    aliases: effect.aliases,
    desc: effect.desc,
    limit: 1,
    async run(ctx) {
      const job = await mediaJob(ctx, TYPES);
      if (!job) return false;
      try {
        await ctx.reply(await processAudio(job.ffmpeg, await job.media.download(), { filter: effect.af, stereo: effect.stereo }));
      } catch (err) {
        return mediaFailed(ctx, err);
      }
    },
  };
}

/** "!cutaudio 0:30 1:15" → {start, end} in seconds, or {error}. */
export function parseCut(args) {
  if (args.length < 2) return { error: 'usage' };
  const start = parseTimestamp(args[0]);
  const end = parseTimestamp(args[1]);
  if (start === null || end === null) return { error: 'usage' };
  if (end <= start) return { error: 'order' };
  if (end - start > MAX_MEDIA_SECONDS) return { error: 'long' };
  return { start, end };
}

export default {
  category: 'audio',
  commands: [
    ...EFFECTS.map(effectCommand),
    {
      name: 'cutaudio',
      aliases: ['trim', 'potongaudio'],
      desc: 'Cut a part out of audio or a video, e.g. 0:30 to 1:15',
      usage: '<start> <end>',
      limit: 1,
      async run(ctx) {
        const cut = parseCut(ctx.args);
        if (cut.error) {
          const why = {
            usage: `✂️ Give a start and end time, like \`${ctx.prefix}cutaudio 0:30 1:15\` or \`${ctx.prefix}cutaudio 10 25\` (seconds).`,
            order: '✂️ The end time must be after the start time.',
            long: `✂️ The cut can be at most ${MAX_MEDIA_SECONDS / 60} minutes long.`,
          }[cut.error];
          await ctx.reply(pickMedia(ctx, TYPES) ? why : `${why}\n${mediaHint(ctx, TYPES, '<start> <end>')}`);
          return false;
        }
        const job = await mediaJob(ctx, TYPES, '<start> <end>');
        if (!job) return false;
        try {
          const reply = await processAudio(job.ffmpeg, await job.media.download(), {
            before: ['-ss', String(cut.start)],
            seconds: cut.end - cut.start,
          });
          // A start past the end of the file gives an almost empty file.
          if (reply.audio.length < 1500) {
            await ctx.reply("✂️ There's no sound in that part. Is the start time past the end?");
            return false;
          }
          await ctx.reply(reply);
        } catch (err) {
          return mediaFailed(ctx, err);
        }
      },
    },
    {
      name: 'volume',
      aliases: ['vol'],
      desc: 'Make audio louder or quieter (1-500%)',
      usage: '<percent>',
      limit: 1,
      async run(ctx) {
        const pct = Number(String(ctx.args[0] || '').replace('%', ''));
        if (!Number.isFinite(pct) || pct < 1 || pct > 500) {
          await ctx.reply(`🔊 Give a volume from 1 to 500 percent, like \`${ctx.prefix}volume 200\` (louder) or \`${ctx.prefix}volume 50\` (quieter).`);
          return false;
        }
        const job = await mediaJob(ctx, TYPES, '<percent>');
        if (!job) return false;
        try {
          await ctx.reply(await processAudio(job.ffmpeg, await job.media.download(), { filter: volumeFilter(pct) }));
        } catch (err) {
          return mediaFailed(ctx, err);
        }
      },
    },
  ],
};
