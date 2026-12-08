// The match: rules, ball physics, players and the AI that moves them.
// No DOM in here — main.js feeds it keyboard input and draws what it holds,
// and the node tests in tests/ drive it directly. Everything that happens
// (kicks, bounces, goals, whistles) is pushed onto match.events for the
// audio, particles and banners to react to.

import { PITCH, PHYS, DIFFICULTY, TEAMS, FORMATION, SKIN, HAIR } from './config.js';
import { makeRng } from './random.js';

const W = PITCH.w;
const H = PITCH.h;
const CY = H / 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = Math.hypot;
const angDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

// Distance from point (px,py) to the segment (ax,ay)-(bx,by).
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1);
  return hyp(px - (ax + dx * t), py - (ay + dy * t));
}

export class Match {
  /**
   * @param {{home:number, away:number, difficulty?:string, halfSeconds?:number, seed?:number, humanTeam?:number}} opts
   * humanTeam 0 = the player controls the home side; -1 = both sides AI (title screen, shots, tests).
   */
  constructor(opts) {
    this.opts = { difficulty: 'pro', halfSeconds: 120, seed: 1, humanTeam: 0, ...opts };
    this.reset();
  }

  reset() {
    const o = this.opts;
    this.rng = makeRng(o.seed);
    this.time = 0;
    this.clock = 0;
    this.half = 1;
    this.events = [];
    this.scorers = [];
    this.banner = null;
    this.excite = 0.3;
    this.slow = 0;
    this.shake = 0;
    this.finished = false;
    this.replayBuf = [];
    this.replay = null;
    this.frame = 0;
    this.pressCall = 0;
    this.autoSwitchCd = 0;
    const defs = [TEAMS[o.home], TEAMS[o.away]];
    this.teams = defs.map((def, i) => ({
      index: i,
      def,
      dir: i === 0 ? 1 : -1,
      score: 0,
      ai: i === o.humanTeam ? DIFFICULTY.pro : DIFFICULTY[o.difficulty] || DIFFICULTY.pro,
      stats: { poss: 0, shots: 0, onTarget: 0, passes: 0, passTries: 0, tackles: 0, saves: 0, corners: 0 },
    }));
    this.players = [];
    for (let t = 0; t < 2; t++) {
      const def = defs[t];
      FORMATION.forEach((slot, i) => {
        this.players.push({
          id: t * 5 + i,
          team: t,
          slot: i,
          role: slot.role,
          num: slot.num,
          name: def.players[i],
          skin: SKIN[(i * 2 + t * 3 + o.home) % SKIN.length],
          hair: HAIR[(i + t * 2) % HAIR.length],
          x: 0, y: 0, vx: 0, vy: 0, tvx: 0, tvy: 0,
          face: t === 0 ? 0 : Math.PI,
          anim: 0,
          stamina: 1,
          sprinting: false,
          slide: 0, sdx: 0, sdy: 0, slideHit: false,
          stun: 0,
          dive: 0, diveDir: 0,
          kickCd: 0,
          think: 0,
          hold: 0,
          power: 0,
          charging: false,
          dribble: { x: t === 0 ? 1 : -1, y: 0, sprint: false },
          celebrate: 0,
          st: { goals: 0, shots: 0, passes: 0, tackles: 0, saves: 0 },
        });
      });
    }
    this.ball = {
      x: W / 2, y: CY, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, rot: 0,
      owner: null, lastToucher: null, lastTeam: -1,
      passer: null, intended: null, shotBy: null, shotOnTarget: false,
      set: false, setType: null, inNet: false, trail: [],
    };
    this.controlled = o.humanTeam >= 0 ? this.players[o.humanTeam * 5 + 4] : null;
    this.firstKick = this.rng.chance(0.5) ? 0 : 1;
    this.kickoff(this.firstKick, true);
  }

  // ---------- helpers ----------
  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }
  say(text, sub = '', kind = 'info', dur = 1.6) {
    this.banner = { text, sub, kind, t: dur, dur };
  }
  team(p) {
    return this.teams[p.team];
  }
  goalX(team) {
    // x of the goal this team attacks
    return this.teams[team].dir > 0 ? W : 0;
  }
  ownGoalX(team) {
    return this.teams[team].dir > 0 ? 0 : W;
  }
  progress(team, x) {
    // 0 at own goal, 1 at the goal attacked
    return this.teams[team].dir > 0 ? x / W : 1 - x / W;
  }
  keeper(team) {
    return this.players[team * 5];
  }
  mates(p) {
    return this.players.filter((q) => q.team === p.team && q !== p);
  }
  foes(p) {
    return this.players.filter((q) => q.team !== p.team);
  }
  minute() {
    return Math.min(90, Math.floor((this.clock / (this.opts.halfSeconds * 2)) * 90));
  }
  isHuman(p) {
    return p === this.controlled;
  }

  // ---------- set pieces ----------
  formationSpot(p, kick) {
    const slot = FORMATION[p.slot];
    let f = slot.f * 0.92;
    if (p.role !== 'GK') f = Math.min(f, 0.44);
    if (kick === p.team && p.role === 'MID') f = 0.45;
    if (kick !== p.team && p.role !== 'GK') f = Math.min(f, 0.5 - (PITCH.circle + 20) / W);
    const x = this.teams[p.team].dir > 0 ? f * W : W - f * W;
    return { x, y: slot.v * H };
  }

  kickoff(team, first = false) {
    this.phase = 'live';
    this.phaseT = 0;
    this.replay = null;
    for (const p of this.players) {
      const s = this.formationSpot(p, team);
      Object.assign(p, { x: s.x, y: s.y, vx: 0, vy: 0, slide: 0, stun: 0, dive: 0, hold: 0, celebrate: 0, charging: false, power: 0 });
      p.face = this.teams[p.team].dir > 0 ? 0 : Math.PI;
    }
    const kicker = this.players[team * 5 + 4];
    kicker.x = W / 2 - this.teams[team].dir * 16;
    kicker.y = CY;
    this.placeBall(W / 2, CY);
    this.giveSet(kicker, 'kickoff', first ? 1.2 : 0.9);
    this.emit('whistle', { kind: first ? 'long' : 'short' });
    if (first && this.half === 1) this.say('KICK OFF', `${this.teams[0].def.name} v ${this.teams[1].def.name}`, 'info', 2);
  }

  placeBall(x, y) {
    Object.assign(this.ball, { x, y, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, inNet: false, passer: null, intended: null, shotBy: null });
    this.ball.trail.length = 0;
  }

  giveSet(p, type, delay) {
    const b = this.ball;
    b.owner = p;
    b.set = true;
    b.setType = type;
    b.lastToucher = p;
    b.lastTeam = p.team;
    p.think = delay;
    p.hold = 0;
    if (this.opts.humanTeam === p.team && p.role !== 'GK') this.controlled = p;
    if (this.opts.humanTeam === p.team) p.setTimeout = 5;
  }

  // Ball went dead: a short pause while players jog to the restart, then the set piece.
  dead(type, team, x, y, label) {
    this.phase = 'dead';
    this.phaseT = 1.05;
    this.restart = { type, team, x, y };
    this.ball.owner = null;
    this.ball.set = false;
    this.emit('whistle', { kind: 'short' });
    this.emit('out', { restart: type });
    if (label) this.say(label, this.teams[team].def.name, 'set', 1.3);
    if (type === 'corner') this.teams[team].stats.corners++;
    // where everyone should be when play restarts
    for (const p of this.players) {
      p.charging = false;
      p.power = 0;
      p.rs = this.restartSpot(p, type, team, x, y);
    }
  }

  restartSpot(p, type, team, x, y) {
    const t = this.teams[p.team];
    const atk = p.team === team;
    if (p.role === 'GK' && !(type === 'goalkick' && atk)) {
      const gx = this.ownGoalX(p.team);
      return { x: gx + t.dir * 14, y: CY };
    }
    if (type === 'corner') {
      const gx = this.goalX(team);
      const into = -this.teams[team].dir; // pointing back into the pitch from that goal line
      const box = [
        { x: gx + into * 70, y: CY - 60 },
        { x: gx + into * 110, y: CY + 40 },
        { x: gx + into * 150, y: CY - 10 },
        { x: gx + into * 300, y: CY + 90 },
      ];
      return box[(p.slot + (atk ? 0 : 1)) % 4];
    }
    // otherwise: drift toward the formation shape around the restart spot
    const slot = FORMATION[p.slot];
    let f = this.progress(p.team, x) * 0.5 + slot.f * 0.6;
    f = clamp(f, 0.12, 0.85);
    const fx = t.dir > 0 ? f * W : W - f * W;
    return { x: fx, y: clamp(slot.v * H * 0.75 + y * 0.25, 40, H - 40) };
  }

  takeRestart() {
    const r = this.restart;
    let sx = r.x;
    let sy = r.y;
    let taker;
    if (r.type === 'goalkick') {
      taker = this.keeper(r.team);
      sx = this.ownGoalX(r.team) + this.teams[r.team].dir * (PITCH.areaDepth * 0.55);
      sy = CY;
    } else {
      const cands = this.players.filter((p) => p.team === r.team && p.role !== 'GK');
      cands.sort((a, b) => hyp(a.x - sx, a.y - sy) - hyp(b.x - sx, b.y - sy));
      taker = cands[0];
    }
    for (const p of this.players) {
      if (p.rs) {
        p.x += (p.rs.x - p.x) * 0.85;
        p.y += (p.rs.y - p.y) * 0.85;
        p.rs = null;
      }
      p.vx = p.vy = 0;
      p.slide = 0;
      p.stun = 0;
      p.dive = 0;
    }
    this.placeBall(sx, sy);
    const into = r.type === 'throw' ? { x: 0, y: sy < CY ? 1 : -1 } : { x: this.teams[r.team].dir, y: 0 };
    if (r.type === 'corner') {
      into.x = -this.teams[r.team].dir * 0.6;
      into.y = sy < CY ? 0.8 : -0.8;
    }
    taker.x = sx - into.x * 15;
    taker.y = sy - into.y * 15;
    taker.face = Math.atan2(into.y, into.x);
    // opponents back off
    for (const p of this.players) {
      if (p.team === r.team) continue;
      const d = hyp(p.x - sx, p.y - sy);
      if (d < 80) {
        const k = 80 / (d || 1);
        p.x = sx + (p.x - sx) * k;
        p.y = sy + (p.y - sy) * k;
      }
    }
    this.clampPlayers();
    this.phase = 'live';
    this.giveSet(taker, r.type, r.type === 'goalkick' ? 1.0 : 0.7);
  }

  // ---------- kicking ----------
  release(p, cd = 0.28) {
    const b = this.ball;
    b.owner = null;
    b.set = false;
    b.setType = null;
    b.lastToucher = p;
    b.lastTeam = p.team;
    p.kickCd = cd;
    p.hold = 0;
    p.charging = false;
    p.power = 0;
  }

  pass(p, r, lob = false, through = false) {
    const b = this.ball;
    const lead = through ? 0.75 : 0.35;
    let tx = r.x + r.vx * lead;
    let ty = r.y + r.vy * lead;
    if (through) tx += this.teams[p.team].dir * 70;
    tx = clamp(tx, 20, W - 20);
    ty = clamp(ty, 20, H - 20);
    const d = hyp(tx - b.x, ty - b.y) || 1;
    this.release(p);
    this.teams[p.team].stats.passTries++;
    b.passer = p;
    b.intended = r;
    b.shotBy = null;
    if (lob) {
      const sp = clamp(d * 1.05 + 120, 240, 560);
      const t = d / sp;
      b.vx = ((tx - b.x) / d) * sp;
      b.vy = ((ty - b.y) / d) * sp;
      b.vz = (PHYS.gravity * t) / 2.1;
    } else {
      const sp = clamp(d * 1.55 + 150, 260, 640);
      b.vx = ((tx - b.x) / d) * sp;
      b.vy = ((ty - b.y) / d) * sp;
      b.vz = 18;
    }
    b.spin = 0;
    p.face = Math.atan2(b.vy, b.vx);
    this.emit('kick', { power: lob ? 0.5 : 0.35, x: b.x, y: b.y, lob });
  }

  /** aimY -1..1 across the goal mouth; err = spread; power 0..1 */
  shoot(p, power, aimY, err = 0.1, curl = 0) {
    const b = this.ball;
    const t = this.teams[p.team];
    const gx = this.goalX(p.team);
    const fin = t.def.finish;
    let ty = CY + clamp(aimY, -1, 1) * PITCH.goalHalf * 0.82;
    const spread = (err / fin) * (0.6 + power * power * 0.9) * PITCH.goalHalf * 1.6; // wide enough that rushed shots miss
    ty += this.rng.tri() * spread;
    const sp = 440 + 560 * power;
    const d = hyp(gx - b.x, ty - b.y) || 1;
    const flight = d / sp;
    let hz = 6 + power * power * 26 + (this.rng.next() - 0.3) * err * 30;
    if (power > 0.96) hz += (power - 0.96) * 600; // blasting it risks the stands
    const vz = Math.max(0, (hz + 0.5 * PHYS.gravity * flight * flight) / flight);
    let ang = Math.atan2(ty - b.y, gx - b.x);
    const spin = curl * 1.6;
    ang -= spin * flight * 0.5;
    this.release(p, 0.35);
    b.vx = Math.cos(ang) * sp;
    b.vy = Math.sin(ang) * sp;
    b.vz = vz;
    b.spin = spin;
    b.shotBy = p;
    b.shotT = this.time;
    b.passer = null;
    b.intended = null;
    b.shotOnTarget = Math.abs(ty - CY) < PITCH.goalHalf && hz < PITCH.barHeight;
    t.stats.shots++;
    p.st.shots++;
    p.face = ang;
    this.excite = Math.min(1, this.excite + 0.35);
    this.emit('shoot', { power, x: b.x, y: b.y });
    this.emit('kick', { power: 0.6 + power * 0.4, x: b.x, y: b.y });
  }

  slideTackle(p) {
    if (p.slide > 0 || p.stun > 0 || p.role === 'GK') return;
    p.slide = 0.44;
    p.slideHit = false;
    p.sdx = Math.cos(p.face);
    p.sdy = Math.sin(p.face);
    this.emit('slide', { x: p.x, y: p.y });
  }

  bestReceiver(p, dirx, diry, through = false) {
    const da = Math.atan2(diry, dirx);
    let best = null;
    let bestScore = Infinity;
    for (const q of this.mates(p)) {
      if (q.role === 'GK' && this.progress(p.team, p.x) > 0.3) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = hyp(dx, dy);
      if (d < 30) continue;
      const a = Math.abs(angDiff(Math.atan2(dy, dx), da));
      let score = a * 1.7 + d / 800;
      if (through) score -= this.progress(p.team, q.x) * 0.6;
      if (a > 1.35) score += 3;
      if (score < bestScore) {
        bestScore = score;
        best = q;
      }
    }
    return best;
  }

  laneOpen(p, q, width = 28) {
    for (const f of this.foes(p)) {
      if (segDist(f.x, f.y, p.x, p.y, q.x, q.y) < width) return false;
    }
    return true;
  }

  switchPlayer() {
    const b = this.ball;
    const cur = this.controlled;
    if (!cur) return;
    let best = null;
    let bd = Infinity;
    for (const q of this.players) {
      if (q.team !== cur.team || q === cur || q.role === 'GK') continue;
      const d = hyp(q.x - b.x, q.y - b.y);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (best) {
      cur.charging = false;
      this.controlled = best;
      this.autoSwitchCd = 0.9;
      this.emit('switch', {});
    }
  }

  // ---------- the main step ----------
  step(dt, input) {
    this.time += dt;
    this.frame++;
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    switch (this.phase) {
      case 'live':
        this.updateLive(dt, input);
        break;
      case 'dead':
        this.phaseT -= dt;
        for (const p of this.players) this.jogTo(p, p.rs, dt);
        this.movePlayers(dt);
        this.updateBall(dt, false);
        if (this.phaseT <= 0) this.takeRestart();
        break;
      case 'goal':
        this.phaseT -= dt;
        this.celebrate(dt);
        this.movePlayers(dt);
        this.updateBall(dt, false);
        if (this.replay && this.replay.capture > 0) {
          this.replay.capture -= dt;
          this.snapshot(this.replay.frames);
        }
        if (this.phaseT <= 0) {
          if (this.replay && this.replay.frames.length > 20) {
            this.phase = 'replay';
            this.replay.t = 0;
          } else this.afterGoal();
        }
        break;
      case 'replay':
        this.replay.t += dt * 0.5;
        if ((input && input.skip) || this.replay.t * 30 >= this.replay.frames.length - 1) this.afterGoal();
        break;
      case 'halftime':
        this.phaseT -= dt;
        if (this.phaseT <= 0) {
          this.half = 2;
          this.kickoff(1 - this.firstKick);
        }
        break;
      default:
        break;
    }
  }

  afterGoal() {
    const last = this.scorers[this.scorers.length - 1];
    this.replay = null;
    if (this.clock >= this.opts.halfSeconds * 2) return this.fullTime();
    if (this.half === 1 && this.clock >= this.opts.halfSeconds) return this.halfTime();
    this.kickoff(last ? 1 - last.team : 0);
  }

  halfTime() {
    this.clock = this.opts.halfSeconds;
    this.phase = 'halftime';
    this.phaseT = 3.2;
    this.ball.owner = null;
    this.emit('whistle', { kind: 'double' });
    this.say('HALF TIME', `${this.teams[0].def.short} ${this.teams[0].score} – ${this.teams[1].score} ${this.teams[1].def.short}`, 'big', 3.2);
  }

  fullTime() {
    this.clock = this.opts.halfSeconds * 2;
    this.phase = 'fulltime';
    this.finished = true;
    this.ball.owner = null;
    this.emit('whistle', { kind: 'final' });
    this.say('FULL TIME', `${this.teams[0].def.short} ${this.teams[0].score} – ${this.teams[1].score} ${this.teams[1].def.short}`, 'big', 4);
  }

  updateLive(dt, input) {
    const b = this.ball;
    if (!b.set) {
      this.clock += dt;
      if (this.half === 1 && this.clock >= this.opts.halfSeconds) return this.halfTime();
      if (this.clock >= this.opts.halfSeconds * 2) return this.fullTime();
    }
    if (b.owner) this.teams[b.owner.team].stats.poss += dt;
    this.pressCall = Math.max(0, this.pressCall - dt);
    this.autoSwitchCd = Math.max(0, this.autoSwitchCd - dt);

    // capture who is controlled before the loop: a pass or a switch hands
    // control to another player mid-loop, and that player must not read the
    // same key press again this step
    const ctrl = this.controlled;
    for (const p of this.players) {
      p.kickCd = Math.max(0, p.kickCd - dt);
      p.stun = Math.max(0, p.stun - dt);
      if (p.stun > 0) {
        p.tvx = p.tvy = 0;
        continue;
      }
      if (p === ctrl) this.humanControl(p, dt, input || {});
      else if (p === this.controlled) {
        p.tvx *= 0.8;
        p.tvy *= 0.8;
      } else if (p.role === 'GK') this.aiKeeper(p, dt);
      else this.aiOutfield(p, dt);
    }
    this.movePlayers(dt);
    this.updateBall(dt, true);
    if (this.phase !== 'live') return;
    this.contests(dt);
    this.autoSwitch();
    if (this.frame % 2 === 0) this.snapshot(this.replayBuf, 160);
    // crowd excitement follows the ball toward either goal
    const near = Math.min(b.x, W - b.x);
    const target = 0.3 + (near < 380 ? 0.45 * (1 - near / 380) : 0);
    this.excite += (target - this.excite) * Math.min(1, dt * 1.5);
  }

  snapshot(into, cap = 0) {
    const b = this.ball;
    into.push({
      b: [b.x, b.y, b.z, b.rot],
      p: this.players.map((p) => [p.x, p.y, p.face, p.anim, p.slide > 0 ? 1 : p.stun > 0 ? 2 : p.dive ? 3 : 0, p.diveDir]),
      c: this.controlled ? this.controlled.id : -1,
    });
    if (cap && into.length > cap) into.shift();
  }

  // ---------- human ----------
  humanControl(p, dt, inp) {
    const b = this.ball;
    let mx = inp.mx || 0;
    let my = inp.my || 0;
    const m = hyp(mx, my);
    if (m > 1) {
      mx /= m;
      my /= m;
    }
    const owner = b.owner === p;
    if (p.slide > 0) return;
    // assisted receive: no input and a pass is coming → move onto it
    if (!owner && m < 0.1 && b.intended === p && !b.owner) {
      const ix = b.x + b.vx * 0.25;
      const iy = b.y + b.vy * 0.25;
      this.steer(p, ix, iy, PHYS.walk);
      return;
    }
    const canSprint = inp.sprint && p.stamina > 0.04 && m > 0.1;
    p.sprinting = canSprint;
    let sp = (canSprint ? PHYS.sprint : PHYS.walk) * this.team(p).def.pace;
    if (owner) sp *= 0.94;
    if (owner && b.set) {
      p.tvx = p.tvy = 0;
      if (m > 0.1) p.face = Math.atan2(my, mx);
      p.setTimeout = (p.setTimeout || 5) - dt;
      if (p.setTimeout <= 0) {
        this.aiOwner(p, dt, true);
        return;
      }
    } else {
      p.tvx = mx * sp;
      p.tvy = my * sp;
    }
    const dirx = m > 0.1 ? mx : Math.cos(p.face);
    const diry = m > 0.1 ? my : Math.sin(p.face);
    if (owner) {
      if (inp.shootDown) {
        p.charging = true;
        p.power = 0.15;
      }
      if (p.charging && inp.shootHeld) p.power = Math.min(1, p.power + dt * 1.15);
      if (p.charging && inp.shootUp) {
        const t = this.team(p);
        let aimY = Math.abs(my) > 0.25 ? Math.sign(my) * (0.5 + Math.abs(my) * 0.45) : p.y < CY ? 0.55 : -0.55;
        const curl = Math.abs(mx) > 0.3 && Math.sign(mx) !== t.dir ? -aimY * 0.5 : aimY * 0.15;
        this.shoot(p, p.power, aimY, 0.09, curl);
        return;
      }
      if (inp.pass || inp.lob) {
        const r = this.bestReceiver(p, dirx, diry, inp.lob);
        if (r) {
          this.pass(p, r, !!inp.lob, !!inp.lob);
          if (r.role !== 'GK') {
            this.controlled = r;
            this.autoSwitchCd = 1.2;
          }
        }
      }
    } else {
      p.charging = false;
      p.power = 0;
      if (inp.pass) this.switchPlayer();
      else if (inp.shootDown) this.slideTackle(p);
      else if (inp.lob) {
        this.pressCall = 2;
        this.emit('call', {});
      }
    }
  }

  autoSwitch() {
    const cur = this.controlled;
    const b = this.ball;
    if (!cur) return;
    if (b.owner && b.owner.team === cur.team) {
      if (b.owner !== cur && b.owner.role !== 'GK') this.controlled = b.owner;
      return;
    }
    if (this.autoSwitchCd > 0 || b.intended === cur) return;
    const myD = hyp(cur.x - b.x, cur.y - b.y);
    let best = cur;
    let bd = myD;
    for (const q of this.players) {
      if (q.team !== cur.team || q.role === 'GK' || q.stun > 0) continue;
      const d = hyp(q.x - b.x, q.y - b.y);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (best !== cur && myD - bd > 150) {
      this.controlled = best;
      this.autoSwitchCd = 1.4;
      cur.charging = false;
    }
  }

  // ---------- AI ----------
  steer(p, tx, ty, speed) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = hyp(dx, dy);
    if (d < 4) {
      p.tvx = p.tvy = 0;
      return d;
    }
    const s = Math.min(speed, d * 4);
    p.tvx = (dx / d) * s;
    p.tvy = (dy / d) * s;
    return d;
  }

  jogTo(p, spot, dt) {
    if (!spot) {
      p.tvx *= 0.9;
      p.tvy *= 0.9;
      return;
    }
    this.steer(p, spot.x, spot.y, PHYS.walk * 1.1);
  }

  // Who on each team goes for the ball, who covers, who holds shape.
  roles(team) {
    const b = this.ball;
    const list = this.players.filter((p) => p.team === team && p.role !== 'GK' && p.stun <= 0);
    const t = (p) => hyp(b.x + b.vx * 0.3 - p.x, b.y + b.vy * 0.3 - p.y);
    list.sort((a, c) => t(a) - t(c));
    return list;
  }

  aiOutfield(p, dt) {
    const b = this.ball;
    const t = this.team(p);
    const ai = t.ai;
    const speedMul = ai.speed * t.def.pace;
    if (p.slide > 0) return;
    if (b.owner === p) {
      this.aiOwner(p, dt, false);
      return;
    }
    const possTeam = b.owner ? b.owner.team : -1;
    const order = this.roles(p.team);
    const human = this.controlled && this.controlled.team === p.team ? this.controlled : null;
    let rank = order.indexOf(p);
    if (human) {
      const hr = order.indexOf(human);
      if (hr >= 0 && hr < rank) rank--; // the human takes a role; AI fills the rest
      if (hr === 0 && rank === 0 && this.pressCall <= 0) rank = 1; // human is chasing: cover, don't double up
      if (this.pressCall > 0 && rank === 0) rank = 0;
    }
    // receiving a pass
    if (b.intended === p && !b.owner) {
      const k = clamp(hyp(b.x - p.x, b.y - p.y) / 500, 0.05, 0.5);
      this.steer(p, b.x + b.vx * k, b.y + b.vy * k, PHYS.sprint * speedMul);
      p.sprinting = true;
      return;
    }
    if (possTeam !== p.team && rank === 0) {
      // chase / press
      let tx = b.x + b.vx * 0.22;
      let ty = b.y + b.vy * 0.22;
      if (b.owner) {
        // approach from the goal side
        const og = this.ownGoalX(p.team);
        const ux = og - b.owner.x;
        const uy = CY - b.owner.y;
        const ud = hyp(ux, uy) || 1;
        const dd = hyp(b.owner.x - p.x, b.owner.y - p.y);
        const off = dd > 50 ? 14 : 0;
        tx = b.x + (ux / ud) * off;
        ty = b.y + (uy / ud) * off;
        // slide in when close, from the front or side
        if (dd < 42 && dd > 18 && !b.set && b.owner.role !== 'GK') {
          const a = Math.abs(angDiff(Math.atan2(b.y - p.y, b.x - p.x), p.face));
          if (a < 0.5 && this.rng.chance(ai.slide * dt * 1.6)) this.slideTackle(p);
        }
      }
      p.sprinting = p.stamina > 0.15;
      this.steer(p, tx, ty, (p.sprinting ? PHYS.sprint : PHYS.walk) * speedMul);
      return;
    }
    if (possTeam !== p.team && possTeam >= 0 && rank === 1) {
      // cover: between the ball and our goal
      const og = this.ownGoalX(p.team);
      const k = 0.22;
      this.steer(p, b.x + (og - b.x) * k, b.y + (CY - b.y) * k * 0.6, PHYS.walk * 1.15 * speedMul);
      p.sprinting = false;
      return;
    }
    // shape
    const spot = this.shapeSpot(p, possTeam);
    p.sprinting = hyp(spot.x - p.x, spot.y - p.y) > 160 && p.stamina > 0.4;
    this.steer(p, spot.x, spot.y, (p.sprinting ? PHYS.sprint : PHYS.walk) * speedMul);
  }

  shapeSpot(p, possTeam) {
    const b = this.ball;
    const slot = FORMATION[p.slot];
    const ballF = this.progress(p.team, b.x);
    let f = slot.f + (ballF - 0.5) * 0.62;
    if (possTeam === p.team) f += 0.1;
    else if (possTeam >= 0) f -= 0.08;
    if (p.role === 'DEF') f = clamp(f, 0.08, 0.6);
    else if (p.role === 'FWD') f = clamp(f, 0.32, 0.88);
    else f = clamp(f, 0.15, 0.8);
    let v = slot.v + (b.y / H - 0.5) * 0.38;
    // forwards drift away from their marker when we have the ball
    if (possTeam === p.team && p.role !== 'DEF') {
      let nd = Infinity;
      let ny = 0;
      for (const q of this.foes(p)) {
        const d = hyp(q.x - p.x, q.y - p.y);
        if (d < nd) {
          nd = d;
          ny = q.y;
        }
      }
      if (nd < 90) v += (p.y > ny ? 1 : -1) * 0.06;
      v += Math.sin(this.time * 0.7 + p.id) * 0.03;
    }
    v = clamp(v, 0.06, 0.94);
    const x = this.teams[p.team].dir > 0 ? f * W : W - f * W;
    return { x, y: v * H };
  }

  aiOwner(p, dt, forced) {
    const b = this.ball;
    const t = this.team(p);
    const ai = t.ai;
    p.think -= dt;
    if (b.set && !forced && p.think > 0) {
      p.tvx = p.tvy = 0;
      return;
    }
    if (b.set) return this.aiSetPiece(p);
    const gx = this.goalX(p.team);
    const dg = hyp(gx - p.x, CY - p.y);
    // keep dribbling between decisions
    if (p.think > 0) {
      this.applyDribble(p);
      return;
    }
    p.think = ai.think * this.rng.range(0.5, 1.0);
    const foes = this.foes(p);
    let nearest = Infinity;
    for (const f of foes) nearest = Math.min(nearest, hyp(f.x - p.x, f.y - p.y));
    let laneClear = true;
    for (const f of foes) {
      if (f.role === 'GK') continue;
      if (segDist(f.x, f.y, p.x, p.y, gx, CY) < 26) laneClear = false;
    }
    const angleOk = Math.abs(p.y - CY) < 280 || dg < 200;
    if (angleOk && ((dg < 300 && (laneClear || dg < 170)) || (dg < 430 && laneClear && this.rng.chance(0.3)))) {
      const gk = this.keeper(1 - p.team);
      const aimY = (gk.y > CY ? -1 : 1) * this.rng.range(0.6, 1.0);
      const power = clamp(0.58 + dg / 900 + this.rng.range(-0.05, 0.1), 0.55, 0.95);
      const curl = this.rng.chance(0.35) ? -aimY * 0.4 : 0;
      this.shoot(p, power, aimY, ai.shotErr, curl);
      return;
    }
    // pass options
    let best = null;
    let bestS = -Infinity;
    let bestLob = false;
    const myProg = this.progress(p.team, p.x);
    for (const q of this.mates(p)) {
      if (q.role === 'GK' && nearest > 45) continue;
      const d = hyp(q.x - p.x, q.y - p.y);
      if (d < 50) continue;
      const open = this.laneOpen(p, q);
      let qOpen = Infinity;
      for (const f of foes) qOpen = Math.min(qOpen, hyp(f.x - q.x, f.y - q.y));
      const gain = this.progress(p.team, q.x) - myProg;
      let s = gain * 2.4 + (Math.min(qOpen, 150) / 150) * 0.9 - (d > 480 ? 0.6 : 0);
      let lob = false;
      if (!open) {
        if (d > 220 && qOpen > 70) {
          lob = true;
          s -= 0.35;
        } else s -= 1.2;
      }
      s += this.rng.range(-0.15, 0.15) * (1.2 - ai.passIQ);
      if (s > bestS) {
        bestS = s;
        best = q;
        bestLob = lob;
      }
    }
    if (best && ((nearest < 52 && bestS > -0.4) || (bestS > 0.75 && this.rng.chance(0.25 + ai.passIQ * 0.35)))) {
      this.pass(p, best, bestLob, false);
      return;
    }
    // dribble toward goal, bending away from defenders and the touchlines
    let dx = gx - p.x;
    let dy = (CY - p.y) * 0.6;
    const dl = hyp(dx, dy) || 1;
    dx /= dl;
    dy /= dl;
    for (const f of foes) {
      const fx = f.x - p.x;
      const fy = f.y - p.y;
      const fd = hyp(fx, fy);
      if (fd < 140 && fx * dx + fy * dy > -10) {
        const side = fx * dy - fy * dx > 0 ? 1 : -1;
        const w = (140 - fd) / 140;
        dx += -dy * side * w * 1.3;
        dy += dx * side * w * 1.3;
      }
    }
    if (p.y < 70) dy += 0.8;
    if (p.y > H - 70) dy -= 0.8;
    const n = hyp(dx, dy) || 1;
    p.dribble = { x: dx / n, y: dy / n, sprint: nearest > 75 && p.stamina > 0.25 };
    this.applyDribble(p);
  }

  applyDribble(p) {
    const t = this.team(p);
    const sp = (p.dribble.sprint ? PHYS.sprint : PHYS.walk) * 0.94 * t.ai.speed * t.def.pace;
    p.sprinting = p.dribble.sprint;
    p.tvx = p.dribble.x * sp;
    p.tvy = p.dribble.y * sp;
  }

  aiSetPiece(p) {
    const b = this.ball;
    const type = b.setType;
    const mates = this.mates(p).filter((q) => q.role !== 'GK');
    if (type === 'corner') {
      const gx = this.goalX(p.team);
      let best = mates[0];
      let bs = -Infinity;
      for (const q of mates) {
        let qOpen = Infinity;
        for (const f of this.foes(p)) qOpen = Math.min(qOpen, hyp(f.x - q.x, f.y - q.y));
        const s = qOpen - Math.abs(q.x - gx) * 0.2 + this.rng.range(0, 30);
        if (s > bs) {
          bs = s;
          best = q;
        }
      }
      this.pass(p, best, true, false);
      return;
    }
    if (type === 'freekick') {
      const dg = hyp(this.goalX(p.team) - p.x, CY - p.y);
      if (dg < 330) {
        const gk = this.keeper(1 - p.team);
        this.shoot(p, 0.82, (gk.y > CY ? -1 : 1) * 0.8, this.team(p).ai.shotErr, 0.5);
        return;
      }
    }
    // kickoff, throw-in, goal kick: the safest open teammate
    let best = null;
    let bs = -Infinity;
    for (const q of mates) {
      const d = hyp(q.x - p.x, q.y - p.y);
      let qOpen = Infinity;
      for (const f of this.foes(p)) qOpen = Math.min(qOpen, hyp(f.x - q.x, f.y - q.y));
      const s = Math.min(qOpen, 160) - (type === 'kickoff' ? d * 0.5 : d * 0.12) + (this.laneOpen(p, q) ? 60 : 0) + this.rng.range(0, 25);
      if (s > bs) {
        bs = s;
        best = q;
      }
    }
    const far = best && hyp(best.x - p.x, best.y - p.y) > 330;
    if (best) this.pass(p, best, type === 'goalkick' ? far : type === 'throw' && far, false);
  }

  aiKeeper(p, dt) {
    const b = this.ball;
    const t = this.team(p);
    const gx = this.ownGoalX(p.team);
    const dir = t.dir;
    const skill = t.ai.gk;
    if (b.owner === p) {
      // hold, then distribute
      p.tvx = p.tvy = 0;
      if (b.set) {
        this.aiOwner(p, dt, false);
        return;
      }
      p.hold += dt;
      if (p.hold > 0.9) {
        let best = null;
        let bs = -Infinity;
        for (const q of this.mates(p)) {
          let qOpen = Infinity;
          for (const f of this.foes(p)) qOpen = Math.min(qOpen, hyp(f.x - q.x, f.y - q.y));
          const s = Math.min(qOpen, 200) + this.progress(p.team, q.x) * 120 + this.rng.range(0, 40);
          if (s > bs) {
            bs = s;
            best = q;
          }
        }
        if (best) this.pass(p, best, !this.laneOpen(p, best) || hyp(best.x - p.x, best.y - p.y) > 380, false);
      }
      return;
    }
    p.dive = Math.max(0, p.dive - dt);
    // shot or ball heading at goal: get across
    const toward = b.vx * dir < -150 && !b.owner;
    // reaction time: a keeper is rooted for a moment after the strike
    if (toward && b.shotBy && b.shotBy.team !== p.team && this.time - (b.shotT || 0) < 0.05 + (1 - skill) * 0.22) {
      p.tvx *= 0.5;
      p.tvy *= 0.5;
      return;
    }
    if (toward) {
      const tc = (p.x - b.x) / (b.vx || 1);
      if (tc > 0 && tc < 1.1) {
        const yc = b.y + b.vy * tc;
        if (Math.abs(yc - CY) < PITCH.goalHalf + 40) {
          const ty = clamp(yc, CY - PITCH.goalHalf - 6, CY + PITCH.goalHalf + 6);
          const gap = ty - p.y;
          const speed = (130 + 140 * skill) * (Math.abs(gap) > 24 ? 1.3 : 1);
          if (Math.abs(gap) > 24 && tc < 0.45 && !p.dive) {
            p.dive = 0.55;
            p.diveDir = Math.sign(gap);
            this.emit('dive', {});
          }
          this.steer(p, p.x, ty, speed);
          return;
        }
      }
    }
    // loose ball in my box and I'm closest: come and claim it
    const inBox = Math.abs(b.x - gx) < PITCH.boxDepth * 0.8 && Math.abs(b.y - CY) < PITCH.boxHalf * 0.8;
    if (!b.owner && inBox && hyp(b.vx, b.vy) < 260) {
      const myD = hyp(b.x - p.x, b.y - p.y);
      const theirs = this.players.filter((q) => q.team !== p.team).map((q) => hyp(b.x - q.x, b.y - q.y));
      if (myD < Math.min(...theirs) + 20) {
        this.steer(p, b.x, b.y, PHYS.sprint);
        return;
      }
    }
    // narrow the angle
    const ux = b.x - gx;
    const uy = b.y - CY;
    const ud = hyp(ux, uy) || 1;
    const k = clamp(ud * 0.1, 12, 54);
    const tx = gx + (ux / ud) * k;
    const ty = CY + clamp((uy / ud) * k, -PITCH.goalHalf - 8, PITCH.goalHalf + 8);
    this.steer(p, tx, ty, PHYS.walk * 1.1);
  }

  // ---------- movement ----------
  movePlayers(dt) {
    const b = this.ball;
    for (const p of this.players) {
      if (p.slide > 0) {
        p.slide -= dt;
        const k = 330 * Math.max(0.2, p.slide / 0.44);
        p.vx = p.sdx * k;
        p.vy = p.sdy * k;
        if (p.slide <= 0) p.stun = Math.max(p.stun, 0.3);
      } else if (p.stun > 0) {
        p.vx *= 0.86;
        p.vy *= 0.86;
      } else {
        const a = Math.min(1, PHYS.accel * dt);
        p.vx += (p.tvx - p.vx) * a;
        p.vy += (p.tvy - p.vy) * a;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const sp = hyp(p.vx, p.vy);
      if (sp > 18 && p.slide <= 0 && p.stun <= 0) {
        const want = Math.atan2(p.vy, p.vx);
        p.face += angDiff(want, p.face) * Math.min(1, dt * 12);
      }
      p.anim += sp * dt * 0.055;
      if (p.sprinting && sp > PHYS.walk * 0.9) p.stamina = Math.max(0, p.stamina - PHYS.staminaDrain * dt);
      else p.stamina = Math.min(1, p.stamina + PHYS.staminaRegen * dt);
      if (b.owner !== p) p.sprinting = p.sprinting && sp > 10;
    }
    // keep apart
    const R = PHYS.playerRadius * 2;
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const c = this.players[j];
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const d = hyp(dx, dy);
        if (d > 0 && d < R) {
          const push = (R - d) / 2;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          c.x += (dx / d) * push;
          c.y += (dy / d) * push;
        }
      }
    }
    this.clampPlayers();
  }

  clampPlayers() {
    for (const p of this.players) {
      const owner = this.ball.owner === p && !this.ball.set;
      const m = owner ? -8 : 28;
      p.x = clamp(p.x, -m, W + m);
      p.y = clamp(p.y, -m, H + m);
    }
  }

  // ---------- ball ----------
  updateBall(dt, rules) {
    const b = this.ball;
    if (b.owner) {
      const p = b.owner;
      const sp = hyp(p.vx, p.vy);
      const touch = 9 + Math.abs(Math.sin(p.anim * 1.6)) * (sp / PHYS.sprint) * 7;
      const px = p.x + Math.cos(p.face) * touch;
      const py = p.y + Math.sin(p.face) * touch;
      b.vx = (px - b.x) / dt;
      b.vy = (py - b.y) / dt;
      b.x = px;
      b.y = py;
      b.z = p.role === 'GK' && (p.hold > 0 || !b.set) && p.team !== -1 && this.isHeld(p) ? 14 : 0;
      b.vz = 0;
      b.spin = 0;
      b.rot += sp * dt * 0.12;
      b.lastToucher = p;
      b.lastTeam = p.team;
      if (b.trail.length) b.trail.length = 0;
      return;
    }
    const sp0 = hyp(b.vx, b.vy);
    if (b.spin && sp0 > 20) {
      const a = b.spin * dt;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const vx = b.vx * c - b.vy * s;
      b.vy = b.vx * s + b.vy * c;
      b.vx = vx;
      b.spin *= 1 - PHYS.spinDecay * dt;
    }
    const px = b.x;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.z > 0 || b.vz > 0) {
      b.vz -= PHYS.gravity * dt;
      const k = 1 - PHYS.airDrag * dt;
      b.vx *= k;
      b.vy *= k;
    }
    if (b.z <= 0) {
      b.z = 0;
      if (b.vz < -80) {
        b.vz = -b.vz * PHYS.bounce;
        if (b.vz > 70) this.emit('bounce', { v: b.vz });
        b.spin *= 0.6;
      } else b.vz = 0;
      if (b.z === 0 && b.vz === 0) {
        const k = Math.max(0, 1 - PHYS.groundFriction * dt);
        b.vx *= k;
        b.vy *= k;
        if (hyp(b.vx, b.vy) < 5) b.vx = b.vy = 0;
      }
    }
    const sp = hyp(b.vx, b.vy);
    // the advertising boards stop a dead ball rolling into the crowd
    const by0 = -46;
    const by1 = H + 46;
    if (b.y < by0 || b.y > by1) {
      b.y = clamp(b.y, by0, by1);
      b.vy *= -0.3;
      b.vx *= 0.6;
    }
    if (!b.inNet && (b.x < -56 || b.x > W + 56)) {
      b.x = clamp(b.x, -56, W + 56);
      b.vx *= -0.3;
      b.vy *= 0.6;
    }
    b.rot += sp * dt * 0.12;
    if (sp > 330) {
      b.trail.push([b.x, b.y, b.z]);
      if (b.trail.length > 8) b.trail.shift();
    } else if (b.trail.length) b.trail.shift();
    this.goalFrame(px, rules);
  }

  isHeld(p) {
    return p.role === 'GK';
  }

  goalFrame(prevX, rules) {
    const b = this.ball;
    const r = PHYS.ballRadius;
    for (const gx of [0, W]) {
      const out = gx === 0 ? -1 : 1;
      // posts
      for (const py of [CY - PITCH.goalHalf, CY + PITCH.goalHalf]) {
        const dx = b.x - gx;
        const dy = b.y - py;
        const d = hyp(dx, dy);
        if (d < r + 4 && b.z < PITCH.barHeight) {
          const nx = dx / (d || 1);
          const ny = dy / (d || 1);
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            b.vx -= 1.75 * vn * nx;
            b.vy -= 1.75 * vn * ny;
            b.x = gx + nx * (r + 4.5);
            b.y = py + ny * (r + 4.5);
            this.woodwork();
          }
        }
      }
      // crossbar
      if (Math.abs(b.y - CY) < PITCH.goalHalf && Math.abs(b.x - gx) < 7 && Math.abs(b.z - PITCH.barHeight) < 5 && !b.inNet) {
        b.vz = -Math.abs(b.vz) * 0.4 + (b.z > PITCH.barHeight ? 120 : -40);
        b.vx *= -0.55;
        b.x = gx - out * 8;
        this.woodwork();
      }
      // net
      if (b.inNet) {
        const back = gx + out * (PITCH.goalDepth - r);
        if ((b.x - back) * out > 0) {
          b.x = back;
          b.vx *= -0.15;
          b.vy *= 0.4;
          if (Math.abs(b.vx) > 20) this.emit('net', {});
        }
        b.y = clamp(b.y, CY - PITCH.goalHalf + r, CY + PITCH.goalHalf - r);
        if (b.z > PITCH.barHeight - r) {
          b.z = PITCH.barHeight - r;
          b.vz = -Math.abs(b.vz) * 0.3;
        }
      }
    }
    if (!rules || b.inNet) return;
    // goal line
    const crossedLeft = prevX >= 0 && b.x < 0;
    const crossedRight = prevX <= W && b.x > W;
    if (crossedLeft || crossedRight) {
      const inMouth = Math.abs(b.y - CY) < PITCH.goalHalf - 1 && b.z < PITCH.barHeight;
      const defending = crossedLeft ? (this.teams[0].dir > 0 ? 0 : 1) : this.teams[0].dir > 0 ? 1 : 0;
      if (inMouth) {
        b.inNet = true;
        this.goal(1 - defending);
        return;
      }
      if (b.lastTeam === defending) this.dead('corner', 1 - defending, crossedLeft ? 0 : W, b.y < CY ? 0 : H, 'CORNER');
      else this.dead('goalkick', defending, crossedLeft ? 0 : W, CY, 'GOAL KICK');
      return;
    }
    if (b.y < -r || b.y > H + r) {
      this.dead('throw', 1 - Math.max(0, b.lastTeam), clamp(b.x, 30, W - 30), b.y < 0 ? 0 : H, 'THROW-IN');
    }
  }

  woodwork() {
    if (this.ball.inNet || this.phase !== 'live') {
      this.emit('net', {});
      return;
    }
    this.emit('post', {});
    this.shake = Math.max(this.shake, 0.5);
    if (this.ball.shotBy) this.say('OFF THE WOODWORK!', '', 'set', 1.3);
    this.excite = 1;
  }

  goal(team) {
    const b = this.ball;
    const t = this.teams[team];
    t.score++;
    const scorer = b.lastToucher || this.players[team * 5 + 4];
    const og = scorer.team !== team;
    if (!og) scorer.st.goals++;
    if (b.shotBy && b.shotBy.team === team) t.stats.onTarget++;
    this.scorers.push({ team, name: scorer.name, num: scorer.num, minute: Math.max(1, this.minute()), og, id: scorer.id });
    this.phase = 'goal';
    this.phaseT = 3.4;
    this.slow = 1.1;
    this.shake = 1;
    this.excite = 1;
    this.scorer = scorer;
    this.lastGoalTeam = team;
    b.owner = null;
    b.set = false;
    for (const p of this.players) {
      p.celebrate = p.team === team ? 1 : -1;
      p.charging = false;
      p.slide = 0;
    }
    this.replay = { frames: this.replayBuf.slice(-120), capture: 1.1, t: 0, team };
    this.emit('goal', { team, og, x: b.x, y: b.y });
    this.emit('whistle', { kind: 'short' });
    this.say('GOAL!', `${og ? 'Own goal — ' : ''}${scorer.name} ${this.minute()}'  ·  ${this.teams[0].def.short} ${this.teams[0].score} – ${this.teams[1].score} ${this.teams[1].def.short}`, 'goal', 3.4);
  }

  celebrate(dt) {
    const s = this.scorer;
    const flag = { x: s.team === 0 ? (this.teams[0].dir > 0 ? W - 30 : 30) : this.teams[1].dir > 0 ? W - 30 : 30, y: s.y < CY ? 30 : H - 30 };
    if (this.scorer.team !== this.lastGoalTeam) {
      // own goal: the scoring team's forward celebrates instead
      flag.x = this.goalX(this.lastGoalTeam) - this.teams[this.lastGoalTeam].dir * 30;
    }
    for (const p of this.players) {
      p.stun = 0;
      if (p.celebrate > 0) {
        const lead = p === s ? flag : { x: s.x - Math.cos(s.face) * 30, y: s.y + (p.slot - 2) * 16 };
        this.steer(p, lead.x, lead.y, p === s ? PHYS.sprint : PHYS.sprint * 0.95);
      } else {
        p.tvx *= 0.9;
        p.tvy *= 0.9;
        p.sprinting = false;
      }
    }
  }

  // ---------- possession contests ----------
  contests(dt) {
    const b = this.ball;
    // slides
    for (const p of this.players) {
      if (p.slide <= 0 || p.slideHit) continue;
      const db = hyp(b.x - p.x, b.y - p.y);
      if (db < 24 && b.z < 14 && b.owner !== p) {
        p.slideHit = true;
        const victim = b.owner;
        if (victim && victim.team === p.team) continue;
        if (victim) {
          victim.stun = 0.9;
          victim.charging = false;
          this.team(p).stats.tackles++;
          p.st.tackles++;
          this.emit('tackle', { x: b.x, y: b.y, slide: true });
        }
        b.owner = null;
        b.set = false;
        b.vx = p.sdx * 230 + this.rng.range(-60, 60);
        b.vy = p.sdy * 230 + this.rng.range(-60, 60);
        b.vz = 40;
        b.lastToucher = p;
        b.lastTeam = p.team;
        b.passer = null;
        b.intended = null;
        p.kickCd = 0.2;
        continue;
      }
      if (b.owner && b.owner.team !== p.team && b.owner.role !== 'GK') {
        const o = b.owner;
        if (hyp(o.x - p.x, o.y - p.y) < 22) {
          // took the man, not the ball
          p.slideHit = true;
          o.stun = 0.8;
          this.foul(p, o);
          return;
        }
      }
    }
    if (b.owner) {
      const o = b.owner;
      if (b.set || (o.role === 'GK' && this.inOwnBox(o))) return;
      for (const q of this.players) {
        if (q.team === o.team || q.stun > 0 || q.slide > 0) continue;
        const d = hyp(b.x - q.x, b.y - q.y);
        if (d > 19) continue;
        let rate = q === this.controlled ? 1.7 : this.team(q).ai.steal;
        if (q.team === this.opts.humanTeam && q !== this.controlled) rate *= 0.6;
        if (o === this.controlled) rate *= 0.9;
        if (o.sprinting) rate *= 1.25;
        if (this.rng.chance(rate * dt)) {
          this.release(o, 0.45);
          b.owner = q;
          b.lastToucher = q;
          b.lastTeam = q.team;
          this.team(q).stats.tackles++;
          q.st.tackles++;
          this.emit('tackle', { x: b.x, y: b.y, slide: false });
          q.think = 0.15;
          return;
        }
      }
      return;
    }
    // loose ball: who gets to it
    let best = null;
    let bd = Infinity;
    for (const p of this.players) {
      if (p.kickCd > 0 || p.stun > 0 || p.slide > 0) continue;
      const gk = p.role === 'GK' && this.inOwnBox(p);
      const reach = PHYS.controlRange + (gk ? (p.dive ? 11 : 4) : 0);
      const zMax = gk ? (p.dive ? 40 : 34) : 15;
      const d = hyp(b.x - p.x, b.y - p.y);
      if (d < reach && b.z < zMax && d < bd) {
        bd = d;
        best = p;
      }
    }
    if (!best) return;
    const sp = hyp(b.vx, b.vy);
    const p = best;
    const gk = p.role === 'GK' && this.inOwnBox(p);
    const shot = b.shotBy && b.shotBy.team !== p.team;
    if (gk && sp > 280) {
      const skill = this.team(p).ai.gk;
      const pCatch = clamp(skill + 0.1 - (sp - 280) / 900, 0.15, 0.95);
      if (shot) {
        this.team(p).stats.saves++;
        p.st.saves++;
        this.teams[b.shotBy.team].stats.onTarget++;
      }
      if (!this.rng.chance(pCatch)) {
        // parry
        const dir = this.team(p).dir;
        b.vx = Math.abs(b.vx) * 0.35 * dir + dir * 60;
        b.vy = b.vy * 0.3 + this.rng.range(-220, 220);
        b.vz = 90 + this.rng.range(0, 90);
        b.lastToucher = p;
        b.lastTeam = p.team;
        b.shotBy = null;
        p.kickCd = 0.35;
        this.emit('save', { x: b.x, y: b.y, parry: true });
        this.say('SAVE!', p.name, 'set', 1.1);
        this.shake = Math.max(this.shake, 0.35);
        return;
      }
      this.emit('save', { x: b.x, y: b.y, parry: false });
      if (shot) this.say('GREAT SAVE!', p.name, 'set', 1.2);
    } else if (!gk && sp > 470 && b.intended !== p && this.rng.chance(0.45)) {
      // heavy first touch: deflects
      const a = Math.atan2(b.vy, b.vx) + this.rng.range(-1.2, 1.2) + Math.PI;
      b.vx = Math.cos(a) * sp * 0.3;
      b.vy = Math.sin(a) * sp * 0.3;
      b.vz = 50;
      b.lastToucher = p;
      b.lastTeam = p.team;
      p.kickCd = 0.18;
      this.emit('kick', { power: 0.25, x: b.x, y: b.y });
      return;
    }
    // possession
    if (b.passer && b.passer.team === p.team && b.passer !== p) {
      this.team(p).stats.passes++;
      b.passer.st.passes++;
    }
    const turnover = b.lastTeam !== p.team;
    b.owner = p;
    b.passer = null;
    b.intended = null;
    b.shotBy = null;
    b.lastToucher = p;
    b.lastTeam = p.team;
    p.think = p.role === 'GK' ? 0 : this.team(p).ai.think * 0.6;
    p.hold = 0;
    if (turnover) this.emit('turnover', {});
    this.emit('touch', {});
  }

  inOwnBox(p) {
    const gx = this.ownGoalX(p.team);
    return Math.abs(p.x - gx) < PITCH.boxDepth && Math.abs(p.y - CY) < PITCH.boxHalf;
  }

  foul(by, on) {
    this.emit('foul', {});
    this.say('FOUL!', `Free kick ${this.teams[on.team].def.short}`, 'set', 1.3);
    this.dead('freekick', on.team, clamp(on.x, 30, W - 30), clamp(on.y, 30, H - 30), null);
  }

  // ---------- summary ----------
  summary() {
    const totalPoss = this.teams[0].stats.poss + this.teams[1].stats.poss || 1;
    let motm = null;
    let ms = -Infinity;
    for (const p of this.players) {
      const s = p.st.goals * 3 + p.st.tackles * 0.8 + p.st.saves * 1.2 + p.st.passes * 0.25 + p.st.shots * 0.3 + (this.teams[p.team].score > this.teams[1 - p.team].score ? 1 : 0);
      if (s > ms) {
        ms = s;
        motm = p;
      }
    }
    return {
      teams: this.teams.map((t) => ({
        name: t.def.name,
        short: t.def.short,
        kit: t.def.kit,
        trim: t.def.trim,
        score: t.score,
        ...t.stats,
        poss: Math.round((t.stats.poss / totalPoss) * 100),
      })),
      scorers: this.scorers.slice(),
      motm,
    };
  }

  // What the renderer should draw: live positions, or a replay frame.
  view() {
    if (this.phase === 'replay' && this.replay) {
      const fr = this.replay.frames;
      const i = Math.min(fr.length - 1, Math.floor(this.replay.t * 30));
      return { replay: true, frame: fr[i], progress: i / (fr.length - 1) };
    }
    return { replay: false };
  }
}

export function createMatch(opts) {
  return new Match(opts);
}
