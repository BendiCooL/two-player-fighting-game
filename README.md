# Ember Clash — Two-Player Fighting Game

[![Competition](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![Rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/BendiCooL/two-player-fighting-game/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![Reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/BendiCooL/two-player-fighting-game/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

An original two-player fighting game for the [make.fun bounty](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200): **Kira** (the ember fist, crimson) duels **Bram** (the storm fist, azure) on a stone platform at dusk, under a low sun, a wooden gate and paper lanterns, embers drifting through the air.

Vanilla JavaScript + Canvas 2D, no libraries, no network requests, no build step. All art is drawn in code; all sound is synthesised with WebAudio.

## How a duel works

- **Best of 3 rounds.** First fighter to 2 round wins takes the duel. A round is 60 seconds; a timeout goes to the fighter with more health.
- **Punch** — fast, short reach, light damage. **Kick** — slower, longer reach, heavier damage and knockback. **Ember bolt** — a fireball that costs 40 ember; land hits (or take them) to charge the meter.
- **Block** — hold it to guard: a blocked strike costs 1 chip damage and a short blockstun instead of a full hit. Blocking reads: blue sparks and a metallic ping.
- **Hitstop** — a clean hit freezes both fighters for a beat, so every connection lands.
- Health bars with a red lag bar, round pips, an ember meter, and a round timer sit above the arena. Title screen, round banners, K.O. banner and a winner screen with rematch.

## Controls

| | Move | Jump | Block | Punch | Kick | Ember bolt |
|---|---|---|---|---|---|---|
| **P1 — Kira** | A / D | W | S | F | G | H |
| **P2 — Bram** | ← / → | ↑ | ↓ | , | . | / |

Enter starts, R rematches, M mutes.

## Screenshots

The four screenshots in `screenshots/` are real renders of the game taken in
headless Chromium. The game accepts a `?scene=` query for staged captures
(`title`, `fight`, `hit`, `ko`) with a `?seed=` for deterministic particles;
the demo driver plays the real game with scripted inputs and freezes on a
chosen frame.

## Play it

Serve `game/` with any static server and open `index.html` in a desktop browser, for example:

```sh
cd game && python3 -m http.server 8080
```

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` via `buildDossier` from the vendored kit library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Files

- `game/game.js` — the match: input, rounds, HUD, particles, bolts, demo driver
- `game/fighters.js` — the fighters: move data, state machine, hit resolution, drawing
- `game/arena.js` — the dusk stage: sky, sun, mountains, gate, lanterns, embers
- `game/audio.js` — synthesised WebAudio sound effects
- `game/index.html`, `game/style.css` — the page around the arena
- `main.ts` — the hand-in program
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
