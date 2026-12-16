// Fights are resolved instantly, Discord-RPG style: both sides trade hits
// until one drops. The attacker always strikes first.

export function damage(atk, def, rng) {
  const base = Math.max(1, atk - def);
  return Math.max(1, Math.round(base * (0.85 + rng() * 0.3)));
}

/**
 * @param {{hp:number, atk:number, def:number}} a attacker
 * @param {{hp:number, atk:number, def:number}} b defender
 * @returns {{won:boolean, hpLeft:number, enemyHpLeft:number, rounds:number}}
 */
export function fight(a, b, rng) {
  let aHp = a.hp;
  let bHp = b.hp;
  let rounds = 0;
  while (aHp > 0 && bHp > 0 && rounds < 500) {
    rounds += 1;
    bHp -= damage(a.atk, b.def, rng);
    if (bHp <= 0) break;
    aHp -= damage(b.atk, a.def, rng);
  }
  return { won: bHp <= 0, hpLeft: Math.max(0, aHp), enemyHpLeft: Math.max(0, bHp), rounds };
}

/** A monster instance with a little random variation in its stats. */
export function spawn(template, rng, multiplier = 1) {
  const vary = (n) => Math.max(1, Math.round(n * multiplier * (0.9 + rng() * 0.2)));
  return { ...template, hp: vary(template.hp), atk: vary(template.atk), def: Math.round(template.def * multiplier) };
}
