// Ember Banner — pure battle logic: state creation, movement (Dijkstra over
// terrain costs), attack ranges, damage preview, combat and abilities.
// No DOM here, so the headless test can simulate whole battles in Node.

import { BATTLES, CLASSES, COLS, PLAYER_SQUAD, ROWS, TERRAIN } from './data.js';
import { makeRng } from './rng.js';

export const key = (x, y) => x + ',' + y;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

let nextId = 1;
export function makeUnit(cls, name, side, x, y, opts = {}) {
  const c = CLASSES[cls];
  const maxHp = c.hp + (opts.hpBonus || 0);
  return {
    id: nextId++, cls, name, side, x, y,
    hp: opts.hp !== undefined ? Math.min(opts.hp, maxHp) : maxHp, maxHp,
    move: c.move, rangeMin: c.range[0], rangeMax: c.range[1],
    atk: c.atk + (opts.atkBonus || 0), def: c.def,
    ability: c.ability, abilityName: c.abilityName, cdMax: c.cdMax, cd: 0,
    color: c.color, boss: !!opts.boss,
    moved: false, acted: false, stunned: false, alive: true,
    px: null, py: null, // render-only tween position, in tile units
  };
}

export function createGame(seed) {
  return {
    seed, rng: makeRng(seed),
    battle: 0, turn: 1, phase: 'title', // title | player | enemy | victory | defeat
    units: [], log: [], banner: null, bannerUntil: 0,
    selectedId: null, mode: 'move', hover: null, cursor: { x: 1, y: 3 },
    undo: null, help: false, muted: false, busy: false, shot: null,
    floaters: [], particles: [],
    stats: { damage: 0, healed: 0, kills: 0, lost: 0, turnsTotal: 0 },
    carryHp: null, // player HP carried into the next battle (partial heal)
  };
}

export function startBattle(state, battleIndex) {
  const b = BATTLES[battleIndex];
  state.battle = battleIndex;
  state.turn = 1;
  state.phase = 'player';
  state.selectedId = null;
  state.mode = 'move';
  state.undo = null;
  state.floaters = [];
  state.particles = [];
  state.units = [];
  PLAYER_SQUAD.forEach((p, i) => {
    const [x, y] = b.playerSpawns[i];
    const carried = state.carryHp ? state.carryHp[p.cls] : undefined;
    state.units.push(makeUnit(p.cls, p.name, 'player', x, y,
      carried === undefined ? {} : { hp: Math.max(1, carried) }));
  });
  for (const e of b.enemies) {
    state.units.push(makeUnit(e.cls, e.name, 'enemy', e.x, e.y, e));
  }
  state.log = [`${b.name}: ${b.briefing}`];
  return state;
}

export const battleDef = (state) => BATTLES[state.battle];
export const terrainChar = (state, x, y) => battleDef(state).rows[y][x];
export const terrainAt = (state, x, y) => TERRAIN[terrainChar(state, x, y)];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const unitById = (state, id) => state.units.find((u) => u.id === id) || null;
export const living = (state, side) =>
  state.units.filter((u) => u.alive && (side === undefined || u.side === side));
export const otherSide = (side) => (side === 'player' ? 'enemy' : 'player');

// Dijkstra over terrain costs. Occupied tiles block passage for foes; allies
// may be passed through but not stopped on. Returns Map key -> {x,y,cost,path}.
export function reachableTiles(state, unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBounds(x, y)) continue;
      const step = terrainAt(state, x, y).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(state, x, y);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const prev = best.get(key(x, y));
      if (prev && prev.cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(key(x, y), node);
      queue.push(node);
    }
  }
  // Cannot end the move on an occupied tile (own start tile excepted).
  for (const [k, node] of best) {
    const occupant = unitAt(state, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

// Effective [min,max] attack range from a tile: hills extend ranged reach.
export function rangeFrom(state, unit, x, y) {
  const bonus = terrainChar(state, x, y) === 'H' && unit.rangeMax > 1 ? 1 : 0;
  return [unit.rangeMin, unit.rangeMax + bonus];
}

export function attackTilesFrom(state, unit, x, y) {
  const [lo, hi] = rangeFrom(state, unit, x, y);
  const tiles = [];
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
    const d = Math.abs(tx - x) + Math.abs(ty - y);
    if (d >= lo && d <= hi) tiles.push({ x: tx, y: ty });
  }
  return tiles;
}

export const inRange = (state, unit, from, target) => {
  const [lo, hi] = rangeFrom(state, unit, from.x, from.y);
  const d = manhattan(from, target);
  return d >= lo && d <= hi;
};

// One strike's numbers. opts: {bonus, ignoreDef, ignoreCover, from}
export function strikePreview(state, attacker, defender, opts = {}) {
  const from = opts.from || attacker;
  let hit = 90;
  if (!opts.ignoreCover) hit -= terrainAt(state, defender.x, defender.y).cover;
  if (terrainChar(state, from.x, from.y) === 'H') hit += 10;
  hit = Math.max(35, Math.min(100, hit));
  let dmg = attacker.atk + (opts.bonus || 0) - (opts.ignoreDef ? 0 : defender.def);
  if (terrainChar(state, from.x, from.y) === 'H') dmg += 2;
  if (!opts.ignoreCover && terrainChar(state, defender.x, defender.y) === 'F') dmg -= 2;
  return { dmg: Math.max(1, dmg), hit };
}

// Full preview incl. the counterattack the defender would make if it lives
// and the attacker stands inside the defender's own range.
export function damagePreview(state, attacker, defender, opts = {}) {
  const strike = strikePreview(state, attacker, defender, opts);
  let counter = null;
  if (defender.hp > strike.dmg && !defender.stunned &&
      inRange(state, defender, defender, opts.from || attacker)) {
    counter = strikePreview(state, defender, attacker);
  }
  return { ...strike, counter, lethal: strike.dmg >= defender.hp };
}

function hurt(state, unit, dmg, events, kind) {
  unit.hp -= dmg;
  events.push({ type: kind, unitId: unit.id, x: unit.x, y: unit.y, dmg });
  if (unit.hp <= 0 && unit.alive) {
    unit.hp = 0;
    unit.alive = false;
    events.push({ type: 'death', unitId: unit.id, x: unit.x, y: unit.y });
    if (unit.side === 'enemy') state.stats.kills++;
    else state.stats.lost++;
  }
}

// Resolve a normal attack (with counterattack). Returns event list for FX/log.
export function applyAttack(state, attacker, defender, opts = {}) {
  const events = [];
  const strike = strikePreview(state, attacker, defender, opts);
  if (state.rng.chance(strike.hit)) {
    hurt(state, defender, strike.dmg, events, 'hit');
    if (attacker.side === 'player') state.stats.damage += strike.dmg;
    if (opts.stun && defender.alive) {
      defender.stunned = true;
      events.push({ type: 'stun', unitId: defender.id, x: defender.x, y: defender.y });
    }
  } else {
    events.push({ type: 'miss', unitId: defender.id, x: defender.x, y: defender.y,
      why: terrainChar(state, defender.x, defender.y) === 'F' ? 'forest cover' : 'dodged' });
  }
  if (defender.alive && !defender.stunned && attacker.alive &&
      inRange(state, defender, defender, attacker)) {
    const counter = strikePreview(state, defender, attacker);
    if (state.rng.chance(counter.hit)) {
      hurt(state, attacker, counter.dmg, events, 'counter');
      if (defender.side === 'player') state.stats.damage += counter.dmg;
    } else {
      events.push({ type: 'miss', unitId: attacker.id, x: attacker.x, y: attacker.y, why: 'counter dodged' });
    }
  }
  attacker.acted = true;
  attacker.moved = true;
  return events;
}

// Tiles/units an ability may target from the unit's current position.
export function abilityTargets(state, unit) {
  const foes = living(state, otherSide(unit.side));
  const allies = living(state, unit.side);
  switch (unit.ability) {
    case 'slam':
      return foes.filter((f) => manhattan(unit, f) === 1).map((f) => ({ x: f.x, y: f.y, unitId: f.id }));
    case 'pierce': {
      const hi = 4 + (terrainChar(state, unit.x, unit.y) === 'H' ? 1 : 0);
      return foes.filter((f) => { const d = manhattan(unit, f); return d >= 2 && d <= hi; })
        .map((f) => ({ x: f.x, y: f.y, unitId: f.id }));
    }
    case 'fireball': {
      const tiles = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
        if (d >= 2 && d <= 3) tiles.push({ x, y, unitId: (unitAt(state, x, y) || {}).id || null });
      }
      return tiles;
    }
    case 'mend':
      return allies.filter((a) => manhattan(unit, a) <= 2)
        .map((a) => ({ x: a.x, y: a.y, unitId: a.id }));
    default:
      return [];
  }
}

export function fireballVictims(state, unit, tile) {
  return living(state, otherSide(unit.side))
    .filter((f) => Math.abs(f.x - tile.x) + Math.abs(f.y - tile.y) <= 1);
}

// Resolve an ability on a target tile. Sets cooldown and ends the unit's turn.
export function applyAbility(state, unit, tile) {
  const events = [];
  const target = unitAt(state, tile.x, tile.y);
  if (unit.ability === 'slam' && target) {
    events.push(...applyAttack(state, unit, target, { bonus: 5, stun: true }));
  } else if (unit.ability === 'pierce' && target) {
    events.push(...applyAttack(state, unit, target, { bonus: 4, ignoreDef: true, ignoreCover: true }));
  } else if (unit.ability === 'fireball') {
    for (const victim of fireballVictims(state, unit, tile)) {
      if (state.rng.chance(95)) {
        hurt(state, victim, 9, events, 'fire');
        if (unit.side === 'player') state.stats.damage += 9;
      } else {
        events.push({ type: 'miss', unitId: victim.id, x: victim.x, y: victim.y, why: 'ducked the blast' });
      }
    }
    events.push({ type: 'blast', x: tile.x, y: tile.y });
    unit.acted = true; unit.moved = true;
  } else if (unit.ability === 'mend' && target && target.side === unit.side) {
    const healed = Math.min(13, target.maxHp - target.hp);
    target.hp += healed;
    if (unit.side === 'player') state.stats.healed += healed;
    events.push({ type: 'heal', unitId: target.id, x: target.x, y: target.y, dmg: healed });
    unit.acted = true; unit.moved = true;
  }
  unit.cd = unit.cdMax;
  return events;
}

// Start a side's phase: refresh actions, tick cooldowns, stunned units skip.
export function beginPhase(state, side) {
  for (const u of living(state, side)) {
    u.moved = false;
    u.acted = false;
    if (u.cd > 0) u.cd--;
    if (u.stunned) {
      u.stunned = false;
      u.moved = true;
      u.acted = true;
      state.log.push(`${u.name} is stunned and loses the turn.`);
    }
  }
}

// 'victory' | 'defeat' | null. On victory, record partial-heal carry-over.
export function checkEnd(state) {
  if (living(state, 'enemy').length === 0) {
    state.phase = 'victory';
    state.stats.turnsTotal += state.turn;
    state.carryHp = {};
    for (const u of state.units.filter((x) => x.side === 'player')) {
      const heal = Math.ceil(u.maxHp * 0.5);
      state.carryHp[u.cls] = u.alive ? Math.min(u.maxHp, u.hp + heal) : Math.ceil(u.maxHp * 0.5);
    }
    return 'victory';
  }
  if (living(state, 'player').length === 0) {
    state.phase = 'defeat';
    state.stats.turnsTotal += state.turn;
    return 'defeat';
  }
  return null;
}

export function rankFor(state) {
  const lost = state.stats.lost;
  const turns = state.stats.turnsTotal;
  if (state.phase === 'defeat') return '—';
  if (lost === 0 && turns <= 8) return 'S';
  if (lost <= 1 && turns <= 12) return 'A';
  if (lost <= 2) return 'B';
  return 'C';
}

export function describeEvents(state, actor, events, verb) {
  const lines = [];
  for (const e of events) {
    const u = unitById(state, e.unitId);
    if (e.type === 'hit' || e.type === 'fire') lines.push(`${actor.name} ${verb} ${u.name} for ${e.dmg}.`);
    else if (e.type === 'counter') lines.push(`${u.name} counters for ${e.dmg}.`);
    else if (e.type === 'miss') lines.push(`Miss — ${u.name} ${e.why === 'forest cover' ? 'is shielded by the forest' : e.why}.`);
    else if (e.type === 'death') lines.push(`${u.name} falls!`);
    else if (e.type === 'stun') lines.push(`${u.name} is stunned.`);
    else if (e.type === 'heal') lines.push(`${actor.name} mends ${u.name} for ${e.dmg} HP.`);
  }
  return lines;
}
