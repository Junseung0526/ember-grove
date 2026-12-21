// Run simulation: player, director, enemies, weapons/shots, pickups, chests, spatial hash, pools.
import { G, CAPS, SLOTS } from '../state.js';
import { WEAPONS, EVOLUTIONS, PASSIVES, HEROES, ENEMIES, DIRECTOR, SHOP, RARITY, GEM_TIERS, xpNeed } from './content.js';
import { input } from '../engine/input.js';
import { sfx, music, setMusicIntensity } from '../engine/audio.js';
import { t } from '../engine/i18n.js';
import * as saveMod from '../engine/save.js';
import { tip } from '../ui/index.js';
import { WEAPON_FN, SHOT_FN } from './weapons.js';

export const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const PLAYER_R = 14;

// ---------------------------------------------------------------- stats
function calcStats(run) {
  const s = { dmg: 1, dur: 1, area: 1, cd: 1, speed: 1, magnet: 1, armor: 0, regen: 0, luck: 1, greed: 1, maxhp: 100, crit: 0.05 };
  const add = (k, v) => { if (k in s) s[k] += v; };
  const hero = HEROES[run.hero] || HEROES.keeper;
  for (const k in hero.bonus || {}) add(k, hero.bonus[k]);
  const shop = (G.save && G.save.shop) || {};
  for (const id in SHOP) add(SHOP[id].stat, SHOP[id].per * (shop[id] || 0));
  for (const p of run.passives) {
    const P = PASSIVES[p.id];
    add(P.stat, P.perLv * p.lv);
    for (const k in P.extra || {}) add(k, P.extra[k] * p.lv);
  }
  s.cd = Math.max(0.4, s.cd);
  s.crit += (s.luck - 1) * 0.05;
  s.moveSpeed = 170 * s.speed;
  s.magnetR = 100 * s.magnet;
  const pl = run.player, old = pl.maxhp;
  pl.maxhp = Math.round(s.maxhp);
  if (pl.maxhp > old) pl.hp += pl.maxhp - old;
  pl.hp = Math.min(pl.hp, pl.maxhp);
  pl.stats = s;
  run.statVer++;
}

/** Raw (unscaled) stats of a weapon/evolution at a level — UI can use it to show per-level deltas. */
export function weaponBaseStats(id, lv) {
  const def = WEAPONS[id] || EVOLUTIONS[id];
  const st = { ...def.base };
  const per = def.perLv || [];
  for (let i = 0; i < Math.min(lv - 1, per.length); i++) for (const k in per[i]) st[k] += per[i][k];
  return st;
}

export function weaponStats(run, w) {
  if (w._ver === run.statVer && w._lv === w.lv) return w._st;
  const s = run.player.stats, st = weaponBaseStats(w.id, w.lv);
  st.dmg *= s.dmg; st.cd = Math.max(0.08, st.cd * s.cd); st.area *= s.area; st.dur *= s.dur;
  w._st = st; w._ver = run.statVer; w._lv = w.lv;
  return st;
}

// ---------------------------------------------------------------- run setup
export function newRun(heroId) {
  const hero = HEROES[heroId] ? heroId : 'keeper';
  const shop = (G.save && G.save.shop) || {};
  const run = {
    hero, time: 0, kills: 0, gold: 0, level: 1, xp: 0, xpNeed: xpNeed(1),
    player: { x: 0, y: 0, hp: 100, maxhp: 100, face: 1, inv: 0, moving: false, cast: 0, hurtT: 0, revives: shop.revival || 0, stats: null },
    weapons: [], passives: [], enemies: [], shots: [], eshots: [], drops: [], fx: [], texts: [], parts: [], tele: [],
    stats: { dmgBy: {}, taken: 0, healed: 0 }, pending: { levelups: 0, chests: [] }, boss: null,
    shake: 0, shakeDecay: 30, hitstop: 0, slowmo: 0, banner: null, over: false, won: false, overT: 0, ended: false,
    rerolls: 1 + (shop.reroll || 0), banishes: shop.banish || 0, choices: 3 + (shop.insight || 0),
    banished: new Set(), evolved: new Set(), lastOptions: null, statVer: 0, hurtFlash: 0, pulse: 0, gemCount: 0,
    dir: { acc: 0, bossIdx: 0, evIdx: 0, nextElite: DIRECTOR.elites.first, waveDone: false, recover: -999, finalSpawned: false },
    seenLevel: false, mergeT: 0, sfxT: {},
  };
  calcStats(run);
  run.player.hp = run.player.maxhp;
  addWeapon(run, HEROES[hero].weapon, 1);
  music('run');
  tip('move');
  return run;
}

function addWeapon(run, id, lv) {
  const w = { id, lv, cd: 0.4, t: 0 };
  run.weapons.push(w);
  run.stats.dmgBy[id] = run.stats.dmgBy[id] || 0;
  return w;
}

// ---------------------------------------------------------------- spatial hash (64px cells; enemies inserted in every cell their bbox covers)
const CELL = 64, hash = new Map();
let qid = 0;
const hkey = (cx, cy) => (cx + 32768) * 65536 + (cy + 32768);
function rebuildHash(enemies) {
  if (hash.size > 3000) hash.clear(); else for (const a of hash.values()) a.length = 0;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const x0 = Math.floor((e.x - e.r) / CELL), x1 = Math.floor((e.x + e.r) / CELL);
    const y0 = Math.floor((e.y - e.r) / CELL), y1 = Math.floor((e.y + e.r) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const k = hkey(cx, cy); let a = hash.get(k);
      if (!a) hash.set(k, a = []);
      a.push(e);
    }
  }
}
/** Live enemies whose body overlaps circle (x,y,r). Returns a fresh array (safe to hurt/kill while iterating). */
export function queryCircle(x, y, r) {
  const out = []; qid++;
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
  const y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const a = hash.get(hkey(cx, cy)); if (!a) continue;
    for (const e of a) {
      if (e._q === qid || e.hp <= 0) continue;
      e._q = qid;
      const dx = e.x - x, dy = e.y - y, R = r + e.r;
      if (dx * dx + dy * dy < R * R) out.push(e);
    }
  }
  return out;
}
export function nearest(run, x, y, maxR, exclude) {
  let best = null, bd = maxR * maxR;
  for (const e of run.enemies) {
    if (e.hp <= 0 || (exclude && exclude.has(e))) continue;
    const d = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
/** Up to n distinct nearest enemies within maxR (partial selection, n is small). */
export function nearestN(run, x, y, n, maxR) {
  const out = [], ex = new Set();
  for (let i = 0; i < n; i++) { const e = nearest(run, x, y, maxR, ex); if (!e) break; out.push(e); ex.add(e); }
  return out;
}
export function randomEnemyNear(run, x, y, maxR) {
  const list = queryCircle(x, y, maxR);
  return list.length ? list[(Math.random() * list.length) | 0] : null;
}

// ---------------------------------------------------------------- juice helpers
export function addShake(run, amp, dur = 0.15) {
  if (amp >= run.shake) { run.shake = amp; run.shakeDecay = amp / dur; }
}
export function burst(run, x, y, n, colors, spd = 160, life = 0.5, o = {}) {
  const parts = run.parts;
  for (let i = 0; i < n && parts.length < CAPS.parts; i++) {
    const a = Math.random() * TAU, s = rand(spd * 0.3, spd);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 0), life: rand(life * 0.5, life), max: life,
      c: colors[i % colors.length], sz: rand(o.sz0 || 2, o.sz1 || 5), g: o.g || 0, add: !!o.add, drag: o.drag ?? 0.92 });
  }
}
export function addText(run, x, y, v, c = '#fff', sz = 14, crit = false) {
  const o = { x, y, v, c, sz, crit, life: 0.7, max: 0.7, vx: rand(-15, 15) };
  if (run.texts.length < CAPS.texts) run.texts.push(o);
  else run.texts[(run.textIdx = ((run.textIdx || 0) + 1) % CAPS.texts)] = o;
}
export function addFx(run, k, x, y, o = {}) { run.fx.push({ k, x, y, t: 0, max: o.max || 0.5, ...o }); }
export function playSfx(run, name, gap = 0.05, opts) {
  if (G.t - (run.sfxT[name] || -1) < gap) return;
  run.sfxT[name] = G.t;
  sfx(name, opts);
}
export function addShot(run, s) {
  s.life ??= 1; s.max ??= s.life; s.r ??= 0; s.pierce ??= 0; s.rehit ??= 0; s.kb ??= 1;
  if (s.r > 0 && !s.hit) s.hit = new Map();
  run.shots.push(s);
  return s;
}

// ---------------------------------------------------------------- damage
export function hurt(run, e, dmg, src, dx = 0, dy = 0, kb = 1) {
  if (e.hp <= 0 || e.inv > 0) return 0;
  const crit = Math.random() < run.player.stats.crit;
  const v = Math.max(1, Math.round(dmg * (crit ? 2 : 1) * rand(0.9, 1.1)));
  const dealt = Math.min(v, e.hp);
  e.hp -= v;
  if (!e.boss || e.flash < -0.15) e.flash = 0.1;
  if (src) run.stats.dmgBy[src] = (run.stats.dmgBy[src] || 0) + dealt;
  if (!e.boss && kb) {
    const l = Math.hypot(dx, dy) || 1, k = 150 * kb / e.mass;
    e.kvx += dx / l * k; e.kvy += dy / l * k;
  }
  if (G.save?.settings?.dmgNumbers !== false) addText(run, e.x + rand(-8, 8), e.y - e.size * 0.55, v, crit ? '#ffdf3a' : '#fff', crit ? 19 : 13, crit);
  if (run.parts.length < CAPS.parts * 0.7) burst(run, e.x, e.y - e.size * 0.3, 3, ['#ffb43a', '#fff'], 120, 0.25);
  playSfx(run, crit ? 'crit' : 'hit', 0.045);
  if (e.hp <= 0) kill(run, e);
  return dealt;
}

function kill(run, e) {
  e.hp = 0;
  if (e.noReward) return;
  run.kills++;
  const big = e.boss || e.elite;
  burst(run, e.x, e.y - e.size * 0.3, e.boss ? 70 : e.elite ? 30 : 12,
    e.boss ? ['#ff3b3b', '#2a1a3a', '#ffb43a', '#fff'] : e.elite ? ['#ffd23a', '#fff', '#ff7b2a'] : ['#ffd27a', '#ff7b2a', '#fff'],
    e.boss ? 360 : big ? 240 : 170, e.boss ? 1 : 0.5);
  playSfx(run, 'kill', 0.03);
  if (e.xp > 0) {
    const n = e.xp > 12 ? Math.min(8, Math.ceil(e.xp / 12)) : 1;
    for (let i = 0; i < n; i++) dropGem(run, e.x + rand(-14, 14) * (n > 1), e.y + rand(-14, 14) * (n > 1), e.xp / n);
  }
  const luck = run.player.stats.luck, r = Math.random();
  if (r < 0.012 * luck) run.drops.push({ k: 'heart', x: e.x, y: e.y });
  else if (r < 0.07 * luck) run.drops.push({ k: 'coin', x: e.x + 6, y: e.y, v: 1 });
  else if (r < 0.074 * luck) run.drops.push({ k: 'magnet', x: e.x, y: e.y });
  if (e.elite || e.boss) {
    run.drops.push({ k: 'chest', x: e.x, y: e.y, boss: !!e.boss });
    for (let i = 0; i < (e.boss ? 8 : 3); i++) run.drops.push({ k: 'coin', x: e.x + rand(-40, 40), y: e.y + rand(-30, 30), v: e.boss ? 3 : 2 });
    addFx(run, 'ring', e.x, e.y - e.size * 0.3, { max: 0.5, r: e.boss ? 260 : 120, c: '#ffd23a' });
  }
  if (e.boss) onBossDeath(run, e);
}

function onBossDeath(run, e) {
  run.hitstop = 0.09;
  addShake(run, 9, 0.5);
  run.boss = run.enemies.find(o => o.boss && o.hp > 0 && o !== e) || null;
  if (e.final) {
    if (run.over) return;
    run.won = true; run.over = true; run.overT = 0;
    run.banner = { text: t('banner.dawn'), life: 4 };
    sfx('win'); music(null);
    for (const o of run.enemies) if (o.hp > 0) { o.noReward = true; burst(run, o.x, o.y - o.size * 0.3, 6, ['#ffe9a0', '#fff'], 140, 0.6); o.hp = 0; }
    run.eshots.length = 0;
  } else {
    run.dir.recover = Math.max(run.dir.recover, run.time + DIRECTOR.breather); // post-boss breather before the horde ramps back
    if (!run.boss) music('run');
  }
}

export function damagePlayer(run, dmg) {
  const p = run.player;
  if (p.inv > 0 || run.over) return;
  dmg = Math.max(1, Math.round(dmg - p.stats.armor));
  p.hp -= dmg; p.inv = 0.6; p.hurtT = 0.35;
  run.stats.taken += dmg;
  run.hitstop = Math.max(run.hitstop, 0.05);
  run.hurtFlash = 0.3;
  addShake(run, 6, 0.25);
  sfx('hurt');
  addText(run, p.x, p.y - 56, '-' + dmg, '#ff5a5a', 17);
  if (p.hp > 0) return;
  if (p.revives > 0) {
    p.revives--; p.hp = Math.round(p.maxhp * 0.6); p.inv = 2.5;
    run.banner = { text: t('banner.revive'), life: 2.5 };
    addFx(run, 'ring', p.x, p.y - 20, { max: 0.7, r: 360, c: '#5aff7a' });
    for (const e of queryCircle(p.x, p.y, 360)) hurt(run, e, e.boss ? 200 : 9999, null, e.x - p.x, e.y - p.y, 4);
    run.eshots.length = 0;
    sfx('evolve');
    return;
  }
  p.hp = 0;
  run.over = true; run.won = false; run.overT = 0;
  burst(run, p.x, p.y - 20, 60, ['#3ad6c0', '#ffb43a', '#fff'], 280, 1.2);
  sfx('lose'); music(null);
}

export function heal(run, amt) {
  const p = run.player, h = Math.min(p.maxhp - p.hp, amt);
  if (h <= 0) return;
  p.hp += h; run.stats.healed += h;
  addText(run, p.x, p.y - 56, '+' + Math.round(h), '#5aff7a', 16);
}

// ---------------------------------------------------------------- xp & drops
function gemTier(v) { return GEM_TIERS.findIndex(g => v <= g.max); }
function dropGem(run, x, y, v) {
  const a = Math.random() * TAU, s = rand(30, 90);
  run.drops.push({ k: 'gem', x, y, v, tier: gemTier(v), vx: Math.cos(a) * s, vy: Math.sin(a) * s });
}
function gainXp(run, v) {
  run.xp += v;
  while (run.xp >= run.xpNeed) {
    run.xp -= run.xpNeed; run.level++; run.xpNeed = xpNeed(run.level);
    run.pending.levelups++;
    run.slowmo = 0.3; run.pulse = 0.6;
    addFx(run, 'pulse', run.player.x, run.player.y - 20, { max: 0.6, r: 300, c: '#3ad6ff' });
    sfx('levelup');
    if (!run.seenLevel) { run.seenLevel = true; tip('levelup'); }
  }
}
function pickup(run, g) {
  const p = run.player;
  if (g.k === 'gem') { gainXp(run, g.v); playSfx(run, 'pickup', 0.025); }
  else if (g.k === 'coin') {
    const v = Math.floor(g.v * p.stats.greed + Math.random());
    run.gold += v; playSfx(run, 'pickup', 0.03, { pitch: 1.5 });
  } else if (g.k === 'heart') { heal(run, 30); sfx('pickup', { pitch: 0.8 }); }
  else if (g.k === 'magnet') { for (const d of run.drops) if (d.k === 'gem' || d.k === 'coin') d.pull = true; sfx('chest'); }
  else if (g.k === 'chest') {
    run.pending.chests.push({ boss: g.boss });
    addFx(run, 'pillar', g.x, g.y, { max: 0.8 });
    burst(run, g.x, g.y - 20, 40, ['#ffd23a', '#fff'], 260, 0.7);
    sfx('chest'); tip('chest');
  }
}
function mergeGems(run) {
  const p = run.player, gems = run.drops.filter(d => d.k === 'gem' && !d.pull);
  if (gems.length <= CAPS.gems) return;
  gems.sort((a, b) => ((b.x - p.x) ** 2 + (b.y - p.y) ** 2) - ((a.x - p.x) ** 2 + (a.y - p.y) ** 2));
  const keep = gems[0], extra = gems.length - Math.floor(CAPS.gems * 0.85);
  for (let i = 1; i <= extra; i++) { keep.v += gems[i].v; gems[i].dead = true; }
  keep.tier = gemTier(keep.v);
  run.drops = run.drops.filter(d => !d.dead);
}

// ---------------------------------------------------------------- spawning
function view() { return { w: G.W / G.zoom, h: G.H / G.zoom }; }
function ringPos(run, extra = 0) {
  const p = run.player, v = view(), R = Math.hypot(v.w, v.h) / 2 + 40 + extra + rand(0, 60);
  let a = Math.random() * TAU;
  if (p.moving && Math.random() < 0.6) a = Math.atan2(p.my, p.mx) + rand(-1.2, 1.2);
  return { x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R };
}
export function spawnEnemy(run, type, o = {}) {
  if (run.enemies.length >= CAPS.enemies && !o.force) return null;
  const d = ENEMIES[type], pos = o.x != null ? o : ringPos(run);
  const m = run.time / 60, hpMul = (1 + DIRECTOR.hpPerMin * m + DIRECTOR.hpPerMin2 * m * m) * (o.elite ? 3 : 1);
  const s = o.elite ? 1.4 : 1;
  const e = {
    type, def: d, ai: d.ai, x: pos.x, y: pos.y, hp: d.hp * hpMul, maxhp: d.hp * hpMul, r: d.r * s, size: d.size * s,
    dmg: d.dmg * (o.elite ? 1.3 : 1) * (1 + DIRECTOR.dmgPerMin * m), spd: d.spd * (o.elite ? 1.05 : 1), xp: d.xp * (o.elite ? 4 : 1), mass: d.mass * (o.elite ? 2 : 1),
    elite: !!o.elite, boss: !!d.boss, final: !!d.final, flash: 0, inv: 0, kvx: 0, kvy: 0, ph: Math.random() * TAU,
    cd: rand(1, 2.5), cd2: 6, st: 0, mode: 'chase', atk: 0, face: 1, tele: null, _q: 0, swarm: o.swarm || null,
  };
  run.enemies.push(e);
  return e;
}
function pickType(T) {
  let total = 0; const opts = [];
  for (const [from, type, w0] of DIRECTOR.mix) {
    if (T < from) continue;
    let w = w0 * Math.min(1, 0.25 + (T - from) / 40);
    const fo = DIRECTOR.fadeOut[type];
    if (fo && T > fo) w *= 0.4;
    opts.push([type, w]); total += w;
  }
  let r = Math.random() * total;
  for (const [type, w] of opts) if ((r -= w) <= 0) return type;
  return 'slime';
}
function targetAlive(T) {
  const k = DIRECTOR.alive;
  for (let i = 1; i < k.length; i++) if (T < k[i][0]) {
    const [t0, a0] = k[i - 1], [t1, a1] = k[i];
    return a0 + (a1 - a0) * (T - t0) / (t1 - t0);
  }
  return k[k.length - 1][1];
}
function spawnBoss(run, type) {
  const e = spawnEnemy(run, type, { force: true, ...ringPos(run, -60) });
  run.boss = e;
  run.dir.recover = run.time + 25;
  // trim the horde for the duel: silently drop off-screen fodder above the trim count
  const v = view(), p = run.player;
  let alive = run.enemies.length;
  for (const o of run.enemies) {
    if (alive <= DIRECTOR.bossTrim) break;
    if (o.boss || o.elite || o.hp <= 0) continue;
    if (Math.abs(o.x - p.x) > v.w / 2 + 30 || Math.abs(o.y - p.y) > v.h / 2 + 30) { o.hp = 0; o.noReward = true; alive--; }
  }
  run.banner = { text: t(e.final ? 'banner.eclipse' : 'banner.boss'), life: 3.5 };
  addShake(run, 8, 0.6);
  sfx('boss'); music('boss'); tip('boss');
  if (e.final) run.dir.finalSpawned = true;
}
function runEvent(run, kind, n) {
  const p = run.player, v = view();
  run.banner = { text: t('banner.swarm'), life: 2.5 };
  sfx('boss', { pitch: 1.6 });
  if (kind === 'batline') {
    const a = Math.random() * TAU, dx = Math.cos(a), dy = Math.sin(a), R = Math.hypot(v.w, v.h) / 2 + 60, sp = 170;
    for (let i = 0; i < n; i++) {
      const off = (i - n / 2) * 30;
      spawnEnemy(run, 'bat', { x: p.x - dx * R - dy * off, y: p.y - dy * R + dx * off, force: true,
        swarm: { vx: dx * sp, vy: dy * sp, life: (R * 2 + 200) / sp } });
    }
  } else {
    const R = Math.hypot(v.w, v.h) / 2 + 30;
    for (let i = 0; i < n; i++) { const a = i / n * TAU; spawnEnemy(run, 'slime', { x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R, force: true }); }
  }
}
function director(run, dt) {
  const d = run.dir, T = run.time;
  const B = DIRECTOR.bosses, E = DIRECTOR.events, el = DIRECTOR.elites;
  while (d.bossIdx < B.length && T >= B[d.bossIdx][0]) spawnBoss(run, B[d.bossIdx++][1]);
  while (d.evIdx < E.length && T >= E[d.evIdx][0]) { runEvent(run, E[d.evIdx][1], E[d.evIdx][2]); d.evIdx++; }
  if (T >= d.nextElite && !d.finalSpawned) {
    d.nextElite += el.every;
    spawnEnemy(run, pickType(T), { elite: true, force: true });
    tip('elite');
  }
  if (!d.waveDone && T >= el.wave) {
    d.waveDone = true;
    for (let i = 0; i < el.waveCount; i++) spawnEnemy(run, pickType(T), { elite: true, force: true });
    run.banner = { text: t('banner.elites'), life: 3 };
    sfx('boss', { pitch: 1.3 });
  }
  let target = targetAlive(T);
  if (d.finalSpawned) target = Math.min(target, DIRECTOR.finalTrim);
  else target = Math.min(target, DIRECTOR.bossTrim + Math.max(0, T - d.recover) * DIRECTOR.ramp); // sawtooth: dip at boss, ramp back
  let alive = 0;
  for (const e of run.enemies) if (!e.boss && !e.swarm) alive++;
  if (alive < target) {
    d.acc += dt * Math.max(3, target * 0.6);
    while (d.acc >= 1 && alive < target && run.enemies.length < CAPS.enemies) { spawnEnemy(run, pickType(T)); alive++; d.acc--; }
  } else d.acc = 0;
}

// ---------------------------------------------------------------- enemy AI
function shootAt(run, e, a, sp, o = {}) {
  if (run.eshots.length > (e.final ? 120 : 500)) return; // final boss: cap bullets on screen so patterns stay readable
  run.eshots.push({ x: e.x, y: e.y - e.size * 0.35, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: o.life || 5, r: o.r || 9, dmg: o.dmg || e.dmg * 0.6, k: o.k || 'dark' });
}
function ring(run, e, n, sp, off = 0, o) {
  for (let i = 0; i < n; i++) {
    const a = off + i / n * TAU;
    if (o && o.gap != null && Math.abs(Math.atan2(Math.sin(a - o.gap), Math.cos(a - o.gap))) < 0.42) continue; // safe lane
    shootAt(run, e, a, sp, o);
  }
}
function summon(run, e, types, n, R = 90) {
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + e.ph;
    const m = spawnEnemy(run, types[i % types.length], { x: e.x + Math.cos(a) * R, y: e.y + Math.sin(a) * R, force: run.enemies.length < CAPS.enemies + 20 });
    if (m) burst(run, m.x, m.y - 10, 8, ['#6a4a9a', '#2a1a3a'], 120, 0.5);
  }
}
function setTele(e, k, dur, o = {}) { e.tele = { k, t: 0, max: dur, ...o }; }

function enemyAI(run, e, dt, dx, dy, d) {
  const sp = e.spd * (e.boss && d > 420 ? 1 + (d - 420) / 160 : 1), ux = dx / d, uy = dy / d;  // bosses close distance fast
  let vx = ux * sp, vy = uy * sp;
  switch (e.ai) {
    case 'wobble': vx += Math.cos(e.ph * 5) * 60; vy += Math.sin(e.ph * 7) * 60; break;
    case 'erratic':
      if ((e.st -= dt) <= 0) { e.st = rand(0.2, 0.55); const a = Math.atan2(dy, dx) + rand(-1.5, 1.5); e.ex = Math.cos(a); e.ey = Math.sin(a); }
      vx = (e.ex || ux) * sp; vy = (e.ey || uy) * sp; break;
    case 'ranged':
      if (d < 190) { vx *= -0.6; vy *= -0.6; } else if (d < 270) { vx = -uy * sp * 0.6; vy = ux * sp * 0.6; }
      if ((e.cd -= dt) <= 0 && d < 600) { e.cd = rand(2.2, 3); e.atk = 0.45; shootAt(run, e, Math.atan2(dy, dx), 210, { dmg: e.dmg }); playSfx(run, 'shoot', 0.15, { pitch: 0.6 }); }
      break;
    case 'lunge':
      e.cd -= dt;
      if (e.mode === 'chase' && d < 240 && e.cd <= 0) { e.mode = 'wind'; e.st = 0.45; e.la = Math.atan2(dy, dx); setTele(e, 'line', 0.45, { a: e.la, len: 190, w: e.r * 1.6 }); }
      if (e.mode === 'wind') { vx = vy = 0; if ((e.st -= dt) <= 0) { e.mode = 'lunge'; e.st = 0.38; e.tele = null; } }
      else if (e.mode === 'lunge') { vx = Math.cos(e.la) * 460; vy = Math.sin(e.la) * 460; if ((e.st -= dt) <= 0) { e.mode = 'chase'; e.cd = rand(2, 3); } }
      break;
    case 'charge':
      e.cd -= dt;
      if (e.mode === 'chase' && d < 420 && e.cd <= 0) { e.mode = 'wind'; e.st = 0.8; e.la = Math.atan2(dy, dx); setTele(e, 'line', 0.8, { a: e.la, len: 360, w: e.r * 1.8 }); }
      if (e.mode === 'wind') { vx = vy = 0; e.la = Math.atan2(dy, dx); e.tele.a = e.la; if ((e.st -= dt) <= 0) { e.mode = 'dash'; e.st = 0.9; e.tele = null; } }
      else if (e.mode === 'dash') { vx = Math.cos(e.la) * 400; vy = Math.sin(e.la) * 400; if ((e.st -= dt) <= 0) { e.mode = 'chase'; e.cd = rand(4, 5.5); } }
      break;
    case 'boss': {
      const hurtP = e.hp < e.maxhp / 2;
      vx *= 0.9; vy *= 0.9;
      e.cd -= dt; e.cd2 -= dt;
      if (e.cd < 0.7 && !e.tele) { setTele(e, 'ring', 0.7, { r: e.r * 1.6 }); e.atk = 0.7; }
      if (e.cd <= 0) {
        e.cd = hurtP ? 2.4 : 3; e.tele = null;
        ring(run, e, hurtP ? 20 : 16, 165, e.ph);
        if (hurtP) e.ring2 = 0.35;
        addShake(run, 3, 0.15); playSfx(run, 'shoot', 0.1, { pitch: 0.4 });
      }
      if (e.ring2 > 0 && (e.ring2 -= dt) <= 0) ring(run, e, 20, 140, e.ph + 0.16);
      if (e.cd2 <= 0) { e.cd2 = 8; summon(run, e, run.time > 300 ? ['wolf', 'shroom'] : ['slime', 'shroom'], 6); }
      break;
    }
    case 'eclipse': return eclipseAI(run, e, dt, dx, dy, d);
  }
  return [vx, vy];
}

const ECLIPSE_MODES = ['spiral', 'dash', 'summon', 'ring'];
function eclipseAI(run, e, dt, dx, dy, d) {
  const p2 = e.hp < e.maxhp / 2;
  if (p2 && !e.p2) {
    e.p2 = true; e.inv = 1.2; e.mode = 'idle'; e.st = 1.2; e.tele = null;
    run.eshots.length = 0;
    run.banner = { text: t('banner.phase2'), life: 3 };
    addShake(run, 10, 0.6); sfx('boss');
    addFx(run, 'ring', e.x, e.y - e.size * 0.4, { max: 0.8, r: 420, c: '#c46aff' });
  }
  const ux = dx / d, uy = dy / d, sp = e.spd * (p2 ? 1.25 : 1) * (d > 420 ? 1 + (d - 420) / 160 : 1);
  let vx = ux * sp * 0.6, vy = uy * sp * 0.6;
  e.st -= dt;
  switch (e.mode) {
    case 'chase': e.mode = 'idle'; e.st = 1.5; e.mi = 0; break;
    case 'idle':
      if (e.st <= 0) {
        e.mode = ECLIPSE_MODES[(e.mi = ((e.mi ?? -1) + 1) % ECLIPSE_MODES.length)];
        e.st = e.mode === 'spiral' ? (p2 ? 3.6 : 3) : e.mode === 'dash' ? 0 : e.mode === 'summon' ? 0.9 : 1.2;
        e.dashes = p2 ? 3 : 1; e.fire = 0; e.sa = Math.atan2(dy, dx); e.done = false; e.tick = 0;
        if (e.mode === 'spiral') { e.st += 0.6; setTele(e, 'ring', 0.6, { r: e.r * 1.4 }); }
      }
      break;
    case 'spiral':
      vx *= 0.3; vy *= 0.3;
      if (e.tele) { if (e.tele.t >= e.tele.max) e.tele = null; break; }
      if ((e.fire -= dt) <= 0) {
        e.fire = p2 ? 0.1 : 0.12;
        const arms = p2 ? 3 : 2;
        if (!p2 || e.tick++ % 7 < 5) for (let i = 0; i < arms; i++) shootAt(run, e, e.sa + i / arms * TAU, 140, { k: 'spiral', r: 8, life: 3.5 }); // p2: gaps in the arms
        e.sa += 0.31; e.atk = 0.2;
      }
      if (e.st <= 0) { e.mode = 'idle'; e.st = p2 ? 0.6 : 1; }
      break;
    case 'dash':
      if (!e.tele && !e.dashT) { e.la = Math.atan2(dy, dx); setTele(e, 'line', p2 ? 0.55 : 0.85, { a: e.la, len: 560, w: e.r * 1.6 }); }
      if (e.tele) { vx = vy = 0; if (e.tele.t >= e.tele.max) { e.tele = null; e.dashT = 0.6; addShake(run, 4, 0.2); } }
      else if (e.dashT > 0) {
        vx = Math.cos(e.la) * 700; vy = Math.sin(e.la) * 700;
        if (Math.random() < 0.5) burst(run, e.x, e.y - 40, 2, ['#c46aff', '#2a1a3a'], 60, 0.6);
        if ((e.dashT -= dt) <= 0) { e.dashT = 0; if (--e.dashes <= 0) { e.mode = 'idle'; e.st = p2 ? 0.5 : 1; if (p2) ring(run, e, 16, 150, 0, { gap: Math.atan2(dy, dx) + 0.7 }); } }
      }
      break;
    case 'summon':
      vx = vy = 0;
      if (!e.done) {
        e.done = true; e.atk = 0.6;
        const pl = run.player;
        for (let i = 0; i < (p2 ? 10 : 8); i++) {
          const a = i / (p2 ? 10 : 8) * TAU, type = p2 && i % 2 ? 'wolf' : 'moth';
          const m = spawnEnemy(run, type, { x: pl.x + Math.cos(a) * 330, y: pl.y + Math.sin(a) * 330, force: run.enemies.length < CAPS.enemies + 20 });
          if (m) burst(run, m.x, m.y - 10, 8, ['#c46aff', '#2a1a3a'], 120, 0.5);
        }
      }
      if (e.st <= 0) { e.mode = 'idle'; e.st = 0.8; }
      break;
    case 'ring':
      vx *= 0.4; vy *= 0.4;
      if (!e.tele && !e.done) setTele(e, 'ring', 0.6, { r: e.r * 1.8 });
      if (e.tele && e.tele.t >= e.tele.max) {
        e.tele = null; e.done = true;
        const gap = Math.atan2(dy, dx) + (Math.random() < 0.5 ? -1 : 1) * 0.7; // one shared lane beside the player's line: sidestep into it
        ring(run, e, 24, 170, e.ph, { life: 4, gap }); ring(run, e, 24, 120, e.ph + 0.13, { life: 4, gap });
        if (p2) ring(run, e, 24, 85, e.ph + 0.06, { life: 4, gap });
        addShake(run, 4, 0.2);
      }
      if (e.done && e.st <= 0) { e.mode = 'idle'; e.st = p2 ? 0.6 : 1; }
      break;
  }
  return [vx, vy];
}

function updateEnemies(run, dt) {
  const p = run.player, v = view(), far = 1.5 * Math.max(v.w, v.h);
  const kd = Math.exp(-12 * dt);
  for (const e of run.enemies) {
    if (e.hp <= 0) continue;
    e.flash -= dt; e.inv -= dt; e.atk -= dt; e.ph += dt;
    if (e.tele) e.tele.t += dt;
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    let vx, vy;
    if (e.swarm) {
      vx = e.swarm.vx; vy = e.swarm.vy;
      if ((e.swarm.life -= dt) <= 0) { e.hp = 0; e.noReward = true; continue; }
    } else if (run.over && !run.won) { vx = -dx / d * 30; vy = -dy / d * 30; }
    else [vx, vy] = enemyAI(run, e, dt, dx, dy, d);
    e.x += (vx + e.kvx) * dt; e.y += (vy + e.kvy) * dt;
    e.kvx *= kd; e.kvy *= kd;
    if (Math.abs(vx) > 5) e.face = vx > 0 ? 1 : -1;
    if (!run.over && d < e.r + PLAYER_R) damagePlayer(run, e.dmg);
    if (d > far && !e.swarm) {
      if (e.boss) { const a = Math.atan2(-dy, -dx); e.x = p.x + Math.cos(a) * far * 0.5; e.y = p.y + Math.sin(a) * far * 0.5; }
      else { const q = ringPos(run); e.x = q.x; e.y = q.y; e.tele = null; e.mode = 'chase'; }
    }
  }
}
function separate(run) {
  const p = run.player, v = view(), hw = v.w / 2 + 60, hh = v.h / 2 + 60;
  for (const e of run.enemies) {
    if (e.hp <= 0 || e.boss || Math.abs(e.x - p.x) > hw || Math.abs(e.y - p.y) > hh) continue;
    for (const o of queryCircle(e.x, e.y, e.r)) {
      if (o === e) continue;
      const dx = e.x - o.x, dy = e.y - o.y, d2 = dx * dx + dy * dy, R = e.r + o.r;
      if (d2 >= R * R || d2 < 0.01) continue;
      const d = Math.sqrt(d2), push = (R - d) * 0.5 * Math.min(1, o.mass / e.mass) / d;
      e.x += dx * push; e.y += dy * push;
    }
  }
}

// ---------------------------------------------------------------- shots
function updateShots(run, dt) {
  const shots = run.shots;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i], fn = SHOT_FN[s.kind];
    s.life -= dt;
    if (fn && fn.update) fn.update(run, s, dt);
    else { s.x += (s.vx || 0) * dt; s.y += (s.vy || 0) * dt; }
    if (s.r > 0 && !s.dead && s.life > 0 && !(s.delay > 0)) collide(run, s, fn);
    if (s.dead || s.life <= 0) { if (fn && fn.end) fn.end(run, s); shots[i] = shots[shots.length - 1]; shots.pop(); }
  }
}
function collide(run, s, fn) {
  for (const e of queryCircle(s.x, s.y, s.r)) {
    const until = s.hit.get(e);
    if (until !== undefined && (s.rehit <= 0 || run.time < until)) continue;
    s.hit.set(e, run.time + s.rehit);
    hurt(run, e, s.dmg, s.src, s.vx || e.x - s.x, s.vy || e.y - s.y, s.kb);
    if (fn && fn.hit) fn.hit(run, s, e);
    if (s.pierce-- <= 0) { s.dead = true; return; }
  }
}
function updateEshots(run, dt) {
  const p = run.player, a = run.eshots;
  for (let i = a.length - 1; i >= 0; i--) {
    const s = a[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    const R = s.r + PLAYER_R - 4;
    if (!run.over && (s.x - p.x) ** 2 + (s.y - p.y + 20) ** 2 < R * R) { damagePlayer(run, s.dmg); s.life = 0; }
    if (s.life <= 0) { a[i] = a[a.length - 1]; a.pop(); }
  }
}

// ---------------------------------------------------------------- main update
export function update(run, dt) {
  if (run.hitstop > 0) { run.hitstop -= dt; if (run.over) run.overT += dt; return; }
  if (run.slowmo > 0) { run.slowmo -= dt; dt *= 0.25; }
  if (run.over) { run.overT += dt; dt *= run.won ? 0.6 : 0.3; }
  const p = run.player, st = p.stats;

  if (!run.over) {
    run.time += dt;
    const m = input.move || { x: 0, y: 0 }, ml = Math.hypot(m.x, m.y);
    p.moving = ml > 0.1;
    if (p.moving) {
      const k = Math.min(1, ml) / ml;
      p.mx = m.x * k; p.my = m.y * k;
      p.x += p.mx * st.moveSpeed * dt; p.y += p.my * st.moveSpeed * dt;
      if (Math.abs(m.x) > 0.15) p.face = Math.sign(m.x);
    }
    p.inv -= dt; p.cast -= dt; p.hurtT -= dt;
    if (st.regen > 0 && p.hp < p.maxhp) { const h = Math.min(p.maxhp - p.hp, st.regen * dt); p.hp += h; run.stats.healed += h; }
    director(run, dt);
  }

  rebuildHash(run.enemies);
  if (!run.over) for (const w of run.weapons) { const fn = WEAPON_FN[w.id]; if (fn) fn.update(run, w, weaponStats(run, w), dt); }
  updateShots(run, dt);
  updateEnemies(run, dt);
  rebuildHash(run.enemies);
  separate(run);
  updateEshots(run, dt);

  // remove dead enemies (swap-remove)
  const en = run.enemies;
  for (let i = en.length - 1; i >= 0; i--) if (en[i].hp <= 0) { en[i] = en[en.length - 1]; en.pop(); }
  if (run.boss && run.boss.hp <= 0) run.boss = null;

  updateDrops(run, dt);
  updateFx(run, dt);
  setMusicIntensity(Math.min(1, en.length / 220 + (run.boss ? 0.3 : 0)));
}

function updateDrops(run, dt) {
  const p = run.player, mr = p.stats.magnetR, mr2 = mr * mr;
  let gems = 0;
  const dr = run.drops;
  for (let i = dr.length - 1; i >= 0; i--) {
    const g = dr[i];
    if (g.k === 'gem') gems++;
    if (g.vx) { g.x += g.vx * dt; g.y += g.vy * dt; g.vx *= 0.9; g.vy *= 0.9; if (Math.abs(g.vx) < 2) g.vx = g.vy = 0; }
    if (run.over) continue;
    const dx = p.x - g.x, dy = p.y - 16 - g.y, d2 = dx * dx + dy * dy;
    if (g.k !== 'chest' && (g.pull || d2 < mr2)) {
      g.sp = (g.sp || 120) + 1500 * dt;  // accelerating vacuum
      const d = Math.sqrt(d2) || 1, step = Math.min(d, g.sp * dt);
      g.x += dx / d * step; g.y += dy / d * step;
    }
    if (d2 < (g.k === 'chest' ? 40 : 24) ** 2) { pickup(run, g); dr[i] = dr[dr.length - 1]; dr.pop(); if (g.k === 'gem') gems--; }
  }
  run.gemCount = gems;
  if ((run.mergeT -= dt) <= 0) { run.mergeT = 0.5; if (gems > CAPS.gems) mergeGems(run); }
}

function updateFx(run, dt) {
  const ps = run.parts;
  for (let i = ps.length - 1; i >= 0; i--) {
    const q = ps[i];
    q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.g * dt; q.vx *= q.drag; q.vy *= q.drag;
    if ((q.life -= dt) <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); }
  }
  const tx = run.texts;
  for (let i = tx.length - 1; i >= 0; i--) { const q = tx[i]; q.y -= 38 * dt; q.x += q.vx * dt; if ((q.life -= dt) <= 0) { tx[i] = tx[tx.length - 1]; tx.pop(); } }
  const fx = run.fx;
  for (let i = fx.length - 1; i >= 0; i--) if ((fx[i].t += dt) >= fx[i].max) { fx[i] = fx[fx.length - 1]; fx.pop(); }
  if (run.banner && (run.banner.life -= dt) <= 0) run.banner = null;
  run.shake = Math.max(0, run.shake - run.shakeDecay * dt);
  run.hurtFlash -= dt; run.pulse -= dt;
}

// ---------------------------------------------------------------- level-up / chest options
const SLOT_OF = { weapon: 'weapons', passive: 'passives' };
function ownedLv(run, kind, id) { const o = run[SLOT_OF[kind]].find(x => x.id === id); return o ? o.lv : 0; }
function maxLvOf(kind, id) { return kind === 'weapon' ? WEAPONS[id].maxLv : PASSIVES[id].maxLv; }

function buildPool(run, exclude) {
  const pool = [];
  const consider = (kind, id, table) => {
    const key = kind + ':' + id;
    if (exclude && exclude.has(key) || run.banished.has(key)) return;
    const cur = ownedLv(run, kind, id);
    if (cur === 0) {
      if (run[SLOT_OF[kind]].length >= SLOTS) return;
      if (kind === 'weapon' && run.evolved.has(id)) return;
      pool.push({ kind, id, cur, w: kind === 'weapon' ? 2 : 1.6 });
    } else if (cur < table[id].maxLv) pool.push({ kind, id, cur, w: kind === 'weapon' ? 3.2 : 2.4 });
  };
  for (const id in WEAPONS) consider('weapon', id, WEAPONS);
  for (const id in PASSIVES) consider('passive', id, PASSIVES);
  return pool;
}
function rollRarity(run, boost = 0) {
  const L = run.player.stats.luck, c = RARITY.chance, r = Math.random();
  if (r < c.legend * L * (1 + boost)) return 'legend';
  if (r < (c.legend + c.epic) * L * (1 + boost)) return 'epic';
  if (r < (c.legend + c.epic + c.rare) * L * (1 + boost)) return 'rare';
  return 'common';
}
const RAR_BY_LEVELS = ['common', 'common', 'rare', 'epic', 'legend'];
function makeOption(run, c, boost) {
  const want = RARITY.levels[rollRarity(run, boost)];
  const lv = Math.min(maxLvOf(c.kind, c.id), c.cur + want);
  return { kind: c.kind, id: c.id, lv, rarity: RAR_BY_LEVELS[lv - c.cur] || 'legend' };
}
function pickWeighted(pool) {
  let total = 0; for (const c of pool) total += c.w;
  let r = Math.random() * total;
  for (let i = 0; i < pool.length; i++) if ((r -= pool[i].w) <= 0) return pool.splice(i, 1)[0];
  return pool.pop();
}
const fillerOpts = () => [
  { kind: 'gold', id: 'gold', lv: 0, rarity: 'common', amount: 25 },
  { kind: 'heal', id: 'heal', lv: 0, rarity: 'common', amount: 0.3 },
];
export function levelupOptions(run, boost = 0) {
  const pool = buildPool(run), out = [];
  while (out.length < run.choices && pool.length) out.push(makeOption(run, pickWeighted(pool), boost));
  for (const f of fillerOpts()) if (out.length < 3) out.push(f);
  run.lastOptions = out;
  return out;
}
export function rerollOptions(run) {
  if (run.rerolls <= 0) return null;
  run.rerolls--;
  return levelupOptions(run);
}
export function banishOption(run, opt) {
  if (run.banishes <= 0 || !opt || !SLOT_OF[opt.kind]) return null;
  run.banishes--;
  run.banished.add(opt.kind + ':' + opt.id);
  const cur = run.lastOptions || [opt];
  const ex = new Set(cur.map(o => o.kind + ':' + o.id));
  const pool = buildPool(run, ex).filter(c => !(c.cur === 0 && run.banished.has(c.kind + ':' + c.id)));
  const rep = pool.length ? makeOption(run, pickWeighted(pool)) : fillerOpts()[0];
  const out = cur.map(o => (o === opt || (o.kind === opt.kind && o.id === opt.id)) ? rep : o);
  run.lastOptions = out;
  return out;
}

export function applyOption(run, opt) {
  if (!opt) return;
  const p = run.player;
  if (opt.kind === 'weapon') {
    const w = run.weapons.find(x => x.id === opt.id);
    if (w) w.lv = Math.max(w.lv, opt.lv);
    else if (run.weapons.length < SLOTS) addWeapon(run, opt.id, opt.lv);
    else run.gold += 25;
  } else if (opt.kind === 'passive') {
    const q = run.passives.find(x => x.id === opt.id);
    if (q) q.lv = Math.max(q.lv, opt.lv);
    else if (run.passives.length < SLOTS) run.passives.push({ id: opt.id, lv: opt.lv });
    else run.gold += 25;
    calcStats(run);
  } else if (opt.kind === 'evolve') evolve(run, opt.id);
  else if (opt.kind === 'gold') run.gold += opt.amount || 25;
  else if (opt.kind === 'heal') heal(run, p.maxhp * (opt.amount || 0.3));
}

function evolutionReady(run) {
  for (const w of run.weapons) {
    const def = WEAPONS[w.id];
    if (def && def.evolvesTo && w.lv >= def.maxLv && run.passives.some(q => q.id === def.evolveWith)) return def.evolvesTo;
  }
  return null;
}
function evolve(run, evoId) {
  const from = EVOLUTIONS[evoId].from, w = run.weapons.find(x => x.id === from);
  if (!w) return;
  for (const k in w) delete w[k];
  Object.assign(w, { id: evoId, lv: 1, cd: 0.2, t: 0, evo: true });
  run.evolved.add(from);
  run.stats.dmgBy[evoId] = (run.stats.dmgBy[evoId] || 0) + (run.stats.dmgBy[from] || 0);
  delete run.stats.dmgBy[from];
  run.hitstop = 0.08;
  addShake(run, 7, 0.4);
  addFx(run, 'ring', run.player.x, run.player.y - 20, { max: 0.9, r: 420, c: EVOLUTIONS[evoId].color });
  burst(run, run.player.x, run.player.y - 20, 60, [EVOLUTIONS[evoId].color, '#fff', '#ffb43a'], 320, 1, { add: true });
  sfx('evolve'); tip('evolve');
}

/** Opens the next pending chest. Items are APPLIED here; the UI only presents them. */
export function openChest(run) {
  const c = run.pending.chests.shift() || { boss: false };
  const L = run.player.stats.luck, items = [];
  const evo = evolutionReady(run);
  if (evo) { const o = { kind: 'evolve', id: evo, lv: 1, rarity: 'legend', from: EVOLUTIONS[evo].from }; items.push(o); applyOption(run, o); }
  const r = Math.random();
  let n = c.boss ? (r < 0.2 * L ? 5 : 3) : (r < 0.05 * L ? 5 : r < 0.25 * L ? 3 : 1);
  if (evo) n = Math.max(1, n - 2);
  for (let i = 0; i < n; i++) {
    const pool = buildPool(run).filter(x => x.cur > 0);   // chests favour what you already have
    const src = pool.length ? pool : buildPool(run);
    const o = src.length ? makeOption(run, pickWeighted(src), 1) : fillerOpts()[i % 2];
    items.push(o); applyOption(run, o);
  }
  const gold = Math.round((c.boss ? 60 : 20) * rand(0.8, 1.3) * run.player.stats.greed);
  run.gold += gold;
  return { items, gold, boss: !!c.boss };
}

/** Banks gold & records stats. Safe to call twice (second call returns the cached result). */
export function endRun(run) {
  if (run.ended) return run.results;
  run.ended = true;
  const s = G.save;
  const time = Math.floor(run.time);
  const newBest = { time: false, kills: false, level: false };
  if (s) {
    s.gold = (s.gold || 0) + run.gold;
    s.runs = (s.runs || 0) + 1;
    if (run.won) s.wins = (s.wins || 0) + 1;
    s.totalKills = (s.totalKills || 0) + run.kills;
    s.best = s.best || { time: 0, kills: 0, level: 0 };
    for (const [k, v] of [['time', time], ['kills', run.kills], ['level', run.level]]) {
      if (v > (s.best[k] || 0)) { s.best[k] = v; newBest[k] = true; }
    }
    try { saveMod.save(); } catch (err) { console.warn('save failed', err); }
  }
  music(null);
  run.results = {
    won: run.won, time, kills: run.kills, level: run.level, gold: run.gold, hero: run.hero, newBest,
    weapons: run.weapons.map(w => ({ id: w.id, lv: w.lv, evo: !!w.evo, icon: (WEAPONS[w.id] || EVOLUTIONS[w.id]).icon })),
    passives: run.passives.map(q => ({ id: q.id, lv: q.lv, icon: PASSIVES[q.id].icon })),
    dmgBy: { ...run.stats.dmgBy }, taken: Math.round(run.stats.taken), healed: Math.round(run.stats.healed),
  };
  return run.results;
}
