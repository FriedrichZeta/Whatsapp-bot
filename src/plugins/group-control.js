// Per-group bot controls: admin-only mode, turning single commands off and on.
import { onOff } from './lib/group-utils.js';

// These must always work, or a group could lock itself out.
const PROTECTED = new Set(['menu', 'help', 'h', 'commands', 'enable', 'disable']);

/** The real command name for what was typed: plugin aliases resolve to their command; built-in names stay as typed. */
function realName(ctx, typed) {
  const name = String(typed || '').toLowerCase().replace(/^[!./#]/, '');
  return ctx.plugins.find(name)?.name || name;
}

export default {
  category: 'group',
  commands: [
    {
      name: 'mutebot',
      aliases: ['onlyadmin', 'adminonly', 'botmute'],
      desc: 'Only admins can use the bot in this group',
      usage: 'on|off',
      group: true,
      admin: true,
      async run(ctx) {
        const on = onOff(ctx.args[0]);
        if (on === null) {
          return ctx.reply(`🔇 Admin-only mode: ${ctx.group.muted ? '✅ on' : '❌ off'}\n\`${ctx.prefix}mutebot on\` · only admins can use the bot here\n\`${ctx.prefix}mutebot off\` · everyone can`), false;
        }
        ctx.group.muted = on;
        ctx.db.save();
        await ctx.reply(on ? '🔇 Done: only admins can use the bot in this group now.' : '🔊 Done: everyone can use the bot again.');
      },
    },
    {
      name: 'disable',
      aliases: ['disablecmd', 'matikan'],
      desc: 'Turn a command off in this group',
      usage: '<command>',
      group: true,
      admin: true,
      async run(ctx) {
        if (!ctx.args[0]) return ctx.reply(`🚫 Which command?\nExample: \`${ctx.prefix}disable tagall\`\nSee what's off: \`${ctx.prefix}disabled\``), false;
        const name = realName(ctx, ctx.args[0]);
        if (PROTECTED.has(name)) return ctx.reply(`🙅 \`${name}\` can't be turned off.`), false;
        const list = ctx.group.disabled;
        if (list.includes(name)) return ctx.reply(`🚫 \`${name}\` is already off here. Turn it on: \`${ctx.prefix}enable ${name}\``), false;
        list.push(name);
        ctx.db.save();
        const known = ctx.plugins.has(name) ? '' : `\n_(I don't have a plugin command called \`${name}\`, but I'll block it anyway.)_`;
        await ctx.reply(`🚫 \`${name}\` is now *off* in this group.${known}`);
      },
    },
    {
      name: 'enable',
      aliases: ['enablecmd', 'nyalakan'],
      desc: 'Turn a command back on in this group',
      usage: '<command>',
      group: true,
      admin: true,
      async run(ctx) {
        if (!ctx.args[0]) return ctx.reply(`✅ Which command?\nExample: \`${ctx.prefix}enable tagall\``), false;
        const name = realName(ctx, ctx.args[0]);
        const list = ctx.group.disabled;
        const i = list.indexOf(name);
        if (i < 0) return ctx.reply(`✅ \`${name}\` isn't turned off here.`), false;
        list.splice(i, 1);
        ctx.db.save();
        await ctx.reply(`✅ \`${name}\` is *on* again.`);
      },
    },
    {
      name: 'disabled',
      aliases: ['listdisabled', 'cmdoff'],
      desc: 'See which commands are off in this group',
      group: true,
      async run(ctx) {
        const list = ctx.group.disabled;
        if (!list.length) return ctx.reply('✅ Every command is on in this group.');
        await ctx.reply(`🚫 *Turned off here* (${list.length})\n${list.map((c) => `• \`${ctx.prefix}${c}\``).join('\n')}\n\nTurn one on: \`${ctx.prefix}enable <command>\``);
      },
    },
  ],
};
