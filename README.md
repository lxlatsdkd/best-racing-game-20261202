[![Ember Circuit](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/lxlatsdkd/best-racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/lxlatsdkd/best-racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Ember Circuit

A tiny top-down racing game for the [make.fun best racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000): three laps around a closed circuit against three AI rivals. First across the line wins.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any static server, e.g. `node serve.ts` then http://localhost:8080).

- **Steer:** ← → or A D
- **Throttle:** ↑ or W
- **Brake / reverse:** ↓ or S
- **Pause:** P or Esc · **Mute:** M · **Start / restart:** Space or click

Cyan chevrons on the track boost you. Black oil slicks spin you out. The grass slows you down. The HUD shows your lap, position, speed, race time and best lap; the finish screen shows your total time and lap times.

## What is in here

- `game/` — the game itself, plain static files, no build step, no network requests: `index.html` plus ES modules under `game/src/` (track spline, car physics, AI rivals, rendering, synthesised WebAudio sound).
- `main.ts` — the entry program: copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored make.fun library.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `screenshots/` — real renders of the game's own code, staged with `?shot=start|play|action|finish` (see `shots.json`).
- `serve.ts` — a tiny static server for local playtesting.

## License

MIT — see [LICENSE](LICENSE).
