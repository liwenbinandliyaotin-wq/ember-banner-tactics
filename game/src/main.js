// Ember Banner — game controller: input (mouse + keyboard), animation,
// phase flow (player -> raider AI -> next turn), buttons, and the rAF loop.
// Rules live in board.js, enemy decisions in ai.js, drawing in render.js.

import {
  abilityTargets, applyAbility, applyAttack, attackTilesFrom, beginPhase,
  checkEnd, createGame, describeEvents, key, living, reachableTiles,
  startBattle, unitAt, unitById,
} from './board.js';
import { executePlan, planUnit } from './ai.js';
import { draw, layoutButtons, tileAtPixel } from './render.js';
import { applyShot } from './shots.js';
import { seedFromUrl } from './rng.js';
import { setMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotKind = params.get('shot');

let state = createGame(seedFromUrl());
state.mouse = null;
state.cursorVisible = false;
let battleSnapshot = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const selected = () => unitById(state, state.selectedId);

function snapshotBattleStart() {
  battleSnapshot = {
    carryHp: state.carryHp ? { ...state.carryHp } : null,
    stats: { ...state.stats },
  };
}

function beginBattle(index, phase = 'player') {
  startBattle(state, index);
  state.phase = phase;
  snapshotBattleStart();
  const first = living(state, 'player')[0];
  state.selectedId = phase === 'player' && first ? first.id : null;
  state.mode = 'move';
  if (first) state.cursor = { x: first.x, y: first.y };
}

function showBanner(text) {
  state.banner = text;
  state.bannerUntil = performance.now() + 1300;
}

function logLines(lines) {
  for (const line of lines) state.log.push(line);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

// Turn combat events into floating text, particles, sounds and log lines.
function presentEvents(actor, events, verb) {
  logLines(describeEvents(state, actor, events, verb));
  for (const e of events) {
    if (e.type === 'hit' || e.type === 'fire') {
      state.floaters.push({ x: e.x, y: e.y, text: `-${e.dmg}`, color: '#ff8a70', t: 0, life: 1.05 });
      burst(e.x, e.y, e.type === 'fire' ? '#ffb347' : '#ffd9a8', 9);
      if (e.type === 'fire') sfx.blast(); else sfx.hit();
    } else if (e.type === 'counter') {
      state.floaters.push({ x: e.x, y: e.y, text: `-${e.dmg}`, color: '#ffc46b', t: 0, life: 1.05 });
      burst(e.x, e.y, '#ffc46b', 7);
      sfx.counter();
    } else if (e.type === 'miss') {
      state.floaters.push({ x: e.x, y: e.y, text: 'MISS', color: '#cfd8dc', t: 0, life: 0.95 });
      sfx.miss();
    } else if (e.type === 'heal') {
      state.floaters.push({ x: e.x, y: e.y, text: `+${e.dmg}`, color: '#8dff9a', t: 0, life: 1.1 });
      burst(e.x, e.y, '#8dff9a', 10);
      sfx.heal();
    } else if (e.type === 'death') {
      state.floaters.push({ x: e.x, y: e.y, text: 'FALLEN', color: '#ff5252', t: 0, life: 1.3 });
      burst(e.x, e.y, '#ff8a70', 16);
      sfx.death();
    } else if (e.type === 'stun') {
      state.floaters.push({ x: e.x, y: e.y, text: 'STUNNED', color: '#ffe27a', t: 0, life: 1.1 });
      sfx.stun();
    } else if (e.type === 'blast') {
      burst(e.x, e.y, '#ff9a3c', 22);
      burst(e.x, e.y, '#ffd166', 14);
    }
  }
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.25 + Math.random() * 0.75;
    state.particles.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.55,
      r: 2 + Math.random() * 3.2, color, t: 0, life: 0.55 + Math.random() * 0.4,
    });
  }
}

async function animatePath(unit, path) {
  if (!path || path.length < 2) return;
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      unit.px = from.x + ((to.x - from.x) * s) / steps;
      unit.py = from.y + ((to.y - from.y) * s) / steps;
      await sleep(16);
    }
    unit.x = to.x;
    unit.y = to.y;
  }
  unit.px = null;
  unit.py = null;
}

async function animateLunge(unit, targetTile) {
  const dx = Math.sign(targetTile.x - unit.x) * 0.32;
  const dy = Math.sign(targetTile.y - unit.y) * 0.32;
  for (let s = 1; s <= 5; s++) {
    unit.px = unit.x + (dx * s) / 5;
    unit.py = unit.y + (dy * s) / 5;
    await sleep(15);
  }
  for (let s = 4; s >= 0; s--) {
    unit.px = unit.x + (dx * s) / 5;
    unit.py = unit.y + (dy * s) / 5;
    await sleep(15);
  }
  unit.px = null;
  unit.py = null;
}

function afterPlayerAction() {
  state.selectedId = null;
  state.mode = 'move';
  state.undo = null;
  const end = checkEnd(state);
  if (end === 'victory') { sfx.win(); showBanner('VICTORY'); return; }
  if (end === 'defeat') { sfx.lose(); return; }
  const remaining = living(state, 'player').filter((u) => !u.acted);
  if (remaining.length === 0) {
    logLines(['Squad has acted — raiders take their phase.']);
    setTimeout(() => runEnemyPhase(), 650);
  } else {
    state.selectedId = remaining[0].id;
    state.cursor = { x: remaining[0].x, y: remaining[0].y };
  }
}

async function playerMove(unit, node) {
  state.busy = true;
  state.undo = { unitId: unit.id, x: unit.x, y: unit.y };
  await animatePath(unit, node.path);
  unit.moved = true;
  state.mode = 'attack';
  state.busy = false;
  const targets = attackTilesFrom(state, unit, unit.x, unit.y)
    .some((t) => { const u = unitAt(state, t.x, t.y); return u && u.side === 'enemy'; });
  logLines([targets
    ? `${unit.name} moves — pick a red target, use ★, or Wait.`
    : `${unit.name} moves. No foe in range; Wait (W) or Undo (U).`]);
}

async function playerAttack(unit, target) {
  state.busy = true;
  await animateLunge(unit, target);
  const events = applyAttack(state, unit, target);
  presentEvents(unit, events, 'hits');
  state.busy = false;
  await sleep(420);
  afterPlayerAction();
}

async function playerAbility(unit, tile) {
  state.busy = true;
  const verb = unit.ability === 'mend' ? 'mends' : 'blasts';
  if (unit.ability === 'slam' || unit.ability === 'pierce') await animateLunge(unit, tile);
  const events = applyAbility(state, unit, tile);
  presentEvents(unit, events, verb);
  if (unit.ability === 'fireball' && !events.some((e) => e.type === 'fire')) sfx.blast();
  state.busy = false;
  await sleep(460);
  afterPlayerAction();
}

async function runEnemyPhase() {
  if (state.phase !== 'player') return;
  state.phase = 'enemy';
  state.selectedId = null;
  state.mode = 'move';
  state.undo = null;
  state.busy = true;
  showBanner('⚔ RAIDER PHASE');
  sfx.turn();
  beginPhase(state, 'enemy');
  await sleep(900);

  for (const unit of living(state, 'enemy')) {
    if (!unit.alive || unit.acted) continue;
    if (checkEnd(state)) break;
    const plan = planUnit(state, unit);
    state.hover = { x: unit.x, y: unit.y };
    await animatePath(unit, plan.path);
    unit.x = plan.dest.x;
    unit.y = plan.dest.y;
    unit.moved = true;
    if (plan.action !== 'wait' && plan.tile) {
      await animateLunge(unit, plan.tile);
      const verb = plan.action === 'ability'
        ? (unit.ability === 'mend' ? 'mends' : 'blasts') : 'hits';
      const events = executePlan(state, unit, { ...plan, path: [plan.dest] });
      presentEvents(unit, events, verb);
      await sleep(520);
    } else {
      unit.acted = true;
      logLines([`${unit.name} advances.`]);
      await sleep(240);
    }
    if (checkEnd(state)) break;
  }

  state.busy = false;
  state.hover = null;
  const end = checkEnd(state);
  if (end === 'victory') { sfx.win(); return; }
  if (end === 'defeat') { sfx.lose(); showBanner('DEFEAT'); return; }
  state.turn++;
  state.phase = 'player';
  beginPhase(state, 'player');
  showBanner(`⚑ TURN ${state.turn} — YOUR PHASE`);
  sfx.turn();
  const first = living(state, 'player').find((u) => !u.acted);
  if (first) {
    state.selectedId = first.id;
    state.mode = 'move';
    state.cursor = { x: first.x, y: first.y };
  }
  logLines([`Turn ${state.turn}: your move.`]);
}

function selectUnit(unit) {
  state.selectedId = unit.id;
  state.mode = unit.moved ? 'attack' : 'move';
  state.cursor = { x: unit.x, y: unit.y };
  sfx.select();
}

function handleTile(tile) {
  if (state.busy || state.help || state.phase !== 'player') return;
  const clicked = unitAt(state, tile.x, tile.y);
  const sel = selected();

  if (sel && sel.side === 'player' && !sel.acted && state.mode === 'ability') {
    const valid = abilityTargets(state, sel).some((t) => t.x === tile.x && t.y === tile.y);
    if (valid) { playerAbility(sel, tile); return; }
    sfx.error();
    return;
  }

  if (clicked && clicked.side === 'player') {
    if (sel && sel.id === clicked.id && !clicked.moved) {
      state.selectedId = null;
      return;
    }
    selectUnit(clicked);
    return;
  }

  if (!sel || sel.side !== 'player' || sel.acted) {
    if (clicked) { state.selectedId = clicked.id; sfx.select(); }
    return;
  }

  if (clicked && clicked.side === 'enemy') {
    const inReach = attackTilesFrom(state, sel, sel.x, sel.y)
      .some((t) => t.x === tile.x && t.y === tile.y);
    if (inReach) { playerAttack(sel, clicked); return; }
    logLines([`${clicked.name} is out of ${sel.name}'s range — move into the red corners first.`]);
    sfx.error();
    return;
  }

  if (!sel.moved) {
    const node = reachableTiles(state, sel).get(key(tile.x, tile.y));
    if (node && (node.x !== sel.x || node.y !== sel.y)) { playerMove(sel, node); return; }
  }
  sfx.error();
}

function doWait() {
  const sel = selected();
  if (!sel || sel.side !== 'player' || sel.acted || state.busy || state.phase !== 'player') return;
  sel.moved = true;
  sel.acted = true;
  logLines([`${sel.name} waits, watching the field.`]);
  sfx.select();
  afterPlayerAction();
}

function doUndo() {
  if (!state.undo || state.busy || state.phase !== 'player') return;
  const unit = unitById(state, state.undo.unitId);
  if (!unit) return;
  unit.x = state.undo.x;
  unit.y = state.undo.y;
  unit.moved = false;
  state.undo = null;
  selectUnit(unit);
  logLines([`${unit.name} steps back. Choose again.`]);
}

function toggleAbility() {
  const sel = selected();
  if (!sel || sel.side !== 'player' || sel.acted || sel.cd > 0 || state.busy) { sfx.error(); return; }
  if (abilityTargets(state, sel).length === 0) {
    logLines([`${sel.abilityName}: no valid target from here.`]);
    sfx.error();
    return;
  }
  state.mode = state.mode === 'ability' ? (sel.moved ? 'attack' : 'move') : 'ability';
  sfx.select();
}

function restartCampaign(toTitle = true) {
  const muted = state.muted;
  state = createGame(state.seed + 1);
  state.mouse = null;
  state.cursorVisible = false;
  state.muted = muted;
  setMuted(muted);
  beginBattle(0, toTitle ? 'title' : 'player');
}

function handleButton(id) {
  switch (id) {
    case 'begin':
      state.phase = 'player';
      showBanner('⚑ YOUR PHASE');
      sfx.turn();
      { const first = living(state, 'player')[0]; if (first) selectUnit(first); }
      break;
    case 'help': state.help = true; sfx.select(); break;
    case 'close-help': state.help = false; sfx.select(); break;
    case 'sound':
      state.muted = !state.muted;
      setMuted(state.muted);
      if (!state.muted) sfx.select();
      break;
    case 'restart': restartCampaign(false); showBanner('⚑ YOUR PHASE'); break;
    case 'ability': toggleAbility(); break;
    case 'wait': doWait(); break;
    case 'undo': doUndo(); break;
    case 'end-turn':
      if (state.phase === 'player' && !state.busy) runEnemyPhase();
      break;
    case 'next-battle':
      beginBattle(state.battle + 1, 'player');
      showBanner('⚑ YOUR PHASE');
      sfx.turn();
      break;
    case 'retry': {
      if (battleSnapshot) {
        state.carryHp = battleSnapshot.carryHp ? { ...battleSnapshot.carryHp } : null;
        state.stats = { ...battleSnapshot.stats };
      }
      const index = state.battle;
      beginBattle(index, 'player');
      showBanner('⚑ YOUR PHASE');
      break;
    }
    case 'play-again': restartCampaign(true); break;
    default: break;
  }
}

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

canvas.addEventListener('mousemove', (event) => {
  const pos = canvasPos(event);
  state.mouse = pos;
  const tile = tileAtPixel(pos.x, pos.y);
  if (tile && state.phase === 'player' && !state.busy) {
    state.hover = tile;
    state.cursorVisible = false;
  }
});

canvas.addEventListener('click', (event) => {
  const pos = canvasPos(event);
  state.mouse = pos;
  for (const b of layoutButtons(state)) {
    if (!b.disabled && pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
      handleButton(b.id);
      return;
    }
  }
  const tile = tileAtPixel(pos.x, pos.y);
  if (tile) {
    state.hover = tile;
    handleTile(tile);
  }
});

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (k === 'tab') {
    event.preventDefault();
    if (state.phase !== 'player' || state.busy) return;
    const ready = living(state, 'player').filter((u) => !u.acted);
    if (!ready.length) return;
    const idx = ready.findIndex((u) => u.id === state.selectedId);
    selectUnit(ready[(idx + 1) % ready.length]);
    return;
  }
  if (k.startsWith('arrow')) {
    event.preventDefault();
    const d = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
    state.cursor = {
      x: Math.max(0, Math.min(9, state.cursor.x + d[0])),
      y: Math.max(0, Math.min(7, state.cursor.y + d[1])),
    };
    state.hover = { ...state.cursor };
    state.cursorVisible = true;
    return;
  }
  switch (k) {
    case 'enter':
    case ' ':
      event.preventDefault();
      if (state.phase === 'title') handleButton('begin');
      else if (state.help) handleButton('close-help');
      else { state.hover = { ...state.cursor }; handleTile({ ...state.cursor }); }
      break;
    case 'q': toggleAbility(); break;
    case 'w': doWait(); break;
    case 'u': doUndo(); break;
    case 'e': if (state.phase === 'player' && !state.busy) runEnemyPhase(); break;
    case 'h': state.help = !state.help; break;
    case 'm': handleButton('sound'); break;
    case 'r': if (state.phase !== 'title') restartCampaign(false); break;
    case 'escape':
      if (state.help) state.help = false;
      else if (state.mode === 'ability') state.mode = selected()?.moved ? 'attack' : 'move';
      else state.selectedId = null;
      break;
    default: break;
  }
});

// Boot: title screen, or a deterministic screenshot state.
beginBattle(0, 'title');
if (shotKind === 'start' || shotKind === 'play' || shotKind === 'end') {
  applyShot(state, shotKind);
  snapshotBattleStart();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const f of state.floaters) f.t += dt;
  for (const p of state.particles) p.t += dt;
  state.floaters = state.floaters.filter((f) => f.t < f.life);
  state.particles = state.particles.filter((p) => p.t < p.life);
  draw(ctx, state, shotKind ? 1200 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
