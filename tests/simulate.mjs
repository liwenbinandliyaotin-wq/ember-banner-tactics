// Headless logic test: simulate full battles with the AI driving both
// squads, plus targeted checks of movement, preview, abilities and phases.
// Run: node tests/simulate.mjs
import assert from 'node:assert';
import {
  abilityTargets, applyAbility, beginPhase, checkEnd, createGame,
  damagePreview, living, reachableTiles, startBattle, terrainChar, unitAt,
} from '../game/src/board.js';
import { executePlan, planUnit } from '../game/src/ai.js';

// --- targeted checks -------------------------------------------------------
{
  const s = createGame(11);
  startBattle(s, 0);
  const knight = s.units.find((u) => u.cls === 'knight');
  const reach = reachableTiles(s, knight);
  assert.ok(reach.size > 8, 'knight has a real move range');
  for (const node of reach.values()) {
    assert.notEqual(terrainChar(s, node.x, node.y), 'W', 'never path into the river');
    assert.ok(node.cost <= knight.move, 'path cost within move points');
  }
  // Bridge row is crossable, river tiles are not reachable.
  assert.ok(![...reach.values()].some((n) => terrainChar(s, n.x, n.y) === 'W'));

  const archer = s.units.find((u) => u.cls === 'archer');
  const brute = s.units.find((u) => u.cls === 'brute');
  archer.x = 5; archer.y = 3; brute.x = 8; brute.y = 3;
  const preview = damagePreview(s, archer, brute);
  assert.ok(preview.dmg >= 1 && preview.hit >= 35 && preview.hit <= 100);
  assert.equal(preview.counter, null, 'brute cannot counter at range 3');

  // Fireball splashes a cluster; Mend heals; cooldowns tick in beginPhase.
  const mage = s.units.find((u) => u.cls === 'mage');
  mage.x = 5; mage.y = 5;
  brute.x = 7; brute.y = 5;
  const hexer = s.units.find((u) => u.cls === 'hexer');
  hexer.x = 7; hexer.y = 6;
  const before = brute.hp + hexer.hp;
  applyAbility(s, mage, { x: 7, y: 5 });
  assert.ok(brute.hp + hexer.hp < before, 'fireball damages the cluster');
  assert.equal(mage.cd, mage.cdMax, 'ability starts its cooldown');
  beginPhase(s, 'player');
  assert.equal(mage.cd, mage.cdMax - 1, 'cooldown ticks each phase');

  const healer = s.units.find((u) => u.cls === 'healer');
  knight.hp = 10;
  healer.x = knight.x + 1; healer.y = knight.y;
  assert.ok(abilityTargets(s, healer).some((t) => t.unitId === knight.id));
  applyAbility(s, healer, { x: knight.x, y: knight.y });
  assert.equal(knight.hp, 23, 'mend restores 13 HP');
  console.log('targeted checks: movement, preview, fireball, mend, cooldowns OK');
}

// --- full-battle simulation -------------------------------------------------
function simulateBattle(seed, battleIndex) {
  const s = createGame(seed);
  // Later battles assume a partly healed squad marching in.
  if (battleIndex > 0) {
    s.carryHp = { knight: 32, archer: 20, mage: 19, healer: 22 };
  }
  startBattle(s, battleIndex);
  let guard = 0;
  while (!checkEnd(s)) {
    assert.ok(++guard <= 80, `battle ${battleIndex} seed ${seed} must terminate`);
    for (const side of ['player', 'enemy']) {
      beginPhase(s, side);
      for (const unit of living(s, side)) {
        if (!unit.alive || unit.acted) continue;
        if (checkEnd(s)) break;
        const plan = planUnit(s, unit);
        assert.ok(plan, 'AI always finds a plan');
        const occupant = unitAt(s, plan.dest.x, plan.dest.y);
        assert.ok(!occupant || occupant.id === unit.id, 'AI never stacks units');
        executePlan(s, unit, plan);
        for (const u of s.units) {
          assert.ok(u.hp >= 0 && u.hp <= u.maxHp, 'HP stays in bounds');
          if (u.alive) assert.notEqual(terrainChar(s, u.x, u.y), 'W', 'no one stands in the river');
        }
      }
      if (checkEnd(s)) break;
    }
    s.turn++;
  }
  return { result: s.phase, turns: s.turn };
}

let wins = 0, losses = 0, totalTurns = 0, battles = 0;
for (let battle = 0; battle < 3; battle++) {
  let bw = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { result, turns } = simulateBattle(seed * 97 + battle, battle);
    battles++;
    totalTurns += turns;
    if (result === 'victory') { wins++; bw++; } else losses++;
  }
  console.log(`battle ${battle + 1}: player-AI won ${bw}/40 simulated battles`);
}
console.log(`simulated ${battles} battles, all terminated; avg ${(totalTurns / battles).toFixed(1)} turns; ` +
  `player-AI ${wins} wins / ${losses} losses (AI vs AI, balance smoke test)`);
assert.ok(wins > 0 && losses > 0, 'both outcomes reachable: not a walkover, not impossible');
console.log('ALL TESTS PASSED');
