// Indonesia-focused info: prayer times, the latest BMKG earthquake, public holidays and Qur'an verses.
import { NetError, enc, getJson, request, safeRun, trim, usage } from './lib/net-http.js';

const clean = (t) => String(t || '').replace(/\s*\(.*\)\s*$/, '');

/** Popular surah names as people type them in Indonesia, plus "ayat kursi". */
const SURAH_ALIASES = {
  fatihah: 1, fatiha: 1, alfatihah: 1, baqarah: 2, albaqarah: 2, imran: 3, aliimran: 3, nisa: 4, annisa: 4, maidah: 5,
  kahfi: 18, alkahfi: 18, kahf: 18, maryam: 19, yasin: 36, yaasin: 36, rahman: 55, arrahman: 55, waqiah: 56, alwaqiah: 56,
  mulk: 67, almulk: 67, kautsar: 108, alkautsar: 108, ikhlas: 112, alikhlas: 112, falaq: 113, alfalaq: 113, nas: 114, annas: 114,
};
const SPECIAL = { ayatkursi: [2, 255], kursi: [2, 255] };

const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
const forms = (s) => {
  const n = norm(s);
  return new Set([n, n.replace(/^(al|an|ar|as|at|ad|az|asy|ash|ath|adh)/, '')]);
};

/** Parses "2", "2 255", "2:255", "yasin", "yasin 5", "ayat kursi". Returns {surah, ayah, name} (surah may be null + name). */
export function parseQuran(text) {
  const t = text.trim().toLowerCase();
  const colon = t.match(/^(\d{1,3})\s*[:.]\s*(\d{1,3})$/);
  if (colon) return { surah: Number(colon[1]), ayah: Number(colon[2]) };
  const special = SPECIAL[t.replace(/[^a-z]/g, '')];
  if (special) return { surah: special[0], ayah: special[1] };
  const m = t.match(/^(.+?)(?:\s+(\d{1,3}))?$/);
  if (!m) return null;
  const head = m[1].trim();
  const ayah = m[2] ? Number(m[2]) : null;
  if (/^\d{1,3}$/.test(head)) return { surah: Number(head), ayah };
  const alias = SURAH_ALIASES[head.replace(/[^a-z]/g, '')] || SURAH_ALIASES[norm(head)];
  return { surah: alias || null, ayah, name: head };
}

async function surahByName(ctx, name) {
  const list = await getJson(ctx, 'https://api.alquran.cloud/v1/surah', { service: 'the Qur\'an service' });
  const want = forms(name);
  const match = (list?.data || []).find((s) => [...forms(s.englishName)].some((f) => want.has(f)));
  return match?.number || null;
}

export default {
  category: 'internet',
  commands: [
    {
      name: 'sholat',
      aliases: ['jadwalsholat', 'prayer', 'salat', 'shalat'],
      desc: "Today's prayer times for a city (Indonesia by default)",
      usage: '<city>[, country]',
      limit: 1,
      run: safeRun(async (ctx) => {
        const text = ctx.text.trim();
        if (!text) return usage(ctx, '🕌', '<city>[, country]', 'Bandung');
        const [city, country = 'Indonesia'] = text.split(',').map((s) => s.trim());
        const method = /^indonesia$/i.test(country) ? '&method=20' : '';
        const r = await request(ctx, `https://api.aladhan.com/v1/timingsByCity?city=${enc(city)}&country=${enc(country)}${method}`, { service: 'the prayer times service' });
        const d = r.data?.data;
        if (!r.ok || r.data?.code !== 200 || !d?.timings) {
          if (r.status >= 500) throw new NetError('😕 The prayer times service had a problem. Try again later.');
          await ctx.reply(`🕌 I couldn't find prayer times for "${text}". Check the city name.`);
          return false;
        }
        const t = d.timings;
        const hijri = d.date?.hijri;
        await ctx.reply(
          [
            `🕌 *Jadwal Sholat ${city.replace(/\b\w/g, (c) => c.toUpperCase())}*`,
            `📅 ${d.date?.readable || ''}${hijri ? ` · ${hijri.day} ${hijri.month?.en} ${hijri.year} H` : ''}`,
            '',
            `🌌 Imsak    : ${clean(t.Imsak)}`,
            `🌄 Subuh    : ${clean(t.Fajr)}`,
            `🌅 Terbit   : ${clean(t.Sunrise)}`,
            `☀️ Dzuhur   : ${clean(t.Dhuhr)}`,
            `🌤️ Ashar    : ${clean(t.Asr)}`,
            `🌇 Maghrib  : ${clean(t.Maghrib)}`,
            `🌙 Isya     : ${clean(t.Isha)}`,
            '',
            `_${d.meta?.timezone || ''}${method ? ' · Kemenag RI method' : ''}_`,
          ].join('\n'),
        );
      }),
    },
    {
      name: 'gempa',
      aliases: ['earthquake', 'infogempa'],
      desc: 'The latest earthquake in Indonesia (BMKG)',
      limit: 1,
      run: safeRun(async (ctx) => {
        const data = await getJson(ctx, 'https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json', { service: 'BMKG' });
        const g = data?.Infogempa?.gempa;
        if (!g) throw new NetError('😕 BMKG gave an empty answer. Try again later.');
        const caption = [
          '🌏 *GEMPA TERKINI (BMKG)*',
          '',
          `📅 ${g.Tanggal}, ${g.Jam}`,
          `📈 Magnitudo: *${g.Magnitude}*`,
          `🕳️ Kedalaman: ${g.Kedalaman}`,
          `📍 ${g.Lintang} ${g.Bujur}`,
          `🗺️ ${g.Wilayah}`,
          g.Potensi ? `⚠️ ${g.Potensi}` : null,
          g.Dirasakan ? `👥 Dirasakan: ${g.Dirasakan}` : null,
          '',
          '_Sumber: BMKG_',
        ].filter((l) => l != null).join('\n');
        await ctx.reply(g.Shakemap ? { image: `https://data.bmkg.go.id/DataMKG/TEWS/${g.Shakemap}`, caption } : caption);
      }),
    },
    {
      name: 'libur',
      aliases: ['harilibur', 'holidays'],
      desc: 'Indonesian public holidays for a year',
      usage: '[year]',
      limit: 1,
      run: safeRun(async (ctx) => {
        const thisYear = new Date(ctx.now()).getUTCFullYear();
        const year = ctx.args[0] ? Number(ctx.args[0]) : thisYear;
        if (!Number.isInteger(year) || year < 1975 || year > 2100) return usage(ctx, '🏖️', '[year]', String(thisYear));
        const r = await request(ctx, `https://date.nager.at/api/v3/PublicHolidays/${year}/ID`, { service: 'the holidays service' });
        if (r.status >= 500) throw new NetError('😕 The holidays service had a problem. Try again later.');
        const list = Array.isArray(r.data) ? r.data : [];
        if (!list.length) {
          await ctx.reply(`🏖️ I have no holiday list for ${year}.`);
          return false;
        }
        const today = new Date(ctx.now()).toISOString().slice(0, 10);
        const next = list.find((h) => h.date >= today);
        const lines = list.map((h) => {
          const d = new Date(`${h.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
          const mark = h === next ? '👉' : h.date < today ? '▫️' : '▪️';
          const label = h.localName && h.localName !== h.name ? `${h.localName} _(${h.name})_` : h.name;
          return `${mark} *${d}*: ${label}`;
        });
        await ctx.reply(`🏖️ *Hari Libur Nasional ${year}*\n\n${lines.join('\n')}${next ? '\n\n👉 = next holiday' : ''}`);
      }),
    },
    {
      name: 'quran',
      aliases: ['alquran', 'ayat', 'surah'],
      desc: "Read a surah or verse of the Qur'an with Indonesian translation",
      usage: '<surah> [ayah]',
      limit: 1,
      run: safeRun(async (ctx) => {
        const q = parseQuran(ctx.text);
        if (!ctx.text.trim() || !q) return usage(ctx, '📖', '<surah> [ayah]', 'yasin 1');
        let surah = q.surah;
        if (!surah && q.name) surah = await surahByName(ctx, q.name);
        if (!surah || surah < 1 || surah > 114) {
          await ctx.reply(`📖 I couldn't find that surah. Use its number (1-114) or name, e.g. \`${ctx.prefix}quran 36\` or \`${ctx.prefix}quran al-kahfi 10\`.`);
          return false;
        }
        const editions = 'editions/quran-uthmani,id.indonesian';
        const service = "the Qur'an service";
        if (q.ayah) {
          const r = await request(ctx, `https://api.alquran.cloud/v1/ayah/${surah}:${q.ayah}/${editions}`, { service });
          const [ar, id] = Array.isArray(r.data?.data) ? r.data.data : [];
          if (!ar || !id) {
            if (r.status >= 500) throw new NetError('😕 The Qur\'an service had a problem. Try again later.');
            await ctx.reply(`📖 Surah ${surah} has no ayah ${q.ayah}.`);
            return false;
          }
          await ctx.reply(`📖 *QS. ${ar.surah.englishName} (${surah}): ${ar.numberInSurah}*\n\n${ar.text}\n\n_"${id.text}"_`);
          return true;
        }
        const data = await getJson(ctx, `https://api.alquran.cloud/v1/surah/${surah}/${editions}`, { service });
        const [ar, id] = Array.isArray(data?.data) ? data.data : [];
        if (!ar || !id) {
          await ctx.reply(`📖 I couldn't load surah ${surah}.`);
          return false;
        }
        const SHOW = 7;
        const verses = ar.ayahs.slice(0, SHOW).map((a, i) => `*${a.numberInSurah}.* ${a.text}\n_${id.ayahs[i]?.text || ''}_`);
        const more = ar.numberOfAyahs > SHOW ? `\n\n_Showing ${SHOW} of ${ar.numberOfAyahs} ayat. Read one: \`${ctx.prefix}quran ${surah} <ayah>\`_` : '';
        const head = `📖 *${ar.englishName}* (${ar.name}) · ${ar.englishNameTranslation}\n${ar.revelationType === 'Meccan' ? 'Makkiyah' : 'Madaniyah'} · ${ar.numberOfAyahs} ayat`;
        await ctx.reply(`${head}\n\n${trim(verses.join('\n\n'), 5000)}${more}`);
      }),
    },
  ],
};
