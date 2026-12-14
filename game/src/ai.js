// Ember Banner — enemy AI. For each unit it scores every reachable tile
// against every action available from there (attack, ability, heal, advance)
// and picks the best: expected damage, kills, focus on wounded targets,
// terrain cover, and danger from the opposing squad all count.

import {
  abilityTargets, applyAbility, applyAttack, fireballVictims, inRange,
  living, manhattan, otherSide, reachableTiles, strikePreview, terrainChar,
  unitAt,
} from './board.js';

function dangerAt(state, unit, tile) {
  let danger = 0;
  for (const foe of living(state, otherSide(unit.side))) {
    const reach = foe.move + foe.rangeMax;
    if (manhattan(foe, tile) <= reach) {
      danger += Math.max(1, foe.atk - unit.def) * 0.55;
    }
  }
  // Ranged units hate standing next to a melee foe.
  if (unit.rangeMin > 1) {
    for (const foe of living(state, otherSide(unit.side))) {
      if (manhattan(foe, tile) === 1) danger += 6;
    }
  }
  return danger;
}

function terrainScore(state, tile) {
  const t = terrainChar(state, tile.x, tile.y);
  if (t === 'F') return 3.2;
  if (t === 'H') return 2.6;
  if (t === 'R') return 0.4;
  return 0;
}

function attackScore(state, unit, dest, target, opts = {}) {
  const p = strikePreview(state, unit, target, { ...opts, from: dest });
  let score = (p.dmg * p.hit) / 100 * 2.1;
  if (p.dmg >= target.hp) score += 22;                 // secure the kill
  score += (1 - target.hp / target.maxHp) * 7;         // focus the wounded
  if (target.ability === 'mend') score += 4;           // healers are priority
  if (opts.stun) score += 7;
  // Expected counterattack cost.
  if (target.hp > p.dmg && inRange(state, target, target, dest)) {
    const c = strikePreview(state, target, unit);
    score -= (c.dmg * c.hit) / 100 * 1.15;
    if (c.dmg >= unit.hp) score -= 16;
  }
  return score;
}

// Best plan for one unit: { path, dest, action, tile, score } where action is
// 'attack' | 'ability' | 'wait' and tile is the target tile (if any).
export function planUnit(state, unit) {
  const foes = living(state, otherSide(unit.side));
  const reach = reachableTiles(state, unit);
  let best = null;
  const consider = (plan) => { if (!best || plan.score > best.score) best = plan; };
  const home = { x: unit.x, y: unit.y };

  // Late in a battle both sides press harder, so healers and cautious
  // skirmishers can never stall a map forever.
  const urgency = Math.min(2, Math.max(0, (state.turn - 10) / 8));
  for (const node of reach.values()) {
    const dest = { x: node.x, y: node.y };
    const base = terrainScore(state, dest) - dangerAt(state, unit, dest) * (0.5 - urgency * 0.16);
    const nearest = Math.min(...foes.map((f) => manhattan(dest, f)));

    // Plain advance / hold position.
    consider({ path: node.path, dest, action: 'wait', tile: null,
      score: base - nearest * (1.6 + urgency * 2.2) + (unit.boss ? 1 : 0) });

    // Normal attacks from this tile.
    for (const foe of foes) {
      if (inRange(state, unit, dest, foe)) {
        consider({ path: node.path, dest, action: 'attack',
          tile: { x: foe.x, y: foe.y },
          score: base + attackScore(state, unit, dest, foe) });
      }
    }

    // Ability from this tile (evaluate with the unit standing there).
    if (unit.cd === 0) {
      unit.x = dest.x; unit.y = dest.y;
      for (const tile of abilityTargets(state, unit)) {
        let score = null;
        if (unit.ability === 'slam') {
          const t = unitAt(state, tile.x, tile.y);
          if (t) score = base + attackScore(state, unit, dest, t, { bonus: 5, stun: true }) + 2;
        } else if (unit.ability === 'pierce') {
          const t = unitAt(state, tile.x, tile.y);
          if (t) score = base + attackScore(state, unit, dest, t,
            { bonus: 4, ignoreDef: true, ignoreCover: true }) + 2;
        } else if (unit.ability === 'fireball') {
          const victims = fireballVictims(state, unit, tile);
          if (victims.length) {
            score = base + victims.reduce((s, v) =>
              s + Math.min(9, v.hp) * 1.9 + (v.hp <= 9 ? 20 : 0), 0);
          }
        } else if (unit.ability === 'mend') {
          const t = unitAt(state, tile.x, tile.y);
          if (t) {
            const missing = t.maxHp - t.hp;
            if (missing >= 5) score = base + Math.min(13, missing) * 2.0 + (t.hp <= 10 ? 10 : 0);
          }
        }
        if (score !== null) {
          consider({ path: node.path, dest, action: 'ability', tile, score });
        }
      }
      unit.x = home.x; unit.y = home.y;
    }
  }
  return best;
}

// Apply a plan instantly (used by the headless simulation; the browser
// animates the same plan step by step). Returns combat events.
export function executePlan(state, unit, plan) {
  unit.x = plan.dest.x;
  unit.y = plan.dest.y;
  unit.moved = true;
  if (plan.action === 'attack') {
    const target = unitAt(state, plan.tile.x, plan.tile.y);
    if (target && target.alive) return applyAttack(state, unit, target);
  } else if (plan.action === 'ability') {
    return applyAbility(state, unit, plan.tile);
  }
  unit.acted = true;
  return [];
}
