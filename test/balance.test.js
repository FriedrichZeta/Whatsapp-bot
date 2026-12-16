// Checks the game is beatable: with the gear you can craft by then, each boss
// should usually fall at its required level, and gear should actually matter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AREAS } from '../src/game/data.js';
import { fight, spawn } from '../src/game/combat.js';
import { newPlayer, maxHp, attack, defense } from '../src/game/player.js';

// Gear a player can realistically have when they face each area's boss.
const GEAR = [
  { weapon: 'iron_sword', armor: 'gel_armor' },
  { weapon: 'fang_blade', armor: 'fang_mail' },
  { weapon: 'bone_cleaver', armor: 'bone_plate' },
  { weapon: 'frost_edge', armor: 'frost_guard' },
  { weapon: 'shadow_reaver', armor: 'shadow_aegis' },
  { weapon: 'magma_blade', armor: 'magma_plate' },
  { weapon: 'celestial_blade', armor: 'celestial_armor' },
];

function hero(level, gear) {
  const p = newPlayer('sim', 'sim', 0);
  p.level = level;
  p.equipped = { weapon: gear?.weapon ?? null, armor: gear?.armor ?? null };
  return { hp: maxHp(p), atk: attack(p), def: defense(p) };
}

function winRate(attacker, enemy, runs = 500) {
  let wins = 0;
  for (let i = 0; i < runs; i++) if (fight(attacker, enemy, Math.random).won) wins++;
  return wins / runs;
}

for (const [i, area] of AREAS.entries()) {
  test(`${area.boss.name} is beatable at level ${area.dungeonLevel} with tier-${i + 1} gear`, () => {
    const rate = winRate(hero(area.dungeonLevel, GEAR[i]), area.boss);
    assert.ok(rate >= 0.7, `win rate ${rate}`);
  });

  test(`${area.boss.name} is hard without that gear`, () => {
    const weaker = i === 0 ? null : GEAR[i - 1];
    const rate = winRate(hero(area.dungeonLevel, weaker), area.boss);
    assert.ok(rate <= 0.3, `win rate ${rate}`);
  });

  test(`${area.name} monsters are survivable when you first arrive`, () => {
    // Arriving right after the previous boss, with that tier's gear.
    const level = i === 0 ? 1 : AREAS[i - 1].dungeonLevel;
    const gear = i === 0 ? null : GEAR[i - 1];
    for (const m of area.monsters) {
      const rate = winRate(hero(level, gear), spawn(m, Math.random));
      assert.ok(rate >= 0.9, `${m.name} win rate ${rate}`);
    }
  });
}
