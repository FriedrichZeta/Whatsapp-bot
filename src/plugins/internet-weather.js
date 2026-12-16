// Weather (now + 3 days) and local time for any city, from Open-Meteo (free, no key).
import { NetError, enc, getJson, safeRun, usage } from './lib/net-http.js';

const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';

/** WMO weather codes → [emoji, words]. */
export function weatherText(code) {
  const c = Number(code);
  if (c === 0) return ['☀️', 'Clear sky'];
  if (c === 1) return ['🌤️', 'Mainly clear'];
  if (c === 2) return ['⛅', 'Partly cloudy'];
  if (c === 3) return ['☁️', 'Overcast'];
  if (c === 45 || c === 48) return ['🌫️', 'Fog'];
  if (c >= 51 && c <= 57) return ['🌦️', 'Drizzle'];
  if (c === 61) return ['🌧️', 'Light rain'];
  if (c === 63) return ['🌧️', 'Rain'];
  if (c === 65) return ['🌧️', 'Heavy rain'];
  if (c === 66 || c === 67) return ['🌧️', 'Freezing rain'];
  if (c >= 71 && c <= 77) return ['❄️', 'Snow'];
  if (c >= 80 && c <= 82) return ['🌦️', 'Rain showers'];
  if (c === 85 || c === 86) return ['🌨️', 'Snow showers'];
  if (c === 95) return ['⛈️', 'Thunderstorm'];
  if (c === 96 || c === 99) return ['⛈️', 'Thunderstorm with hail'];
  return ['🌡️', 'Unknown'];
}

/** Finds a place by name. Returns the first Open-Meteo result or null. */
export async function geocode(ctx, name) {
  const data = await getJson(ctx, `${GEO}?name=${enc(name)}&count=1&language=en&format=json`, { service: 'the map service' });
  return data?.results?.[0] || null;
}

const placeName = (p) => [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null, p.country].filter(Boolean).join(', ');
const dayName = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export default {
  category: 'internet',
  commands: [
    {
      name: 'weather',
      aliases: ['cuaca'],
      desc: 'Weather now and for the next 3 days',
      usage: '<city>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const city = ctx.text.trim();
        if (!city) return usage(ctx, '🌦️', '<city>', 'Jakarta');
        const place = await geocode(ctx, city);
        if (!place) {
          await ctx.reply(`🗺️ I couldn't find a place called "${city}". Check the spelling or try a bigger city nearby.`);
          return false;
        }
        const url = `${FORECAST}?latitude=${place.latitude}&longitude=${place.longitude}`
          + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m'
          + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
          + '&timezone=auto&forecast_days=3';
        const w = await getJson(ctx, url, { service: 'the weather service' });
        if (!w?.current) throw new NetError('😕 The weather service gave an empty answer. Try again later.');
        const now = w.current;
        const [emoji, words] = weatherText(now.weather_code);
        const days = (w.daily?.time || []).map((d, i) => {
          const [e, t] = weatherText(w.daily.weather_code[i]);
          const rain = w.daily.precipitation_probability_max?.[i];
          return `${e} *${dayName(d)}*: ${Math.round(w.daily.temperature_2m_min[i])}° / ${Math.round(w.daily.temperature_2m_max[i])}°C · ${t}${rain != null ? ` · 💧${rain}%` : ''}`;
        });
        await ctx.reply(
          [
            `🌍 *${placeName(place)}*`,
            '',
            `${emoji} *${words}*, ${Math.round(now.temperature_2m)}°C (feels like ${Math.round(now.apparent_temperature)}°C)`,
            `💧 Humidity ${now.relative_humidity_2m}% · 💨 Wind ${Math.round(now.wind_speed_10m)} km/h`,
            '',
            '📅 *Next 3 days*',
            ...days,
          ].join('\n'),
        );
      }),
    },
    {
      name: 'waktu',
      aliases: ['time', 'jam'],
      desc: 'Current local time in any city',
      usage: '<city>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const city = ctx.text.trim();
        if (!city) return usage(ctx, '🕒', '<city>', 'Tokyo');
        const place = await geocode(ctx, city);
        if (!place?.timezone) {
          await ctx.reply(`🗺️ I couldn't find a place called "${city}".`);
          return false;
        }
        const at = new Date(ctx.now());
        let date;
        let time;
        let offset = '';
        try {
          date = at.toLocaleDateString('en-GB', { timeZone: place.timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
          time = at.toLocaleTimeString('en-GB', { timeZone: place.timezone, hour: '2-digit', minute: '2-digit' });
          offset = new Intl.DateTimeFormat('en-US', { timeZone: place.timezone, timeZoneName: 'shortOffset' })
            .formatToParts(at).find((p) => p.type === 'timeZoneName')?.value || '';
        } catch {
          await ctx.reply(`😕 I found ${placeName(place)}, but couldn't work out its time zone.`);
          return false;
        }
        await ctx.reply(`🕒 *${placeName(place)}*\n\n⏰ *${time}*\n📅 ${date}\n🌐 ${place.timezone}${offset ? ` (${offset})` : ''}`);
      }),
    },
  ],
};
