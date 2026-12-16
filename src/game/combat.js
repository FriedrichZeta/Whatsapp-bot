// Fights are resolved instantly, Discord-RPG style: both sides trade hits
// until one drops. The attacker always strikes first.

export function damage(atk, def, rng) {
  const base = Math.max(1, atk - def);
  return Math.max(1, Math.round(base * (0.85 + rng() * 0.3)));
}

/** One hit, with an optional critical (double damage) chance. */
export function strike(att, def, rng) {
  const d = damage(att.atk, def.def, rng);
  const crit = att.crit > 0 && rng() < att.crit;
  return { damage: crit ? d * 2 : d, crit };
}

/**
 * Fighters: { hp, atk, def } plus optional crit (chance), lifesteal (share of damage healed) and max (HP cap).
 * @returns {{won:boolean, hpLeft:number, enemyHpLeft:number, rounds:number, crits:number}}
 */
export function fight(a, b, rng, maxRounds = 500) {
  let aHp = a.hp;
  let bHp = b.hp;
  let rounds = 0;
  let crits = 0;
  const heal = (who, hp, dealt) => (who.lifesteal ? Math.min(who.max ?? Infinity, hp + Math.round(dealt * who.lifesteal)) : hp);
  while (aHp > 0 && bHp > 0 && rounds < maxRounds) {
    rounds += 1;
    const hitA = strike(a, b, rng);
    if (hitA.crit) crits += 1;
    bHp -= hitA.damage;
    aHp = heal(a, aHp, hitA.damage);
    if (bHp <= 0) break;
    const hitB = strike(b, a, rng);
    aHp -= hitB.damage;
    bHp = heal(b, bHp, hitB.damage);
  }
  return { won: bHp <= 0, hpLeft: Math.max(0, aHp), enemyHpLeft: Math.max(0, bHp), rounds, crits };
}

/** A monster instance with a little random variation in its stats. */
export function spawn(template, rng, multiplier = 1) {
  const vary = (n) => Math.max(1, Math.round(n * multiplier * (0.9 + rng() * 0.2)));
  return { ...template, hp: vary(template.hp), atk: vary(template.atk), def: Math.round(template.def * multiplier) };
}
