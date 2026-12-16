// Welcome and goodbye messages when people join or leave, with @user, @group, @desc and @count.
import { tag, fillPlaceholders, onOff, isBot } from './lib/group-utils.js';

export const DEFAULT_WELCOME = '👋 Hey @user, welcome to *@group*! 🎉\nYou are member #@count. Say hi and check the group description 📌';
export const DEFAULT_GOODBYE = '👋 @user has left *@group*. Take care! 🍃\nWe are now @count members.';
const PLACEHOLDERS = '`@user` the person · `@group` group name · `@desc` description · `@count` member count';

const KINDS = {
  welcome: { flag: 'welcome', textKey: 'welcomeText', def: DEFAULT_WELCOME, emoji: '👋', set: 'setwelcome', label: 'Welcome' },
  goodbye: { flag: 'goodbye', textKey: 'goodbyeText', def: DEFAULT_GOODBYE, emoji: '🍃', set: 'setgoodbye', label: 'Goodbye' },
};

function render(kind, group, meta, user) {
  const k = KINDS[kind];
  return fillPlaceholders(group[k.textKey] || k.def, {
    user,
    group: meta?.subject || 'the group',
    desc: meta?.desc || '',
    count: meta?.participants?.length ?? 0,
  });
}

function toggleCommand(kind, aliases) {
  const k = KINDS[kind];
  return {
    name: kind,
    aliases,
    desc: `Turn the ${kind} message on or off (\`test\` to preview)`,
    usage: 'on|off|test',
    group: true,
    admin: true,
    async run(ctx) {
      const word = (ctx.args[0] || '').toLowerCase();
      if (word === 'test' || word === 'preview') {
        const text = render(kind, ctx.group, await ctx.groupMeta(), ctx.userId);
        return ctx.reply({ text: `🔎 *${k.label} preview*${ctx.group[k.flag] ? '' : ' (currently off)'}\n\n${text}`, mentions: [ctx.userId] });
      }
      const on = onOff(word);
      if (on === null) {
        return ctx.reply([
          `${k.emoji} ${k.label} message: ${ctx.group[k.flag] ? '✅ on' : '❌ off'}`,
          `Text: ${ctx.group[k.textKey] ? 'custom' : 'default'}`,
          '',
          `\`${ctx.prefix}${kind} on\` / \`${ctx.prefix}${kind} off\``,
          `\`${ctx.prefix}${kind} test\` · preview it`,
          `\`${ctx.prefix}${k.set} <text>\` · change the text`,
        ].join('\n')), false;
      }
      ctx.group[k.flag] = on;
      ctx.db.save();
      await ctx.reply(on ? `✅ ${k.label} messages are *on*.` : `❌ ${k.label} messages are *off*.`);
    },
  };
}

function setTextCommand(kind, aliases) {
  const k = KINDS[kind];
  return {
    name: k.set,
    aliases,
    desc: `Change the ${kind} text (\`reset\` for the default)`,
    usage: '<text>',
    example: `${k.set} ${kind === 'welcome' ? 'Hi @user, welcome to @group!' : 'Bye @user 👋'}`,
    group: true,
    admin: true,
    async run(ctx) {
      const text = ctx.text;
      if (!text) {
        return ctx.reply([
          `✏️ Write the new ${kind} text. You can use:`,
          PLACEHOLDERS,
          '',
          `Example: \`${ctx.prefix}${k.set} ${kind === 'welcome' ? 'Hi @user, welcome to @group! 🎉' : 'Bye @user, see you around!'}\``,
          `Back to the default: \`${ctx.prefix}${k.set} reset\``,
          '',
          `*Now:*\n${ctx.group[k.textKey] || k.def}`,
        ].join('\n')), false;
      }
      const reset = ['reset', 'default'].includes(text.toLowerCase());
      ctx.group[k.textKey] = reset ? '' : text;
      ctx.db.save();
      const tip = ctx.group[k.flag] ? '' : `\nIt's off right now: turn it on with \`${ctx.prefix}${kind} on\``;
      await ctx.reply(`✅ ${k.label} text ${reset ? 'is back to the default' : 'saved'}. Preview: \`${ctx.prefix}${kind} test\`${tip}`);
    },
  };
}

export default {
  category: 'group',
  commands: [
    toggleCommand('welcome', ['wlc', 'sambutan']),
    setTextCommand('welcome', ['setwlc', 'setsambutan']),
    toggleCommand('goodbye', ['left', 'byebye']),
    setTextCommand('goodbye', ['setbye', 'setleft']),
  ],

  async onGroupUpdate(ctx) {
    const { action, participants = [] } = ctx.event;
    const g = ctx.group;
    const people = participants.filter((id) => !isBot(ctx, id));
    if (!people.length) return;

    if (action === 'add' || action === 'remove') {
      const kind = action === 'add' ? 'welcome' : 'goodbye';
      if (!g[KINDS[kind].flag]) return;
      const meta = await ctx.groupMeta().catch(() => null);
      for (const id of people) await ctx.send({ text: render(kind, g, meta, id), mentions: [id] });
      return;
    }
    if ((action === 'promote' || action === 'demote') && g.welcome) {
      const by = ctx.event.author && !isBot(ctx, ctx.event.author) ? ctx.event.author : null;
      const who = people.map(tag).join(', ');
      const text = action === 'promote'
        ? `🛡️ ${who} ${people.length > 1 ? 'are' : 'is'} now admin${people.length > 1 ? 's' : ''}! 🎉`
        : `⬇️ ${who} ${people.length > 1 ? 'are' : 'is'} no longer admin${people.length > 1 ? 's' : ''}.`;
      await ctx.send({ text: by ? `${text}\n_By ${tag(by)}_` : text, mentions: by ? [...people, by] : people });
    }
  },
};
