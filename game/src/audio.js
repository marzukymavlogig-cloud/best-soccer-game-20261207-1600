// Every sound in Golazo! is synthesised here with WebAudio — no audio files.
// A looping filtered-noise crowd bed swells with match excitement; kicks,
// bounces, the post, the net, whistles and the goal roar are one-shots.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let crowdFilter = null;
  let muted = false;
  let noiseBuf = null;

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      // brown-ish noise: warmer, more like a stadium than hiss
      last = (last + (Math.random() * 2 - 1) * 0.08) * 0.985;
      d[i] = last * 3.2 + (Math.random() * 2 - 1) * 0.12;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    crowdFilter = ctx.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 700;
    crowdFilter.Q.value = 0.5;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.0;
    src.connect(crowdFilter).connect(crowdGain).connect(master);
    src.start();
  }

  function env(g, t, a, peak, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
  }

  function tone(freq, type, dur, peak, slideTo) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env(g, t, 0.005, peak, dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function noise(dur, peak, freq, q = 1, type = 'bandpass') {
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, 0.004, peak, dur);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }

  const api = {
    init,
    resume() {
      init();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.7;
      return muted;
    },
    crowd(level) {
      if (!ctx || !crowdGain) return;
      const t = ctx.currentTime;
      crowdGain.gain.setTargetAtTime(0.05 + level * 0.32, t, 0.25);
      crowdFilter.frequency.setTargetAtTime(500 + level * 700, t, 0.3);
    },
    kick(power = 0.5) {
      tone(140 + power * 60, 'sine', 0.09 + power * 0.06, 0.35 + power * 0.4, 50);
      noise(0.05, 0.25 + power * 0.3, 1800, 0.8);
    },
    bounce(v = 100) {
      tone(95, 'sine', 0.06, Math.min(0.3, v / 900), 60);
    },
    post() {
      [523, 1046, 1568, 2093].forEach((f, i) => tone(f * 1.01, 'triangle', 0.6 - i * 0.1, 0.18 / (i + 1)));
      tone(180, 'square', 0.08, 0.12, 90);
    },
    net() {
      noise(0.35, 0.3, 2400, 0.6, 'highpass');
    },
    tackle() {
      noise(0.12, 0.35, 600, 0.9);
      tone(110, 'sine', 0.08, 0.25, 55);
    },
    slide() {
      noise(0.3, 0.18, 1300, 0.4, 'lowpass');
    },
    whistle(kind = 'short') {
      if (!ctx) return;
      const blasts = kind === 'final' ? [0, 0.32, 0.64] : kind === 'double' ? [0, 0.3] : kind === 'long' ? [0] : [0];
      const len = kind === 'long' || kind === 'final' ? 0.55 : 0.22;
      for (const at of blasts) {
        const t = ctx.currentTime + at;
        const o = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = 2900;
        lfo.frequency.value = 38;
        lg.gain.value = 140;
        lfo.connect(lg).connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        g.gain.setValueAtTime(0.16, t + len - 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(master);
        o.start(t);
        lfo.start(t);
        o.stop(t + len + 0.05);
        lfo.stop(t + len + 0.05);
      }
    },
    goal() {
      if (!ctx) return;
      // roar: crowd bed spikes, plus a stadium horn chord
      const t = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(t);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
      crowdGain.gain.linearRampToValueAtTime(0.85, t + 0.25);
      crowdGain.gain.setTargetAtTime(0.25, t + 2.2, 0.8);
      [220, 277, 330, 440].forEach((f) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1400;
        g.gain.setValueAtTime(0.0001, t + 0.1);
        g.gain.exponentialRampToValueAtTime(0.06, t + 0.25);
        g.gain.setValueAtTime(0.06, t + 1.1);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
        o.connect(lp).connect(g).connect(master);
        o.start(t + 0.1);
        o.stop(t + 1.7);
      });
      noise(1.6, 0.4, 900, 0.3);
    },
    groan() {
      noise(0.8, 0.22, 380, 0.7);
    },
    // the crowd's rising "ooh" at a near miss: a swept band of noise
    ooh() {
      if (!ctx) return;
      const t = ctx.currentTime;
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 2.5;
      f.frequency.setValueAtTime(320, t);
      f.frequency.exponentialRampToValueAtTime(760, t + 0.45);
      f.frequency.exponentialRampToValueAtTime(420, t + 1.1);
      const g = ctx.createGain();
      env(g, t, 0.15, 0.5, 1.0);
      s.connect(f).connect(g).connect(master);
      s.start(t, Math.random());
      s.stop(t + 1.3);
    },
    save() {
      noise(0.5, 0.25, 700, 0.5);
      tone(160, 'sine', 0.1, 0.3, 70);
    },
    ui() {
      tone(880, 'triangle', 0.07, 0.12, 1320);
    },
    select() {
      tone(660, 'triangle', 0.12, 0.16, 990);
      tone(990, 'triangle', 0.16, 0.1, 1480);
    },
  };
  return api;
}
