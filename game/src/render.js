// Drawing the match: stadium, pitch, goals, players, ball, particles and the
// broadcast HUD. All art is drawn in code. The pitch and stands are painted
// once into an offscreen canvas; everything that moves is drawn each frame.
// Projection: top-down with height lifted up-screen (z → -y), so lofted balls,
// crossbars and nets read in 3D.

import { PITCH, PHYS, VIEW, TEAMS } from './config.js';

const W = PITCH.w;
const H = PITCH.h;
const CY = H / 2;
const M = PITCH.margin;
const ZOOM = 1.22;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (k < 0) {
    r *= 1 + k;
    g *= 1 + k;
    b *= 1 + k;
  } else {
    r += (255 - r) * k;
    g += (255 - g) * k;
    b += (255 - b) * k;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const cam = { x: W / 2, y: CY, zoom: ZOOM };
  const particles = [];
  const ripples = [];
  let pitchCanvas = null;
  let pitchKey = '';
  let crowd = [];
  let flashes = [];

  // ---------- static stadium ----------
  function buildPitch(home, away) {
    const key = `${home.id}-${away.id}`;
    if (pitchKey === key && pitchCanvas) return;
    pitchKey = key;
    const c = document.createElement('canvas');
    c.width = W + M * 2;
    c.height = H + M * 2;
    const g = c.getContext('2d');
    g.translate(M, M);
    // concrete bowl
    g.fillStyle = '#1d2230';
    g.fillRect(-M, -M, W + M * 2, H + M * 2);
    // stand tiers
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const o = 78 + i * 18;
      g.strokeStyle = i % 2 ? '#2a3144' : '#262c3d';
      g.lineWidth = 18;
      g.strokeRect(-o, -o, W + o * 2, H + o * 2);
    }
    // grass
    const gx = 56;
    g.fillStyle = '#2f7d32';
    g.fillRect(-gx, -gx, W + gx * 2, H + gx * 2);
    const stripe = 75;
    for (let x = -gx, i = 0; x < W + gx; x += stripe, i++) {
      g.fillStyle = i % 2 ? '#3f9a3f' : '#33843a';
      g.fillRect(x, -gx, stripe, H + gx * 2);
    }
    // subtle mowing checks + grain
    g.globalAlpha = 0.05;
    for (let y = -gx, j = 0; y < H + gx; y += stripe, j++) {
      if (j % 2) {
        g.fillStyle = '#000';
        g.fillRect(-gx, y, W + gx * 2, stripe);
      }
    }
    g.globalAlpha = 0.08;
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = i % 2 ? '#1b4d1d' : '#5fb35f';
      g.fillRect(-gx + ((i * 7919) % (W + gx * 2)), -gx + ((i * 104729) % (H + gx * 2)), 2, 2);
    }
    g.globalAlpha = 1;
    // lines
    g.strokeStyle = 'rgba(255,255,255,0.88)';
    g.lineWidth = 3;
    g.strokeRect(0, 0, W, H);
    g.beginPath();
    g.moveTo(W / 2, 0);
    g.lineTo(W / 2, H);
    g.stroke();
    g.beginPath();
    g.arc(W / 2, CY, PITCH.circle, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#fff';
    for (const [x, y, r] of [[W / 2, CY, 4], [150, CY, 3.5], [W - 150, CY, 3.5]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    for (const side of [0, 1]) {
      const x0 = side ? W - PITCH.boxDepth : 0;
      g.strokeRect(x0, CY - PITCH.boxHalf, PITCH.boxDepth, PITCH.boxHalf * 2);
      const a0 = side ? W - PITCH.areaDepth : 0;
      g.strokeRect(a0, CY - PITCH.areaHalf, PITCH.areaDepth, PITCH.areaHalf * 2);
      // the D
      g.beginPath();
      const sx = side ? W - 150 : 150;
      const ang = Math.acos((PITCH.boxDepth - 150) / 110);
      if (side) g.arc(sx, CY, 110, Math.PI - ang, Math.PI + ang);
      else g.arc(sx, CY, 110, -ang, ang);
      g.stroke();
    }
    for (const [x, y, a] of [[0, 0, 0], [W, 0, Math.PI / 2], [W, H, Math.PI], [0, H, -Math.PI / 2]]) {
      g.beginPath();
      g.arc(x, y, 14, a, a + Math.PI / 2);
      g.stroke();
    }
    // goal frame shadows on the grass
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(-PITCH.goalDepth + 6, CY - PITCH.goalHalf + 8, PITCH.goalDepth, PITCH.goalHalf * 2);
    g.fillRect(W - 6 + 0, CY - PITCH.goalHalf + 8, PITCH.goalDepth, PITCH.goalHalf * 2);
    // advertising boards
    const bo = 40;
    const bh = 14;
    const slogans = ['GOLAZO CUP', home.name.toUpperCase(), 'PLAY FAIR', away.name.toUpperCase(), 'FIVE-A-SIDE', 'CANVAS COLA', 'NIGHT LEAGUE'];
    const boardColors = ['#0b3d91', '#c0392b', '#111', '#f39c12', '#16a085', '#8e44ad', '#2c3e50'];
    g.font = 'bold 10px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let k = 0;
    const board = (x, y, w, h, rot) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.fillStyle = boardColors[k % boardColors.length];
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.fillText(slogans[k % slogans.length], 0, 1);
      g.restore();
      k++;
    };
    for (let x = 60; x < W; x += 150) {
      board(x, -bo, 140, bh, 0);
      board(x, H + bo, 140, bh, 0);
    }
    for (let y = 80; y < H; y += 150) {
      if (Math.abs(y - CY) < 120) continue;
      board(-bo - 6, y, 120, bh, -Math.PI / 2);
      board(W + bo + 6, y, 120, bh, Math.PI / 2);
    }
    // dugouts
    for (const dx of [W / 2 - 220, W / 2 + 100]) {
      g.fillStyle = '#111620';
      rr(g, dx, H + 60, 120, 26, 6);
      g.fill();
      g.fillStyle = 'rgba(160,200,255,0.25)';
      rr(g, dx + 4, H + 62, 112, 8, 4);
      g.fill();
    }
    pitchCanvas = c;
    // spectators
    crowd = [];
    const cols = [home.kit, home.trim, away.kit, away.trim, '#d0d3d4', '#34495e', '#f5cba7', '#7f8c8d'];
    let s = 12345;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < tiers; i++) {
      const o = 78 + i * 18;
      const step = 9;
      const per = 2 * (W + o * 2) + 2 * (H + o * 2);
      for (let d = 0; d < per; d += step + rnd() * 3) {
        if (rnd() < 0.12) continue;
        let x;
        let y;
        const top = W + o * 2;
        const side = H + o * 2;
        if (d < top) {
          x = -o + d;
          y = -o;
        } else if (d < top + side) {
          x = W + o;
          y = -o + (d - top);
        } else if (d < top * 2 + side) {
          x = W + o - (d - top - side);
          y = H + o;
        } else {
          x = -o;
          y = H + o - (d - top * 2 - side);
        }
        // fans of each side cluster behind "their" end
        const homeEnd = x < W / 2;
        let c = cols[Math.floor(rnd() * cols.length)];
        if (rnd() < 0.55) c = homeEnd ? (rnd() < 0.7 ? home.kit : home.trim) : rnd() < 0.7 ? away.kit : away.trim;
        crowd.push({ x: x + (rnd() - 0.5) * 4, y: y + (rnd() - 0.5) * 4, c, ph: rnd() * 6.28, home: homeEnd, flag: rnd() < 0.02 });
      }
    }
  }

  // ---------- camera ----------
  function updateCamera(tx, ty, dt, snap = false) {
    const hw = VIEW.w / 2 / cam.zoom;
    const hh = VIEW.h / 2 / cam.zoom;
    tx = Math.max(-M + hw, Math.min(W + M - hw, tx));
    ty = Math.max(-M + hh, Math.min(H + M - hh, ty));
    const k = snap ? 1 : Math.min(1, dt * 4);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
  }

  // ---------- particles ----------
  function burst(x, y, kind, n, opts = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opts.speed || 80) * (0.4 + Math.random());
      const confetti = kind === 'confetti';
      particles.push({
        x, y, z: opts.z || (confetti ? 30 + Math.random() * 60 : 2),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        vz: confetti ? 80 + Math.random() * 200 : 40 + Math.random() * 80,
        life: confetti ? 2.2 + Math.random() : 0.5 + Math.random() * 0.4,
        max: confetti ? 3 : 0.9,
        color: opts.colors ? opts.colors[i % opts.colors.length] : kind === 'grass' ? (i % 2 ? '#6bbf59' : '#3e8e41') : '#fff',
        size: confetti ? 4 + Math.random() * 3 : 2 + Math.random() * 2,
        kind, spin: Math.random() * 6,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= (p.kind === 'confetti' ? 120 : 400) * dt;
      if (p.kind === 'confetti') {
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.vz = Math.max(p.vz, -40);
        p.spin += dt * 8;
      }
      if (p.z < 0) {
        p.z = 0;
        p.vz = 0;
        p.vx *= 0.8;
        p.vy *= 0.8;
      }
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].t += dt;
      if (ripples[i].t > 1.4) ripples.splice(i, 1);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].t -= dt;
      if (flashes[i].t <= 0) flashes.splice(i, 1);
    }
  }

  function netRipple(gx, y) {
    ripples.push({ gx, y, t: 0 });
  }

  // ---------- world drawing ----------
  function drawCrowd(time, excite, goalTeamSide) {
    const t = time;
    const amp = 0.6 + excite * 2.4;
    const x0 = cam.x - VIEW.w / 2 / cam.zoom - 20;
    const x1 = cam.x + VIEW.w / 2 / cam.zoom + 20;
    const y0 = cam.y - VIEW.h / 2 / cam.zoom - 20;
    const y1 = cam.y + VIEW.h / 2 / cam.zoom + 20;
    for (const f of crowd) {
      if (f.x < x0 || f.x > x1 || f.y < y0 || f.y > y1) continue;
      let jump = Math.max(0, Math.sin(t * (4 + excite * 6) + f.ph)) * amp;
      if (goalTeamSide !== null && f.home === goalTeamSide) jump = Math.abs(Math.sin(t * 11 + f.ph)) * 7;
      ctx.fillStyle = f.c;
      ctx.fillRect(f.x - 3, f.y - 2 - jump, 6, 6);
      ctx.fillStyle = '#e8c39e';
      ctx.fillRect(f.x - 2, f.y - 6 - jump, 4, 4);
      if (f.flag && excite > 0.5) {
        ctx.fillStyle = f.c;
        ctx.fillRect(f.x + 2, f.y - 18 - jump, 12, 8);
        ctx.fillStyle = '#ddd';
        ctx.fillRect(f.x + 1, f.y - 18 - jump, 1.5, 16);
      }
    }
    // camera flashes
    if (Math.random() < 0.05 + excite * 0.4) {
      const f = crowd[Math.floor(Math.random() * crowd.length)];
      if (f) flashes.push({ x: f.x, y: f.y - 8, t: 0.12 });
    }
    for (const fl of flashes) {
      ctx.fillStyle = `rgba(255,255,255,${fl.t * 7})`;
      ctx.beginPath();
      ctx.arc(fl.x, fl.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Goal at gx (0 or W), drawn in two passes so the crossbar overlaps players.
  function drawGoalBack(gx) {
    const out = gx === 0 ? -1 : 1;
    const d = PITCH.goalDepth * out;
    const top = CY - PITCH.goalHalf;
    const bot = CY + PITCH.goalHalf;
    const hb = PITCH.barHeight;
    // net floor + back
    ctx.fillStyle = 'rgba(240,240,255,0.10)';
    ctx.beginPath();
    ctx.moveTo(gx, top);
    ctx.lineTo(gx + d, top);
    ctx.lineTo(gx + d, bot);
    ctx.lineTo(gx, bot);
    ctx.fill();
    ctx.fillStyle = 'rgba(240,240,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(gx + d, top - hb);
    ctx.lineTo(gx + d, bot - hb);
    ctx.lineTo(gx + d, bot);
    ctx.lineTo(gx + d, top);
    ctx.fill();
    // mesh with ripple
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 1;
    const rip = ripples.find((r) => r.gx === gx);
    const disp = (y, z) => {
      if (!rip) return 0;
      const dist = Math.hypot(y - rip.y, (z - 12) * 1.5);
      return Math.sin(dist * 0.25 - rip.t * 14) * Math.max(0, 1 - rip.t / 1.4) * Math.max(0, 1 - dist / 90) * 9 * out;
    };
    for (let y = top; y <= bot + 0.1; y += 9.25) {
      ctx.beginPath();
      for (let z = 0; z <= hb; z += 6) {
        const x = gx + d + disp(y, z);
        if (z === 0) ctx.moveTo(x, y - z);
        else ctx.lineTo(x, y - z);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx, y - hb);
      ctx.lineTo(gx + d + disp(y, hb), y - hb);
      ctx.stroke();
    }
    for (let z = 0; z <= hb; z += 6) {
      ctx.beginPath();
      for (let y = top; y <= bot + 0.1; y += 9.25) {
        const x = gx + d + disp(y, z);
        if (y === top) ctx.moveTo(x, y - z);
        else ctx.lineTo(x, y - z);
      }
      ctx.stroke();
    }
    // side nets
    for (const y of [top, bot]) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + d, y);
      ctx.lineTo(gx + d, y - hb);
      ctx.lineTo(gx, y - hb);
      ctx.stroke();
    }
    // posts
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f4f6f7';
    ctx.lineWidth = 4;
    for (const y of [top, bot]) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y - hb);
      ctx.stroke();
    }
  }

  function drawGoalFront(gx) {
    const top = CY - PITCH.goalHalf;
    const bot = CY + PITCH.goalHalf;
    const hb = PITCH.barHeight;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(gx + 2, top - hb + 3);
    ctx.lineTo(gx + 2, bot - hb + 3);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(gx, top - hb);
    ctx.lineTo(gx, bot - hb);
    ctx.stroke();
  }

  function drawPlayer(p, def, opts) {
    const kit = p.role === 'GK' ? def.gk : def.kit;
    const trim = p.role === 'GK' ? '#222' : def.trim;
    const { x, y } = p;
    const state = opts.state; // 0 normal 1 slide 2 down 3 dive
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 5, state ? 16 : 12, state ? 8 : 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y - (state ? 2 : 6));
    ctx.scale(1.34, 1.34);
    let face = p.face;
    if (state === 3) face = (p.diveDir || 1) * Math.PI / 2;
    ctx.rotate(face);
    const s = Math.sin(p.anim * 1.4);
    if (state === 1 || state === 3) {
      // sliding / diving: body stretched along the direction, legs leading
      ctx.fillStyle = '#1b1b1b';
      ctx.fillRect(10, -6, 9, 4);
      ctx.fillRect(10, 2, 9, 4);
      ctx.fillStyle = trim;
      ctx.fillRect(0, -6, 11, 12);
      ctx.fillStyle = kit;
      rr(ctx, -14, -9, 16, 18, 6);
      ctx.fill();
      ctx.fillStyle = p.skin;
      ctx.beginPath();
      ctx.arc(-17, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      if (state === 3) {
        ctx.fillStyle = '#eee';
        ctx.beginPath();
        ctx.arc(-24, -6, 3.5, 0, Math.PI * 2);
        ctx.arc(-24, 6, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (state === 2) {
      // down after a tackle
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = trim;
      ctx.fillRect(2, -6, 10, 12);
      ctx.fillStyle = '#1b1b1b';
      ctx.fillRect(12, -6, 6, 4);
      ctx.fillRect(12, 2, 6, 4);
      ctx.fillStyle = kit;
      rr(ctx, -12, -9, 15, 18, 6);
      ctx.fill();
      ctx.fillStyle = p.skin;
      ctx.beginPath();
      ctx.arc(-15, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // legs (run cycle)
      const stride = Math.min(1, Math.hypot(p.vx || 0, p.vy || 0) / 120);
      ctx.fillStyle = '#1b1b1b';
      ctx.fillRect(s * 8 * stride - 2, -6.5, 6, 4);
      ctx.fillRect(-s * 8 * stride - 2, 2.5, 6, 4);
      ctx.fillStyle = shade(kit, -0.15);
      ctx.fillRect(s * 4 * stride - 3, -6, 6, 3.5);
      ctx.fillRect(-s * 4 * stride - 3, 2.5, 6, 3.5);
      // arms swing opposite
      ctx.fillStyle = p.skin;
      ctx.beginPath();
      ctx.arc(-s * 5 * stride, -11.5, 3, 0, Math.PI * 2);
      ctx.arc(s * 5 * stride, 11.5, 3, 0, Math.PI * 2);
      ctx.fill();
      // torso
      ctx.fillStyle = kit;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = trim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.5, 11.5, 0, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.ellipse(1.5, -3, 3.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // head + hair
      ctx.fillStyle = p.skin;
      ctx.beginPath();
      ctx.arc(1, 0, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.hair;
      ctx.beginPath();
      ctx.arc(0, 0, 5.4, Math.PI * 0.5, Math.PI * 1.5);
      ctx.fill();
    }
    ctx.restore();
    if (state === 2) {
      // dizzy stars
      for (let i = 0; i < 3; i++) {
        const a = opts.time * 6 + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#ffe14d';
        ctx.fillRect(x + Math.cos(a) * 10 - 1.5, y - 18 + Math.sin(a) * 4 - 1.5, 3, 3);
      }
    }
  }

  function drawMarker(p, def, time, label) {
    const bob = Math.sin(time * 6) * 2;
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 4, 17, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    // direction tick on the ring
    ctx.fillStyle = '#ffe14d';
    ctx.beginPath();
    const a = p.face;
    ctx.moveTo(p.x + Math.cos(a) * 24, p.y + 4 + Math.sin(a) * 13);
    ctx.lineTo(p.x + Math.cos(a + 0.35) * 17, p.y + 4 + Math.sin(a + 0.35) * 9);
    ctx.lineTo(p.x + Math.cos(a - 0.35) * 17, p.y + 4 + Math.sin(a - 0.35) * 9);
    ctx.fill();
    // arrow + name above
    const ty = p.y - 34 + bob;
    ctx.beginPath();
    ctx.moveTo(p.x, ty + 8);
    ctx.lineTo(p.x - 6, ty);
    ctx.lineTo(p.x + 6, ty);
    ctx.fill();
    if (label) {
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const txt = `${p.num} ${p.name.toUpperCase()}`;
      const w = ctx.measureText(txt).width + 10;
      ctx.fillStyle = 'rgba(10,14,24,0.75)';
      rr(ctx, p.x - w / 2, ty - 17, w, 15, 4);
      ctx.fill();
      ctx.fillStyle = '#ffe14d';
      ctx.fillText(txt, p.x, ty - 3);
    }
    // stamina pip
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(p.x - 14, p.y + 16, 28, 3.5);
    ctx.fillStyle = p.stamina > 0.3 ? '#58d68d' : '#e74c3c';
    ctx.fillRect(p.x - 14, p.y + 16, 28 * p.stamina, 3.5);
    if (p.charging) {
      const w = 46;
      const px = p.x - w / 2;
      const py = p.y - 58 + bob;
      ctx.fillStyle = 'rgba(10,14,24,0.8)';
      rr(ctx, px - 2, py - 2, w + 4, 10, 4);
      ctx.fill();
      const grad = ctx.createLinearGradient(px, 0, px + w, 0);
      grad.addColorStop(0, '#2ecc71');
      grad.addColorStop(0.7, '#f1c40f');
      grad.addColorStop(1, '#e74c3c');
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, w * p.power, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + w * 0.96, py - 1, 0.5, 8);
    }
  }

  function drawBall(b, rot) {
    const z = b.z;
    // shadow
    const sk = Math.max(0.35, 1 - z / 160);
    ctx.fillStyle = `rgba(0,0,0,${0.35 * sk})`;
    ctx.beginPath();
    ctx.ellipse(b.x + z * 0.25 + 1.5, b.y + 2 + z * 0.08, 6 * sk, 3.5 * sk, 0, 0, Math.PI * 2);
    ctx.fill();
    // trail
    if (b.trail) {
      b.trail.forEach((t, i) => {
        ctx.fillStyle = `rgba(255,255,255,${(i / b.trail.length) * 0.28})`;
        ctx.beginPath();
        ctx.arc(t[0], t[1] - t[2], 5 * (i / b.trail.length), 0, Math.PI * 2);
        ctx.fill();
      });
    }
    const r = PHYS.ballRadius + 1 + z / 90;
    const bx = b.x;
    const by = b.y - z;
    const g = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.15, bx, by, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, '#e6e6e6');
    g.addColorStop(1, '#9a9a9a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#222';
    for (let i = 0; i < 3; i++) {
      const a = rot + (i * Math.PI * 2) / 3;
      const ox = Math.cos(a) * r * 0.55;
      const oy = Math.sin(a * 0.7) * r * 0.55;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const aa = (k / 5) * Math.PI * 2 + a;
        const px = bx + ox + Math.cos(aa) * r * 0.28;
        const py = by + oy + Math.sin(aa) * r * 0.28;
        if (k) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      const a = Math.min(1, p.life / (p.max * 0.4));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y - p.z);
        ctx.rotate(p.spin);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 * (0.4 + Math.abs(Math.sin(p.spin))));
        ctx.restore();
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.z - p.size / 2, p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Draw a full match frame (world only; HUD is drawn separately).
  function drawWorld(match, time, opts = {}) {
    const home = match.teams[0].def;
    const away = match.teams[1].def;
    buildPitch(home, away);
    const v = match.view();
    // assemble what to draw: live state, or a replay frame
    let ball;
    let players;
    let ctrlId;
    if (v.replay) {
      const f = v.frame;
      ball = { x: f.b[0], y: f.b[1], z: f.b[2], trail: null };
      players = match.players.map((p, i) => ({ ...p, x: f.p[i][0], y: f.p[i][1], face: f.p[i][2], anim: f.p[i][3], st: f.p[i][4], diveDir: f.p[i][5], vx: 100, vy: 0, charging: false }));
      ctrlId = f.c;
    } else {
      ball = match.ball;
      players = match.players.map((p) => ({ ...p, st: p.slide > 0 ? 1 : p.stun > 0 ? 2 : p.dive > 0 ? 3 : 0 }));
      ctrlId = match.controlled ? match.controlled.id : -1;
    }
    const shake = (match.shake || 0) * 6;
    ctx.save();
    ctx.translate(VIEW.w / 2 + (Math.random() - 0.5) * shake, VIEW.h / 2 + (Math.random() - 0.5) * shake);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(pitchCanvas, -M, -M);
    const goalSide = match.phase === 'goal' || match.phase === 'replay' ? (match.teams[match.lastGoalTeam].dir > 0) === true : null;
    drawCrowd(time, match.excite, goalSide === null ? null : match.lastGoalTeam === 0);
    drawGoalBack(0);
    drawGoalBack(W);
    // entities sorted by depth
    const ents = players.map((p) => ({ y: p.y, p }));
    ents.push({ y: ball.y + 1, ball: true });
    ents.sort((a, b) => a.y - b.y);
    for (const e of ents) {
      if (e.ball) {
        drawBall(ball, match.ball.rot);
        continue;
      }
      const p = e.p;
      drawPlayer(p, match.teams[p.team].def, { state: p.st, time });
    }
    drawParticles();
    drawGoalFront(0);
    drawGoalFront(W);
    // controlled marker on top of everything in the world
    if (ctrlId >= 0 && !opts.noMarker) {
      const p = players[ctrlId];
      drawMarker(p, match.teams[p.team].def, time, true);
    }
    ctx.restore();
    // floodlight vignette
    const vg = ctx.createRadialGradient(VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.35, VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,10,0.32)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    return { ball, players, replay: v.replay, progress: v.progress };
  }

  // ---------- HUD ----------
  function chip(x, y, def) {
    ctx.fillStyle = def.kit;
    rr(ctx, x, y, 14, 22, 3);
    ctx.fill();
    ctx.fillStyle = def.trim;
    ctx.fillRect(x, y + 16, 14, 6);
  }

  function drawHUD(match, time, controlsHint) {
    const t0 = match.teams[0];
    const t1 = match.teams[1];
    // scoreboard
    ctx.save();
    ctx.fillStyle = 'rgba(8,12,22,0.86)';
    rr(ctx, 20, 18, 300, 44, 10);
    ctx.fill();
    chip(32, 29, t0.def);
    chip(274, 29, t1.def);
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.fillText(t0.def.short, 54, 40);
    ctx.textAlign = 'right';
    ctx.fillText(t1.def.short, 266, 40);
    ctx.fillStyle = '#ffe14d';
    rr(ctx, 118, 24, 84, 32, 6);
    ctx.fill();
    ctx.fillStyle = '#10141f';
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`${t0.score} – ${t1.score}`, 160, 41);
    // clock
    ctx.fillStyle = 'rgba(8,12,22,0.86)';
    rr(ctx, 326, 18, 92, 44, 10);
    ctx.fill();
    const min = match.minute();
    const sec = Math.floor(((match.clock / (match.opts.halfSeconds * 2)) * 90 * 60) % 60);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
    ctx.fillText(`${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`, 372, 36);
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillStyle = '#9fb3c8';
    ctx.fillText(match.half === 1 ? '1ST HALF' : '2ND HALF', 372, 52);
    // top right: difficulty + keys
    ctx.textAlign = 'right';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(8,12,22,0.7)';
    rr(ctx, VIEW.w - 300, 18, 282, 28, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`${match.teams[1].ai.label.toUpperCase()}  ·  P pause  ·  M mute  ·  R restart`, VIEW.w - 22, 32);
    // minimap
    const mw = 210;
    const mh = (mw * H) / W;
    const mx = VIEW.w / 2 - mw / 2;
    const my = VIEW.h - mh - 16;
    ctx.fillStyle = 'rgba(8,12,22,0.7)';
    rr(ctx, mx - 6, my - 6, mw + 12, mh + 12, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(60,150,70,0.55)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx, my, mw, mh);
    ctx.beginPath();
    ctx.moveTo(mx + mw / 2, my);
    ctx.lineTo(mx + mw / 2, my + mh);
    ctx.stroke();
    const sx = mw / W;
    for (const p of match.players) {
      ctx.fillStyle = p.role === 'GK' ? match.teams[p.team].def.gk : match.teams[p.team].def.kit;
      ctx.beginPath();
      ctx.arc(mx + p.x * sx, my + p.y * sx, p === match.controlled ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
      if (p === match.controlled) {
        ctx.strokeStyle = '#ffe14d';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(mx + match.ball.x * sx, my + match.ball.y * sx, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // controls hint
    if (controlsHint) {
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      const w = ctx.measureText(controlsHint).width + 20;
      ctx.fillStyle = 'rgba(8,12,22,0.78)';
      rr(ctx, VIEW.w - w - 20, VIEW.h - 44, w, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#e8eef5';
      ctx.fillText(controlsHint, VIEW.w - w - 10, VIEW.h - 29);
    }
    // controlled player card
    const c = match.controlled;
    if (c) {
      ctx.fillStyle = 'rgba(8,12,22,0.78)';
      rr(ctx, 20, VIEW.h - 64, 210, 48, 8);
      ctx.fill();
      chip(30, VIEW.h - 53, match.teams[c.team].def);
      ctx.fillStyle = '#ffe14d';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${c.num}  ${c.name}`, 52, VIEW.h - 48);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(52, VIEW.h - 34, 164, 7);
      ctx.fillStyle = c.stamina > 0.3 ? '#58d68d' : '#e74c3c';
      ctx.fillRect(52, VIEW.h - 34, 164 * c.stamina, 7);
      ctx.font = '9px system-ui, sans-serif';
      ctx.fillStyle = '#9fb3c8';
      ctx.fillText('STAMINA', 52, VIEW.h - 21);
    }
    ctx.restore();
  }

  function drawBanner(match, time) {
    const b = match.banner;
    if (!b) return;
    const k = 1 - b.t / b.dur; // 0 → 1
    const inK = Math.min(1, k * 6);
    const outK = Math.min(1, b.t * 4);
    const a = Math.min(inK, outK);
    ctx.save();
    ctx.globalAlpha = a;
    if (b.kind === 'goal' || b.kind === 'big') {
      const big = b.kind === 'goal';
      const s = big ? 1 + Math.max(0, 0.6 - k * 4) + Math.sin(time * 10) * 0.02 : 1;
      // goal banner sits low so the net, scorer and confetti stay in view
      ctx.translate(VIEW.w / 2, big ? VIEW.h * 0.7 : VIEW.h * 0.36);
      ctx.fillStyle = 'rgba(8,12,22,0.72)';
      ctx.fillRect(-VIEW.w / 2, -70, VIEW.w, 140);
      if (big) {
        const team = match.teams[match.lastGoalTeam].def;
        ctx.fillStyle = team.kit;
        ctx.fillRect(-VIEW.w / 2, -70, VIEW.w, 6);
        ctx.fillRect(-VIEW.w / 2, 64, VIEW.w, 6);
      }
      ctx.scale(s, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${big ? 96 : 64}px system-ui, Impact, sans-serif`;
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#10141f';
      ctx.strokeText(b.text, 0, -10);
      const grad = ctx.createLinearGradient(0, -60, 0, 30);
      grad.addColorStop(0, '#fff7c2');
      grad.addColorStop(1, '#ffc928');
      ctx.fillStyle = grad;
      ctx.fillText(b.text, 0, -10);
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(b.sub, 0, 46);
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 34px system-ui, sans-serif';
      const w = Math.max(ctx.measureText(b.text).width, 120) + 60;
      const y = 120;
      ctx.fillStyle = 'rgba(8,12,22,0.82)';
      rr(ctx, VIEW.w / 2 - w / 2, y - 30, w, b.sub ? 74 : 60, 12);
      ctx.fill();
      ctx.fillStyle = '#ffe14d';
      ctx.fillText(b.text, VIEW.w / 2, y);
      if (b.sub) {
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillStyle = '#dfe6ee';
        ctx.fillText(b.sub, VIEW.w / 2, y + 28);
      }
    }
    ctx.restore();
  }

  function drawReplayOverlay(time, progress) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, VIEW.w, 56);
    ctx.fillRect(0, VIEW.h - 56, VIEW.w, 56);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let y = 56; y < VIEW.h - 56; y += 4) ctx.fillRect(0, y, VIEW.w, 1);
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText('REPLAY', 64, 28);
    if (Math.floor(time * 2) % 2 === 0) {
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.arc(42, 28, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cfd8e3';
    ctx.fillText('½ speed  ·  SPACE / ENTER to skip', VIEW.w - 30, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(40, VIEW.h - 30, VIEW.w - 80, 4);
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(40, VIEW.h - 30, (VIEW.w - 80) * (progress || 0), 4);
  }

  return {
    ctx,
    cam,
    buildPitch,
    updateCamera,
    burst,
    netRipple,
    updateParticles,
    drawWorld,
    drawHUD,
    drawBanner,
    drawReplayOverlay,
    drawPlayer,
    drawBall,
    rr,
    chip,
    particles,
  };
}

export { rr, shade, TEAMS };
