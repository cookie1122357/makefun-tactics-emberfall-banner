// Emberfall Banner — canvas renderer. Paints the battlefield (procedural
// terrain, trees, river, keep), the units as little class-silhouette
// figures, movement/range overlays, the turn-order strip, unit cards,
// combat forecast, action buttons and the battle log. No image assets:
// every pixel is drawn here. Systems on screen: speed-ordered turn queue,
// enemy-intent arrows (the AI's actual plan, previewed), terrain badges
// (cover / high ground / healing), forecast math breakdown, status pips,
// floating damage, and the campaign path with carried XP on victory.

import { COLS, ROWS, CLASSES, TERRAIN, HEROES, SKILL_TREES, MAPS } from './data.js';
import { terrainAt, current, alive, forecast, key } from './engine.js';

export const W = 1280;
export const H = 800;
export const TILE = 68;
export const BX = 24;
export const BY = 126;
export const tileCenter = (x, y) => ({ cx: BX + x * TILE + TILE / 2, cy: BY + y * TILE + TILE / 2 });

// Clickable action buttons in the right panel (main.js hit-tests these).
export const BUTTONS = [
  { id: 'attack', label: 'Attack', hint: 'A', x: 884, y: 524, w: 172, h: 42 },
  { id: 'ability', label: 'Ability', hint: 'Q', x: 1068, y: 524, w: 172, h: 42 },
  { id: 'wait', label: 'Wait', hint: 'Space', x: 884, y: 572, w: 172, h: 42 },
  { id: 'undo', label: 'Undo move', hint: 'Esc', x: 1068, y: 572, w: 172, h: 42 },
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
    const ggrad = ctx.createLinearGradient(px, py, px + TILE, py + TILE);
    ggrad.addColorStop(0, shade); ggrad.addColorStop(1, ground[(Math.floor(speckle(x, y, 1) * 3) + 1) % 3]);
    ctx.fillStyle = ggrad;
    ctx.fillRect(px, py, TILE, TILE);
    // Organic light/shade patches spilling across tile edges (kills the
    // checkerboard look) plus a soft top bevel per tile.
    ctx.fillStyle = 'rgba(255,250,200,0.10)';
    ctx.beginPath();
    ctx.ellipse(px + speckle(x, y, 41) * TILE, py + speckle(x, y, 42) * TILE,
      26 + speckle(x, y, 43) * 22, 13 + speckle(x, y, 44) * 10, speckle(x, y, 45) * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(10,40,20,0.13)';
    ctx.beginPath();
    ctx.ellipse(px + speckle(x, y, 46) * TILE, py + speckle(x, y, 47) * TILE,
      20 + speckle(x, y, 48) * 18, 10 + speckle(x, y, 49) * 8, speckle(x, y, 50) * 3, 0, Math.PI * 2);
    ctx.fill();
    if (kind === 'F') { ctx.fillStyle = 'rgba(10,50,30,0.38)'; ctx.fillRect(px, py, TILE, TILE); }
    // Bush / rock / mushroom props so no tile reads as empty.
    const prop = speckle(x, y, 55);
    if (kind === '.' && prop > 0.62) {
      const bx2 = px + 14 + speckle(x, y, 56) * (TILE - 28);
      const by2 = py + TILE - 12 - speckle(x, y, 57) * 16;
      if (prop > 0.86) { // grey boulder with highlight
        ctx.fillStyle = '#8d93a5';
        ctx.beginPath(); ctx.ellipse(bx2, by2, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c3c9d8';
        ctx.beginPath(); ctx.ellipse(bx2 - 3, by2 - 3, 6, 4, -0.4, 0, Math.PI * 2); ctx.fill();
      } else { // leafy bush with berries
        for (const [ox, oy, r] of [[-7, 0, 8], [0, -5, 10], [7, 0, 8]]) {
          ctx.fillStyle = oy ? '#2f7a44' : '#256b3a';
          ctx.beginPath(); ctx.arc(bx2 + ox, by2 + oy, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#ff8fab';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(bx2 - 7 + speckle(x, y, 60 + i) * 14, by2 - 8 + speckle(x, y, 65 + i) * 10, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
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
    ctx.fillStyle = 'rgba(220,255,190,0.22)';
    for (let i = 0; i < 26; i++) {
      const gx = px + 6 + speckle(x, y, i + 3) * (TILE - 12);
      const gy = py + 8 + speckle(x, y, i + 11) * (TILE - 14);
      ctx.fillRect(gx, gy, 2, 5 + speckle(x, y, i + 20) * 5);
    }
  }

  if (kind === 'F') {
    for (let i = 0; i < 3; i++) {
      const tx = px + 16 + i * 18 + speckle(x, y, i + 30) * 6;
      const ty = py + TILE - 8 - (i % 2) * 8;
      const s = 1.05 + speckle(x, y, i + 40) * 0.45;
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(tx - 2, ty - 10 * s, 4, 10 * s);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(tx, ty + 2, 15 * s, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = i % 2 ? '#1e6b3c' : '#27854c';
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
  ctx.strokeStyle = 'rgba(15,18,36,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(px, py, TILE, 2);
}

// One little figure per class, drawn like a painted miniature: flowing
// cape, legs and boots, armoured torso in class colours (not one team
// blob), hair/face, and an oversized weapon that names the class at
// thumbnail size. Dark outline everywhere so figures pop off terrain.
const CLASS_COLORS = {
  knight: ['#3a6fd8', '#274b96'], scout: ['#1fa37c', '#116b52'],
  archer: ['#58a83c', '#386e24'], mage: ['#7a4fd0', '#4e2f8f'],
  cleric: ['#e8dcc0', '#b8a67e'], brute: ['#a83232', '#6e1d1d'],
  raider: ['#c04a3a', '#7d2a20'], hexer: ['#8e2a5e', '#57173a'],
  warlord: ['#5a2a7a', '#33154a'],
};
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, t = 0) {
  const team = unit.side === 'player' ? TEAL : CRIMSON;
  const [main, dark] = CLASS_COLORS[unit.cls] || [team, team];
  const accent = unit.hue || (unit.side === 'player' ? GOLD : '#ffd75e');
  const bob = Math.sin(t * 3 + unit.id * 1.7) * 1.6 * scale;
  const sway = Math.sin(t * 2.2 + unit.id) * 2;
  const flash = unit.flash > 0;
  const C = (c) => (flash ? '#ffffff' : c);
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  // Ground shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath(); ctx.ellipse(0, 26, 19, 6.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = team; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 26, 19, 7, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.ellipse(0, 26, 15.5, 5.2, 0, 0, Math.PI * 2); ctx.stroke();
  // Cape flowing behind.
  ctx.fillStyle = C(dark);
  ctx.beginPath();
  ctx.moveTo(-8, -12);
  ctx.quadraticCurveTo(-20 + sway, 4, -15 + sway, 25);
  ctx.quadraticCurveTo(-6, 20, -3, 24);
  ctx.lineTo(4, -8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,24,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Legs + boots.
  ctx.fillStyle = C('#3a3448');
  ctx.fillRect(-9, 12, 7, 12); ctx.fillRect(3, 12, 7, 12);
  ctx.fillStyle = C('#241f30');
  ctx.fillRect(-11, 22, 10, 5); ctx.fillRect(2, 22, 10, 5);
  // Torso armour with chest plate, belt and trim.
  const grad = ctx.createLinearGradient(-14, -14, 14, 16);
  grad.addColorStop(0, C(main)); grad.addColorStop(1, C(dark));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-13, 15);
  ctx.quadraticCurveTo(-15, -6, -8, -13);
  ctx.lineTo(8, -13);
  ctx.quadraticCurveTo(15, -6, 13, 15);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,24,0.7)'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = C('rgba(255,255,255,0.28)');
  ctx.beginPath();
  ctx.moveTo(-8, -12); ctx.lineTo(0, -12); ctx.lineTo(-2, 6); ctx.lineTo(-10, 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = C(accent);
  ctx.fillRect(-13, 8, 26, 4.5);
  ctx.fillStyle = C('#2a2438'); ctx.fillRect(-3, 7.5, 6, 5.5);
  ctx.fillStyle = C('#ffd75e'); ctx.fillRect(-1.6, 8.8, 3.2, 3);
  // Shoulder pauldrons.
  for (const sx of [-13, 13]) {
    ctx.fillStyle = C(accent);
    ctx.beginPath(); ctx.arc(sx, -9, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(10,10,24,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // Head, hair, face.
  ctx.fillStyle = C('#f2c79b');
  ctx.beginPath(); ctx.arc(0, -20, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,24,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#2a2438';
  ctx.beginPath(); ctx.arc(-3.4, -20, 1.5, 0, Math.PI * 2); ctx.arc(3.4, -20, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,70,50,0.8)'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(0, -16.5, 2.6, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = C('rgba(240,120,110,0.5)');
  ctx.beginPath(); ctx.arc(-6, -16.5, 2.2, 0, Math.PI * 2); ctx.arc(6, -16.5, 2.2, 0, Math.PI * 2); ctx.fill();

  const cls = unit.cls;
  ctx.lineCap = 'round';
  if (cls === 'knight' || cls === 'brute' || cls === 'warlord') {
    ctx.fillStyle = C('#d5dbe8');
    ctx.beginPath(); ctx.arc(0, -22, 10.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(-10.5, -23, 21, 4.5);
    ctx.strokeStyle = 'rgba(10,10,24,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.strokeStyle = C(unit.boss ? '#ffd75e' : '#e05252'); ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, -32); ctx.quadraticCurveTo(9, -38, 15, -30); ctx.stroke();
    // Tower shield with banner emblem.
    ctx.fillStyle = C(accent);
    ctx.beginPath();
    ctx.moveTo(-25, -10); ctx.lineTo(-11, -10); ctx.lineTo(-11, 8);
    ctx.quadraticCurveTo(-11, 17, -18, 20);
    ctx.quadraticCurveTo(-25, 17, -25, 8);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#2a2438'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C(main);
    ctx.beginPath(); ctx.moveTo(-18, -6); ctx.lineTo(-13.5, 1); ctx.lineTo(-18, 8); ctx.lineTo(-22.5, 1); ctx.closePath(); ctx.fill();
    // Big sword.
    ctx.strokeStyle = C('#eef2fa'); ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(14, 4); ctx.lineTo(27, -18); ctx.stroke();
    ctx.strokeStyle = C('#ffd75e'); ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(10, -1); ctx.lineTo(18, 6); ctx.stroke();
    if (unit.boss) {
      ctx.fillStyle = C('#ffd75e');
      ctx.beginPath();
      ctx.moveTo(-10, -33); ctx.lineTo(-7, -43); ctx.lineTo(-3, -34);
      ctx.lineTo(1, -44); ctx.lineTo(5, -34); ctx.lineTo(9, -43); ctx.lineTo(11, -32);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a6414'; ctx.lineWidth = 1.4; ctx.stroke();
    }
  } else if (cls === 'archer') {
    ctx.fillStyle = C('#2f6b2f');
    ctx.beginPath();
    ctx.moveTo(-12, -23); ctx.quadraticCurveTo(0, -38, 12, -23);
    ctx.quadraticCurveTo(0, -29, -12, -23); ctx.fill();
    ctx.strokeStyle = 'rgba(10,10,24,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.strokeStyle = C('#8a6238'); ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(16, -3, 19, -1.3, 1.3); ctx.stroke();
    ctx.strokeStyle = 'rgba(245,236,215,0.95)'; ctx.lineWidth = 1.6;
    const bx = 16 + 19 * Math.cos(1.3), by = 19 * Math.sin(1.3);
    ctx.beginPath(); ctx.moveTo(bx, -3 - by); ctx.lineTo(bx - 5, -3); ctx.lineTo(bx, -3 + by); ctx.stroke();
    ctx.strokeStyle = C('#ffe9b0'); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(bx - 5, -3); ctx.lineTo(bx + 9, -3); ctx.stroke();
    // Quiver on the back.
    ctx.fillStyle = C('#7a4a28'); rr(ctx, -19, -14, 7, 16, 3); ctx.fill();
    ctx.strokeStyle = C('#ffe9b0'); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-17, -14); ctx.lineTo(-19, -21); ctx.moveTo(-14, -14); ctx.lineTo(-14, -22); ctx.stroke();
  } else if (cls === 'mage' || cls === 'hexer') {
    ctx.fillStyle = C(cls === 'mage' ? '#5a4390' : '#6e2a4a');
    ctx.beginPath(); ctx.moveTo(-13, -23); ctx.lineTo(4, -47); ctx.lineTo(13, -23); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(10,10,24,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillRect(-15, -25, 30, 4.5);
    ctx.fillStyle = C('#ffd75e');
    ctx.beginPath(); ctx.arc(2, -34, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C('#8a6238'); ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(16, 22); ctx.lineTo(21, -20); ctx.stroke();
    const glow = 0.75 + Math.sin(t * 5 + unit.id) * 0.25;
    ctx.fillStyle = 'rgba(255,150,40,' + glow * 0.4 + ')';
    ctx.beginPath(); ctx.arc(21, -25, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,170,60,' + glow + ')';
    ctx.beginPath(); ctx.arc(21, -25, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath(); ctx.arc(21, -25, 3, 0, Math.PI * 2); ctx.fill();
  } else if (cls === 'cleric') {
    ctx.fillStyle = C('#a86a3a');
    ctx.beginPath(); ctx.arc(0, -24, 9.5, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = C('#ffe9b0'); ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.ellipse(0, -35, 9, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = C('#c9a44c'); ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(17, 22); ctx.lineTo(17, -20); ctx.stroke();
    ctx.fillStyle = C('#ffd75e');
    ctx.beginPath(); ctx.arc(17, -24, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6414'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = C('#fff3d6'); ctx.fillRect(15.6, -28, 2.8, 8); ctx.fillRect(13, -25.4, 8, 2.8);
  } else {
    // Scout / raider: deep hood, scarf, twin daggers.
    ctx.fillStyle = C(cls === 'scout' ? '#14532d' : '#5e1f2a');
    ctx.beginPath();
    ctx.arc(0, -21, 11.5, Math.PI * 0.98, Math.PI * 2.02);
    ctx.quadraticCurveTo(0, -26, -11.5, -21);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(-12.5, -24, 4, 13); ctx.fillRect(8.5, -24, 4, 13);
    ctx.strokeStyle = 'rgba(10,10,24,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = C(accent); ctx.fillRect(-9, -13, 18, 4.5);
    ctx.strokeStyle = C('#eef2fa'); ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(-14, 5); ctx.lineTo(-24, -7);
    ctx.moveTo(14, 5); ctx.lineTo(24, -7);
    ctx.stroke();
    ctx.strokeStyle = C('#ffd75e'); ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-16, 1); ctx.lineTo(-11, 7); ctx.moveTo(16, 1); ctx.lineTo(11, 7); ctx.stroke();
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
    drawUnitFigure(ctx, unit, cx, cy - 4, unit.boss ? 1.62 : 1.38, t);
    ctx.restore();
    if (unit.side === 'player' || unit.boss) {
      ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
      const nw = ctx.measureText(unit.name).width + 14;
      rr(ctx, cx - nw / 2, cy - 62, nw, 17, 8);
      ctx.fillStyle = unit.boss ? 'rgba(70,20,60,0.92)' : 'rgba(10,40,44,0.88)';
      ctx.fill();
      ctx.strokeStyle = unit.boss ? '#ffd75e' : TEAL; ctx.lineWidth = 1.3; ctx.stroke();
      text(ctx, unit.name, cx, cy - 53.5, 11, unit.boss ? '#ffd75e' : '#d9fff8', 'center', 800);
    }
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
  text(ctx, 'Round ' + state.round, 872, 37, 19, INK, 'center', 800);
  text(ctx, 'Banner ' + heroes + '  ·  Foes ' + foes, 1006, 37, 16, TEAL, 'center', 700);
  text(ctx, 'C map · G company', 1172, 37, 12.5, '#b9c2dd', 'center', 550);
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
  const pgrad = ctx.createLinearGradient(x, BY, x, BY + 100);
  pgrad.addColorStop(0, shown.side === 'player' ? '#2a4a7a' : '#5a2438');
  pgrad.addColorStop(1, '#141830');
  ctx.fillStyle = pgrad;
  ctx.fill();
  ctx.save(); rr(ctx, x + 16, BY + 14, 86, 86, 12); ctx.clip();
  ctx.fillStyle = 'rgba(255,220,150,0.8)';
  ctx.beginPath(); ctx.arc(x + 82, BY + 34, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(16,20,44,0.85)';
  ctx.beginPath();
  ctx.moveTo(x + 16, BY + 100); ctx.lineTo(x + 44, BY + 58); ctx.lineTo(x + 66, BY + 82);
  ctx.lineTo(x + 86, BY + 62); ctx.lineTo(x + 102, BY + 100); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = team;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawUnitFigure(ctx, { ...shown, flash: 0 }, x + 59, BY + 58, 1.25, t);
  text(ctx, shown.name + (shown.boss ? '  ★' : ''), x + 116, BY + 30, 24, INK, 'left', 800);
  text(ctx, cls.label + ' · Lv ' + shown.level + (shown.title ? ' · ' + shown.title : shown.side === 'player' ? ' · Banner' : ' · Enemy'),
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
    const sy = BY + 110 + Math.floor(i / 3) * 40;
    rr(ctx, sx, sy, 112, 34, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    text(ctx, label, sx + 56, sy + 11, 10, '#8d97b8', 'center', 700);
    text(ctx, String(value), sx + 56, sy + 26, 16, INK, 'center', 800);
  });
  // Ability card.
  const ay = BY + 192;
  rr(ctx, x + 16, ay, 360, 54, 10);
  ctx.fillStyle = shown.cd === 0 ? 'rgba(232,182,76,0.16)' : 'rgba(255,255,255,0.05)';
  ctx.fill();
  ctx.strokeStyle = shown.cd === 0 ? GOLD : 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, '◆ ' + cls.ability.name + (shown.cd > 0 ? '  (cooldown ' + shown.cd + ')' : ''), x + 30, ay + 17, 15, GOLD, 'left', 800);
  wrapText(ctx, cls.ability.desc, x + 30, ay + 38, 332, 13.5, '#cfd7ee');
  // Equipment line + terrain + skill-tree mini nodes: depth at a glance.
  if (shown.gear) {
    text(ctx, '⚔ ' + shown.gear.weapon + ' · ' + shown.gear.armour + ' (' + shown.gear.bonusText + ')',
      x + 20, ay + 68, 12, '#ffd9a0', 'left', 700);
  }
  const ground = terrainAt(state, shown.x, shown.y);
  text(ctx, 'Ground: ' + ground.name + ' · DEF +' + ground.def + ' · avoid +' + ground.avo + '%' +
    (ground.heal ? ' · heals ' + ground.heal : '') + (ground.rangeBonus ? ' · +1 range' : ''),
    x + 20, ay + 86, 12, '#b9c2dd', 'left', 600);
  const tree = SKILL_TREES[shown.cls];
  if (tree) {
    text(ctx, 'SKILL TREE', x + 20, ay + 108, 10, GOLD, 'left', 800);
    tree.forEach((node, i) => {
      const nx = x + 108 + i * 92;
      const unlocked = shown.level >= node.lv;
      if (i > 0) {
        ctx.strokeStyle = unlocked ? GOLD : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(nx - 92 + 13, ay + 108); ctx.lineTo(nx - 13, ay + 108); ctx.stroke();
      }
      ctx.fillStyle = unlocked ? GOLD : 'rgba(255,255,255,0.14)';
      ctx.beginPath(); ctx.arc(nx, ay + 108, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = unlocked ? '#ffe9b0' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
      text(ctx, unlocked ? '◆' : 'Lv' + node.lv, nx, ay + 108.5, unlocked ? 12 : 9,
        unlocked ? '#2a1f08' : '#b9c2dd', 'center', 900);
      text(ctx, node.name, nx, ay + 128, 9.5, unlocked ? '#ffe9b0' : '#8d97b8', 'center', 700);
    });
  }

  // Forecast or prompt.
  const fy = BY + 348;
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
  const ly = 626;
  text(ctx, 'BATTLE LOG', x + 20, ly, 11, GOLD, 'left', 800);
  const lines = state.log.slice(-5).map((l) => l.length > 54 ? l.slice(0, 53) + '…' : l);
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

// --- Campaign map / title screen -------------------------------------------
// A painted war-map: dawn ford, dusk shrine and the night keep on one
// winding road, the five heroes mustered below, and the systems of the
// game named in chips. This is the opening screen (C in battle returns).
function drawCampaign(ctx, state, ui, t) {
  const sky = ctx.createLinearGradient(0, 0, W, 0);
  sky.addColorStop(0, '#f7b267'); sky.addColorStop(0.45, '#c65d7b');
  sky.addColorStop(0.75, '#3a3f6e'); sky.addColorStop(1, '#141830');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // Sun low over the ford, moon over the keep, stars in the night third.
  ctx.fillStyle = 'rgba(255,220,150,0.35)';
  ctx.beginPath(); ctx.arc(190, 150, 74, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe3a3';
  ctx.beginPath(); ctx.arc(190, 150, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2ecd8';
  ctx.beginPath(); ctx.arc(1120, 108, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#23264a';
  ctx.beginPath(); ctx.arc(1106, 98, 26, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 70; i++) {
    const sx = 760 + speckle(i, 21, 3) * 500, sy = speckle(i, 22, 3) * 300;
    ctx.fillStyle = 'rgba(255,255,240,' + (0.35 + speckle(i, 23, 3) * 0.6) + ')';
    ctx.fillRect(sx, sy, 2.2, 2.2);
  }
  // Layered mountain ridges.
  for (const [base, color, amp] of [[330, 'rgba(70,52,96,0.75)', 130], [400, 'rgba(44,40,76,0.9)', 100]]) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, base);
    for (let i = 0; i <= 20; i++) {
      ctx.lineTo((W / 20) * i, base - speckle(i, base, 7) * amp);
    }
    ctx.lineTo(W, base); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  }
  // Rolling ground with a river sweeping to the ford.
  const ground = ctx.createLinearGradient(0, 400, 0, H);
  ground.addColorStop(0, '#4c7a4a'); ground.addColorStop(0.55, '#33513f'); ground.addColorStop(1, '#1c2a33');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, 452);
  ctx.quadraticCurveTo(320, 408, 640, 448);
  ctx.quadraticCurveTo(960, 488, W, 440);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(110,190,235,0.85)'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(60, 800); ctx.quadraticCurveTo(150, 640, 215, 520); ctx.quadraticCurveTo(255, 448, 240, 400);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(220,245,255,0.7)'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(72, 790); ctx.quadraticCurveTo(158, 645, 220, 525);
  ctx.stroke();
  // Pine forests scattered on the hills.
  for (let i = 0; i < 46; i++) {
    const fx = speckle(i, 31, 5) * W, fy = 470 + speckle(i, 32, 5) * 250;
    const s = 0.7 + speckle(i, 33, 5) * 0.9;
    ctx.fillStyle = i % 2 ? '#1e5c38' : '#276e44';
    for (let layer = 0; layer < 3; layer++) {
      const wdt = (30 - layer * 7) * s, top = fy - (20 + layer * 14) * s;
      ctx.beginPath();
      ctx.moveTo(fx - wdt / 2, top + 18 * s); ctx.lineTo(fx, top); ctx.lineTo(fx + wdt / 2, top + 18 * s);
      ctx.closePath(); ctx.fill();
    }
  }
  // The campaign road: dashed gold route through the three chapters.
  const nodes = [
    { x: 238, y: 512, name: 'I · Millbrook Ford', sub: 'Dawn — rout the raiders', icon: 'bridge' },
    { x: 640, y: 452, name: 'II · The Sunken Shrine', sub: 'Dusk — break the hexers’ ring', icon: 'shrine' },
    { x: 1035, y: 500, name: 'III · Emberfall Keep', sub: 'Night — defeat Warlord Vesskar', icon: 'keep' },
  ];
  ctx.strokeStyle = 'rgba(255,215,120,0.95)'; ctx.lineWidth = 4.5;
  ctx.setLineDash([12, 10]); ctx.lineDashOffset = -t * 26;
  ctx.beginPath();
  ctx.moveTo(90, 640);
  ctx.quadraticCurveTo(170, 560, nodes[0].x, nodes[0].y);
  ctx.quadraticCurveTo(430, 420, nodes[1].x, nodes[1].y);
  ctx.quadraticCurveTo(850, 420, nodes[2].x, nodes[2].y);
  ctx.stroke(); ctx.setLineDash([]);
  nodes.forEach((node, i) => {
    const done = i < state.mapIndex || (state.over === 'victory' && i <= state.mapIndex);
    const here = i === state.mapIndex && state.over !== 'victory';
    // Landmark miniature.
    ctx.save(); ctx.translate(node.x, node.y - 34);
    if (node.icon === 'bridge') {
      ctx.fillStyle = '#8d8578'; ctx.fillRect(-46, 6, 92, 12);
      ctx.strokeStyle = '#5e5648'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 18, 26, Math.PI, 0); ctx.stroke();
      for (let k = -2; k <= 2; k++) ctx.fillRect(k * 18 - 2, -8, 4, 16);
      ctx.fillStyle = '#e8b64c';
      ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(24, -27); ctx.lineTo(0, -20); ctx.closePath(); ctx.fill();
      ctx.fillRect(-1.5, -34, 3, 28);
    } else if (node.icon === 'shrine') {
      for (const ox of [-34, -12, 12, 34]) {
        ctx.fillStyle = '#cfd4e2'; ctx.fillRect(ox - 5, -26, 10, 44);
        ctx.fillStyle = '#9aa2b8'; ctx.fillRect(ox - 7, -32, 14, 7);
      }
      ctx.fillStyle = '#e8e2d2'; ctx.fillRect(-48, -42, 96, 10);
      ctx.beginPath(); ctx.moveTo(-52, -42); ctx.lineTo(0, -64); ctx.lineTo(52, -42); ctx.closePath(); ctx.fill();
      const glow = 0.6 + Math.sin(t * 3) * 0.3;
      ctx.fillStyle = 'rgba(255,190,90,' + glow + ')';
      ctx.beginPath(); ctx.arc(0, -8, 10, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#3c4260'; ctx.fillRect(-42, -38, 84, 56);
      ctx.fillStyle = '#2c3150'; ctx.fillRect(-58, -58, 26, 76); ctx.fillRect(32, -58, 26, 76);
      ctx.fillStyle = '#4a5178';
      for (let k = 0; k < 5; k++) ctx.fillRect(-42 + k * 18, -48, 11, 12);
      for (const ox of [-58, 32]) for (let k = 0; k < 2; k++) ctx.fillRect(ox + k * 14, -68, 10, 12);
      ctx.fillStyle = '#ffd75e';
      for (const [wx, wy] of [[-48, -34], [42, -34], [-16, -18], [8, -18], [-4, 2]]) ctx.fillRect(wx, wy, 7, 10);
      ctx.fillStyle = '#171a2e'; ctx.fillRect(-10, -6, 20, 24);
      ctx.fillStyle = '#e05252';
      ctx.beginPath(); ctx.moveTo(0, -84); ctx.lineTo(30, -75); ctx.lineTo(0, -66); ctx.closePath(); ctx.fill();
      ctx.fillRect(-1.5, -84, 3, 38);
    }
    ctx.restore();
    // Node medallion + label card.
    ctx.fillStyle = done ? GOLD : here ? '#fff3d6' : 'rgba(20,22,44,0.9)';
    ctx.beginPath(); ctx.arc(node.x, node.y + 16, here ? 17 + Math.sin(t * 4) * 2 : 15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, done ? '✓' : String(i + 1), node.x, node.y + 16.5, 16, done || here ? '#2a1f08' : GOLD, 'center', 900);
    panel(ctx, node.x - 118, node.y + 42, 236, 52, 11);
    text(ctx, node.name, node.x, node.y + 59, 15.5, '#ffe9b0', 'center', 800);
    text(ctx, node.sub, node.x, node.y + 79, 12, '#cfd7ee', 'center', 600);
  });
  // Title block.
  ctx.textAlign = 'center';
  ctx.font = '900 64px Georgia, "Times New Roman", serif';
  ctx.fillStyle = 'rgba(20,14,40,0.55)';
  ctx.fillText('EMBERFALL BANNER', W / 2 + 3, 93);
  const tgrad = ctx.createLinearGradient(0, 40, 0, 105);
  tgrad.addColorStop(0, '#ffe9b0'); tgrad.addColorStop(0.55, '#e8b64c'); tgrad.addColorStop(1, '#b87a24');
  ctx.fillStyle = tgrad;
  ctx.fillText('EMBERFALL BANNER', W / 2, 90);
  text(ctx, 'A turn-based tactics campaign — five heroes, three battles, one banner', W / 2, 128, 17, '#fff6e0', 'center', 650);
  // Mustered heroes along the bottom.
  const heroes = state.units.filter((u) => u.side === 'player');
  heroes.forEach((hero, i) => {
    const hx = 400 + i * 120;
    drawUnitFigure(ctx, { ...hero, flash: 0 }, hx, 700, 1.5, t);
    text(ctx, hero.name + ' · Lv ' + hero.level, hx, 752, 13.5, '#fff6e0', 'center', 800);
  });
  // System chips.
  const chips = ['⚔ Enemy-intent AI', '◆ Skill trees', '🛡 Equipment', '🎲 Forecast math', '🌲 Terrain that matters'];
  let chipX = 150;
  for (const chip of chips) {
    ctx.font = '700 13.5px "Segoe UI", system-ui, sans-serif';
    const cw = ctx.measureText(chip).width + 26;
    rr(ctx, chipX, 168, cw, 30, 15);
    ctx.fillStyle = 'rgba(14,16,36,0.78)'; ctx.fill();
    ctx.strokeStyle = 'rgba(232,182,76,0.75)'; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, chip, chipX + cw / 2, 183.5, 13.5, '#ffe9b0', 'center', 700);
    chipX += cw + 12;
  }
  const pulse = 0.75 + Math.sin(t * 3.4) * 0.25;
  text(ctx, ui.screen === 'campaign' && !ui.started
    ? 'Click or press Enter to play · G company · H help'
    : 'Click or press Esc to return to battle · G company',
    W / 2, 782, 15, 'rgba(255,240,210,' + pulse + ')', 'center', 750);
}

// --- Company screen: roster, equipment and skill trees ---------------------
function drawHeroes(ctx, state, ui, t) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#23264a'); bg.addColorStop(0.6, '#171a33'); bg.addColorStop(1, '#101226');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = 'rgba(255,200,110,' + (0.1 + speckle(i, 61, 3) * 0.3) + ')';
    ctx.beginPath();
    ctx.arc((speckle(i, 62, 3) * W + t * 12) % W, speckle(i, 63, 3) * H, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = '900 42px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  const tgrad = ctx.createLinearGradient(0, 24, 0, 76);
  tgrad.addColorStop(0, '#ffe9b0'); tgrad.addColorStop(1, '#c98f2e');
  ctx.fillStyle = tgrad;
  ctx.fillText('THE BANNER COMPANY', W / 2, 58);
  text(ctx, 'Five named heroes — equipment, skill trees and levels carry through all three battles',
    W / 2, 90, 15.5, '#cfd7ee', 'center', 600);
  const heroes = state.units.filter((u) => u.side === 'player');
  heroes.forEach((hero, i) => {
    const x = 28 + i * 248, y = 116, w = 232, h = 600;
    const [main, dark] = CLASS_COLORS[hero.cls];
    panel(ctx, x, y, w, h, 16);
    const hgrad = ctx.createLinearGradient(x, y, x, y + 210);
    hgrad.addColorStop(0, main); hgrad.addColorStop(1, 'rgba(18,20,38,0)');
    rr(ctx, x + 3, y + 3, w - 6, 204, 14); ctx.fillStyle = hgrad; ctx.fill();
    ctx.fillStyle = 'rgba(255,230,170,0.85)';
    ctx.beginPath(); ctx.arc(x + w - 42, y + 44, 17, 0, Math.PI * 2); ctx.fill();
    drawUnitFigure(ctx, { ...hero, flash: 0 }, x + w / 2, y + 106, 1.95, t);
    text(ctx, hero.name, x + w / 2, y + 198, 25, '#fff6e0', 'center', 900);
    text(ctx, CLASSES[hero.cls].label + ' · Lv ' + hero.level + ' · ' + (hero.title || ''),
      x + w / 2, y + 220, 12.5, '#ffd9a0', 'center', 700);
    // Stat row.
    const stats = [['HP', hero.maxHp], ['ATK', hero.atk], ['DEF', hero.def], ['SPD', hero.spd], ['MOV', hero.move]];
    stats.forEach(([label, value], k) => {
      const sx = x + 14 + k * 42;
      rr(ctx, sx, y + 238, 38, 42, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
      text(ctx, label, sx + 19, y + 251, 9.5, '#8d97b8', 'center', 800);
      text(ctx, String(value), sx + 19, y + 268, 16, INK, 'center', 900);
    });
    // Ability.
    rr(ctx, x + 14, y + 292, w - 28, 58, 10);
    ctx.fillStyle = 'rgba(232,182,76,0.15)'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, '◆ ' + CLASSES[hero.cls].ability.name, x + 26, y + 308, 14.5, GOLD, 'left', 800);
    wrapText(ctx, CLASSES[hero.cls].ability.desc, x + 26, y + 328, w - 52, 11.5, '#cfd7ee');
    // Equipment.
    text(ctx, 'EQUIPMENT', x + 16, y + 372, 11, GOLD, 'left', 800);
    if (hero.gear) {
      const rows = [['⚔', hero.gear.weapon], ['🛡', hero.gear.armour], ['✦', hero.gear.trinket]];
      rows.forEach(([icon, name], k) => {
        text(ctx, icon + '  ' + name, x + 16, y + 394 + k * 21, 12.5, '#e8ecf5', 'left', 650);
      });
      text(ctx, 'Set bonus ' + hero.gear.bonusText, x + w - 16, y + 372, 11.5, '#7fe6a8', 'right', 800);
    }
    // Skill tree: three tiers on a spine, unlocked tiers lit gold.
    text(ctx, 'SKILL TREE', x + 16, y + 468, 11, GOLD, 'left', 800);
    const tree = SKILL_TREES[hero.cls] || [];
    ctx.strokeStyle = 'rgba(232,182,76,0.45)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 34, y + 490); ctx.lineTo(x + 34, y + 490 + (tree.length - 1) * 40); ctx.stroke();
    tree.forEach((node, k) => {
      const ny = y + 490 + k * 40;
      const unlocked = hero.level >= node.lv;
      ctx.fillStyle = unlocked ? GOLD : 'rgba(255,255,255,0.14)';
      ctx.beginPath(); ctx.arc(x + 34, ny, 13, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = unlocked ? '#ffe9b0' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
      text(ctx, unlocked ? '◆' : String(node.lv), x + 34, ny + 0.5, 12, unlocked ? '#2a1f08' : '#b9c2dd', 'center', 900);
      text(ctx, node.name, x + 56, ny - 7, 13, unlocked ? '#ffe9b0' : '#aeb9d8', 'left', 800);
      text(ctx, 'Lv ' + node.lv + ' · ' + node.desc, x + 56, ny + 10, 11, '#8d97b8', 'left', 600);
    });
  });
  text(ctx, 'Click or press Esc to return · C campaign map', W / 2, 762, 14.5, '#b9c2dd', 'center', 650);
}

export function draw(ctx, state, ui) {
  const t = ui.t;
  if (ui.screen === 'campaign') { drawCampaign(ctx, state, ui, t); return; }
  if (ui.screen === 'heroes') { drawHeroes(ctx, state, ui, t); return; }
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
  rr(ctx, BX - 13, BY - 13, COLS * TILE + 26, ROWS * TILE + 26, 17);
  ctx.strokeStyle = 'rgba(120,84,32,0.8)';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const [gx, gy] of [[BX - 13, BY - 13], [BX + COLS * TILE + 13, BY - 13],
      [BX - 13, BY + ROWS * TILE + 13], [BX + COLS * TILE + 13, BY + ROWS * TILE + 13]]) {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(gx, gy - 8); ctx.lineTo(gx + 8, gy); ctx.lineTo(gx, gy + 8); ctx.lineTo(gx - 8, gy);
    ctx.closePath(); ctx.fill();
  }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, state, x, y, t);
  // Warm light pool over the field + torch glow on forts/shrine steps.
  const light = ctx.createRadialGradient(BX + COLS * TILE / 2, BY + ROWS * TILE / 2, 60,
    BX + COLS * TILE / 2, BY + ROWS * TILE / 2, COLS * TILE * 0.72);
  light.addColorStop(0, 'rgba(255,214,140,0.13)');
  light.addColorStop(1, 'rgba(8,10,30,0.20)');
  ctx.fillStyle = light;
  ctx.fillRect(BX, BY, COLS * TILE, ROWS * TILE);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const kind = state.map.grid[y][x];
    if (kind !== 'T' && kind !== 'S') continue;
    const { cx, cy } = tileCenter(x, y);
    const flicker = 0.16 + Math.sin(t * 7 + x * 2 + y) * 0.045;
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 74);
    glow.addColorStop(0, 'rgba(255,180,80,' + flicker + ')');
    glow.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 74, cy - 74, 148, 148);
  }
  drawOverlays(ctx, state, ui, t);
  drawUnits(ctx, state, ui, t);
  drawIntent(ctx, state, ui);
  drawFx(ctx, ui, t);
  drawSidePanel(ctx, state, ui, t);
  text(ctx, 'Click teal tile to move · red foe to attack · Q ability · Space wait · C campaign · G company · H help',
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
