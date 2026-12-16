// Anime and manga info (Jikan / MyAnimeList) and "what anime is this?" from a screenshot (trace.moe).
// Info only: no streaming or reading links.
import { NetError, enc, getJson, request, safeRun, trim, usage } from './lib/net-http.js';

const JIKAN = 'https://api.jikan.moe/v4';
const MAX_IMAGE = 20 * 1024 * 1024;

const names = (list) => (list || []).map((x) => x.name).filter(Boolean).join(', ');

async function jikanFirst(ctx, kind, query) {
  const data = await getJson(ctx, `${JIKAN}/${kind}?q=${enc(query)}&limit=1&sfw=true`, { service: 'MyAnimeList (Jikan)' });
  return data?.data?.[0] || null;
}

/** 83.5 seconds -> "1:23". */
export const clock = (sec) => {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

function infoReply(item, lines) {
  const caption = [
    `*${item.title}*${item.title_english && item.title_english !== item.title ? `\n_${item.title_english}_` : ''}`,
    '',
    ...lines.filter(Boolean),
    '',
    item.synopsis ? `📝 ${trim(item.synopsis.replace(/\[Written by MAL Rewrite\]/i, ''), 700)}` : '📝 No synopsis yet.',
    '',
    `🔗 ${item.url}`,
  ].join('\n');
  const image = item.images?.jpg?.large_image_url || item.images?.jpg?.image_url;
  return image ? { image, caption } : caption;
}

export default {
  category: 'internet',
  commands: [
    {
      name: 'anime',
      aliases: ['animeinfo'],
      desc: 'Info about an anime (score, episodes, synopsis)',
      usage: '<title>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const q = ctx.text.trim();
        if (!q) return usage(ctx, '🎌', '<title>', 'frieren');
        const a = await jikanFirst(ctx, 'anime', q);
        if (!a) {
          await ctx.reply(`🎌 No anime found for "${q}".`);
          return false;
        }
        await ctx.reply(infoReply(a, [
          `📺 ${a.type || '?'} · ${a.episodes ?? '?'} episodes · ${a.status || ''}`,
          a.score ? `⭐ Score ${a.score}${a.rank ? ` · Rank #${a.rank}` : ''}` : '',
          a.aired?.string ? `📅 ${a.aired.string}` : '',
          a.genres?.length ? `🏷️ ${names(a.genres)}` : '',
          a.studios?.length ? `🎬 ${names(a.studios)}` : '',
        ]));
      }),
    },
    {
      name: 'manga',
      aliases: ['mangainfo'],
      desc: 'Info about a manga (score, chapters, synopsis)',
      usage: '<title>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const q = ctx.text.trim();
        if (!q) return usage(ctx, '📚', '<title>', 'one piece');
        const m = await jikanFirst(ctx, 'manga', q);
        if (!m) {
          await ctx.reply(`📚 No manga found for "${q}".`);
          return false;
        }
        await ctx.reply(infoReply(m, [
          `📖 ${m.type || '?'} · ${m.chapters ?? '?'} chapters · ${m.volumes ?? '?'} volumes · ${m.status || ''}`,
          m.score ? `⭐ Score ${m.score}${m.rank ? ` · Rank #${m.rank}` : ''}` : '',
          m.published?.string ? `📅 ${m.published.string}` : '',
          m.genres?.length ? `🏷️ ${names(m.genres)}` : '',
          m.authors?.length ? `✍️ ${names(m.authors)}` : '',
        ]));
      }),
    },
    {
      name: 'whatanime',
      aliases: ['animesearch', 'carianime'],
      desc: 'Reply to an anime screenshot to find which anime it is',
      usage: '(reply to an image)',
      limit: 1,
      run: safeRun(async (ctx) => {
        const att = [ctx.attachments.self, ctx.attachments.quoted].find((a) => a && a.type === 'image');
        if (!att) {
          await ctx.reply(`🔎 Send or reply to an anime screenshot with \`${ctx.prefix}whatanime\`.`);
          return false;
        }
        if (att.size > MAX_IMAGE) {
          await ctx.reply('🔎 That image is too big. Send a smaller screenshot.');
          return false;
        }
        const image = await att.download();
        const r = await request(ctx, 'https://api.trace.moe/search?anilistInfo&cutBorders', {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: image,
          service: 'trace.moe',
        });
        if (r.status === 402 || r.status === 429) throw new NetError('🐢 The anime search is busy right now. Try again in a few minutes.');
        if (!r.ok || !r.data) throw new NetError(`😕 The anime search had a problem (HTTP ${r.status}). Try again later.`);
        const best = r.data.result?.[0];
        if (!best || best.similarity < 0.8) {
          await ctx.reply("🔎 I couldn't recognise that scene. Try a clear, uncropped screenshot from the anime itself.");
          return false;
        }
        const al = best.anilist || {};
        if (al.isAdult) {
          await ctx.reply('🔞 That looks like it is from an adult title, so I won\'t show it.');
          return true;
        }
        const title = al.title?.english || al.title?.romaji || al.title?.native || best.filename || 'Unknown';
        const caption = [
          '🔎 *Found it!*',
          '',
          `🎌 *${title}*`,
          al.title?.native && al.title.native !== title ? `🈶 ${al.title.native}` : null,
          best.episode != null ? `📺 Episode ${best.episode}` : null,
          `⏱️ ${clock(best.from)} - ${clock(best.to)}`,
          `🎯 Similarity ${(best.similarity * 100).toFixed(1)}%`,
          '',
          `_More info: \`${ctx.prefix}anime ${al.title?.romaji || title}\`_`,
        ].filter((l) => l != null).join('\n');
        await ctx.reply(best.image ? { image: best.image, caption } : caption);
      }),
    },
  ],
};
