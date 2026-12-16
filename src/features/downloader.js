// Downloads videos and audio with yt-dlp (https://github.com/yt-dlp/yt-dlp).
// yt-dlp is fetched automatically the first time, so nothing needs installing by hand.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RELEASES = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';

/** Picks the right yt-dlp build for this machine. */
export function ytDlpAssetName(platform = process.platform, arch = process.arch, isMusl = detectMusl()) {
  if (platform === 'win32') return 'yt-dlp.exe';
  if (platform === 'darwin') return 'yt-dlp_macos';
  if (platform === 'linux') {
    const base = isMusl ? 'yt-dlp_musllinux' : 'yt-dlp_linux';
    return arch === 'arm64' ? `${base}_aarch64` : base;
  }
  return 'yt-dlp'; // needs Python, e.g. on Android/Termux
}

function detectMusl() {
  try {
    return !process.report.getReport().header.glibcVersionRuntime;
  } catch {
    return false;
  }
}

/** Runs a program and collects its output. */
export function run(cmd, args, { timeoutMs = 10 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true });
    } catch (err) {
      resolve({ code: -1, stdout, stderr: String(err) });
      return;
    }
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(err) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

const works = async (cmd, args = ['--version']) => (await run(cmd, args, { timeoutMs: 20000 })).code === 0;

/** Turns yt-dlp's error output into a message a WhatsApp user can understand. */
export function friendlyError(stderr = '') {
  const e = stderr.toLowerCase();
  if (e.includes('max-filesize') || e.includes('larger than max')) return 'The file is too big to send on WhatsApp.';
  if (e.includes('sign in to confirm') || e.includes('not a bot')) {
    return 'YouTube is blocking this server. The bot owner needs to add a cookies file (see README).';
  }
  if (e.includes('login') || e.includes('rate-limit') || e.includes('rate limit') || e.includes('cookies')) {
    return 'The site wants a login for this one. The bot owner can add a cookies file (see README), or try again later.';
  }
  if (e.includes('private')) return 'That post or video is private.';
  if (e.includes('unsupported url')) return "That link isn't supported.";
  if (e.includes('no video') || e.includes('there is no video')) return 'That post has no video. Only videos and reels can be downloaded.';
  if (e.includes('does not pass filter') || e.includes('skipping')) return 'That video is too long.';
  if (e.includes('unavailable') || e.includes('not available') || e.includes('404')) return 'That video is unavailable.';
  return "Couldn't download that link. Check it's a public video and try again.";
}

export function createDownloader({ binDir = 'bin', ytDlpPath = '', ffmpegPath = '', cookiesFile = '', maxMB = 100, log = console } = {}) {
  let ytDlp = null;
  let ffmpeg; // undefined = not looked up yet, null = none available
  let preparing = null;

  async function findFfmpeg() {
    if (ffmpeg !== undefined) return ffmpeg;
    const candidates = [ffmpegPath, 'ffmpeg'];
    try {
      const mod = await import('ffmpeg-static');
      if (mod.default) candidates.push(mod.default);
    } catch {
      // ffmpeg-static is optional
    }
    ffmpeg = null;
    for (const c of candidates.filter(Boolean)) {
      if (await works(c, ['-version'])) {
        ffmpeg = c;
        break;
      }
    }
    log.log?.(ffmpeg ? `🎞️ ffmpeg found: ${ffmpeg}` : '🎞️ ffmpeg not found: videos limited to lower quality, audio sent as m4a.');
    return ffmpeg;
  }

  async function downloadYtDlp(target) {
    const asset = ytDlpAssetName();
    log.log?.(`⬇️ Downloading yt-dlp (${asset})...`);
    const res = await fetch(RELEASES + asset);
    if (!res.ok) throw new Error(`could not download yt-dlp: HTTP ${res.status}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
    fs.chmodSync(target, 0o755);
  }

  async function findYtDlp() {
    if (ytDlp) return ytDlp;
    const local = path.resolve(binDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
    for (const c of [ytDlpPath, 'yt-dlp', local].filter(Boolean)) {
      if (await works(c)) {
        ytDlp = c;
        // Our own copy keeps itself up to date: sites change often and old versions break.
        if (c === local) await run(c, ['-U'], { timeoutMs: 120000 });
        return ytDlp;
      }
    }
    await downloadYtDlp(local);
    if (!(await works(local))) {
      throw new Error('yt-dlp was downloaded but will not run here. Install it yourself (pip install yt-dlp) or set ytDlpPath in config.js.');
    }
    ytDlp = local;
    return ytDlp;
  }

  /** Call at startup so the first download isn't slow. Safe to call many times. */
  function prepare() {
    preparing ||= Promise.all([findYtDlp(), findFfmpeg()]).then(
      () => log.log?.('✅ Downloader ready.'),
      (err) => {
        preparing = null; // allow a retry later
        throw err;
      },
    );
    return preparing;
  }

  function buildArgs({ url, audio, outDir, hasFfmpeg, maxSeconds }) {
    const args = [
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--no-simulate',
      '--print', 'before_dl:%(title)s',
      '--max-filesize', `${maxMB}M`,
      '-o', path.join(outDir, '%(id).60s.%(ext)s'),
    ];
    if (cookiesFile && fs.existsSync(cookiesFile)) args.push('--cookies', cookiesFile);
    if (hasFfmpeg) args.push('--ffmpeg-location', hasFfmpeg);
    if (maxSeconds) args.push('--match-filter', `duration < ${maxSeconds}`);
    if (audio) {
      args.push('-f', 'ba[ext=m4a]/ba/b');
      if (hasFfmpeg) args.push('-x', '--audio-format', 'mp3', '--audio-quality', '5');
    } else if (hasFfmpeg) {
      // H.264 + AAC in MP4 plays inline on every WhatsApp client.
      args.push(
        '-f', 'bv*[vcodec^=avc1][height<=720]+ba[ext=m4a]/b[ext=mp4][height<=720]/bv*[height<=720]+ba/b',
        '--merge-output-format', 'mp4',
        '--remux-video', 'mp4',
      );
    } else {
      args.push('-f', 'b[ext=mp4][height<=720]/b[ext=mp4]/b');
    }
    args.push(url);
    return args;
  }

  /**
   * Downloads one link (or "ytsearch1:query"). Returns the file and its title.
   * Call result.cleanup() once the file has been sent.
   */
  async function download(url, { audio = false, maxSeconds = 0 } = {}) {
    await prepare();
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-dl-'));
    const cleanup = () => fs.rmSync(outDir, { recursive: true, force: true });
    const res = await run(ytDlp, buildArgs({ url, audio, outDir, hasFfmpeg: ffmpeg, maxSeconds }));
    const files = fs.readdirSync(outDir)
      .filter((f) => !/\.(part|ytdl|json|temp)$/.test(f))
      .map((f) => path.join(outDir, f));
    if (res.code !== 0 || !files.length) {
      cleanup();
      if (res.code !== 0) log.error?.(`yt-dlp failed for ${url}:\n${res.stderr.trim().slice(-800)}`);
      // yt-dlp exits normally but saves nothing when a size or length limit skips the file.
      const generic = friendlyError('');
      let error = friendlyError(`${res.stderr}\n${res.stdout}`);
      if (res.code === 0 && error === generic) {
        error = maxSeconds ? 'That video is too long or too big to send.' : 'The file is too big to send on WhatsApp.';
      }
      return { ok: false, error };
    }
    const file = files.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
    const title = res.stdout.trim().split('\n')[0] || 'download';
    return { ok: true, file, title, size: fs.statSync(file).size, ext: path.extname(file).slice(1), cleanup };
  }

  return { prepare, download, buildArgs };
}
