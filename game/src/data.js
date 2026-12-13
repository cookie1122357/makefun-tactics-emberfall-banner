// Emberfall Banner — static game data: classes, terrain, the three maps of
// the campaign, and the rosters that fight on them. Everything original:
// names, places and numbers were invented for this game.

export const COLS = 12;
export const ROWS = 9;

// Terrain table. `cost` is movement points to enter (Infinity = impassable),
// `def` is subtracted from incoming damage, `avo` lowers the attacker's hit
// chance, `heal` restores HP at the start of the unit's activation.
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, def: 0, avo: 0 },
  R: { name: 'Old Road', cost: 1, def: 0, avo: 0 },
  F: { name: 'Pinewood', cost: 2, def: 2, avo: 15 },
  H: { name: 'High Ground', cost: 2, def: 1, avo: 10, rangeBonus: 1 },
  W: { name: 'River', cost: Infinity, def: 0, avo: 0 },
  B: { name: 'Stone Bridge', cost: 1, def: 0, avo: 0 },
  M: { name: 'Crag', cost: Infinity, def: 0, avo: 0 },
  T: { name: 'Watch Fort', cost: 1, def: 3, avo: 20, heal: 4 },
  S: { name: 'Shrine Steps', cost: 1, def: 1, avo: 10, heal: 3 },
};

// Five player classes and their enemy mirrors. Range is Manhattan distance;
// archers and mages cannot strike adjacent foes (minR 2), which makes the
// front line matter. Every class carries one signature ability on cooldown.
export const CLASSES = {
  knight: {
    label: 'Knight', hp: 30, atk: 11, def: 6, move: 4, minR: 1, maxR: 1, spd: 5,
    ability: { name: 'Shield Bash', cd: 3, kind: 'stun', desc: 'Strike an adjacent foe: 70% damage and it loses its next activation.' },
  },
  scout: {
    label: 'Scout', hp: 22, atk: 9, def: 3, move: 6, minR: 1, maxR: 1, spd: 9,
    ability: { name: 'Venom Edge', cd: 3, kind: 'poison', desc: 'Strike an adjacent foe and poison it: 4 damage at each activation, twice.' },
  },
  archer: {
    label: 'Archer', hp: 20, atk: 10, def: 2, move: 5, minR: 2, maxR: 3, spd: 7,
    ability: { name: 'Arrow Volley', cd: 4, kind: 'volley', desc: 'Rain arrows on a 3x3 area at range 2-3: 60% damage to every foe inside.' },
  },
  mage: {
    label: 'Mage', hp: 18, atk: 13, def: 1, move: 4, minR: 2, maxR: 3, spd: 6,
    ability: { name: 'Ember Nova', cd: 4, kind: 'nova', desc: 'Detonate a foe at range 2-3: full damage to it, half to foes beside it.' },
  },
  cleric: {
    label: 'Cleric', hp: 20, atk: 7, def: 3, move: 5, minR: 1, maxR: 2, spd: 8,
    ability: { name: 'Mend', cd: 2, kind: 'heal', desc: 'Restore 12 HP to an ally within range 3 (or yourself).' },
  },
  brute: {
    label: 'Brute', hp: 34, atk: 12, def: 5, move: 4, minR: 1, maxR: 1, spd: 4,
    ability: { name: 'Shield Bash', cd: 3, kind: 'stun', desc: 'A stunning blow.' },
  },
  raider: {
    label: 'Raider', hp: 22, atk: 10, def: 3, move: 6, minR: 1, maxR: 1, spd: 8,
    ability: { name: 'Venom Edge', cd: 3, kind: 'poison', desc: 'A poisoned blade.' },
  },
  hexer: {
    label: 'Hexer', hp: 19, atk: 12, def: 1, move: 4, minR: 2, maxR: 3, spd: 6,
    ability: { name: 'Ember Nova', cd: 4, kind: 'nova', desc: 'A bursting hex.' },
  },
  warlord: {
    label: 'Warlord', hp: 40, atk: 14, def: 6, move: 4, minR: 1, maxR: 1, spd: 6, boss: true,
    ability: { name: 'Shield Bash', cd: 3, kind: 'stun', desc: 'A stunning blow.' },
  },
};

// The banner company: five named heroes who carry levels between maps.
export const HEROES = [
  { name: 'Bryn', cls: 'knight', hue: '#e8b64c' },
  { name: 'Sable', cls: 'scout', hue: '#57c7a3' },
  { name: 'Wren', cls: 'archer', hue: '#7fb069' },
  { name: 'Odo', cls: 'mage', hue: '#9b7ede' },
  { name: 'Mira', cls: 'cleric', hue: '#f2e6c9' },
];

// Three battles, dawn to night. `grid` rows use the TERRAIN alphabet;
// `spawn` places heroes left-to-right in HEROES order; `foes` lists the
// enemy force with optional stat tweaks for bosses and veterans.
export const MAPS = [
  {
    name: 'I · Millbrook Ford',
    objective: 'Rout the raiders holding the ford',
    sky: ['#f7c873', '#e88ca0', '#5b4a7a'],
    ground: ['#8fbf6a', '#7cae58', '#6b9c4c'],
    grid: [
      '....FF..H...',
      '.FF.....FF..',
      '....RRR.....',
      '..F.WW.B.F..',
      '....WW.B....',
      '.H..WW.B..F.',
      '....RRR.....',
      '..FF....FF..',
      '.....T......',
    ],
    spawn: [[1, 3], [1, 5], [0, 4], [0, 2], [0, 6]],
    foes: [
      { name: 'Raider', cls: 'raider', x: 9, y: 3 },
      { name: 'Raider', cls: 'raider', x: 9, y: 5 },
      { name: 'Brute', cls: 'brute', x: 10, y: 4 },
      { name: 'Hexer', cls: 'hexer', x: 11, y: 2 },
      { name: 'Archer', cls: 'archer', x: 11, y: 6 },
      { name: 'Raider', cls: 'raider', x: 8, y: 4 },
    ],
  },
  {
    name: 'II · The Sunken Shrine',
    objective: 'Break the hexers\' ring around the shrine',
    sky: ['#e88ca0', '#8a5a8e', '#2e2a55'],
    ground: ['#6fa287', '#5d8f74', '#4c7a63'],
    grid: [
      '..M..FF..M..',
      '.FF..SS..FF.',
      '....SSSS....',
      '.F..S..S..F.',
      '....WWWW....',
      '..H.WB.W..H.',
      '....WWWW....',
      '.FF......FF.',
      '....RRRR....',
    ],
    spawn: [[4, 8], [6, 8], [3, 7], [8, 7], [5, 8]],
    foes: [
      { name: 'Hexer', cls: 'hexer', x: 5, y: 1 },
      { name: 'Hexer', cls: 'hexer', x: 7, y: 1 },
      { name: 'Brute', cls: 'brute', x: 6, y: 2 },
      { name: 'Raider', cls: 'raider', x: 2, y: 3 },
      { name: 'Raider', cls: 'raider', x: 9, y: 3 },
      { name: 'Archer', cls: 'archer', x: 1, y: 1 },
      { name: 'Archer', cls: 'archer', x: 10, y: 1 },
    ],
  },
  {
    name: 'III · Emberfall Keep',
    objective: 'Defeat Warlord Vesskar and take the keep',
    sky: ['#3a3f6e', '#23264a', '#12142e'],
    ground: ['#5a6b8a', '#4c5d7d', '#3f506e'],
    grid: [
      'MM...TT...MM',
      'M....RR....M',
      '...F.RR.F...',
      '.H...RR...H.',
      '.....RR.....',
      '..F..RR..F..',
      '....WWWW....',
      '.FF.WB.W.FF.',
      '....RRRR....',
    ],
    spawn: [[4, 8], [6, 8], [3, 7], [8, 7], [5, 8]],
    foes: [
      { name: 'Vesskar', cls: 'warlord', x: 5, y: 1 },
      { name: 'Brute', cls: 'brute', x: 4, y: 2 },
      { name: 'Hexer', cls: 'hexer', x: 3, y: 1 },
      { name: 'Hexer', cls: 'hexer', x: 8, y: 1 },
      { name: 'Raider', cls: 'raider', x: 2, y: 4 },
      { name: 'Raider', cls: 'raider', x: 9, y: 4 },
      { name: 'Archer', cls: 'archer', x: 5, y: 3 },
    ],
  },
];
