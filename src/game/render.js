// World rendering: camera, ground, chunk deco, y-sorted entities, shots, fx, half-res light mask, floating texts.
import { G } from '../state.js';
import { img, frames, flash } from '../engine/assets.js';
import { HEROES, ENEMIES, GEM_TIERS } from './content.js';
import { WEAPON_FN, SHOT_FN } from './weapons.js';
import { weaponStats } from './world.js';

const TAU = Math.PI * 2;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };

// ---------------------------------------------------------------- sprite helpers
export function hasArt(name) { return img(name); }

/** Colour-multiplied copy of any canvas (works for anim frames too). */
const tintCache = new Map();
export function tintCanvas(src, color) {
  let m = tintCache.get(color);
  if (!m) tintCache.set(color, m = new WeakMap());
  let o = m.get(src);
  if (!o) {
    o = mk(src.width, src.height); const g = o.getContext('2d');
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, o.width, o.height);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(src, 0, 0);
    m.set(src, o);
  }
  return o;
}
/** Solid-colour silhouette (for elite outline). */
const silCache = new Map();
function silhouette(src, color) {
  let m = silCache.get(color);
  if (!m) silCache.set(color, m = new WeakMap());
  let o = m.get(src);
  if (!o) {
    o = mk(src.width, src.height); const g = o.getContext('2d');
    g.drawImage(flash(src) || src, 0, 0);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, o.width, o.height);
    m.set(src, o);
  }
  return o;
}

/** Resolve a sprite/anim name to a canvas. Anim names pick frame o.f; o.fb = fallback name. */
function resolve(name, f = 0, fb) {
  const fr = frames(name);
  if (fr) return fr[Math.floor(Math.abs(f)) % fr.length];
  const im = img(name);
  if (im) return im;
  return fb ? resolve(fb, f) : null;
}
// Big source art drawn small is the main fill-rate cost: keep pre-downscaled copies per on-screen pixel height.
const scaleCache = new WeakMap();
function scaled(im, h) {
  const ph = Math.ceil(h * G.zoom * G.dpr / 8) * 8;
  if (im.height <= ph * 1.4) return im;
  let m = scaleCache.get(im);
  if (!m) scaleCache.set(im, m = new Map());
  let c = m.get(ph);
  if (!c) {
    let src = im;
    while (src.height > ph * 2) { // halve progressively for clean downsampling
      const t = mk(src.width / 2, src.height / 2), g = t.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, t.width, t.height); src = t;
    }
    c = mk(Math.round(im.width * ph / im.height), ph);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
    if (m.size > 6) m.clear();
    m.set(ph, c);
  }
  return c;
}
export function drawImg(ctx, im, x, y, h, o = {}) {
  const w = h * im.width / im.height;
  im = scaled(im, h * Math.max(o.sx || 1, o.sy || 1));
  const flip = o.flip ? -1 : 1, sx = o.sx || 1, sy = o.sy || 1;
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  if (o.rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot); ctx.scale(flip * sx, sy);
    ctx.drawImage(im, -w / 2, o.anchor === 'center' ? -h / 2 : -h, w, h);
    ctx.restore();
  } else if (flip < 0 || sx !== 1 || sy !== 1) {
    ctx.save(); ctx.translate(x, y); ctx.scale(flip * sx, sy);
    ctx.drawImage(im, -w / 2, o.anchor === 'center' ? -h / 2 : -h, w, h);
    ctx.restore();
  } else ctx.drawImage(im, x - w / 2, o.anchor === 'center' ? y - h / 2 : y - h, w, h);
  if (o.alpha != null) ctx.globalAlpha = 1;
}
/** Draw sprite or anim by name. Returns false if no art exists. */
export function spr(ctx, name, x, y, h, o = {}) {
  let im = resolve(name, o.f, o.fb);
  if (!im) return false;
  if (o.flash) im = flash(im) || im;
  drawImg(ctx, im, x, y, h, o);
  return true;
}

// pre-rendered radial glow per colour (cheap additive light)
const glowCache = new Map();
export function glow(ctx, x, y, r, color, alpha = 1) {
  if (alpha <= 0.01 || r <= 0) return;
  let c = glowCache.get(color);
  if (!c) {
    c = mk(64, 64); const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color); gr.addColorStop(0.35, color + '88'); gr.addColorStop(1, color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); glowCache.set(color, c);
  }
  const a = ctx.globalAlpha; ctx.globalAlpha = a * Math.min(1, alpha);
  ctx.drawImage(c, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = a;
}
function shadow(ctx, x, y, w) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(x, y, w / 2, w / 6, 0, 0, TAU); ctx.fill(); }

// ---------------------------------------------------------------- deco (deterministic per chunk, ported from v1)
const CH = 520, DECO_FLAT = ['flowers', 'bush', 'stump', 'flowers'], DECO_TALL = ['tree', 'pine', 'rock', 'tree', 'pine', 'lamp'];
const DSIZE = { flowers: 40, bush: 56, stump: 50, tree: 170, pine: 180, rock: 70, lamp: 90 };
const chunkCache = new Map();
function chunk(cx, cy) {
  const k = cx + ',' + cy; let list = chunkCache.get(k);
  if (list) return list;
  let s = (cx * 73856093) ^ (cy * 19349663) ^ 0x5bd1e995;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  list = [];
  for (let i = 0; i < 7; i++) list.push({ k: DECO_FLAT[Math.floor(r() * 4)], x: cx * CH + r() * CH, y: cy * CH + r() * CH, flip: r() < 0.5, tall: false });
  for (let i = 0; i < 3; i++) list.push({ k: DECO_TALL[Math.floor(r() * DECO_TALL.length)], x: cx * CH + r() * CH, y: cy * CH + r() * CH, flip: r() < 0.5, tall: true });
  list = list.filter(d => Math.abs(d.x) + Math.abs(d.y) > 220); // keep spawn clear
  if (chunkCache.size > 400) chunkCache.clear();
  chunkCache.set(k, list);
  return list;
}

// ---------------------------------------------------------------- ground
let groundPat = null, groundSrc = null;
function drawGround(ctx, v) {
  const g = img('ground');
  if (g && g !== groundSrc) {
    groundSrc = g;
    const t = mk(256, 256); t.getContext('2d').drawImage(g, 0, 0, 256, 256);
    groundPat = ctx.createPattern(t, 'repeat');
  }
  ctx.fillStyle = groundPat || '#1d3a24';
  ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
}

// ---------------------------------------------------------------- light mask (half resolution)
const light = mk(2, 2), lx = light.getContext('2d');
let holeImg = null;
function holeSprite() {
  if (holeImg) return holeImg;
  holeImg = mk(128, 128); const g = holeImg.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return holeImg;
}

// ---------------------------------------------------------------- entities
function enemyArt(e) {
  const d = e.def, own = img(e.type) || frames(e.type + '_move');
  const base = own ? e.type : d.fb ? d.fb.sprite : e.type;
  const tint = own ? null : d.fb && d.fb.tint;
  const fly = !!d.fly;
  let im = null, animated = false;
  const atk = e.atk > 0 && frames(base + '_attack');
  if (atk) { im = atk[Math.min(atk.length - 1, Math.floor((0.45 - e.atk) * 6.6))] || atk[0]; animated = true; }
  else {
    const mv = frames(base + '_move');
    if (mv) { im = mv[Math.floor(e.ph * (fly ? 14 : 7)) % mv.length]; animated = true; }
    else im = img(base);
  }
  if (im && tint) im = tintCanvas(im, tint);
  const facesRight = own ? d.facesRight : ENEMIES[base] && ENEMIES[base].facesRight;
  return { im, animated, facesRight };
}

function drawEnemy(ctx, e, p) {
  const d = e.def, { im, animated, facesRight } = enemyArt(e);
  let sx = 1, sy = 1, lift = d.fly || 0;
  if (d.fly) { if (!animated) sy = 1 + Math.sin(e.ph * 20) * 0.15; lift += Math.sin(e.ph * 3) * 5; }
  else if (!animated) {
    if (e.type === 'slime') { const s = Math.sin(e.ph * 8); sx = 1 + s * 0.1; sy = 1 - s * 0.1; }
    else if (e.boss) sy = 1 + Math.sin(e.ph * 2) * 0.03;
    else lift = Math.abs(Math.sin(e.ph * 10)) * 3;
  }
  if (e.mode === 'wind') { sx *= 1.08; sy *= 0.92; }
  shadow(ctx, e.x, e.y, e.size * 0.7);
  const flip = (p.x < e.x) === !!facesRight;
  if (!im) { // last-resort blob
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#6a4a9a';
    ctx.beginPath(); ctx.ellipse(e.x, e.y - lift - e.size / 2, e.size * 0.4, e.size / 2, 0, 0, TAU); ctx.fill();
    return;
  }
  const y = e.y - lift, o = { flip, sx, sy };
  if (e.elite || (e.boss && e.final)) {
    const col = e.elite ? '#ffd23a' : '#c46aff', pulse = 0.55 + Math.sin(G.t * 6 + e.ph) * 0.25;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(ctx, e.x, y - e.size * 0.45, e.size * 0.9, col, 0.35 * pulse);
    ctx.globalAlpha = pulse;
    drawImg(ctx, silhouette(im, col), e.x, y + e.size * 0.05, e.size * 1.1, { flip, sx: sx * 1.04, sy });
    ctx.restore();
  }
  drawImg(ctx, e.flash > 0 && !e.boss ? flash(im) || im : im, e.x, y, e.size, { ...o, alpha: e.type === 'wisp' ? 0.88 : e.inv > 0 && e.boss ? 0.6 : null });
  if (e.flash > 0 && e.boss) drawImg(ctx, flash(im) || im, e.x, y, e.size, { ...o, alpha: 0.55 * e.flash / 0.1 });
  if (!e.boss && e.hp < e.maxhp && (e.elite || e.def.hp >= 200)) bar(ctx, e.x - 20, e.y + 6, 40, 4, e.hp / e.maxhp, e.elite ? '#ffd23a' : '#ff5a5a');
}
function bar(ctx, x, y, w, h, f, c) {
  ctx.fillStyle = '#120a1a'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = c; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
}

function drawPlayer(ctx, run) {
  const p = run.player, hero = HEROES[run.hero] || HEROES.keeper, own = img(hero.sprite);
  const base = own ? hero.sprite : 'player', A = own ? hero.anim || {} : HEROES.keeper.anim;
  shadow(ctx, p.x, p.y, 44);
  const hurtFr = p.hurtT > 0 && frames(A.hurt);
  if (p.inv > 0 && !hurtFr && Math.floor(G.t * 20) % 2) return;
  let im = null, animated = false;
  if (hurtFr) im = hurtFr[Math.min(hurtFr.length - 1, Math.floor((0.35 - p.hurtT) * 8))];
  else if (p.cast > 0 && frames(A.cast)) { const f = frames(A.cast); im = f[Math.min(f.length - 1, Math.floor((0.25 - p.cast) * 12))]; }
  else if (p.moving && frames(A.walk)) { const f = frames(A.walk); im = f[Math.floor(G.t * 9) % f.length]; animated = true; }
  im = im || img(base);
  if (!im) { ctx.fillStyle = '#3ad6c0'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 32, 22, 32, 0, 0, TAU); ctx.fill(); return; }
  if (!own && hero.tint) im = tintCanvas(im, hero.tint);
  const walk = p.moving && !animated ? Math.sin(G.t * 14) : 0;
  drawImg(ctx, p.hurtT > 0.2 ? flash(im) || im : im, p.x, p.y - Math.abs(walk) * 4, 64, { flip: p.face < 0, sy: 1 + walk * 0.04, rot: walk * 0.05 });
}

const GEM_SIZE = GEM_TIERS.map(g => g.size);
function drawDrop(ctx, g) {
  const bob = Math.sin(G.t * 5 + g.x) * 3;
  if (g.k === 'chest') {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const a = 0.35 + Math.sin(G.t * 4) * 0.15;
    const gr = ctx.createLinearGradient(0, g.y - 260, 0, g.y);
    gr.addColorStop(0, 'rgba(255,210,58,0)'); gr.addColorStop(1, `rgba(255,210,58,${a})`);
    ctx.fillStyle = gr; ctx.fillRect(g.x - 18, g.y - 260, 36, 260);
    glow(ctx, g.x, g.y - 20, 70, '#ffd23a', 0.6);
    ctx.restore();
    shadow(ctx, g.x, g.y, 50);
    if (!spr(ctx, 'chest', g.x, g.y, 56)) { ctx.fillStyle = '#b07a30'; ctx.fillRect(g.x - 22, g.y - 36, 44, 34); }
    return;
  }
  shadow(ctx, g.x, g.y, 16);
  if (g.k === 'gem') {
    const tier = GEM_TIERS[g.tier] || GEM_TIERS[0];
    let im = resolve('gem_anim', G.t * 8 + g.x * 0.1, 'gem');
    if (!im) { ctx.fillStyle = tier.tint || '#3ad6ff'; ctx.beginPath(); ctx.arc(g.x, g.y - 10 + bob, 6, 0, TAU); ctx.fill(); return; }
    if (tier.tint) im = tintCanvas(im, tier.tint);
    drawImg(ctx, im, g.x, g.y - 2 + bob, GEM_SIZE[g.tier] || 20);
  } else if (g.k === 'coin') spr(ctx, 'coin_anim', g.x, g.y - 2 + bob, 22, { f: G.t * 8 + g.x, fb: 'coin' });
  else spr(ctx, g.k, g.x, g.y - 2 + bob, 30);
}

function drawTele(ctx, e) {
  const T = e.tele, k = Math.min(1, T.t / T.max);
  ctx.save();
  if (T.k === 'line') {
    ctx.translate(e.x, e.y - e.size * 0.2); ctx.rotate(T.a);
    ctx.fillStyle = `rgba(255,60,60,${0.12 + 0.1 * Math.sin(G.t * 30)})`;
    ctx.fillRect(0, -T.w / 2, T.len, T.w);
    ctx.fillStyle = 'rgba(255,80,80,0.35)';
    ctx.fillRect(0, -T.w / 2, T.len * k, T.w);
    ctx.strokeStyle = 'rgba(255,120,120,0.7)'; ctx.lineWidth = 2; ctx.strokeRect(0, -T.w / 2, T.len, T.w);
  } else if (T.k === 'ring') {
    ctx.strokeStyle = `rgba(200,80,255,${0.4 + k * 0.5})`; ctx.lineWidth = 3 + k * 4;
    ctx.beginPath(); ctx.ellipse(e.x, e.y - e.size * 0.35, T.r * (1.6 - k * 0.6), T.r * (1.6 - k * 0.6) * 0.85, 0, 0, TAU); ctx.stroke();
  }
  ctx.restore();
}

function drawFx(ctx, f) {
  const k = f.t / f.max;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (f.k === 'ring') {
    ctx.strokeStyle = f.c; ctx.globalAlpha = 1 - k; ctx.lineWidth = 10 * (1 - k) + 2;
    ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r * (0.2 + k * 0.8), f.r * (0.2 + k * 0.8) * 0.85, 0, 0, TAU); ctx.stroke();
  } else if (f.k === 'boom') {
    const R = f.r * (0.5 + k * 0.6);
    glow(ctx, f.x, f.y, R * 1.6, f.c, 1 - k);
    glow(ctx, f.x, f.y, R * 0.7, '#fff2c0', (1 - k) * 0.9);
    const im = img('explosion');
    if (im) { ctx.globalAlpha = 1 - k; drawImg(ctx, im, f.x, f.y, R * 2, { anchor: 'center', rot: f.x % 6 }); }
    ctx.globalAlpha = (1 - k) * 0.8; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(f.x, f.y, R, R * 0.6, 0, 0, TAU); ctx.stroke();
  } else if (f.k === 'pulse') {
    if (G.save?.settings?.flash !== false) glow(ctx, f.x, f.y, f.r * (0.3 + k), f.c, (1 - k) * 0.7);
    ctx.strokeStyle = f.c; ctx.globalAlpha = 1 - k; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r * k, 0, TAU); ctx.stroke();
  } else if (f.k === 'pillar') {
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = 'rgba(255,220,120,0.6)'; ctx.fillRect(f.x - 30 * (1 - k), f.y - 600, 60 * (1 - k), 600);
    glow(ctx, f.x, f.y - 20, 120, '#ffd23a', 1 - k);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- main draw
const ents = [];
export function drawWorld(ctx) {
  const run = G.run;
  if (!run) return;
  const p = run.player, W = G.W, H = G.H, z = G.zoom;
  const amt = run.shake * (G.save?.settings?.shake ?? 0.7);
  const cx = p.x + (amt ? (Math.random() * 2 - 1) * amt : 0), cy = p.y - 20 + (amt ? (Math.random() * 2 - 1) * amt : 0);
  const hw = W / 2 / z, hh = H / 2 / z;
  const v = { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
  const inView = (x, y, m) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m;
  const base = ctx.getTransform();

  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-cx, -cy);
  ctx.imageSmoothingEnabled = true;
  drawGround(ctx, v);

  // decoration
  ents.length = 0;
  const lamps = [];
  for (let gx = Math.floor((v.x0 - 120) / CH); gx <= Math.floor((v.x1 + 120) / CH); gx++)
    for (let gy = Math.floor((v.y0 - 60) / CH); gy <= Math.floor((v.y1 + 200) / CH); gy++)
      for (const d of chunk(gx, gy)) {
        if (!inView(d.x, d.y, d.tall ? 120 : 40) || d.y - DSIZE[d.k] > v.y1 + 20) continue;
        if (!d.tall) spr(ctx, d.k, d.x, d.y, DSIZE[d.k], { flip: d.flip });
        else { ents.push({ y: d.y, t: 0, o: d }); if (d.k === 'lamp') lamps.push(d); }
      }

  // ground layer: patches, telegraphs, drops
  for (const s of run.shots) { const fn = SHOT_FN[s.kind]; if (fn && fn.ground && inView(s.x, s.y, 100)) fn.draw(ctx, s, run); }
  for (const e of run.enemies) if (e.tele && e.hp > 0) drawTele(ctx, e);
  for (const g of run.drops) if (inView(g.x, g.y, 30)) drawDrop(ctx, g);

  // y-sorted
  for (const e of run.enemies) if (e.hp > 0 && inView(e.x, e.y, e.size)) ents.push({ y: e.y, t: 1, o: e });
  if (!(run.over && !run.won)) ents.push({ y: p.y, t: 2, o: p });
  ents.sort((a, b) => a.y - b.y);
  for (const it of ents) {
    if (it.t === 1) drawEnemy(ctx, it.o, p);
    else if (it.t === 2) drawPlayer(ctx, run);
    else {
      const d = it.o, h = DSIZE[d.k];
      if (!img(d.k)) continue;
      shadow(ctx, d.x, d.y, h * 0.5);
      spr(ctx, d.k === 'lamp' ? 'lamp_anim' : d.k, d.x, d.y, h, { flip: d.flip, f: G.t * 6 + d.x, fb: d.k });
    }
  }

  // weapon visuals and projectiles
  if (!run.over) for (const w of run.weapons) { const fn = WEAPON_FN[w.id]; if (fn && fn.draw) fn.draw(ctx, run, w, weaponStats(run, w)); }
  for (const s of run.shots) { const fn = SHOT_FN[s.kind]; if (fn && !fn.ground && fn.draw) fn.draw(ctx, s, run); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const s of run.eshots) glow(ctx, s.x, s.y, s.r * 3.2, s.k === 'spiral' ? '#c46aff' : '#9a5aff', 0.8);
  ctx.restore();
  for (const s of run.eshots) {
    if (!inView(s.x, s.y, 20)) continue;
    if (!spr(ctx, 'darkbolt_anim', s.x, s.y, s.r * 2.8, { anchor: 'center', f: G.t * 10 + s.x * 0.05, fb: 'darkbolt' })) {
      ctx.fillStyle = '#c46aff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
  }
  // particles (normal then additive)
  for (let pass = 0; pass < 2; pass++) {
    if (pass) ctx.globalCompositeOperation = 'lighter';
    for (const q of run.parts) {
      if (q.add !== !!pass) continue;
      ctx.globalAlpha = Math.max(0, q.life / q.max); ctx.fillStyle = q.c;
      ctx.fillRect(q.x - q.sz / 2, q.y - q.sz / 2, q.sz, q.sz);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  for (const f of run.fx) drawFx(ctx, f);
  ctx.restore();

  drawLight(ctx, run, base, cx, cy, lamps);

  // floating texts above the darkness
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-cx, -cy);
  ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  for (const tx of run.texts) {
    const age = tx.max - tx.life, pop = age < 0.08 ? 1 + (0.08 - age) * 6 : 1;
    ctx.globalAlpha = Math.min(1, tx.life / 0.3);
    ctx.font = `${Math.round(tx.sz * pop)}px Galmuri`;
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#120a1a'; ctx.strokeText(tx.v, tx.x, tx.y);
    ctx.fillStyle = tx.c; ctx.fillText(tx.v, tx.x, tx.y);
  }
  ctx.restore();

  // screen-space hurt vignette
  if (run.hurtFlash > 0 && G.save?.settings?.flash !== false) {
    const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
    gr.addColorStop(0, 'rgba(255,40,40,0)'); gr.addColorStop(1, `rgba(255,40,40,${run.hurtFlash * 1.2})`);
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
}

function drawLight(ctx, run, base, cx, cy, lamps) {
  const W = G.W, H = G.H, z = G.zoom, lw = Math.ceil(W / 2), lh = Math.ceil(H / 2);
  if (light.width !== lw || light.height !== lh) { light.width = lw; light.height = lh; }
  const p = run.player, hs = holeSprite(), k = z / 2;
  let dark = Math.min(0.72, 0.58 + run.time / 600 * 0.12);
  if (run.won) dark *= Math.max(0, 1 - run.overT / 1.5);
  if (dark <= 0.01) return;
  lx.setTransform(1, 0, 0, 1, 0, 0);
  lx.globalCompositeOperation = 'source-over'; lx.globalAlpha = 1;
  lx.clearRect(0, 0, lw, lh);
  lx.fillStyle = `rgba(8,6,24,${dark})`; lx.fillRect(0, 0, lw, lh);
  lx.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, a = 1) => {
    const sx = (x - cx) * k + lw / 2, sy = (y - cy) * k + lh / 2, R = r * k;
    if (sx < -R || sy < -R || sx > lw + R || sy > lh + R) return;
    lx.globalAlpha = a; lx.drawImage(hs, sx - R, sy - R, R * 2, R * 2);
  };
  const flick = 1 + Math.sin(G.t * 13) * 0.02 + Math.sin(G.t * 7.3) * 0.02;
  if (!(run.over && !run.won)) hole(p.x, p.y - 20, 340 * flick);
  for (const l of lamps) hole(l.x, l.y - 50, 180, 0.9);
  let n = 0;
  for (const s of run.shots) {
    if (n++ > 120) break;
    if (s.kind === 'beam') { for (let d = 0; d < s.len; d += 120) hole(s.x + Math.cos(s.a) * d, s.y + Math.sin(s.a) * d, 110, 0.6 * s.life / s.max); }
    else if (s.kind === 'patch') hole(s.x, s.y, s.r * 2, 0.6);
    else if (s.kind === 'torch') hole(s.x, s.y - (s.h || 0), 90, 0.6);
    else if (s.kind !== 'arc' && s.kind !== 'wave') hole(s.x, s.y, 75, 0.55);
  }
  for (const f of run.fx) if (f.k === 'boom' || f.k === 'pillar' || f.k === 'pulse') hole(f.x, f.y, (f.r || 150) * 2, 1 - f.t / f.max);
  for (const g of run.drops) if (g.k === 'chest') hole(g.x, g.y - 20, 160, 0.7);
  for (const w of run.weapons) {
    if (w.id === 'halo') hole(p.x, p.y, 380, 0.7);
    else if (w.id === 'fullmoon') hole(p.x, p.y - 100, 300, 0.6);
  }
  n = 0;
  for (const s of run.eshots) { if (n++ > 80) break; hole(s.x, s.y, 50, 0.5); }
  for (const e of run.enemies) if (e.boss || e.elite) hole(e.x, e.y - e.size * 0.4, e.size * 1.1, 0.5);

  ctx.save();
  ctx.setTransform(base);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(light, 0, 0, W, H);
  // warm lantern glow
  ctx.globalCompositeOperation = 'lighter';
  const hero = HEROES[run.hero] || HEROES.keeper;
  if (!(run.over && !run.won)) glow(ctx, W / 2 + (p.x - cx) * z, H / 2 + (p.y - 20 - cy) * z, 210 * z * flick, hero.light || '#ffa050', 0.22);
  ctx.restore();
}
