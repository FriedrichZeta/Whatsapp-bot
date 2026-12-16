// Text tools: calculator, base64, Morse code, fancy letters, reverse text, passwords, UUIDs, QR codes.
import crypto from 'node:crypto';
import { CalcError, calculate, formatNumber } from './lib/tools-calc.js';
import { QR_MAX_BYTES, qrPng } from './lib/tools-qr.js';
import {
  FANCY_STYLES, PASSWORD_MAX, PASSWORD_MIN, base64Decode, base64Encode, fancy, looksLikeMorse, makePassword,
  morseDecode, morseEncode, reverseText,
} from './lib/tools-text.js';

const MAX_TEXT = 2000;
/** The text a tool works on: what was typed, else the replied-to message. */
const input = (ctx, text = ctx.text) => (text || ctx.quoted?.text || '').trim();

export default {
  category: 'tools',
  commands: [
    {
      name: 'calc',
      aliases: ['calculator', 'hitung'],
      desc: 'Calculator: + - * / ^ % ( ), sqrt, sin, cos, tan, log, ln, pi...',
      usage: '<sum>',
      async run(ctx) {
        if (!ctx.text) {
          await ctx.reply([
            '🧮 *Calculator*',
            `\`${ctx.prefix}calc (12 + 8) * 3\``,
            `\`${ctx.prefix}calc sqrt(144) + 2^5\``,
            `\`${ctx.prefix}calc sin(30) + log(100)\``,
            '_Signs: + - * / ^ % ( ) and x × ÷ :_',
            '_Functions: sqrt cbrt sin cos tan asin acos atan log ln abs round floor ceil, n! · Constants: pi, e · Angles are in degrees._',
          ].join('\n'));
          return false;
        }
        try {
          const result = calculate(ctx.text);
          await ctx.reply(`🧮 ${ctx.text.trim()}\n= *${formatNumber(result)}*`);
        } catch (err) {
          if (!(err instanceof CalcError)) throw err;
          await ctx.reply(`🧮 ${err.message}\nExample: \`${ctx.prefix}calc 2 * (3 + 4)\``);
          return false;
        }
      },
    },
    {
      name: 'base64',
      aliases: ['b64'],
      desc: 'Encode text to base64, or decode it back',
      usage: 'enc|dec <text>',
      async run(ctx) {
        const mode = (ctx.args[0] || '').toLowerCase();
        const text = input(ctx, ctx.args.slice(1).join(' '));
        const hint = `🔐 Use \`${ctx.prefix}base64 enc <text>\` or \`${ctx.prefix}base64 dec <base64>\` (or reply to a message).`;
        if (!['enc', 'encode', 'dec', 'decode'].includes(mode) || !text) {
          await ctx.reply(hint);
          return false;
        }
        if (text.length > MAX_TEXT * 2) {
          await ctx.reply(`🔐 That's too long (max ${MAX_TEXT * 2} characters).`);
          return false;
        }
        if (mode.startsWith('enc')) {
          await ctx.reply(`🔐 *Base64:*\n${base64Encode(text)}`);
          return;
        }
        const decoded = base64Decode(text);
        if (decoded === null) {
          await ctx.reply("🔐 That isn't valid base64 text.");
          return false;
        }
        await ctx.reply(`🔓 *Decoded:*\n${decoded}`);
      },
    },
    {
      name: 'morse',
      aliases: ['sandimorse'],
      desc: 'Turn text into Morse code, or Morse back into text',
      usage: 'enc|dec <text>',
      async run(ctx) {
        let mode = (ctx.args[0] || '').toLowerCase();
        let text = input(ctx, ctx.args.slice(1).join(' '));
        if (!['enc', 'encode', 'dec', 'decode'].includes(mode)) {
          // No mode given: guess from the text.
          text = input(ctx);
          mode = looksLikeMorse(text) ? 'dec' : 'enc';
        }
        if (!text) {
          await ctx.reply(`📡 Use \`${ctx.prefix}morse enc SOS\` or \`${ctx.prefix}morse dec ... --- ...\``);
          return false;
        }
        if (text.length > MAX_TEXT) {
          await ctx.reply(`📡 That's too long (max ${MAX_TEXT} characters).`);
          return false;
        }
        const out = mode.startsWith('enc') ? morseEncode(text) : morseDecode(text);
        if (!out) {
          await ctx.reply("📡 I couldn't turn that into Morse code. Letters, numbers and basic punctuation only.");
          return false;
        }
        await ctx.reply(`📡 ${mode.startsWith('enc') ? '*Morse:*' : '*Text:*'}\n${out}`);
      },
    },
    {
      name: 'fancy',
      aliases: ['font', 'styletext', 'fancytext'],
      desc: 'Write text in fancy Unicode letters (bold, script, bubble...)',
      usage: '[style number] <text>',
      async run(ctx) {
        const n = Number(ctx.args[0]);
        const pick = Number.isInteger(n) && n >= 1 && n <= FANCY_STYLES.length && ctx.args.length > 1;
        const text = input(ctx, pick ? ctx.args.slice(1).join(' ') : ctx.text);
        if (!text) {
          await ctx.reply(`✨ Use \`${ctx.prefix}fancy <text>\` to see every style, or \`${ctx.prefix}fancy 3 <text>\` for just style 3.`);
          return false;
        }
        if (text.length > 300) {
          await ctx.reply('✨ That text is too long (max 300 characters).');
          return false;
        }
        if (pick) {
          await ctx.reply(fancy(text, n - 1));
          return;
        }
        const lines = FANCY_STYLES.map((s, i) => `*${i + 1}.* ${s.name}\n${fancy(text, i)}`);
        await ctx.reply(`✨ *Fancy text*\n\n${lines.join('\n\n')}\n\n_Pick one: \`${ctx.prefix}fancy <number> <text>\`_`);
      },
    },
    {
      name: 'reversetext',
      aliases: ['reversetxt', 'teksbalik'],
      desc: 'Write text backwards',
      usage: '<text>',
      async run(ctx) {
        const text = input(ctx);
        if (!text) {
          await ctx.reply(`🔄 Use \`${ctx.prefix}reversetext <text>\` or reply to a message.`);
          return false;
        }
        await ctx.reply(reverseText(text.slice(0, MAX_TEXT)));
      },
    },
    {
      name: 'password',
      aliases: ['genpass', 'katasandi'],
      desc: 'Make a strong random password',
      usage: '[length]',
      async run(ctx) {
        const len = ctx.args[0] ? Number(ctx.args[0]) : 16;
        if (!Number.isInteger(len) || len < PASSWORD_MIN || len > PASSWORD_MAX) {
          await ctx.reply(`🔑 Length must be a number from ${PASSWORD_MIN} to ${PASSWORD_MAX}, like \`${ctx.prefix}password 20\`.`);
          return false;
        }
        const note = ctx.isGroup ? '\n\n_⚠️ Everyone in this group can see it. Use it in a private chat for real accounts._' : '';
        await ctx.reply(`🔑 *Password (${len}):*\n\`\`\`${makePassword(len)}\`\`\`${note}`);
      },
    },
    {
      name: 'uuid',
      aliases: ['guid'],
      desc: 'Make a random UUID',
      async run(ctx) {
        await ctx.reply(`🆔 \`${crypto.randomUUID()}\``);
      },
    },
    {
      name: 'qr',
      aliases: ['qrcode', 'toqr'],
      desc: 'Turn text or a link into a QR code',
      usage: '<text or link>',
      limit: 1,
      async run(ctx) {
        const text = input(ctx);
        if (!text) {
          await ctx.reply(`🔳 Use \`${ctx.prefix}qr <text or link>\`, like \`${ctx.prefix}qr https://example.com\`.`);
          return false;
        }
        if (Buffer.byteLength(text) > QR_MAX_BYTES) {
          await ctx.reply(`🔳 That's too long for a QR code (max about ${QR_MAX_BYTES} characters).`);
          return false;
        }
        const preview = text.length > 60 ? `${text.slice(0, 60)}…` : text;
        await ctx.reply({ image: qrPng(text), caption: `🔳 QR code for: ${preview}` });
      },
    },
  ],
};
