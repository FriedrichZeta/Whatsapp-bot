// Download commands: YouTube, Instagram, TikTok and any other site yt-dlp supports.

const isUrl = (s) => /^https?:\/\/\S+$/i.test(s || '');
const SITES = {
  youtube: /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//i,
  instagram: /^(https?:\/\/)?(www\.)?instagram\.com\//i,
  tiktok: /^(https?:\/\/)?((www|vm|vt|m)\.)?tiktok\.com\//i,
};

// name → how it behaves. `site` restricts which links are accepted.
const COMMANDS = {
  yt: { kind: 'video', site: 'youtube', label: 'YouTube video' },
  ytmp3: { kind: 'audio', site: 'youtube', label: 'YouTube audio' },
  play: { kind: 'search', label: 'song' },
  ig: { kind: 'video', site: 'instagram', label: 'Instagram video' },
  tt: { kind: 'video', site: 'tiktok', label: 'TikTok video' },
  dl: { kind: 'video', label: 'video' },
};
const ALIASES = {
  ytmp4: 'yt', ytv: 'yt', youtube: 'yt',
  yta: 'ytmp3', mp3: 'ytmp3', audio: 'ytmp3',
  song: 'play', music: 'play',
  insta: 'ig', igdl: 'ig', instagram: 'ig', reel: 'ig',
  tiktok: 'tt', ttdl: 'tt',
  download: 'dl',
};

export function createMediaCommands({ downloader, maxVideoMB = 64, maxConcurrent = 2, maxSongMinutes = 20 }) {
  const busyUsers = new Set();
  let running = 0;
  const waiting = [];

  // Only a couple of downloads at once, so a busy group can't overload the server.
  async function withSlot(fn) {
    if (running >= maxConcurrent) await new Promise((r) => waiting.push(r));
    running += 1;
    try {
      return await fn();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  }

  const resolve = (name) => (COMMANDS[name] ? name : ALIASES[name]) || null;

  function helpText(prefix) {
    const x = prefix;
    return [
      '📥 *DOWNLOADS*',
      `${x}yt <link> · YouTube video`,
      `${x}ytmp3 <link> · YouTube audio`,
      `${x}play <song name> · find a song on YouTube and send it`,
      `${x}ig <link> · Instagram reel or video`,
      `${x}tt <link> · TikTok video`,
      `${x}dl <link> · any other site`,
    ].join('\n');
  }

  /**
   * @param {string} name command (or alias)
   * @param {string} input everything after the command
   * @param {string} userId who asked
   * @param {(msg: object) => Promise<void>} send sends a reply to the chat
   */
  async function run(name, input, userId, send, prefix) {
    const cmd = COMMANDS[resolve(name)];
    const arg = input.trim();
    if (!arg) {
      const example = cmd.kind === 'search' ? 'never gonna give you up' : '<link>';
      return send({ text: `📥 Usage: \`${prefix}${resolve(name)} ${example}\`` });
    }

    let target = arg;
    if (cmd.kind === 'search') {
      if (!isUrl(arg)) target = `ytsearch1:${arg}`;
    } else {
      const link = arg.split(/\s+/)[0];
      if (!isUrl(link)) return send({ text: '🔗 Please send a full link starting with https://' });
      if (cmd.site && !SITES[cmd.site].test(link)) {
        const site = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }[cmd.site];
        return send({ text: `🔗 That link isn't from ${site}. Try \`${prefix}dl <link>\` for other sites.` });
      }
      target = link;
    }

    if (busyUsers.has(userId)) return send({ text: '⏳ Your previous download is still going. Wait for it to finish first.' });
    busyUsers.add(userId);
    try {
      await send({ text: `⏳ Downloading ${cmd.label}...` });
      const audio = cmd.kind === 'audio' || cmd.kind === 'search';
      const result = await withSlot(() =>
        downloader.download(target, { audio, maxSeconds: cmd.kind === 'search' ? maxSongMinutes * 60 : 0 }),
      );
      if (!result.ok) return send({ text: `❌ ${result.error}` });
      try {
        if (audio) {
          const mimetype = result.ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
          await send({ audio: result.file, mimetype, title: result.title });
          if (cmd.kind === 'search') await send({ text: `🎵 *${result.title}*` });
        } else {
          const asDocument = result.size > maxVideoMB * 1024 * 1024;
          await send({ video: result.file, caption: `🎬 ${result.title}`, asDocument, fileName: `${safeName(result.title)}.${result.ext}` });
        }
      } finally {
        result.cleanup();
      }
    } catch (err) {
      console.error('Download failed:', err);
      await send({ text: "❌ Something went wrong with the downloader. Try again later." });
    } finally {
      busyUsers.delete(userId);
    }
  }

  return { has: (name) => Boolean(resolve(name)), run, helpText };
}

const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g, '').slice(0, 80).trim() || 'video';
