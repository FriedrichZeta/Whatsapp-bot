// Look things up: Wikipedia, English dictionary and song lyrics.
import { enc, getJson, safeRun, trim, usage } from './lib/net-http.js';

/**
 * Wikipedia rule: `wiki <query>` tries Indonesian Wikipedia first and falls back to English when
 * nothing is found. `wiki en <query>` or `wiki id <query>` uses only that language.
 */
export function wikiLangs(args) {
  const first = (args[0] || '').toLowerCase();
  if (['en', 'id'].includes(first) && args.length > 1) return { langs: [first], query: args.slice(1).join(' ') };
  return { langs: ['id', 'en'], query: args.join(' ') };
}

async function wikiLookup(ctx, lang, query) {
  const service = 'Wikipedia';
  const search = await getJson(ctx, `https://${lang}.wikipedia.org/w/rest.php/v1/search/page?q=${enc(query)}&limit=1`, { service });
  const key = search?.pages?.[0]?.key;
  if (!key) return null;
  return getJson(ctx, `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${enc(key)}`, { service });
}

export default {
  category: 'internet',
  commands: [
    {
      name: 'wiki',
      aliases: ['wikipedia'],
      desc: 'Wikipedia summary (Indonesian first, then English; "wiki en <q>" for English only)',
      usage: '[id|en] <query>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const { langs, query } = wikiLangs(ctx.args);
        if (!query) return usage(ctx, '📚', '[id|en] <query>', 'Borobudur');
        let page = null;
        let lang = langs[0];
        for (const l of langs) {
          page = await wikiLookup(ctx, l, query);
          lang = l;
          if (page?.extract) break;
        }
        if (!page?.extract) {
          await ctx.reply(`📚 Nothing on Wikipedia for "${query}". Try other words.`);
          return false;
        }
        const link = page.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${enc(page.title)}`;
        const note = page.type === 'disambiguation' ? '\n\n_That name has several meanings: try a more specific search._' : '';
        const caption = `📚 *${page.title}*${page.description ? `\n_${page.description}_` : ''}\n\n${trim(page.extract, 900)}${note}\n\n🔗 ${link}`;
        const image = page.thumbnail?.source || page.originalimage?.source;
        await ctx.reply(image ? { image, caption } : caption);
      }),
    },
    {
      name: 'define',
      aliases: ['dictionary', 'kamus'],
      desc: 'English dictionary: meanings of a word',
      usage: '<word>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const word = ctx.text.trim();
        if (!word || word.split(/\s+/).length > 3) return usage(ctx, '📖', '<word>', 'serendipity');
        const data = await getJson(ctx, `https://api.dictionaryapi.dev/api/v2/entries/en/${enc(word.toLowerCase())}`, { service: 'the dictionary' });
        const entry = Array.isArray(data) ? data[0] : null;
        if (!entry) {
          await ctx.reply(`📖 No definition found for "${word}". Check the spelling (English words only).`);
          return false;
        }
        const phonetic = entry.phonetic || entry.phonetics?.find((p) => p.text)?.text || '';
        const parts = (entry.meanings || []).slice(0, 3).map((m) => {
          const defs = (m.definitions || []).slice(0, 2).map((d, i) => `${i + 1}. ${d.definition}${d.example ? `\n   _"${d.example}"_` : ''}`);
          return `*${m.partOfSpeech}*\n${defs.join('\n')}`;
        });
        await ctx.reply(`📖 *${entry.word}*${phonetic ? `  ${phonetic}` : ''}\n\n${parts.join('\n\n')}`);
      }),
    },
    {
      name: 'lyrics',
      aliases: ['lirik'],
      desc: 'Find the lyrics of a song',
      usage: '<song title [artist]>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const q = ctx.text.trim();
        if (!q) return usage(ctx, '🎤', '<song title [artist]>', 'bohemian rhapsody queen');
        const list = await getJson(ctx, `https://lrclib.net/api/search?q=${enc(q)}`, { service: 'the lyrics service' });
        const song = (Array.isArray(list) ? list : []).find((s) => s.plainLyrics && !s.instrumental);
        if (!song) {
          await ctx.reply(`🎤 No lyrics found for "${q}". Try the title plus the artist.`);
          return false;
        }
        const head = `🎤 *${song.trackName}*\n👤 ${song.artistName}${song.albumName ? ` · 💿 ${song.albumName}` : ''}`;
        await ctx.reply(`${head}\n\n${trim(song.plainLyrics, 3500)}`);
      }),
    },
  ],
};
