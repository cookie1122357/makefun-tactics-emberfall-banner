// Emberfall Banner — turn-based tactics campaign (systems: campaign
// war-map title screen + company roster screen, 3-map campaign with
// XP/level carry-over, 5 named heroes with equipment sets and 3-tier
// skill trees, 5 signature abilities, speed-ordered turn queue, terrain
// cover/high-ground/healing, combat forecast with hit/crit/counter math
// breakdown, enemy-intent AI previewing its real plan on the board,
// painted-miniature procedural art + synthesized audio, zero assets).
// Hand-in program (Node 22, standard library only).
// Copies this repository's game/ and screenshots/ into the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR locally) and
// writes dossier.json with the kit's vendored buildDossier, under the
// same caps the scorer applies. Both grader runs write identical bytes:
// the copy is verbatim and the dossier is a pure function of the files.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`Emberfall Banner: dossier.json written (${dossier.length} bytes)`);
