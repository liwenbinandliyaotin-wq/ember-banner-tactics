// Ember Banner — static game data: unit classes, terrain, and the three maps.
// Terrain legend: '.' plain  'R' road  'F' forest (cover)  'H' hill (height)
//                 'W' water (impassable)

export const COLS = 10;
export const ROWS = 8;

export const TERRAIN = {
  '.': { name: 'Plain', cost: 1, cover: 0, note: 'Open ground.' },
  R: { name: 'Road', cost: 1, cover: 0, note: 'Firm footing; no cover.' },
  F: { name: 'Forest', cost: 2, cover: 20, note: 'Cover: attackers suffer -20% hit, -2 damage.' },
  H: { name: 'Hill', cost: 2, cover: 0, note: 'Height: +10% hit, +2 damage, +1 max range for ranged units.' },
  W: { name: 'River', cost: Infinity, cover: 0, note: 'Impassable.' },
};

// ability: key into board.js ability logic. range is [min, max] in tiles.
export const CLASSES = {
  knight: {
    title: 'Knight', hp: 38, move: 4, range: [1, 1], atk: 13, def: 4,
    ability: 'slam', abilityName: 'Shield Slam', cdMax: 3, color: '#f2b04a',
    desc: 'Armoured front line. Shield Slam hits hard and stuns.',
    abilityDesc: 'Melee: +5 damage and the target is stunned for its next phase.',
  },
  archer: {
    title: 'Archer', hp: 24, move: 4, range: [2, 3], atk: 11, def: 1,
    ability: 'pierce', abilityName: 'Piercing Shot', cdMax: 3, color: '#7fd069',
    desc: 'Long reach, fragile up close. Cannot shoot adjacent foes.',
    abilityDesc: 'Range 2-4: +4 damage, ignores armour and forest cover.',
  },
  mage: {
    title: 'Mage', hp: 22, move: 3, range: [1, 2], atk: 14, def: 0,
    ability: 'fireball', abilityName: 'Fireball', cdMax: 4, color: '#c792ff',
    desc: 'Glass cannon. Fireball splashes a whole cluster.',
    abilityDesc: 'Target a tile at range 2-3: 9 damage to every foe on or beside it.',
  },
  healer: {
    title: 'Healer', hp: 26, move: 4, range: [1, 1], atk: 6, def: 2,
    ability: 'mend', abilityName: 'Mend', cdMax: 2, color: '#6fd3e7',
    desc: 'Keeps the banner standing. Mend restores an ally.',
    abilityDesc: 'Ally within 2 tiles (or self): restore 13 HP.',
  },
  brute: {
    title: 'Brute', hp: 32, move: 3, range: [1, 1], atk: 11, def: 3,
    ability: 'slam', abilityName: 'Shield Slam', cdMax: 4, color: '#e4572e',
    desc: 'Horned raider with a maul.',
    abilityDesc: 'Melee: +5 damage and stun.',
  },
  skirmisher: {
    title: 'Skirmisher', hp: 21, move: 5, range: [1, 1], atk: 8, def: 1,
    ability: 'pierce', abilityName: 'Piercing Shot', cdMax: 4, color: '#ef6f6c',
    desc: 'Fast knife-fighter who slips around flanks.',
    abilityDesc: 'A thrown blade that ignores armour and cover.',
  },
  hexer: {
    title: 'Hexer', hp: 19, move: 3, range: [1, 2], atk: 11, def: 0,
    ability: 'fireball', abilityName: 'Fireball', cdMax: 4, color: '#b565d8',
    desc: 'Ash-cult spellcaster.',
    abilityDesc: 'Splashes fire over a cluster.',
  },
  acolyte: {
    title: 'Acolyte', hp: 24, move: 4, range: [1, 1], atk: 6, def: 2,
    ability: 'mend', abilityName: 'Mend', cdMax: 4, color: '#e5989b',
    desc: 'Mends the raiders between strikes.',
    abilityDesc: 'Restore 13 HP to an ally.',
  },
};

export const PLAYER_SQUAD = [
  { cls: 'knight', name: 'Bram' },
  { cls: 'archer', name: 'Wren' },
  { cls: 'mage', name: 'Sable' },
  { cls: 'healer', name: 'Odile' },
];

export const BATTLES = [
  {
    name: 'Battle I — Ember Ford',
    briefing: 'Raiders hold the far bank. Cross the ford, use the forest for cover, and rout all four.',
    rows: [
      '..F....F..',
      '.F..HH....',
      '....HH..F.',
      'RRRRRRRRRR',
      '....WW....',
      '.F..WW..F.',
      '....WW.H..',
      '..F....F..',
    ],
    playerSpawns: [[1, 3], [0, 5], [1, 6], [0, 3]],
    enemies: [
      { cls: 'brute', name: 'Ghor', x: 8, y: 3 },
      { cls: 'skirmisher', name: 'Vex', x: 7, y: 5 },
      { cls: 'hexer', name: 'Mira Ash', x: 9, y: 4 },
      { cls: 'acolyte', name: 'Pell', x: 9, y: 6 },
    ],
  },
  {
    name: 'Battle II — The Ashen Grove',
    briefing: 'Five raiders camp in the grove. Hills extend archer and mage range — take the high ground first.',
    rows: [
      '.FF....FF.',
      'F..H..H..F',
      '..F....F..',
      '...RRRR...',
      '.H.R..R.H.',
      '...RFFR...',
      '..F....F..',
      '.FF.WW.FF.',
    ],
    playerSpawns: [[0, 3], [1, 4], [0, 5], [1, 3]],
    enemies: [
      { cls: 'brute', name: 'Ghor the Younger', x: 8, y: 3, hpBonus: 4 },
      { cls: 'skirmisher', name: 'Vex', x: 7, y: 1 },
      { cls: 'skirmisher', name: 'Slink', x: 7, y: 6 },
      { cls: 'hexer', name: 'Mira Ash', x: 9, y: 4, hpBonus: 3 },
      { cls: 'acolyte', name: 'Pell', x: 9, y: 5, hpBonus: 3 },
    ],
  },
  {
    name: 'Battle III — Bannerfall Keep',
    briefing: 'The warlord Brakka guards the keep road with five of his best. Break them and the banner flies again.',
    rows: [
      'H...WW...H',
      '.F..WW..F.',
      '..F.WW.F..',
      'RRRRRRRRRR',
      '..H....H..',
      '.F..FF..F.',
      '....FF....',
      'H...RR...H',
    ],
    playerSpawns: [[0, 3], [1, 4], [0, 5], [1, 3]],
    enemies: [
      { cls: 'brute', name: 'Warlord Brakka', x: 8, y: 3, hpBonus: 8, boss: true },
      { cls: 'brute', name: 'Odo', x: 7, y: 4, hpBonus: 2 },
      { cls: 'skirmisher', name: 'Vex', x: 7, y: 1 },
      { cls: 'skirmisher', name: 'Slink', x: 7, y: 6 },
      { cls: 'hexer', name: 'Mira Ash', x: 9, y: 5, hpBonus: 2 },
      { cls: 'acolyte', name: 'Pell', x: 9, y: 3, hpBonus: 2 },
    ],
  },
];
