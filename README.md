# Halcyon Reach
[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/regret-1029/space-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/regret-1029/space-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
A complete space exploration game for the [make.fun "best space exploration game" bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200). Pilot the survey ship **SSV Kestrel** across the Halcyon Reach star system, survey all six targets — five worlds and one wreck — and dock home at Gateway Station to bring the map back.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any static HTTP server). No network, no build step, no install.

| Control | What it does |
| --- | --- |
| WASD / arrow keys | Thrust (burns fuel — coast whenever you can) |
| Space | Brake |
| E (hold) | Survey a target in range |
| Click space | Set a nav target; the autopilot flies there |
| Click a planet / station | Select it and read its scan |
| Survey button | Hold to survey when a target is in range |
| P | Pause · M | Sound on/off |

**The mission:** survey Aurelia, Cinder, Thalassa, Verdant, Glacies and the Meridian Wreck, then dock at Gateway Station. Thrust burns fuel and fuel is refilled only at the station — every completed survey siphons a little extra, so a route is a decision. The asteroid belt between Verdant and Glacies damages the hull, and flying too close to the star Ember burns it. Run out of fuel and the Kestrel is adrift; lose the hull and she is lost. Finish fast for a time bonus.

**What you see:** the star map with the ship, six targets worth reaching, a cargo readout (Helium-3, Titanium, Xenocrystal, Water, Salvage), fuel and hull gauges, a mission clock, and a discovery log that records everything found.

## Files

- `main.ts` — hands the game in: verifies the simulation (fixed seed, deterministic report), copies `game/` and `screenshots/` to `/output`, and writes `dossier.json` with the kit's `vendor/makefun-game.ts`. Run locally with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
- `game/index.html` — the page: canvas plus the HUD (cargo, gauges, discovery log, selection panel).
- `game/src/data.js` — the system: star, station, six targets, resources, tuning.
- `game/src/simulation.js` — pure game logic (world generation, physics, surveying, resources, log, win/lose). No browser APIs, so `main.ts` imports and checks it in Node.
- `game/src/random.js` — seeded randomness (mulberry32); the same seed always builds the same system.
- `game/src/render.js` — canvas drawing: starfield, nebulae, planets, wreck, station, asteroids, the Kestrel.
- `game/src/input.js` — keyboard and mouse input.
- `game/src/audio.js` — synthesised sound effects (oscillators only, no audio files).
- `game/src/shots.js` — deterministic screenshot scenes (`?shot=title|explore|survey|complete`), played by an autopilot under the real rules.
- `game/src/main.js` — game loop, camera, HUD wiring, mouse navigation.
- `screenshots/` — four real renders of the game in headless Chromium:
  - `1-explore.jpg` (cover) — mid-flight to Cinder after surveying Aurelia: ship, nav line, cargo figures, discovery log.
  - `2-survey.jpg` — surveying Cinder, scanner ring half full, two log entries.
  - `3-title.jpg` — the title screen over the star map.
  - `4-complete.jpg` — mission complete: all six surveyed, docked home, final score.
- `shots.json` — the scene for each screenshot.
- `LICENSE` — MIT.

## Screenshots

The cover shows the game at its most complete: the Kestrel en route to Cinder with a nav line, Aurelia's helium-3 already in the cargo hold, and the discovery log open. The other three show the survey in progress, the title screen, and the completed mission.

## License

MIT — see `LICENSE`.
