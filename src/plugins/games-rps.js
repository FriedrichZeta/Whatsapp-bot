// Rock paper scissors (suit): against the bot, or challenge someone in a group.
// In a duel both players send their pick to the bot in a private chat; the result is announced in the group.
import { award, prizeText, scratch, tag } from './lib/games-engine.js';

export const BOT_PRIZE = 15;
export const DUEL_PRIZE = 30;
const DUEL_MS = 120_000;

const MOVES = {
  rock: { emoji: '✊', beats: 'scissors', id: 'batu' },
  paper: { emoji: '✋', beats: 'rock', id: 'kertas' },
  scissors: { emoji: '✌️', beats: 'paper', id: 'gunting' },
};
const WORDS = {
  rock: 'rock', r: 'rock', batu: 'rock', '✊': 'rock', stone: 'rock',
  paper: 'paper', p: 'paper', kertas: 'paper', '✋': 'paper', '🖐️': 'paper',
  scissors: 'scissors', scissor: 'scissors', s: 'scissors', gunting: 'scissors', '✌️': 'scissors', '✌': 'scissors',
};

export const readMove = (w) => WORDS[String(w || '').toLowerCase()] || null;
/** 1 if a beats b, -1 if b beats a, 0 for a draw. */
export const duelResult = (a, b) => (a === b ? 0 : MOVES[a].beats === b ? 1 : -1);
const show = (m) => `${MOVES[m].emoji} ${m}`;

function usage(x) {
  return [
    '✊✋✌️ *ROCK PAPER SCISSORS*',
    '',
    `• vs the bot: \`${x}rps rock\` (or paper, scissors · batu, kertas, gunting)`,
    `• challenge someone (in a group): \`${x}rps @user\``,
    `   then both send \`${x}rps pick <choice>\` to me in a *private chat*`,
  ].join('\n');
}

export default {
  category: 'game',
  commands: [
    {
      name: 'rps',
      aliases: ['suit', 'suwit'],
      desc: 'Rock paper scissors vs the bot, or duel a friend',
      usage: '<rock|paper|scissors> | @user | pick <choice>',
      async run(ctx) {
        const duels = scratch(ctx, 'rps'); // userId -> duel
        const sub = (ctx.args[0] || '').toLowerCase();

        // ----- a duel pick (private chat) -----
        if (sub === 'pick' || sub === 'pilih') {
          const duel = duels.get(ctx.userId);
          if (!duel) {
            await ctx.reply(`🤔 You have no rps duel waiting. Start one in a group: \`${ctx.prefix}rps @user\``);
            return false;
          }
          if (ctx.isGroup) {
            await ctx.reply(`🤫 Don't show your hand! Send \`${ctx.prefix}rps pick <choice>\` to me in a *private chat*.`);
            return false;
          }
          const move = readMove(ctx.args[1]);
          if (!move) {
            await ctx.reply(`❓ Pick rock, paper or scissors: \`${ctx.prefix}rps pick rock\``);
            return false;
          }
          if (duel.picks[ctx.userId]) {
            await ctx.reply(`✅ You already picked ${show(duel.picks[ctx.userId])}. Waiting for the other player...`);
            return false;
          }
          duel.picks[ctx.userId] = move;
          if (!duel.picks[duel.a] || !duel.picks[duel.b]) {
            await ctx.reply(`✅ You picked ${show(move)}. Waiting for the other player... 🤞`);
            await ctx.sendTo(duel.chatId, { text: `🤫 ${tag(ctx.userId)} has picked! Waiting for the other player...`, mentions: [ctx.userId] });
            return;
          }
          // Both picked: settle it in the group.
          ctx.timers.clear(duel.timer);
          duels.delete(duel.a);
          duels.delete(duel.b);
          const r = duelResult(duel.picks[duel.a], duel.picks[duel.b]);
          const lines = [
            '✊✋✌️ *RPS DUEL RESULT*',
            '',
            `${tag(duel.a)}: ${show(duel.picks[duel.a])}`,
            `${tag(duel.b)}: ${show(duel.picks[duel.b])}`,
            '',
          ];
          if (r === 0) {
            lines.push("🤝 *It's a draw!*");
          } else {
            const winner = r > 0 ? duel.a : duel.b;
            const groupCtx = { ...ctx, isGroup: true, chatId: duel.chatId };
            const paid = award(groupCtx, winner, 'rps', DUEL_PRIZE);
            lines.push(`🏆 ${tag(winner)} wins!`, prizeText(groupCtx, paid, DUEL_PRIZE));
          }
          await ctx.sendTo(duel.chatId, { text: lines.join('\n'), mentions: [duel.a, duel.b] });
          await ctx.reply('✅ Both picked! The result is in the group. 🎉');
          return;
        }

        // ----- a challenge (a move word means vs the bot, even when replying to someone) -----
        const target = readMove(sub) ? null : ctx.target();
        if (target) {
          if (!ctx.isGroup) {
            await ctx.reply('👥 Challenges work in groups. Here you can play me: `' + ctx.prefix + 'rps rock`');
            return false;
          }
          if (target === ctx.userId) {
            await ctx.reply('🙃 You can\'t duel yourself. Play me instead: `' + ctx.prefix + 'rps rock`');
            return false;
          }
          const busy = [ctx.userId, target].find((id) => duels.has(id));
          if (busy) {
            await ctx.reply({ text: `⏳ ${tag(busy)} already has an rps duel waiting.`, mentions: [busy] });
            return false;
          }
          const duel = { a: ctx.userId, b: target, chatId: ctx.chatId, picks: {} };
          duel.timer = ctx.timers.set(async () => {
            if (duels.get(duel.a) !== duel) return;
            duels.delete(duel.a);
            duels.delete(duel.b);
            const slow = [duel.a, duel.b].filter((id) => !duel.picks[id]);
            await ctx.send({ text: `⏰ The rps duel between ${tag(duel.a)} and ${tag(duel.b)} expired. ${slow.map(tag).join(' and ')} didn't pick in time.`, mentions: [duel.a, duel.b] });
          }, DUEL_MS);
          duels.set(duel.a, duel);
          duels.set(duel.b, duel);
          await ctx.reply({
            text: [
              `⚔️ ${tag(ctx.userId)} challenges ${tag(target)} to *rock paper scissors*!`,
              '',
              `Both of you: send \`${ctx.prefix}rps pick rock\` (or paper / scissors) to me in a *private chat*.`,
              `⏱️ ${DUEL_MS / 60_000} min · 🏆 winner gets 💰 ${DUEL_PRIZE} coins`,
            ].join('\n'),
            mentions: [ctx.userId, target],
          });
          return;
        }

        // ----- vs the bot -----
        const move = readMove(sub);
        if (!move) {
          await ctx.reply(usage(ctx.prefix));
          return false;
        }
        const keys = Object.keys(MOVES);
        const bot = keys[Math.floor(ctx.rng() * keys.length)];
        const r = duelResult(move, bot);
        const head = `You: ${show(move)}\nMe: ${show(bot)}\n`;
        if (r === 0) return void (await ctx.reply(`${head}\n🤝 *Draw!* Again? \`${ctx.prefix}rps <choice>\``));
        if (r < 0) return void (await ctx.reply(`${head}\n😎 *I win!* Better luck next time.`));
        const paid = award(ctx, ctx.userId, 'rps', BOT_PRIZE);
        await ctx.reply(`${head}\n🎉 *You win!*\n${prizeText(ctx, paid, BOT_PRIZE)}`);
      },
    },
  ],
};
