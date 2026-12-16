import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, media } from './helpers/harness.js';
import weather from '../src/plugins/internet-weather.js';
import search, { wikiLangs } from '../src/plugins/internet-search.js';
import anime, { clock } from '../src/plugins/internet-anime.js';
import web from '../src/plugins/internet-web.js';
import indo, { parseQuran } from '../src/plugins/internet-indo.js';
import money, { parseAmount, parseKurs } from '../src/plugins/internet-money.js';
import downloads, { checkLink } from '../src/plugins/download-sites.js';
import { parseSearchOutput, createYtSearch } from '../src/plugins/lib/net-ytdlp.js';

const plugins = [weather, search, anime, web, indo, money, downloads];

const res = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (data === undefined) throw new SyntaxError('no body');
    return data;
  },
  text: async () => JSON.stringify(data),
});

/** A fake fetch: routes are [substring or RegExp, response or (url, opts) => response]. Unknown URLs get a 404. */
function mockFetch(routes) {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    for (const [match, reply] of routes) {
      if (typeof match === 'string' ? url.includes(match) : match.test(url)) return typeof reply === 'function' ? reply(url, opts) : reply;
    }
    return res({ message: 'not found' }, 404);
  };
  fetch.calls = calls;
  return fetch;
}
const offline = async () => {
  throw new TypeError('fetch failed');
};

const setup = (fetch, services = {}) => harness({ plugins, services: { fetch, ...services } });
const used = (h, user = 'alice') => h.db.user(user).limit.used;

// ---------- canned API answers ----------
const GEO = { results: [{ name: 'Jakarta', admin1: 'Jakarta', country: 'Indonesia', latitude: -6.2, longitude: 106.8, timezone: 'Asia/Jakarta' }] };
const FORECAST = {
  current: { temperature_2m: 30.4, apparent_temperature: 34.1, relative_humidity_2m: 70, weather_code: 2, wind_speed_10m: 9.6 },
  daily: {
    time: ['2026-01-05', '2026-01-06', '2026-01-07'],
    weather_code: [61, 95, 0],
    temperature_2m_max: [32, 31, 33],
    temperature_2m_min: [25, 24, 26],
    precipitation_probability_max: [80, 90, 10],
  },
};

test('every command needs a sensible input and does not charge for a usage hint', async () => {
  const h = setup(mockFetch([]));
  for (const c of ['weather', 'waktu', 'wiki', 'define', 'lyrics', 'anime', 'manga', 'npm', 'github', 'shortlink', 'sholat', 'quran', 'crypto', 'kurs', 'fb', 'twitter', 'spotify', 'yts']) {
    await h.say(`!${c}`);
    assert.match(h.lastText(), /Usage/, c);
  }
  assert.equal(used(h), 0);
});

test('weather: now + 3 days', async () => {
  const fetch = mockFetch([['geocoding-api', res(GEO)], ['api.open-meteo.com/v1/forecast', res(FORECAST)]]);
  const h = setup(fetch);
  await h.say('!cuaca jakarta');
  const t = h.lastText();
  assert.match(t, /Jakarta, Indonesia/);
  assert.match(t, /Partly cloudy\*, 30°C/);
  assert.match(t, /Thunderstorm/);
  assert.equal(t.match(/°C ·/g).length, 3);
  assert.ok(fetch.calls[0].opts.signal, 'uses a timeout signal');
  assert.equal(used(h), 1);
});

test('weather: unknown city and network down', async () => {
  let h = setup(mockFetch([['geocoding-api', res({})]]));
  await h.say('!weather Atlantisxyz');
  assert.match(h.lastText(), /couldn't find a place/);
  assert.equal(used(h), 0);
  h = setup(offline);
  await h.say('!weather Jakarta');
  assert.match(h.lastText(), /Couldn't reach/);
  assert.equal(used(h), 0);
});

test('weather: no fetch service at all', async () => {
  const h = harness({ plugins, services: { fetch: null } });
  await h.say('!weather Jakarta');
  assert.match(h.lastText(), /not available/);
});

test('waktu: local time from the timezone', async () => {
  const h = setup(mockFetch([['geocoding-api', res(GEO)]]));
  await h.say('!time jakarta');
  // the harness clock is 2026-01-05 10:00 UTC = 17:00 in Jakarta
  assert.match(h.lastText(), /17:00/);
  assert.match(h.lastText(), /Asia\/Jakarta/);
  const h2 = setup(mockFetch([['geocoding-api', res({ results: [] })]]));
  await h2.say('!waktu nowhere');
  assert.match(h2.lastText(), /couldn't find/);
  const h3 = setup(offline);
  await h3.say('!waktu tokyo');
  assert.match(h3.lastText(), /Couldn't reach/);
});

test('wiki: Indonesian first, English fallback, forced language', async () => {
  assert.deepEqual(wikiLangs(['en', 'cat']), { langs: ['en'], query: 'cat' });
  assert.deepEqual(wikiLangs(['borobudur']), { langs: ['id', 'en'], query: 'borobudur' });
  const summary = { title: 'Borobudur', description: 'candi', extract: 'Borobudur adalah candi Buddha.', content_urls: { desktop: { page: 'https://id.wikipedia.org/wiki/Borobudur' } }, thumbnail: { source: 'https://img/b.jpg' } };
  let h = setup(mockFetch([['id.wikipedia.org/w/rest.php', res({ pages: [{ key: 'Borobudur' }] })], ['id.wikipedia.org/api/rest_v1/page/summary/Borobudur', res(summary)]]));
  await h.say('!wiki borobudur');
  assert.equal(h.last().image, 'https://img/b.jpg');
  assert.match(h.last().caption, /candi Buddha/);

  const fetch = mockFetch([
    ['id.wikipedia.org/w/rest.php', res({ pages: [] })],
    ['en.wikipedia.org/w/rest.php', res({ pages: [{ key: 'Cat' }] })],
    ['en.wikipedia.org/api/rest_v1/page/summary/Cat', res({ title: 'Cat', extract: 'The cat is a small animal.' })],
  ]);
  h = setup(fetch);
  await h.say('!wiki some cat');
  assert.match(h.lastText(), /small animal/);
  assert.ok(fetch.calls.some((c) => c.url.includes('en.wikipedia.org')));

  const only = mockFetch([['en.wikipedia.org/w/rest.php', res({ pages: [] })]]);
  h = setup(only);
  await h.say('!wiki en zzzz');
  assert.match(h.lastText(), /Nothing on Wikipedia/);
  assert.ok(only.calls.every((c) => c.url.includes('en.wikipedia.org')));

  h = setup(offline);
  await h.say('!wiki borobudur');
  assert.match(h.lastText(), /Couldn't reach Wikipedia/);
});

test('define: meanings, not found, offline', async () => {
  const entry = [{ word: 'happy', phonetic: '/ˈhæpi/', meanings: [{ partOfSpeech: 'adjective', definitions: [{ definition: 'Feeling joy.', example: 'a happy child' }] }] }];
  let h = setup(mockFetch([['dictionaryapi.dev', res(entry)]]));
  await h.say('!define happy');
  assert.match(h.lastText(), /\*happy\*/);
  assert.match(h.lastText(), /Feeling joy/);
  h = setup(mockFetch([['dictionaryapi.dev', res({ title: 'No Definitions Found' }, 404)]]));
  await h.say('!define qwzx');
  assert.match(h.lastText(), /No definition found/);
  assert.equal(used(h), 0);
  h = setup(offline);
  await h.say('!define happy');
  assert.match(h.lastText(), /Couldn't reach/);
});

test('lyrics: found, not found, offline', async () => {
  const song = [{ trackName: 'Song A', artistName: 'Band', albumName: 'LP', plainLyrics: 'line one\nline two\n\nverse two', instrumental: false }];
  let h = setup(mockFetch([['lrclib.net/api/search', res(song)]]));
  await h.say('!lirik song a');
  assert.match(h.lastText(), /Song A/);
  assert.match(h.lastText(), /line two\n\nverse two/);
  h = setup(mockFetch([['lrclib.net', res([])]]));
  await h.say('!lyrics nothing here');
  assert.match(h.lastText(), /No lyrics found/);
  h = setup(offline);
  await h.say('!lyrics x');
  assert.match(h.lastText(), /Couldn't reach/);
});

test('anime and manga info from Jikan', async () => {
  const a = { title: 'Sousou no Frieren', title_english: 'Frieren', type: 'TV', episodes: 28, status: 'Finished Airing', score: 9.3, rank: 1, synopsis: 'An elf mage...', url: 'https://myanimelist.net/anime/52991', images: { jpg: { large_image_url: 'https://img/f.jpg' } }, genres: [{ name: 'Adventure' }] };
  const fetch = mockFetch([['api.jikan.moe/v4/anime', res({ data: [a] })], ['api.jikan.moe/v4/manga', res({ data: [] })]]);
  const h = setup(fetch);
  await h.say('!anime frieren');
  assert.equal(h.last().image, 'https://img/f.jpg');
  assert.match(h.last().caption, /28 episodes/);
  assert.ok(fetch.calls[0].url.includes('sfw=true'));
  await h.say('!manga nothing');
  assert.match(h.lastText(), /No manga found/);
  const h2 = setup(offline);
  await h2.say('!anime x');
  assert.match(h2.lastText(), /Couldn't reach/);
  const h3 = setup(mockFetch([['api.jikan.moe', res({}, 500)]]));
  await h3.say('!manga x');
  assert.match(h3.lastText(), /had a problem/);
});

test('whatanime: uploads the image to trace.moe', async () => {
  assert.equal(clock(83.5), '1:23');
  assert.equal(clock(3725), '1:02:05');
  const result = { result: [{ anilist: { title: { romaji: 'Kimi no Na wa', english: 'Your Name', native: '君の名は。' }, isAdult: false }, episode: null, from: 60, to: 63, similarity: 0.95, image: 'https://img/scene.jpg' }] };
  const fetch = mockFetch([['api.trace.moe/search', res(result)]]);
  let h = setup(fetch);
  await h.say('!whatanime');
  assert.match(h.lastText(), /screenshot/);
  await h.say('!whatanime', { attachments: { self: null, quoted: media('image', Buffer.from('jpg')) } });
  assert.equal(fetch.calls[0].opts.method, 'POST');
  assert.ok(Buffer.isBuffer(fetch.calls[0].opts.body));
  assert.match(h.last().caption, /Your Name/);
  assert.match(h.last().caption, /95\.0%/);

  h = setup(mockFetch([['api.trace.moe', res({ result: [{ similarity: 0.4, anilist: {} }] })]]));
  await h.say('!whatanime', { attachments: { self: media('image'), quoted: null } });
  assert.match(h.lastText(), /couldn't recognise/);
  h = setup(offline);
  await h.say('!whatanime', { attachments: { self: media('image'), quoted: null } });
  assert.match(h.lastText(), /Couldn't reach trace.moe/);
});

test('npm package info', async () => {
  const pkg = { name: 'express', description: 'Fast web framework', 'dist-tags': { latest: '5.0.0' }, versions: { '5.0.0': { license: 'MIT', dependencies: { a: '1', b: '2' } } }, time: { modified: '2026-01-01T00:00:00Z' }, maintainers: [{ name: 'dev' }] };
  let h = setup(mockFetch([['registry.npmjs.org/express', res(pkg)]]));
  await h.say('!npm express');
  assert.match(h.lastText(), /express\* v5\.0\.0/);
  assert.match(h.lastText(), /Dependencies: 2/);
  h = setup(mockFetch([['registry.npmjs.org', res({ error: 'Not found' }, 404)]]));
  await h.say('!npm no-such-pkg-zz');
  assert.match(h.lastText(), /no npm package/);
  h = setup(mockFetch([['registry.npmjs.org/@types%2fnode', res({ ...pkg, name: '@types/node' })]]));
  await h.say('!npm @types/node');
  assert.match(h.lastText(), /@types\/node/);
  h = setup(offline);
  await h.say('!npm express');
  assert.match(h.lastText(), /Couldn't reach/);
});

test('github user and repo', async () => {
  const fetch = mockFetch([
    ['api.github.com/repos/nodejs/node', res({ full_name: 'nodejs/node', description: 'Node.js', stargazers_count: 100000, forks_count: 30000, open_issues_count: 1500, language: 'JavaScript', license: { spdx_id: 'MIT' }, html_url: 'https://github.com/nodejs/node', owner: { avatar_url: 'https://img/n.png' } })],
    ['api.github.com/users/octocat', res({ login: 'octocat', name: 'The Octocat', public_repos: 8, followers: 9000, following: 9, html_url: 'https://github.com/octocat', created_at: '2011-01-25T18:44:36Z' })],
  ]);
  const h = setup(fetch);
  await h.say('!github nodejs/node');
  assert.match(h.last().caption, /100,000 stars/);
  await h.say('!gh https://github.com/octocat');
  assert.match(h.lastText(), /The Octocat/);
  await h.say('!github nobody-zz');
  assert.match(h.lastText(), /no user called/);
  const h2 = setup(mockFetch([['api.github.com', res({ message: 'rate limit' }, 403)]]));
  await h2.say('!github octocat');
  assert.match(h2.lastText(), /limiting/);
  const h3 = setup(offline);
  await h3.say('!github octocat');
  assert.match(h3.lastText(), /Couldn't reach GitHub/);
});

test('shortlink with is.gd', async () => {
  let h = setup(mockFetch([['is.gd/create.php', res({ shorturl: 'https://is.gd/abc' })]]));
  await h.say('!short example.com/very/long');
  assert.match(h.lastText(), /is\.gd\/abc/);
  h = setup(mockFetch([['is.gd', res({ errorcode: 1, errormessage: 'Please specify a valid URL' })]]));
  await h.say('!shortlink https://bad.example');
  assert.match(h.lastText(), /valid URL/);
  assert.equal(used(h), 0);
  h = setup(offline);
  await h.say('!shortlink https://example.com');
  assert.match(h.lastText(), /Couldn't reach is.gd/);
});

test('sholat: Indonesia by default with the Kemenag method', async () => {
  const data = { code: 200, data: { timings: { Imsak: '04:10', Fajr: '04:20', Sunrise: '05:35', Dhuhr: '11:50', Asr: '15:15', Maghrib: '18:05', Isha: '19:15 (WIB)' }, date: { readable: '05 Jan 2026', hijri: { day: '15', month: { en: 'Rajab' }, year: '1447' } }, meta: { timezone: 'Asia/Jakarta' } } };
  const fetch = mockFetch([['api.aladhan.com/v1/timingsByCity', res(data)]]);
  let h = setup(fetch);
  await h.say('!jadwalsholat bandung');
  assert.match(h.lastText(), /Maghrib {2}: 18:05/);
  assert.match(h.lastText(), /Isya {5}: 19:15\n/);
  assert.ok(fetch.calls[0].url.includes('country=Indonesia'));
  assert.ok(fetch.calls[0].url.includes('method=20'));
  h = setup(mockFetch([['api.aladhan.com', res({ code: 400, data: 'Unable to find city' }, 400)]]));
  await h.say('!sholat xyzcity');
  assert.match(h.lastText(), /couldn't find prayer times/);
  h = setup(offline);
  await h.say('!sholat bandung');
  assert.match(h.lastText(), /Couldn't reach/);
});

test('gempa: latest BMKG quake with shakemap', async () => {
  const g = { Infogempa: { gempa: { Tanggal: '05 Jan 2026', Jam: '10:00:00 WIB', Magnitude: '5.1', Kedalaman: '10 km', Lintang: '1.2 LS', Bujur: '120 BT', Wilayah: 'Sulawesi', Potensi: 'Tidak berpotensi tsunami', Shakemap: '20260105.mmi.jpg' } } };
  let h = setup(mockFetch([['autogempa.json', res(g)]]));
  await h.say('!gempa');
  assert.equal(h.last().image, 'https://data.bmkg.go.id/DataMKG/TEWS/20260105.mmi.jpg');
  assert.match(h.last().caption, /Magnitudo: \*5\.1\*/);
  h = setup(mockFetch([['autogempa.json', res({})]]));
  await h.say('!gempa');
  assert.match(h.lastText(), /empty answer/);
  h = setup(offline);
  await h.say('!gempa');
  assert.match(h.lastText(), /Couldn't reach BMKG/);
  assert.equal(used(h), 0);
});

test('libur: holidays with the next one marked', async () => {
  const list = [
    { date: '2026-01-01', localName: 'Tahun Baru Masehi', name: "New Year's Day" },
    { date: '2026-03-20', localName: 'Hari Raya Idul Fitri', name: 'Eid al-Fitr' },
  ];
  const fetch = mockFetch([['date.nager.at/api/v3/PublicHolidays/2026/ID', res(list)]]);
  let h = setup(fetch);
  await h.say('!libur');
  assert.match(h.lastText(), /👉 \*Fri,? 20 Mar\*: Hari Raya Idul Fitri/);
  assert.match(h.lastText(), /▫️ \*Thu,? 1 Jan\*/);
  await h.say('!libur 1800');
  assert.match(h.lastText(), /Usage/);
  h = setup(mockFetch([['date.nager.at', res(undefined, 404)]]));
  await h.say('!libur 2099');
  assert.match(h.lastText(), /no holiday list/);
  h = setup(offline);
  await h.say('!libur');
  assert.match(h.lastText(), /Couldn't reach/);
});

test('quran: parse input, ayah, surah, name lookup', async () => {
  assert.deepEqual(parseQuran('2:255'), { surah: 2, ayah: 255 });
  assert.deepEqual(parseQuran('ayat kursi'), { surah: 2, ayah: 255 });
  assert.equal(parseQuran('yasin 5').surah, 36);
  assert.equal(parseQuran('al-kahfi').surah, 18);
  assert.equal(parseQuran('36').surah, 36);

  const ayah = { code: 200, data: [{ text: 'ARABIC', numberInSurah: 1, surah: { englishName: 'Al-Faatiha' } }, { text: 'Dengan nama Allah' }] };
  const surah = (n) => ({ number: 1, name: 'NAME', englishName: 'Al-Faatiha', englishNameTranslation: 'The Opening', revelationType: 'Meccan', numberOfAyahs: n, ayahs: Array.from({ length: n }, (_, i) => ({ numberInSurah: i + 1, text: `AYAH${i + 1}` })) });
  const fetch = mockFetch([
    ['/v1/ayah/1:1/', res(ayah)],
    ['/v1/ayah/1:99/', res({ code: 400, data: 'bad' }, 400)],
    ['/v1/surah/1/editions', res({ code: 200, data: [surah(7), surah(7)] })],
    ['/v1/surah/94/editions', res({ code: 200, data: [surah(8), surah(8)] })],
    [/\/v1\/surah$/, res({ data: [{ number: 94, englishName: 'Ash-Sharh' }] })],
  ]);
  const h = setup(fetch);
  await h.say('!quran 1 1');
  assert.match(h.lastText(), /Dengan nama Allah/);
  await h.say('!quran 1:99');
  assert.match(h.lastText(), /has no ayah 99/);
  await h.say('!surah 1');
  assert.match(h.lastText(), /Makkiyah · 7 ayat/);
  assert.doesNotMatch(h.lastText(), /Showing/);
  await h.say('!quran ash sharh');
  assert.match(h.lastText(), /Showing 7 of 8/);
  await h.say('!quran 200');
  assert.match(h.lastText(), /couldn't find that surah/);
  const h2 = setup(offline);
  await h2.say('!quran 1 1');
  assert.match(h2.lastText(), /Couldn't reach/);
});

test('crypto price in IDR and USD', async () => {
  const fetch = mockFetch([
    ['simple/price?ids=bitcoin', res({ bitcoin: { idr: 1500000000, usd: 95000, usd_24h_change: 2.5 } })],
    ['search?query=newcoin', res({ coins: [{ id: 'new-coin', symbol: 'new', name: 'New Coin' }] })],
    ['simple/price?ids=new-coin', res({ 'new-coin': { idr: 150, usd: 0.0095 } })],
    ['search?query=zzzz', res({ coins: [] })],
  ]);
  const h = setup(fetch);
  await h.say('!crypto btc');
  assert.match(h.lastText(), /Bitcoin/);
  assert.match(h.lastText(), /\$95,000/);
  assert.match(h.lastText(), /\+2\.50%/);
  await h.say('!crypto newcoin');
  assert.match(h.lastText(), /New Coin \(NEW\)/);
  await h.say('!crypto zzzz');
  assert.match(h.lastText(), /couldn't find a coin/);
  const h2 = setup(offline);
  await h2.say('!crypto btc');
  assert.match(h2.lastText(), /Couldn't reach CoinGecko/);
});

test('kurs converts currencies', async () => {
  assert.equal(parseAmount('1.000.000'), 1000000);
  assert.equal(parseAmount('1,5'), 1.5);
  assert.equal(parseAmount('2.5'), 2.5);
  assert.deepEqual(parseKurs(['100', 'usd', 'to', 'idr']), { amount: 100, from: 'USD', to: 'IDR' });
  assert.deepEqual(parseKurs(['usd', 'idr']), { amount: 1, from: 'USD', to: 'IDR' });
  assert.equal(parseKurs(['usd']), null);
  const fetch = mockFetch([
    ['open.er-api.com/v6/latest/USD', res({ result: 'success', rates: { IDR: 16000, USD: 1 }, time_last_update_utc: 'Mon, 05 Jan 2026' })],
    ['open.er-api.com/v6/latest/XXX', res({ result: 'error', 'error-type': 'unsupported-code' }, 404)],
  ]);
  const h = setup(fetch);
  await h.say('!kurs 100 usd idr');
  assert.match(h.lastText(), /\$100\.00/);
  assert.match(h.lastText(), /IDR\s?1,600,000/);
  await h.say('!kurs 1 usd abc');
  assert.match(h.lastText(), /don't know the currency "ABC"/);
  await h.say('!kurs xxx idr');
  assert.match(h.lastText(), /don't know the currency "XXX"/);
  const h2 = setup(offline);
  await h2.say('!kurs usd idr');
  assert.match(h2.lastText(), /Couldn't reach/);
});

test('a timeout gives a friendly message', async () => {
  const slow = async () => {
    const e = new Error('timed out');
    e.name = 'TimeoutError';
    throw e;
  };
  const h = setup(slow);
  await h.say('!gempa');
  assert.match(h.lastText(), /took too long/);
});

// ---------- downloads ----------

function fakeDownloader(result = {}) {
  const calls = [];
  let cleaned = 0;
  return {
    calls,
    cleaned: () => cleaned,
    async download(url, opts) {
      calls.push({ url, ...opts });
      if (result.ok === false) return { ok: false, error: result.error || 'nope' };
      return { ok: true, file: `/tmp/x.${opts.audio ? 'mp3' : 'mp4'}`, title: 'My Clip', ext: opts.audio ? 'mp3' : 'mp4', size: result.size ?? 1000, cleanup: () => cleaned++ };
    },
  };
}

test('site links are checked', () => {
  assert.equal(checkLink('https://www.facebook.com/watch?v=1', 'facebook').ok, true);
  assert.equal(checkLink('https://fb.watch/abc/', 'facebook').ok, true);
  assert.equal(checkLink('https://x.com/a/status/1', 'twitter').ok, true);
  assert.equal(checkLink('https://twitter.com/a/status/1', 'twitter').ok, true);
  assert.equal(checkLink('https://on.soundcloud.com/abc', 'soundcloud').ok, true);
  assert.equal(checkLink('https://pin.it/abc', 'pinterest').ok, true);
  assert.equal(checkLink('https://id.pinterest.com/pin/123/', 'pinterest').ok, true);
  assert.equal(checkLink('https://v.redd.it/abc', 'reddit').ok, true);
  assert.equal(checkLink('https://vimeo.com/123', 'vimeo').ok, true);
  assert.equal(checkLink('https://open.spotify.com/intl-id/track/abc123', 'spotify').ok, true);
  assert.equal(checkLink('https://open.spotify.com/album/abc', 'spotify').ok, false);
  assert.match(checkLink('https://youtube.com/watch?v=1', 'facebook').error, /isn't from Facebook/);
  assert.match(checkLink('facebook.com/x', 'facebook').error, /full link/);
  assert.equal(checkLink('', 'vimeo').error, 'usage');
});

test('site commands download and send video, then clean up', async () => {
  const downloader = fakeDownloader();
  const h = setup(mockFetch([]), { downloader });
  await h.say('!fb https://www.facebook.com/watch?v=1');
  assert.match(h.sent.at(-2).text, /Downloading Facebook video/);
  assert.equal(h.last().video, '/tmp/x.mp4');
  assert.equal(h.last().asDocument, false);
  assert.equal(downloader.cleaned(), 1);
  await h.say('!x https://x.com/a/status/1');
  await h.say('!reddit https://www.reddit.com/r/v/comments/abc/t/');
  await h.say('!vimeo https://vimeo.com/123');
  await h.say('!pin https://pin.it/abc');
  assert.equal(downloader.calls.length, 5);
  assert.ok(downloader.calls.every((c) => c.audio === false));
  assert.equal(used(h), 5);
});

test('soundcloud sends audio; wrong links and failures cost nothing', async () => {
  const downloader = fakeDownloader();
  let h = setup(mockFetch([]), { downloader });
  await h.say('!sc https://soundcloud.com/artist/track');
  assert.equal(downloader.calls[0].audio, true);
  assert.equal(h.sent.at(-2).audio, '/tmp/x.mp3');
  assert.equal(h.sent.at(-2).mimetype, 'audio/mpeg');
  await h.say('!twitter https://www.youtube.com/watch?v=1');
  assert.match(h.lastText(), /isn't from X/);
  assert.equal(downloader.calls.length, 1);
  assert.equal(used(h), 1);

  h = setup(mockFetch([]), { downloader: fakeDownloader({ ok: false, error: 'That post or video is private.' }) });
  await h.say('!fb https://www.facebook.com/watch?v=1');
  assert.equal(h.lastText(), '❌ That post or video is private.');
  assert.equal(used(h), 0);

  h = setup(mockFetch([]), {});
  await h.say('!vimeo https://vimeo.com/1');
  assert.match(h.lastText(), /turned off/);
});

test('big videos are sent as documents (downloader size limits)', async () => {
  const h = setup(mockFetch([]), { downloader: fakeDownloader({ size: 80 * 1024 * 1024 }) });
  await h.say('!vimeo https://vimeo.com/1');
  assert.equal(h.last().asDocument, true);
  assert.equal(h.last().fileName, 'My Clip.mp4');
});

test('spotify: title from oEmbed, then the song from YouTube', async () => {
  const downloader = fakeDownloader();
  const fetch = mockFetch([['open.spotify.com/oembed', res({ title: 'Never Gonna Give You Up' })]]);
  let h = setup(fetch, { downloader });
  await h.say('!spotify https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x');
  assert.ok(fetch.calls[0].url.includes(encodeURIComponent('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x')));
  assert.equal(downloader.calls[0].url, 'ytsearch1:Never Gonna Give You Up audio');
  assert.equal(downloader.calls[0].audio, true);
  assert.ok(downloader.calls[0].maxSeconds > 0);
  assert.match(h.lastText(), /My Clip/);

  h = setup(mockFetch([['open.spotify.com/oembed', res({ error: 'not found' }, 404)]]), { downloader: fakeDownloader() });
  await h.say('!spotify https://open.spotify.com/track/abc');
  assert.match(h.lastText(), /couldn't read that Spotify track/);
  assert.equal(used(h), 0);

  h = setup(offline, { downloader: fakeDownloader() });
  await h.say('!spotify https://open.spotify.com/track/abc');
  assert.match(h.lastText(), /Couldn't reach Spotify/);

  h = setup(mockFetch([]), { downloader: fakeDownloader() });
  await h.say('!spotify https://open.spotify.com/playlist/abc');
  assert.match(h.lastText(), /single track/);
});

test('yts lists YouTube results', async () => {
  const ytSearch = async (q, n) => [
    { id: 'a', title: `${q} one`, channel: 'Chan', duration: 125, url: 'https://www.youtube.com/watch?v=a' },
    { id: 'b', title: `${q} two`, channel: 'Chan 2', duration: null, url: 'https://www.youtube.com/watch?v=b' },
  ].slice(0, n);
  let h = setup(mockFetch([]), { ytSearch });
  await h.say('!yts lofi');
  assert.match(h.lastText(), /1\. lofi one/);
  assert.match(h.lastText(), /2:05/);
  assert.match(h.lastText(), /live/);
  h = setup(mockFetch([]), { ytSearch: async () => [] });
  await h.say('!yts nothing');
  assert.match(h.lastText(), /No YouTube results/);
  h = setup(mockFetch([]), { ytSearch: async () => { throw new Error('YouTube search failed. Try again later.'); } });
  await h.say('!yts x');
  assert.match(h.lastText(), /search failed/);
  assert.equal(used(h), 0);
});

test('yt-dlp search output parsing and runner', async () => {
  const out = [
    JSON.stringify({ id: 'abc', title: 'Hello', channel: 'Me', duration: 61.4, url: 'https://www.youtube.com/watch?v=abc' }),
    'garbage',
    JSON.stringify({ id: 'def', title: 'World', uploader: 'You' }),
  ].join('\n');
  const parsed = parseSearchOutput(out);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].duration, 61);
  assert.equal(parsed[1].channel, 'You');
  assert.equal(parsed[1].url, 'https://www.youtube.com/watch?v=def');

  const calls = [];
  const search = createYtSearch({ finder: async () => '/bin/yt-dlp', runner: async (bin, args) => (calls.push({ bin, args }), { code: 0, stdout: out }) });
  const r = await search('hello', 5);
  assert.equal(r.length, 2);
  assert.equal(calls[0].bin, '/bin/yt-dlp');
  assert.equal(calls[0].args.at(-1), 'ytsearch5:hello');
  assert.ok(calls[0].args.includes('--flat-playlist'));

  const none = createYtSearch({ finder: async () => null });
  await assert.rejects(() => none('x'), /isn't available/);
  const broken = createYtSearch({ finder: async () => 'yt', runner: async () => ({ code: 1, stdout: '' }) });
  await assert.rejects(() => broken('x'), /search failed/);
});
