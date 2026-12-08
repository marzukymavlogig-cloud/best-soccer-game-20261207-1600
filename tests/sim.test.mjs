// Node test for the match engine (no browser needed):
//   node tests/sim.test.mjs
// Plays full AI-vs-AI matches on several seeds and checks the rules hold:
// the match reaches full time, the ball never goes NaN or flies off the map,
// restarts happen, possession is shared and the summary adds up.

import { createMatch } from '../game/src/match.js';
import { PITCH } from '../game/src/config.js';

let failures = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failures++;
    console.log(`FAIL ${msg}`);
  }
};

let goals = 0;
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
for (const seed of seeds) {
  const m = createMatch({ home: seed % 6, away: (seed + 2) % 6, seed, humanTeam: -1, halfSeconds: 90, difficulty: ['amateur', 'pro', 'legend'][seed % 3] });
  const seen = {};
  let steps = 0;
  let bad = false;
  while (!m.finished && steps < 60 * 900) {
    m.step(1 / 60, { skip: true });
    steps++;
    for (const e of m.events) seen[e.type] = (seen[e.type] || 0) + 1;
    m.events.length = 0;
    const b = m.ball;
    if (!Number.isFinite(b.x + b.y + b.z + b.vx + b.vy)) bad = true;
    if (b.x < -70 || b.x > PITCH.w + 70 || b.y < -60 || b.y > PITCH.h + 60) bad = true;
  }
  const s = m.summary();
  goals += s.teams[0].score + s.teams[1].score;
  ok(m.finished, `seed ${seed}: reached full time`);
  ok(!bad, `seed ${seed}: ball state finite and on the map`);
  ok(s.teams[0].poss + s.teams[1].poss >= 99 && s.teams[0].poss + s.teams[1].poss <= 101, `seed ${seed}: possession adds to 100`);
  ok(s.teams[0].poss > 20 && s.teams[1].poss > 20, `seed ${seed}: both sides keep the ball`);
  ok((seen.kick || 0) > 50, `seed ${seed}: plenty of kicks (${seen.kick})`);
  ok(s.scorers.length === s.teams[0].score + s.teams[1].score, `seed ${seed}: scorer list matches the score`);
  ok(s.teams[0].onTarget <= s.teams[0].shots + 1 && s.teams[1].onTarget <= s.teams[1].shots + 1, `seed ${seed}: on target ≤ shots`);
  console.log(`seed ${seed}: ${s.teams[0].short} ${s.teams[0].score}–${s.teams[1].score} ${s.teams[1].short}  shots ${s.teams[0].shots}/${s.teams[1].shots}  passes ${s.teams[0].passes}/${s.teams[1].passes}  restarts ${seen.out || 0}`);
}
ok(goals >= seeds.length / 2, `goals happen (${goals} in ${seeds.length} matches)`);

// rules: a ball over the touchline gives a throw-in to the other side
{
  const m = createMatch({ home: 0, away: 1, seed: 3, humanTeam: -1 });
  m.ball.owner = null;
  m.ball.set = false;
  Object.assign(m.ball, { x: 700, y: PITCH.h - 2, z: 0, vx: 0, vy: 300, lastTeam: 1 });
  for (const p of m.players) p.kickCd = 1;
  for (let i = 0; i < 10; i++) m.step(1 / 60, {});
  ok(m.phase === 'dead' && m.restart.type === 'throw' && m.restart.team === 0, 'touchline → throw-in to the other team');
}
// rules: a ball into the net between the posts is a goal
{
  const m = createMatch({ home: 0, away: 1, seed: 4, humanTeam: -1 });
  m.ball.owner = null;
  m.ball.set = false;
  Object.assign(m.ball, { x: PITCH.w - 20, y: PITCH.h / 2, z: 5, vx: 600, vy: 0, vz: 0, lastTeam: 0, lastToucher: m.players[4] });
  for (const p of m.players) {
    p.kickCd = 1;
    if (p.team === 1) p.x = 200;
  }
  for (let i = 0; i < 10; i++) m.step(1 / 60, {});
  ok(m.teams[0].score === 1 && m.phase === 'goal', 'shot between the posts → goal for the attackers');
}

console.log(failures ? `${failures} FAILED` : 'all match tests passed');
process.exitCode = failures ? 1 : 0;
