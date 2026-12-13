# Emberfall Banner — a turn-based tactics campaign

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/cookie1122357/makefun-tactics-emberfall-banner/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/cookie1122357/makefun-tactics-emberfall-banner/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

An original, offline canvas tactics game built for the
[make.fun best turn-based tactics game bounty](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).
No libraries, no image or sound files — every pine, banner and arrow is
drawn and synthesized in code.

**A 3-chapter campaign (Ford → Shrine → Keep) that opens on a painted
war-map and a company screen: 5 named heroes with titles, named equipment
(weapon / armour / trinket, real stat bonuses) and 3-tier skill trees
unlocked at levels 2/3/5, carrying XP and levels between battles. You
fight on speed-ordered turns with full hit/crit/counter forecasts (math
breakdown included), terrain that changes the numbers (cover, high
ground, healing forts, river chokepoints), and an AI whose intent is
drawn on the board — it visibly hunts your healer and finishes the
wounded. Every pixel and sound is generated in code, zero assets.**

**Campaign war-map title screen + company roster screen · 3-map campaign
(dawn ford → dusk shrine → night keep) · 5 named heroes (knight / scout /
archer / mage / cleric) with titles, equipment sets and 3-tier skill
trees, levels carried between battles · speed-ordered turn queue ·
terrain that matters (pinewood cover, high-ground range, healing forts,
rivers and bridges) · combat forecast with hit / crit / counter math ·
5 signature abilities (stun, poison, arrow volley, ember nova, mend) ·
enemy-intent AI arrows previewing the real plan · painted-miniature
units, torch-lit boards, procedural art & synthesized audio, zero
assets, offline.**

How to play, in four lines: units activate fastest-first (watch the
TURN ORDER strip); on a hero's activation click a teal tile to move,
then click a red foe to attack — or press Q for the signature ability;
archers and mages strike at range 2–3 and cannot hit adjacent foes, so
hold the front line; rout every foe to win the map and march on.

## Play

Serve the folder and open the game, or open `game/index.html` directly:

```sh
node serve.ts        # http://localhost:8081
```

- **Move** on the teal tiles (terrain costs apply; Esc undoes a move
  before you act). **Attack** red foes — hover first for the forecast:
  damage, hit %, crit %, and the counterattack you will eat.
- **Abilities** (Q, on cooldown): Bryn's Shield Bash stuns, Sable's
  Venom Edge poisons, Wren's Arrow Volley rains on a 3×3 area, Odo's
  Ember Nova splashes, Mira's Mend heals.
- **Terrain**: pinewood +2 DEF / +15% avoid, high ground +1 range,
  watch forts and shrine steps heal, rivers block — hold the bridge.
- **Campaign**: Millbrook Ford at dawn, the Sunken Shrine at dusk, and
  Emberfall Keep at night against Warlord Vesskar. Heroes keep their
  levels and XP between battles; the fallen stay fallen for that map.

Keys: mouse move/attack/inspect · arrows + Enter cursor play ·
A attack · Q ability · Space wait · Esc undo · Tab inspect ·
C campaign map · G company (equipment + skill trees) · H help ·
M mute · R restart map. The game opens on the campaign map;
click or press Enter to begin.

## Layout

- `game/` — the static game (`index.html` + ES modules in `game/src/`:
  data (classes, maps, equipment, skill trees), rules engine + enemy AI,
  renderer (battlefield, campaign map, company screen), audio,
  orchestration).
- `screenshots/` — real renders of the game (scripted states, `?shot=`).
- `main.ts` — Node 22 hand-in: copies `game/` + `screenshots/` to the
  output dir and writes `dossier.json` via `vendor/makefun-game.ts`.
- `vendor/makefun-game.ts` — the kit library, unchanged.

MIT licensed. See `LICENSE`.
