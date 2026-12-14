// Ember Banner — deterministic screenshot states (?shot=start|play|end).
// Each arranges a real battle state so the render shows the actual game:
// the briefing, a mid-battle decision with move/attack ranges and a damage
// preview, and the victory summary. Used for the entry screenshots.

import { startBattle } from './board.js';

function place(state, name, x, y, hp, extra = {}) {
  const u = state.units.find((unit) => unit.name === name);
  if (!u) return null;
  u.x = x; u.y = y;
  if (hp !== undefined) u.hp = hp;
  Object.assign(u, extra);
  return u;
}

export function applyShot(state, kind) {
  state.shot = kind;
  startBattle(state, 0);

  if (kind === 'start') {
    state.phase = 'title';
    state.hover = null;
    return;
  }

  if (kind === 'play') {
    state.phase = 'player';
    state.turn = 3;
    place(state, 'Bram', 4, 3, 29, { acted: true, moved: true, cd: 1 });
    const wren = place(state, 'Wren', 3, 4, 23, { cd: 0 });
    place(state, 'Sable', 2, 5, 17, { cd: 2 });
    place(state, 'Odile', 2, 3, 25, { cd: 0 });
    const ghor = place(state, 'Ghor', 6, 4, 19, { cd: 2 });
    place(state, 'Vex', 7, 2, 14, { cd: 0 });
    place(state, 'Mira Ash', 8, 4, 20, { cd: 3 });
    place(state, 'Pell', 8, 6, 20, { cd: 1 });
    state.selectedId = wren.id;
    state.mode = 'move';
    state.hover = { x: ghor.x, y: ghor.y };
    state.cursor = { x: wren.x, y: wren.y };
    state.stats.damage = 47;
    state.stats.healed = 13;
    state.log = [
      'Turn 2: Sable\'s Fireball scorched Ghor and Vex for 9 each.',
      'Bram Shield-Slammed Ghor — stunned last phase, 11 damage.',
      'Wren to act: teal = move range, red corners = shot range.',
    ];
    return;
  }

  if (kind === 'end') {
    state.turn = 6;
    place(state, 'Bram', 7, 3, 24);
    place(state, 'Wren', 6, 4, 18);
    place(state, 'Sable', 5, 5, 15);
    place(state, 'Odile', 6, 3, 21);
    for (const u of state.units.filter((unit) => unit.side === 'enemy')) {
      u.hp = 0;
      u.alive = false;
    }
    state.phase = 'victory';
    state.selectedId = null;
    state.hover = null;
    state.stats = { damage: 118, healed: 26, kills: 4, lost: 0, turnsTotal: 6 };
    state.log = ['The ford is ours. No one fell.'];
  }
}
