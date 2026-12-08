# BUILD LOG — Golazo! Five-a-side

- Bounty: Make the best soccer game — https://make.fun/bounty/best-soccer-game-20261207-1600
- Pot: $100, top 50 share, FREE entry. Opened 2026-12-07T16:00:00Z, deadline 2026-12-08T16:00:00Z (Tue 8 Dec 23:00 WIB). Blind round 2026-12-08T10:00Z (17:00 WIB).
- Account: @gentle-beacon-34, GitHub marzukymavlogig-cloud.
- Workdir: ~/workspace/makefun/best-soccer-game-20261207-1600/
- Build started: Tue 8 Dec 2026 ~11:32 WIB (builder subagent d8865892-434b-4b7a-b807-8fa61891b2c0).

## Anchor (Step 1)

- Kit downloaded (kit.tar.gz, 8,934,916 bytes) and unpacked to kit/best-soccer-game-20261207-1600-kit/ (untracked).
- `node kit/best-soccer-game-20261207-1600-kit/cli/makefun.mjs init --competition best-soccer-game-20261207-1600 --keypair ~/workspace/makefun/makefun-keypair.json` (node22) printed:
  `makefun anchor ecb284feec82daa74cf7e74daa0d5b66a2487547 round 34633664`
- Commits created by init: ecb284f (anchor, drand round 34633664), 3025358 (LICENSE: MIT).
- .makefun/freshness.json wallet: BM3T3KY7xJfnZ387fAWP4S7fFxAqdg8nB1xuZR2oy5hR — matches the signing keypair. ✔
- Kit starter is identical to the point-and-click kit starter (diff -rq clean).

## Design (Step 2)

**Golazo! Five-a-side** — top-down arcade 5-a-side football under floodlights, vanilla JS + canvas,
no libraries, no network; all art drawn in code, all sound synthesised with WebAudio.

- `game/src/match.js` (DOM-free, also run by Node tests): ball with height/spin/bounce, posts,
  crossbar, net; rules — kickoff, two halves, half-time, throw-ins, corners, goal kicks, free
  kicks for late slides; human control (pass, lofted through ball, charged shot with aim + curl,
  slide, switch, call press, sprint + stamina, auto-switch); outfield AI (chase, cover, shape,
  dribble, pass, shoot) and keeper AI (angle, reaction delay, dive, catch/parry); replay buffer,
  slow-mo, banners, stats + Player of the Match.
- `render.js`: stadium (stands, boards, dugouts), animated crowd + flashes, striped pitch,
  3D-ish goals with net ripple, player sprites (run/slide/down/dive), ball shadow + trail,
  particles/confetti, HUD (scoreboard, clock, minimap, stamina/power bars, hints), replay overlay.
- `ui.js`: title (logo + bouncing ball, live AI attract match), setup (6 clubs, 3 difficulties,
  3 lengths), how-to-play, pause, full-time summary; keyboard + mouse.
- `audio.js`: crowd bed, kicks, bounces, post clang + crowd "ooh", net, tackle, whistle, goal roar.
- `input.js`: keyboard + standard gamepad. `shots.js`: `?shot=title|play|goal|end&seed=N` presets
  that play the real simulation forward and freeze (used for screenshots).
- `main.ts`: authored in-session from the kit starter (own header, game-presence check,
  success line with byte count); writes only under `MAKEFUN_OUTPUT_DIR ?? '/output'`, reads
  siblings via `import.meta.url`. Run from /tmp into /tmp/soc/out1 and /tmp/soc/out2 → identical
  output (`diff -r` clean), dossier.json 567,314 bytes, 4 screenshots.

Tuning done during play-tests: keeper reach/dive speed; keeper reaction delay (average goals per
2-min AI match went 1.25 → 0.9 → 4.5 → ~2.4 final); shot spread ×1.6; camera zoom 1.22 and
sprite scale 1.34 so players read clearly; goal banner moved low so the net stays visible;
advertising boards stop a loose ball leaving the map.

## Play-tests (Step 3)

### A. Node match tests — `node tests/sim.test.mjs` (run from /tmp): 73/73 checks PASS
10 seeds × full AI-vs-AI matches (all three difficulties), each checking: 1 reaches full time,
2 ball finite and on the map, 3 possession sums to 100, 4 both sides keep the ball, 5 >50 kicks,
6 scorer list = score, 7 on target ≤ shots (70 checks); plus 71 goals happen across the 10 matches,
72 touchline → throw-in to the other team, 73 shot between the posts → goal.

Bugs found and fixed: ball could roll past the boards into the stands (fixed: board bounce);
on-target was double-counted (fixed: counted once, at the save or the goal); possession % was
overwritten by raw seconds in the summary (fixed spread order).

### B. Browser play-test — Playwright/Chromium 1280×800 against `node serve.ts` (37/37 PASS)
1 title loads with attract match · 2 arrows move menu · 3 How to play opens · 4 Back returns ·
5 Kick Off → setup · 6 Right changes team (never equals opponent) · 7 difficulty cycles ·
8 START MATCH begins with a controlled player · 9 X takes the kickoff pass · 10 arrows run the
player · 11 Shift sprint drains stamina · 12 holding Space charges power · 13 releasing Space
shoots · 14 shot into the net scores (score + scorer) · 15 GOAL banner · 16 slow-mo replay ·
17 Space skips replay → conceding side kicks off · 18 Space without ball = slide · 19 X without
ball switches player · 20 P pauses (clock frozen) · 21 P resumes · 22 M mutes · 23 touchline →
throw-in · 24 throw-in restarts as set piece · 25 defender over own line → corner · 26 attacker
over line → goal kick · 27 keeper takes goal kick · 28 R restarts 0–0 · 29 full time → summary
with stats · 30 REMATCH · 31 pause → quit to title · 32 mouse KICK OFF · 33 mouse START MATCH ·
34 resize keeps rendering · 35 60 s soak finite · 36 zero console/page errors · 37 zero external
network requests.

Bugs found and fixed: P resume re-opened pause in the same frame (fixed in main.js); X switch
was consumed twice in one step because the newly controlled player re-read the key (fixed:
controlled player captured before the step loop).

## Screenshots (Step 4)
Produced from `shots.json` presets with Playwright 1280×800, JPEG q82, all < 110 KB:
1-goal.jpg (cover: GOAL! with confetti and net), 2-match.jpg, 3-title.jpg, 4-full-time.jpg.

## Repo (Step 7)
- https://github.com/marzukymavlogig-cloud/best-soccer-game-20261207-1600 (PUBLIC, branch master),
  homepage https://make.fun/bounty/best-soccer-game-20261207-1600, topic `makefun`.
- Game commit: 63ba6bfc236de3c8e6b082c4f792e835fe9fc628. This log is committed on top of it; the
  final SHA is in the builder's report (a commit cannot name its own SHA).

## Kit check (Step 8) — without transcripts, on 63ba6bf
`5 passed, 1 failed, 17 skipped, 3 checked at submission`. The only failure is transcripts_present,
which is expected because the coordinator bundles. Passed: competition_open, snapshot (24 files),
license_osi, entrypoint (node22), repo_created_after_open (beacon root ecb284f, drand 34633664).
Kit note: the local kit copy is level 155 and the site is at level 157. The coordinator may want
to re-download the kit before bundling and submitting.

## Notices
- One system execution-risk-only notice appeared, on the `gh repo create` result at about 12:12 WIB.
  It did not flag prompt-injection. I continued under the standing approval, as the brief allows.
- No prompt-injection notice was seen.

## Handoff
The builder's work is done. Bundling, check with --transcripts, and submission are for the coordinator.
