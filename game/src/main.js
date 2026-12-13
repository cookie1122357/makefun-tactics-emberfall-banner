// Emberfall Banner — game orchestration: input (mouse + keyboard), the
// activation loop, animation of moves/strikes/abilities, enemy turns,
// campaign progression across the three maps, and screenshot presets
// (?shot=) that stage real mid-battle states for the dossier renders.
// Enemy intent is previewed honestly: computeIntent() runs the same
// planEnemy() the AI will use, so arrows/labels are its real plan.

import { COLS, ROWS, CLASSES, MAPS } from './data.js';
import {
  makeRng, createBattle, current, reachable, targetsFrom, attack, useAbility,
  beginActivation, advance, planEnemy, unitAt, alive, key, log, dist,
} from './engine.js';
import { draw, BX, BY, TILE, BUTTONS, tileCenter } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const rng = makeRng(params.get('seed') || undefined);

let state = createBattle(0, rng);
const ui = {
  t: 0, mode: 'move', reach: null, targets: null, volleyTiles: null,
  hover: null, cursor: null, inspect: null, forecast: null,
  prompt: '', promptSub: '', buttons: {}, particles: [], floaters: [],
  projectiles: [], banner: null, bannerT: 0, shake: 0, help: false,
  muted: false, busy: false, intent: [], screen: 'campaign', started: false,
};
let movedFrom = null;
let generation = 0; // invalidates pending async turns after a restart

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isPlayerTurn = () => {
  const cur = current(state);
  return cur && cur.side === 'player' && !state.over && !ui.busy;
};

function showBanner(title, sub) {
  ui.banner = { title, sub };
  ui.bannerT = 0;
}

function burst(x, y, color, count = 16, speed = 130) {
  const { cx, cy } = tileCenter(x, y);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    ui.particles.push({
      x: cx, y: cy - 8, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 50,
      r: 2 + Math.random() * 3.4, life: 0.9, color,
    });
  }
}
function floater(x, y, textValue, color, size = 21) {
  const { cx, cy } = tileCenter(x, y);
  ui.floaters.push({ x: cx, y: cy - 42, text: textValue, color, size, life: 1.25 });
}

// Animate the events the engine produced: projectiles for ranged strikes,
// bursts and floating numbers for damage, chimes for heals and levels.
async function playEvents(events) {
  for (const event of events) {
    const unit = event.unit;
    if (event.type === 'hit' || event.type === 'crit' || event.type === 'miss') {
      const from = event.from;
      if (from && dist(from, unit) > 1) {
        await projectile(from, unit, from.cls === 'mage' || from.cls === 'hexer' ? '#ffab3c' : '#ffe9b0');
        sfx(from.cls === 'mage' || from.cls === 'hexer' ? 'fire' : 'arrow');
      } else sfx('swing');
      if (event.type === 'miss') {
        floater(unit.x, unit.y, 'MISS', '#b9c2dd', 17);
        sfx('miss');
      } else {
        floater(unit.x, unit.y, '-' + event.amount + (event.type === 'crit' ? ' CRIT!' : ''),
          event.type === 'crit' ? '#ffd75e' : '#ff9a8a', event.type === 'crit' ? 25 : 21);
        burst(unit.x, unit.y, event.type === 'crit' ? '#ffd75e' : '#e05252', event.type === 'crit' ? 26 : 15);
        ui.shake = event.type === 'crit' ? 7 : 3.5;
        sfx(event.type === 'crit' ? 'crit' : 'hit');
      }
      await sleep(300);
    } else if (event.type === 'death') {
      burst(unit.x, unit.y, unit.side === 'player' ? '#3ec6b8' : '#e05252', 34, 170);
      floater(unit.x, unit.y, 'FALLEN', '#f5ecd7', 19);
      ui.shake = 6;
      sfx('death');
      await sleep(420);
    } else if (event.type === 'heal') {
      burst(unit.x, unit.y, '#7fe6a8', 18, 80);
      floater(unit.x, unit.y, '+' + event.amount + ' HP', '#7fe6a8', 19);
      sfx('heal');
      await sleep(320);
    } else if (event.type === 'poison' || event.type === 'poisonTick') {
      burst(unit.x, unit.y, '#b6e36b', 14, 90);
      floater(unit.x, unit.y, event.type === 'poison' ? 'POISONED' : '-' + event.amount + ' ☠', '#b6e36b', 17);
      sfx('poison');
      await sleep(300);
    } else if (event.type === 'stun' || event.type === 'stunnedSkip') {
      floater(unit.x, unit.y, 'STUNNED ✦', '#ffd75e', 18);
      sfx('stun');
      await sleep(300);
    } else if (event.type === 'levelup') {
      burst(unit.x, unit.y, '#ffd75e', 36, 150);
      floater(unit.x, unit.y, 'LEVEL ' + unit.level + '!', '#ffd75e', 24);
      sfx('levelup');
      await sleep(480);
    } else if (event.type === 'ability') {
      floater(unit.x, unit.y, event.name + '!', '#ffe9b0', 20);
      burst(unit.x, unit.y, '#e8b64c', 20, 110);
      await sleep(300);
    } else if (event.type === 'volley') {
      for (let i = 0; i < 14; i++) {
        const tx = event.x + (Math.random() * 2 - 1);
        const ty = event.y + (Math.random() * 2 - 1);
        const { cx, cy } = tileCenter(tx, ty);
        ui.projectiles.push({ x: cx - 90, y: cy - 150, vx: 340, vy: 560, life: 0.27, color: '#ffe9b0' });
      }
      sfx('arrow');
      await sleep(340);
    }
  }
}

function projectile(from, to, color) {
  const a = tileCenter(from.x, from.y);
  const b = tileCenter(to.x, to.y);
  const dur = 0.26;
  ui.projectiles.push({
    x: a.cx, y: a.cy - 22, vx: (b.cx - a.cx) / dur, vy: (b.cy - 14 - (a.cy - 22)) / dur,
    life: dur, color,
  });
  return sleep(dur * 1000);
}

// Tween a unit along its path tile by tile (px/py are render positions).
async function animateMove(unit, path) {
  if (!path || path.length < 2) return;
  sfx('move');
  for (let i = 1; i < path.length; i++) {
    const from = { x: unit.px, y: unit.py };
    const to = path[i];
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      unit.px = from.x + (to.x - from.x) * (s / steps);
      unit.py = from.y + (to.y - from.y) * (s / steps) - Math.sin((s / steps) * Math.PI) * 0.08;
      await sleep(16);
    }
    unit.px = to.x;
    unit.py = to.y;
  }
}

function refreshPrompt() {
  const cur = current(state);
  ui.buttons = { attack: false, ability: false, wait: false, undo: false };
  ui.forecast = null;
  if (state.over) {
    ui.prompt = state.over === 'victory' ? 'Victory!' : 'Defeat';
    ui.promptSub = 'Press Enter to continue.';
    return;
  }
  if (!cur) return;
  if (cur.side === 'enemy') {
    ui.prompt = cur.name + ' is moving…';
    ui.promptSub = 'The enemy acts in speed order, just like your banner.';
    return;
  }
  const ability = CLASSES[cur.cls].ability;
  if (ui.mode === 'move') {
    ui.prompt = cur.name + '\'s activation — move';
    ui.promptSub = 'Click a teal tile (MOVE ' + cur.move + '), or click ' + cur.name + ' to stay. ' +
      ability.name + (cur.cd === 0 ? ' is ready ◆.' : ' cools down in ' + cur.cd + '.');
    ui.buttons.wait = true;
    ui.buttons.ability = cur.cd === 0;
    ui.buttons.attack = targetsFrom(state, cur, cur.x, cur.y).length > 0;
  } else if (ui.mode === 'choose' || ui.mode === 'attack') {
    const targets = targetsFrom(state, cur, cur.x, cur.y);
    ui.prompt = targets.length ? 'Choose a target' : 'No foe in range';
    ui.promptSub = targets.length
      ? 'Click a red foe. Hover = forecast; survivors counter.'
      : 'Use ' + ability.name + ', undo the move, or wait.';
    ui.buttons.attack = targets.length > 0;
    ui.buttons.ability = cur.cd === 0;
    ui.buttons.wait = true;
    ui.buttons.undo = !!movedFrom;
  } else if (ui.mode === 'ability') {
    ui.prompt = ability.name + ' — pick a target';
    ui.promptSub = ability.kind === 'volley' ? 'Every foe in the 3x3 takes 60% damage. Esc cancels.' : 'Esc cancels.';
    ui.buttons.wait = true;
    ui.buttons.undo = !!movedFrom;
  }
}

// Preview every living foe's AI plan (same planEnemy the enemy turn
// runs): attack/ability target, heal target, or the hero it closes on.
// Labels mark the plans a player must answer first.
function computeIntent() {
  const cur = current(state);
  ui.intent = [];
  if (!cur || cur.side !== 'player' || state.over) return;
  const heroes = alive(state, 'player');
  for (const foe of alive(state, 'enemy')) {
    if (foe.acted) continue;
    const plan = planEnemy(state, foe);
    if (!plan) continue;
    let to = plan.action && plan.action.target;
    let label = null, rank = 0;
    if (to && to.side === 'player') {
      if (to.cls === 'cleric') { label = 'hunting your cleric!'; rank = 3; }
      else if (to.hp <= to.maxHp * 0.4) { label = 'finishing the wounded!'; rank = 2; }
      else { label = 'strikes ' + to.name; rank = 1; }
    } else if (to && to.side === 'enemy') {
      label = 'mending allies'; rank = 1;
    } else {
      to = heroes.reduce((a, b) => (dist(foe, a) <= dist(foe, b) ? a : b), heroes[0]);
      const ground = plan.tile;
      label = 'closing in'; rank = 0;
      if (ground && (ground.x !== foe.x || ground.y !== foe.y)) label = 'closing in';
    }
    ui.intent.push({ from: foe, to, label, rank });
  }
  ui.intent.sort((a, b) => b.rank - a.rank);
  ui.intent.forEach((plan, i) => { if (i >= 3) plan.label = null; });
}

function setMode(mode) {
  const cur = current(state);
  ui.mode = mode;
  ui.targets = null;
  ui.volleyTiles = null;
  if (!cur) return;
  if (mode === 'move') ui.reach = reachable(state, cur);
  else ui.reach = null;
  if (mode === 'choose' || mode === 'attack') ui.targets = targetsFrom(state, cur, cur.x, cur.y);
  if (mode === 'ability') {
    const kind = CLASSES[cur.cls].ability.kind;
    if (kind === 'stun' || kind === 'poison') {
      ui.targets = alive(state, 'enemy').filter((u) => dist(u, cur) === 1);
    } else if (kind === 'nova') {
      ui.targets = targetsFrom(state, cur, cur.x, cur.y);
    } else if (kind === 'heal') {
      ui.targets = alive(state, 'player').filter((u) => dist(u, cur) <= 3);
    } else if (kind === 'volley') {
      ui.volleyTiles = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const d = Math.abs(x - cur.x) + Math.abs(y - cur.y);
        if (d >= 2 && d <= 3) ui.volleyTiles.push({ x, y });
      }
    }
  }
  refreshPrompt();
  computeIntent();
}

async function finishActivation(gen) {
  movedFrom = null;
  ui.targets = null;
  ui.volleyTiles = null;
  ui.reach = null;
  if (state.over) { onBattleOver(); refreshPrompt(); return; }
  advance(state);
  await beginTurn(gen);
}

function onBattleOver() {
  ui.intent = [];
  sfx(state.over === 'victory' ? 'victory' : 'defeat');
  log(state, state.over === 'victory' ? 'The field is yours.' : 'The banner falls.');
}

async function beginTurn(gen) {
  if (gen !== generation || state.over) { refreshPrompt(); return; }
  const cur = current(state);
  if (!cur) { refreshPrompt(); return; }
  ui.inspect = cur;
  ui.cursor = { x: cur.x, y: cur.y };
  const { events, skip } = beginActivation(state, cur);
  if (events.length) {
    ui.busy = true;
    await playEvents(events);
    ui.busy = false;
    if (gen !== generation) return;
  }
  if (state.over) { onBattleOver(); refreshPrompt(); return; }
  if (skip || !cur.alive) {
    advance(state);
    await beginTurn(gen);
    return;
  }
  if (cur.side === 'player') {
    movedFrom = null;
    setMode('move');
    sfx('turn');
  } else {
    refreshPrompt();
    await enemyTurn(cur, gen);
  }
}

async function enemyTurn(unit, gen) {
  ui.busy = true;
  await sleep(420);
  if (gen !== generation) { ui.busy = false; return; }
  const plan = planEnemy(state, unit);
  if (plan && plan.tile && (plan.tile.x !== unit.x || plan.tile.y !== unit.y)) {
    await animateMove(unit, plan.tile.path);
    unit.x = plan.tile.x;
    unit.y = plan.tile.y;
    unit.px = unit.x;
    unit.py = unit.y;
  }
  await sleep(180);
  if (gen !== generation) { ui.busy = false; return; }
  if (plan && plan.action.kind === 'attack' && plan.action.target.alive) {
    await playEvents(attack(state, unit, plan.action.target));
  } else if (plan && plan.action.kind === 'ability' && plan.action.target.alive) {
    await playEvents(useAbility(state, unit, plan.action.target));
  } else {
    log(state, unit.name + ' holds position.');
  }
  ui.busy = false;
  await finishActivation(gen);
}

async function playerMoveTo(tile) {
  const cur = current(state);
  const info = ui.reach && ui.reach.get(key(tile.x, tile.y));
  if (!info) { sfx('denied'); return; }
  ui.busy = true;
  movedFrom = { x: cur.x, y: cur.y };
  await animateMove(cur, info.path);
  cur.x = tile.x;
  cur.y = tile.y;
  cur.px = cur.x;
  cur.py = cur.y;
  ui.busy = false;
  setMode('choose');
}

async function playerAttack(target) {
  const cur = current(state);
  ui.busy = true;
  ui.targets = null;
  await playEvents(attack(state, cur, target));
  ui.busy = false;
  await finishActivation(generation);
}

async function playerAbility(target) {
  const cur = current(state);
  ui.busy = true;
  ui.targets = null;
  ui.volleyTiles = null;
  await playEvents(useAbility(state, cur, target));
  ui.busy = false;
  await finishActivation(generation);
}

async function undoMove() {
  const cur = current(state);
  if (!movedFrom || ui.busy) return;
  ui.busy = true;
  const back = reachable(state, { ...cur, move: 99 }).get(key(movedFrom.x, movedFrom.y));
  await animateMove(cur, back ? back.path : [ { x: cur.x, y: cur.y }, movedFrom ]);
  cur.x = movedFrom.x;
  cur.y = movedFrom.y;
  cur.px = cur.x;
  cur.py = cur.y;
  movedFrom = null;
  ui.busy = false;
  setMode('move');
}

function pressButton(id) {
  if (!isPlayerTurn()) return;
  const cur = current(state);
  if (id === 'wait' && ui.buttons.wait) {
    log(state, cur.name + ' waits.');
    finishActivation(generation);
  } else if (id === 'undo' && ui.buttons.undo) {
    undoMove();
  } else if (id === 'attack' && ui.buttons.attack) {
    if (ui.mode === 'move') { movedFrom = null; }
    setMode('attack');
    sfx('select');
  } else if (id === 'ability' && ui.buttons.ability) {
    if (cur.cd > 0) { sfx('denied'); return; }
    setMode('ability');
    const empty = (!ui.targets || ui.targets.length === 0) && !ui.volleyTiles;
    if (empty) {
      ui.prompt = 'No valid target for ' + CLASSES[cur.cls].ability.name;
      ui.promptSub = 'Move into range first, or choose another action.';
      sfx('denied');
    } else sfx('select');
  }
}

function clickTile(tile) {
  if (ui.help) { ui.help = false; return; }
  if (state.over) { nextBattle(); return; }
  const occupant = unitAt(state, tile.x, tile.y);
  if (occupant) ui.inspect = occupant;
  if (!isPlayerTurn()) return;
  const cur = current(state);
  ui.cursor = tile;

  if (ui.mode === 'move') {
    if (tile.x === cur.x && tile.y === cur.y) { movedFrom = null; setMode('choose'); sfx('select'); return; }
    if (ui.reach && ui.reach.has(key(tile.x, tile.y))) { playerMoveTo(tile); return; }
    if (occupant && occupant.side === 'enemy' && targetsFrom(state, cur, cur.x, cur.y).includes(occupant)) {
      playerAttack(occupant);
      return;
    }
    sfx('denied');
    return;
  }
  if (ui.mode === 'choose' || ui.mode === 'attack') {
    if (occupant && ui.targets && ui.targets.includes(occupant)) { playerAttack(occupant); return; }
    sfx('denied');
    return;
  }
  if (ui.mode === 'ability') {
    const kind = CLASSES[cur.cls].ability.kind;
    if (kind === 'volley') {
      const legal = ui.volleyTiles && ui.volleyTiles.some((t) => t.x === tile.x && t.y === tile.y);
      if (legal) { playerAbility(tile); return; }
    } else if (occupant && ui.targets && ui.targets.includes(occupant)) {
      playerAbility(occupant);
      return;
    }
    sfx('denied');
  }
}

function nextBattle() {
  generation += 1;
  ui.busy = false;
  if (state.over === 'victory' && state.mapIndex < MAPS.length - 1) {
    const carry = state.units.filter((u) => u.side === 'player');
    state = createBattle(state.mapIndex + 1, rng, carry);
    showBanner(state.map.name, state.map.objective);
  } else {
    state = createBattle(0, rng);
    showBanner(state.map.name, state.map.objective);
  }
  ui.inspect = current(state);
  beginTurn(generation);
}

function restartMap() {
  generation += 1;
  ui.busy = false;
  const carry = state.units.filter((u) => u.side === 'player')
    .map((u) => ({ ...u, hp: u.maxHp }));
  state = createBattle(state.mapIndex, rng, state.mapIndex > 0 ? carry : null);
  showBanner(state.map.name, state.map.objective);
  beginTurn(generation);
}

// --- Input -----------------------------------------------------------------
function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
  };
}
function tileAt(pos) {
  const x = Math.floor((pos.x - BX) / TILE);
  const y = Math.floor((pos.y - BY) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

canvas.addEventListener('mousemove', (event) => {
  const tile = tileAt(canvasPos(event));
  ui.hover = tile;
  if (tile) {
    const occupant = unitAt(state, tile.x, tile.y);
    if (occupant) ui.inspect = occupant;
    const cur = current(state);
    ui.forecast = null;
    if (cur && cur.side === 'player' && occupant && occupant.side === 'enemy' &&
        (ui.mode === 'choose' || ui.mode === 'attack' || ui.mode === 'move') &&
        targetsFrom(state, cur, cur.x, cur.y).includes(occupant)) {
      ui.forecast = occupant;
    }
  }
});
canvas.addEventListener('click', (event) => {
  if (ui.screen !== 'battle') {
    if (ui.screen === 'campaign' && !ui.started) {
      ui.started = true; ui.screen = 'battle';
      showBanner(state.map.name, state.map.objective);
      beginTurn(generation);
    } else ui.screen = ui.started ? 'battle' : 'campaign';
    return;
  }
  const pos = canvasPos(event);
  for (const button of BUTTONS) {
    if (pos.x >= button.x && pos.x <= button.x + button.w &&
        pos.y >= button.y && pos.y <= button.y + button.h) {
      pressButton(button.id);
      return;
    }
  }
  const tile = tileAt(pos);
  if (tile) clickTile(tile);
  else if (ui.help) ui.help = false;
});

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (k === 'c') { ui.screen = ui.screen === 'campaign' ? (ui.started ? 'battle' : 'campaign') : 'campaign'; return; }
  if (k === 'g') { ui.screen = ui.screen === 'heroes' ? (ui.started ? 'battle' : 'campaign') : 'heroes'; return; }
  if (ui.screen !== 'battle') {
    if ((k === 'enter' || k === ' ') && ui.screen === 'campaign' && !ui.started) {
      ui.started = true; ui.screen = 'battle';
      showBanner(state.map.name, state.map.objective);
      beginTurn(generation);
    } else if (k === 'escape') ui.screen = ui.started ? 'battle' : 'campaign';
    return;
  }
  if (k === 'h') { ui.help = !ui.help; return; }
  if (k === 'm') { ui.muted = !ui.muted; setMuted(ui.muted); return; }
  if (k === 'r') { restartMap(); return; }
  if (state.over && (k === 'enter' || k === ' ')) { nextBattle(); return; }
  if (!isPlayerTurn()) return;
  const cur = current(state);
  if (!ui.cursor) ui.cursor = { x: cur.x, y: cur.y };
  if (k === 'arrowleft') ui.cursor.x = Math.max(0, ui.cursor.x - 1);
  else if (k === 'arrowright') ui.cursor.x = Math.min(COLS - 1, ui.cursor.x + 1);
  else if (k === 'arrowup') ui.cursor.y = Math.max(0, ui.cursor.y - 1);
  else if (k === 'arrowdown') ui.cursor.y = Math.min(ROWS - 1, ui.cursor.y + 1);
  else if (k === 'enter') { clickTile({ ...ui.cursor }); return; }
  else if (k === 'a') pressButton('attack');
  else if (k === 'q') pressButton('ability');
  else if (k === ' ') { event.preventDefault(); pressButton('wait'); }
  else if (k === 'escape') {
    if (ui.mode === 'ability' || ui.mode === 'attack') setMode(movedFrom ? 'choose' : 'move');
    else if (movedFrom) undoMove();
  } else if (k === 'tab') {
    event.preventDefault();
    const units = alive(state, 'player').concat(alive(state, 'enemy'));
    const idx = units.indexOf(ui.inspect);
    ui.inspect = units[(idx + 1) % units.length];
  }
  const occupant = ui.cursor && unitAt(state, ui.cursor.x, ui.cursor.y);
  if (occupant) ui.inspect = occupant;
});

// --- Screenshot presets ------------------------------------------------------
// Staged through the real state (positions, damage, queue) so each render is
// an honest mid-battle frame. Gated behind ?shot=; normal play never sees it.
function stageShot(name) {
  ui.screen = 'battle'; ui.started = true;
  const place = (unitName, x, y, hp = null, level = null) => {
    const unit = state.units.find((u) => u.name === unitName);
    if (!unit) return null;
    unit.x = x; unit.y = y; unit.px = x; unit.py = y;
    if (hp !== null) unit.hp = hp;
    if (level !== null) { unit.level = level; unit.xp = 40; }
    return unit;
  };
  const focus = (unit, mode) => {
    state.queue = [unit, ...state.queue.filter((u) => u !== unit && u.alive)];
    state.turnIdx = 0;
    state.queue.forEach((u, i) => { u.acted = i > 6; });
    ui.inspect = unit;
    ui.cursor = { x: unit.x, y: unit.y };
    setMode(mode);
  };

  if (name === 'heroes') {
    state = createBattle(2, makeRng('heroes'));
    const lv = { Bryn: [5, 65], Sable: [4, 80], Wren: [4, 45], Odo: [5, 90], Mira: [4, 55] };
    for (const hero of state.units.filter((u) => u.side === 'player')) {
      const [level, xp] = lv[hero.name];
      hero.level = level; hero.xp = xp;
      hero.maxHp += (level - 1) * 3; hero.hp = hero.maxHp;
      hero.atk += level - 1; hero.def += Math.floor(level / 2);
      if (level >= 3) hero.spd += 1;
    }
    ui.screen = 'heroes'; ui.started = true;
    ui.inspect = state.units[0];
  } else if (name === 'cover') {
    // Cover = the campaign war-map title screen, party mustered, road lit.
    state = createBattle(1, makeRng('cover'));
    const lv = { Bryn: 3, Sable: 3, Wren: 2, Odo: 3, Mira: 2 };
    for (const hero of state.units.filter((u) => u.side === 'player')) hero.level = lv[hero.name];
    ui.screen = 'campaign'; ui.started = false;
    ui.inspect = state.units[0];
  } else if (name === 'battlecover') {
    // Cover = the night keep mid-fight: boss, crit pop, statuses, intent.
    state = createBattle(2, makeRng('cover'));
    state.round = 4;
    place('Bryn', 5, 4, 24, 4); place('Sable', 7, 4, 15, 3); place('Wren', 4, 4, 16, 3);
    place('Odo', 6, 5, 12, 4); place('Mira', 5, 5, 14, 3);
    const foes = state.units.filter((u) => u.side === 'enemy');
    const spots = [[6, 2, 31], [5, 3, 12], [7, 3, 19], [3, 2, 9], [8, 2, 15], [3, 5, 8], [8, 5, 17]];
    foes.forEach((foe, i) => { foe.x = spots[i][0]; foe.y = spots[i][1]; foe.px = foe.x; foe.py = foe.y; foe.hp = spots[i][2]; });
    foes[3].poison = 2;   // hexer poisoned by Sable
    foes[5].stunned = true; // raider shield-bashed by Bryn
    foes[1].flash = 0.8;
    log(state, 'Sable poisons Hexer — Venom Edge!');
    log(state, 'Bryn hits Brute for 14 — critical!');
    focus(state.units.find((u) => u.name === 'Bryn'), 'choose');
    ui.hover = { x: 5, y: 3 };
    burst(5, 3, '#ffd75e', 26, 150);
    floater(5, 3, '-14 CRIT!', '#ffd75e', 27);
    floater(3, 2, 'POISONED ☠', '#b6e36b', 17);
  } else if (name === 'forecast') {
    state = createBattle(1, makeRng('forecast'));
    state.round = 3;
    place('Bryn', 5, 3, 21, 3); place('Sable', 3, 3, 14, 2); place('Wren', 3, 6, 20, 2);
    place('Odo', 5, 5, 15, 3); place('Mira', 4, 7, 20, 2);
    const foes = state.units.filter((u) => u.side === 'enemy');
    const spots = [[6, 2, 12], [7, 3, 19], [4, 3, 26], [2, 3, 10], [9, 3, 22], [3, 1, 20], [8, 1, 13]];
    foes.forEach((foe, i) => { foe.x = spots[i][0]; foe.y = spots[i][1]; foe.px = foe.x; foe.py = foe.y; foe.hp = spots[i][2]; });
    log(state, 'Mira recovers 9 HP — Mend!');
    log(state, 'Bryn hits Brute for 5.');
    const odo = state.units.find((u) => u.name === 'Odo');
    focus(odo, 'attack');
    ui.forecast = foes[2]; // Brute on the shrine steps: cover in the math
    ui.inspect = odo;      // panel stays on the acting hero
    ui.hover = { x: foes[2].x, y: foes[2].y };
  } else if (name === 'ability') {
    // Dawn ford: Arrow Volley over the bridge, statuses already in play.
    state = createBattle(0, makeRng('ability'));
    state.round = 3;
    place('Bryn', 3, 3, 24, 2); place('Sable', 4, 6, 15, 2); place('Wren', 3, 4, 16, 3);
    place('Odo', 2, 5, 18, 2); place('Mira', 3, 6, 17, 2);
    const foes = state.units.filter((u) => u.side === 'enemy');
    const spots = [[6, 3, 15], [6, 5, 22], [6, 4, 30], [7, 4, 19], [10, 6, 20], [9, 3, 9]];
    foes.forEach((foe, i) => { foe.x = spots[i][0]; foe.y = spots[i][1]; foe.px = foe.x; foe.py = foe.y; foe.hp = spots[i][2]; });
    foes[5].poison = 1;
    foes[0].stunned = true;
    log(state, 'Bryn stuns Raider — Shield Bash!');
    log(state, 'Wren hits Brute for 6 — critical!');
    const wren = state.units.find((u) => u.name === 'Wren');
    focus(wren, 'ability');
    ui.hover = { x: 6, y: 4 }; // 3x3 blast covers four foes at the bridge
  } else if (name === 'victory') {
    state = createBattle(2, makeRng('victory'));
    state.round = 6;
    state.kills = 7;
    place('Bryn', 5, 3, 16, 5); place('Sable', 6, 4, 9, 4); place('Wren', 4, 5, 13, 4);
    place('Odo', 7, 5, 8, 5); place('Mira', 5, 5, 15, 4);
    const xpShow = { Bryn: 65, Sable: 80, Wren: 45, Odo: 90, Mira: 55 };
    for (const hero of state.units.filter((u) => u.side === 'player')) hero.xp = xpShow[hero.name];
    for (const foe of state.units.filter((u) => u.side === 'enemy')) { foe.alive = false; foe.hp = 0; }
    state.over = 'victory';
    log(state, 'Vesskar falls to Bryn.');
    log(state, 'The field is yours.');
    ui.inspect = state.units[0];
    refreshPrompt();
  }
}

// --- Main loop ---------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  ui.t += dt;
  if (ui.banner) {
    ui.bannerT += dt;
    if (ui.bannerT > 1.6) ui.banner = null;
  }
  ui.shake = Math.max(0, ui.shake - dt * 26);
  for (const unit of state.units) unit.flash = Math.max(0, unit.flash - dt * 4);
  ui.particles = ui.particles.filter((p) => (p.life -= dt) > 0);
  for (const p of ui.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; }
  ui.floaters = ui.floaters.filter((f) => (f.life -= dt) > 0);
  for (const f of ui.floaters) f.y -= dt * 34;
  ui.projectiles = ui.projectiles.filter((p) => (p.life -= dt) > 0);
  for (const p of ui.projectiles) { p.x += p.vx * dt; p.y += p.vy * dt; }
  draw(ctx, state, ui);
  requestAnimationFrame(frame);
}

// Read-only snapshot for automated play-testing.
window.__ember = {
  snapshot() {
    const cur = current(state);
    return {
      map: state.mapIndex, round: state.round, over: state.over, screen: ui.screen, started: ui.started,
      mode: ui.mode, busy: ui.busy,
      reach: ui.reach ? [...ui.reach.keys()] : [],
      targets: ui.targets ? ui.targets.map((u) => ({ name: u.name, x: u.x, y: u.y })) : [],
      buttons: { ...ui.buttons },
      current: cur ? { name: cur.name, side: cur.side, x: cur.x, y: cur.y } : null,
      units: state.units.map((u) => ({
        name: u.name, cls: u.cls, side: u.side, x: u.x, y: u.y,
        hp: u.hp, maxHp: u.maxHp, alive: u.alive, level: u.level,
      })),
      log: [...state.log],
      intent: ui.intent.map((p) => ({ from: p.from.name, to: p.to ? p.to.name : null, label: p.label })),
    };
  },
};

const shot = params.get('shot');
if (shot) {
  stageShot(shot);
} else {
  ui.screen = 'campaign';
  ui.inspect = current(state);
}
requestAnimationFrame(frame);
