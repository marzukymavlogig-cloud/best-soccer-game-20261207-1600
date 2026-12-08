# Golazo! — Five-a-side Football

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/marzukymavlogig-cloud/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/marzukymavlogig-cloud/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

An arcade five-a-side football match under the floodlights, built for the
make.fun bounty **[Make the best soccer game](https://make.fun/bounty/best-soccer-game-20261207-1600)**.
Pick one of six clubs, choose a difficulty, and play a full two-half match
against an AI side that presses, passes into space, shoots for the far post and
keeps a goalkeeper who narrows the angle and dives.

Everything runs offline in a desktop browser from this repo's own files:
vanilla JavaScript and canvas, no libraries, no network requests. Every pixel
(pitch, stadium, crowd, players, ball, goals) is drawn in code and every sound
(kicks, whistle, crowd roar, the clang off the post) is synthesised with WebAudio.

![Goal!](screenshots/1-goal.jpg)

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` through any static server. Node 22, no install step.

## Controls

| Key | With the ball | Without the ball |
| --- | --- | --- |
| Arrows / WASD | Run / dribble | Run |
| Shift | Sprint (uses stamina) | Sprint |
| X (or J) | Pass to the teammate you face | Switch to the player nearest the ball |
| Space (or K) | Hold to charge, release to shoot — ↑/↓ aims high/low corner, pull back for curl | Slide tackle |
| C (or L) | Lofted through ball | Call a teammate to press |
| P / Esc | Pause menu | |
| M | Mute | |
| R | Restart match | |

Menus work with arrows + Enter or the mouse. A **gamepad** works too (standard
mapping: stick/d-pad run, A pass, X shoot, B lofted ball, RB/RT sprint, Start
pause). Your player wears the yellow ring;
control switches to a pass receiver automatically, and to the nearest teammate
when the ball is far away.

## Features

- **A real match**: kickoff, two halves with half-time, throw-ins, corners, goal
  kicks, free kicks for late slides from behind, a running match clock and a
  live scoreboard.
- **Ball physics with height**: lofted balls arc and bounce, shots curl with
  spin, the ball rattles off posts and crossbar and settles into a rippling net.
  Height is projected up-screen, so goals, crossbars and chips read in 3D.
- **Football AI**: a chaser presses goal-side, a cover man drops between ball
  and goal, the rest hold a five-a-side shape that shifts with the ball;
  forwards drift off their markers; ball carriers weigh shooting lanes, open
  passing lanes (lofting over blocked ones) and dribble away from pressure.
- **Goalkeepers** that narrow the angle, react to the strike, dive, catch or
  parry — and claim loose balls in the box.
- **Juice**: slow-motion goal moment, screen shake, confetti in the scoring
  club's colours, net ripple, a broadcast-style **half-speed replay** of every
  goal (skip with Space), crowd that bounces with the tension and camera
  flashes in the stands, grass kicked up by shots and slides.
- **Six clubs** with their own kits, goalkeeper shirts, pace and finishing;
  three difficulties (Amateur, Pro, Legend); 2-, 4- or 6-minute matches.
- **Full-time summary**: result, scorers with minutes, possession, shots, shots
  on target, completed passes, tackles, saves and Player of the Match, then
  Rematch or Main Menu.
- **Broadcast HUD**: scoreboard and clock, minimap radar, stamina and shot-power
  bars, context-sensitive control hints.
- Accessible status line for screen readers (kickoff, goals, full time).

## Screenshots

| | |
| --- | --- |
| ![Goal celebration](screenshots/1-goal.jpg) | ![Mid-match](screenshots/2-match.jpg) |
| ![Title screen](screenshots/3-title.jpg) | ![Full-time summary](screenshots/4-full-time.jpg) |

Each screenshot is a real render of the game's own code: `?shot=goal|play|title|end&seed=1`
plays a match forward with the game's simulation and freezes it (see `shots.json`).

## Code

| File | Job |
| --- | --- |
| `game/src/match.js` | Rules, ball physics, players and AI (no DOM — also run by the tests) |
| `game/src/render.js` | Stadium, pitch, goals, players, ball, particles, HUD |
| `game/src/ui.js` | Title, match setup, how-to-play, pause, full-time summary |
| `game/src/audio.js` | WebAudio synthesis: crowd bed, kicks, whistle, roar, post |
| `game/src/input.js` | Keyboard snapshot with pressed/released edges |
| `game/src/shots.js` | Screenshot presets |
| `game/src/config.js` | Pitch, physics, difficulty, teams, formation |
| `tests/sim.test.mjs` | `node tests/sim.test.mjs` — plays 10 AI matches and checks the rules |
| `main.ts` | Hands the entry in: copies game/ and screenshots/, writes dossier.json |

## License

MIT — see [LICENSE](LICENSE).
