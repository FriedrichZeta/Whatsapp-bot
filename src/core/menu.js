// The !menu command: a list of menus, each menu's commands, and details for one command.
import { CATEGORIES, TAG_LEGEND, formatDuration } from './plugins.js';

/**
 * @param {object} opts
 * @param {ReturnType<import('./plugins.js').createPlugins>} opts.plugins
 * @param {{category: string, text: (prefix: string) => string, count?: number}[]} opts.extras help of the built-in features
 * @param {object} opts.config
 */
export function createMenu({ plugins, extras = [], config }) {
  const byCategory = () => {
    const out = {};
    for (const c of plugins.commandList()) {
      if (c.hidden) continue;
      (out[c.category] ||= []).push(c);
    }
    return out;
  };

  const usageOf = (c, x) => `${x}${c.name}${c.usage ? ` ${c.usage}` : ''}`;
  const line = (c, x) => {
    const t = plugins.tags(c);
    return `• \`${usageOf(c, x)}\`${t ? ` ${t}` : ''}\n   ${c.desc || ''}`;
  };

  function header(ctx, x) {
    const left = plugins.limitLeft(ctx.user, ctx.isOwner);
    const limit = left === Infinity ? '∞ (premium)' : `${left} left today`;
    const total = plugins.commandList().length;
    return [
      `🤖 *${(config.botName || 'WhatsApp Bot').toUpperCase()}*`,
      `Hi, *${ctx.userName}*! 👋`,
      `🎟️ Limit: ${limit}`,
      `⏱️ Online ${formatDuration(plugins.uptime())} · 📚 ${total}+ commands`,
      `🔤 Prefix: \`${x}\``,
    ].join('\n');
  }

  function categoryPage(cat, x) {
    const meta = CATEGORIES[cat] || { emoji: '📁', title: cat };
    const list = (byCategory()[cat] || []).sort((a, b) => a.name.localeCompare(b.name));
    const parts = [`${meta.emoji} *${meta.title.toUpperCase()}*${list.length ? ` (${list.length})` : ''}`];
    if (list.length) parts.push(list.map((c) => line(c, x)).join('\n'));
    for (const e of extras.filter((e) => e.category === cat)) parts.push(e.text(x));
    if (list.length) parts.push(`_${TAG_LEGEND}_`);
    return parts.join('\n\n');
  }

  function commandPage(c, x) {
    const meta = CATEGORIES[c.category] || { emoji: '📁', title: c.category };
    const rules = [];
    if (c.limit) rules.push(`🎟️ Uses ${c.limit} limit`);
    if (c.premium) rules.push('⭐ Premium only');
    if (c.owner) rules.push('👑 Owner only');
    if (c.group) rules.push('👥 Groups only');
    if (c.private) rules.push('🔒 Private chat only');
    if (c.admin) rules.push('🛡️ Admins only');
    if (c.botAdmin) rules.push('🛡️ Bot must be admin');
    return [
      `📖 *${x}${c.name}*  (${meta.emoji} ${meta.title})`,
      c.desc || '',
      `*How:* \`${usageOf(c, x)}\``,
      c.aliases?.length ? `*Also:* ${c.aliases.map((a) => `\`${x}${a}\``).join(', ')}` : '',
      c.example ? `*Example:* \`${x}${c.example}\`` : '',
      rules.join('\n'),
    ]
      .filter(Boolean)
      .join('\n');
  }

  /** @returns {string} */
  function render(ctx, arg, x) {
    const want = (arg || '').trim().toLowerCase();
    const groups = byCategory();
    const cats = Object.keys(CATEGORIES).filter((c) => groups[c]?.length || extras.some((e) => e.category === c));
    const alias = { dl: 'download', downloader: 'download', games: 'game', admin: 'group', grup: 'group', audio: 'audio', tool: 'tools', stiker: 'sticker', stickers: 'sticker', internet: 'internet', info: 'internet', search: 'internet' };
    const cat = alias[want] || want;

    if (!want) {
      const rows = cats.map((c) => {
        const m = CATEGORIES[c];
        const n = (groups[c] || []).length;
        return `${m.emoji} \`${x}menu ${c}\`${n ? ` (${n})` : ''}\n   ${m.desc}`;
      });
      return `${header(ctx, x)}\n\n*MENUS*\n${rows.join('\n')}\n\nEverything at once: \`${x}menu all\`\nAbout one command: \`${x}menu <command>\``;
    }
    if (want === 'all') return [header(ctx, x), ...cats.map((c) => categoryPage(c, x))].join('\n\n━━━━━━━━━━\n\n');
    if (cats.includes(cat)) return categoryPage(cat, x);
    const c = plugins.find(want.replace(/^[!.#/]/, ''));
    if (c) return commandPage(c, x);
    return `❓ There's no menu or command called "${want}". Type \`${x}menu\` to see them all.`;
  }

  return { render };
}
