// Golazo! Five-a-side — boot, screens and the main loop.
// Fixed 60 Hz simulation (match.js), drawn every animation frame
// (render.js + ui.js), with WebAudio sound (audio.js) and keyboard input
// (input.js). ?shot=title|play|goal|end&seed=N poses a real game state for
// screenshots (shots.js).

import { VIEW, TEAMS, DIFFICULTY, MATCH_LENGTHS, PITCH, DEFAULT_SETUP } from './config.js';
import { createMatch } from './match.js';
import { createRenderer } from './render.js';
import { createUI } from './ui.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotParam = params.get('shot');
const seedParam = Number(params.get('seed') || 1) || 1;

const audio = createAudio();
const input = createInput(window);
const r = createRenderer(canvas);
const ui = createUI(r);
const ctx = r.ctx;
const STEP = 1 / 60;
const DIFF_KEYS = Object.keys(DIFFICULTY);

const state = {
  screen: 'title', // title | setup | controls | match | summary
  sel: 0,
  muted: false,
  paused: false,
  setup: { ...DEFAULT_SETUP },
  match: null,
  attract: null,
  summary: null,
  summaryT: 0,
  fullTimeT: 0,
  frozen: false,
  time: 0,
  seed: seedParam,
};

let view = { scale: 1, ox: 0, oy: 0 };

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  const s = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
  view = { scale: s, ox: (canvas.width - VIEW.w * s) / 2, oy: (canvas.height - VIEW.h * s) / 2, dpr };
}
window.addEventListener('resize', resize);
resize();

function say(text) {
  statusEl.textContent = text;
}

function newAttract() {
  const a = state.seed * 7 + 3;
  const home = a % TEAMS.length;
  const away = (home + 1 + (a % (TEAMS.length - 1))) % TEAMS.length;
  state.attract = createMatch({ home, away, humanTeam: -1, seed: a, halfSeconds: 900, difficulty: 'pro' });
}

function startMatch() {
  const s = state.setup;
  state.match = createMatch({
    home: s.home,
    away: s.away,
    difficulty: DIFF_KEYS[s.diff],
    halfSeconds: MATCH_LENGTHS[s.len].half,
    seed: (state.seed * 1009 + Math.floor(performance.now())) >>> 0,
    humanTeam: 0,
  });
  state.screen = 'match';
  state.paused = false;
  state.fullTimeT = 0;
  r.updateCamera(PITCH.w / 2, PITCH.h / 2, 0, true);
  say(`Kick off: ${TEAMS[s.home].name} against ${TEAMS[s.away].name}.`);
}

// ---------- events → sound + particles ----------
function handleEvents(m, loud) {
  for (const e of m.events) {
    switch (e.type) {
      case 'kick':
        if (loud) audio.kick(e.power);
        if (e.power > 0.55) r.burst(e.x, e.y, 'grass', 8, { speed: 70 });
        break;
      case 'bounce':
        if (loud) audio.bounce(e.v);
        break;
      case 'post':
        if (loud) {
          audio.post();
          audio.ooh();
        }
        r.burst(m.ball.x, m.ball.y - m.ball.z, 'spark', 10, { speed: 120, z: m.ball.z });
        break;
      case 'net':
        if (loud) audio.net();
        r.netRipple(m.ball.x < PITCH.w / 2 ? 0 : PITCH.w, m.ball.y);
        break;
      case 'goal': {
        if (loud) audio.goal();
        const t = m.teams[e.team].def;
        r.netRipple(e.x < PITCH.w / 2 ? 0 : PITCH.w, e.y);
        r.burst(e.x, e.y, 'confetti', 90, { speed: 160, colors: [t.kit, t.trim, '#ffe14d', '#ffffff'] });
        if (loud) say(`Goal! ${m.scorer.name} scores. ${m.teams[0].def.name} ${m.teams[0].score}, ${m.teams[1].def.name} ${m.teams[1].score}.`);
        break;
      }
      case 'whistle':
        if (loud) audio.whistle(e.kind);
        break;
      case 'save':
        if (loud) {
          audio.save();
          if (e.parry) audio.ooh();
        }
        break;
      case 'tackle':
        if (loud) audio.tackle();
        r.burst(e.x, e.y, 'grass', e.slide ? 14 : 6, { speed: 90 });
        break;
      case 'slide':
        if (loud) audio.slide();
        r.burst(e.x, e.y, 'grass', 10, { speed: 60 });
        break;
      case 'foul':
        if (loud) audio.groan();
        break;
      case 'switch':
      case 'call':
        if (loud) audio.ui();
        break;
      default:
        break;
    }
  }
  m.events.length = 0;
}

// ---------- menus ----------
function menuAction(act) {
  if (!act) return;
  audio.resume();
  const s = state.setup;
  const n = TEAMS.length;
  const bump = (k, d) => {
    let v = (s[k] + d + n) % n;
    const other = k === 'home' ? s.away : s.home;
    if (v === other) v = (v + d + n) % n;
    s[k] = v;
  };
  switch (act) {
    case 'setup':
      state.screen = 'setup';
      state.sel = 4;
      break;
    case 'controls':
      state.screen = 'controls';
      break;
    case 'back':
      state.screen = 'title';
      state.sel = 0;
      break;
    case 'mute':
      state.muted = audio.toggleMute();
      break;
    case 'home-': bump('home', -1); break;
    case 'home+': bump('home', 1); break;
    case 'away-': bump('away', -1); break;
    case 'away+': bump('away', 1); break;
    case 'diff-': s.diff = (s.diff + DIFF_KEYS.length - 1) % DIFF_KEYS.length; break;
    case 'diff+': s.diff = (s.diff + 1) % DIFF_KEYS.length; break;
    case 'len-': s.len = (s.len + MATCH_LENGTHS.length - 1) % MATCH_LENGTHS.length; break;
    case 'len+': s.len = (s.len + 1) % MATCH_LENGTHS.length; break;
    case 'start':
    case 'rematch':
      audio.select();
      startMatch();
      return;
    case 'resume':
      state.paused = false;
      break;
    case 'restart':
      startMatch();
      return;
    case 'quit':
      state.screen = 'title';
      state.sel = 0;
      state.match = null;
      state.paused = false;
      newAttract();
      break;
    default:
      break;
  }
  audio.ui();
}

function menuKeys() {
  const sc = state.screen;
  const up = input.pressed('up');
  const down = input.pressed('down');
  const left = input.pressed('left');
  const right = input.pressed('right');
  const ok = input.pressed('enter') || input.pressed('shoot');
  if (input.pressed('mute')) menuAction('mute');
  if (sc === 'title') {
    if (up) state.sel = (state.sel + 2) % 3;
    if (down) state.sel = (state.sel + 1) % 3;
    if (up || down) audio.ui();
    if (ok) menuAction(['setup', 'controls', 'mute'][state.sel]);
  } else if (sc === 'controls') {
    if (ok || input.pressed('pause')) menuAction('back');
  } else if (sc === 'setup') {
    if (up) state.sel = (state.sel + 4) % 5;
    if (down) state.sel = (state.sel + 1) % 5;
    if (up || down) audio.ui();
    const k = ['home', 'away', 'diff', 'len', null][state.sel];
    if (k && left) menuAction(`${k}-`);
    if (k && right) menuAction(`${k}+`);
    if (ok) menuAction('start');
    if (input.pressed('pause')) menuAction('back');
  } else if (sc === 'summary') {
    if (left || right || up || down) {
      state.sel = 1 - state.sel;
      audio.ui();
    }
    if (ok) menuAction(['rematch', 'quit'][state.sel]);
  } else if (sc === 'match' && state.paused) {
    if (up) state.sel = (state.sel + 3) % 4;
    if (down) state.sel = (state.sel + 1) % 4;
    if (up || down) audio.ui();
    if (ok) menuAction(['resume', 'restart', 'mute', 'quit'][state.sel]);
    if (input.pressed('pause')) state.paused = false;
  }
}

function toLogical(e) {
  const rect = canvas.getBoundingClientRect();
  const dpr = view.dpr || 1;
  const x = ((e.clientX - rect.left) * dpr - view.ox) / view.scale;
  const y = ((e.clientY - rect.top) * dpr - view.oy) / view.scale;
  return { x, y };
}

canvas.addEventListener('pointerdown', (e) => {
  audio.resume();
  canvas.focus();
  const { x, y } = toLogical(e);
  const act = ui.hit(x, y);
  if (act) menuAction(act);
});
window.addEventListener('keydown', () => audio.resume(), { once: false });

// ---------- loop ----------
let last = performance.now();
let acc = 0;

function hintFor(m) {
  if (!m.controlled) return '';
  if (m.ball.owner === m.controlled) {
    if (m.ball.set) return 'SET PIECE:  arrows aim  ·  X pass  ·  C lofted ball  ·  SPACE shoot';
    return 'X pass  ·  C through ball  ·  hold SPACE shoot (↑/↓ aim)  ·  SHIFT sprint';
  }
  return 'X switch player  ·  SPACE slide tackle  ·  C call press  ·  SHIFT sprint';
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  input.poll();
  if (!state.frozen) state.time += dt;
  const sc = state.screen;

  // input that is not match control (menu keys first; a key that just closed
  // the pause menu must not reopen it in the same frame)
  const wasPaused = state.paused;
  if (sc !== 'match' || state.paused) menuKeys();
  if (sc === 'match' && !state.paused && !wasPaused) {
    if (input.pressed('pause')) {
      state.paused = true;
      state.sel = 0;
      audio.ui();
    } else if (input.pressed('mute')) state.muted = audio.toggleMute();
    else if (input.pressed('restart')) startMatch();
  }

  // simulate
  const m = state.screen === 'match' || state.screen === 'summary' ? state.match : state.attract;
  let stepped = false;
  if (m && !state.frozen && !(state.screen === 'match' && state.paused)) {
    const live = state.screen === 'match';
    if (m.slow > 0) m.slow = Math.max(0, m.slow - dt);
    const scale = m.slow > 0 ? 0.3 : 1;
    acc += dt * scale;
    let first = true;
    while (acc >= STEP) {
      const snap = live ? input.snapshot() : {};
      if (!first) {
        snap.pass = snap.lob = snap.shootDown = snap.shootUp = snap.skip = false;
      }
      m.step(STEP, snap);
      first = false;
      stepped = true;
      acc -= STEP;
      handleEvents(m, live);
    }
    if (live) audio.crowd(m.excite);
    if (live && m.finished) {
      state.fullTimeT += dt;
      if (state.fullTimeT > 2.6 && state.screen === 'match') {
        state.screen = 'summary';
        state.summary = m.summary();
        state.summaryT = 0;
        state.sel = 0;
        const [a, b] = state.summary.teams;
        say(`Full time. ${a.name} ${a.score}, ${b.name} ${b.score}.`);
      }
    }
    if (state.screen === 'title' && m.finished) newAttract();
  }
  if (stepped || state.screen !== 'match' || state.paused) input.endFrame();
  if (!state.frozen) r.updateParticles(dt * (m && m.slow > 0 ? 0.35 : 1));
  if (state.screen === 'summary') state.summaryT += dt;

  // camera
  if (m) {
    const v = m.view();
    let tx = m.ball.x + m.ball.vx * 0.25;
    let ty = m.ball.y + m.ball.vy * 0.2;
    if (v.replay) {
      tx = v.frame.b[0];
      ty = v.frame.b[1];
    }
    if (!state.frozen) r.updateCamera(tx, ty, dt);
  }

  // draw
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0a0d16';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW.w, VIEW.h);
  ctx.clip();
  if (m) {
    const out = r.drawWorld(m, state.time, { noMarker: state.screen !== 'match' });
    if (state.screen === 'match') {
      if (out.replay) r.drawReplayOverlay(state.time, out.progress);
      else r.drawHUD(m, state.time, hintFor(m));
      r.drawBanner(m, state.time);
    }
  }
  if (state.screen === 'title') ui.title(state, state.time);
  else if (state.screen === 'setup') ui.setup(state, state.time);
  else if (state.screen === 'controls') ui.controls(state);
  else if (state.screen === 'summary') ui.summary(state, state.summary, state.summaryT);
  if (state.screen === 'match' && state.paused) ui.pause(state);
  ctx.restore();
  requestAnimationFrame(frame);
}

// ---------- boot ----------
newAttract();
if (shotParam) applyShot(state, shotParam, { createMatch, handleEvents, r, startMatch });
canvas.tabIndex = 0;
canvas.focus();
say('Golazo! Five-a-side football. Press Enter to kick off.');
requestAnimationFrame(frame);

// test hooks (read-only use by the play-test; harmless in play)
window.__golazo = {
  state,
  get match() {
    return state.match;
  },
  fastForward(seconds) {
    const m = state.match;
    if (!m) return;
    for (let i = 0; i < seconds * 60 && !m.finished; i++) {
      m.step(STEP, {});
      if (m.phase === 'replay') m.step(STEP, { skip: true });
      handleEvents(m, false);
    }
  },
};
