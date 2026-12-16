// Jobs: apply for one, work shifts for pay, level the job up, and claim a weekly salary.
import { JOB, JOBS } from '../data.js';
import { addItem } from '../player.js';
import { duration, itemLabel, num } from '../format.js';

const JOB_WORDS = {
  driver: 'ojek', motor: 'ojek', ojol: 'ojek',
  scavenger: 'mulung', pemulung: 'mulung',
  farmer: 'petani', tani: 'petani',
  fisher: 'nelayan', fisherman: 'nelayan',
  builder: 'nguli', construction: 'nguli', kuli: 'nguli',
  cab: 'taxi', taksi: 'taxi',
  police: 'polisi', cop: 'polisi',
  doctor: 'dokter', doc: 'dokter',
  coder: 'programmer', dev: 'programmer',
};

export function findJob(query) {
  const q = (query || '').toLowerCase().trim();
  if (!q) return null;
  if (JOBS[q]) return q;
  if (JOB_WORDS[q]) return JOB_WORDS[q];
  return Object.keys(JOBS).find((id) => JOBS[id].name.toLowerCase() === q || JOBS[id].name.toLowerCase().startsWith(q)) || null;
}

/** Coins one shift pays right now (before reward bonuses). */
export function jobPay(p) {
  if (!p.job) return 0;
  const j = JOBS[p.job.id];
  return Math.round(j.pay * (1 + JOB.levelBonus * (p.job.level - 1)) * (1 + JOB.areaBonus * (p.maxArea - 1)));
}

export const hasJob = (p, id) => p.job?.id === id;

export function registerJobs({ def, rng, randInt, reward, cooldownLeft, waitMsg, levelUpText }) {
  def(['jobs', 'jobboard', 'lowongan'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const lines = ['💼 *JOB BOARD*', ''];
    for (const [id, j] of Object.entries(JOBS)) {
      const mine = p.job?.id === id ? ' ✅ _(yours)_' : '';
      const lock = p.level < j.minLevel ? ` 🔒 Lv ${j.minLevel}` : '';
      lines.push(`${j.emoji} *${j.name}* (\`${id}\`)${mine}${lock}`, `   💰 ${j.pay}/shift base · ${j.perk || j.desc}`);
    }
    lines.push('');
    if (p.job) {
      lines.push(`You work as ${JOBS[p.job.id].emoji} *${JOBS[p.job.id].name}* (job Lv ${p.job.level}). Pay: 💰 ${num(jobPay(p))}/shift.`);
      lines.push(`\`${x}kerja\` to work a shift · \`${x}gajian\` weekly salary · \`${x}resign\` to quit`);
    } else {
      lines.push(`Apply: \`${x}apply <job>\`, like \`${x}apply ojek\``);
    }
    lines.push('_Pay grows with your job level and the areas you have unlocked._');
    return lines.join('\n');
  });

  def(['apply', 'lamar'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    const id = findJob(ctx.args.join(' '));
    if (!id) return `💼 Usage: \`${x}apply <job>\`. See the list with \`${x}jobs\`.`;
    const j = JOBS[id];
    if (p.job?.id === id) return `💼 You already work as a ${j.name}.`;
    if (p.job) return `💼 You already work as a ${JOBS[p.job.id].name}. Quit first with \`${x}resign\`.`;
    const left = cooldownLeft(p, 'jobswitch', ctx.t);
    if (left) return `⏳ Employers want you to wait a bit after quitting. Try again in *${duration(left)}*.`;
    if (p.level < j.minLevel) return `🔒 ${j.name} needs level ${j.minLevel}. You are level ${p.level}.`;
    p.job = { id, level: 1, xp: 0, since: ctx.t, shiftsWeek: 0 };
    return `🎉 You're hired as ${j.emoji} *${j.name}*!${j.perk ? `\n✨ Perk: ${j.perk}` : ''}\nWork your first shift with \`${x}kerja\` (💰 ${num(jobPay(p))} a shift).`;
  });

  def(['resign', 'quitjob'], (ctx) => {
    const p = ctx.p;
    if (!p.job) return `💼 You don't have a job. Find one with \`${ctx.prefix}jobs\`.`;
    if ((ctx.args[0] || '').toLowerCase() !== 'confirm' && p.job.level > 1) {
      return `⚠️ Quitting resets your job level (now ${p.job.level}). Type \`${ctx.prefix}resign confirm\` to quit.`;
    }
    const name = JOBS[p.job.id].name;
    p.job = null;
    p.cooldowns.jobswitch = ctx.t + JOB.switchCooldown;
    return `👋 You quit your job as ${name}. You can apply somewhere else in ${duration(JOB.switchCooldown)}.`;
  });

  def(['kerja', 'shift', 'work'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    if (!p.job) return `💼 You need a job first. See \`${x}jobs\` and \`${x}apply <job>\`.\n_For materials, try \`${x}chop\`, \`${x}fish\` or \`${x}mine\`._`;
    const left = cooldownLeft(p, 'shift', ctx.t);
    if (left) return waitMsg('work another shift', left);
    p.cooldowns.shift = ctx.t + JOB.shiftCooldown;
    const j = JOBS[p.job.id];
    const { coins, xp, gained } = reward(ctx, { coins: jobPay(p) * (0.9 + rng() * 0.2), xp: 3 * p.level });
    const lines = [`${j.emoji} *${p.name}* worked a shift as ${j.name}.`, `💰 +${num(coins)} coins · ✨ +${num(xp)} XP`];

    const found = [];
    const give = (id, n) => {
      addItem(p, id, n);
      found.push(itemLabel(id, n));
    };
    if (p.job.id === 'mulung') {
      const roll = rng();
      if (roll < 0.03) give('gem', 1);
      else if (roll < 0.1) give('common_box', 1);
      else if (roll < 0.4) give('ore', randInt(rng, 1, 3));
      else if (roll < 0.7) give('wood', randInt(rng, 2, 4));
      else give('fish', randInt(rng, 1, 3));
    } else if (p.job.id === 'nguli' && rng() < 0.4) {
      give(rng() < 0.5 ? 'wood' : 'ore', randInt(rng, 2, 4));
    } else if (p.job.id === 'nelayan') {
      give('fish', randInt(rng, 1, 3));
    }
    if (found.length) lines.push(`🎒 Found: ${found.join(', ')}`);

    p.job.shiftsWeek = (p.job.shiftsWeek || 0) + 1;
    p.stats.shifts += 1;
    if (p.job.level < JOB.maxLevel) {
      p.job.xp += randInt(rng, 8, 12);
      if (p.job.xp >= JOB.xpToNext(p.job.level)) {
        p.job.xp -= JOB.xpToNext(p.job.level);
        p.job.level += 1;
        lines.push(`📈 *Promotion!* You are now a level ${p.job.level} ${j.name}. Pay: 💰 ${num(jobPay(p))}/shift.`);
      } else {
        lines.push(`💼 Job XP ${p.job.xp}/${JOB.xpToNext(p.job.level)}`);
      }
    }
    ctx.track('shift');
    return lines.join('\n') + levelUpText(p, gained);
  });

  def(['gajian', 'salary', 'payday'], (ctx) => {
    const p = ctx.p;
    const x = ctx.prefix;
    if (!p.job) return `💼 No job, no salary. Find one with \`${x}jobs\`.`;
    const left = cooldownLeft(p, 'salary', ctx.t);
    if (left) return waitMsg('collect your salary', left);
    const need = 3;
    if ((p.job.shiftsWeek || 0) < need) {
      return `📋 Work at least ${need} shifts before payday (you did ${p.job.shiftsWeek || 0}). Use \`${x}kerja\`.`;
    }
    p.cooldowns.salary = ctx.t + JOB.salaryCooldown;
    p.job.shiftsWeek = 0;
    const { coins } = reward(ctx, { coins: jobPay(p) * JOB.salaryShifts });
    return `💵 *Payday!* Your weekly salary as ${JOBS[p.job.id].emoji} ${JOBS[p.job.id].name}: 💰 +${num(coins)}\n_Next payday in ${duration(JOB.salaryCooldown)}._`;
  });
}
