// Finds an ffmpeg program and runs it. Shared by the downloader and the sticker maker.
import { spawn } from 'node:child_process';

/** Runs a program and collects its output. stdin can be a Buffer. */
export function run(cmd, args, { timeoutMs = 10 * 60 * 1000, input } = {}) {
  return new Promise((resolve) => {
    const out = [];
    let stderr = '';
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true });
    } catch (err) {
      resolve({ code: -1, stdout: '', stdoutBuffer: Buffer.alloc(0), stderr: String(err) });
      return;
    }
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => (stderr += d));
    child.stdin.on('error', () => {}); // the program may exit before reading all input
    if (input) child.stdin.end(input);
    else child.stdin.end();
    const finish = (code, extraErr = '') => {
      clearTimeout(timer);
      const stdoutBuffer = Buffer.concat(out);
      resolve({ code, stdout: stdoutBuffer.toString(), stdoutBuffer, stderr: stderr + extraErr });
    };
    child.on('error', (err) => finish(-1, String(err)));
    child.on('close', (code) => finish(code));
  });
}

export const works = async (cmd, args = ['--version']) => (await run(cmd, args, { timeoutMs: 20000 })).code === 0;

let cached; // undefined = not looked up yet
/** Returns a working ffmpeg command, or null. Tries config, then the system, then ffmpeg-static. */
export async function findFfmpeg(preferred = '') {
  if (cached !== undefined) return cached;
  const candidates = [preferred, 'ffmpeg'];
  try {
    const mod = await import('ffmpeg-static');
    if (mod.default) candidates.push(mod.default);
  } catch {
    // ffmpeg-static is optional
  }
  cached = null;
  for (const c of candidates.filter(Boolean)) {
    if (await works(c, ['-version'])) {
      cached = c;
      break;
    }
  }
  return cached;
}
