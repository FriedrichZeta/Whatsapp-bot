// Text helpers: base64, Morse code, fancy Unicode letters, reversing, passwords.
import crypto from 'node:crypto';

// ---------- base64 ----------

export const base64Encode = (text) => Buffer.from(String(text), 'utf8').toString('base64');

/** Decodes base64 (normal or URL-safe) to text. Returns null if it isn't valid base64 text. */
export function base64Decode(input) {
  const s = String(input || '').replace(/\s+/g, '');
  if (!s || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(s) || s.replace(/=+$/, '').length % 4 === 1) return null;
  const buf = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    // Binary data that happens to be valid UTF-8 still shows up as control characters.
    return /[\x00-\x08\x0e-\x1f]/.test(text) ? null : text;
  } catch {
    return null;
  }
}

// ---------- Morse ----------

export const MORSE = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---',
  k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-',
  u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
  '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.',
  $: '...-..-', '@': '.--.-.',
};
const FROM_MORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

/** Text → Morse: letters split by spaces, words by " / ". Characters without a code are skipped. */
export function morseEncode(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // é → e
    .split(/\s+/)
    .map((w) => [...w].map((c) => MORSE[c]).filter(Boolean).join(' '))
    .filter(Boolean)
    .join(' / ');
}

/** Morse → text. Accepts · • for dots and − — _ for dashes. Unknown codes become "?". */
export function morseDecode(code) {
  return String(code)
    .replace(/[·•∙]/g, '.')
    .replace(/[−—–_]/g, '-')
    .trim()
    .split(/\s*[/|]\s*|\s{3,}/)
    .map((w) => w.split(/\s+/).filter(Boolean).map((c) => FROM_MORSE[c] ?? '?').join(''))
    .filter(Boolean)
    .join(' ')
    .toUpperCase();
}

export const looksLikeMorse = (s) => /^[\s.\-·•∙−—–_/|]+$/.test(s) && /[.\-·•∙−—–_]/.test(s);

// ---------- fancy letters ----------

const cp = (n) => String.fromCodePoint(n);
/** A style from Unicode's maths alphabets: A-Z, a-z and 0-9 each start at a code point. */
function offsets(upper, lower, digits, holes = {}) {
  return (c) => {
    if (holes[c]) return cp(holes[c]);
    const code = c.charCodeAt(0);
    if (upper && c >= 'A' && c <= 'Z') return cp(upper + code - 65);
    if (lower && c >= 'a' && c <= 'z') return cp(lower + code - 97);
    if (digits && c >= '0' && c <= '9') return cp(digits + code - 48);
    return c;
  };
}
/** A style from a lookup string for a-z (and optional A-Z). */
function table(lower, upper = lower) {
  const lo = [...lower];
  const up = [...upper];
  return (c) => {
    if (c >= 'a' && c <= 'z') return lo[c.charCodeAt(0) - 97];
    if (c >= 'A' && c <= 'Z') return up[c.charCodeAt(0) - 65];
    return c;
  };
}
const upperOnly = (start) => (c) => {
  const u = c.toUpperCase();
  return u >= 'A' && u <= 'Z' && u.length === 1 ? cp(start + u.charCodeAt(0) - 65) : c;
};

const UPSIDE = table('ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz', '∀ᗺƆᗡƎℲ⅁HIſʞ˥WNOԀΌᴚS⊥∩ΛMX⅄Z');
const FLIP_PUNCT = { '.': '˙', ',': "'", '?': '¿', '!': '¡', "'": ',', '(': ')', ')': '(', '6': '9', '9': '6' };

/** name → (text) => styled text */
export const FANCY_STYLES = [
  { name: 'Bold', map: offsets(0x1d400, 0x1d41a, 0x1d7ce) },
  { name: 'Italic', map: offsets(0x1d434, 0x1d44e, 0, { h: 0x210e }) },
  { name: 'Bold Italic', map: offsets(0x1d468, 0x1d482) },
  { name: 'Script', map: offsets(0x1d4d0, 0x1d4ea) },
  { name: 'Gothic', map: offsets(0x1d56c, 0x1d586) },
  {
    name: 'Double-struck',
    map: offsets(0x1d538, 0x1d552, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }),
  },
  { name: 'Sans Bold', map: offsets(0x1d5d4, 0x1d5ee, 0x1d7ec) },
  { name: 'Sans Italic', map: offsets(0x1d608, 0x1d622) },
  { name: 'Monospace', map: offsets(0x1d670, 0x1d68a, 0x1d7f6) },
  {
    name: 'Bubble',
    map: (c) => (c === '0' ? '⓪' : c >= '1' && c <= '9' ? cp(0x2460 + c.charCodeAt(0) - 49) : offsets(0x24b6, 0x24d0)(c)),
  },
  { name: 'Dark Bubble', map: upperOnly(0x1f150) },
  { name: 'Squares', map: upperOnly(0x1f130) },
  { name: 'Dark Squares', map: upperOnly(0x1f170) },
  { name: 'Small Caps', map: table('ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ') },
  { name: 'Tiny', map: table('ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖᑫʳˢᵗᵘᵛʷˣʸᶻ', 'ᴬᴮᶜᴰᴱᶠᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾQᴿˢᵀᵁⱽᵂˣʸᶻ') },
  { name: 'Wide', map: (c) => (c === ' ' ? '　' : c >= '!' && c <= '~' ? cp(c.charCodeAt(0) + 0xfee0) : c) },
  { name: 'Strikethrough', map: (c) => (c === ' ' ? c : `${c}̶`) },
  { name: 'Underline', map: (c) => (c === ' ' ? c : `${c}̲`) },
  { name: 'Upside Down', map: (c) => FLIP_PUNCT[c] || UPSIDE(c), reverse: true },
];

export function fancy(text, styleIndex) {
  const style = FANCY_STYLES[styleIndex];
  const chars = [...String(text)].map(style.map);
  return (style.reverse ? chars.reverse() : chars).join('');
}

// ---------- misc ----------

/** Reverses text without breaking emojis or accented letters. */
export function reverseText(text) {
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return [...seg.segment(String(text))].map((s) => s.segment).reverse().join('');
}

const SETS = {
  lower: 'abcdefghijkmnopqrstuvwxyz',
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  digits: '23456789',
  symbols: '!@#$%^&*-_=+?',
};
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 64;

/** A random password with at least one of each kind of character (crypto random). */
export function makePassword(length = 16, randomInt = crypto.randomInt) {
  const n = Math.min(PASSWORD_MAX, Math.max(PASSWORD_MIN, Math.floor(length)));
  const sets = Object.values(SETS);
  const all = sets.join('');
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < n) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
