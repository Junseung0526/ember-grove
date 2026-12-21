// Per-weapon behaviour. WEAPON_FN[id].update(run, w, st, dt) casts; optional .draw(ctx, run, w, st) for persistent visuals.
// SHOT_FN[kind] = { update?, hit?, end?, draw(ctx, s, run), ground? } — generic shot loop lives in world.js.
import { G } from '../state.js';
import {
  addShot, hurt, queryCircle, nearest, nearestN, randomEnemyNear, burst, addShake, addFx, playSfx, rand,
} from './world.js';
import { spr, glow, hasArt } from './render.js';

const TAU = Math.PI * 2;
const ready = (w, st, dt) => (w.cd -= dt) <= 0 ? (w.cd += st.cd, true) : false;

function aimAngle(run) {
  const p = run.player;
  if (p.moving) return Math.atan2(p.my, p.mx);
  return p.face < 0 ? Math.PI : 0;
}
function explode(run, x, y, R, dmg, src, kb = 2.5, color = '#ffb43a') {
  for (const e of queryCircle(x, y, R)) hurt(run, e, dmg, src, e.x - x, e.y - y, kb);
  addFx(run, 'boom', x, y, { max: 0.45, r: R, c: color });
  burst(run, x, y, 16, [color, '#fff', '#ff5a2a'], R * 2.6, 0.5, { add: true });
  playSfx(run, 'explode', 0.07, { vol: 0.7 });
  addShake(run, 2, 0.1);
}
function segHits(run, x0, y0, a, len, width) {
  const ux = Math.cos(a), uy = Math.sin(a), out = [];
  for (const e of run.enemies) {
    if (e.hp <= 0) continue;
    const ex = e.x - x0, ey = e.y - e.size * 0.3 - y0, along = ex * ux + ey * uy;
    if (along < -e.r || along > len + e.r) continue;
    const perp = Math.abs(-ex * uy + ey * ux);
    if (perp < width / 2 + e.r) out.push(e);
  }
  return out;
}

// ---------------------------------------------------------------- weapons
export const WEAPON_FN = {
  swing: {
    update(run, w, st, dt) {
      if (!ready(w, st, dt)) return;
      const p = run.player, tg = nearest(run, p.x, p.y - 18, 150 * st.area);
      const base = tg ? Math.atan2(tg.y - (p.y - 18), tg.x - p.x) : aimAngle(run), offs = [0, Math.PI, Math.PI / 2, -Math.PI / 2];
      for (let i = 0; i < st.count; i++) {
        addShot(run, { kind: 'arc', src: w.id, a: base + offs[i % 4], R: 115 * st.area, span: 2.5, life: st.dur + i * 0.11, delay: i * 0.11,
          dmg: st.dmg, kb: 2.2, flip: i % 2, done: false, col: '#ffb43a' });
      }
      if (tg) p.face = tg.x < p.x ? -1 : 1;
      p.cast = 0.25;
    },
  },
  halo: {
    update(run, w, st, dt) {
      const p = run.player, R = 140 * st.area;
      if ((w.t -= dt) <= 0) {
        w.t = 0.3;
        for (const e of queryCircle(p.x, p.y - 16, R)) hurt(run, e, st.dmg * 0.6, w.id, e.x - p.x, e.y - p.y, 0.6);
      }
      if (ready(w, st, dt)) {
        addShot(run, { kind: 'wave', src: w.id, follow: true, R: 0, maxR: 320 * st.area, life: 0.6, dmg: st.dmg * 1.6, kb: 3, col: '#ffcf4a', hitSet: new Set() });
        playSfx(run, 'swing', 0.2, { pitch: 0.7 });
      }
      w.spin = (w.spin || 0) + dt * 2.2;
      if (Math.random() < 0.6) {
        const a = Math.random() * TAU;
        burst(run, p.x + Math.cos(a) * R, p.y - 16 + Math.sin(a) * R * 0.9, 1, ['#ffcf4a', '#ff7b2a'], 30, 0.5, { up: 40, add: true });
      }
    },
    draw(ctx, run, w, st) {
      const p = run.player, R = 140 * st.area, y = p.y - 16;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      glow(ctx, p.x, y, R * 1.15, '#ff9a3a', 0.25);
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = k === 2 ? 'rgba(255,255,220,0.8)' : `rgba(255,${140 + k * 50},60,${0.35 + k * 0.1})`;
        ctx.lineWidth = (3 - k) * 5;
        ctx.beginPath(); ctx.arc(p.x, y, R - k * 3, 0, TAU); ctx.stroke();
      }
      for (let i = 0; i < 10; i++) {
        const a = w.spin + i / 10 * TAU, fx = p.x + Math.cos(a) * R, fy = y + Math.sin(a) * R;
        glow(ctx, fx, fy, 20, '#ffcf4a', 0.9);
        spr(ctx, 'fireball_anim', fx, fy, 22, { anchor: 'center', rot: a + Math.PI / 2 + Math.PI, f: G.t * 14 + i, fb: 'fireball' });
      }
      ctx.restore();
    },
  },
  dart: {
    update(run, w, st, dt) {
      if ((w.cd -= dt) > 0) return;
      const p = run.player, tg = nearestN(run, p.x, p.y - 20, st.count, 640);
      if (!tg.length) { w.cd = 0.1; return; }
      w.cd += st.cd;
      for (let i = 0; i < st.count; i++) {
        const e = tg[i % tg.length], a = Math.atan2(e.y - e.size * 0.3 - (p.y - 22), e.x - p.x) + (i >= tg.length ? rand(-0.25, 0.25) : 0);
        addShot(run, { kind: 'dart', src: w.id, x: p.x, y: p.y - 22, vx: Math.cos(a) * st.speed, vy: Math.sin(a) * st.speed, a,
          life: st.dur, r: 12 * st.area, dmg: st.dmg, pierce: st.pierce, sz: 30 * st.area });
      }
      p.cast = 0.25;
      playSfx(run, 'shoot', 0.06);
    },
  },
  meteor: {
    update(run, w, st, dt) {
      if (!ready(w, st, dt)) return;
      const p = run.player;
      for (let i = 0; i < st.count; i++) {
        const e = randomEnemyNear(run, p.x, p.y, 520);
        const tx = e ? e.x + rand(-20, 20) : p.x + rand(-300, 300), ty = e ? e.y + rand(-20, 20) : p.y + rand(-220, 220);
        addShot(run, { kind: 'meteor', src: w.id, x: tx, y: ty, life: st.dur + i * 0.09, max: st.dur + i * 0.09, R: 90 * st.area, dmg: st.dmg });
      }
      p.cast = 0.25;
    },
  },
  orbit: {
    update(run, w, st, dt) {
      w.ang = (w.ang || 0) + st.speed * dt;
      if (w.on > 0) {
        w.on -= dt;
        if (w.on <= 0) w.cd = st.cd;
      } else if ((w.cd -= dt) <= 0) { w.on = st.dur; w.hit = new Map(); playSfx(run, 'swing', 0.2, { pitch: 1.8, vol: 0.5 }); }
      if (!(w.on > 0)) return;
      orbitHits(run, w, st, orbitPos(run, w, st, w.ang, 80 * st.area), 16 * st.area, 0.45);
    },
    draw(ctx, run, w, st) {
      if (!(w.on > 0)) return;
      const k = Math.min(1, w.on * 4, (st.dur - w.on) * 6 + 0.2);
      drawFireflies(ctx, orbitPos(run, w, st, w.ang, 80 * st.area * (0.6 + 0.4 * k)), k, '#d8ff6a', st.area);
    },
  },
  swarm: {
    update(run, w, st, dt) {
      w.ang = (w.ang || 0) + st.speed * dt;
      w.hit ??= new Map();
      const pts = swarmPos(run, w, st);
      orbitHits(run, w, st, pts, 20 * st.area, 0.35);
      if (ready(w, st, dt)) {
        const q = pts[(Math.random() * pts.length) | 0], e = nearest(run, q.x, q.y, 420);
        if (e) addShot(run, { kind: 'spark', src: w.id, x: q.x, y: q.y, vx: 0, vy: -200, tgt: e, life: 1.6, r: 10, dmg: st.dmg * 0.7, pierce: 0, sp: 520 });
      }
    },
    draw(ctx, run, w, st) {
      const pts = swarmPos(run, w, st);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const q of pts) {
        glow(ctx, q.x, q.y, 34 * st.area, '#ffe96a', 0.7);
        star(ctx, q.x, q.y, 13 * st.area, 5 * st.area, G.t * 3 + q.i, '#fff8c0');
      }
      ctx.restore();
    },
  },
  lance: {
    update(run, w, st, dt) {
      if ((w.cd -= dt) > 0) return;
      const p = run.player, tg = nearestN(run, p.x, p.y, st.count, 600);
      if (!tg.length) { w.cd = 0.1; return; }
      w.cd += st.cd;
      const ox = p.x, oy = p.y - 24;
      for (let i = 0; i < st.count; i++) {
        const e = tg[i % tg.length];
        let a = Math.atan2(e.y - e.size * 0.3 - oy, e.x - ox);
        if (i >= tg.length) a += (i / st.count) * TAU;
        fireBeam(run, w.id, ox, oy, a, 540 * st.area, 26 * st.area, st.dmg, st.dur, '#bfe4ff');
      }
      p.cast = 0.25;
      playSfx(run, 'shoot', 0.08, { pitch: 1.6 });
    },
  },
  fullmoon: {
    update(run, w, st, dt) {
      w.ang = (w.ang || 0) + st.speed * dt;
      if (!ready(w, st, dt)) return;
      const p = run.player, ox = p.x, oy = p.y - 24;
      for (let i = 0; i < st.count; i++) fireBeam(run, w.id, ox, oy, w.ang + i / st.count * TAU, 720 * st.area, 34 * st.area, st.dmg, st.dur, '#dff0ff');
      addFx(run, 'ring', ox, oy, { max: 0.5, r: 200 * st.area, c: '#dff0ff' });
      playSfx(run, 'bell', 0.2, { pitch: 1.5 });
      addShake(run, 2, 0.1);
    },
    draw(ctx, run, w, st) {
      const p = run.player, x = p.x + Math.cos(G.t * 0.8) * 30, y = p.y - 110 + Math.sin(G.t * 1.6) * 6, ch = Math.max(0, 1 - w.cd / st.cd);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      glow(ctx, x, y, 90 + ch * 30, '#9fc8ff', 0.5);
      ctx.restore();
      ctx.fillStyle = '#eef6ff'; ctx.beginPath(); ctx.arc(x, y, 22, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(150,180,230,0.55)';
      for (const [dx, dy, r] of [[-7, -5, 5], [6, 4, 4], [-2, 9, 3], [8, -8, 2.5]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, TAU); ctx.fill(); }
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(220,240,255,${0.3 + ch * 0.6})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 30 + ch * 6, -Math.PI / 2, -Math.PI / 2 + ch * TAU); ctx.stroke();
      ctx.restore();
    },
  },
  patch: {
    update(run, w, st, dt) {
      if (!ready(w, st, dt)) return;
      const p = run.player;
      for (let i = 0; i < st.count; i++) {
        const e = randomEnemyNear(run, p.x, p.y, 380);
        const x = e ? e.x : p.x + rand(-200, 200), y = e ? e.y : p.y + rand(-160, 160);
        addShot(run, { kind: 'patch', src: w.id, x, y, life: st.dur, r: 56 * st.area, rehit: 0.45, pierce: 1e9, dmg: st.dmg, kb: 0.15, seed: Math.random() * 100 });
      }
      playSfx(run, 'explode', 0.2, { pitch: 1.8, vol: 0.4 });
    },
  },
  torch: {
    update(run, w, st, dt) {
      if (!ready(w, st, dt)) return;
      const p = run.player;
      for (let i = 0; i < st.count; i++) {
        const e = randomEnemyNear(run, p.x, p.y, 400);
        const tx = e ? e.x : p.x + rand(-260, 260), ty = e ? e.y : p.y + rand(-200, 200);
        const T = st.dur + i * 0.08;
        addShot(run, { kind: 'torch', src: w.id, x0: p.x, y0: p.y - 30, tx, ty, x: p.x, y: p.y, life: T, max: T, R: 72 * st.area, dmg: st.dmg, fire: w.lv >= 5 });
      }
      p.cast = 0.25;
      playSfx(run, 'swing', 0.1, { pitch: 1.3, vol: 0.6 });
    },
  },
  bell: {
    update(run, w, st, dt) {
      if (w.ring > 0) w.ring -= dt;
      if (!ready(w, st, dt)) return;
      for (let i = 0; i < st.count; i++) {
        addShot(run, { kind: 'wave', src: w.id, follow: true, R: 0, maxR: 175 * st.area, life: st.dur + i * 0.28, max: st.dur, delay: i * 0.28,
          dmg: st.dmg, kb: 3.2, col: '#ffe9a0', hitSet: new Set(), bell: true });
      }
      w.ring = 0.4;
      playSfx(run, 'bell', 0.1);
    },
    draw(ctx, run, w) {
      if (!(w.ring > 0)) return;
      const p = run.player, k = w.ring / 0.4;
      spr(ctx, 'w_nova', p.x, p.y - 92 - (1 - k) * 8, 34 * (1 + k * 0.3), { anchor: 'center', alpha: k, rot: Math.sin(G.t * 30) * 0.3 * k });
    },
  },
  wisp: {
    update(run, w, st, dt) {
      if ((w.cd -= dt) > 0) return;
      const p = run.player, e = nearest(run, p.x, p.y, 560);
      if (!e) { w.cd = 0.1; return; }
      w.cd += st.cd;
      for (let i = 0; i < st.count; i++) {
        const a = Math.atan2(e.y - p.y, e.x - p.x) + (i - (st.count - 1) / 2) * 0.9;
        addShot(run, { kind: 'spark', src: w.id, x: p.x, y: p.y - 26, vx: Math.cos(a) * st.speed, vy: Math.sin(a) * st.speed, tgt: e,
          life: st.dur, r: 12 * st.area, dmg: st.dmg, pierce: st.pierce, sp: st.speed, wisp: true, trail: [] });
      }
      playSfx(run, 'shoot', 0.1, { pitch: 1.2 });
    },
  },
};

function orbitPos(run, w, st, ang, R) {
  const p = run.player, out = [];
  for (let i = 0; i < st.count; i++) { const a = ang + i / st.count * TAU; out.push({ x: p.x + Math.cos(a) * R, y: p.y - 18 + Math.sin(a) * R * 0.85, a, i }); }
  return out;
}
function swarmPos(run, w, st) {
  const p = run.player, out = [], half = st.count / 2;
  for (let i = 0; i < st.count; i++) {
    const inner = i < half, R = (inner ? 80 : 150) * st.area, a = (inner ? w.ang : -w.ang * 0.8) + (i % half) / half * TAU;
    out.push({ x: p.x + Math.cos(a) * R, y: p.y - 18 + Math.sin(a) * R * 0.85, a, i });
  }
  return out;
}
function orbitHits(run, w, st, pts, r, rehit) {
  for (const q of pts) for (const e of queryCircle(q.x, q.y + 10, r)) {
    if ((w.hit.get(e) || 0) > run.time) continue;
    w.hit.set(e, run.time + rehit);
    hurt(run, e, st.dmg, w.id, e.x - run.player.x, e.y - run.player.y, 1.2);
  }
  if (w.hit.size > 600) w.hit.clear();
}
function drawFireflies(ctx, pts, k, col, area) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const q of pts) {
    const tx = -Math.sin(q.a), ty = Math.cos(q.a) * 0.85; // tangent of the orbit
    for (let j = 1; j <= 4; j++) glow(ctx, q.x - tx * j * 7, q.y - ty * j * 7, 11 * area, col, 0.28 * k * (1 - j / 5));
    glow(ctx, q.x, q.y, 26 * area, col, 0.8 * k);
    ctx.fillStyle = `rgba(255,255,230,${k})`;
    ctx.beginPath(); ctx.arc(q.x, q.y, 4.5 * area, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function star(ctx, x, y, R, r, rot, col) {
  ctx.fillStyle = col; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = rot + i / 8 * TAU, rr = i % 2 ? r : R; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}
function fireBeam(run, src, x, y, a, len, width, dmg, dur, col) {
  for (const e of segHits(run, x, y, a, len, width)) hurt(run, e, dmg, src, Math.cos(a), Math.sin(a), 0.8);
  addShot(run, { kind: 'beam', src, x, y, a, len, width, life: dur, max: dur, col });
  for (let i = 0; i < 6; i++) { const d = rand(40, len); burst(run, x + Math.cos(a) * d, y + Math.sin(a) * d, 1, [col, '#fff'], 50, 0.5, { add: true }); }
}

// ---------------------------------------------------------------- shot kinds
export const SHOT_FN = {
  dart: {
    update(run, s, dt) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (Math.random() < 0.55) burst(run, s.x, s.y, 1, ['#ffb43a', '#ff6a1a'], 30, 0.28, { add: true, sz0: 2, sz1: 4 });
    },
    hit(run, s, e) { burst(run, e.x, e.y - e.size * 0.3, 4, ['#ffd27a', '#ff7b2a'], 140, 0.3, { add: true }); },
    draw(ctx, s) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      glow(ctx, s.x, s.y, s.sz * 1.1, '#ff8a2a', 0.55);
      ctx.restore();
      if (!spr(ctx, 'fireball_anim', s.x, s.y, s.sz, { anchor: 'center', rot: s.a + Math.PI, f: G.t * 14 + s.x * 0.01, fb: 'fireball' })) {
        ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(s.x, s.y, s.sz * 0.25, 0, TAU); ctx.fill();
      }
    },
  },
  spark: { // homing seeker (wisp weapon & swarm sparks); bounces to a fresh target after each hit
    update(run, s, dt) {
      if (!s.tgt || s.tgt.hp <= 0) s.tgt = nearest(run, s.x, s.y, 400, s.hit);
      if (s.tgt) {
        const a = Math.atan2(s.tgt.y - s.tgt.size * 0.3 - s.y, s.tgt.x - s.x), cur = Math.atan2(s.vy, s.vx);
        let d = a - cur; d = Math.atan2(Math.sin(d), Math.cos(d));
        const na = cur + Math.max(-1, Math.min(1, d)) * Math.min(1, dt * 9);
        s.vx = Math.cos(na) * s.sp; s.vy = Math.sin(na) * s.sp;
      }
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.trail) { s.trail.push(s.x, s.y); if (s.trail.length > 16) s.trail.splice(0, 2); }
    },
    hit(run, s, e) {
      s.tgt = nearest(run, s.x, s.y, 360, s.hit);
      burst(run, e.x, e.y - e.size * 0.3, 5, s.wisp ? ['#8ad8ff', '#fff'] : ['#fff3a0', '#fff'], 120, 0.3, { add: true });
    },
    draw(ctx, s) {
      const col = s.wisp ? '#6ac8ff' : '#ffe96a';
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      if (s.trail) for (let i = 0; i < s.trail.length; i += 2) glow(ctx, s.trail[i], s.trail[i + 1], 6 + i, col, 0.12 + i * 0.02);
      glow(ctx, s.x, s.y, s.wisp ? 30 : 18, col, 0.85);
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.wisp ? 5 : 3, 0, TAU); ctx.fill();
      ctx.restore();
    },
  },
  arc: {
    update(run, s, dt) {
      const p = run.player; s.x = p.x; s.y = p.y - 18;
      if (s.delay > 0) { s.delay -= dt; return; }
      if (!s.done) {
        s.done = true; s.t0 = s.life;
        for (const e of queryCircle(s.x, s.y, s.R)) {
          let d = Math.atan2(e.y - s.y, e.x - s.x) - s.a; d = Math.atan2(Math.sin(d), Math.cos(d));
          if (Math.abs(d) < s.span / 2 + 0.25) hurt(run, e, s.dmg, s.src, e.x - s.x, e.y - s.y, s.kb);
        }
        playSfx(run, 'swing', 0.05);
        for (let i = 0; i < 8; i++) {
          const a = s.a + rand(-s.span / 2, s.span / 2);
          burst(run, s.x + Math.cos(a) * s.R, s.y + Math.sin(a) * s.R, 1, ['#ffcf4a', '#ff7b2a'], 80, 0.35, { add: true });
        }
      }
    },
    draw(ctx, s) {
      if (s.delay > 0 || !s.done) return;
      const k = 1 - s.life / s.t0, sweep = Math.min(1, k * 2.4), fade = 1 - Math.max(0, (k - 0.4) / 0.6);
      const dir = s.flip ? -1 : 1, a0 = s.a - dir * s.span / 2, a1 = a0 + dir * s.span * sweep;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let j = 0; j < 3; j++) {
        const r = s.R * (0.72 + j * 0.14);
        ctx.strokeStyle = j === 2 ? `rgba(255,250,220,${0.9 * fade})` : `rgba(255,${120 + j * 60},40,${0.45 * fade})`;
        ctx.lineWidth = (j === 2 ? 4 : 16 - j * 4) * (s.R / 100);
        ctx.beginPath(); ctx.arc(s.x, s.y, r, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
      }
      const tipA = a1;
      glow(ctx, s.x + Math.cos(tipA) * s.R * 0.9, s.y + Math.sin(tipA) * s.R * 0.9, 34, '#ffcf4a', 0.9 * fade);
      ctx.restore();
    },
  },
  wave: { // expanding shockwave ring (bell, halo)
    update(run, s, dt) {
      const p = run.player;
      if (s.follow && !s.R) { s.x = p.x; s.y = p.y - 16; }
      if (s.delay > 0) { s.delay -= dt; return; }
      if (s.R === 0 && s.bell) addFx(run, 'ring', s.x, s.y, { max: 0.25, r: 40, c: '#fff' });
      s.R = Math.min(s.maxR, s.R + s.maxR / (s.max || 0.6) * dt * 1.4);
      for (const e of queryCircle(s.x, s.y, s.R)) {
        if (s.hitSet.has(e)) continue;
        s.hitSet.add(e);
        hurt(run, e, s.dmg, s.src, e.x - s.x, e.y - s.y, s.kb);
      }
    },
    draw(ctx, s) {
      if (s.delay > 0 || !s.R) return;
      const k = s.R / s.maxR, a = 1 - k * k;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = s.col; ctx.globalAlpha = a * 0.5; ctx.lineWidth = 18 * (1 - k) + 4;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.R, s.R * 0.85, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.globalAlpha = a; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.R * 0.97, s.R * 0.83, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    },
  },
  beam: {
    draw(ctx, s) {
      const k = s.life / s.max, ux = Math.cos(s.a), uy = Math.sin(s.a), x1 = s.x + ux * s.len, y1 = s.y + uy * s.len;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const im = hasArt('moonbeam');
      if (im) {
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.globalAlpha = k;
        ctx.drawImage(im, 0, -s.width * k * 0.9, s.len, s.width * k * 1.8);
        ctx.restore();
      }
      ctx.lineCap = 'round';
      const layers = [[s.width * 1.6, 0.18], [s.width, 0.35], [s.width * 0.45, 0.8], [s.width * 0.18, 1]];
      for (let i = 0; i < layers.length; i++) {
        ctx.strokeStyle = i === 3 ? '#ffffff' : s.col; ctx.globalAlpha = layers[i][1] * k;
        ctx.lineWidth = layers[i][0] * (0.4 + 0.6 * k);
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      glow(ctx, s.x, s.y, s.width * 2.2, s.col, k);
      ctx.restore();
    },
  },
  patch: {
    ground: true,
    update(run, s) {
      if (Math.random() < 0.35 * (s.r / 56)) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * s.r;
        burst(run, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.6, 1, ['#ff8a2a', '#ffcf4a', '#ff3a1a'], 20, 0.6, { up: 50, add: true, sz0: 2, sz1: 5 });
      }
    },
    draw(ctx, s) {
      const k = Math.min(1, s.life * 2, (s.max - s.life) * 6), fl = 1 + Math.sin(G.t * 12 + s.seed) * 0.05;
      ctx.save();
      ctx.globalAlpha = 0.55 * k; ctx.fillStyle = '#2a0a06';
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.6, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = k;
      const im = hasArt('cinder');
      if (im) ctx.drawImage(im, s.x - s.r, s.y - s.r * 0.6, s.r * 2, s.r * 1.2);
      ctx.save(); ctx.translate(s.x, s.y); ctx.scale(1, 0.6);
      glow(ctx, 0, 0, s.r * fl * 1.1, '#ff5a1a', 0.7 * k);
      glow(ctx, 0, 0, s.r * 0.5, '#ffcf4a', 0.5 * k);
      ctx.restore();
      ctx.restore();
    },
  },
  torch: {
    update(run, s) {
      const k = 1 - Math.max(0, s.life) / s.max;
      s.x = s.x0 + (s.tx - s.x0) * k; s.y = s.y0 + (s.ty - s.y0) * k;
      s.h = Math.sin(k * Math.PI) * 120; s.k = k;
      if (Math.random() < 0.6) burst(run, s.x, s.y - s.h, 1, ['#ffb43a', '#ff6a1a'], 25, 0.3, { add: true });
    },
    end(run, s) {
      explode(run, s.tx, s.ty, s.R, s.dmg, s.src, 2.2, '#ffa03a');
      if (s.fire) addShot(run, { kind: 'patch', src: s.src, x: s.tx, y: s.ty, life: 1.6, r: s.R * 0.6, rehit: 0.4, pierce: 1e9, dmg: s.dmg * 0.18, kb: 0, seed: 1 });
    },
    draw(ctx, s) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(s.x, s.y, 10, 4, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      glow(ctx, s.x, s.y - s.h, 30, '#ff9a3a', 0.7);
      ctx.restore();
      if (!spr(ctx, 'torch', s.x, s.y - s.h, 30, { anchor: 'center', rot: s.k * 9 })) {
        ctx.save(); ctx.translate(s.x, s.y - s.h); ctx.rotate(s.k * 9);
        ctx.fillStyle = '#6a3a1a'; ctx.fillRect(-3, -2, 6, 18);
        ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.arc(0, -5, 6, 0, TAU); ctx.fill();
        ctx.restore();
      }
      // landing marker
      ctx.strokeStyle = `rgba(255,160,60,${0.25 + s.k * 0.4})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(s.tx, s.ty, s.R * s.k, s.R * s.k * 0.6, 0, 0, TAU); ctx.stroke();
    },
  },
  meteor: {
    end(run, s) {
      explode(run, s.x, s.y, s.R, s.dmg, s.src, 3, '#ff6a2a');
      addShot(run, { kind: 'patch', src: s.src, x: s.x, y: s.y, life: 1.2, r: s.R * 0.7, rehit: 0.4, pierce: 1e9, dmg: s.dmg * 0.12, kb: 0, seed: s.x });
      addShake(run, 3, 0.12);
    },
    draw(ctx, s) {
      const k = 1 - s.life / s.max, h = (1 - k) * 420, mx = s.x + (1 - k) * 160, my = s.y - h;
      ctx.strokeStyle = `rgba(255,90,40,${0.3 + k * 0.6})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.R, s.R * 0.6, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = `rgba(255,60,20,${k * 0.25})`;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.R * k, s.R * k * 0.6, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(255,140,60,0.5)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(mx + 60, my - 160 * 0.37); ctx.lineTo(mx, my); ctx.stroke();
      glow(ctx, mx, my, 50, '#ff6a2a', 0.9);
      ctx.restore();
      if (!spr(ctx, 'meteor', mx, my, 46, { anchor: 'center', rot: -0.35 })) spr(ctx, 'fireball', mx, my, 48, { anchor: 'center', rot: Math.atan2(160, -420) + Math.PI });
    },
  },
};

