// Screenshot presets: ?shot=title|play|goal|end (with &seed=N).
// Each preset plays a real match forward with the game's own simulation —
// nothing is painted by hand — then freezes it, so a screenshot is a true
// render of a moment the game actually reached.

const STEP = 1 / 60;

function run(m, seconds, until, onStep) {
  for (let i = 0; i < seconds * 60; i++) {
    m.step(STEP, {});
    if (onStep) onStep(m);
    else m.events.length = 0;
    if (until && until(m)) return true;
  }
  return false;
}

export function applyShot(state, shot, tools) {
  const { createMatch, handleEvents, r } = tools;
  const seed = state.seed;
  if (shot === 'title' || shot === 'start') {
    state.screen = 'title';
    state.sel = 0;
    run(state.attract, 9);
    r.updateCamera(state.attract.ball.x, state.attract.ball.y, 0, true);
    state.attract.banner = null;
    state.frozen = true;
    state.time = 2.2;
    return true;
  }
  if (shot === 'play') {
    const m = createMatch({ home: 0, away: 4, difficulty: 'pro', halfSeconds: 120, seed: seed * 31 + 7, humanTeam: -1 });
    // play until the home side carries the ball into the attacking half
    run(m, 400, (mm) => {
      const o = mm.ball.owner;
      if (!(mm.clock > 30 && mm.phase === 'live' && !mm.ball.set && o && o.team === 0 && o.role !== 'GK' && o.x > 820 && o.x < 1200)) return false;
      // a busy frame: most of the players around the ball, both sides
      const near = mm.players.filter((p) => Math.abs(p.x - mm.ball.x) < 420 && Math.abs(p.y - mm.ball.y) < 250);
      return near.length >= 7 && near.some((p) => p.team === 1 && p.role !== 'GK');
    });
    const o = m.ball.owner;
    if (o) {
      m.controlled = o;
      o.charging = true;
      o.power = 0.72;
    }
    m.banner = null;
    m.shake = 0;
    state.match = m;
    state.screen = 'match';
    r.updateCamera(m.ball.x + 60, m.ball.y, 0, true);
    state.frozen = true;
    state.time = 4.4;
    return true;
  }
  if (shot === 'goal') {
    const m = createMatch({ home: 0, away: 4, difficulty: 'pro', halfSeconds: 240, seed: seed * 17 + 1, humanTeam: -1 });
    let scored = false;
    run(m, 900, (mm) => {
      for (const e of mm.events) if (e.type === 'goal' && e.team === 0) scored = true;
      mm.events.length = 0;
      return scored;
    }, () => {});
    // let the celebration start: confetti flying, net rippling
    handleEvents(m, false);
    const g = m.events;
    void g;
    const gx = m.ball.x < 750 ? 0 : 1500;
    r.netRipple(gx, m.ball.y);
    const t = m.teams[m.lastGoalTeam || 0].def;
    r.burst(m.ball.x, m.ball.y, 'confetti', 90, { speed: 160, colors: [t.kit, t.trim, '#ffe14d', '#ffffff'] });
    for (let i = 0; i < 40; i++) {
      m.step(STEP, {});
      m.events.length = 0;
      r.updateParticles(STEP);
    }
    if (m.banner) m.banner.t = m.banner.dur * 0.7;
    m.controlled = m.scorer && m.scorer.team === 0 ? m.scorer : m.players[4];
    m.shake = 0;
    state.match = m;
    state.screen = 'match';
    r.updateCamera(gx === 0 ? 330 : 1170, m.ball.y - 40, 0, true);
    state.frozen = true;
    state.time = 6.1;
    return true;
  }
  if (shot === 'end') {
    // play seeds forward until the home side wins: the cover reads VICTORY
    let m = null;
    for (let k = 0; k < 40; k++) {
      m = createMatch({ home: 0, away: 4, difficulty: 'pro', halfSeconds: 120, seed: seed * 13 + 5 + k * 101, humanTeam: -1 });
      for (let i = 0; i < 60 * 900 && !m.finished; i++) {
        m.step(STEP, { skip: true });
        m.events.length = 0;
      }
      if (m.teams[0].score > m.teams[1].score && m.teams[0].score >= 2) break;
    }
    state.match = m;
    state.summary = m.summary();
    state.summaryT = 3;
    state.screen = 'summary';
    state.sel = 0;
    r.updateCamera(750, 470, 0, true);
    state.frozen = true;
    state.time = 8;
    return true;
  }
  return false;
}
