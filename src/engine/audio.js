// Procedural WebAudio: synthesized sfx presets + lookahead-scheduled generative music. No audio files.
// Every export is a safe no-op if WebAudio is unavailable or not yet unlocked.
import { G } from '../state.js';

let ac = null, master, comp, musicBus, duckGain, sfxBus, noiseBuf;
const vol = { master: 0.8, music: 0.6, sfx: 0.8 };
const rnd = (a, b) => a + Math.random() * (b - a);
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export function initAudio() {
  try {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
      master = ac.createGain(); musicBus = ac.createGain(); duckGain = ac.createGain(); sfxBus = ac.createGain();
      musicBus.connect(duckGain).connect(master); sfxBus.connect(master); master.connect(comp).connect(ac.destination);
      const n = ac.sampleRate; noiseBuf = ac.createBuffer(1, n, n);
      const ch = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
      const s = G && G.save && G.save.settings;
      setVolumes(s ? { master: s.master, music: s.music, sfx: s.sfx } : {});
      document.addEventListener('visibilitychange', () => { if (!ac) return; document.hidden ? ac.suspend() : ac.resume(); });
      setInterval(schedule, 25);
    }
    if (ac.state === 'suspended' && !document.hidden) ac.resume();
  } catch (e) { ac = null; }
}

export const audioRunning = () => !!ac && ac.state === 'running';

export function setVolumes(v = {}) {
  for (const k of ['master', 'music', 'sfx']) if (typeof v[k] === 'number') vol[k] = Math.max(0, Math.min(1, v[k]));
  if (!ac) return;
  const t = ac.currentTime;
  master.gain.setTargetAtTime(vol.master * vol.master, t, 0.02); // squared = perceptual curve
  musicBus.gain.setTargetAtTime(vol.music * vol.music * 0.55, t, 0.02);
  sfxBus.gain.setTargetAtTime(vol.sfx * vol.sfx, t, 0.02);
}

// ---------- synthesis primitives ----------
// env: attack a, decay to 0 over d. Returns end time.
function env(g, t, peak, a, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  return t + a + d;
}
function tone(out, { type = 'sine', f = 440, f2 = 0, t = ac.currentTime, a = 0.005, d = 0.1, v = 0.2, slide = 0, filter = 0, q = 1, ftype = 'lowpass', detune = 0 }) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + (slide || a + d));
  let node = o;
  if (filter) { const bq = ac.createBiquadFilter(); bq.type = ftype; bq.frequency.value = filter; bq.Q.value = q; o.connect(bq); node = bq; }
  node.connect(g).connect(out);
  const end = env(g, t, v, a, d);
  o.start(t); o.stop(end + 0.02);
  return o;
}
function noise(out, { t = ac.currentTime, a = 0.002, d = 0.1, v = 0.2, ftype = 'bandpass', f = 1500, f2 = 0, q = 1, rate = 1 }) {
  const s = ac.createBufferSource(), bq = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.playbackRate.value = rate; s.loop = true;
  bq.type = ftype; bq.frequency.setValueAtTime(f, t); bq.Q.value = q;
  if (f2) bq.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + a + d);
  s.connect(bq).connect(g).connect(out);
  const end = env(g, t, v, a, d);
  s.start(t, Math.random() * 0.5); s.stop(end + 0.02);
  return s;
}

// ---------- sfx presets ----------
const PENTA = [0, 2, 4, 7, 9];
let combo = 0, lastPickup = -1;
const PRESETS = {
  hit(o, p) { noise(o, { d: 0.05, v: 0.22, f: 1600 * p, q: 1.2 }); tone(o, { type: 'square', f: 260 * p, f2: 110 * p, d: 0.06, v: 0.06, filter: 1800 }); },
  crit(o, p) {
    noise(o, { d: 0.07, v: 0.25, ftype: 'highpass', f: 2500 * p });
    tone(o, { type: 'triangle', f: 1100 * p, f2: 520 * p, d: 0.12, v: 0.14 });
    tone(o, { type: 'square', f: 180 * p, f2: 70, d: 0.08, v: 0.08, filter: 1200 });
  },
  kill(o, p) { tone(o, { f: 420 * p, f2: 70, d: 0.12, v: 0.22, slide: 0.1 }); noise(o, { d: 0.06, v: 0.1, ftype: 'lowpass', f: 900 }); },
  pickup(o) {
    const now = ac.currentTime;
    combo = now - lastPickup < 0.4 ? Math.min(combo + 1, 12) : 0; lastPickup = now;
    const st = PENTA[combo % 5] + 12 * Math.floor(combo / 5), f = mtof(76 + st);
    tone(o, { type: 'sine', f, d: 0.09, v: 0.12 }); tone(o, { type: 'triangle', f: f * 2, d: 0.05, v: 0.04 });
  },
  levelup(o) {
    const t = ac.currentTime;
    [72, 76, 79, 84, 88].forEach((m, i) => { tone(o, { type: 'triangle', f: mtof(m), t: t + i * 0.06, d: 0.35, v: 0.13 }); tone(o, { type: 'sine', f: mtof(m + 12), t: t + i * 0.06, d: 0.2, v: 0.04 }); });
    noise(o, { t: t + 0.25, a: 0.05, d: 0.5, v: 0.05, ftype: 'highpass', f: 6000 });
  },
  chest(o) {
    const t = ac.currentTime;
    tone(o, { f: 120, f2: 50, d: 0.3, v: 0.3 }); noise(o, { d: 0.15, v: 0.12, ftype: 'lowpass', f: 600 });
    for (let i = 0; i < 6; i++) tone(o, { type: 'triangle', f: mtof(79 + i * 2), t: t + 0.1 + i * 0.05, d: 0.12, v: 0.06 });
  },
  chestOpen(o) {
    const t = ac.currentTime;
    [60, 64, 67, 71, 74].forEach(m => tone(o, { type: 'sawtooth', f: mtof(m), t, a: 0.15, d: 0.9, v: 0.035, filter: 2200 }));
    [84, 88, 91, 96].forEach((m, i) => bellTone(o, mtof(m), t + 0.12 + i * 0.08, 0.07));
    noise(o, { t, a: 0.2, d: 0.6, v: 0.06, ftype: 'highpass', f: 5000 });
  },
  hurt(o, p) { tone(o, { type: 'sawtooth', f: 200 * p, f2: 60, d: 0.22, v: 0.16, filter: 900 }); noise(o, { d: 0.12, v: 0.15, ftype: 'lowpass', f: 1200, f2: 300 }); },
  boss(o) {
    const t = ac.currentTime;
    tone(o, { type: 'sawtooth', f: 55, f2: 41, a: 0.3, d: 1.8, v: 0.22, filter: 400, q: 4 });
    tone(o, { type: 'sawtooth', f: 55 * 1.5, f2: 41 * 1.5, a: 0.3, d: 1.6, v: 0.1, filter: 300, detune: 12 });
    noise(o, { t, a: 0.4, d: 1.4, v: 0.18, ftype: 'lowpass', f: 300, f2: 80 });
    tone(o, { type: 'square', f: mtof(50), t: t + 0.1, d: 0.6, v: 0.05, filter: 700 });
  },
  shoot(o, p) { tone(o, { type: 'square', f: 900 * p, f2: 420 * p, d: 0.06, v: 0.04, filter: 3000 }); noise(o, { d: 0.03, v: 0.04, ftype: 'highpass', f: 4000 }); },
  swing(o, p) { noise(o, { a: 0.03, d: 0.14, v: 0.16, f: 500 * p, f2: 2600 * p, q: 2 }); },
  bell(o, p) { bellTone(o, mtof(69) * p, ac.currentTime, 0.14); tone(o, { f: 90, f2: 45, d: 0.3, v: 0.15 }); },
  explode(o, p) {
    noise(o, { d: 0.55, v: 0.32, ftype: 'lowpass', f: 2400 * p, f2: 90, q: 0.7 });
    tone(o, { f: 130 * p, f2: 38, d: 0.35, v: 0.32, slide: 0.3 });
  },
  click(o) { tone(o, { type: 'square', f: 1250, d: 0.025, v: 0.05, filter: 4000 }); tone(o, { f: 2500, d: 0.02, v: 0.03 }); },
  hover(o) { tone(o, { f: 1800, d: 0.018, v: 0.025 }); },
  win(o) {
    const t = ac.currentTime;
    [[67, 0], [72, 0.12], [76, 0.24], [79, 0.36], [84, 0.56]].forEach(([m, dt]) => {
      tone(o, { type: 'triangle', f: mtof(m), t: t + dt, d: 0.5, v: 0.13 }); tone(o, { type: 'square', f: mtof(m - 12), t: t + dt, d: 0.3, v: 0.03, filter: 1500 });
    });
    [72, 76, 79].forEach(m => tone(o, { type: 'sawtooth', f: mtof(m), t: t + 0.56, a: 0.05, d: 1.4, v: 0.04, filter: 2500 }));
  },
  lose(o) {
    const t = ac.currentTime;
    [[69, 0], [65, 0.25], [62, 0.5], [57, 0.8]].forEach(([m, dt]) => tone(o, { type: 'triangle', f: mtof(m), f2: mtof(m) * 0.97, t: t + dt, d: 0.6, v: 0.12 }));
    tone(o, { type: 'sawtooth', f: mtof(45), t: t + 0.8, a: 0.1, d: 1.5, v: 0.08, filter: 500 });
  },
  evolve(o) {
    const t = ac.currentTime;
    tone(o, { type: 'sawtooth', f: 110, f2: 880, a: 0.05, d: 0.8, slide: 0.7, v: 0.07, filter: 3000 });
    noise(o, { a: 0.4, d: 0.6, v: 0.08, f: 800, f2: 6000, q: 3 });
    [72, 79, 84, 88, 91].forEach((m, i) => bellTone(o, mtof(m), t + 0.55 + i * 0.06, 0.08));
  },
};
function bellTone(o, f, t, v) { // inharmonic partials = bell
  [[1, 1, 1.2], [2.76, 0.5, 0.7], [5.4, 0.25, 0.4], [8.9, 0.12, 0.25]].forEach(([r, a, d]) => tone(o, { f: f * r, t, d, v: v * a, a: 0.002 }));
}
const PRIORITY = new Set(['levelup', 'chest', 'chestOpen', 'boss', 'win', 'lose', 'evolve', 'click', 'hurt']);
const lastAt = {};
let voices = 0;

// opts: {vol=1, pitch=1, pan=0}
export function sfx(name, opts = {}) {
  if (!ac || ac.state !== 'running') return;
  const fn = PRESETS[name]; if (!fn) return;
  const now = ac.currentTime;
  if (now - (lastAt[name] || -1) < 0.04) return;
  if (voices >= 12 && !PRIORITY.has(name)) return;
  lastAt[name] = now;
  try {
    const g = ac.createGain(); g.gain.value = opts.vol == null ? 1 : opts.vol;
    let out = g;
    if (opts.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan)); g.connect(p); out = p; }
    out.connect(sfxBus);
    voices++;
    fn(g, (opts.pitch || 1) * rnd(0.94, 1.06));
    setTimeout(() => { voices--; g.disconnect(); }, 2500); // longest preset < 2.5s
  } catch (e) { /* never throw from audio */ }
}

// ---------- music ----------
// Each track: bpm, steps per bar (16ths), bars of chords (midi roots + quality), and a step(t, i, ctx) scheduler.
const CHORD = { m: [0, 3, 7], M: [0, 4, 7], d: [0, 3, 6] };
const TRACKS = {
  title: {
    bpm: 76, prog: [[57, 'm'], [53, 'M'], [48, 'M'], [55, 'M'], [57, 'm'], [50, 'm'], [52, 'M'], [52, 'M']],
    step(tr, t, i, s16) {
      const bar = Math.floor(i / 16) % this.prog.length, [root, q] = this.prog[bar], ch = CHORD[q], st = i % 16;
      if (st === 0) { // warm pad for the whole bar
        ch.forEach(n => [-6, 6].forEach(dt => tone(tr.out, { type: 'sawtooth', f: mtof(root + n + 12), t, a: 0.8, d: s16 * 16 + 0.6, v: 0.018, filter: 900, detune: dt })));
        tone(tr.out, { type: 'sine', f: mtof(root - 12), t, a: 0.3, d: s16 * 16, v: 0.09 });
      }
      if (st % 2 === 0) { // music-box arpeggio in 8ths
        const pat = [0, 1, 2, 3, 2, 1, 0, 2], k = pat[(st / 2) % 8], n = ch[k % 3] + (k === 3 ? 12 : 0);
        musicBox(tr.out, mtof(root + n + 24), t, 0.05);
        if (st === 14 && Math.random() < 0.4) musicBox(tr.out, mtof(root + ch[2] + 36), t + s16, 0.025);
      }
    },
  },
  run: {
    bpm: 128, prog: [[57, 'm'], [53, 'M'], [55, 'M'], [52, 'm'], [57, 'm'], [53, 'M'], [50, 'm'], [52, 'M']],
    step(tr, t, i, s16, I) {
      const bar = Math.floor(i / 16) % this.prog.length, [root, q] = this.prog[bar], ch = CHORD[q], st = i % 16;
      // pulse bass: driving 8ths with octave pops
      if (st % 2 === 0) tone(tr.out, { type: 'square', f: mtof(root - 24 + (st % 8 === 6 ? 12 : 0)), t, a: 0.004, d: s16 * 1.6, v: 0.07, filter: 500 + 900 * I, q: 3 });
      kick(tr.out, t, st, 0.5 + 0.3 * I, [0, 4, 8, 12]);
      if (I > 0.15 && st % 2 === 0) hat(tr.out, t, st % 4 === 2 ? 0.05 : 0.025);
      if (I > 0.45 && (st === 4 || st === 12)) snare(tr.out, t, 0.12);
      if (I > 0.3) { // 16th arpeggio
        const n = ch[[0, 1, 2, 1][st % 4]] + (st >= 8 ? 12 : 0);
        tone(tr.out, { type: 'triangle', f: mtof(root + n + 12), t, d: s16 * 0.9, v: 0.035 * Math.min(1, (I - 0.3) * 3) });
      }
      if (I > 0.7 && st === 0) ch.forEach(n => tone(tr.out, { type: 'sawtooth', f: mtof(root + n), t, a: 0.2, d: s16 * 16, v: 0.016, filter: 1600 }));
      if (I > 0.85 && st % 4 === 0) hat(tr.out, t + s16, 0.02);
    },
  },
  boss: {
    bpm: 150, prog: [[50, 'm'], [51, 'M'], [50, 'm'], [49, 'd']],
    step(tr, t, i, s16) {
      const bar = Math.floor(i / 16) % this.prog.length, [root, q] = this.prog[bar], ch = CHORD[q], st = i % 16;
      tone(tr.out, { type: 'sawtooth', f: mtof(root - 24 + (st % 4 === 3 ? 12 : 0)), t, d: s16 * 0.9, v: 0.06, filter: 700, q: 6 });
      kick(tr.out, t, st, 0.8, [0, 3, 6, 8, 11, 14]);
      if (st === 4 || st === 12) snare(tr.out, t, 0.15);
      hat(tr.out, t, st % 2 ? 0.015 : 0.035);
      if (st % 2 === 0) tone(tr.out, { type: 'square', f: mtof(root + ch[[0, 2, 1, 2, 0, 1, 2, 1][(st / 2) % 8]] + 12), t, d: s16 * 1.2, v: 0.022, filter: 1800 });
      if (st === 0) { // ominous choir-ish pad + low drone
        ch.forEach(n => tone(tr.out, { type: 'sawtooth', f: mtof(root + n), t, a: 0.3, d: s16 * 16, v: 0.02, filter: 900, detune: rnd(-8, 8) }));
        if (bar === 3) noise(tr.out, { t: t + s16 * 12, a: s16 * 4, d: 0.05, v: 0.06, ftype: 'highpass', f: 1500, f2: 6000 });
      }
    },
  },
};
function musicBox(o, f, t, v) { tone(o, { f, t, a: 0.002, d: 0.9, v }); tone(o, { f: f * 3, t, a: 0.002, d: 0.25, v: v * 0.25 }); tone(o, { type: 'triangle', f: f * 2, t, a: 0.002, d: 0.4, v: v * 0.2 }); }
function kick(o, t, st, v, at) { if (at.includes(st)) tone(o, { f: 150, f2: 42, t, a: 0.002, d: 0.22, slide: 0.12, v }); }
function hat(o, t, v) { noise(o, { t, d: 0.035, v, ftype: 'highpass', f: 8000 }); }
function snare(o, t, v) { noise(o, { t, d: 0.14, v, f: 1800, q: 0.8 }); tone(o, { type: 'triangle', f: 220, f2: 160, t, d: 0.08, v: v * 0.6 }); }

let active = [], current = null, intensity = 0, targetIntensity = 0, ducked = false;

export function music(name) {
  if (name === (current && current.name)) return;
  const pending = name; current = { name: pending };
  if (!ac) { current.lazy = true; return; } // started once audio unlocks
  startTrack(pending);
}
function startTrack(name) {
  const t = ac.currentTime;
  for (const tr of active) if (!tr.dying) { tr.dying = t + 1.6; tr.out.gain.setTargetAtTime(0.0001, t, 0.4); }
  if (!name || !TRACKS[name]) { current = { name: null }; return; }
  const out = ac.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.setTargetAtTime(1, t, 0.35); out.connect(musicBus);
  const tr = { name, def: TRACKS[name], out, i: 0, next: t + 0.08 };
  active.push(tr); current = tr;
}
export function setMusicIntensity(x) { targetIntensity = Math.max(0, Math.min(1, +x || 0)); }

function schedule() {
  if (!ac || ac.state !== 'running') return;
  try {
    const now = ac.currentTime;
    if (current && current.lazy) startTrack(current.name);
    intensity += (targetIntensity - intensity) * 0.02;
    const duck = G && G.scene === 'pause';
    if (duck !== ducked) { ducked = duck; duckGain.gain.setTargetAtTime(duck ? 0.3 : 1, now, 0.15); }
    active = active.filter(tr => { if (tr.dying && now > tr.dying) { tr.out.disconnect(); return false; } return true; });
    for (const tr of active) {
      const s16 = 60 / tr.def.bpm / 4;
      if (tr.next < now - 0.2) tr.next = now + 0.05; // fell behind (tab throttled): resync instead of bursting
      while (tr.next < now + 0.12) {
        if (!tr.dying || tr.next < tr.dying) tr.def.step(tr, tr.next, tr.i, s16, intensity);
        tr.next += s16; tr.i++;
      }
    }
  } catch (e) { /* never throw from audio */ }
}
