// Owner tools for the bot itself: self/public mode, turning commands off, broadcasts, groups,
// blocking, the bot's name and picture, backups and restarting.
import { dateOf, DAY, parseTarget, tag } from './lib/main-util.js';

const BROADCAST_GAP = 2500; // ms between broadcast messages, so WhatsApp doesn't flag the bot
const ACTIVE_DAYS = 30;

const sleep = (ctx, ms) => new Promise((r) => ctx.timers.set(r, ms));

async function needWa(ctx) {
  if (ctx.wa) return true;
  await ctx.reply('📴 Not connected to WhatsApp right now.');
  return false;
}

/** An image sent with the command or in the replied-to message, if any. */
const imageOf = (ctx) => [ctx.attachments.self, ctx.attachments.quoted].find((a) => a?.type === 'image') || null;

/** Sends `reply` to each chat with a pause in between. Returns how many went through. */
async function sendSlowly(ctx, chats, reply) {
  let ok = 0;
  for (const [i, chatId] of chats.entries()) {
    if (i) await sleep(ctx, BROADCAST_GAP);
    try {
      await ctx.sendTo(chatId, reply);
      ok++;
    } catch (err) {
      console.error(`Broadcast to ${chatId} failed:`, err.message);
    }
  }
  return ok;
}

async function broadcastReply(ctx, title) {
  const text = `📢 *${title}*\n\n${ctx.text}`;
  const img = imageOf(ctx);
  return img ? { image: await img.download(), caption: text } : { text };
}

async function targetOrHint(ctx) {
  const t = parseTarget(ctx);
  if (!t.id) {
    await ctx.reply(`${t.error ? `❌ ${t.error}\n` : ''}👉 \`${ctx.prefix}${ctx.command} @user|number\``);
    return null;
  }
  return t;
}

export default {
  category: 'owner',
  commands: [
    {
      name: 'self',
      desc: 'Self mode: only owners can use the bot',
      owner: true,
      async run(ctx) {
        if (ctx.settings.self) {
          await ctx.reply(`🔒 Already in self mode. \`${ctx.prefix}public\` opens it up again.`);
          return false;
        }
        ctx.settings.self = true;
        ctx.db.save();
        await ctx.reply(`🔒 *Self mode on.* Only owners can use the bot now.\nUse \`${ctx.prefix}public\` to open it for everyone.`);
      },
    },
    {
      name: 'public',
      desc: 'Public mode: everyone can use the bot',
      owner: true,
      async run(ctx) {
        if (!ctx.settings.self) {
          await ctx.reply('🌍 The bot is already public.');
          return false;
        }
        ctx.settings.self = false;
        ctx.db.save();
        await ctx.reply('🌍 *Public mode on.* Everyone can use the bot again.');
      },
    },
    {
      name: 'globaloff',
      desc: 'Turn a command off everywhere',
      usage: '<command>',
      owner: true,
      async run(ctx) {
        const want = (ctx.args[0] || '').toLowerCase().replace(/^[!.#/]/, '');
        if (!want) {
          await ctx.reply(`👉 \`${ctx.prefix}globaloff <command>\`  ·  See what's off: \`${ctx.prefix}listoff\``);
          return false;
        }
        const cmd = ctx.plugins.find(want);
        const name = cmd?.name || want;
        if (cmd?.name === 'globalon') {
          await ctx.reply("🙅 That one can't be turned off.");
          return false;
        }
        if (ctx.settings.disabled.includes(name)) {
          await ctx.reply(`🚫 \`${name}\` is already off.`);
          return false;
        }
        ctx.settings.disabled.push(name);
        ctx.db.save();
        const note = cmd ? '' : "\n_(Not a menu command, so only this exact name is blocked, not its other names.)_";
        await ctx.reply(`🚫 \`${name}\` is now off for everyone (owners can still use it).${note}\nTurn it back on: \`${ctx.prefix}globalon ${name}\``);
      },
    },
    {
      name: 'globalon',
      desc: 'Turn a command back on everywhere',
      usage: '<command>',
      owner: true,
      async run(ctx) {
        const want = (ctx.args[0] || '').toLowerCase().replace(/^[!.#/]/, '');
        if (!want) {
          await ctx.reply(`👉 \`${ctx.prefix}globalon <command>\`  ·  See what's off: \`${ctx.prefix}listoff\``);
          return false;
        }
        const name = ctx.plugins.find(want)?.name || want;
        const i = ctx.settings.disabled.indexOf(name);
        if (i < 0) {
          await ctx.reply(`✅ \`${name}\` isn't turned off.`);
          return false;
        }
        ctx.settings.disabled.splice(i, 1);
        ctx.db.save();
        await ctx.reply(`✅ \`${name}\` is on again.`);
      },
    },
    {
      name: 'listoff',
      desc: 'Commands turned off everywhere',
      owner: true,
      async run(ctx) {
        const list = ctx.settings.disabled;
        await ctx.reply(
          list.length
            ? `🚫 *Turned off everywhere* (${list.length})\n\n${list.map((n) => `• \`${n}\``).join('\n')}`
            : '✅ No commands are turned off.',
        );
      },
    },
    {
      name: 'broadcast',
      aliases: ['bc', 'bcgc'],
      desc: 'Send a message to every group the bot is in',
      usage: '<text>',
      owner: true,
      async run(ctx) {
        if (!ctx.text) {
          await ctx.reply(`👉 \`${ctx.prefix}broadcast <text>\` (you can attach or reply to an image too)`);
          return false;
        }
        if (!(await needWa(ctx))) return false;
        const groups = await ctx.wa.groups();
        if (!groups.length) {
          await ctx.reply("📢 The bot isn't in any groups.");
          return false;
        }
        const reply = await broadcastReply(ctx, 'Broadcast');
        await ctx.reply(`📢 Sending to ${groups.length} groups... this takes about ${Math.ceil((groups.length * BROADCAST_GAP) / 1000)}s.`);
        const ok = await sendSlowly(ctx, groups.map((g) => g.id), reply);
        await ctx.reply(`✅ Broadcast sent to ${ok}/${groups.length} groups.`);
      },
    },
    {
      name: 'bcuser',
      aliases: ['bcpc'],
      desc: `Send a message to everyone who used the bot in the last ${ACTIVE_DAYS} days`,
      usage: '<text>',
      owner: true,
      async run(ctx) {
        if (!ctx.text) {
          await ctx.reply(`👉 \`${ctx.prefix}bcuser <text>\` (you can attach or reply to an image too)`);
          return false;
        }
        const since = ctx.now() - ACTIVE_DAYS * DAY;
        const bot = ctx.wa?.botIds() || [];
        const users = ctx.db
          .users()
          .filter((u) => !u.banned && u.lastSeen >= since && u.id !== ctx.userId && !bot.includes(u.id) && !u.id.endsWith('@g.us'));
        if (!users.length) {
          await ctx.reply(`📢 Nobody else used the bot in the last ${ACTIVE_DAYS} days.`);
          return false;
        }
        const reply = await broadcastReply(ctx, 'Message from the owner');
        await ctx.reply(`📢 Sending to ${users.length} users... this takes about ${Math.ceil((users.length * BROADCAST_GAP) / 1000)}s.`);
        const ok = await sendSlowly(ctx, users.map((u) => u.id), reply);
        await ctx.reply(`✅ Sent to ${ok}/${users.length} users.`);
      },
    },
    {
      name: 'join',
      desc: 'Make the bot join a group with an invite link',
      usage: '<chat.whatsapp.com link>',
      owner: true,
      async run(ctx) {
        const code = ctx.text.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,})/)?.[1];
        if (!code) {
          await ctx.reply(`👉 \`${ctx.prefix}join https://chat.whatsapp.com/...\``);
          return false;
        }
        if (!(await needWa(ctx))) return false;
        try {
          const id = await ctx.wa.acceptInvite(code);
          await ctx.reply(`✅ Joined the group${id ? ` (${id})` : ''}.`);
        } catch (err) {
          await ctx.reply(`❌ Couldn't join: ${err.message}\n(The link may be reset, or the bot was removed from that group.)`);
          return false;
        }
      },
    },
    {
      name: 'leave',
      aliases: ['out'],
      desc: 'Make the bot leave this group (or a group by id)',
      usage: '[group id]',
      owner: true,
      async run(ctx) {
        const arg = ctx.args[0];
        const chatId = arg ? (arg.includes('@') ? arg : `${arg}@g.us`) : ctx.isGroup ? ctx.chatId : null;
        if (!chatId || !chatId.endsWith('@g.us')) {
          await ctx.reply(`👉 In a group: \`${ctx.prefix}leave\` · Anywhere: \`${ctx.prefix}leave <group id>\` (see \`${ctx.prefix}listgc\`)`);
          return false;
        }
        if (!(await needWa(ctx))) return false;
        const bye = `👋 Bye everyone! The owner asked me to leave. Thanks for having me!`;
        if (chatId === ctx.chatId) await ctx.reply(bye);
        else await ctx.sendTo(chatId, bye).catch(() => {});
        try {
          await ctx.wa.leave(chatId);
        } catch (err) {
          await ctx.reply(`❌ Couldn't leave: ${err.message}`);
          return false;
        }
        if (chatId !== ctx.chatId) await ctx.reply(`✅ Left ${chatId}.`);
      },
    },
    {
      name: 'listgc',
      aliases: ['listgroup', 'grouplist'],
      desc: 'Every group the bot is in',
      owner: true,
      async run(ctx) {
        if (!(await needWa(ctx))) return false;
        const groups = (await ctx.wa.groups()).sort((a, b) => b.size - a.size);
        if (!groups.length) {
          await ctx.reply("👥 The bot isn't in any groups.");
          return;
        }
        const rows = groups.map((g, i) => `${i + 1}. *${g.subject || 'No name'}* · ${g.size} members\n   \`${g.id}\``);
        await ctx.reply(`👥 *Groups* (${groups.length})\n\n${rows.join('\n')}`);
      },
    },
    {
      name: 'block',
      desc: 'Block someone on WhatsApp',
      usage: '@user|number',
      owner: true,
      async run(ctx) {
        const t = await targetOrHint(ctx);
        if (!t) return false;
        if (ctx.isOwnerId(t.id)) {
          await ctx.reply("🙅 You can't block an owner.");
          return false;
        }
        if (!(await needWa(ctx))) return false;
        await ctx.wa.block(t.id);
        await ctx.reply({ text: `⛔ Blocked ${tag(t.id)}.`, mentions: [t.id] });
      },
    },
    {
      name: 'unblock',
      desc: 'Unblock someone on WhatsApp',
      usage: '@user|number',
      owner: true,
      async run(ctx) {
        const t = await targetOrHint(ctx);
        if (!t) return false;
        if (!(await needWa(ctx))) return false;
        await ctx.wa.unblock(t.id);
        await ctx.reply({ text: `✅ Unblocked ${tag(t.id)}.`, mentions: [t.id] });
      },
    },
    {
      name: 'setbotname',
      desc: "Change the bot's WhatsApp name",
      usage: '<name>',
      owner: true,
      async run(ctx) {
        const name = ctx.text.trim();
        if (!name || name.length > 25) {
          await ctx.reply(`👉 \`${ctx.prefix}setbotname <name>\` (1-25 letters)`);
          return false;
        }
        if (!(await needWa(ctx))) return false;
        await ctx.wa.setName(name);
        await ctx.reply(`✅ My WhatsApp name is now *${name}*.`);
      },
    },
    {
      name: 'setppbot',
      aliases: ['setbotpp'],
      desc: "Change the bot's profile picture (send or reply to an image)",
      owner: true,
      async run(ctx) {
        const img = imageOf(ctx);
        if (!img) {
          await ctx.reply(`🖼️ Send an image with \`${ctx.prefix}setppbot\` as the caption, or reply to one.`);
          return false;
        }
        if (!(await needWa(ctx))) return false;
        const botId = ctx.wa.botIds()[0];
        await ctx.wa.setPicture(botId, await img.download());
        await ctx.reply('✅ New profile picture set! 📸');
      },
    },
    {
      name: 'backup',
      desc: "Get a copy of the bot's data as a file",
      owner: true,
      private: true,
      async run(ctx) {
        try {
          ctx.db.flush?.();
        } catch (err) {
          console.error('Backup flush failed:', err.message);
        }
        const json = ctx.db.dump();
        await ctx.reply({
          document: Buffer.from(json),
          fileName: `bot-db-${dateOf(ctx.now())}.json`,
          mimetype: 'application/json',
          caption: `💾 Bot data backup (${ctx.db.users().length} users, ${ctx.db.groups().length} groups). Keep it private!`,
        });
      },
    },
    {
      name: 'restart',
      desc: 'Restart the bot',
      owner: true,
      async run(ctx) {
        await ctx.reply('🔄 Restarting... back in a moment!\n_(It comes back by itself only if it runs under pm2, Docker or a restart script.)_');
        try {
          ctx.db.flush?.();
          ctx.services.rpgStore?.save?.();
        } catch (err) {
          console.error('Saving before restart failed:', err.message);
        }
        const exit = typeof ctx.services.exit === 'function' ? ctx.services.exit : (code) => process.exit(code);
        ctx.timers.set(() => exit(0), 1500);
      },
    },
  ],
};
