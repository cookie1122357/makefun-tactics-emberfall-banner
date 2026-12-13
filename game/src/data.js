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
    ability: { name: 'Shield Bash', cd: 3, kind: 'stun', desc: 'Adjacent foe: 70% damage, loses next activation.' },
  },
  scout: {
    label: 'Scout', hp: 22, atk: 9, def: 3, move: 6, minR: 1, maxR: 1, spd: 9,
    ability: { name: 'Venom Edge', cd: 3, kind: 'poison', desc: 'Adjacent foe: poisoned — 4 damage, twice.' },
  },
  archer: {
    label: 'Archer', hp: 20, atk: 10, def: 2, move: 5, minR: 2, maxR: 3, spd: 7,
    ability: { name: 'Arrow Volley', cd: 4, kind: 'volley', desc: '3x3 area at range 2-3: 60% damage to all foes.' },
  },
  mage: {
    label: 'Mage', hp: 18, atk: 13, def: 1, move: 4, minR: 2, maxR: 3, spd: 6,
    ability: { name: 'Ember Nova', cd: 4, kind: 'nova', desc: 'Foe at range 2-3: full damage, half beside it.' },
  },
  cleric: {
    label: 'Cleric', hp: 20, atk: 7, def: 3, move: 5, minR: 1, maxR: 2, spd: 8,
    ability: { name: 'Mend', cd: 2, kind: 'heal', desc: 'Restore 12 HP to an ally within range 3.' },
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
// Each carries named equipment whose bonus is folded into their stats by
// the engine (weapon / armour / trinket), shown on the company screen.
export const HEROES = [
  { name: 'Bryn', cls: 'knight', hue: '#e8b64c', title: 'the Wall of Millbrook',
    gear: { weapon: 'Oathkeeper Blade', armour: 'Gilded Tower Shield', trinket: 'Banner Charm', bonus: { def: 1 }, bonusText: '+1 DEF' } },
  { name: 'Sable', cls: 'scout', hue: '#57c7a3', title: 'the Quiet Knife',
    gear: { weapon: 'Twin Venom Fangs', armour: 'Mossweave Cloak', trinket: 'Swiftstep Boots', bonus: { spd: 1 }, bonusText: '+1 SPD' } },
  { name: 'Wren', cls: 'archer', hue: '#7fb069', title: 'the Ford’s Eye',
    gear: { weapon: 'Yew Longbow', armour: 'Pine-Leather Vest', trinket: 'Hawkfeather Quiver', bonus: { atk: 1 }, bonusText: '+1 ATK' } },
  { name: 'Odo', cls: 'mage', hue: '#9b7ede', title: 'the Ember Sage',
    gear: { weapon: 'Emberheart Staff', armour: 'Starstitched Robe', trinket: 'Cinder Lens', bonus: { atk: 1 }, bonusText: '+1 ATK' } },
  { name: 'Mira', cls: 'cleric', hue: '#f2e6c9', title: 'the Dawn Mender',
    gear: { weapon: 'Dawnspire Mace', armour: 'Pilgrim’s Mantle', trinket: 'Sunwell Phial', bonus: { hp: 3 }, bonusText: '+3 HP' } },
];

// Skill trees: three tiers per class, unlocked at levels 2 / 3 / 5. The
// effects are the real level-up growth the engine applies (ATK each level,
// DEF on even levels, SPD every third), named per class so progression
// reads as a build, not a number. Shown on the company screen (G) and as
// mini-nodes in the battle panel.
export const SKILL_TREES = {
  knight: [
    { lv: 2, name: 'Bulwark Stance', desc: '+1 ATK · +1 DEF' },
    { lv: 3, name: 'Banner Charge', desc: '+1 ATK · +1 SPD' },
    { lv: 5, name: 'Unbroken Wall', desc: '+1 ATK · +1 DEF' },
  ],
  scout: [
    { lv: 2, name: 'Shadowstep', desc: '+1 ATK · +1 DEF' },
    { lv: 3, name: 'Venom Mastery', desc: '+1 ATK · +1 SPD' },
    { lv: 5, name: 'Ghost of the Ford', desc: '+1 ATK · +1 DEF' },
  ],
  archer: [
    { lv: 2, name: 'Keen Sight', desc: '+1 ATK · +1 DEF' },
    { lv: 3, name: 'Wind Reader', desc: '+1 ATK · +1 SPD' },
    { lv: 5, name: 'Skyfall Volley', desc: '+1 ATK · +1 DEF' },
  ],
  mage: [
    { lv: 2, name: 'Kindled Mind', desc: '+1 ATK · +1 DEF' },
    { lv: 3, name: 'Ember Flow', desc: '+1 ATK · +1 SPD' },
    { lv: 5, name: 'Living Conflagration', desc: '+1 ATK · +1 DEF' },
  ],
  cleric: [
    { lv: 2, name: 'Gentle Dawn', desc: '+1 ATK · +1 DEF' },
    { lv: 3, name: 'Swift Mercy', desc: '+1 ATK · +1 SPD' },
    { lv: 5, name: 'Saint of the Banner', desc: '+1 ATK · +1 DEF' },
  ],
};

// Three battles, dawn to night. `grid` rows use the TERRAIN alphabet;
// `spawn` places heroes left-to-right in HEROES order; `foes` lists the
// enemy force with optional stat tweaks for bosses and veterans.
export const MAPS = [
  {
    name: 'I · Millbrook Ford',
    objective: 'Rout the raiders holding the ford',
    sky: ['#f7c873', '#e88ca0', '#5b4a7a'],
    ground: ['#79b84a', '#67a63e', '#579636'], accent: '#ffd75e', mood: 'Dawn · river mist',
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
    ground: ['#4f9a72', '#3f8763', '#337354'], accent: '#ffb3d9', mood: 'Dusk · shrine glow',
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
    ground: ['#4a5f8f', '#3e5280', '#334670'], accent: '#ff9a3c', mood: 'Night · torchlight',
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
