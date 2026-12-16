// YouTube search with yt-dlp, using the same program the downloader uses (src/features/downloader.js):
// the configured path, then `yt-dlp` on the system, then the bot's own copy in bin/.
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../../features/downloader.js';
import { works } from '../../features/ffmpeg.js';

let found = null;

/** Finds a working yt-dlp, the same way the downloader does. Returns null if there is none. */
export async function findYtDlp({ ytDlpPath = '', binDir = 'bin', downloader = null } = {}) {
  if (found) return found;
  // The downloader fetches its own copy on first use; let it do that first.
  if (downloader?.prepare) await downloader.prepare().catch(() => {});
  const local = path.resolve(binDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  for (const c of [ytDlpPath, 'yt-dlp', local].filter(Boolean)) {
    if (await works(c)) return (found = c);
  }
  return null;
}

/** Turns yt-dlp's --dump-json lines into search results. */
export function parseSearchOutput(stdout = '') {
  const out = [];
  for (const line of stdout.split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    try {
      const j = JSON.parse(line);
      if (!j.id || !j.title) continue;
      out.push({
        id: j.id,
        title: j.title,
        channel: j.channel || j.uploader || '',
        duration: Number.isFinite(j.duration) ? Math.round(j.duration) : null,
        views: Number.isFinite(j.view_count) ? j.view_count : null,
        url: j.webpage_url || (j.url && /^https?:/.test(j.url) ? j.url : `https://www.youtube.com/watch?v=${j.id}`),
      });
    } catch {
      // not a JSON line
    }
  }
  return out;
}

/**
 * Makes a search function: search(query, count) -> [{ id, title, channel, duration, views, url }].
 * Throws an Error with a friendly message when yt-dlp is missing or fails.
 */
export function createYtSearch({ ytDlpPath = '', binDir = 'bin', cookiesFile = '', downloader = null, runner = run, finder = findYtDlp } = {}) {
  return async function search(query, count = 5) {
    const bin = await finder({ ytDlpPath, binDir, downloader });
    if (!bin) throw new Error("The search tool (yt-dlp) isn't available on this bot.");
    const args = ['--flat-playlist', '--dump-json', '--no-warnings', '--skip-download'];
    if (cookiesFile && fs.existsSync(cookiesFile)) args.push('--cookies', cookiesFile);
    args.push(`ytsearch${count}:${query}`);
    const res = await runner(bin, args, { timeoutMs: 60000 });
    const results = parseSearchOutput(res.stdout);
    if (res.code !== 0 && !results.length) throw new Error('YouTube search failed. Try again later.');
    return results;
  };
}
