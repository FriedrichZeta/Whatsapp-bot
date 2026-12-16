// Developer and web tools: npm packages, GitHub users/repos and a link shortener.
import { NetError, enc, fmtNum, getJson, request, safeRun, trim, usage } from './lib/net-http.js';

const day = (iso) => (iso ? new Date(iso).toISOString().slice(0, 10) : '?');

export default {
  category: 'internet',
  commands: [
    {
      name: 'npm',
      aliases: ['npmjs'],
      desc: 'Info about an npm package',
      usage: '<package>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const name = (ctx.args[0] || '').toLowerCase();
        if (!name || !/^(@[a-z0-9._~-]+\/)?[a-z0-9._~-]+$/.test(name)) return usage(ctx, '📦', '<package>', 'express');
        const pkg = await getJson(ctx, `https://registry.npmjs.org/${name.replace('/', '%2f')}`, { service: 'the npm registry' });
        if (!pkg || !pkg.name) {
          await ctx.reply(`📦 There's no npm package called "${name}".`);
          return false;
        }
        const latest = pkg['dist-tags']?.latest;
        const v = pkg.versions?.[latest] || {};
        const deps = Object.keys(v.dependencies || {}).length;
        await ctx.reply(
          [
            `📦 *${pkg.name}*${latest ? ` v${latest}` : ''}`,
            pkg.description ? `_${trim(pkg.description, 300)}_` : null,
            '',
            `📜 License: ${v.license || pkg.license || '?'}`,
            `🔗 Dependencies: ${deps}`,
            `🕒 Updated: ${day(pkg.time?.modified)}`,
            pkg.maintainers?.length ? `👥 Maintainers: ${pkg.maintainers.slice(0, 3).map((m) => m.name).join(', ')}` : null,
            `🌐 https://www.npmjs.com/package/${pkg.name}`,
          ].filter((l) => l != null).join('\n'),
        );
      }),
    },
    {
      name: 'github',
      aliases: ['gh', 'gitinfo'],
      desc: 'Info about a GitHub user or repository',
      usage: '<user> | <user/repo>',
      limit: 1,
      run: safeRun(async (ctx) => {
        const q = (ctx.args[0] || '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\/+$/, '').replace(/\.git$/, '');
        if (!q || !/^[\w.-]+(\/[\w.-]+)?$/.test(q)) return usage(ctx, '🐙', '<user> or <user/repo>', 'nodejs/node');
        const headers = { Accept: 'application/vnd.github+json' };
        const isRepo = q.includes('/');
        const r = await request(ctx, `https://api.github.com/${isRepo ? 'repos' : 'users'}/${q}`, { headers, service: 'GitHub' });
        if (r.status === 404) {
          await ctx.reply(`🐙 GitHub has no ${isRepo ? 'repository' : 'user'} called "${q}".`);
          return false;
        }
        if (r.status === 403 || r.status === 429) throw new NetError('🐢 GitHub is limiting requests right now. Try again later.');
        if (!r.ok || !r.data) throw new NetError(`😕 GitHub had a problem (HTTP ${r.status}). Try again later.`);
        const d = r.data;
        if (isRepo) {
          const caption = [
            `🐙 *${d.full_name}*`,
            d.description ? `_${trim(d.description, 300)}_` : null,
            '',
            `⭐ ${fmtNum(d.stargazers_count)} stars · 🍴 ${fmtNum(d.forks_count)} forks · 🐞 ${fmtNum(d.open_issues_count)} issues`,
            `💻 ${d.language || '?'} · 📜 ${d.license?.spdx_id || 'no license'}`,
            `🕒 Updated ${day(d.pushed_at || d.updated_at)}`,
            `🔗 ${d.html_url}`,
          ].filter((l) => l != null).join('\n');
          await ctx.reply(d.owner?.avatar_url ? { image: d.owner.avatar_url, caption } : caption);
        } else {
          const caption = [
            `🐙 *${d.name || d.login}*${d.name ? ` (@${d.login})` : ''}`,
            d.bio ? `_${trim(d.bio, 300)}_` : null,
            '',
            `📁 ${fmtNum(d.public_repos)} repos · 👥 ${fmtNum(d.followers)} followers · ${fmtNum(d.following)} following`,
            d.location ? `📍 ${d.location}` : null,
            `📅 Joined ${day(d.created_at)}`,
            `🔗 ${d.html_url}`,
          ].filter((l) => l != null).join('\n');
          await ctx.reply(d.avatar_url ? { image: d.avatar_url, caption } : caption);
        }
      }),
    },
    {
      name: 'shortlink',
      aliases: ['short', 'shorturl', 'isgd'],
      desc: 'Make a short link (is.gd)',
      usage: '<url>',
      limit: 1,
      run: safeRun(async (ctx) => {
        let url = ctx.args[0] || '';
        if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
        let ok = false;
        try {
          ok = Boolean(new URL(url).hostname.includes('.'));
        } catch {
          ok = false;
        }
        if (!ok) return usage(ctx, '🔗', '<url>', 'https://example.com/a/very/long/link');
        const r = await request(ctx, `https://is.gd/create.php?format=json&url=${enc(url)}`, { service: 'is.gd' });
        if (r.data?.shorturl) {
          await ctx.reply(`🔗 *Short link*\n${r.data.shorturl}`);
          return true;
        }
        if (r.data?.errormessage) {
          await ctx.reply(`🔗 is.gd said: ${r.data.errormessage}`);
          return false;
        }
        throw new NetError(`😕 is.gd had a problem (HTTP ${r.status}). Try again later.`);
      }),
    },
  ],
};
