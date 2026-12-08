// Menus and overlays: title, team select, how-to-play, pause and the
// full-time summary. Each draw call registers its clickable buttons so the
// same screens work with the keyboard (arrows + Enter) and the mouse.

import { VIEW, TEAMS, DIFFICULTY, MATCH_LENGTHS } from './config.js';

export const CONTROLS = [
  ['Arrows / WASD', 'Run'],
  ['Shift', 'Sprint (uses stamina)'],
  ['X  (or J)', 'Pass to the teammate you face  ·  without the ball: switch player'],
  ['Space  (or K)', 'Hold to charge, release to shoot  ·  without the ball: slide tackle'],
  ['C  (or L)', 'Lofted through ball  ·  without the ball: call a teammate to press'],
  ['Up / Down while shooting', 'Aim high or low corner; push back for curl'],
  ['P / Esc', 'Pause'],
  ['M', 'Mute'],
  ['R', 'Restart match'],
];

export function createUI(r) {
  const { ctx, rr } = r;
  let buttons = [];

  function button(x, y, w, h, label, selected, action, opts = {}) {
    buttons.push({ x, y, w, h, action });
    ctx.save();
    ctx.fillStyle = selected ? '#ffe14d' : 'rgba(12,18,32,0.82)';
    rr(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = selected ? '#fff6c7' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = selected ? '#10141f' : '#f2f5f8';
    ctx.font = `${opts.weight || 800} ${opts.size || 20}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.restore();
  }

  function dim(a = 0.55) {
    ctx.fillStyle = `rgba(6,10,20,${a})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }

  function logo(cx, cy, time, scale = 1) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.rotate(-0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 120px system-ui, Impact, sans-serif';
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#0b1020';
    ctx.strokeText('GOLAZO!', 0, 0);
    const g = ctx.createLinearGradient(0, -60, 0, 60);
    g.addColorStop(0, '#fff8cf');
    g.addColorStop(0.5, '#ffd23f');
    g.addColorStop(1, '#ff8c1a');
    ctx.fillStyle = g;
    ctx.fillText('GOLAZO!', 0, 0);
    // shine sweep
    const sx = ((time * 260) % 1400) - 700;
    ctx.globalCompositeOperation = 'source-atop';
    const sh = ctx.createLinearGradient(sx - 60, 0, sx + 60, 0);
    sh.addColorStop(0, 'rgba(255,255,255,0)');
    sh.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    sh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(-400, -80, 800, 160);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#0b1020';
    rr(ctx, -150, 58, 300, 36, 8);
    ctx.fill();
    ctx.fillStyle = '#7fe3a0';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText('FIVE-A-SIDE FOOTBALL', 0, 77);
    ctx.restore();
    // a big ball bouncing on the logo's "!"
    const hop = Math.abs(Math.sin(time * 3)) * 46;
    ctx.save();
    ctx.translate(cx + 330, cy + 30);
    ctx.scale(3.2, 3.2);
    r.drawBall({ x: 0, y: 0, z: hop / 3.2, trail: null }, time * 4);
    ctx.restore();
  }

  function title(state, time) {
    buttons = [];
    dim(0.45);
    logo(VIEW.w / 2, 210, time);
    const items = ['KICK OFF', 'HOW TO PLAY', `SOUND: ${state.muted ? 'OFF' : 'ON'}`];
    const acts = ['setup', 'controls', 'mute'];
    items.forEach((it, i) => button(VIEW.w / 2 - 150, 360 + i * 70, 300, 54, it, state.sel === i, acts[i]));
    ctx.textAlign = 'center';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('Arrow keys + Enter, or click  ·  plays offline, no downloads', VIEW.w / 2, VIEW.h - 40);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffe14d';
    ctx.fillText('LIVE: AI EXHIBITION MATCH', VIEW.w / 2, VIEW.h - 64);
  }

  function stars(x, y, n) {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i < n ? '#ffd23f' : 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const rad = k % 2 ? 3.5 : 8;
        const px = x + i * 20 + Math.cos(a) * rad;
        const py = y + Math.sin(a) * rad;
        if (k) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.fill();
    }
  }

  function kitCard(x, y, team, label, time, selected) {
    ctx.save();
    ctx.fillStyle = selected ? 'rgba(255,225,77,0.14)' : 'rgba(12,18,32,0.82)';
    rr(ctx, x, y, 340, 250, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffe14d' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#9fb3c8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 170, y + 24);
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(team.name, x + 170, y + 58);
    // big kit preview: a player figure scaled up
    ctx.save();
    ctx.translate(x + 170, y + 140);
    ctx.scale(3.4, 3.4);
    r.drawPlayer({ x: 0, y: 0, face: -Math.PI / 2, anim: time * 6, vx: 120, vy: 0, skin: '#c68642', hair: '#2b1a0f', role: 'MID' }, team, { state: 0, time });
    ctx.restore();
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillStyle = '#ffe14d';
    ctx.textAlign = 'left';
    ctx.fillText('‹', x + 18, y + 140);
    ctx.textAlign = 'right';
    ctx.fillText('›', x + 322, y + 140);
    stars(x + 130, y + 222, team.stars);
    ctx.restore();
  }

  function setup(state, time) {
    buttons = [];
    dim(0.6);
    ctx.textAlign = 'center';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('MATCH SETUP', VIEW.w / 2, 70);
    const s = state.setup;
    kitCard(180, 110, TEAMS[s.home], 'YOU PLAY AS', time, state.sel === 0);
    kitCard(760, 110, TEAMS[s.away], 'OPPONENT', time, state.sel === 1);
    buttons.push({ x: 180, y: 110, w: 170, h: 250, action: 'home-' }, { x: 350, y: 110, w: 170, h: 250, action: 'home+' });
    buttons.push({ x: 760, y: 110, w: 170, h: 250, action: 'away-' }, { x: 930, y: 110, w: 170, h: 250, action: 'away+' });
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.textAlign = 'center';
    ctx.fillText('VS', VIEW.w / 2, 245);
    const diffKeys = Object.keys(DIFFICULTY);
    button(330, 400, 620, 52, `DIFFICULTY:  ‹ ${DIFFICULTY[diffKeys[s.diff]].label} ›`, state.sel === 2, 'diff+');
    button(330, 466, 620, 52, `MATCH LENGTH:  ‹ ${MATCH_LENGTHS[s.len].label} ›`, state.sel === 3, 'len+');
    button(430, 548, 420, 62, 'START MATCH', state.sel === 4, 'start', { size: 26, weight: 900 });
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.textAlign = 'center';
    ctx.fillText('Up/Down choose  ·  Left/Right change  ·  Enter start  ·  Esc back', VIEW.w / 2, 650);
    ctx.fillStyle = '#9fb3c8';
    ctx.fillText(`${TEAMS[s.home].short} attack to the right  ·  first to the most goals after two halves`, VIEW.w / 2, 676);
  }

  function controlsTable(x, y, w) {
    ctx.save();
    ctx.textBaseline = 'middle';
    CONTROLS.forEach(([k, d], i) => {
      const yy = y + i * 40;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(x, yy - 18, w, 36);
      ctx.fillStyle = '#ffe14d';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(k, x + 16, yy);
      ctx.fillStyle = '#e8eef5';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(d, x + 250, yy);
    });
    ctx.restore();
  }

  function controls(state) {
    buttons = [];
    dim(0.78);
    ctx.textAlign = 'center';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('HOW TO PLAY', VIEW.w / 2, 80);
    controlsTable(170, 150, 940);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = '#cfd8e3';
    ctx.textAlign = 'center';
    ctx.fillText('Your player has the yellow ring. Teammates find space on their own; the keeper is AI.', VIEW.w / 2, 540);
    ctx.fillText('Ball out: throw-ins, corners and goal kicks restart play. A late slide from behind gives a free kick.', VIEW.w / 2, 566);
    button(VIEW.w / 2 - 120, 620, 240, 52, 'BACK', true, 'back');
  }

  function pause(state) {
    buttons = [];
    dim(0.62);
    ctx.textAlign = 'center';
    ctx.font = '900 48px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('PAUSED', VIEW.w / 2, 110);
    ['RESUME', 'RESTART MATCH', `SOUND: ${state.muted ? 'OFF' : 'ON'}`, 'QUIT TO TITLE'].forEach((t, i) =>
      button(VIEW.w / 2 - 160, 150 + i * 62, 320, 50, t, state.sel === i, ['resume', 'restart', 'mute', 'quit'][i]),
    );
    ctx.save();
    ctx.translate(0, 0);
    ctx.globalAlpha = 0.92;
    controlsTable(220, 430, 840);
    ctx.restore();
  }

  function statRow(y, label, a, b, isPct) {
    const cx = VIEW.w / 2;
    const tot = a + b || 1;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fb3c8';
    ctx.fillText(label, cx, y - 12);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.fillText(isPct ? `${a}%` : String(a), cx - 230, y + 4);
    ctx.textAlign = 'left';
    ctx.fillText(isPct ? `${b}%` : String(b), cx + 230, y + 4);
    const w = 400;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(cx - w / 2, y, w, 8);
    return { cx, w, tot };
  }

  function summary(state, sum, time) {
    buttons = [];
    dim(0.72);
    const [a, b] = sum.teams;
    const res = a.score > b.score ? 'VICTORY' : a.score < b.score ? 'DEFEAT' : 'DRAW';
    ctx.textAlign = 'center';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillStyle = '#9fb3c8';
    ctx.fillText('FULL TIME', VIEW.w / 2, 46);
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillStyle = res === 'VICTORY' ? '#58d68d' : res === 'DEFEAT' ? '#ec7063' : '#ffe14d';
    ctx.fillText(res, VIEW.w / 2, 98);
    // score line
    ctx.fillStyle = 'rgba(12,18,32,0.9)';
    rr(ctx, VIEW.w / 2 - 380, 122, 760, 86, 14);
    ctx.fill();
    for (const [t, x, al] of [[a, VIEW.w / 2 - 360, 'left'], [b, VIEW.w / 2 + 360, 'right']]) {
      ctx.fillStyle = t.kit;
      rr(ctx, al === 'left' ? x : x - 20, 138, 20, 54, 4);
      ctx.fill();
      ctx.fillStyle = t.trim;
      ctx.fillRect(al === 'left' ? x : x - 20, 178, 20, 14);
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.textAlign = al;
      ctx.fillText(t.name, al === 'left' ? x + 34 : x - 34, 166);
    }
    ctx.textAlign = 'center';
    ctx.font = '900 56px system-ui, sans-serif';
    ctx.fillStyle = '#ffe14d';
    ctx.fillText(`${a.score} – ${b.score}`, VIEW.w / 2, 168);
    // scorers: one line per side under the score bar, then the stats panel
    ctx.font = '14px system-ui, sans-serif';
    for (const [team, x, al] of [[0, VIEW.w / 2 - 360, 'left'], [1, VIEW.w / 2 + 360, 'right']]) {
      const list = sum.scorers.filter((s) => s.team === team);
      ctx.textAlign = al;
      ctx.fillStyle = '#e8eef5';
      let line = list.map((s) => `${s.name} ${s.minute}'${s.og ? ' (og)' : ''}`).join(',  ');
      if (line.length > 48) line = `${line.slice(0, 46)}…`;
      ctx.fillText(line ? `GOALS:  ${line}` : 'no goals', x, 228);
    }
    ctx.fillStyle = 'rgba(12,18,32,0.78)';
    rr(ctx, VIEW.w / 2 - 300, 242, 600, 304, 14);
    ctx.fill();
    // stats
    const rows = [
      ['POSSESSION', a.poss, b.poss, true],
      ['SHOTS', a.shots, b.shots],
      ['ON TARGET', a.onTarget, b.onTarget],
      ['PASSES COMPLETED', a.passes, b.passes],
      ['TACKLES', a.tackles, b.tackles],
      ['SAVES', a.saves, b.saves],
    ];
    rows.forEach(([label, x, y, pct], i) => {
      const yy = 284 + i * 46;
      const { cx, w, tot } = statRow(yy, label, x, y, pct);
      // the two bars grow in from each end and meet at their share
      const k = Math.min(1, time * 1.5);
      ctx.fillStyle = a.kit === '#ecf0f1' ? '#bdc3c7' : a.kit;
      ctx.fillRect(cx - w / 2, yy, w * (x / tot) * k, 8);
      ctx.fillStyle = b.kit === '#ecf0f1' ? '#bdc3c7' : b.kit;
      const bw = w * (y / tot) * k;
      ctx.fillRect(cx + w / 2 - bw, yy, bw, 8);
    });
    if (sum.motm) {
      const m = sum.motm;
      ctx.fillStyle = 'rgba(12,18,32,0.9)';
      rr(ctx, VIEW.w / 2 - 230, 560, 460, 46, 10);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = '#9fb3c8';
      ctx.fillText('PLAYER OF THE MATCH', VIEW.w / 2, 576);
      ctx.font = '900 17px system-ui, sans-serif';
      ctx.fillStyle = '#ffe14d';
      const line = `${m.num} ${m.name} (${sum.teams[m.team].short}) — ${m.st.goals} goals · ${m.st.tackles} tackles · ${m.st.saves} saves`;
      ctx.fillText(line, VIEW.w / 2, 595);
    }
    button(VIEW.w / 2 - 290, 630, 270, 56, 'REMATCH', state.sel === 0, 'rematch', { size: 22, weight: 900 });
    button(VIEW.w / 2 + 20, 630, 270, 56, 'MAIN MENU', state.sel === 1, 'quit', { size: 22, weight: 900 });
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.textAlign = 'center';
    ctx.fillText('Left/Right + Enter, or click', VIEW.w / 2, 712);
  }

  function hit(x, y) {
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.action;
    }
    return null;
  }

  return { title, setup, controls, pause, summary, hit, logo };
}
