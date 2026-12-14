// Ember Banner — all canvas drawing: terrain, unit silhouettes, range
// overlays, side panel (turn order, unit card, damage preview, battle log),
// header/footer, and the title / help / victory / defeat overlays.

import { CLASSES, COLS, ROWS } from './data.js';
import {
  abilityTargets, attackTilesFrom, battleDef, damagePreview, fireballVictims,
  key, living, rankFor, reachableTiles, terrainAt, terrainChar, unitAt, unitById,
} from './board.js';

export const W = 1280;
export const H = 800;
export const BOARD_X = 28;
export const BOARD_Y = 104;
export const TILE = 72;
const PANEL_X = 772;
const PANEL_W = 480;

export function tileAtPixel(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE);
  const y = Math.floor((py - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}
const tileCenter = (x, y) => ({ cx: BOARD_X + x * TILE + TILE / 2, cy: BOARD_Y + y * TILE + TILE / 2 });

const INK = '#f5ead6';
const MUTED = '#c9b896';
const PANEL = '#241a12';
const PANEL_EDGE = '#8a6a3b';
const GOLD = '#f2b04a';
const TEAL = '#3fd0c9';
const RED = '#ff6b5e';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrapped(ctx, text, x, y, maxWidth, lineHeight, maxLines = 99) {
  const lines = wrapText(ctx, text, maxWidth).slice(0, maxLines);
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return y + lines.length * lineHeight;
}

// Buttons are laid out here (single source of truth) and handled in main.js.
export function layoutButtons(state) {
  const buttons = [];
  const sel = unitById(state, state.selectedId);
  if (state.help) {
    buttons.push({ id: 'close-help', label: 'Back to battle', x: 540, y: 656, w: 200, h: 48, primary: true });
    return buttons;
  }
  if (state.phase === 'title') {
    buttons.push({ id: 'begin', label: 'Begin Battle', x: 520, y: 596, w: 240, h: 54, primary: true });
    buttons.push({ id: 'help', label: 'How to play (H)', x: 520, y: 660, w: 240, h: 40 });
    return buttons;
  }
  if (state.phase === 'victory') {
    const last = state.battle >= 2;
    buttons.push({ id: last ? 'play-again' : 'next-battle',
      label: last ? 'Play Again' : 'Next Battle', x: 520, y: 596, w: 240, h: 54, primary: true });
    return buttons;
  }
  if (state.phase === 'defeat') {
    buttons.push({ id: 'retry', label: 'Retry Battle', x: 520, y: 596, w: 240, h: 54, primary: true });
    buttons.push({ id: 'play-again', label: 'Restart Campaign', x: 520, y: 660, w: 240, h: 40 });
    return buttons;
  }
  buttons.push({ id: 'help', label: 'Help (H)', x: 952, y: 24, w: 92, h: 38 });
  buttons.push({ id: 'sound', label: state.muted ? 'Sound: Off' : 'Sound: On', x: 1052, y: 24, w: 104, h: 38 });
  buttons.push({ id: 'restart', label: 'Restart', x: 1164, y: 24, w: 88, h: 38 });
  const canAct = state.phase === 'player' && !state.busy && sel && sel.side === 'player' && !sel.acted;
  const abilityReady = canAct && sel.cd === 0 && abilityTargets(state, sel).length > 0;
  buttons.push({
    id: 'ability',
    label: sel ? (sel.cd > 0 ? `${sel.abilityName} (CD ${sel.cd})` : `${sel.abilityName} (Q)`) : 'Ability (Q)',
    x: PANEL_X + 16, y: 548, w: 220, h: 46, disabled: !abilityReady,
    active: state.mode === 'ability',
  });
  buttons.push({ id: 'wait', label: 'Wait (W)', x: PANEL_X + 244, y: 548, w: 220, h: 46, disabled: !canAct });
  buttons.push({ id: 'undo', label: 'Undo Move (U)', x: PANEL_X + 16, y: 604, w: 220, h: 46,
    disabled: !(state.phase === 'player' && !state.busy && state.undo) });
  buttons.push({ id: 'end-turn', label: 'End Turn (E)', x: PANEL_X + 244, y: 604, w: 220, h: 46,
    primary: true, disabled: state.phase !== 'player' || state.busy });
  return buttons;
}

function drawButtons(ctx, state, buttons) {
  for (const b of buttons) {
    const hover = state.mouse && state.mouse.x >= b.x && state.mouse.x <= b.x + b.w &&
      state.mouse.y >= b.y && state.mouse.y <= b.y + b.h;
    ctx.save();
    ctx.globalAlpha = b.disabled ? 0.42 : 1;
    roundRect(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = b.primary ? '#b3541e' : b.active ? '#5b3a8a' : hover ? '#4a3421' : '#38271a';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = b.primary ? GOLD : PANEL_EDGE;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `bold ${b.h > 50 ? 20 : 16}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
}

// ---------- terrain ----------
function drawTerrainTile(ctx, state, x, y, time) {
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  const t = terrainChar(state, x, y);
  const checker = (x + y) % 2 === 0;
  if (t === 'W') {
    ctx.fillStyle = checker ? '#2e6f9e' : '#2a6594';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(200,235,255,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 20;
      const off = Math.sin(time / 700 + x * 1.7 + i * 2.1) * 5;
      ctx.beginPath();
      ctx.arc(px + 18 + off, wy, 9, Math.PI * 0.15, Math.PI * 0.85);
      ctx.arc(px + 46 + off, wy, 9, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  } else if (t === 'R') {
    ctx.fillStyle = checker ? '#c2a06b' : '#b8945f';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = 'rgba(90,64,36,0.35)';
    for (const [sx, sy] of [[14, 18], [44, 12], [28, 40], [56, 52], [12, 58]]) {
      ctx.beginPath(); ctx.ellipse(px + sx, py + sy, 6, 4, 0.4, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    ctx.fillStyle = t === 'F' ? (checker ? '#4d7038' : '#466833')
      : t === 'H' ? (checker ? '#a98f57' : '#9f8550')
      : (checker ? '#7d9c52' : '#74934c');
    ctx.fillRect(px, py, TILE, TILE);
    // grass tufts, deterministic per tile
    ctx.strokeStyle = 'rgba(40,70,30,0.35)';
    ctx.lineWidth = 1.6;
    const seed = (x * 31 + y * 57) % 40;
    for (let i = 0; i < 3; i++) {
      const gx = px + 10 + ((seed + i * 19) % 50), gy = py + 52 - ((seed + i * 13) % 30);
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 8);
      ctx.moveTo(gx + 4, gy); ctx.lineTo(gx + 6, gy - 9);
      ctx.stroke();
    }
  }
  if (t === 'F') {
    for (const [tx, ty, s] of [[22, 30, 1], [48, 22, 0.8], [38, 48, 0.9]]) {
      ctx.fillStyle = '#5a3d22';
      ctx.fillRect(px + tx - 2.5, py + ty + 10 * s, 5, 9 * s);
      ctx.fillStyle = '#2f5527';
      for (let tier = 0; tier < 3; tier++) {
        const wHalf = (15 - tier * 4) * s, topY = py + ty - 16 * s + tier * 10 * s;
        ctx.beginPath();
        ctx.moveTo(px + tx - wHalf, topY + 16 * s);
        ctx.lineTo(px + tx, topY);
        ctx.lineTo(px + tx + wHalf, topY + 16 * s);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  if (t === 'H') {
    ctx.strokeStyle = 'rgba(84,60,30,0.65)';
    ctx.lineWidth = 2.4;
    for (const [r, dy] of [[24, 16], [16, 6], [8, -3]]) {
      ctx.beginPath();
      ctx.arc(px + TILE / 2, py + TILE / 2 + dy, r, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    ctx.fillStyle = '#6d5327';
    ctx.beginPath();
    ctx.moveTo(px + 30, py + 26); ctx.lineTo(px + 36, py + 14); ctx.lineTo(px + 42, py + 26);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(30,22,14,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// ---------- units ----------
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, time = 0) {
  const s = scale * (unit.boss ? 1.14 : 1);
  const enemy = unit.side === 'enemy';
  const body = enemy ? shade(unit.color, -28) : unit.color;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(0, 22, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = enemy ? '#d63c2e' : '#2ec4b6';
  ctx.beginPath(); ctx.ellipse(0, 21, 20, 7, 0, 0, Math.PI * 2); ctx.stroke();

  const robe = (color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-13, 21); ctx.lineTo(-8, -6); ctx.lineTo(8, -6); ctx.lineTo(13, 21);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,12,6,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  };
  const head = (skin = '#f0c297') => {
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, -13, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,12,6,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#2b1c10';
    ctx.beginPath(); ctx.arc(-3, -13, 1.3, 0, Math.PI * 2); ctx.arc(3, -13, 1.3, 0, Math.PI * 2); ctx.fill();
  };

  if (unit.cls === 'knight' || unit.cls === 'brute') {
    robe(shade(body, -18));
    // shield
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-16, -4); ctx.lineTo(-4, -4); ctx.lineTo(-4, 8);
    ctx.quadraticCurveTo(-10, 18, -16, 8);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3a2812'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = enemy ? '#5c1a12' : '#b3541e';
    ctx.beginPath(); ctx.arc(-10, 4, 3.4, 0, Math.PI * 2); ctx.fill();
    // weapon arm
    ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(10, 2); ctx.lineTo(20, -14); ctx.stroke();
    ctx.strokeStyle = '#6d4a22'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(7, 5); ctx.lineTo(11, 1); ctx.stroke();
    head();
    // helmet + plume / horns
    ctx.fillStyle = enemy ? '#4a3b32' : '#c8ccd4';
    ctx.beginPath(); ctx.arc(0, -15, 9.5, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-9.5, -16, 19, 3);
    if (enemy) {
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-8, -19); ctx.quadraticCurveTo(-16, -24, -15, -31); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -19); ctx.quadraticCurveTo(16, -24, 15, -31); ctx.stroke();
    } else {
      ctx.fillStyle = '#d63c2e';
      ctx.beginPath();
      ctx.moveTo(-2, -24); ctx.quadraticCurveTo(4, -34, 12, -30);
      ctx.quadraticCurveTo(5, -27, 3, -23);
      ctx.closePath(); ctx.fill();
    }
  } else if (unit.cls === 'archer' || unit.cls === 'skirmisher') {
    robe(body);
    head();
    // hood
    ctx.fillStyle = shade(body, -34);
    ctx.beginPath();
    ctx.moveTo(-10, -8); ctx.quadraticCurveTo(-11, -24, 0, -25);
    ctx.quadraticCurveTo(11, -24, 10, -8); ctx.quadraticCurveTo(0, -14, -10, -8);
    ctx.closePath(); ctx.fill();
    if (unit.cls === 'archer') {
      ctx.strokeStyle = '#7a4d20'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(13, -2, 17, -Math.PI * 0.42, Math.PI * 0.42); ctx.stroke();
      ctx.strokeStyle = 'rgba(245,234,214,0.9)'; ctx.lineWidth = 1.3;
      const bx = 13 + 17 * Math.cos(Math.PI * 0.42), by = 17 * Math.sin(Math.PI * 0.42);
      ctx.beginPath(); ctx.moveTo(bx, -2 - by); ctx.lineTo(bx, -2 + by); ctx.stroke();
      ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(2, -2); ctx.lineTo(22, -2); ctx.stroke();
    } else {
      ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(9, 4); ctx.lineTo(19, -6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, 6); ctx.lineTo(-18, -2); ctx.stroke();
    }
  } else if (unit.cls === 'mage' || unit.cls === 'hexer') {
    robe(body);
    // staff with orb
    ctx.strokeStyle = '#6d4a22'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(14, 20); ctx.lineTo(17, -20); ctx.stroke();
    const glow = 0.75 + Math.sin(time / 320) * 0.25;
    ctx.fillStyle = enemy ? `rgba(255,110,90,${glow})` : `rgba(150,220,255,${glow})`;
    ctx.beginPath(); ctx.arc(17.5, -24, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a2812'; ctx.lineWidth = 1.4; ctx.stroke();
    head();
    // pointed hat
    ctx.fillStyle = shade(body, -30);
    ctx.beginPath();
    ctx.moveTo(-12, -17); ctx.lineTo(2, -38); ctx.lineTo(9, -17);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -17, 13, 3.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(2, -38, 2.6, 0, Math.PI * 2); ctx.fill();
  } else { // healer / acolyte
    robe(enemy ? shade(body, -10) : '#f3ead8');
    ctx.fillStyle = body;
    ctx.fillRect(-3, -2, 6, 16);
    ctx.fillRect(-8, 3, 16, 6);
    head();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, -16, 9, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(0, -25, 3, 0, Math.PI * 2); ctx.fill();
  }

  if (unit.boss) {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(-9, -30); ctx.lineTo(-9, -38); ctx.lineTo(-4, -33); ctx.lineTo(0, -40);
    ctx.lineTo(4, -33); ctx.lineTo(9, -38); ctx.lineTo(9, -30);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5410'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((n >> 16) + amt), g = clamp(((n >> 8) & 0xff) + amt), b = clamp((n & 0xff) + amt);
  return `rgb(${r},${g},${b})`;
}

function drawUnitOnBoard(ctx, state, unit, time) {
  const ux = unit.px !== null ? unit.px : unit.x;
  const uy = unit.py !== null ? unit.py : unit.y;
  const { cx, cy } = tileCenter(ux, uy);
  const done = unit.side === 'player' && unit.acted && state.phase === 'player';
  ctx.save();
  if (done) ctx.globalAlpha = 0.55;
  drawUnitFigure(ctx, unit, cx, cy + 2, 1, time);
  ctx.restore();

  // name pill
  ctx.font = 'bold 11px Verdana, sans-serif';
  const label = unit.name;
  const w = ctx.measureText(label).width + 10;
  roundRect(ctx, cx - w / 2, cy - TILE / 2 + 3, w, 15, 7);
  ctx.fillStyle = unit.side === 'player' ? 'rgba(16,60,56,0.85)' : 'rgba(80,22,16,0.85)';
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy - TILE / 2 + 14);

  // HP bar
  const bw = 52, bx = cx - bw / 2, by = cy + TILE / 2 - 13;
  ctx.fillStyle = 'rgba(10,8,6,0.75)';
  roundRect(ctx, bx - 1, by - 1, bw + 2, 10, 4); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#58c14e' : frac > 0.25 ? '#e8b13c' : '#e04a3a';
  if (frac > 0) { roundRect(ctx, bx, by, bw * frac, 8, 3); ctx.fill(); }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 9px Verdana, sans-serif';
  ctx.fillText(`${unit.hp}/${unit.maxHp}`, cx, by + 7.5);

  // cooldown / ready pip
  const pipX = cx + TILE / 2 - 11, pipY = cy - TILE / 2 + 11;
  ctx.beginPath(); ctx.arc(pipX, pipY, 8, 0, Math.PI * 2);
  ctx.fillStyle = unit.cd > 0 ? 'rgba(60,40,90,0.92)' : 'rgba(150,100,20,0.92)';
  ctx.fill();
  ctx.strokeStyle = unit.cd > 0 ? '#9a7fd0' : GOLD; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px Verdana, sans-serif';
  ctx.fillText(unit.cd > 0 ? String(unit.cd) : '★', pipX, pipY + 3.5);

  if (unit.stunned) {
    ctx.fillStyle = '#ffe27a';
    ctx.font = 'bold 14px Verdana, sans-serif';
    for (let i = 0; i < 3; i++) {
      const a = time / 400 + (i * Math.PI * 2) / 3;
      ctx.fillText('✦', cx + Math.cos(a) * 17, cy - 26 + Math.sin(a) * 5);
    }
  }
  if (done) {
    ctx.strokeStyle = '#bff3ec'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy + 14); ctx.lineTo(cx - 11, cy + 20); ctx.lineTo(cx - 2, cy + 8);
    ctx.stroke();
  }
}

// ---------- overlays on the board ----------
function drawHighlights(ctx, state, time) {
  const sel = unitById(state, state.selectedId);
  if (!sel || !sel.alive || state.phase !== 'player') return;
  if (sel.acted) { // viewing a spent unit: ring only, no stale ranges
    const c = tileCenter(sel.x, sel.y);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    roundRect(ctx, c.cx - TILE / 2 + 2, c.cy - TILE / 2 + 2, TILE - 4, TILE - 4, 9);
    ctx.stroke();
    return;
  }
  const pulse = 0.32 + Math.sin(time / 260) * 0.08;

  if (state.mode === 'move' && !sel.moved) {
    for (const node of reachableTiles(state, sel).values()) {
      if (node.x === sel.x && node.y === sel.y) continue;
      const px = BOARD_X + node.x * TILE, py = BOARD_Y + node.y * TILE;
      ctx.fillStyle = `rgba(63,208,201,${pulse})`;
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(160,245,238,0.8)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7);
    }
    // path preview to the hovered destination
    if (state.hover) {
      const node = reachableTiles(state, sel).get(key(state.hover.x, state.hover.y));
      if (node && node.path.length > 1) {
        ctx.fillStyle = '#eafffb';
        for (const step of node.path.slice(1)) {
          const { cx, cy } = tileCenter(step.x, step.y);
          ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  // Attack range: full overlay after moving, corner marks while choosing a move.
  const attackTiles = attackTilesFrom(state, sel, sel.x, sel.y);
  for (const t of attackTiles) {
    const px = BOARD_X + t.x * TILE, py = BOARD_Y + t.y * TILE;
    const foe = unitAt(state, t.x, t.y);
    const isTarget = foe && foe.side === 'enemy';
    if (state.mode === 'attack') {
      ctx.fillStyle = isTarget ? 'rgba(255,80,60,0.42)' : 'rgba(255,80,60,0.16)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = isTarget ? '#ffb3a7' : 'rgba(255,140,120,0.65)';
      ctx.lineWidth = isTarget ? 2.6 : 1.6;
      ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7);
    } else if (state.mode === 'move') {
      ctx.strokeStyle = isTarget ? 'rgba(255,120,100,0.95)' : 'rgba(255,120,100,0.45)';
      ctx.lineWidth = 2.4;
      const c = 13;
      ctx.beginPath();
      ctx.moveTo(px + 3, py + 3 + c); ctx.lineTo(px + 3, py + 3); ctx.lineTo(px + 3 + c, py + 3);
      ctx.moveTo(px + TILE - 3 - c, py + 3); ctx.lineTo(px + TILE - 3, py + 3); ctx.lineTo(px + TILE - 3, py + 3 + c);
      ctx.moveTo(px + TILE - 3, py + TILE - 3 - c); ctx.lineTo(px + TILE - 3, py + TILE - 3); ctx.lineTo(px + TILE - 3 - c, py + TILE - 3);
      ctx.moveTo(px + 3 + c, py + TILE - 3); ctx.lineTo(px + 3, py + TILE - 3); ctx.lineTo(px + 3, py + TILE - 3 - c);
      ctx.stroke();
    }
  }

  if (state.mode === 'ability') {
    for (const t of abilityTargets(state, sel)) {
      const px = BOARD_X + t.x * TILE, py = BOARD_Y + t.y * TILE;
      ctx.fillStyle = 'rgba(167,110,255,0.34)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#d3b3ff'; ctx.lineWidth = 2.2;
      ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7);
    }
    if (sel.ability === 'fireball' && state.hover) {
      for (const v of fireballVictims(state, sel, state.hover)) {
        const { cx, cy } = tileCenter(v.x, v.y);
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  // selected ring
  const { cx, cy } = tileCenter(sel.x, sel.y);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3.4;
  roundRect(ctx, cx - TILE / 2 + 2, cy - TILE / 2 + 2, TILE - 4, TILE - 4, 9);
  ctx.stroke();
}

function drawFloaters(ctx, state) {
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const { cx, cy } = tileCenter(f.x, f.y);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
    ctx.font = 'bold 24px Georgia, serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20,10,4,0.85)';
    const yy = cy - 26 - f.t * 42;
    ctx.strokeText(f.text, cx, yy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, cx, yy);
    ctx.restore();
  }
  for (const p of state.particles) {
    const { cx, cy } = tileCenter(p.x, p.y);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(cx + p.vx * p.t * 60, cy + p.vy * p.t * 60 + p.t * p.t * 90, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ---------- panel ----------
function drawTurnOrder(ctx, state) {
  const x0 = PANEL_X + 16, y0 = 118;
  ctx.fillStyle = MUTED;
  ctx.font = 'bold 12px Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TURN ORDER — your squad acts, then the raiders', x0, y0);
  const units = [...living(state, 'player'), ...living(state, 'enemy')];
  units.forEach((u, i) => {
    const cx = x0 + 24 + i * 46, cy = y0 + 30;
    ctx.save();
    if (u.acted && state.phase !== 'title') ctx.globalAlpha = 0.45;
    ctx.beginPath(); ctx.arc(cx, cy, 19, 0, Math.PI * 2);
    ctx.fillStyle = u.side === 'player' ? '#14423e' : '#4d1a12';
    ctx.fill();
    ctx.lineWidth = state.selectedId === u.id ? 3.4 : 2;
    ctx.strokeStyle = state.selectedId === u.id ? GOLD : u.side === 'player' ? TEAL : RED;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = 'bold 12.5px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(CLASSES[u.cls].title.slice(0, 2), cx, cy + 1);
    ctx.font = '10px Verdana, sans-serif';
    ctx.fillStyle = MUTED;
    ctx.fillText(`${u.hp}`, cx, cy + 13);
    ctx.restore();
    if (i === living(state, 'player').length - 1 && living(state, 'enemy').length) {
      ctx.fillStyle = MUTED;
      ctx.font = 'bold 14px Georgia, serif';
      ctx.fillText('›', cx + 23, cy + 5);
    }
  });
}

function previewFor(state) {
  const sel = unitById(state, state.selectedId);
  if (!sel || sel.side !== 'player' || !state.hover || state.phase !== 'player') return null;
  const target = unitAt(state, state.hover.x, state.hover.y);
  if (state.mode === 'ability') {
    const valid = abilityTargets(state, sel).some((t) => t.x === state.hover.x && t.y === state.hover.y);
    if (!valid) return null;
    if (sel.ability === 'mend' && target) {
      return { title: `${sel.abilityName} → ${target.name}`,
        lines: [`Restore ${Math.min(13, target.maxHp - target.hp)} HP (${target.hp} → ${Math.min(target.maxHp, target.hp + 13)})`] };
    }
    if (sel.ability === 'fireball') {
      const victims = fireballVictims(state, sel, state.hover);
      return { title: `${sel.abilityName} → splash zone`,
        lines: victims.length
          ? victims.map((v) => `${v.name}: 9 damage${v.hp <= 9 ? ' — lethal!' : ''} (95% hit)`)
          : ['No raiders in the blast. Pick another tile.'] };
    }
    if (target && target.side === 'enemy') {
      const opts = sel.ability === 'slam' ? { bonus: 5, stun: true }
        : { bonus: 4, ignoreDef: true, ignoreCover: true };
      const p = damagePreview(state, sel, target, opts);
      return { title: `${sel.abilityName} → ${target.name}`, preview: p, target,
        extra: sel.ability === 'slam' ? 'Stuns the target for its next phase.' : 'Ignores armour and forest cover.' };
    }
    return null;
  }
  if (target && target.side === 'enemy' && (state.mode === 'attack' || state.mode === 'move')) {
    const from = sel;
    const p = damagePreview(state, sel, target, { from });
    const inReach = attackTilesFrom(state, sel, sel.x, sel.y)
      .some((t) => t.x === target.x && t.y === target.y);
    return { title: `${sel.name} attacks ${target.name}`, preview: p, target,
      extra: inReach ? null : 'Out of range from here — move closer first.' };
  }
  return null;
}

function drawPanel(ctx, state) {
  roundRect(ctx, PANEL_X, BOARD_Y, PANEL_W, ROWS * TILE, 14);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.stroke();

  drawTurnOrder(ctx, state);

  const sel = unitById(state, state.selectedId);
  const hoverUnit = state.hover ? unitAt(state, state.hover.x, state.hover.y) : null;
  const focus = sel || hoverUnit;
  const x0 = PANEL_X + 16;
  let y = 196;
  ctx.strokeStyle = 'rgba(138,106,59,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x0, y - 14); ctx.lineTo(PANEL_X + PANEL_W - 16, y - 14); ctx.stroke();

  if (focus) {
    drawUnitFigure(ctx, focus, x0 + 34, y + 34, 1.05, 0);
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = 'bold 23px Georgia, serif';
    ctx.fillText(focus.name, x0 + 78, y + 16);
    ctx.font = '14px Verdana, sans-serif';
    ctx.fillStyle = focus.side === 'player' ? TEAL : RED;
    ctx.fillText(`${CLASSES[focus.cls].title}${focus.boss ? ' · Warlord' : ''} · ${focus.side === 'player' ? 'Your squad' : 'Raider'}`,
      x0 + 78, y + 38);
    // HP bar
    const bw = 300;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, x0 + 78, y + 46, bw, 14, 6); ctx.fill();
    const frac = Math.max(0, focus.hp / focus.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#58c14e' : frac > 0.25 ? '#e8b13c' : '#e04a3a';
    if (frac > 0) { roundRect(ctx, x0 + 78, y + 46, bw * frac, 14, 6); ctx.fill(); }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px Verdana, sans-serif';
    ctx.fillText(`HP ${focus.hp} / ${focus.maxHp}`, x0 + 86, y + 57);
    // stat chips
    const stats = [
      ['MOVE', focus.move], ['RANGE', focus.rangeMin === focus.rangeMax ? focus.rangeMin : `${focus.rangeMin}-${focus.rangeMax}`],
      ['ATK', focus.atk], ['DEF', focus.def],
    ];
    stats.forEach(([label, value], i) => {
      const sx = x0 + i * 112;
      roundRect(ctx, sx, y + 72, 104, 40, 8);
      ctx.fillStyle = '#33241a'; ctx.fill();
      ctx.strokeStyle = 'rgba(138,106,59,0.7)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = MUTED;
      ctx.font = 'bold 10px Verdana, sans-serif';
      ctx.fillText(label, sx + 10, y + 88);
      ctx.fillStyle = INK;
      ctx.font = 'bold 19px Georgia, serif';
      ctx.fillText(String(value), sx + 10, y + 108);
    });
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText(`★ ${focus.abilityName}${focus.cd > 0 ? ` — ready in ${focus.cd} turn${focus.cd > 1 ? 's' : ''}` : ' — ready'}`,
      x0, y + 134);
    ctx.fillStyle = MUTED;
    ctx.font = '13px Verdana, sans-serif';
    y = drawWrapped(ctx, CLASSES[focus.cls].abilityDesc, x0, y + 154, PANEL_W - 32, 17, 2);
    if (state.hover) {
      const t = terrainAt(state, state.hover.x, state.hover.y);
      ctx.fillStyle = '#a8c686';
      ctx.font = 'italic 12.5px Verdana, sans-serif';
      ctx.fillText(`Tile: ${t.name} — ${t.note}`, x0, y + 4);
      y += 22;
    }
  } else {
    ctx.fillStyle = INK;
    ctx.font = 'bold 19px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(state.phase === 'enemy' ? 'Raiders are moving…' : 'Select a unit', x0, y + 10);
    ctx.fillStyle = MUTED;
    ctx.font = '13.5px Verdana, sans-serif';
    y = drawWrapped(ctx,
      'Click Bram, Wren, Sable or Odile (or press Tab). Teal tiles are move range, red corners are attack range. Hover a raider to preview damage before you commit.',
      x0, y + 36, PANEL_W - 32, 19, 4);
  }

  // damage preview box
  const pv = previewFor(state);
  let logY = 464;
  if (pv) {
    const boxY = 352;
    roundRect(ctx, x0, boxY, PANEL_W - 32, 94, 10);
    ctx.fillStyle = '#3d1f14';
    ctx.fill();
    ctx.strokeStyle = '#c96a3b'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = '#ffd9a8';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(pv.title, x0 + 14, boxY + 24);
    ctx.font = '14px Verdana, sans-serif';
    ctx.fillStyle = INK;
    if (pv.preview) {
      const p = pv.preview;
      ctx.fillText(`Damage ${p.dmg} · Hit ${p.hit}%${p.lethal ? ' · LETHAL' : ''}` +
        ` · ${pv.target.name} HP ${pv.target.hp} → ${Math.max(0, pv.target.hp - p.dmg)}`,
        x0 + 14, boxY + 48);
      ctx.fillStyle = MUTED;
      ctx.fillText(p.counter
        ? `Counterattack: ${p.counter.dmg} damage · ${p.counter.hit}% hit`
        : 'No counterattack (out of their range, stunned, or lethal).',
        x0 + 14, boxY + 70);
    } else if (pv.lines) {
      pv.lines.slice(0, 2).forEach((line, i) => ctx.fillText(line, x0 + 14, boxY + 48 + i * 21));
    }
    if (pv.extra) {
      ctx.fillStyle = '#a8c686';
      ctx.font = 'italic 12.5px Verdana, sans-serif';
      ctx.fillText(pv.extra, x0 + 14, boxY + 84 - 0);
    }
  }

  // battle log
  ctx.fillStyle = MUTED;
  ctx.font = 'bold 11px Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('BATTLE LOG', x0, logY);
  ctx.font = '13px Verdana, sans-serif';
  const lines = [];
  for (const entry of state.log.slice(-6)) lines.push(...wrapText(ctx, entry, PANEL_W - 32));
  lines.slice(-4).forEach((line, i) => {
    ctx.fillStyle = i === Math.min(3, lines.length - 1) ? INK : MUTED;
    ctx.fillText(line, x0, logY + 20 + i * 18);
  });
}

// ---------- header / footer ----------
function drawHeader(ctx, state) {
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('⚑ EMBER BANNER', 28, 48);
  ctx.fillStyle = MUTED;
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText(battleDef(state).name, 30, 74);

  const phaseText = state.phase === 'player' ? 'YOUR PHASE'
    : state.phase === 'enemy' ? 'RAIDER PHASE'
    : state.phase === 'victory' ? 'VICTORY'
    : state.phase === 'defeat' ? 'DEFEAT' : 'BRIEFING';
  roundRect(ctx, 470, 20, 300, 54, 12);
  ctx.fillStyle = state.phase === 'enemy' ? '#4d1a12' : '#173d38';
  ctx.fill();
  ctx.strokeStyle = state.phase === 'enemy' ? RED : TEAL;
  ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText(`Turn ${state.turn} · ${phaseText}`, 620, 46);
  ctx.font = '12.5px Verdana, sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(`Raiders left: ${living(state, 'enemy').length} · Squad standing: ${living(state, 'player').length}/4`, 620, 66);
}

function drawFooter(ctx, state) {
  const y = 700;
  roundRect(ctx, 28, y, W - 56, 76, 12);
  ctx.fillStyle = 'rgba(36,26,18,0.92)';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.6; ctx.stroke();
  const legend = [
    ['#4d7038', 'Forest: cover −20% hit'],
    ['#a98f57', 'Hill: +range, +damage'],
    ['#2e6f9e', 'River: impassable'],
    ['#c2a06b', 'Road: open ground'],
    ['rgba(63,208,201,0.6)', 'Move range'],
    ['rgba(255,80,60,0.55)', 'Attack range'],
  ];
  ctx.textAlign = 'left';
  legend.forEach(([color, label], i) => {
    const x = 48 + i * 205;
    ctx.fillStyle = color;
    roundRect(ctx, x, y + 14, 22, 22, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '12.5px Verdana, sans-serif';
    ctx.fillText(label, x + 29, y + 29);
  });
  ctx.fillStyle = MUTED;
  ctx.font = '13px Verdana, sans-serif';
  ctx.fillText('Click unit → teal tile to move → red raider to attack · Q ability · W wait · U undo · E end turn · Tab next unit · Arrows + Enter · H help · M mute',
    48, y + 60);
}

// ---------- overlays ----------
function overlayPanel(ctx, title, titleColor) {
  ctx.fillStyle = 'rgba(12,8,5,0.72)';
  ctx.fillRect(0, 0, W, H);
  roundRect(ctx, 190, 56, 900, 688, 20);
  const grad = ctx.createLinearGradient(0, 56, 0, 744);
  grad.addColorStop(0, '#33241a');
  grad.addColorStop(1, '#211710');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = titleColor;
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText(title, W / 2, 128);
}

function drawTitle(ctx, state) {
  overlayPanel(ctx, '⚑ EMBER BANNER', GOLD);
  ctx.fillStyle = MUTED;
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('A turn-based tactics campaign in three battles', W / 2, 160);
  ctx.fillStyle = INK;
  ctx.font = '16px Verdana, sans-serif';
  ctx.textAlign = 'center';
  drawWrapped(ctx, battleDef(state).briefing, W / 2, 196, 680, 23, 2);
  ctx.textAlign = 'left';

  // squad cards
  living(state, 'player').forEach((u, i) => {
    const x = 238 + i * 206, y = 248;
    roundRect(ctx, x, y, 192, 196, 14);
    ctx.fillStyle = '#2a1d13'; ctx.fill();
    ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.8; ctx.stroke();
    drawUnitFigure(ctx, u, x + 96, y + 58, 1.15, 0);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(u.name, x + 96, y + 112);
    ctx.fillStyle = TEAL;
    ctx.font = '13px Verdana, sans-serif';
    ctx.fillText(`${CLASSES[u.cls].title} · HP ${u.maxHp} · Move ${u.move}`, x + 96, y + 133);
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 13.5px Georgia, serif';
    ctx.fillText(`★ ${u.abilityName}`, x + 96, y + 155);
    ctx.fillStyle = MUTED;
    ctx.font = '11.5px Verdana, sans-serif';
    const lines = wrapText(ctx, CLASSES[u.cls].desc, 172).slice(0, 2);
    lines.forEach((line, j) => ctx.fillText(line, x + 96, y + 174 + j * 15));
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '15.5px Verdana, sans-serif';
  const tips = [
    'Each turn: move every unit, then attack or use its ★ ability. Hover a raider for a damage preview.',
    'Forest gives cover, hills extend range, the river blocks all but the bridge. Watch counterattacks!',
    'Win a battle and the squad marches on, partly healed. Clear all three for the best rank.',
  ];
  tips.forEach((tip, i) => ctx.fillText(tip, W / 2, 492 + i * 27));
  ctx.fillStyle = MUTED;
  ctx.font = '13px Verdana, sans-serif';
  ctx.fillText(`Enemy force: ${living(state, 'enemy').map((u) => `${u.name} (${CLASSES[u.cls].title})`).join(' · ')}`, W / 2, 578);
}

function drawEndScreen(ctx, state) {
  const victory = state.phase === 'victory';
  const last = state.battle >= 2;
  overlayPanel(ctx, victory ? (last ? '⚑ THE BANNER FLIES AGAIN' : '⚑ VICTORY') : 'THE BANNER FALLS',
    victory ? GOLD : RED);
  ctx.fillStyle = MUTED;
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText(victory
    ? (last ? 'Bannerfall Keep is retaken. The campaign is yours.' : `${battleDef(state).name} is won. The squad marches on, partly healed.`)
    : `${battleDef(state).name} is lost — but the banner can be raised again.`, W / 2, 166);

  // rank medallion
  const cx = W / 2, cy = 262;
  ctx.beginPath(); ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.fillStyle = victory ? '#8a5a16' : '#4d1a12';
  ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 50, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(245,234,214,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText(rankFor(state), cx, cy + 23);
  ctx.font = 'bold 12px Verdana, sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('RANK', cx, cy + 86);

  const rows = [
    ['Turns taken', state.stats.turnsTotal],
    ['Damage dealt', state.stats.damage],
    ['HP mended', state.stats.healed],
    ['Raiders defeated', state.stats.kills],
    ['Squad members lost', state.stats.lost],
    ['Battles cleared', victory ? state.battle + 1 : state.battle],
  ];
  rows.forEach(([label, value], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 300 + col * 240, y = 366 + row * 82;
    roundRect(ctx, x, y, 220, 72, 12);
    ctx.fillStyle = '#2a1d13'; ctx.fill();
    ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = 'bold 32px Georgia, serif';
    ctx.fillText(String(value), x + 110, y + 38);
    ctx.fillStyle = MUTED;
    ctx.font = '12.5px Verdana, sans-serif';
    ctx.fillText(label, x + 110, y + 60);
  });

  // survivors line-up
  state.units.filter((u) => u.side === 'player').forEach((u, i) => {
    const x = W / 2 - 180 + i * 120;
    ctx.save();
    if (!u.alive) ctx.globalAlpha = 0.3;
    drawUnitFigure(ctx, u, x, 548, 0.9, 0);
    ctx.restore();
    ctx.fillStyle = u.alive ? INK : MUTED;
    ctx.font = 'bold 13px Verdana, sans-serif';
    ctx.fillText(u.alive ? `${u.name} ${u.hp} HP` : `${u.name} fell`, x, 586);
  });
}

function drawHelp(ctx) {
  overlayPanel(ctx, 'How to play', GOLD);
  const lines = [
    ['Goal', 'Rout every raider on the map. Clear three battles in a row; the squad carries its wounds (partly healed) into the next.'],
    ['Your phase', 'Click a unit (or Tab through them). Teal tiles show where it can move — forest and hills cost 2, the river is impassable. After moving, red tiles show attack range; click a raider to strike.'],
    ['Preview', 'Hover any raider before committing: the panel shows damage, hit chance, whether it is lethal, and the counterattack you would take.'],
    ['Abilities (Q)', 'Each unit has a ★ ability on a cooldown: Shield Slam stuns, Piercing Shot ignores armour and cover, Fireball splashes a cluster, Mend heals 13 HP.'],
    ['Terrain', 'Forest: −20% to be hit, −2 damage taken. Hill: +10% hit, +2 damage, +1 max range for ranged units. Archers cannot shoot adjacent foes — keep Bram in front of Wren.'],
    ['Keys', 'Q ability · W wait · U undo move · E end turn · Tab next unit · Arrow keys + Enter to command by keyboard · Esc deselect · M mute · R restart.'],
  ];
  let y = 196;
  ctx.textAlign = 'left';
  for (const [head, body] of lines) {
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 18px Georgia, serif';
    ctx.fillText(head, 280, y);
    ctx.fillStyle = INK;
    ctx.font = '14.5px Verdana, sans-serif';
    y = drawWrapped(ctx, body, 280, y + 24, 720, 20, 3) + 18;
  }
}

// ---------- master draw ----------
export function draw(ctx, state, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#2b1d12');
  grad.addColorStop(1, '#191008');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  drawHeader(ctx, state);

  // board frame + terrain
  roundRect(ctx, BOARD_X - 6, BOARD_Y - 6, COLS * TILE + 12, ROWS * TILE + 12, 14);
  ctx.fillStyle = '#17100a';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.save();
  roundRect(ctx, BOARD_X, BOARD_Y, COLS * TILE, ROWS * TILE, 8);
  ctx.clip();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, state, x, y, time);
  drawHighlights(ctx, state, time);
  const sorted = [...living(state)].sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnitOnBoard(ctx, state, u, time);
  // keyboard cursor
  if (state.phase === 'player' && state.cursorVisible) {
    const px = BOARD_X + state.cursor.x * TILE, py = BOARD_Y + state.cursor.y * TILE;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
    ctx.setLineDash([]);
  }
  if (state.hover && state.phase === 'player') {
    const px = BOARD_X + state.hover.x * TILE, py = BOARD_Y + state.hover.y * TILE;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
  }
  drawFloaters(ctx, state);
  ctx.restore();

  drawPanel(ctx, state);
  drawFooter(ctx, state);

  // phase banner
  if (state.banner && time < state.bannerUntil) {
    const remain = (state.bannerUntil - time) / 1300;
    ctx.save();
    ctx.globalAlpha = Math.min(1, remain * 2.4);
    ctx.fillStyle = 'rgba(16,10,6,0.82)';
    ctx.fillRect(0, 352, W, 92);
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 46px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.banner, W / 2, 412);
    ctx.restore();
  }

  if (state.help) drawHelp(ctx);
  else if (state.phase === 'title') drawTitle(ctx, state);
  else if (state.phase === 'victory' || state.phase === 'defeat') drawEndScreen(ctx, state);

  drawButtons(ctx, state, layoutButtons(state));
}
