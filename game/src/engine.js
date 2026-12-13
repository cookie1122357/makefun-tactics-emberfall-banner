// Emberfall Banner — rules engine. Pure logic, no drawing: grid movement
// with terrain costs, the speed-ordered activation queue, combat forecasts
// and resolution, signature abilities, experience, and the enemy AI's
// choice of move + target. main.js animates what this module decides.

import { COLS, ROWS, TERRAIN, CLASSES, HEROES, MAPS, SKILL_TREES } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Small deterministic RNG so a ?seed= battle replays identically; normal
// play seeds from the clock.
export function makeRng(seedText) {
  let h = 2166136261;
  const text = String(seedText ?? Date.now());
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return function rng() {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

let nextId = 1;
function makeUnit(spec, side) {
  const base = CLASSES[spec.cls];
  const bonus = (spec.gear && spec.gear.bonus) || {};
  const maxHp = base.hp + (bonus.hp || 0);
  return {
    id: nextId++, name: spec.name, cls: spec.cls, side,
    x: spec.x, y: spec.y, px: spec.x, py: spec.y,
    maxHp, hp: maxHp,
    atk: base.atk + (bonus.atk || 0), def: base.def + (bonus.def || 0),
    move: base.move, minR: base.minR, maxR: base.maxR,
    spd: base.spd + (bonus.spd || 0),
    level: 1, xp: 0, cd: 0, poison: 0, stunned: false, boss: !!base.boss,
    hue: spec.hue || null, title: spec.title || null, gear: spec.gear || null,
    alive: true, acted: false, flash: 0, lunge: 0,
  };
}

// Fresh campaign state on map `mapIndex`. Heroes keep level/xp/stats when
// `carry` (the previous map's hero units) is supplied, and start healed.
export function createBattle(mapIndex, rng, carry = null) {
  const map = MAPS[mapIndex];
  const units = [];
  HEROES.forEach((hero, i) => {
    const [x, y] = map.spawn[i];
    const unit = makeUnit({ ...hero, x, y }, 'player');
    const old = carry && carry.find((u) => u.name === hero.name);
    if (old) {
      unit.level = old.level; unit.xp = old.xp;
      unit.maxHp = old.maxHp; unit.hp = old.maxHp;
      unit.atk = old.atk; unit.def = old.def; unit.spd = old.spd;
    }
    units.push(unit);
  });
  for (const foe of map.foes) units.push(makeUnit(foe, 'enemy'));
  const state = {
    mapIndex, map, units, rng, round: 1, queue: [], turnIdx: 0,
    phase: 'player', over: null, log: [], kills: 0, losses: 0,
    banner: null, bannerT: 0,
  };
  startRound(state);
  log(state, map.name + ' — ' + map.objective + '.');
  return state;
}

export function log(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.shift();
}

export const terrainAt = (state, x, y) => TERRAIN[state.map.grid[y][x]];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const alive = (state, side) => state.units.filter((u) => u.alive && u.side === side);
export const current = (state) => state.queue[state.turnIdx] || null;

// One round = every living unit activates once, fastest first; ties go to
// the player's banner. The queue is what the turn-order strip displays.
export function startRound(state) {
  state.queue = state.units
    .filter((u) => u.alive)
    .sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1));
  state.turnIdx = 0;
  for (const u of state.units) u.acted = false;
}

// Dijkstra over terrain costs. Enemy-occupied tiles block passage; ally
// tiles can be crossed but not stopped on. Returns Map key -> {cost, path}.
export function reachable(state, unit) {
  const best = new Map();
  const start = key(unit.x, unit.y);
  best.set(start, { cost: 0, path: [{ x: unit.x, y: unit.y }] });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const node = frontier.shift();
    const known = best.get(key(node.x, node.y));
    if (!known || node.cost > known.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = node.x + dx, y = node.y + dy;
      if (!inGrid(x, y)) continue;
      const step = terrainAt(state, x, y).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(state, x, y);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = node.cost + step;
      if (cost > unit.move) continue;
      const k = key(x, y);
      if (!best.has(k) || cost < best.get(k).cost) {
        best.set(k, { cost, path: [...known.path, { x, y }] });
        frontier.push({ x, y, cost });
      }
    }
  }
  // Cannot end on an occupied tile (the start tile itself stays legal).
  for (const k of [...best.keys()]) {
    if (k === start) continue;
    const [x, y] = k.split(',').map(Number);
    if (unitAt(state, x, y)) best.delete(k);
  }
  return best;
}

// Weapon range from a tile, including the high-ground bonus.
export function rangeFrom(state, unit, x, y) {
  const bonus = terrainAt(state, x, y).rangeBonus || 0;
  return { min: unit.minR, max: unit.maxR + (unit.maxR > 1 ? bonus : 0) };
}

export function targetsFrom(state, unit, x, y, side = null) {
  const { min, max } = rangeFrom(state, unit, x, y);
  const want = side || (unit.side === 'player' ? 'enemy' : 'player');
  return state.units.filter((u) => {
    if (!u.alive || u.side !== want) return false;
    const d = Math.abs(u.x - x) + Math.abs(u.y - y);
    return d >= min && d <= max;
  });
}

// Combat forecast: damage after defence and terrain, hit chance after
// avoidance, crit chance from the speed gap. Shown before committing.
export function forecast(state, attacker, defender, fromX = attacker.x, fromY = attacker.y) {
  const ground = terrainAt(state, defender.x, defender.y);
  const heightEdge = (terrainAt(state, fromX, fromY).rangeBonus || 0) - (ground.rangeBonus || 0);
  const damage = Math.max(1, attacker.atk + heightEdge - defender.def - ground.def);
  const hit = Math.max(35, Math.min(100, 92 + (attacker.spd - defender.spd) * 2 - ground.avo));
  const crit = Math.max(0, Math.min(30, 5 + (attacker.spd - defender.spd) * 2));
  return { damage, hit, crit };
}

function gainXp(state, unit, amount, events) {
  if (unit.side !== 'player' || !unit.alive) return;
  unit.xp += amount;
  while (unit.xp >= 100) {
    unit.xp -= 100;
    unit.level += 1;
    unit.maxHp += 3; unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    unit.atk += 1; unit.def += unit.level % 2 === 0 ? 1 : 0;
    if (unit.level % 3 === 0) unit.spd += 1;
    events.push({ type: 'levelup', unit });
    log(state, unit.name + ' reaches level ' + unit.level + '!');
    const node = (SKILL_TREES[unit.cls] || []).find((n) => n.lv === unit.level);
    if (node) log(state, unit.name + ' unlocks ' + node.name + ' (' + node.desc + ')');
  }
}

// Resolve one strike. Returns event objects for animation/sound; the state
// is already mutated. `scale` shrinks damage for abilities and counters.
export function strike(state, attacker, defender, events, scale = 1, label = null) {
  const f = forecast(state, attacker, defender);
  const roll = state.rng() * 100;
  attacker.lunge = 1;
  if (roll >= f.hit) {
    events.push({ type: 'miss', unit: defender, from: attacker });
    log(state, attacker.name + ' misses ' + defender.name + '.');
    return 0;
  }
  const crit = state.rng() * 100 < f.crit;
  const damage = Math.max(1, Math.round(f.damage * scale * (crit ? 1.6 : 1)));
  defender.hp -= damage;
  defender.flash = 1;
  events.push({ type: crit ? 'crit' : 'hit', unit: defender, from: attacker, amount: damage });
  log(state, (label || attacker.name) + ' hits ' + defender.name + ' for ' + damage + (crit ? ' — critical!' : '.'));
  if (defender.hp <= 0) kill(state, defender, attacker, events);
  else gainXp(state, attacker, 18, events);
  return damage;
}

export function kill(state, unit, by, events) {
  unit.hp = 0;
  unit.alive = false;
  events.push({ type: 'death', unit });
  log(state, unit.name + ' falls' + (by ? ' to ' + by.name : '') + '.');
  if (unit.side === 'enemy') state.kills += 1; else state.losses += 1;
  if (by) gainXp(state, by, unit.boss ? 80 : 45, events);
  checkOver(state);
}

export function checkOver(state) {
  if (state.over) return;
  if (alive(state, 'enemy').length === 0) state.over = 'victory';
  else if (alive(state, 'player').length === 0) state.over = 'defeat';
}

// A normal attack plus the defender's counter if it survives in range.
export function attack(state, attacker, defender) {
  const events = [];
  strike(state, attacker, defender, events);
  if (defender.alive && !state.over) {
    const d = dist(attacker, defender);
    const { min, max } = rangeFrom(state, defender, defender.x, defender.y);
    if (d >= min && d <= max) {
      events.push({ type: 'counter', unit: defender });
      strike(state, defender, attacker, events, 0.75, defender.name + ' counters,');
    }
  }
  return events;
}

// Signature abilities. `target` is a unit for stun/poison/nova/heal, or a
// tile {x,y} for the archer's volley. Sets the cooldown either way.
export function useAbility(state, unit, target) {
  const ability = CLASSES[unit.cls].ability;
  const events = [{ type: 'ability', unit, name: ability.name }];
  unit.cd = ability.cd;
  log(state, unit.name + ' uses ' + ability.name + '!');
  if (ability.kind === 'stun') {
    strike(state, unit, target, events, 0.7);
    if (target.alive) { target.stunned = true; events.push({ type: 'stun', unit: target }); }
  } else if (ability.kind === 'poison') {
    strike(state, unit, target, events, 0.8);
    if (target.alive) { target.poison = 2; events.push({ type: 'poison', unit: target }); }
  } else if (ability.kind === 'nova') {
    strike(state, unit, target, events, 1);
    for (const other of state.units) {
      if (other.alive && other.side !== unit.side && other !== target && dist(other, target) === 1) {
        strike(state, unit, other, events, 0.5, 'The nova splashes');
      }
    }
  } else if (ability.kind === 'volley') {
    for (const foe of state.units) {
      if (foe.alive && foe.side !== unit.side &&
          Math.abs(foe.x - target.x) <= 1 && Math.abs(foe.y - target.y) <= 1) {
        strike(state, unit, foe, events, 0.6, 'Arrows rain on');
      }
    }
    events.push({ type: 'volley', x: target.x, y: target.y });
  } else if (ability.kind === 'heal') {
    const amount = Math.min(12, target.maxHp - target.hp);
    target.hp += amount;
    events.push({ type: 'heal', unit: target, amount });
    log(state, target.name + ' recovers ' + amount + ' HP.');
    gainXp(state, unit, 25, events);
  }
  checkOver(state);
  return events;
}

// Start-of-activation upkeep: poison ticks, fort/shrine healing, cooldowns.
// Returns events; `skip` is true when the unit is stunned out of its turn.
export function beginActivation(state, unit) {
  const events = [];
  if (unit.cd > 0) unit.cd -= 1;
  if (unit.poison > 0) {
    unit.poison -= 1;
    unit.hp -= 4;
    unit.flash = 1;
    events.push({ type: 'poisonTick', unit, amount: 4 });
    log(state, 'Poison bites ' + unit.name + ' for 4.');
    if (unit.hp <= 0) { kill(state, unit, null, events); return { events, skip: true }; }
  }
  const ground = terrainAt(state, unit.x, unit.y);
  if (ground.heal && unit.hp < unit.maxHp) {
    const amount = Math.min(ground.heal, unit.maxHp - unit.hp);
    unit.hp += amount;
    events.push({ type: 'heal', unit, amount });
    log(state, unit.name + ' rests on the ' + ground.name + ' (+' + amount + ' HP).');
  }
  if (unit.stunned) {
    unit.stunned = false;
    events.push({ type: 'stunnedSkip', unit });
    log(state, unit.name + ' is stunned and loses the activation.');
    return { events, skip: true };
  }
  return { events, skip: false };
}

// Advance the queue past dead units; a fresh round when it runs out.
export function advance(state) {
  const cur = current(state);
  if (cur) cur.acted = true;
  state.turnIdx += 1;
  while (state.turnIdx < state.queue.length && !state.queue[state.turnIdx].alive) {
    state.queue[state.turnIdx].acted = true;
    state.turnIdx += 1;
  }
  if (state.turnIdx >= state.queue.length && !state.over) {
    state.round += 1;
    startRound(state);
    log(state, '— Round ' + state.round + ' —');
  }
}

// Enemy AI: score every reachable tile paired with every legal target (or
// heal), preferring kills and damage, avoiding suicidal exposure, and
// otherwise closing on the nearest hero while favouring defensive ground.
// Returns { path, action: {kind:'attack'|'ability'|'heal'|'wait', target} }.
export function planEnemy(state, unit) {
  const reach = reachable(state, unit);
  const heroes = alive(state, 'player');
  const ability = CLASSES[unit.cls].ability;
  let best = null;

  const consider = (score, tile, action) => {
    if (!best || score > best.score) best = { score, tile, action };
  };

  for (const [k, info] of reach) {
    const [x, y] = k.split(',').map(Number);
    const ground = terrainAt(state, x, y);
    const nearest = Math.min(...heroes.map((h) => Math.abs(h.x - x) + Math.abs(h.y - y)));
    // Exposure: heroes who could hit this tile next activation.
    let exposure = 0;
    for (const hero of heroes) {
      const d = Math.abs(hero.x - x) + Math.abs(hero.y - y);
      if (d <= hero.move + hero.maxR) exposure += Math.max(0, hero.atk - unit.def - ground.def);
    }
    const safety = -exposure * 0.35 + ground.def * 2 + ground.avo * 0.08;

    // Cleric-minded foes mend their wounded instead of fighting.
    if (ability.kind === 'heal' && unit.cd === 0) {
      for (const ally of alive(state, unit.side)) {
        if (ally.hp < ally.maxHp - 4 && Math.abs(ally.x - x) + Math.abs(ally.y - y) <= 3) {
          consider(40 + (ally.maxHp - ally.hp) + safety, { x, y, path: info.path },
            { kind: 'ability', target: ally });
        }
      }
    }

    for (const target of targetsFrom(state, unit, x, y)) {
      const f = forecast(state, unit, target, x, y);
      const expected = f.damage * (f.hit / 100);
      let score = expected * 3 + safety;
      if (f.damage >= target.hp) score += 60;               // secure the kill
      if (target.cls === 'cleric' || target.cls === 'mage') score += 8;
      score += (1 - target.hp / target.maxHp) * 10;          // focus the wounded
      consider(score, { x, y, path: info.path }, { kind: 'attack', target });
      // Spend the ability when it clearly beats a plain strike.
      if (unit.cd === 0 && (ability.kind === 'stun' || ability.kind === 'poison' || ability.kind === 'nova')) {
        const bonus = ability.kind === 'stun' ? 22 : ability.kind === 'poison' ? 14 : 16;
        if (target.hp > f.damage) {
          consider(score + bonus, { x, y, path: info.path }, { kind: 'ability', target });
        }
      }
    }

    // No target: advance toward the banner, but do not overextend alone.
    consider(-nearest * 4 + safety + (nearest <= 2 ? 6 : 0), { x, y, path: info.path },
      { kind: 'wait' });
  }
  return best;
}
