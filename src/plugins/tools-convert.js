// Media converters: animated sticker → video/GIF, video → MP3 or voice note, mute or reverse a video.
import { animatedStickerToMp4, VIDEO_OUT_ARGS } from './lib/tools-anim.js';
import { processAudio } from './lib/tools-audio.js';
import { MAX_MEDIA_SECONDS, ffmpegFile, mediaFailed, mediaJob } from './lib/tools-media.js';

const MAX_REVERSE_SECONDS = 30; // reversing keeps the whole clip in memory

/** Animated sticker → MP4 (sent as a video, or as a looping GIF). */
function stickerToVideoCommand({ name, aliases, desc, gif }) {
  return {
    name,
    aliases,
    desc,
    limit: 1,
    async run(ctx) {
      const job = await mediaJob(ctx, ['sticker']);
      if (!job) return false;
      try {
        const mp4 = await animatedStickerToMp4(job.ffmpeg, await job.media.download());
        if (!mp4) {
          await ctx.reply(`🖼️ That sticker isn't animated. Use \`${ctx.prefix}toimg\` to get it as a picture.`);
          return false;
        }
        await ctx.reply({ video: mp4, gif, caption: gif ? '' : '🎞️ Here is your video!' });
      } catch (err) {
        return mediaFailed(ctx, err);
      }
    },
  };
}

/** Re-encodes a video with extra filters. */
const videoArgs = (extra = []) => [...extra, ...VIDEO_OUT_ARGS.filter((a) => a !== '-an')];

export default {
  category: 'tools',
  commands: [
    stickerToVideoCommand({ name: 'tovideo', aliases: ['tomp4', 'tovid'], desc: 'Turn an animated sticker into a video', gif: false }),
    stickerToVideoCommand({ name: 'togif', aliases: [], desc: 'Turn an animated sticker into a looping GIF', gif: true }),
    {
      name: 'tomp3',
      aliases: ['toaudio'],
      desc: 'Get the sound of a video (or voice note) as an MP3',
      limit: 1,
      category: 'audio',
      async run(ctx) {
        const job = await mediaJob(ctx, ['video', 'audio']);
        if (!job) return false;
        try {
          await ctx.reply(await processAudio(job.ffmpeg, await job.media.download(), { ptt: false }));
        } catch (err) {
          return mediaFailed(ctx, err);
        }
      },
    },
    {
      name: 'tovn',
      aliases: ['toptt', 'tovoice'],
      desc: 'Turn audio or a video into a voice note',
      limit: 1,
      category: 'audio',
      async run(ctx) {
        const job = await mediaJob(ctx, ['audio', 'video']);
        if (!job) return false;
        try {
          await ctx.reply(await processAudio(job.ffmpeg, await job.media.download(), { ptt: true }));
        } catch (err) {
          return mediaFailed(ctx, err);
        }
      },
    },
    {
      name: 'mutevideo',
      aliases: ['removeaudio', 'nosound'],
      desc: 'Remove the sound from a video',
      limit: 1,
      async run(ctx) {
        const job = await mediaJob(ctx, ['video']);
        if (!job) return false;
        try {
          const input = await job.media.download();
          const before = ['-t', String(MAX_MEDIA_SECONDS)];
          // Copying the picture is instant; re-encode only if the file's format doesn't allow it.
          const out = await ffmpegFile(job.ffmpeg, input, { before, args: ['-an', '-c:v', 'copy', '-movflags', '+faststart'], out: 'out.mp4' })
            .catch(() => ffmpegFile(job.ffmpeg, input, { before, args: videoArgs(['-an']), out: 'out.mp4' }));
          await ctx.reply({ video: out, caption: '🔇 Sound removed.' });
        } catch (err) {
          return mediaFailed(ctx, err);
        }
      },
    },
    {
      name: 'reversevideo',
      aliases: ['revvideo', 'rewind'],
      desc: `Play a video backwards (first ${MAX_REVERSE_SECONDS} seconds)`,
      limit: 1,
      async run(ctx) {
        const job = await mediaJob(ctx, ['video']);
        if (!job) return false;
        try {
          const input = await job.media.download();
          const before = ['-t', String(MAX_REVERSE_SECONDS)];
          const args = videoArgs(['-c:a', 'aac', '-b:a', '128k']).map((a) => (a.startsWith('fps=') ? `reverse,${a}` : a));
          // Reverse the sound too; videos without sound fail with -af, so try again without it.
          const out = await ffmpegFile(job.ffmpeg, input, { before, args: ['-af', 'areverse', ...args], out: 'out.mp4' })
            .catch(() => ffmpegFile(job.ffmpeg, input, { before, args: ['-an', ...args], out: 'out.mp4' }));
          await ctx.reply({ video: out, caption: '⏪ Reversed!' });
        } catch (err) {
          return mediaFailed(ctx, err);
        }
      },
    },
  ],
};
