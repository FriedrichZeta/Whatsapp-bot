// The shared side of every game: answering by just typing, hint, give up, and the leaderboards.
import { current, finish, statsOf, tag } from './lib/games-engine.js';

const NAMES = {
  tebakkata: 'Tebak Kata', asahotak: 'Asah Otak', caklontong: 'Cak Lontong', susunkata: 'Susun Kata',
  tebakbendera: 'Tebak Bendera', tebakibukota: 'Tebak Ibukota', tebakkimia: 'Tebak Kimia', tebakemoji: 'Tebak Emoji',
  siapakahaku: 'Siapakah Aku', lengkapikalimat: 'Peribahasa', trivia: 'Trivia', math: 'Math', family100: 'Family 100',
  tebakangka: 'Tebak Angka', hangman: 'Hangman', wordchain: 'Word Chain', rps: 'Rock Paper Scissors',
};
const MEDALS = ['🥇', '🥈', '🥉'];

function board(rows, label) {
  return rows.map(([id, n], i) => `${MEDALS[i] || `${i + 1}.`} ${tag(id)} — *${n}* ${label}`).join('\n');
}

export default {
  category: 'game',
  commands: [
    {
      name: 'hint',
      aliases: ['clue', 'bantuan'],
      desc: 'Get a hint for the running game (lowers the prize)',
      async run(ctx) {
        const s = current(ctx);
        if (!s) {
          await ctx.reply(`🤔 No game is running here. Open the games menu: \`${ctx.prefix}menu game\``);
          return false;
        }
        if (!s.hint) {
          await ctx.reply(`🙅 *${s.title}* has no hints.`);
          return false;
        }
        await ctx.reply(await s.hint(ctx));
      },
    },
    {
      name: 'giveup',
      aliases: ['nyerah', 'skip'],
      desc: 'Give up on the running game and see the answer',
      async run(ctx) {
        const s = current(ctx);
        if (!s) {
          await ctx.reply(`🤔 No game is running here. Start one from \`${ctx.prefix}menu game\``);
          return false;
        }
        finish(ctx, s);
        const out = await s.giveup(ctx);
        await ctx.reply(typeof out === 'string' ? { text: out, mentions: ctx.isGroup ? [ctx.userId] : [] } : out);
      },
    },
    {
      name: 'topgame',
      aliases: ['topquiz'],
      desc: 'Game leaderboard for this group (or global)',
      usage: '[global]',
      async run(ctx) {
        const global = !ctx.isGroup || /^(global|all|semua)$/i.test(ctx.args[0] || '');
        let rows;
        if (global) {
          rows = ctx.db.users().map((u) => [u.id, u.data?.games?.total || 0]);
        } else {
          rows = Object.entries(ctx.db.group(ctx.chatId).data.games?.wins || {});
        }
        rows = rows.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
        if (!rows.length) {
          await ctx.reply(`🏆 Nobody has won a game ${global ? 'yet' : 'in this group yet'}. Be the first! 👉 \`${ctx.prefix}menu game\``);
          return;
        }
        const ids = rows.map(([id]) => id);
        const title = global ? '🌍 *TOP PLAYERS (GLOBAL)*' : '🏆 *TOP PLAYERS IN THIS GROUP*';
        const more = global ? '' : `\n\n_See everyone: \`${ctx.prefix}topgame global\`_`;
        await ctx.reply({ text: `${title}\n\n${board(rows, 'wins')}${more}`, mentions: ids });
      },
    },
    {
      name: 'gamestats',
      aliases: ['mygames'],
      desc: 'Your game wins and coins won',
      usage: '[@user]',
      async run(ctx) {
        const who = ctx.target() || ctx.userId;
        const user = ctx.db.findUser(who);
        const g = user ? statsOf(user) : { total: 0, wins: {}, coins: 0 };
        const name = who === ctx.userId ? 'Your' : `${tag(who)}'s`;
        const all = ctx.db.users().map((u) => [u.id, u.data?.games?.total || 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
        const rank = all.findIndex(([id]) => id === who);
        const lines = Object.entries(g.wins)
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `• ${NAMES[k] || k}: *${n}*`);
        await ctx.reply({
          text: [
            `🎮 *${name} game stats*`,
            '',
            `🏅 Total wins: *${g.total}*${rank >= 0 ? ` (rank #${rank + 1})` : ''}`,
            `💰 Coins won: *${g.coins}*`,
            lines.length ? `\n${lines.join('\n')}` : `\n_No wins yet. Try \`${ctx.prefix}tebakkata\` or \`${ctx.prefix}trivia\`!_`,
          ].join('\n'),
          mentions: who === ctx.userId ? [] : [who],
        });
      },
    },
  ],

  /** Plain messages are answers to the game running in that chat (if any). Only taken when they count. */
  async onMessage(ctx) {
    if (ctx.isCommand || !ctx.text?.trim()) return false;
    const s = current(ctx);
    if (!s?.answer || s.over) return false;
    return Boolean(await s.answer(ctx));
  },
};

export { NAMES };
