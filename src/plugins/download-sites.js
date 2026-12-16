// More downloads through the bot's yt-dlp downloader (src/features/downloader.js): Facebook, X/Twitter,
// SoundCloud, Pinterest, Reddit, Vimeo, Spotify (matched on YouTube) and a YouTube search list.
import { createLimiter } from '../features/limit.js';
import { request, enc } from './lib/net-http.js';
import { createYtSearch } from './lib/net-ytdlp.js';

const isUrl = (s) => /^https?:\/\/\S+$/i.test(s || '');

export const SITES = {
  facebook: { name: 'Facebook', re: /^https?:\/\/((www|m|web|mbasic|business)\.)?(facebook\.com|fb\.watch|fb\.com)\//i },
  twitter: { name: 'X (Twitter)', re: /^https?:\/\/((www|mobile|m)\.)?(twitter\.com|x\.com)\/|^https?:\/\/t\.co\//i },
  soundcloud: { name: 'SoundCloud', re: /^https?:\/\/((www|m|on)\.)?soundcloud\.com\/|^https?:\/\/snd\.sc\//i },
  pinterest: { name: 'Pinterest', re: /^https?:\/\/(([a-z]{2,3}|www)\.)?pinterest\.[a-z.]{2,7}\/|^https?:\/\/pin\.it\//i },
  reddit: { name: 'Reddit', re: /^https?:\/\/((www|old|new|m|np|v)\.)?(reddit\.com|redd\.it)\/|^https?:\/\/redd\.it\//i },
  vimeo: { name: 'Vimeo', re: /^https?:\/\/((www|player)\.)?vimeo\.com\//i },
  spotify: { name: 'Spotify', re: /^https?:\/\/open\.spotify\.com\/(intl-[a-z-]+\/)?track\/[A-Za-z0-9]+/i },
};

/** Checks a link for a site. Returns { ok, link } or { ok: false, error } (error text needs the prefix). */
export function checkLink(text, site, prefix = '!') {
  const link = (text || '').trim().split(/\s+/)[0];
  if (!link) return { ok: false, error: 'usage' };
  if (!isUrl(link)) return { ok: false, error: '🔗 Please send a full link starting with https://' };
  if (!SITES[site].re.test(link)) {
    const extra = site === 'spotify' ? ' Only single track links work (open.spotify.com/track/...).' : ` Try \`${prefix}dl <link>\` for other sites.`;
    return { ok: false, error: `🔗 That link isn't from ${SITES[site].name}.${extra}` };
  }
  return { ok: true, link };
}

const busy = new Set();
let slot = null; // created on first use with the configured number of parallel downloads

const safeName = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '').slice(0, 80).trim() || 'video';

/** Downloads and sends one file, like the built-in download commands do. Returns true if something was sent. */
async function deliver(ctx, target, { audio = false, label, maxSeconds = 0, note = '' }) {
  const downloader = ctx.services.downloader;
  if (!downloader) {
    await ctx.reply('📥 Downloads are turned off on this bot.');
    return false;
  }
  if (busy.has(ctx.userId)) {
    await ctx.reply('⏳ Your previous download is still going. Wait for it to finish first.');
    return false;
  }
  const dl = ctx.config.downloads || {};
  slot ||= createLimiter(dl.maxConcurrent || 2);
  busy.add(ctx.userId);
  try {
    await ctx.reply(`⏳ Downloading ${label}...`);
    const result = await slot(() => downloader.download(target, { audio, maxSeconds }));
    if (!result.ok) {
      await ctx.reply(`❌ ${result.error}`);
      return false;
    }
    try {
      if (audio) {
        const mimetype = result.ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
        await ctx.reply({ audio: result.file, mimetype, title: result.title });
        await ctx.reply(`🎵 *${result.title}*${note}`);
      } else {
        const asDocument = result.size > (dl.maxVideoMB || 64) * 1024 * 1024;
        await ctx.reply({ video: result.file, caption: `🎬 ${result.title}${note}`, asDocument, fileName: `${safeName(result.title)}.${result.ext}` });
      }
    } finally {
      result.cleanup?.();
    }
    return true;
  } catch (err) {
    console.error(`Download failed (${ctx.command}):`, err);
    await ctx.reply('❌ Something went wrong with the downloader. Try again later.');
    return false;
  } finally {
    busy.delete(ctx.userId);
  }
}

function siteCommand({ name, aliases, site, audio = false, label, example }) {
  return {
    name,
    aliases,
    desc: `Download ${audio ? 'audio' : 'a video'} from ${SITES[site].name}`,
    usage: '<link>',
    example: `${name} ${example}`,
    limit: 1,
    async run(ctx) {
      const check = checkLink(ctx.text, site, ctx.prefix);
      if (!check.ok) {
        await ctx.reply(check.error === 'usage' ? `📥 Usage: \`${ctx.prefix}${name} <link>\`\nExample: \`${ctx.prefix}${name} ${example}\`` : check.error);
        return false;
      }
      return deliver(ctx, check.link, { audio, label });
    },
  };
}

/** Song title (and artist when given) of a Spotify track link, from Spotify's public oEmbed. */
export async function spotifyTitle(ctx, link) {
  const r = await request(ctx, `https://open.spotify.com/oembed?url=${enc(link)}`, { service: 'Spotify' });
  if (!r.ok || !r.data?.title) return null;
  return [r.data.title, r.data.author_name].filter(Boolean).join(' ');
}

const mmss = (s) => (s == null ? 'live' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

let defaultSearch = null;
function searchFor(ctx) {
  if (ctx.services.ytSearch) return ctx.services.ytSearch;
  const dl = ctx.config.downloads || {};
  defaultSearch ||= createYtSearch({ ytDlpPath: dl.ytDlpPath, cookiesFile: dl.cookiesFile, downloader: ctx.services.downloader });
  return defaultSearch;
}

export default {
  category: 'download',
  commands: [
    siteCommand({ name: 'fb', aliases: ['facebook', 'fbdl'], site: 'facebook', label: 'Facebook video', example: 'https://www.facebook.com/watch?v=123' }),
    siteCommand({ name: 'twitter', aliases: ['x', 'xdl', 'twdl', 'tw'], site: 'twitter', label: 'X/Twitter video', example: 'https://x.com/user/status/123' }),
    siteCommand({ name: 'soundcloud', aliases: ['sc', 'scdl'], site: 'soundcloud', audio: true, label: 'SoundCloud audio', example: 'https://soundcloud.com/artist/track' }),
    siteCommand({ name: 'pinterest', aliases: ['pin', 'pindl'], site: 'pinterest', label: 'Pinterest video', example: 'https://pin.it/abc123' }),
    siteCommand({ name: 'reddit', aliases: ['redditdl'], site: 'reddit', label: 'Reddit video', example: 'https://www.reddit.com/r/videos/comments/abc/title/' }),
    siteCommand({ name: 'vimeo', aliases: ['vimeodl'], site: 'vimeo', label: 'Vimeo video', example: 'https://vimeo.com/123456' }),
    {
      name: 'spotify',
      aliases: ['spotifydl', 'spdl'],
      desc: 'Send a Spotify song (found on YouTube by its title)',
      usage: '<track link>',
      limit: 1,
      async run(ctx) {
        const check = checkLink(ctx.text, 'spotify', ctx.prefix);
        if (!check.ok) {
          await ctx.reply(check.error === 'usage' ? `🎧 Usage: \`${ctx.prefix}spotify <track link>\`\nExample: \`${ctx.prefix}spotify https://open.spotify.com/track/...\`` : check.error);
          return false;
        }
        let title;
        try {
          title = await spotifyTitle(ctx, check.link);
        } catch (err) {
          await ctx.reply(err.message);
          return false;
        }
        if (!title) {
          await ctx.reply("🎧 I couldn't read that Spotify track. Check the link is a public song.");
          return false;
        }
        const minutes = ctx.config.downloads?.maxSongMinutes || 20;
        return deliver(ctx, `ytsearch1:${title} audio`, {
          audio: true,
          label: `"${title}"`,
          maxSeconds: minutes * 60,
          note: '\n_Found on YouTube from the Spotify title._',
        });
      },
    },
    {
      name: 'yts',
      aliases: ['ytsearch', 'carivideo'],
      desc: 'Search YouTube and list the top results',
      usage: '<query>',
      limit: 1,
      async run(ctx) {
        const q = ctx.text.trim();
        if (!q) {
          await ctx.reply(`🔎 Usage: \`${ctx.prefix}yts <query>\`\nExample: \`${ctx.prefix}yts lofi hip hop\``);
          return false;
        }
        if (!ctx.services.downloader && !ctx.services.ytSearch) {
          await ctx.reply('📥 Downloads (and YouTube search) are turned off on this bot.');
          return false;
        }
        let results;
        try {
          results = await searchFor(ctx)(q, 5);
        } catch (err) {
          await ctx.reply(`❌ ${err.message}`);
          return false;
        }
        if (!results.length) {
          await ctx.reply(`🔎 No YouTube results for "${q}".`);
          return false;
        }
        const lines = results.map((r, i) => `*${i + 1}. ${r.title}*\n   👤 ${r.channel || '?'} · ⏱️ ${mmss(r.duration)}\n   🔗 ${r.url}`);
        await ctx.reply(`🔎 *YouTube: ${q}*\n\n${lines.join('\n\n')}\n\n_Download one: \`${ctx.prefix}yt <link>\` or \`${ctx.prefix}ytmp3 <link>\`_`);
      },
    },
  ],
};
