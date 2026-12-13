// Emberfall Banner — canvas renderer. Paints the battlefield (procedural
// terrain, trees, river, keep), the units as little class-silhouette
// figures, movement/range overlays, the turn-order strip, unit cards,
// combat forecast, action buttons and the battle log. No image assets:
// every pixel is drawn here. Systems on screen: speed-ordered turn queue,
// enemy-intent arrows (the AI's actual plan, previewed), terrain badges
// (cover / high ground / healing), forecast math breakdown, status pips,
// floating damage, and the campaign path with carried XP on victory.

import { COLS, ROWS, CLASSES, TERRAIN } from './data.js';
import { terrainAt, current, alive, forecast, key } from './engine.js';

export const W = 1280;
export const H = 800;
export const TILE = 68;
export const BX = 24;
export const BY = 126;
export const tileCenter = (x, y) => ({ cx: BX + x * TILE + TILE / 2, cy: BY + y * TILE + TILE / 2 });

// Clickable action buttons in the right panel (main.js hit-tests these).
export const BUTTONS = [
  { id: 'attack', label: 'Attack', hint: 'A', x: 884, y: 514, w: 172, h: 42 },
  { id: 'ability', label: 'Ability', hint: 'Q', x: 1068, y: 514, w: 172, h: 42 },
  { id: 'wait', label: 'Wait', hint: 'Space', x: 884, y: 562, w: 172, h: 42 },
  { id: 'undo', label: 'Undo move', hint: 'Esc', x: 1068, y: 562, w: 172, h: 42 },
];

const INK = '#f5ecd7';
const PANEL = 'rgba(18,20,38,0.92)';
const GOLD = '#e8b64c';
const TEAL = '#3ec6b8';
const CRIMSON = '#e05252';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function panel(ctx, x, y, w, h, r = 12) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,182,76,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 600) {
  ctx.font = weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
// Deterministic per-tile speckle so terrain texture never flickers.
function speckle(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawSky(ctx, state, t) {
  const [top, mid, low] = state.map.sky;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, low);
  grad.addColorStop(0.35, mid);
  grad.addColorStop(0.62, top);
  grad.addColorStop(1, '#1a1c33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Distant ridge line behind the board, plus drifting ember motes.
  ctx.fillStyle = 'rgba(20,22,45,0.55)';
  ctx.beginPath();
  ctx.moveTo(0, BY + 6);
  for (let i = 0; i <= 16; i++) {
    const x = (W / 16) * i;
    const y = BY - 18 - speckle(i, 7, 3) * 46;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, BY + 6);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 42; i++) {
    const x = (speckle(i, 1, 9) * W + t * (6 + speckle(i, 2, 9) * 14)) % W;
    const y = (speckle(i, 3, 9) * H + Math.sin(t * 0.7 + i) * 12 + H) % H;
    ctx.fillStyle = 'rgba(255,190,90,' + (0.12 + speckle(i, 4, 9) * 0.3) + ')';
    ctx.beginPath();
    ctx.arc(x, y, 1 + speckle(i, 5, 9) * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTile(ctx, state, x, y, t) {
  const px = BX + x * TILE;
  const py = BY + y * TILE;
  const kind = state.map.grid[y][x];
  const ground = state.map.ground;
  const shade = ground[Math.floor(speckle(x, y, 1) * 3) % 3];

  if (kind === 'W') {
    const grad = ctx.createLinearGradient(px, py, px, py + TILE);
    grad.addColorStop(0, '#2e6f9e');
    grad.addColorStop(1, '#1d4e73');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(190,230,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 20 + Math.sin(t * 2 + x + i * 2) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 8 + speckle(x, y, i) * 14, wy);
      ctx.quadraticCurveTo(px + TILE / 2, wy - 5, px + TILE - 10, wy);
      ctx.stroke();
    }
  } else if (kind === 'R' || kind === 'B') {
    ctx.fillStyle = kind === 'B' ? '#8d8578' : shade;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = kind === 'B' ? '#a39a89' : '#c2a878';
    if (kind === 'B') ctx.fillRect(px + 4, py + 6, TILE - 8, TILE - 12);
    else { ctx.fillRect(px + 12, py, TILE - 24, TILE); ctx.fillRect(px, py + 16, TILE, TILE - 32); }
    ctx.fillStyle = 'rgba(90,70,45,0.35)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(px + 12 + speckle(x, y, i + 2) * (TILE - 24), py + 8 + speckle(x, y, i + 8) * (TILE - 16), 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (kind === 'B') {
      ctx.strokeStyle = 'rgba(60,52,40,0.6)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 4, py + 6, TILE - 8, TILE - 12);
    }
  } else {
    ctx.fillStyle = shade;
    ctx.fillRect(px, py, TILE, TILE);
    if ((x + y) % 2 === 0) { ctx.fillStyle = 'rgba(255,255,240,0.06)'; ctx.fillRect(px, py, TILE, TILE); }
    if (kind === 'F') { ctx.fillStyle = 'rgba(18,60,38,0.35)'; ctx.fillRect(px, py, TILE, TILE); }
    for (let i = 0; i < 3; i++) {
      if (speckle(x, y, i + 60) > 0.45) continue;
      ctx.fillStyle = ['#ffd9e8', '#fff3b0', '#ffffff'][i % 3];
      ctx.beginPath();
      ctx.arc(px + 10 + speckle(x, y, i + 70) * (TILE - 20), py + 10 + speckle(x, y, i + 80) * (TILE - 20), 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(px + 12 + speckle(x, y, i + 90) * (TILE - 24),
        py + 12 + speckle(x, y, i + 95) * (TILE - 24), 9 + speckle(x, y, i + 99) * 8, 5, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    for (let i = 0; i < 14; i++) {
      const gx = px + 6 + speckle(x, y, i + 3) * (TILE - 12);
      const gy = py + 8 + speckle(x, y, i + 11) * (TILE - 14);
      ctx.fillRect(gx, gy, 2, 5 + speckle(x, y, i + 20) * 5);
    }
  }

  if (kind === 'F') {
    for (let i = 0; i < 3; i++) {
      const tx = px + 16 + i * 18 + speckle(x, y, i + 30) * 6;
      const ty = py + TILE - 8 - (i % 2) * 8;
      const s = 0.85 + speckle(x, y, i + 40) * 0.4;
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(tx - 2, ty - 10 * s, 4, 10 * s);
      ctx.fillStyle = i % 2 ? '#2f6b45' : '#387a50';
      for (let layer = 0; layer < 3; layer++) {
        const wdt = (26 - layer * 6) * s;
        const top = ty - (18 + layer * 13) * s;
        ctx.beginPath();
        ctx.moveTo(tx - wdt / 2, top + 16 * s);
        ctx.lineTo(tx, top);
        ctx.lineTo(tx + wdt / 2, top + 16 * s);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (kind === 'H') {
    ctx.fillStyle = 'rgba(120,105,80,0.85)';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + TILE - 8);
    ctx.lineTo(px + TILE / 2, py + 12);
    ctx.lineTo(px + TILE - 6, py + TILE - 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,220,0.9)';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2 - 9, py + 24);
    ctx.lineTo(px + TILE / 2, py + 12);
    ctx.lineTo(px + TILE / 2 + 9, py + 24);
    ctx.lineTo(px + TILE / 2 + 3, py + 20);
    ctx.lineTo(px + TILE / 2 - 3, py + 22);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'M') {
    ctx.fillStyle = '#6d6a7d';
    ctx.beginPath();
    ctx.moveTo(px + 2, py + TILE - 4);
    ctx.lineTo(px + 22, py + 16);
    ctx.lineTo(px + 36, py + 34);
    ctx.lineTo(px + 50, py + 8);
    ctx.lineTo(px + TILE - 2, py + TILE - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e9ecf5';
    ctx.beginPath();
    ctx.moveTo(px + 43, py + 20);
    ctx.lineTo(px + 50, py + 8);
    ctx.lineTo(px + 57, py + 20);
    ctx.lineTo(px + 50, py + 16);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'T') {
    ctx.fillStyle = '#7a7468';
    ctx.fillRect(px + 12, py + 22, TILE - 24, TILE - 26);
    ctx.fillStyle = '#948d7e';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 12 + i * 12, py + 14, 8, 12);
    ctx.fillStyle = '#4a4238';
    ctx.fillRect(px + TILE / 2 - 6, py + TILE - 24, 12, 20);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 2);
    ctx.lineTo(px + TILE / 2 + 15, py + 8);
    ctx.lineTo(px + TILE / 2, py + 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4a4238';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 2);
    ctx.lineTo(px + TILE / 2, py + 22);
    ctx.stroke();
  } else if (kind === 'S') {
    ctx.strokeStyle = 'rgba(245,236,215,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,150,0.85)';
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2, 5 + Math.sin(t * 3 + x) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Terrain badge (top-right): shield = cover, chevron = high ground,
  // cross = healing ground, so terrain math reads at a glance.
  if (kind === 'F' || kind === 'H' || kind === 'T' || kind === 'S') {
    const bx = px + TILE - 11, by = py + 11;
    ctx.fillStyle = 'rgba(12,14,30,0.55)';
    ctx.beginPath(); ctx.arc(bx, by, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(232,182,76,0.85)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#ffd75e'; ctx.strokeStyle = '#ffd75e';
    if (kind === 'F') { // shield
      ctx.beginPath();
      ctx.moveTo(bx - 4, by - 5); ctx.lineTo(bx + 4, by - 5); ctx.lineTo(bx + 4, by + 1);
      ctx.quadraticCurveTo(bx + 4, by + 5, bx, by + 6.5);
      ctx.quadraticCurveTo(bx - 4, by + 5, bx - 4, by + 1);
      ctx.closePath(); ctx.fill();
    } else if (kind === 'H') { // up chevron
      ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx - 4.5, by + 2.5); ctx.lineTo(bx, by - 3.5); ctx.lineTo(bx + 4.5, by + 2.5); ctx.stroke();
    } else { // healing cross
      ctx.fillRect(bx - 1.8, by - 5, 3.6, 10); ctx.fillRect(bx - 5, by - 1.8, 10, 3.6);
    }
  }
  ctx.strokeStyle = 'rgba(15,18,36,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// One little figure per class: cloak/body in team colour, head, and the
// weapon or hat that names the class at a glance.
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, t = 0) {
  const team = unit.side === 'player' ? TEAL : CRIMSON;
  const accent = unit.hue || (unit.side === 'player' ? GOLD : '#5a2a3a');
  const bob = Math.sin(t * 3 + unit.id * 1.7) * 1.6 * scale;
  const flash = unit.flash > 0;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(scale, scale);
  // Shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 24, 17, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 24, 18, 7, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Cloak / body.
  const body = flash ? '#ffffff' : team;
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-13, 24);
  ctx.quadraticCurveTo(-15, -2, -7, -10);
  ctx.lineTo(7, -10);
  ctx.quadraticCurveTo(15, -2, 13, 24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = flash ? '#fff' : accent;
  ctx.fillRect(-13, 12, 26, 5);
  // Head.
  ctx.fillStyle = flash ? '#fff' : '#f0c8a0';
  ctx.beginPath();
  ctx.arc(0, -17, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a2438';
  ctx.beginPath();
  ctx.arc(-3.2, -17, 1.4, 0, Math.PI * 2);
  ctx.arc(3.2, -17, 1.4, 0, Math.PI * 2);
  ctx.fill();

  const cls = unit.cls;
  ctx.lineCap = 'round';
  if (cls === 'knight' || cls === 'brute' || cls === 'warlord') {
    // Helm with plume, shield and sword.
    ctx.fillStyle = flash ? '#fff' : '#c9cfdd';
    ctx.beginPath();
    ctx.arc(0, -19, 10, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-10, -19, 20, 4);
    ctx.strokeStyle = unit.boss ? '#ffd75e' : CRIMSON;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -29);
    ctx.quadraticCurveTo(8, -34, 13, -28);
    ctx.stroke();
    ctx.fillStyle = flash ? '#fff' : accent;
    rr(ctx, -22, -6, 13, 20, 4);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#e8ecf5';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(13, 2);
    ctx.lineTo(24, -14);
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(10, -1);
    ctx.lineTo(16, 4);
    ctx.stroke();
    if (unit.boss) {
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath();
      ctx.moveTo(-9, -30); ctx.lineTo(-6, -38); ctx.lineTo(-2, -31);
      ctx.lineTo(2, -39); ctx.lineTo(6, -31); ctx.lineTo(9, -38); ctx.lineTo(10, -29);
      ctx.closePath();
      ctx.fill();
    }
  } else if (cls === 'archer') {
    ctx.fillStyle = flash ? '#fff' : '#4a7a4a';
    ctx.beginPath();
    ctx.moveTo(-11, -20);
    ctx.quadraticCurveTo(0, -34, 11, -20);
    ctx.quadraticCurveTo(0, -25, -11, -20);
    ctx.fill();
    ctx.strokeStyle = '#8a6238';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(15, -2, 16, -1.25, 1.25);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,236,215,0.9)';
    ctx.lineWidth = 1.5;
    const bx = 15 + 16 * Math.cos(1.25);
    const by = 16 * Math.sin(1.25);
    ctx.beginPath();
    ctx.moveTo(bx, -2 - by);
    ctx.lineTo(bx, -2 + by);
    ctx.stroke();
  } else if (cls === 'mage' || cls === 'hexer') {
    ctx.fillStyle = flash ? '#fff' : (cls === 'mage' ? '#5a4390' : '#6e2a4a');
    ctx.beginPath();
    ctx.moveTo(-12, -20);
    ctx.lineTo(3, -42);
    ctx.lineTo(12, -20);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-14, -22, 28, 4);
    ctx.strokeStyle = '#8a6238';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(15, 20);
    ctx.lineTo(19, -18);
    ctx.stroke();
    const glow = 0.7 + Math.sin(t * 5 + unit.id) * 0.3;
    ctx.fillStyle = 'rgba(255,170,60,' + glow + ')';
    ctx.beginPath();
    ctx.arc(19, -22, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.arc(19, -22, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (cls === 'cleric') {
    ctx.strokeStyle = flash ? '#fff' : '#f2e6c9';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -30, 8, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.strokeStyle = '#c9a44c';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(16, 20);
    ctx.lineTo(16, -16);
    ctx.moveTo(9, -9);
    ctx.lineTo(23, -9);
    ctx.stroke();
  } else {
    // Scout / raider: hood and twin daggers.
    ctx.fillStyle = flash ? '#fff' : (cls === 'scout' ? '#2f6b5a' : '#7a3040');
    ctx.beginPath();
    ctx.arc(0, -18, 11, Math.PI * 0.95, Math.PI * 2.05);
    ctx.quadraticCurveTo(0, -12, -11, -16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e8ecf5';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-13, 4); ctx.lineTo(-21, -6);
    ctx.moveTo(13, 4); ctx.lineTo(21, -6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawOverlays(ctx, state, ui, t) {
  const cur = current(state);
  if (ui.reach && ui.mode === 'move') {
    for (const [k] of ui.reach) {
      const [x, y] = k.split(',').map(Number);
      if (cur && x === cur.x && y === cur.y) continue;
      const px = BX + x * TILE, py = BY + y * TILE;
      ctx.fillStyle = 'rgba(62,198,184,0.30)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(120,240,225,0.65)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
    }
    // Path preview to the hovered tile.
    if (ui.hover && ui.reach.has(key(ui.hover.x, ui.hover.y))) {
      const path = ui.reach.get(key(ui.hover.x, ui.hover.y)).path;
      ctx.strokeStyle = 'rgba(255,235,170,0.95)';
      ctx.lineWidth = 4;
      ctx.setLineDash([2, 9]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      path.forEach((p, i) => {
        const { cx, cy } = tileCenter(p.x, p.y);
        if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (ui.targets && (ui.mode === 'attack' || ui.mode === 'ability')) {
    for (const target of ui.targets) {
      const px = BX + target.x * TILE, py = BY + target.y * TILE;
      const pulse = 0.5 + Math.sin(t * 6) * 0.22;
      ctx.fillStyle = 'rgba(224,82,82,' + pulse * 0.55 + ')';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#ff8a7a';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
    }
  }
  if (ui.volleyTiles) {
    for (const tile of ui.volleyTiles) {
      const px = BX + tile.x * TILE, py = BY + tile.y * TILE;
      ctx.fillStyle = 'rgba(255,150,40,0.5)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,205,110,0.9)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
    }
    // The 3x3 blast footprint follows the cursor.
    if (ui.hover && ui.volleyTiles.some((t) => t.x === ui.hover.x && t.y === ui.hover.y)) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const px = BX + (ui.hover.x + dx) * TILE, py = BY + (ui.hover.y + dy) * TILE;
        ctx.fillStyle = 'rgba(255,90,40,0.45)';
        ctx.fillRect(px + 5, py + 5, TILE - 10, TILE - 10);
      }
      const { cx, cy } = tileCenter(ui.hover.x, ui.hover.y);
      ctx.strokeStyle = '#fff3d6';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 15, 0, Math.PI * 2);
      ctx.moveTo(cx - 22, cy); ctx.lineTo(cx + 22, cy);
      ctx.moveTo(cx, cy - 22); ctx.lineTo(cx, cy + 22);
      ctx.stroke();
    }
  }
  if (cur && cur.alive && !state.over) {
    const { cx, cy } = tileCenter(cur.x, cur.y);
    const bounce = Math.abs(Math.sin(t * 4)) * 6;
    ctx.fillStyle = cur.side === 'player' ? GOLD : CRIMSON;
    ctx.beginPath();
    ctx.moveTo(cx - 9, BY + cur.y * TILE - 4 - bounce);
    ctx.lineTo(cx + 9, BY + cur.y * TILE - 4 - bounce);
    ctx.lineTo(cx, BY + cur.y * TILE + 7 - bounce);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,150,0.9)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(BX + cur.x * TILE + 1.5, BY + cur.y * TILE + 1.5, TILE - 3, TILE - 3);
  }
  if (ui.cursor) {
    ctx.strokeStyle = 'rgba(245,236,215,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(BX + ui.cursor.x * TILE + 4.5, BY + ui.cursor.y * TILE + 4.5, TILE - 9, TILE - 9);
    ctx.setLineDash([]);
  }
}

function drawUnits(ctx, state, ui, t) {
  const sorted = [...state.units].filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const unit of sorted) {
    const cx = BX + unit.px * TILE + TILE / 2;
    const cy = BY + unit.py * TILE + TILE / 2 + 4;
    const dim = unit.acted && unit !== current(state);
    ctx.save();
    if (dim) ctx.globalAlpha = 0.55;
    if (unit.boss) { // boss aura so the warlord reads as the objective
      const pulse = 30 + Math.sin(t * 4) * 3;
      ctx.strokeStyle = 'rgba(255,215,94,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy + 26, pulse, 11, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,180,60,0.14)';
      ctx.beginPath(); ctx.arc(cx, cy - 6, 34, 0, Math.PI * 2); ctx.fill();
    }
    drawUnitFigure(ctx, unit, cx, cy, unit.boss ? 1.48 : 1.24, t);
    ctx.restore();
    // Class disc: one letter per class, team-coloured rim.
    const glyph = { knight: 'K', scout: 'S', archer: 'A', mage: 'M', cleric: '+',
      brute: 'B', raider: 'R', hexer: 'H', warlord: '★' }[unit.cls] || '?';
    ctx.fillStyle = 'rgba(12,14,30,0.88)';
    ctx.beginPath(); ctx.arc(cx - 26, cy + 6, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = unit.side === 'player' ? TEAL : CRIMSON; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, glyph, cx - 26, cy + 6.5, 11, '#fff', 'center', 900);
    // HP bar + status badges.
    const w = 52;
    const hx = cx - w / 2 + 4;
    const hy = BY + unit.py * TILE + TILE - 12;
    ctx.fillStyle = 'rgba(10,12,26,0.85)';
    rr(ctx, hx - 1.5, hy - 1.5, w + 3, 11, 4);
    ctx.fill();
    const frac = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#5fd68a' : frac > 0.25 ? '#e8b64c' : '#e05252';
    if (frac > 0) { rr(ctx, hx, hy, w * frac, 8, 4); ctx.fill(); }
    text(ctx, unit.hp + '', hx + w / 2, hy + 4.5, 10, '#fff', 'center', 900);
    let pipX = cx + 16;
    const badge = (sym, color) => {
      ctx.fillStyle = 'rgba(12,14,30,0.9)';
      ctx.beginPath(); ctx.arc(pipX, cy - 30, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.stroke();
      text(ctx, sym, pipX, cy - 29.5, 12, color, 'center', 900);
      pipX += 21;
    };
    if (unit.poison > 0) badge('☠', '#b6e36b');
    if (unit.stunned) badge('✦', '#ffd75e');
    if (unit.cd === 0 && unit.side === 'player' && !unit.acted) {
      text(ctx, '◆', cx + 26, cy - 30, 12, GOLD, 'center', 900);
    }
  }
}

// Enemy intent: dashed arrows from each foe to the target its AI plan
// actually chose (main.js computes ui.intent from planEnemy), with a
// label on the three most dangerous plans. The AI, made visible.
function drawIntent(ctx, state, ui) {
  const cur = current(state);
  if (!ui.intent || !cur || cur.side !== 'player' || state.over || ui.mode === 'ability') return;
  for (const plan of ui.intent) {
    if (!plan.from.alive || !plan.to || !plan.to.alive) continue;
    const a = tileCenter(plan.from.x, plan.from.y);
    const b = tileCenter(plan.to.x, plan.to.y);
    const mx = (a.cx + b.cx) / 2, my = Math.min(a.cy, b.cy) - 34;
    ctx.strokeStyle = 'rgba(255,90,80,0.75)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(a.cx, a.cy - 26);
    ctx.quadraticCurveTo(mx, my, b.cx, b.cy - 30);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2((b.cy - 30) - my, b.cx - mx);
    ctx.fillStyle = 'rgba(255,90,80,0.95)';
    ctx.beginPath();
    ctx.moveTo(b.cx, b.cy - 30);
    ctx.lineTo(b.cx - 11 * Math.cos(ang - 0.42), b.cy - 30 - 11 * Math.sin(ang - 0.42));
    ctx.lineTo(b.cx - 11 * Math.cos(ang + 0.42), b.cy - 30 - 11 * Math.sin(ang + 0.42));
    ctx.closePath(); ctx.fill();
    if (plan.label) {
      ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(plan.label).width + 16;
      const lx = Math.max(BX + 4, Math.min(BX + COLS * TILE - tw - 4, mx - tw / 2));
      const ly = Math.max(BY + 4, my - 26);
      rr(ctx, lx, ly, tw, 20, 10);
      ctx.fillStyle = 'rgba(60,14,20,0.92)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,120,110,0.9)'; ctx.lineWidth = 1.4; ctx.stroke();
      text(ctx, plan.label, lx + tw / 2, ly + 10.5, 11.5, '#ffd9d2', 'center', 800);
    }
  }
}

function drawHeader(ctx, state, ui) {
  panel(ctx, 12, 10, W - 24, 52, 14);
  text(ctx, '⚑ Emberfall Banner', 30, 37, 25, GOLD, 'left', 800);
  text(ctx, state.map.name, 330, 30, 17, INK, 'left', 700);
  text(ctx, state.map.objective, 330, 50, 13, '#b9c2dd', 'left', 500);
  const heroes = alive(state, 'player').length;
  const foes = alive(state, 'enemy').length;
  text(ctx, 'Round ' + state.round, 900, 37, 19, INK, 'center', 800);
  text(ctx, 'Banner ' + heroes + '  ·  Foes ' + foes, 1055, 37, 16, TEAL, 'center', 700);
  text(ctx, ui.muted ? 'M sound off' : 'M sound on', 1215, 37, 13, '#b9c2dd', 'center', 500);
}

function drawTurnOrder(ctx, state, t) {
  panel(ctx, 12, 68, W - 24, 50, 12);
  text(ctx, 'TURN ORDER', 28, 93, 12, GOLD, 'left', 800);
  text(ctx, 'fastest first', 28, 108, 10, '#8d97b8', 'left', 500);
  const cur = current(state);
  let x = 132;
  for (const unit of state.queue) {
    if (!unit.alive) continue;
    const isCur = unit === cur;
    const w = isCur ? 98 : 74;
    if (x + w > W - 24) break;
    rr(ctx, x, 74, w, 38, 9);
    ctx.fillStyle = isCur ? 'rgba(232,182,76,0.28)' : unit.acted ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.11)';
    ctx.fill();
    ctx.strokeStyle = isCur ? GOLD : unit.side === 'player' ? TEAL : CRIMSON;
    ctx.lineWidth = isCur ? 2.5 : 1.5;
    ctx.stroke();
    ctx.save();
    if (unit.acted && !isCur) ctx.globalAlpha = 0.45;
    drawUnitFigure(ctx, { ...unit, flash: 0 }, x + 20, 90, 0.52, t);
    ctx.restore();
    text(ctx, unit.name, x + 35, isCur ? 86 : 88, isCur ? 14 : 10.5, INK, 'left', 700);
    if (isCur) text(ctx, unit.side === 'player' ? 'your move' : 'enemy…', x + 35, 103, 11, GOLD, 'left', 600);
    else text(ctx, 'SPD ' + unit.spd, x + 35, 102, 9, '#8d97b8', 'left', 500);
    x += w + 8;
  }
}

function drawSidePanel(ctx, state, ui, t) {
  const x = 864;
  panel(ctx, x, BY, 392, ROWS * TILE, 14);
  const cur = current(state);
  const shown = (ui.forecast && cur) ? cur : (ui.inspect || cur);
  if (!shown) return;
  const cls = CLASSES[shown.cls];
  const team = shown.side === 'player' ? TEAL : CRIMSON;
  // Portrait + identity.
  rr(ctx, x + 16, BY + 14, 86, 86, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = team;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawUnitFigure(ctx, { ...shown, flash: 0 }, x + 59, BY + 58, 1.25, t);
  text(ctx, shown.name + (shown.boss ? '  ★' : ''), x + 116, BY + 30, 24, INK, 'left', 800);
  text(ctx, cls.label + ' · Lv ' + shown.level + (shown.side === 'player' ? ' · Banner' : ' · Enemy'),
    x + 116, BY + 54, 14, team, 'left', 700);
  // HP + XP bars.
  const barX = x + 116, barW = 248;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(ctx, barX, BY + 68, barW, 14, 6); ctx.fill();
  const frac = Math.max(0, shown.hp / shown.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#5fd68a' : frac > 0.25 ? GOLD : CRIMSON;
  if (frac > 0) { rr(ctx, barX, BY + 68, barW * frac, 14, 6); ctx.fill(); }
  text(ctx, 'HP ' + shown.hp + ' / ' + shown.maxHp, barX + barW / 2, BY + 75, 12, '#10142a', 'center', 800);
  if (shown.side === 'player') {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    rr(ctx, barX, BY + 88, barW, 8, 4); ctx.fill();
    ctx.fillStyle = '#9b7ede';
    if (shown.xp > 0) { rr(ctx, barX, BY + 88, barW * shown.xp / 100, 8, 4); ctx.fill(); }
    text(ctx, 'XP ' + shown.xp + ' / 100', barX + barW + 2, BY + 92, 10, '#b9c2dd', 'right', 600);
  }
  // Stat grid.
  const stats = [
    ['ATK', shown.atk], ['DEF', shown.def], ['MOVE', shown.move],
    ['RANGE', shown.minR === shown.maxR ? shown.maxR : shown.minR + '–' + shown.maxR],
    ['SPD', shown.spd], ['ABILITY', shown.cd === 0 ? 'ready ◆' : 'in ' + shown.cd],
  ];
  stats.forEach(([label, value], i) => {
    const sx = x + 20 + (i % 3) * 124;
    const sy = BY + 122 + Math.floor(i / 3) * 44;
    rr(ctx, sx, sy, 112, 36, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    text(ctx, label, sx + 56, sy + 11, 10, '#8d97b8', 'center', 700);
    text(ctx, String(value), sx + 56, sy + 26, 16, INK, 'center', 800);
  });
  // Ability card.
  const ay = BY + 218;
  rr(ctx, x + 16, ay, 360, 62, 10);
  ctx.fillStyle = shown.cd === 0 ? 'rgba(232,182,76,0.16)' : 'rgba(255,255,255,0.05)';
  ctx.fill();
  ctx.strokeStyle = shown.cd === 0 ? GOLD : 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, '◆ ' + cls.ability.name + (shown.cd > 0 ? '  (cooldown ' + shown.cd + ')' : ''), x + 30, ay + 17, 15, GOLD, 'left', 800);
  wrapText(ctx, cls.ability.desc, x + 30, ay + 38, 332, 13.5, '#cfd7ee');
  // Terrain under the shown unit / cursor.
  const ground = terrainAt(state, shown.x, shown.y);
  text(ctx, 'Ground: ' + ground.name + ' · DEF +' + ground.def + ' · avoid +' + ground.avo + '%' +
    (ground.heal ? ' · heals ' + ground.heal : '') + (ground.rangeBonus ? ' · +1 range' : ''),
    x + 20, ay + 82, 12.5, '#b9c2dd', 'left', 600);

  // Forecast or prompt.
  const fy = BY + 336;
  if (ui.forecast && cur) {
    const f = forecast(state, cur, ui.forecast);
    const back = forecast(state, ui.forecast, cur);
    rr(ctx, x + 16, fy - 24, 360, 68, 10);
    ctx.fillStyle = 'rgba(224,82,82,0.15)';
    ctx.fill();
    ctx.strokeStyle = CRIMSON;
    ctx.stroke();
    text(ctx, cur.name + '  →  ' + ui.forecast.name, x + 30, fy - 6, 16, INK, 'left', 800);
    text(ctx, 'Damage ' + f.damage + ' · Hit ' + f.hit + '% · Crit ' + f.crit + '%',
      x + 30, fy + 16, 14, '#ffd9a0', 'left', 700);
    const defGround = terrainAt(state, ui.forecast.x, ui.forecast.y);
    const spdEdge = (cur.spd - ui.forecast.spd) * 2;
    text(ctx, 'Hit: base 92 ' + (spdEdge >= 0 ? '+' : '−') + ' SPD ' + Math.abs(spdEdge) +
      (defGround.avo ? ' − ' + defGround.name + ' ' + defGround.avo : '') +
      ' · DMG vs DEF ' + ui.forecast.def + (defGround.def ? '+' + defGround.def : ''),
      x + 30, fy + 34, 11.5, '#aeb9d8', 'left', 600);
    text(ctx, ui.forecast.hp - f.damage <= 0 ? 'A killing blow!' :
      'Counter ≈ ' + Math.round(back.damage * 0.75) + ' if it survives',
      x + 228, fy - 6, 12, '#ffb3a0', 'left', 700);
  } else {
    text(ctx, ui.prompt || '', x + 20, fy + 8, 15, '#ffe9b0', 'left', 700);
    wrapText(ctx, ui.promptSub || '', x + 20, fy + 32, 352, 13.5, '#cfd7ee');
  }

  // Action buttons.
  for (const button of BUTTONS) {
    const enabled = ui.buttons && ui.buttons[button.id];
    rr(ctx, button.x, button.y, button.w, button.h, 10);
    ctx.fillStyle = enabled ? (ui.mode === button.id ? 'rgba(232,182,76,0.4)' : 'rgba(62,198,184,0.22)') : 'rgba(255,255,255,0.05)';
    ctx.fill();
    ctx.strokeStyle = enabled ? (ui.mode === button.id ? GOLD : TEAL) : 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    const label = button.id === 'ability' && cur ? CLASSES[cur.cls].ability.name : button.label;
    text(ctx, label, button.x + button.w / 2, button.y + 17, 15, enabled ? INK : '#6d7694', 'center', 800);
    text(ctx, button.hint, button.x + button.w / 2, button.y + 34, 10, enabled ? '#b9c2dd' : '#565e7a', 'center', 600);
  }

  // Battle log.
  const ly = 614;
  text(ctx, 'BATTLE LOG', x + 20, ly, 11, GOLD, 'left', 800);
  const lines = state.log.slice(-6).map((l) => l.length > 54 ? l.slice(0, 53) + '…' : l);
  lines.forEach((line, i) => {
    const hot = /critical|LEVEL|falls/.test(line) ? '#ffd75e'
      : /recovers|Mend|heal/.test(line) ? '#7fe6a8'
      : /hits|Poison|counters/.test(line) ? '#ffab9a' : null;
    text(ctx, line, x + 20, ly + 19 + i * 16.5, 12.5,
      hot || (i === lines.length - 1 ? INK : '#93a0c2'), 'left',
      i === lines.length - 1 || hot ? 700 : 500);
  });
}

function wrapText(ctx, str, x, y, maxW, size, color) {
  ctx.font = '500 ' + size + 'px "Segoe UI", system-ui, sans-serif';
  const words = String(str).split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, ly, size, color, 'left', 500);
      line = word;
      ly += size + 5;
    } else line = trial;
  }
  if (line) text(ctx, line, x, ly, size, color, 'left', 500);
}

function drawFx(ctx, ui, t) {
  for (const p of ui.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const proj of ui.projectiles) {
    ctx.strokeStyle = proj.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(proj.x - proj.vx * 0.05, proj.y - proj.vy * 0.05);
    ctx.lineTo(proj.x, proj.y);
    ctx.stroke();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const floater of ui.floaters) {
    ctx.globalAlpha = Math.min(1, floater.life * 1.6);
    text(ctx, floater.text, floater.x, floater.y, floater.size, floater.color, 'center', 900);
  }
  ctx.globalAlpha = 1;
}

function drawBanner(ctx, state, ui) {
  if (!ui.banner) return;
  const a = Math.min(1, ui.bannerT * 3, (1.6 - ui.bannerT) * 2);
  ctx.save();
  ctx.globalAlpha = Math.max(0, a);
  panel(ctx, W / 2 - 300, 300, 600, 104, 16);
  text(ctx, ui.banner.title, W / 2, 338, 38, GOLD, 'center', 900);
  text(ctx, ui.banner.sub || '', W / 2, 376, 16, INK, 'center', 600);
  ctx.restore();
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(8,10,24,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 290, 130, 700, 540, 18);
  text(ctx, 'How to play', 640, 172, 32, GOLD, 'center', 900);
  const lines = [
    'Units activate fastest-first — watch the TURN ORDER strip.',
    'On a hero\'s activation: click a teal tile to move, then',
    'click a red foe to attack, or press Q for the signature ability.',
    '',
    'Archers and mages strike at range 2–3 and cannot hit adjacent foes.',
    'Pinewood and forts blunt damage; high ground adds +1 range.',
    'Surviving defenders counterattack. Kills earn XP and levels.',
    'Win by routing every foe. Lose if the whole banner falls.',
    '',
    'Mouse: move / attack / inspect      Arrows + Enter: cursor play',
    'A attack · Q ability · Space wait · Esc undo · Tab inspect next',
    'H help · M mute · R restart map',
  ];
  lines.forEach((line, i) => text(ctx, line, 640, 218 + i * 30, 17, INK, 'center', 550));
  text(ctx, 'Click or press H to close', 640, 632, 14, '#b9c2dd', 'center', 600);
}

function drawOver(ctx, state, ui) {
  if (!state.over) return;
  ctx.fillStyle = 'rgba(8,10,24,0.62)';
  ctx.fillRect(0, 0, W, H);
  const victory = state.over === 'victory';
  const lastMap = state.mapIndex >= 2;
  panel(ctx, 320, 182, 640, 418, 20);
  text(ctx, victory ? (lastMap ? '★ THE KEEP IS YOURS ★' : '★ VICTORY ★') : 'THE BANNER FALLS',
    640, 240, 38, victory ? GOLD : CRIMSON, 'center', 900);
  text(ctx, victory ? state.map.name + ' is won in ' + state.round + ' rounds.'
    : 'The company is scattered at ' + state.map.name + '.',
    640, 280, 17, INK, 'center', 600);
  // Campaign path: chapters lit as they fall, XP carried between them.
  const chapters = ['I · Ford', 'II · Shrine', 'III · Keep'];
  ctx.strokeStyle = 'rgba(232,182,76,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(460, 322); ctx.lineTo(820, 322); ctx.stroke();
  chapters.forEach((name, i) => {
    const cx = 460 + i * 180;
    const done = victory ? i <= state.mapIndex : i < state.mapIndex;
    ctx.fillStyle = done ? GOLD : 'rgba(255,255,255,0.15)';
    ctx.beginPath(); ctx.arc(cx, 322, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = done ? '#ffe9b0' : 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    if (done) text(ctx, '✓', cx, 322.5, 14, '#2a1f08', 'center', 900);
    text(ctx, name, cx, 346, 13, done ? '#ffe9b0' : '#8d97b8', 'center', 700);
  });
  const heroes = state.units.filter((u) => u.side === 'player');
  heroes.forEach((hero, i) => {
    const hx = 430 + i * 105;
    drawUnitFigure(ctx, { ...hero, flash: 0 }, hx, 408, 1.05, ui.t);
    text(ctx, hero.name, hx, 450, 14, hero.alive ? INK : '#6d7694', 'center', 700);
    text(ctx, hero.alive ? 'Lv ' + hero.level + ' · HP ' + hero.hp : 'fallen', hx, 469, 11.5, '#b9c2dd', 'center', 600);
    if (hero.alive) { // XP carried into the next chapter
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      rr(ctx, hx - 38, 480, 76, 8, 4); ctx.fill();
      ctx.fillStyle = '#9b7ede';
      if (hero.xp > 0) { rr(ctx, hx - 38, 480, 76 * hero.xp / 100, 8, 4); ctx.fill(); }
      text(ctx, 'XP ' + hero.xp, hx, 498, 10.5, '#c4b2ee', 'center', 700);
    }
  });
  text(ctx, 'Foes routed ' + state.kills + ' · Heroes fallen ' + state.losses +
    (victory && !lastMap ? ' · levels & XP carry on' : ''),
    640, 522, 15, '#cfd7ee', 'center', 650);
  rr(ctx, 490, 538, 300, 46, 12);
  ctx.fillStyle = 'rgba(232,182,76,0.35)';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, victory && !lastMap ? 'March on — next battle ▸' : 'Play again (Enter)',
    640, 561, 17, INK, 'center', 800);
}

export function draw(ctx, state, ui) {
  const t = ui.t;
  ctx.save();
  if (ui.shake > 0) {
    ctx.translate((Math.random() - 0.5) * ui.shake, (Math.random() - 0.5) * ui.shake);
  }
  drawSky(ctx, state, t);
  drawHeader(ctx, state, ui);
  drawTurnOrder(ctx, state, t);
  // Board frame + tiles.
  rr(ctx, BX - 8, BY - 8, COLS * TILE + 16, ROWS * TILE + 16, 14);
  ctx.fillStyle = 'rgba(12,14,30,0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,182,76,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, state, x, y, t);
  drawOverlays(ctx, state, ui, t);
  drawUnits(ctx, state, ui, t);
  drawIntent(ctx, state, ui);
  drawFx(ctx, ui, t);
  drawSidePanel(ctx, state, ui, t);
  text(ctx, 'Click teal tile to move · red foe to attack · Q ability · Space wait · H help',
    BX + COLS * TILE / 2, BY + ROWS * TILE + 34, 13.5, '#aeb9d8', 'center', 600);
  drawBanner(ctx, state, ui);
  if (ui.help) drawHelp(ctx);
  drawOver(ctx, state, ui);
  ctx.restore();
  // Soft vignette.
  const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}
