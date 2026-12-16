import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, media } from './helpers/harness.js';
import textTools from '../src/plugins/tools-text.js';
import imageTools, { imageFilter } from '../src/plugins/tools-image.js';
import convertTools from '../src/plugins/tools-convert.js';
import remindTools, { parseDelay, formatDelay, MAX_PER_USER } from '../src/plugins/tools-remind.js';
import textStickers from '../src/plugins/tools-textsticker.js';
import audioEffects, { parseCut } from '../src/plugins/audio-effects.js';
import aiTools, { parseTranslate } from '../src/plugins/ai-tools.js';
import { calculate, formatNumber, CalcError } from '../src/plugins/lib/tools-calc.js';
import {
  base64Decode, base64Encode, morseDecode, morseEncode, FANCY_STYLES, fancy, reverseText, makePassword,
} from '../src/plugins/lib/tools-text.js';
import { qrMatrix, qrPng, QR_MAX_BYTES } from '../src/plugins/lib/tools-qr.js';
import { EFFECTS, audioOutArgs, volumeFilter } from '../src/plugins/lib/tools-audio.js';
import { filterPath, parseTimestamp, isVoiceNote } from '../src/plugins/lib/tools-media.js';
import { buildAss, assText, fitFontSize, fontAvailable } from '../src/plugins/lib/tools-textsticker.js';
import { concatList } from '../src/plugins/lib/tools-anim.js';

const ALL = [textTools, imageTools, convertTools, remindTools, textStickers, audioEffects, aiTools];
const used = (h, user = 'alice') => h.db.user(user).limit.used;

// ---------- calculator ----------

test('calc gets maths right', () => {
  const cases = {
    '1+2*3': 7, '(1+2)*3': 9, '2^3^2': 512, '-2^2': -4, '2^-1': 0.5, '10 % 3': 1, '5!': 120,
    'sqrt(16) + sqrt 9': 7, 'sin(30)': 0.5, 'cos 60': 0.5, 'tan(45)': 1, 'log(1000)': 3, 'ln(e)': 1,
    'abs(-5)': 5, 'round(2.5)': 3, '2pi': 2 * Math.PI, '3(4+1)': 15, '5x3': 15, '10:4': 2.5, '10÷4': 2.5, '2**10': 1024,
    '((2))': 2, '.5 + .5': 1, 'floor(2.7) + ceil(2.1)': 5,
  };
  for (const [expr, want] of Object.entries(cases)) assert.ok(Math.abs(calculate(expr) - want) < 1e-9, `${expr} = ${calculate(expr)}`);
  assert.equal(formatNumber(calculate('0.1+0.2')), '0.3');
  assert.equal(formatNumber(calculate('1/3')), '0.333333333333');
  assert.equal(calculate('3!!'), 720);
});

test('calc rejects junk and code with a friendly error', () => {
  for (const junk of ['process.exit()', 'alert(1)', 'constructor', '1/0', 'sqrt(-1)', '((1)', '1)', '1+', '', 'abc',
    '9999^9999', 'tan 90', '2 3', '$', '1'.repeat(300), '1;2', 'this', '[1]', '"a"', '`1`', '171!', '2.5!', '(-8)^0.5']) {
    assert.throws(() => calculate(junk), CalcError, junk);
  }
});

test('!calc answers, and a bad sum is not charged', async () => {
  const h = harness({ plugins: [textTools] });
  await h.say('!calc (12 + 8) * 3');
  assert.match(h.lastText(), /= \*60\*/);
  await h.say('!calc 2 +');
  assert.match(h.lastText(), /ends too early/);
  await h.say('!hitung');
  assert.match(h.lastText(), /Calculator/);
  assert.equal(used(h), 0);
});

// ---------- text tools ----------

test('base64 round trip, and invalid input is refused', async () => {
  for (const s of ['halo dunia', 'émoji 😀 ✓', 'a', 'line\nbreak']) assert.equal(base64Decode(base64Encode(s)), s);
  assert.equal(base64Decode('aGFsbw'), 'halo'); // missing padding is fine
  assert.equal(base64Encode('???'), 'Pz8/');
  assert.equal(base64Decode('Pz8_'), '???'); // URL-safe base64 works too
  assert.equal(base64Decode('not base64!!'), null);
  assert.equal(base64Decode('/w=='), null); // binary, not text
  const h = harness({ plugins: [textTools] });
  await h.say('!b64 enc halo');
  assert.match(h.lastText(), /aGFsbw==/);
  await h.say('!base64 dec aGFsbw==');
  assert.match(h.lastText(), /halo/);
  await h.say('!base64 dec ###');
  assert.match(h.lastText(), /isn't valid/);
  await h.say('!base64 hello');
  assert.match(h.lastText(), /base64 enc/);
  await h.say('!base64 enc', { quoted: { sender: 'bob', text: 'from reply' } });
  assert.equal(base64Decode(h.lastText().split('\n')[1]), 'from reply');
});

test('morse round trip and auto-detect', async () => {
  assert.equal(morseEncode('SOS'), '... --- ...');
  assert.equal(morseDecode(morseEncode('Hello World 123?')), 'HELLO WORLD 123?');
  assert.equal(morseDecode('••• −−− •••'), 'SOS');
  assert.equal(morseEncode('café'), '-.-. .- ..-. .');
  assert.equal(morseDecode('...---...'), '?');
  const h = harness({ plugins: [textTools] });
  await h.say('!morse ... --- ... / .... ..');
  assert.match(h.lastText(), /SOS HI/);
  await h.say('!morse enc hi');
  assert.match(h.lastText(), /\.\.\.\. \.\./);
  await h.say('!morse 😀😀');
  assert.match(h.lastText(), /couldn't/);
});

test('fancy styles: every table covers a-z, styles can be picked', async () => {
  assert.ok(FANCY_STYLES.length >= 15);
  const alpha = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  FANCY_STYLES.forEach((s, i) => {
    const out = fancy(alpha, i);
    assert.ok(out && out !== alpha, s.name);
    assert.ok(!out.includes('undefined'), s.name);
    assert.ok([...fancy('abc', i)].length >= 3, s.name);
  });
  assert.equal(fancy('Hi 1', 0), '𝐇𝐢 𝟏');
  assert.equal(fancy('CHz', 5), 'ℂℍ𝕫'); // double-struck letters with their special code points
  assert.equal(fancy('ab', FANCY_STYLES.findIndex((s) => s.name === 'Upside Down')), 'qɐ');
  const h = harness({ plugins: [textTools] });
  await h.say('!fancy Hello');
  assert.match(h.lastText(), /1\.\* Bold\n𝐇𝐞𝐥𝐥𝐨/);
  assert.match(h.lastText(), /Small Caps\nʜᴇʟʟᴏ/);
  await h.say('!font 1 Hello');
  assert.equal(h.lastText(), '𝐇𝐞𝐥𝐥𝐨');
  await h.say('!styletext 2024 year'); // a number that isn't a style is just text
  assert.match(h.lastText(), /𝟐𝟎𝟐𝟒 𝐲𝐞𝐚𝐫/);
  await h.say('!fancy');
  assert.match(h.lastText(), /fancy 3/);
});

test('reversetext keeps emojis whole', async () => {
  assert.equal(reverseText('abc 👍🏽'), '👍🏽 cba');
  const h = harness({ plugins: [textTools] });
  await h.say('!reversetext halo');
  assert.equal(h.lastText(), 'olah');
});

test('password length and character mix', async () => {
  for (const n of [6, 16, 64]) {
    const p = makePassword(n);
    assert.equal(p.length, n);
    assert.match(p, /[a-z]/);
    assert.match(p, /[A-Z]/);
    assert.match(p, /[0-9]/);
    assert.match(p, /[^a-zA-Z0-9]/);
  }
  const h = harness({ plugins: [textTools] });
  await h.say('!password 20', { isGroup: false });
  assert.equal(h.lastText().match(/```(.+)```/)[1].length, 20);
  assert.doesNotMatch(h.lastText(), /group/);
  await h.say('!password');
  assert.equal(h.lastText().match(/```(.+)```/)[1].length, 16);
  assert.match(h.lastText(), /group can see/);
  await h.say('!password 3');
  assert.match(h.lastText(), /6 to 64/);
  await h.say('!uuid');
  assert.match(h.lastText(), /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/);
});

test('qr makes a PNG and costs a limit', async () => {
  assert.equal(qrMatrix('hello').length, 21); // version 1
  const png = qrPng('https://example.com');
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.throws(() => qrMatrix('x'.repeat(QR_MAX_BYTES + 1)));
  const h = harness({ plugins: [textTools] });
  await h.say('!qr https://example.com');
  assert.equal(h.last().image.toString('latin1', 1, 4), 'PNG');
  assert.equal(used(h), 1);
  await h.say('!qr');
  assert.match(h.lastText(), /qr <text/);
  await h.say(`!qr ${'x'.repeat(QR_MAX_BYTES + 5)}`);
  assert.match(h.lastText(), /too long/);
  assert.equal(used(h), 1);
});

// ---------- reminders ----------

test('parseDelay understands units', () => {
  assert.equal(parseDelay('10m'), 600_000);
  assert.equal(parseDelay('2h'), 7_200_000);
  assert.equal(parseDelay('1d'), 86_400_000);
  assert.equal(parseDelay('1h30m'), 5_400_000);
  assert.equal(parseDelay('5menit'), 300_000);
  assert.equal(parseDelay('2jam'), 7_200_000);
  assert.equal(parseDelay('10'), null);
  assert.equal(parseDelay('10x'), null);
  assert.equal(parseDelay('soon'), null);
  assert.equal(formatDelay(5_400_000), '1h 30m');
});

test('!remind fires in the same chat and tags the person', async () => {
  const h = harness({ plugins: [remindTools] });
  await h.say('!remind 10m check the oven', { user: 'bob' });
  assert.match(h.lastText(), /in \*10m\*/);
  await h.advance(9 * 60_000);
  assert.equal(h.sentTo.length, 0);
  await h.advance(60_000);
  assert.equal(h.sentTo.length, 1);
  const { chatId, reply } = h.sentTo[0];
  assert.equal(chatId, 'g1@g.us');
  assert.match(reply.text, /Reminder\* for @bob\n\ncheck the oven/);
  assert.deepEqual(reply.mentions, ['bob']);
  await h.say('!reminders', { user: 'bob' });
  assert.match(h.lastText(), /no reminders/);
});

test('!reminders lists and !delremind cancels', async () => {
  const h = harness({ plugins: [remindTools] });
  await h.say('!remind 2h second');
  await h.say('!remind 1h first');
  await h.say('!remind 3h other chat', { chat: 'g2@g.us' });
  await h.say('!reminders');
  assert.match(h.lastText(), /1\.\* in 1h · first\n\*2\.\* in 2h · second/);
  assert.doesNotMatch(h.lastText(), /other chat/);
  await h.say('!delremind 1');
  assert.match(h.lastText(), /Deleted reminder: _first_/);
  await h.say('!delremind 5');
  assert.match(h.lastText(), /from 1 to 1/);
  await h.advance(4 * 3600_000);
  assert.deepEqual(h.sentTo.map((s) => s.reply.text.split('\n\n')[1]), ['second', 'other chat']);
});

test('!remind refuses bad times and too many reminders', async () => {
  const h = harness({ plugins: [remindTools] });
  await h.say('!remind 8d too far');
  assert.match(h.lastText(), /1 minute and 7 days/);
  await h.say('!remind 10s too soon');
  assert.match(h.lastText(), /1 minute and 7 days/);
  await h.say('!remind tomorrow something');
  assert.match(h.lastText(), /Reminders/);
  for (let i = 0; i < MAX_PER_USER; i += 1) await h.say(`!remind ${i + 1}m r${i}`);
  await h.say('!remind 1h one more');
  assert.match(h.lastText(), /already have 10/);
});

test('saved reminders are re-armed after a restart', async () => {
  const h = harness({ plugins: [remindTools] });
  // As if the bot had saved this before restarting: no timer runs for it yet.
  h.db.settings.data.reminders = { nextId: 2, list: [{ id: 1, userId: 'carol', chatId: 'g1@g.us', at: h.now() + 60_000, text: 'saved', created: 0 }] };
  await h.say('hello'); // any message wakes the plugin up
  await h.advance(60_000);
  assert.equal(h.sentTo.length, 1);
  assert.match(h.sentTo[0].reply.text, /@carol\n\nsaved/);
  assert.equal(h.db.settings.data.reminders.list.length, 0);
});

// ---------- media: hints, missing ffmpeg, argument building ----------

test('media commands without an attachment show a hint and cost nothing', async () => {
  const h = harness({ plugins: ALL, services: { ffmpeg: async () => '/no/ffmpeg' } });
  for (const [cmd, want] of [['!bass', /voice note or song or video/], ['!grayscale', /photo or sticker/], ['!tovideo', /a sticker/],
    ['!tomp3', /a video or voice note/], ['!cutaudio 1 5', /voice note or song or video/], ['!resize 512x512', /photo or sticker with `!resize <width>x<height>`/],
    ['!mutevideo', /a video/], ['!ocr', /Send a photo/]]) {
    await h.say(cmd);
    assert.match(h.lastText(), want, cmd);
  }
  // A photo is not audio: still the hint.
  await h.say('!nightcore', { attachments: { self: media('image'), quoted: null } });
  assert.match(h.lastText(), /Send a voice note/);
  assert.equal(used(h), 0);
});

test('media commands say when ffmpeg is not installed', async () => {
  for (const services of [{ ffmpeg: async () => null }, {}]) {
    const h = harness({ plugins: ALL, services });
    await h.say('!bass', { attachments: { self: null, quoted: media('audio') } });
    assert.match(h.lastText(), /ffmpeg isn't installed/);
    await h.say('!blur', { attachments: { self: media('image'), quoted: null } });
    assert.match(h.lastText(), /ffmpeg isn't installed/);
    await h.say('!ttp hello');
    assert.match(h.lastText(), /ffmpeg isn't installed/);
    assert.equal(used(h), 0);
  }
});

test('option errors are explained before anything is downloaded', async () => {
  const h = harness({ plugins: ALL, services: { ffmpeg: async () => null } });
  const photo = { attachments: { self: media('image'), quoted: null } };
  await h.say('!resize big', photo);
  assert.match(h.lastText(), /resize 512x512/);
  await h.say('!rotate 45', photo);
  assert.match(h.lastText(), /90, 180 or 270/);
  await h.say('!volume 9000');
  assert.match(h.lastText(), /1 to 500/);
  await h.say('!cutaudio 30 10');
  assert.match(h.lastText(), /after the start/);
  await h.say('!ttp');
  assert.match(h.lastText(), /sticker text/);
  await h.say(`!brat ${'x'.repeat(200)}`);
  assert.match(h.lastText(), /too long/);
  assert.equal(used(h), 0);
});

test('image filters are built from the options', () => {
  assert.deepEqual(imageFilter('resize', ['512x256']), { filter: 'scale=512:256:flags=lanczos', label: '512×256' });
  assert.equal(imageFilter('resize', ['800']).filter, 'scale=800:-1:flags=lanczos');
  assert.equal(imageFilter('resize', ['5x5']).error, 'range');
  assert.equal(imageFilter('resize', []).error, 'size');
  assert.equal(imageFilter('mirror', []).filter, 'hflip');
  assert.equal(imageFilter('mirror', ['v']).filter, 'vflip');
  assert.equal(imageFilter('rotate', []).filter, 'transpose=clock');
  assert.equal(imageFilter('rotate', ['-90']).filter, 'transpose=cclock');
  assert.equal(imageFilter('rotate', ['180']).filter, 'hflip,vflip');
  assert.equal(imageFilter('blur', ['99']).error, 'blur');
  assert.equal(imageFilter('blur', []).filter, 'gblur=sigma=10');
  assert.equal(imageFilter('compress', ['10']).quality, 31);
  assert.ok(imageFilter('compress', ['1']).quality < imageFilter('compress', ['5']).quality);
  assert.equal(imageFilter('grayscale').filter, 'hue=s=0');
  assert.equal(imageFilter('invert').filter, 'negate');
});

test('audio effect table is sane', () => {
  const names = new Set();
  for (const e of EFFECTS) {
    for (const n of [e.name, ...e.aliases]) {
      assert.ok(!names.has(n), `duplicate ${n}`);
      names.add(n);
    }
    assert.ok(e.desc && typeof e.af === 'string' && e.af.length > 3, e.name);
    assert.doesNotMatch(e.af, /undefined|NaN/, e.name);
    for (const [, v] of e.af.matchAll(/atempo=([\d.]+)/g)) assert.ok(v >= 0.5 && v <= 2, `${e.name} atempo ${v}`);
  }
  for (const want of ['bass', 'blown', 'deep', 'earrape', 'fast', 'fat', 'nightcore', 'reverse', 'robot', 'slow', 'smooth', 'tupai', 'vibra', 'echo', '8d']) {
    assert.ok(names.has(want), want);
  }
  // Loud effects always end with the limiter so they can't clip.
  for (const n of ['earrape', 'bass', 'blown']) assert.match(EFFECTS.find((e) => e.name === n).af, /alimiter=limit=0\.\d+/);
  assert.equal(volumeFilter(50), 'volume=0.5');
  assert.match(volumeFilter(300), /^volume=3,alimiter/);
  assert.ok(EFFECTS.find((e) => e.name === '8d').stereo);
  const vn = audioOutArgs({ ptt: true, filter: 'areverse' });
  assert.deepEqual(vn.slice(vn.indexOf('-c:a'), vn.indexOf('-c:a') + 2), ['-c:a', 'libopus']);
  assert.ok(audioOutArgs().includes('libmp3lame'));
});

test('small media helpers', () => {
  assert.equal(parseTimestamp('90'), 90);
  assert.equal(parseTimestamp('1:30'), 90);
  assert.equal(parseTimestamp('01:02:03'), 3723);
  assert.equal(parseTimestamp('1m30s'), 90);
  assert.equal(parseTimestamp('1:75'), null);
  assert.equal(parseTimestamp('abc'), null);
  assert.deepEqual(parseCut(['0:30', '1:15']), { start: 30, end: 75 });
  assert.equal(parseCut(['5']).error, 'usage');
  assert.equal(parseCut(['0', '700']).error, 'long');
  assert.equal(filterPath('C:\\Users\\me\\a.ass'), "'C\\:/Users/me/a.ass'");
  assert.ok(isVoiceNote(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(20), Buffer.from('OpusHead')])));
  assert.ok(!isVoiceNote(Buffer.from('ID3 mp3 data')));
  const list = concatList([{ delay: 100 }, { delay: 200 }]);
  assert.match(list, /^file 'f0\.png'\nduration 0\.100\nfile 'f1\.png'\nduration 0\.200/);
  assert.equal(list.match(/duration/g).length, 2 * 4); // 0.3 s sticker looped (max 4 times)
});

test('text sticker subtitles are escaped and sized', () => {
  assert.ok(fontAvailable(), 'assets/fonts/LiberationSans-Regular.ttf is bundled');
  assert.equal(assText('a {\\b1} b\nc'), 'a (/b1) b\\Nc');
  assert.ok(fitFontSize('hi') > fitFontSize('a much longer sentence with lots of words in it'));
  assert.ok(fitFontSize('x'.repeat(150)) >= 26);
  const ass = buildAss('attp', 'hey');
  assert.match(ass, /Dialogue: .*\\t\(0,250,\\c&H0080FF&\).*hey$/m);
  assert.match(buildAss('brat', 'hey'), /Style: T,Liberation Sans,\d+,&H00000000/);
  assert.doesNotMatch(buildAss('attp', 'hey', { mask: true }), /\\t\(/);
});

// ---------- AI tools (mocked client) ----------

function mockAi(text = 'Hello everyone', stop = 'end_turn') {
  const calls = [];
  return {
    calls,
    client: { messages: { create: async (p) => (calls.push(p), { content: [{ type: 'text', text }], stop_reason: stop }) } },
  };
}

test('parseTranslate picks the language when it knows it', () => {
  assert.deepEqual(parseTranslate(['en', 'selamat', 'pagi']), { lang: 'English', text: 'selamat pagi' });
  assert.deepEqual(parseTranslate(['jawa'], 'quoted text'), { lang: 'Javanese', text: 'quoted text' });
  assert.deepEqual(parseTranslate(['apa', 'kabar']), { lang: null, text: 'apa kabar' });
});

test('!tr translates text and replies, with the right request', async () => {
  const ai = mockAi('Good morning everyone');
  const h = harness({ plugins: [aiTools], services: { ai: ai.client, aiModel: 'test-model' } });
  await h.say('!tr en selamat pagi semua');
  assert.equal(h.lastText(), '🌐 *English*\n\nGood morning everyone');
  const p = ai.calls[0];
  assert.equal(p.model, 'test-model');
  assert.equal(p.messages[0].content, 'selamat pagi semua');
  assert.match(p.system, /into English/);
  assert.deepEqual(p.output_config, { effort: 'low' });
  assert.equal(used(h), 1);
  // Reply to a message with just the language.
  await h.say('!terjemah ja', { quoted: { sender: 'bob', text: 'thank you' } });
  assert.match(ai.calls[1].system, /into Japanese/);
  assert.equal(ai.calls[1].messages[0].content, 'thank you');
  await h.say('!tr');
  assert.match(h.lastText(), /Translate/);
  assert.equal(ai.calls.length, 2);
});

test('AI tools use the beta API with safety fallbacks when the client has it', async () => {
  const calls = [];
  const client = { beta: { messages: { create: async (p) => (calls.push(p), { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }) } } };
  const h = harness({ plugins: [aiTools], services: { ai: client, aiModel: 'm' } });
  await h.say('!explain black holes');
  assert.equal(h.lastText(), '💡 ok');
  assert.deepEqual(calls[0].betas, ['server-side-fallback-2026-07-01']);
  assert.equal(calls[0].fallbacks, 'default');
  assert.deepEqual(calls[0].cache_control, { type: 'ephemeral' });
});

test('!ocr and !describe send the photo as a base64 image block', async () => {
  const ai = mockAi('MENU\nNasi goreng 15k');
  const h = harness({ plugins: [aiTools], services: { ai: ai.client, aiModel: 'm' } });
  const png = qrPng('x'); // any real PNG
  await h.say('!ocr', { attachments: { self: null, quoted: media('image', png) } });
  assert.equal(h.lastText(), '📝 *Text found:*\n\nMENU\nNasi goreng 15k');
  const [img, q] = ai.calls[0].messages[0].content;
  assert.equal(img.type, 'image');
  assert.equal(img.source.media_type, 'image/png');
  assert.equal(img.source.data, png.toString('base64'));
  assert.equal(q.type, 'text');
  await h.say('!whatisthis what colour is it?', { attachments: { self: media('image', png), quoted: null } });
  assert.equal(ai.calls[1].messages[0].content[1].text, 'what colour is it?');
  assert.equal(used(h), 2);
  // Not a picture we can read.
  await h.say('!describe', { attachments: { self: media('image', Buffer.from('nope')), quoted: null } });
  assert.match(h.lastText(), /couldn't read that picture/);
  assert.equal(used(h), 2);
});

test('!ocr with no text found, refusals and summaries', async () => {
  const none = mockAi('NO_TEXT');
  let h = harness({ plugins: [aiTools], services: { ai: none.client, aiModel: 'm' } });
  await h.say('!ocr', { attachments: { self: media('image', qrPng('x')), quoted: null } });
  assert.match(h.lastText(), /couldn't find any text/);
  assert.equal(used(h), 0);

  const refuse = mockAi('', 'refusal');
  h = harness({ plugins: [aiTools], services: { ai: refuse.client, aiModel: 'm' } });
  await h.say('!grammar some text');
  assert.match(h.lastText(), /can't help with that/);
  assert.equal(used(h), 0);

  const sum = mockAi('Main point.\n- a\n- b');
  h = harness({ plugins: [aiTools], services: { ai: sum.client, aiModel: 'm' } });
  await h.say('!ringkas', { quoted: { sender: 'bob', text: 'long story '.repeat(30) } });
  assert.match(h.lastText(), /Summary\*\n\nMain point/);
  assert.equal(sum.calls[0].messages[0].content, 'long story '.repeat(30).trim());
  await h.say('!summarize short');
  assert.match(h.lastText(), /already short/);
  assert.equal(sum.calls.length, 1);
});

test('AI tools say when AI is not set up, and API errors are not charged', async () => {
  let h = harness({ plugins: [aiTools], services: { ai: null } });
  await h.say('!explain gravity');
  assert.match(h.lastText(), /AI isn't set up/);
  await h.say('!ocr', { attachments: { self: media('image'), quoted: null } });
  assert.match(h.lastText(), /AI isn't set up/);
  assert.equal(used(h), 0);

  const client = { messages: { create: async () => { throw new Error('boom'); } } };
  h = harness({ plugins: [aiTools], services: { ai: client, aiModel: 'm' } });
  const errors = console.error;
  console.error = () => {};
  try {
    await h.say('!explain gravity');
  } finally {
    console.error = errors;
  }
  assert.match(h.lastText(), /Something went wrong/);
  assert.equal(used(h), 0);
});

test('my plugins load together without name clashes', () => {
  const h = harness({ plugins: ALL });
  const names = h.router.names();
  for (const n of ['calc', 'b64', 'morse', 'fancy', 'font', 'qr', 'remind', 'reminders', 'delremind', 'tovideo', 'togif', 'tomp3',
    'tovn', 'resize', 'mirror', 'grayscale', 'blur', 'invert', 'rotate', 'compress', 'mutevideo', 'reversevideo', 'ttp', 'attp', 'brat',
    'cutaudio', 'trim', 'volume', '8d', 'tupai', 'translate', 'tr', 'terjemah', 'ocr', 'describe', 'whatisthis', 'summarize', 'ringkas',
    'grammar', 'explain']) {
    assert.ok(names.includes(n), n);
  }
  assert.ok(!names.includes('math') && !names.includes('flip') && !names.includes('kalkulator'));
  const cats = Object.groupBy(h.router.commandList(), (c) => c.category);
  assert.ok(cats.tools.length >= 20 && cats.audio.length >= 17 && cats.ai.length === 6 && cats.sticker.length === 3);
});
