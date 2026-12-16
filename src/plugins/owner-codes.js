// Redeem codes for the RPG: the owner makes codes worth coins, players claim them with the RPG's
// redeem command. Stored in the RPG's shared world data: world.redeemCodes[CODE].
import { formatDuration } from '../core/plugins.js';
import { DAY } from './lib/main-util.js';

const CODE_RE = /^[A-Z0-9_-]{3,32}$/;

function codesOf(ctx) {
  const store = ctx.services.rpgStore;
  if (!store?.world) return null;
  store.world.redeemCodes ||= {};
  return store.world.redeemCodes;
}

async function noStore(ctx) {
  await ctx.reply('🎮 The RPG game isn\'t running, so redeem codes are not available.');
  return false;
}

export default {
  category: 'owner',
  commands: [
    {
      name: 'addcode',
      aliases: ['createcode'],
      desc: 'Make an RPG redeem code worth coins',
      usage: '<CODE> <coins> [uses] [days]',
      example: 'addcode NEWYEAR 5000 100 7',
      owner: true,
      async run(ctx) {
        const codes = codesOf(ctx);
        if (!codes) return noStore(ctx);
        const [rawCode, coinsText, usesText = '0', daysText = '0'] = ctx.args;
        const code = (rawCode || '').toUpperCase();
        const coins = Number(coinsText);
        const uses = Number(usesText);
        const days = Number(daysText);
        const ok =
          CODE_RE.test(code) &&
          Number.isInteger(coins) && coins > 0 && coins <= 1e9 &&
          Number.isInteger(uses) && uses >= 0 &&
          Number.isFinite(days) && days >= 0 && days <= 3650;
        if (!ok) {
          await ctx.reply(
            [
              `👉 \`${ctx.prefix}addcode <CODE> <coins> [uses] [days]\``,
              `Example: \`${ctx.prefix}addcode NEWYEAR 5000 100 7\``,
              '• CODE: 3-32 letters/numbers',
              '• uses: how many people can claim it (0 = unlimited)',
              '• days: how long it works (0 = forever)',
            ].join('\n'),
          );
          return false;
        }
        const replaced = Boolean(codes[code]);
        codes[code] = { coins, xp: 0, items: {}, uses, usedBy: [], expires: days ? ctx.now() + days * DAY : 0 };
        ctx.services.rpgStore.save();
        await ctx.reply(
          [
            `🎁 Code *${code}* ${replaced ? 'replaced' : 'created'}!`,
            `💰 ${coins.toLocaleString('en-US')} coins`,
            `👥 ${uses ? `${uses} uses` : 'Unlimited uses'} (each player once)`,
            `⏳ ${days ? `Works for ${formatDuration(days * DAY)}` : 'Never expires'}`,
            '',
            `Players claim it with \`${ctx.prefix}redeem ${code}\``,
          ].join('\n'),
        );
      },
    },
    {
      name: 'delcode',
      desc: 'Delete an RPG redeem code',
      usage: '<CODE>',
      owner: true,
      async run(ctx) {
        const codes = codesOf(ctx);
        if (!codes) return noStore(ctx);
        const code = (ctx.args[0] || '').toUpperCase();
        if (!code) {
          await ctx.reply(`👉 \`${ctx.prefix}delcode <CODE>\`  ·  See them: \`${ctx.prefix}listcode\``);
          return false;
        }
        if (!codes[code]) {
          await ctx.reply(`❓ There's no code called *${code}*.`);
          return false;
        }
        delete codes[code];
        ctx.services.rpgStore.save();
        await ctx.reply(`🗑️ Code *${code}* deleted.`);
      },
    },
    {
      name: 'listcode',
      aliases: ['listcodes'],
      desc: 'Every RPG redeem code',
      owner: true,
      async run(ctx) {
        const codes = codesOf(ctx);
        if (!codes) return noStore(ctx);
        const entries = Object.entries(codes);
        if (!entries.length) {
          await ctx.reply(`🎁 No redeem codes yet. Make one: \`${ctx.prefix}addcode <CODE> <coins> [uses] [days]\``);
          return;
        }
        const rows = entries.map(([code, c]) => {
          const used = c.usedBy?.length || 0;
          const expired = c.expires && c.expires <= ctx.now();
          const full = c.uses && used >= c.uses;
          const state = expired ? ' ❌ expired' : full ? ' ❌ used up' : '';
          const left = c.expires ? (expired ? '' : ` · ⏳ ${formatDuration(c.expires - ctx.now())}`) : ' · ⏳ forever';
          return `• *${code}*${state}\n   💰 ${Number(c.coins || 0).toLocaleString('en-US')} · 👥 ${used}/${c.uses || '∞'}${left}`;
        });
        await ctx.reply(`🎁 *Redeem codes* (${entries.length})\n\n${rows.join('\n')}`);
      },
    },
  ],
};
