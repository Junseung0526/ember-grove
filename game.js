'use strict';
// Ember Grove — top-down wave survival. Sprites come from assets/*.png (magenta keyed out at load).
const C = document.getElementById('c'), X = C.getContext('2d');
let W, H;
function resize() { W = C.width = innerWidth; H = C.height = innerHeight; }
addEventListener('resize', resize); resize();

const SPRITES = ['player','slime','bat','shroom','wisp','beetle','golem','boss','fireball','darkbolt','gem','heart','coin','magnet','chest',
  'tree','pine','rock','bush','flowers','stump','lamp','up_damage','up_rate','up_speed','up_multi','up_pierce','up_hp','up_magnet','up_orbit','up_heal','logo'];
const IMG = {}, FLASH = {};

function loadImg(src) {
  return new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
}
// Remove magenta background, despill edges, crop to content so every sprite sizes by its visible body.
function keyMagenta(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], gg = p[i + 1], b = p[i + 2], m = Math.min(r, b) - gg;
    if (m > 110 && r > 150 && b > 150) p[i + 3] = 0;
    else if (m > 40 && r > 90 && b > 90) {
      p[i + 3] = Math.max(0, 255 * (1 - (m - 40) / 70));
      p[i] = Math.min(r, gg + 40); p[i + 2] = Math.min(b, gg + 40);
    }
    if (p[i + 3] > 20) { const k = i / 4, x = k % c.width, y = (k / c.width) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  g.putImageData(d, 0, 0);
  const o = document.createElement('canvas'); o.width = Math.max(1, x1 - x0 + 1); o.height = Math.max(1, y1 - y0 + 1);
  o.getContext('2d').drawImage(c, -x0, -y0);
  return o;
}
function whiteOf(c) {
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
  const g = o.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); return o;
}
// Animation strips: one row of N frames on magenta. Split at empty columns; equal split if gaps aren't clean.
const ANIMS = { player_walk: 4, player_cast: 3, player_hurt: 2, slime_move: 4, bat_move: 4, shroom_move: 4, wisp_move: 4, wisp_attack: 3,
  beetle_move: 4, golem_move: 4, boss_move: 4, boss_attack: 3, fireball_anim: 4, darkbolt_anim: 4, gem_anim: 4, coin_anim: 4, lamp_anim: 3, chest_anim: 3 };
const ANIM = {};
function splitStrip(c, n) {
  const g = c.getContext('2d'), p = g.getImageData(0, 0, c.width, c.height).data, occ = [];
  for (let x = 0; x < c.width; x++) { let k = 0; for (let y = 0; y < c.height; y++) if (p[(y * c.width + x) * 4 + 3] > 20) k++; occ.push(k > 1); }
  let runs = [], s = -1;
  occ.forEach((o, x) => { if (o && s < 0) s = x; if (!o && s >= 0) { runs.push([s, x]); s = -1; } }); if (s >= 0) runs.push([s, c.width]);
  runs = runs.filter(r => r[1] - r[0] > c.width * 0.02);
  while (runs.length > n) { // merge the pair with the smallest gap (stray bits of one pose)
    let bi = 0, bg = 1e9; for (let i = 0; i < runs.length - 1; i++) { const gp = runs[i + 1][0] - runs[i][1]; if (gp < bg) { bg = gp; bi = i; } }
    runs.splice(bi, 2, [runs[bi][0], runs[bi + 1][1]]);
  }
  if (runs.length < n) runs = Array.from({ length: n }, (_, i) => [Math.round(i * c.width / n), Math.round((i + 1) * c.width / n)]);
  return runs.map(([a, b]) => { const o = document.createElement('canvas'); o.width = b - a; o.height = c.height; o.getContext('2d').drawImage(c, -a, 0); return o; });
}
let loaded = 0, ready = false;
const TOTAL = SPRITES.length + Object.keys(ANIMS).length + 2;
Promise.all([
  ...Object.entries(ANIMS).map(([n, k]) => loadImg(`assets/${n}.png`).then(i => { if (i) { const fr = splitStrip(keyMagenta(i), k); ANIM[n] = { im: fr, fl: fr.map(whiteOf) }; } loaded++; })),
  ...SPRITES.map(n => loadImg(`assets/${n}.png`).then(i => { if (i) { IMG[n] = keyMagenta(i); FLASH[n] = whiteOf(IMG[n]); } loaded++; })),
  loadImg('assets/ground.png').then(i => { IMG.ground = i; loaded++; }),
  loadImg('assets/titlebg.png').then(i => { IMG.titlebg = i; loaded++; }),
]).then(() => { ready = true; });

// ---------- audio ----------
let AC;
function sfx(f, dur = 0.1, type = 'square', vol = 0.06, slide = 0) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
}

// ---------- input ----------
const keys = {}; let mouse = { x: 0, y: 0, click: false };
addEventListener('keydown', e => { keys[e.code] = true; onKey(e.code); });
addEventListener('keyup', e => { keys[e.code] = false; });
C.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
C.addEventListener('mousedown', e => { mouse.x = e.clientX; mouse.y = e.clientY; onClick(); });

// ---------- game data ----------
const TYPES = {
  slime:  { hp: 18,  spd: 55,  size: 46,  dmg: 8,  xp: 1,  r: 18 },
  bat:    { hp: 10,  spd: 110, size: 42,  dmg: 6,  xp: 1,  r: 15, wobble: true },
  shroom: { hp: 36,  spd: 62,  size: 52,  dmg: 10, xp: 2,  r: 20 },
  wisp:   { hp: 26,  spd: 50,  size: 48,  dmg: 8,  xp: 3,  r: 18, ranged: true },
  beetle: { hp: 95,  spd: 42,  size: 62,  dmg: 14, xp: 5,  r: 26 },
  golem:  { hp: 220, spd: 34,  size: 78,  dmg: 20, xp: 10, r: 32 },
  boss:   { hp: 3000, spd: 40, size: 200, dmg: 30, xp: 60, r: 80, boss: true },
};
const WAVES = [[0, 'slime'], [25, 'bat'], [60, 'shroom'], [95, 'wisp'], [140, 'beetle'], [210, 'golem']];
const WIN_TIME = 600, BOSS_EVERY = 150;

const UPGRADES = [
  { id: 'damage', icon: 'up_damage', name: '불꽃 검',     desc: '공격력 +25%',          f: () => S.dmg *= 1.25 },
  { id: 'rate',   icon: 'up_rate',   name: '번개 손놀림', desc: '공격 속도 +20%',       f: () => S.rate *= 1.2 },
  { id: 'speed',  icon: 'up_speed',  name: '날개 장화',   desc: '이동 속도 +12%',       f: () => S.speed *= 1.12 },
  { id: 'multi',  icon: 'up_multi',  name: '삼연 화염',   desc: '투사체 +1',            f: () => S.multi++, max: 6 },
  { id: 'pierce', icon: 'up_pierce', name: '관통의 불씨', desc: '관통 +1',              f: () => S.pierce++, max: 5 },
  { id: 'hp',     icon: 'up_hp',     name: '용기의 심장', desc: '최대 체력 +25, 회복',  f: () => { P.maxhp += 25; P.hp = Math.min(P.maxhp, P.hp + 25); } },
  { id: 'magnet', icon: 'up_magnet', name: '끌림의 부적', desc: '획득 범위 +40%',       f: () => S.magnet *= 1.4 },
  { id: 'orbit',  icon: 'up_orbit',  name: '수호 불꽃',   desc: '주위를 도는 불꽃 +1',  f: () => S.orbit++, max: 6 },
  { id: 'heal',   icon: 'up_heal',   name: '숲의 물약',   desc: '체력 50% 회복',        f: () => P.hp = Math.min(P.maxhp, P.hp + P.maxhp / 2) },
];

// ---------- state ----------
let fxs = [], state = 'title', P, S, enemies, shots, eshots, drops, parts, texts, time, kills, coins, level, xp, xpNeed,
  fireCd, spawnCd, shake, choices, nextBoss, banner, picked, best = +localStorage.emberBest || 0, tick = 0;

function reset() {
  P = { x: 0, y: 0, hp: 100, maxhp: 100, face: 1, inv: 0, moving: false, cast: 0 };
  S = { dmg: 12, rate: 1.7, speed: 175, multi: 1, pierce: 0, magnet: 95, orbit: 0, pspd: 440 };
  enemies = []; fxs = []; shots = []; eshots = []; drops = []; parts = []; texts = [];
  time = 0; kills = 0; coins = 0; level = 1; xp = 0; xpNeed = 5; fireCd = 0; spawnCd = 1; shake = 0;
  choices = null; nextBoss = BOSS_EVERY; banner = null; picked = {};
  state = 'play';
}

// ---------- helpers ----------
const rand = (a, b) => a + Math.random() * (b - a);
const an = (k, base) => ANIM[k] ? k : base; // animation sheet if present, otherwise the still sprite
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
function burst(x, y, n, colors, spd = 160, life = 0.5) {
  for (let i = 0; i < n; i++) { const a = rand(0, 6.283), s = rand(spd * 0.3, spd);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(life * 0.5, life), max: life, c: colors[i % colors.length], sz: rand(2, 5) }); }
}
function floatText(x, y, t, c = '#fff', sz = 16) { texts.push({ x, y, t, c, sz, life: 0.8 }); }

function spawnEnemy(type, scale) {
  const T = TYPES[type], a = rand(0, 6.283), r = Math.hypot(W, H) / 2 + 80;
  const hp = T.hp * scale;
  enemies.push({ type, x: P.x + Math.cos(a) * r, y: P.y + Math.sin(a) * r, hp, maxhp: hp, flash: 0, cd: rand(1, 2.5),
    ph: rand(0, 6.283), kx: 0, ky: 0, orbitHit: 0 });
}

function gainXp(v) {
  xp += v;
  if (xp >= xpNeed) { xp -= xpNeed; level++; xpNeed = Math.floor(5 + level * 4 + level * level * 0.6); openChoices('레벨 업!'); sfx(520, 0.3, 'triangle', 0.08, 600); }
}
function openChoices(title) {
  const pool = UPGRADES.filter(u => !u.max || (picked[u.id] || 0) < u.max).sort(() => Math.random() - 0.5);
  choices = { title, list: pool.slice(0, 3), rects: [] }; state = 'choose';
}
function choose(i) {
  const u = choices && choices.list[i]; if (!u) return;
  u.f(); picked[u.id] = (picked[u.id] || 0) + 1; choices = null; state = 'play'; sfx(880, 0.15, 'triangle', 0.07);
}

function onKey(code) {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (state === 'title' && (code === 'Space' || code === 'Enter') && ready) reset();
  else if ((state === 'over' || state === 'win') && (code === 'Space' || code === 'Enter')) reset();
  else if (state === 'choose' && /^Digit[123]$/.test(code)) choose(+code.slice(5) - 1);
  else if (state === 'play' && (code === 'KeyP' || code === 'Escape')) state = 'pause';
  else if (state === 'pause' && (code === 'KeyP' || code === 'Escape')) state = 'play';
}
function onClick() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (state === 'title' && ready) reset();
  else if (state === 'over' || state === 'win') reset();
  else if (state === 'choose') choices.rects.forEach((r, i) => {
    if (mouse.x > r.x && mouse.x < r.x + r.w && mouse.y > r.y && mouse.y < r.y + r.h) choose(i); });
}

// ---------- update ----------
function update(dt) {
  time += dt;
  // player
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const ml = Math.hypot(mx, my); P.moving = ml > 0;
  if (ml) { P.x += mx / ml * S.speed * dt; P.y += my / ml * S.speed * dt; if (mx) P.face = Math.sign(mx); }
  P.inv = Math.max(0, P.inv - dt); P.cast = Math.max(0, P.cast - dt);

  // spawning
  const scale = 1 + time / 140;
  spawnCd -= dt;
  if (spawnCd <= 0) {
    spawnCd = Math.max(0.12, 1.0 - time / 220);
    const avail = WAVES.filter(w => time >= w[0]).map(w => w[1]);
    const n = 1 + Math.floor(time / 75);
    for (let i = 0; i < n; i++) spawnEnemy(avail[Math.floor(Math.random() ** 0.8 * avail.length)], scale);
  }
  if (time >= nextBoss) { spawnEnemy('boss', scale * 0.8); nextBoss += BOSS_EVERY; banner = { t: '거대 그림자 나무가 깨어났다!', life: 3 }; shake = 14; sfx(80, 1, 'sawtooth', 0.12, -40); }
  if (time >= WIN_TIME) { state = 'win'; best = Math.max(best, Math.floor(time)); localStorage.emberBest = best; sfx(660, 0.6, 'triangle', 0.1, 660); }

  // auto-fire at nearest enemies
  fireCd -= dt;
  if (fireCd <= 0 && enemies.length) {
    let t = null, bd = 1e12;
    for (const e of enemies) { const d = dist2(e, P); if (d < bd) { bd = d; t = e; } }
    if (bd < 700 * 700) {
      fireCd = 1 / S.rate; P.cast = 0.25;
      const base = Math.atan2(t.y - P.y, t.x - P.x), spread = 0.16;
      for (let i = 0; i < S.multi; i++) {
        const a = base + (i - (S.multi - 1) / 2) * spread;
        shots.push({ x: P.x, y: P.y - 10, vx: Math.cos(a) * S.pspd, vy: Math.sin(a) * S.pspd, a, life: 1.6, pierce: S.pierce, hit: new Set() });
      }
      sfx(300, 0.06, 'square', 0.025, 200);
    }
  }
  for (const s of shots) {
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    if (Math.random() < 0.5) parts.push({ x: s.x, y: s.y, vx: rand(-20, 20), vy: rand(-20, 20), life: 0.25, max: 0.25, c: Math.random() < 0.5 ? '#ffb43a' : '#ff6a1a', sz: rand(2, 4) });
    for (const e of enemies) {
      if (e.hp <= 0 || s.hit.has(e)) continue;
      const R = TYPES[e.type].r + 10;
      if (dist2(s, e) < R * R) { hurt(e, S.dmg, s.vx, s.vy); s.hit.add(e); if (s.pierce-- <= 0) { s.life = 0; break; } }
    }
  }
  shots = shots.filter(s => s.life > 0);

  // orbiting flames
  if (S.orbit) for (let i = 0; i < S.orbit; i++) {
    const a = time * 3 + i * 6.283 / S.orbit, ox = P.x + Math.cos(a) * 80, oy = P.y + Math.sin(a) * 80;
    for (const e of enemies) {
      if (e.orbitHit > 0 || e.hp <= 0) continue;
      const R = TYPES[e.type].r + 14;
      if ((e.x - ox) ** 2 + (e.y - oy) ** 2 < R * R) { hurt(e, S.dmg * 0.7, e.x - P.x, e.y - P.y); e.orbitHit = 0.4; }
    }
  }

  // enemies
  for (const e of enemies) {
    const T = TYPES[e.type];
    e.flash = Math.max(0, e.flash - dt); e.atk = Math.max(0, (e.atk || 0) - dt); e.orbitHit -= dt; e.ph += dt;
    const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1;
    let vx = dx / d * T.spd, vy = dy / d * T.spd;
    if (T.wobble) { vx += Math.cos(e.ph * 5) * 60; vy += Math.sin(e.ph * 7) * 60; }
    if (T.ranged && d < 230) { vx = -vx * 0.6; vy = -vy * 0.6; }
    e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt; e.kx *= 0.88; e.ky *= 0.88;
    if (d > 1600 && !T.boss) { const a = rand(0, 6.283); e.x = P.x + Math.cos(a) * 900; e.y = P.y + Math.sin(a) * 900; }
    if (T.ranged || T.boss) {
      e.cd -= dt;
      if (e.cd <= 0 && d < 650) {
        e.atk = 0.45;
        if (T.boss) { e.cd = 2.6; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + e.ph; eshots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, life: 5 }); } sfx(120, 0.3, 'sawtooth', 0.06, -60); }
        else { e.cd = rand(2, 2.8); eshots.push({ x: e.x, y: e.y, vx: dx / d * 220, vy: dy / d * 220, life: 4 }); sfx(200, 0.12, 'sine', 0.04, -100); }
      }
    }
    if (d < T.r + 16) damagePlayer(T.dmg);
  }
  // simple separation so hordes spread out
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
    const a = enemies[i], b = enemies[j], R = TYPES[a.type].r + TYPES[b.type].r, dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 < R * R && d2 > 0.01) { const d = Math.sqrt(d2), push = (R - d) / 2 / d; a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push; }
  }
  for (const s of eshots) { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; if (dist2(s, P) < 22 * 22) { damagePlayer(10); s.life = 0; } }
  eshots = eshots.filter(s => s.life > 0);

  // deaths
  for (const e of enemies) if (e.hp <= 0) {
    const T = TYPES[e.type]; kills++;
    burst(e.x, e.y, T.boss ? 60 : 14, T.boss ? ['#ff3b3b', '#2a1a3a', '#ffb43a'] : ['#ffd27a', '#ff7b2a', '#fff'], T.boss ? 320 : 170);
    sfx(T.boss ? 60 : 160, T.boss ? 0.8 : 0.12, 'square', 0.05, -80);
    if (T.boss) { drops.push({ k: 'chest', x: e.x, y: e.y }); shake = 18; }
    const gems = T.xp > 5 ? Math.ceil(T.xp / 5) : 1;
    for (let i = 0; i < gems; i++) drops.push({ k: 'gem', v: T.xp / gems, x: e.x + rand(-20, 20), y: e.y + rand(-20, 20) });
    const r = Math.random();
    if (r < 0.025) drops.push({ k: 'heart', x: e.x, y: e.y });
    else if (r < 0.10) drops.push({ k: 'coin', x: e.x + 10, y: e.y });
    else if (r < 0.106) drops.push({ k: 'magnet', x: e.x, y: e.y });
  }
  enemies = enemies.filter(e => e.hp > 0);

  // pickups
  for (const g of drops) {
    const d2 = dist2(g, P), mag = g.pull ? 1e9 : S.magnet * S.magnet;
    if (d2 < mag && g.k !== 'chest') { const d = Math.sqrt(d2) || 1, sp = g.pull ? 700 : 420; g.x += (P.x - g.x) / d * sp * dt; g.y += (P.y - g.y) / d * sp * dt; }
    if (d2 < 30 * 30) { g.dead = true; pickup(g); }
  }
  drops = drops.filter(g => !g.dead);

  for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
  parts = parts.filter(p => p.life > 0);
  for (const t of texts) { t.y -= 40 * dt; t.life -= dt; }
  for (const f of fxs) f.t += dt; fxs = fxs.filter(f => f.t < 1);
  texts = texts.filter(t => t.life > 0);
  if (banner && (banner.life -= dt) <= 0) banner = null;
  shake = Math.max(0, shake - dt * 30);
}

function hurt(e, dmg, vx, vy) {
  const crit = Math.random() < 0.1, v = Math.round(dmg * (crit ? 2 : 1));
  e.hp -= v; e.flash = 0.1;
  if (!TYPES[e.type].boss) { const l = Math.hypot(vx, vy) || 1; e.kx += vx / l * 160; e.ky += vy / l * 160; }
  floatText(e.x + rand(-8, 8), e.y - TYPES[e.type].size / 2, v, crit ? '#ffdf3a' : '#fff', crit ? 22 : 15);
  burst(e.x, e.y, 4, ['#ffb43a', '#fff'], 120, 0.3);
}
function damagePlayer(d) {
  if (P.inv > 0) return;
  P.hp -= d; P.inv = 0.6; shake = 8; sfx(110, 0.2, 'sawtooth', 0.08, -50);
  floatText(P.x, P.y - 40, '-' + d, '#ff5a5a', 18);
  if (P.hp <= 0) { state = 'over'; best = Math.max(best, Math.floor(time)); localStorage.emberBest = best; burst(P.x, P.y, 50, ['#3ad6c0', '#ffb43a', '#fff'], 260, 1); }
}
function pickup(g) {
  if (g.k === 'gem') { gainXp(g.v); sfx(900 + Math.random() * 300, 0.05, 'sine', 0.03); }
  else if (g.k === 'heart') { P.hp = Math.min(P.maxhp, P.hp + 25); floatText(P.x, P.y - 40, '+25', '#5aff7a', 18); sfx(600, 0.2, 'triangle', 0.07, 300); }
  else if (g.k === 'coin') { coins++; sfx(1300, 0.08, 'square', 0.03, 400); }
  else if (g.k === 'magnet') { drops.forEach(d => { if (d.k === 'gem') d.pull = true; }); sfx(400, 0.4, 'sine', 0.07, 800); }
  else if (g.k === 'chest') { fxs.push({ k: 'chest_anim', x: g.x, y: g.y, t: 0 }); burst(g.x, g.y, 40, ['#ffd23a', '#fff'], 250); openChoices('보물 상자!'); }
}

// ---------- world decoration (deterministic per chunk) ----------
const CH = 520, DECO_FLAT = ['flowers', 'bush', 'stump', 'flowers'], DECO_TALL = ['tree', 'pine', 'rock', 'tree', 'pine', 'lamp'];
const DSIZE = { flowers: 40, bush: 56, stump: 50, tree: 170, pine: 180, rock: 70, lamp: 90 };
const chunkCache = new Map();
function chunk(cx, cy) {
  const k = cx + ',' + cy; if (chunkCache.has(k)) return chunkCache.get(k);
  let s = (cx * 73856093) ^ (cy * 19349663) ^ 0x5bd1e995;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const list = [];
  for (let i = 0; i < 7; i++) list.push({ k: DECO_FLAT[Math.floor(r() * 4)], x: cx * CH + r() * CH, y: cy * CH + r() * CH, flip: r() < 0.5, tall: false });
  for (let i = 0; i < 3; i++) { const t = DECO_TALL[Math.floor(r() * DECO_TALL.length)]; list.push({ k: t, x: cx * CH + r() * CH, y: cy * CH + r() * CH, flip: r() < 0.5, tall: true }); }
  if (chunkCache.size > 400) chunkCache.clear();
  chunkCache.set(k, list); return list;
}
function visibleDeco(cam) {
  const out = [];
  for (let cx = Math.floor((cam.x - 200) / CH); cx <= Math.floor((cam.x + W + 200) / CH); cx++)
    for (let cy = Math.floor((cam.y - 200) / CH); cy <= Math.floor((cam.y + H + 200) / CH); cy++)
      // keep spawn area clear
      for (const d of chunk(cx, cy)) if (Math.abs(d.x) + Math.abs(d.y) > 220) out.push(d);
  return out;
}

// ---------- render ----------
const FALLBACK = { player: '#3ad6c0', slime: '#4ade80', shroom: '#e04848', wisp: '#7ab8ff', beetle: '#3a4a9a', boss: '#40203a', gem: '#3ad6ff', magnet: '#e04848', chest: '#b07a30' };
// name: base sprite or animation key; f: frame time (animations advance 1 frame per unit). Missing art → coloured blob so the game stays playable.
function spr(name, x, y, h, { flip = false, flash = false, sx = 1, sy = 1, rot = 0, alpha = 1, anchor = 'bottom', f = 0 } = {}) {
  const A = ANIM[name];
  const im = A ? (flash ? A.fl : A.im)[Math.floor(f) % A.im.length] : flash ? FLASH[name] : IMG[name];
  if (!im) {
    if (!FALLBACK[name]) return;
    X.fillStyle = flash ? '#fff' : FALLBACK[name]; X.strokeStyle = '#000'; X.lineWidth = 2;
    X.beginPath(); X.ellipse(x, anchor === 'bottom' ? y - h / 2 : y, h * 0.4 * sx, h / 2 * sy, 0, 0, 6.283); X.fill(); X.stroke(); return;
  }
  const w = h * im.width / im.height;
  X.save(); X.globalAlpha = alpha; X.translate(x, y); if (rot) X.rotate(rot); X.scale((flip ? -1 : 1) * sx, sy);
  X.drawImage(im, -w / 2, anchor === 'bottom' ? -h : -h / 2, w, h); X.restore();
}
function shadow(x, y, w) { X.fillStyle = 'rgba(0,0,0,0.28)'; X.beginPath(); X.ellipse(x, y, w / 2, w / 6, 0, 0, 6.283); X.fill(); }

let groundPat;
function drawGround(cam) {
  if (IMG.ground && !groundPat) {
    const t = document.createElement('canvas'); t.width = t.height = 256; t.getContext('2d').drawImage(IMG.ground, 0, 0, 256, 256);
    groundPat = X.createPattern(t, 'repeat');
  }
  X.fillStyle = groundPat || '#1d3a24';
  X.save(); X.translate(-cam.x % 256 - 256, -cam.y % 256 - 256); X.fillRect(0, 0, W + 512, H + 512); X.restore();
}

const dark = document.createElement('canvas'), DX = dark.getContext('2d');
function drawLight(cam, lamps) {
  if (dark.width !== W || dark.height !== H) { dark.width = W; dark.height = H; }
  DX.globalCompositeOperation = 'source-over'; DX.clearRect(0, 0, W, H);
  DX.fillStyle = 'rgba(8,6,24,0.62)'; DX.fillRect(0, 0, W, H);
  DX.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, a = 1) => { const g = DX.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); DX.fillStyle = g; DX.fillRect(x - r, y - r, r * 2, r * 2); };
  const flick = 1 + Math.sin(tick * 13) * 0.02 + Math.sin(tick * 7.3) * 0.02;
  hole(P.x - cam.x, P.y - cam.y - 20, 330 * flick);
  for (const l of lamps) hole(l.x - cam.x, l.y - cam.y - 50, 170, 0.9);
  for (const s of shots) hole(s.x - cam.x, s.y - cam.y, 70, 0.6);
  X.drawImage(dark, 0, 0);
  // warm glow
  X.save(); X.globalCompositeOperation = 'lighter';
  const g = X.createRadialGradient(P.x - cam.x, P.y - cam.y - 20, 0, P.x - cam.x, P.y - cam.y - 20, 200 * flick);
  g.addColorStop(0, 'rgba(255,150,60,0.18)'); g.addColorStop(1, 'rgba(255,150,60,0)');
  X.fillStyle = g; X.fillRect(0, 0, W, H); X.restore();
}

function drawWorld() {
  const cam = { x: P.x - W / 2 + rand(-shake, shake), y: P.y - H / 2 + rand(-shake, shake) };
  drawGround(cam);
  X.save(); X.translate(-cam.x, -cam.y);
  const deco = visibleDeco(cam);
  for (const d of deco) if (!d.tall) spr(d.k, d.x, d.y, DSIZE[d.k], { flip: d.flip });
  for (const g of drops) {
    const bob = Math.sin(tick * 5 + g.x) * 3;
    shadow(g.x, g.y, g.k === 'chest' ? 50 : 18);
    spr(g.k === 'gem' || g.k === 'coin' ? an(g.k + '_anim', g.k) : g.k, g.x, g.y - 2 + (g.k === 'chest' ? 0 : bob), g.k === 'chest' ? 56 : g.k === 'gem' ? 22 : 28, { f: tick * 8 + g.x });
  }
  // y-sorted entities + tall decoration
  const list = [];
  for (const d of deco) if (d.tall) list.push({ y: d.y, f: () => { if (!IMG[d.k]) return; shadow(d.x, d.y, DSIZE[d.k] * 0.5); spr(d.k === 'lamp' ? an('lamp_anim', 'lamp') : d.k, d.x, d.y, DSIZE[d.k], { flip: d.flip, f: tick * 6 + d.x }); } });
  for (const f of fxs) list.push({ y: f.y, f: () => spr(an(f.k, 'chest'), f.x, f.y, 56, { f: Math.min(2, f.t * 6), alpha: Math.min(1, (1 - f.t) * 3) }) });
  for (const e of enemies) list.push({ y: e.y, f: () => drawEnemy(e) });
  if (state !== 'over') list.push({ y: P.y, f: drawPlayer });
  list.sort((a, b) => a.y - b.y).forEach(o => o.f());
  for (const s of eshots) spr(an('darkbolt_anim', 'darkbolt'), s.x, s.y, 26, { anchor: 'center', rot: ANIM.darkbolt_anim ? 0 : tick * 6, f: tick * 10 });
  for (const s of shots) spr(an('fireball_anim', 'fireball'), s.x, s.y, 30, { anchor: 'center', rot: s.a + Math.PI, f: tick * 14 });
  for (let i = 0; i < S.orbit; i++) { const a = tick * 3 + i * 6.283 / S.orbit; spr(an('fireball_anim', 'fireball'), P.x + Math.cos(a) * 80, P.y + Math.sin(a) * 80 - 10, 30, { anchor: 'center', rot: a + 1.57 + Math.PI, f: tick * 14 + i }); }
  for (const p of parts) { X.globalAlpha = Math.max(0, p.life / p.max); X.fillStyle = p.c; X.fillRect(p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz); }
  X.globalAlpha = 1;
  X.restore();
  drawLight(cam, deco.filter(d => d.k === 'lamp'));
  // floating text drawn above darkness
  X.save(); X.translate(-cam.x, -cam.y); X.textAlign = 'center';
  for (const t of texts) { X.globalAlpha = Math.min(1, t.life * 2); X.font = `bold ${t.sz}px ui-monospace,monospace`; X.lineWidth = 4; X.strokeStyle = '#000'; X.strokeText(t.t, t.x, t.y); X.fillStyle = t.c; X.fillText(t.t, t.x, t.y); }
  X.restore(); X.globalAlpha = 1;
  // boss bars
  const boss = enemies.find(e => TYPES[e.type].boss);
  if (boss) { const w = Math.min(600, W - 80), x = (W - w) / 2; bar(x, H - 50, w, 16, boss.hp / boss.maxhp, '#d23a3a', '#3a0d14'); label('거대 그림자 나무', W / 2, H - 58, 16, '#ffb0a0'); }
}
function drawPlayer() {
  shadow(P.x, P.y, 44);
  const hurt = P.inv > 0.35 && ANIM.player_hurt;
  if (P.inv > 0 && !hurt && Math.floor(tick * 20) % 2) return;
  let k = 'player', f = 0;
  if (hurt) { k = 'player_hurt'; f = (0.6 - P.inv) * 8; }
  else if (P.cast > 0 && ANIM.player_cast) { k = 'player_cast'; f = (0.25 - P.cast) * 12; }
  else if (P.moving && ANIM.player_walk) { k = 'player_walk'; f = tick * 9; }
  // procedural bob only when there's no drawn walk cycle
  const walk = P.moving && k === 'player' ? Math.sin(tick * 14) : 0;
  spr(k, P.x, P.y - Math.abs(walk) * 4, 64, { flip: P.face < 0, sy: 1 + walk * 0.04, rot: walk * 0.05, f });
}
function drawEnemy(e) {
  const T = TYPES[e.type], animated = !!ANIM[e.type + '_move'];
  let sx = 1, sy = 1, lift = 0, k = an(e.type + '_move', e.type), f = e.ph * (e.type === 'bat' ? 14 : 7);
  if (e.atk > 0 && ANIM[e.type + '_attack']) { k = e.type + '_attack'; f = (0.45 - e.atk) * 6.6; }
  if (e.type === 'bat') { lift = 26; if (!animated) sy = 1 + Math.sin(e.ph * 20) * 0.15; }
  else if (e.type === 'wisp') lift = 18 + Math.sin(e.ph * 3) * 6;
  else if (!animated) {
    if (e.type === 'slime') { const s = Math.sin(e.ph * 8); sx = 1 + s * 0.1; sy = 1 - s * 0.1; }
    else if (T.boss) sy = 1 + Math.sin(e.ph * 2) * 0.03;
    else lift = Math.abs(Math.sin(e.ph * 10)) * 3;
  }
  shadow(e.x, e.y, T.size * 0.7);
  // art faces right for beetle/player, left-or-front for the rest
  spr(k, e.x, e.y - lift, T.size, { flip: (P.x < e.x) === (e.type === 'beetle'), sx, sy, flash: e.flash > 0, alpha: e.type === 'wisp' ? 0.85 : 1, f });
  if (e.hp < e.maxhp && !T.boss) bar(e.x - 18, e.y + 6, 36, 4, e.hp / e.maxhp, '#ff5a5a', '#300');
}
function bar(x, y, w, h, f, c, bg) {
  X.fillStyle = '#000'; X.fillRect(x - 2, y - 2, w + 4, h + 4); X.fillStyle = bg; X.fillRect(x, y, w, h);
  X.fillStyle = c; X.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
  X.fillStyle = 'rgba(255,255,255,0.25)'; X.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h / 3);
}
function label(t, x, y, sz = 18, c = '#fff', align = 'center') {
  X.font = `bold ${sz}px ui-monospace,monospace`; X.textAlign = align; X.lineWidth = Math.max(3, sz / 5); X.strokeStyle = '#120a1a';
  X.strokeText(t, x, y); X.fillStyle = c; X.fillText(t, x, y);
}
function fmt(t) { t = Math.floor(t); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; }

function drawHud() {
  bar(0, 0, W, 10, xp / xpNeed, '#3ad6ff', '#0b2030');
  label(`Lv ${level}`, 14, 34, 18, '#9ff2ff', 'left');
  bar(14, 46, 220, 16, P.hp / P.maxhp, '#ff4d5e', '#3a0d14');
  label(`${Math.max(0, Math.ceil(P.hp))}/${P.maxhp}`, 124, 60, 13);
  label(fmt(time), W / 2, 42, 28, '#ffe0a0');
  label(`처치 ${kills}`, W - 14, 34, 18, '#fff', 'right');
  spr('coin', W - 74, 66, 20, { anchor: 'center' }); label(`${coins}`, W - 14, 72, 18, '#ffd23a', 'right');
  // owned upgrades
  let i = 0; for (const u of UPGRADES) if (picked[u.id] && u.id !== 'heal' && u.id !== 'hp') {
    spr(u.icon, 30 + i * 38, 100, 30, { anchor: 'center' }); label(picked[u.id], 44 + i * 38, 118, 12, '#ffe0a0'); i++; }
  if (banner) { X.globalAlpha = Math.min(1, banner.life); label(banner.t, W / 2, H * 0.28, 30, '#ff6a5a'); X.globalAlpha = 1; }
}

function dim(a = 0.6) { X.fillStyle = `rgba(8,4,18,${a})`; X.fillRect(0, 0, W, H); }

function drawChoices() {
  dim(0.65);
  label(choices.title, W / 2, H / 2 - 190, 40, '#ffb43a');
  label('업그레이드를 고르세요 (클릭 또는 1·2·3)', W / 2, H / 2 - 150, 16, '#d8c8ff');
  const cw = Math.min(230, (W - 80) / 3), ch = 280, gap = 20, x0 = (W - (cw * 3 + gap * 2)) / 2, y = H / 2 - 120;
  choices.rects = [];
  choices.list.forEach((u, i) => {
    const x = x0 + i * (cw + gap), hov = mouse.x > x && mouse.x < x + cw && mouse.y > y && mouse.y < y + ch;
    choices.rects.push({ x, y, w: cw, h: ch });
    X.fillStyle = hov ? '#3a2650' : '#24183a'; X.strokeStyle = hov ? '#ffb43a' : '#6a4a9a'; X.lineWidth = 4;
    X.beginPath(); X.roundRect(x, y - (hov ? 6 : 0), cw, ch, 14); X.fill(); X.stroke();
    spr(u.icon, x + cw / 2, y + 100 - (hov ? 6 : 0), 110, { anchor: 'center', sy: 1 + (hov ? Math.sin(tick * 6) * 0.04 : 0) });
    label(u.name, x + cw / 2, y + 190, 20, '#ffe0a0');
    label(u.desc, x + cw / 2, y + 222, 14, '#cfe');
    label(`[${i + 1}]${picked[u.id] ? '  보유 ' + picked[u.id] : ''}`, x + cw / 2, y + 258, 13, '#998ab8');
  });
}

function drawTitle() {
  if (IMG.titlebg) { const s = Math.max(W / IMG.titlebg.width, H / IMG.titlebg.height); X.drawImage(IMG.titlebg, (W - IMG.titlebg.width * s) / 2, (H - IMG.titlebg.height * s) / 2, IMG.titlebg.width * s, IMG.titlebg.height * s); }
  else { X.fillStyle = '#0b0a12'; X.fillRect(0, 0, W, H); }
  dim(0.25);
  const lw = Math.min(W * 0.75, 720);
  if (IMG.logo) spr('logo', W / 2, H * 0.3 + Math.sin(tick * 2) * 6, lw * IMG.logo.height / IMG.logo.width, { anchor: 'center' });
  else label('EMBER GROVE', W / 2, H * 0.3, 64, '#ffb43a');
  // parade of creatures
  ['slime', 'bat', 'shroom', 'player', 'wisp', 'beetle', 'golem'].forEach((n, i, a) => {
    const x = W / 2 + (i - (a.length - 1) / 2) * Math.min(110, W / 8), y = H * 0.66 - (n === 'bat' ? 20 : 0);
    shadow(x, H * 0.66, 50); spr(an(n === 'player' ? 'player_walk' : n + '_move', n), x, y - Math.abs(Math.sin(tick * 4 + i)) * 8, n === 'player' ? 84 : 64, { flip: n === 'beetle', f: tick * 8 + i });
  });
  if (!ready) label(`불러오는 중... ${loaded}/${TOTAL}`, W / 2, H * 0.82, 20);
  else if (Math.floor(tick * 2) % 2) label('클릭 또는 SPACE 로 시작', W / 2, H * 0.82, 24, '#ffe0a0');
  label('WASD/방향키 이동 · 공격은 자동 · 10분 동안 살아남으세요 · P 일시정지', W / 2, H * 0.89, 14, '#c8b8e8');
  if (best) label(`최고 기록 ${fmt(best)}`, W / 2, H * 0.94, 14, '#ffd23a');
}

function drawEnd(win) {
  dim(0.7);
  label(win ? '새벽이 밝았다!' : '등불이 꺼졌다...', W / 2, H / 2 - 90, 48, win ? '#ffd23a' : '#ff6a5a');
  label(`생존 ${fmt(time)}   ·   레벨 ${level}   ·   처치 ${kills}   ·   코인 ${coins}`, W / 2, H / 2 - 30, 20);
  label(`최고 기록 ${fmt(best)}`, W / 2, H / 2 + 10, 18, '#ffd23a');
  if (Math.floor(tick * 2) % 2) label('클릭 또는 SPACE 로 다시 시작', W / 2, H / 2 + 80, 22, '#ffe0a0');
}

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; tick += dt;
  X.imageSmoothingEnabled = true; X.imageSmoothingQuality = 'high';
  if (state === 'title') drawTitle();
  else {
    if (state === 'play') update(dt);
    else { for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; } parts = parts.filter(p => p.life > 0); }
    drawWorld(); if (state !== 'over') drawHud();
    if (state === 'choose') drawChoices();
    if (state === 'pause') { dim(0.5); label('일시정지', W / 2, H / 2, 40); label('P 또는 ESC 로 계속', W / 2, H / 2 + 40, 16); }
    if (state === 'over') drawEnd(false);
    if (state === 'win') drawEnd(true);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
