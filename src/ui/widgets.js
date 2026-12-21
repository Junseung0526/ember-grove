// Shared canvas UI kit: palette, pixel panels, text, icons, focus navigation, sliders, modal, fades.
import { G } from '../state.js';
import { setScene } from '../main.js';
import { img } from '../engine/assets.js';
import { sfx } from '../engine/audio.js';
import { input } from '../engine/input.js';
import { t } from '../engine/i18n.js';
import { WEAPONS, EVOLUTIONS, PASSIVES } from '../game/content.js';

export const C = {
  bg: '#0b0a12', panel: '#1b1430', panel2: '#24183a', border: '#6a4a9a', ember: '#ffb43a', gold: '#ffd23a',
  text: '#f3e9ff', muted: '#998ab8', danger: '#ff5a5a', heal: '#5aff7a', xp: '#3ad6ff', ink: '#120a1a',
};
export const RARITY = { common: '#c8c8d8', rare: '#3ad6ff', epic: '#c46aff', legend: '#ffb43a' };

export const S = n => n * G.ui;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, k) => a + (b - a) * k;
export const easeOut = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
export const easeBack = k => { k = clamp(k, 0, 1); const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
export const approach = (cur, tgt, dt, rate = 10) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
export const has = key => t(key) !== key;
export const fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
export const fmtNum = n => Math.round(n || 0).toLocaleString('en-US');

// ---------- text ----------
export function font(ctx, size, bold) {
  ctx.font = `${bold ? 'bold ' : ''}${Math.round(Math.max(11, size) * G.ui)}px Galmuri`;
}
export function measure(ctx, s, size = 12, bold) { font(ctx, size, bold); return ctx.measureText(String(s)).width; }

// o: size, color, align, base, bold, alpha, outline(bool), maxW (shrinks font to fit)
export function text(ctx, s, x, y, o = {}) {
  s = String(s);
  let size = o.size || 12;
  font(ctx, size, o.bold);
  if (o.maxW) { const w = ctx.measureText(s).width; if (w > o.maxW) { size = Math.max(11, size * o.maxW / w); font(ctx, size, o.bold); } }
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.base || 'middle';
  const a = ctx.globalAlpha;
  if (o.alpha != null) ctx.globalAlpha = a * o.alpha;
  if (o.outline !== false) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, Math.round(size * G.ui / 4.5));
    ctx.strokeStyle = o.stroke || C.ink;
    ctx.strokeText(s, Math.round(x), Math.round(y));
  }
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = S(10); }
  ctx.fillStyle = o.color || C.text;
  ctx.fillText(s, Math.round(x), Math.round(y));
  ctx.shadowBlur = 0;
  ctx.globalAlpha = a;
}

// Word wrap that also breaks long CJK runs per character.
export function wrap(ctx, s, maxW, size = 12, bold) {
  font(ctx, size, bold);
  const out = [];
  for (const para of String(s).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const cand = line ? line + ' ' + word : word;
      if (ctx.measureText(cand).width <= maxW) { line = cand; continue; }
      if (line) out.push(line);
      line = '';
      for (const ch of word) {
        if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ''; }
        line += ch;
      }
    }
    out.push(line);
  }
  return out;
}
export function textBlock(ctx, s, x, y, maxW, o = {}) {
  const size = o.size || 12, lh = S(size) * (o.lh || 1.45), lines = wrap(ctx, s, maxW, size, o.bold);
  const max = o.maxLines || 99;
  lines.slice(0, max).forEach((l, i) => text(ctx, i === max - 1 && lines.length > max ? l + '…' : l, x, y + i * lh, { ...o, base: 'top' }));
  return Math.min(lines.length, max) * lh;
}

// ---------- shapes ----------
function chamfer(ctx, x, y, w, h, c) {
  ctx.beginPath();
  ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c);
  ctx.closePath();
}
const px2 = () => Math.max(2, Math.round(S(2)));

// Pixel-art panel: ink outline, coloured border, gradient fill, 2px bevel, ember corner studs.
export function panel(ctx, x, y, w, h, o = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const b = px2(), c = Math.max(3, Math.round(S(4)));
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = S(o.glowSize || 18); }
  chamfer(ctx, x - b, y - b, w + b * 2, h + b * 2, c + 1); ctx.fillStyle = C.ink; ctx.fill();
  ctx.shadowBlur = 0;
  chamfer(ctx, x, y, w, h, c); ctx.fillStyle = o.border || C.border; ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, o.fillTop || C.panel2); g.addColorStop(1, o.fill || C.panel);
  chamfer(ctx, x + b, y + b, w - b * 2, h - b * 2, c - 1); ctx.fillStyle = g; ctx.fill();
  // bevel
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.fillRect(x + b + c, y + b, w - 2 * (b + c), b); ctx.fillRect(x + b, y + b + c, b, h - 2 * (b + c));
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(x + b + c, y + h - b * 2, w - 2 * (b + c), b); ctx.fillRect(x + w - b * 2, y + b + c, b, h - 2 * (b + c));
  if (o.studs !== false && w > S(40) && h > S(28)) {
    const s = Math.max(2, Math.round(S(2.5))), col = o.stud || C.ember;
    for (const [sx, sy] of [[x + c + b, y + c + b], [x + w - c - b, y + c + b], [x + c + b, y + h - c - b], [x + w - c - b, y + h - c - b]]) {
      ctx.fillStyle = C.ink; ctx.fillRect(sx - s - 1, sy - s - 1, s * 2 + 2, s * 2 + 2);
      ctx.fillStyle = col; ctx.fillRect(sx - s, sy - s, s * 2, s * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(sx - s, sy - s, s, s);
    }
  }
  ctx.restore();
}

// Animated corner brackets around the focused element.
export function focusRing(ctx, x, y, w, h, col = C.ember) {
  const p = (Math.sin(G.t * 7) + 1) / 2, o = S(4 + p * 3), L = Math.max(S(8), Math.min(w, h) * 0.22), th = px2();
  ctx.save();
  ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = S(8);
  const X0 = Math.round(x - o), Y0 = Math.round(y - o), X1 = Math.round(x + w + o), Y1 = Math.round(y + h + o);
  for (const [cx, cy, dx, dy] of [[X0, Y0, 1, 1], [X1, Y0, -1, 1], [X0, Y1, 1, -1], [X1, Y1, -1, -1]]) {
    ctx.fillRect(dx > 0 ? cx : cx - L, dy > 0 ? cy : cy - th, L, th);
    ctx.fillRect(dx > 0 ? cx : cx - th, dy > 0 ? cy : cy - L, th, L);
  }
  ctx.restore();
}

export function bar(ctx, x, y, w, h, frac, col, o = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const b = Math.max(1, Math.round(S(1.5)));
  ctx.fillStyle = C.ink; ctx.fillRect(x - b, y - b, w + b * 2, h + b * 2);
  ctx.fillStyle = o.bg || '#2a1d40'; ctx.fillRect(x, y, w, h);
  if (o.trail != null && o.trail > frac) { ctx.fillStyle = o.trailCol || '#fff3d0'; ctx.fillRect(x, y, Math.round(w * clamp(o.trail, 0, 1)), h); }
  const fw = Math.round(w * clamp(frac, 0, 1));
  if (fw > 0) {
    ctx.fillStyle = col; ctx.fillRect(x, y, fw, h);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x, y, fw, Math.max(1, Math.round(h * 0.3)));
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, y + h - Math.max(1, Math.round(h * 0.22)), fw, Math.max(1, Math.round(h * 0.22)));
  }
  if (o.ticks) { ctx.fillStyle = 'rgba(18,10,26,0.55)'; for (let i = 1; i < o.ticks; i++) ctx.fillRect(x + Math.round(w * i / o.ticks), y, 1, h); }
}

export function diamond(ctx, x, y, r, col, outline = C.ink) {
  ctx.beginPath(); ctx.moveTo(x, y - r - 1.5); ctx.lineTo(x + r + 1.5, y); ctx.lineTo(x, y + r + 1.5); ctx.lineTo(x - r - 1.5, y); ctx.closePath();
  ctx.fillStyle = outline; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
  ctx.fillStyle = col; ctx.fill();
}
export function tri(ctx, x, y, r, dir, col) {
  ctx.beginPath();
  if (dir > 0) { ctx.moveTo(x - r * 0.6, y - r); ctx.lineTo(x + r * 0.7, y); ctx.lineTo(x - r * 0.6, y + r); }
  else { ctx.moveTo(x + r * 0.6, y - r); ctx.lineTo(x - r * 0.7, y); ctx.lineTo(x + r * 0.6, y + r); }
  ctx.closePath(); ctx.fillStyle = col; ctx.fill();
}
export function dim(ctx, a = 0.6) { ctx.fillStyle = `rgba(8,4,18,${a})`; ctx.fillRect(0, 0, G.W, G.H); }

// ---------- icons ----------
// Shown until dedicated art (see .dev/ASSETS_PENDING.txt) lands.
const ICON_FALLBACK = {
  w_swing: 'lamp', w_dart: 'fireball', w_orbit: 'up_orbit', w_lance: 'up_pierce', w_patch: 'up_damage', w_torch: 'fireball',
  w_wisp: 'wisp', e_halo: 'up_damage', e_swarm: 'up_orbit', e_moon: 'up_pierce', e_meteor: 'fireball',
  p_oil: 'up_damage', p_wick: 'up_rate', p_shade: 'up_multi', p_flint: 'up_rate', p_moth: 'up_speed', p_compass: 'up_magnet',
  p_moss: 'up_hp', p_acorn: 'up_heal', hero_firefly: 'player', hero_moon: 'player', hero_wood: 'player',
};
export const iconImg = name => (name && (img(name) || img(ICON_FALLBACK[name]))) || null;

export function icon(ctx, name, cx, cy, size, o = {}) {
  const im = iconImg(name);
  if (!im) { diamond(ctx, cx, cy, size * 0.3, o.col || C.ember); return; }
  const k = size / Math.max(im.width, im.height), w = im.width * k, h = im.height * k;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = S(10); }
  ctx.drawImage(im, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
}

// Square slot with rarity border; o: lv, empty, glow, max
export function iconFrame(ctx, name, x, y, size, rarity = 'common', o = {}) {
  x = Math.round(x); y = Math.round(y); size = Math.round(size);
  const col = RARITY[rarity] || rarity, b = px2();
  ctx.save();
  if (o.glow) { ctx.shadowColor = col; ctx.shadowBlur = S(12); }
  ctx.fillStyle = C.ink; ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
  ctx.shadowBlur = 0;
  ctx.fillStyle = o.empty ? '#2a2040' : col; ctx.fillRect(x, y, size, size);
  const g = ctx.createRadialGradient(x + size / 2, y + size * 0.4, 1, x + size / 2, y + size / 2, size * 0.7);
  g.addColorStop(0, o.empty ? '#1b1430' : '#3a2a58'); g.addColorStop(1, '#140e22');
  ctx.fillStyle = g; ctx.fillRect(x + b, y + b, size - b * 2, size - b * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + b, y + b, size - b * 2, b);
  ctx.restore();
  if (!o.empty && name) icon(ctx, name, x + size / 2, y + size / 2, size * 0.78);
  if (o.lv != null && !o.empty) {
    const s = Math.max(11, size / G.ui * 0.36);
    text(ctx, o.max ? 'M' : o.lv, x + size - S(2), y + size - S(1), { size: s, align: 'right', base: 'bottom', color: o.max ? C.gold : C.text, bold: true });
  }
}

// Content lookups so every screen names and draws items the same way.
export function itemInfo(kind, id) {
  if (kind === 'weapon' && !WEAPONS?.[id] && EVOLUTIONS?.[id]) kind = 'evolve';
  if (kind === 'weapon') { const d = WEAPONS?.[id] || {}; return { icon: d.icon || 'w_' + id, name: t(`weapon.${id}.name`), desc: t(`weapon.${id}.desc`), max: d.maxLv || 8 }; }
  if (kind === 'passive') { const d = PASSIVES?.[id] || {}; return { icon: d.icon || 'p_' + id, name: t(`passive.${id}.name`), desc: t(`passive.${id}.desc`), max: d.maxLv || 5 }; }
  if (kind === 'evolve') { const d = EVOLUTIONS?.[id] || {}; return { icon: d.icon || 'e_' + id, name: t(`evo.${id}.name`), desc: t(`evo.${id}.desc`), max: 1, evo: true }; }
  if (kind === 'gold') return { icon: 'coin', name: t('ui.opt.gold'), desc: t('ui.opt.goldDesc'), max: 1 };
  if (kind === 'heal') return { icon: 'heart', name: t('ui.opt.heal'), desc: t('ui.opt.healDesc'), max: 1 };
  return { icon: null, name: String(id), desc: '', max: 1 };
}
export const rarityName = r => t(`ui.rarity.${r || 'common'}`);

// "+8% damage" style formatting. mode 'weapon': perLv deltas (flat, area as %, cd/dur in seconds); 'mult': hero/passive/shop fractions.
const FLAT = new Set(['maxhp', 'armor', 'regen', 'revives', 'rerolls', 'banishes', 'choices', 'count', 'pierce']);
export function fmtStat(k, v, mode = 'mult') {
  const key = mode === 'weapon' && has(`ui.stat.w${k}`) ? `ui.stat.w${k}` : `ui.stat.${k}`, name = has(key) ? t(key) : k, sign = v > 0 ? '+' : '';
  const num = `${sign}${+(+v).toFixed(2)}`, pct = `${sign}${Math.round(v * 100)}%`;
  const val = mode === 'weapon' ? (k === 'area' ? pct : k === 'cd' || k === 'dur' ? num + t('ui.sec') : num) : FLAT.has(k) ? num : pct;
  return `${name} ${val}`;
}

// ---------- tooltip ----------
export function tooltip(ctx, x, y, title, body, col = C.text) {
  const w = Math.min(S(260), G.W - S(16)), pad = S(10);
  const lines = wrap(ctx, body || '', w - pad * 2, 11);
  const h = pad * 2 + S(16) + lines.length * S(16);
  x = clamp(x, S(8), G.W - w - S(8)); y = clamp(y, S(8), G.H - h - S(8));
  panel(ctx, x, y, w, h, { studs: false, border: col });
  text(ctx, title, x + pad, y + pad + S(7), { size: 12, color: col, bold: true });
  lines.forEach((l, i) => text(ctx, l, x + pad, y + pad + S(24) + i * S(16), { size: 11, color: C.muted }));
}

// ---------- safe area (CSS env() read through custom props set in index.html) ----------
let sa = { t: 0, r: 0, b: 0, l: 0 }, saAt = -9;
export function safe() {
  if (G.t - saAt > 1) {
    saAt = G.t;
    const cs = getComputedStyle(document.documentElement), v = n => parseFloat(cs.getPropertyValue(n)) || 0;
    sa = { t: v('--sat'), r: v('--sar'), b: v('--sab'), l: v('--sal') };
  }
  return sa;
}
export const portrait = () => G.H > G.W * 1.1;

// ---------- focus navigation (keyboard / gamepad / mouse / touch) ----------
// items: { id, x, y, w, h, act(), adj(dir), drag(frac), twoTap }
export class Nav {
  constructor() { this.items = []; this.fid = null; this.pid = null; this.pt = 0; this.lpx = null; this.lpy = null; this.drag = null; this.wasDown = false; }
  get focused() { return this.items.find(i => i.id === this.fid) || null; }
  is(id) { return this.fid === id; }
  press(id) { return this.pid === id ? this.pt : 0; }
  setFocus(id) { this.fid = id; }
  hit(x, y) { return this.items.find(i => x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h) || null; }
  update(items, dt, lock) {
    this.items = items;
    if (!items.some(i => i.id === this.fid)) this.fid = items[0]?.id ?? null;
    this.pt = Math.max(0, this.pt - dt / 0.16);
    const p = input.pointer || { x: -1, y: -1 };
    if (lock) { this.wasDown = p.down; this.lpx = p.x; this.lpy = p.y; return; }
    if (p.x !== this.lpx || p.y !== this.lpy) {
      if (!input.isTouch || p.down) {
        const h = this.hit(p.x, p.y);
        if (h && h.id !== this.fid && !(input.isTouch && h.twoTap)) { this.fid = h.id; sfx('hover'); }
      }
      this.lpx = p.x; this.lpy = p.y;
    }
    if (p.down && !this.wasDown) { const h = this.hit(p.x, p.y); if (h?.drag) { this.drag = h; this.fid = h.id; } }
    if (this.drag) {
      if (p.down) { const tr = sliderTrack(this.drag); this.drag.drag(clamp((p.x - tr.x) / tr.w, 0, 1)); }
      else this.drag = null;
    } else if (p.clicked) {
      const h = this.hit(p.x, p.y);
      if (h && !h.drag) {
        if (h.twoTap && input.isTouch && this.fid !== h.id) { this.fid = h.id; sfx('hover'); }
        else { this.fid = h.id; this.activate(h); }
      }
    }
    this.wasDown = p.down;
    for (const d of ['up', 'down', 'left', 'right']) {
      if (!input.pressed(d)) continue;
      const f = this.focused, horiz = d === 'left' || d === 'right';
      if (f?.adj && horiz) { f.adj(d === 'left' ? -1 : 1); continue; }
      const n = this.spatial(f, d);
      if (n && n.id !== this.fid) { this.fid = n.id; sfx('hover'); }
    }
    if (input.pressed('confirm')) { const f = this.focused; if (f) { if (f.adj && !f.act) f.adj(1); else this.activate(f); } }
  }
  activate(it) { this.pid = it.id; this.pt = 1; if (it.act) { sfx('click'); it.act(); } }
  spatial(f, d) {
    if (!f) return this.items[0];
    const cx = f.x + f.w / 2, cy = f.y + f.h / 2, vx = d === 'left' ? -1 : d === 'right' ? 1 : 0, vy = d === 'up' ? -1 : d === 'down' ? 1 : 0;
    let best = null, bs = 1e9;
    for (const it of this.items) {
      if (it === f) continue;
      const dx = it.x + it.w / 2 - cx, dy = it.y + it.h / 2 - cy, along = dx * vx + dy * vy, side = Math.abs(dx * vy) + Math.abs(dy * vx);
      if (along <= 1) continue;
      const s = along + side * 2.2;
      if (s < bs) { bs = s; best = it; }
    }
    if (best) return best;
    // wrap around: farthest item on the opposite side, closest on the cross axis
    for (const it of this.items) {
      if (it === f) continue;
      const dx = it.x + it.w / 2 - cx, dy = it.y + it.h / 2 - cy, along = -(dx * vx + dy * vy), side = Math.abs(dx * vy) + Math.abs(dy * vx);
      if (along <= 1) continue;
      const s = -along + side * 3;
      if (s < bs) { bs = s; best = it; }
    }
    return best;
  }
}

// Draw a menu button driven by a Nav. o: sub, col, icon, disabled, small
export function button(ctx, nav, it, label, o = {}) {
  const f = nav.is(it.id), pr = nav.press(it.id), lift = f ? -S(1) : 0, sq = pr * S(2);
  const x = it.x + sq, y = it.y + lift + sq, w = it.w - sq * 2, h = it.h - sq * 2;
  const col = o.col || C.ember;
  panel(ctx, x, y, w, h, {
    border: f ? col : o.disabled ? '#3a2d52' : C.border, glow: f ? col : null, glowSize: 14, studs: !o.small,
    fillTop: f ? '#3a2558' : C.panel2, fill: f ? '#25173c' : C.panel,
  });
  if (pr > 0) { ctx.fillStyle = `rgba(255,240,200,${pr * 0.35})`; ctx.fillRect(x, y, w, h); }
  const sz = o.size || (o.small ? 12 : 16);
  let tx = x + w / 2;
  if (o.icon) {
    const isz = Math.min(h * 0.62, S(28)), tw = measure(ctx, label, sz, true) + isz + S(6);
    icon(ctx, o.icon, x + w / 2 - tw / 2 + isz / 2, y + h / 2, isz);
    tx = x + w / 2 + (isz + S(6)) / 2;
  }
  const lc = o.disabled ? C.muted : f ? '#fff6e0' : C.text;
  text(ctx, label, tx, y + h / 2 - (o.sub ? S(6) : 0), { size: sz, align: 'center', bold: true, color: lc, maxW: w - S(16) });
  if (o.sub) text(ctx, o.sub, x + w / 2, y + h / 2 + S(10), { size: 11, align: 'center', color: o.subCol || C.muted, maxW: w - S(12) });
  if (f) {
    const a = S(5) + Math.sin(G.t * 8) * S(2);
    if (!o.small) { tri(ctx, x - a, y + h / 2, S(5), 1, col); tri(ctx, x + w + a, y + h / 2, S(5), -1, col); }
    else focusRing(ctx, x, y, w, h, col);
  }
}

export function slider(ctx, nav, it, label, v) {
  const f = nav.is(it.id), cy = it.y + it.h / 2;
  rowBg(ctx, it, f);
  text(ctx, label, it.x + S(14), cy, { size: 12, color: f ? '#fff6e0' : C.text });
  const { x: tx, w: tw } = sliderTrack(it), th = S(8);
  bar(ctx, tx, cy - th / 2, tw, th, v, f ? C.ember : '#c98a2e', { ticks: 10 });
  const kx = Math.round(tx + tw * v);
  diamond(ctx, kx, cy, S(f ? 9 : 7), f ? '#fff3c0' : C.ember);
  text(ctx, `${Math.round(v * 100)}%`, it.x + it.w - S(14), cy, { size: 12, align: 'right', color: f ? C.gold : C.muted });
  if (f) { tri(ctx, tx - S(12), cy, S(4), -1, C.ember); tri(ctx, tx + tw + S(12), cy, S(4), 1, C.ember); }
}
export function sliderTrack(it) { const w = Math.min(S(180), it.w * 0.42); return { x: it.x + it.w - w - S(64), w }; }
export function toggle(ctx, nav, it, label, on, onText = t('ui.on'), offText = t('ui.off')) {
  const f = nav.is(it.id), cy = it.y + it.h / 2;
  rowBg(ctx, it, f);
  text(ctx, label, it.x + S(14), cy, { size: 12, color: f ? '#fff6e0' : C.text });
  const w = S(84), h = S(24), x = it.x + it.w - w - S(14), y = cy - h / 2;
  panel(ctx, x, y, w, h, { studs: false, border: on ? C.ember : '#4a3a66', fill: on ? '#4a2a10' : '#1b1430', fillTop: on ? '#6a3c14' : '#24183a' });
  const kx = on ? x + w - h / 2 - S(2) : x + h / 2 + S(2);
  diamond(ctx, kx, cy, S(7), on ? '#fff3c0' : C.muted);
  text(ctx, on ? onText : offText, on ? x + S(10) : x + w - S(10), cy, { size: 11, align: on ? 'left' : 'right', color: on ? C.gold : C.muted, bold: true });
}
export function rowBg(ctx, it, f) {
  ctx.fillStyle = f ? 'rgba(255,180,58,0.12)' : 'rgba(255,255,255,0.03)';
  ctx.fillRect(Math.round(it.x), Math.round(it.y), Math.round(it.w), Math.round(it.h));
  if (f) { ctx.fillStyle = C.ember; ctx.fillRect(Math.round(it.x), Math.round(it.y), px2(), Math.round(it.h)); }
}

// Keyboard/pad hints, hidden on touch where they mean nothing.
export function keyHints(ctx, x, y, pairs, align = 'center') {
  if (input.lastDevice === 'touch' || (input.isTouch && input.lastDevice !== 'kb' && input.lastDevice !== 'pad')) return;
  const pad = input.lastDevice === 'pad';
  const parts = pairs.map(([kb, gp, label]) => [pad ? gp : kb, label]);
  const gap = S(14);
  const widths = parts.map(([k, l]) => measure(ctx, k, 11, true) + S(10) + S(6) + measure(ctx, l, 11));
  let total = widths.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  parts.forEach(([k, l], i) => {
    const kw = measure(ctx, k, 11, true) + S(10), kh = S(18);
    ctx.fillStyle = C.ink; ctx.fillRect(Math.round(cx) - 1, Math.round(y - kh / 2) - 1, Math.round(kw) + 2, Math.round(kh) + 2);
    ctx.fillStyle = '#3a2d52'; ctx.fillRect(Math.round(cx), Math.round(y - kh / 2), Math.round(kw), Math.round(kh));
    ctx.fillStyle = '#5a4680'; ctx.fillRect(Math.round(cx), Math.round(y - kh / 2), Math.round(kw), Math.max(1, Math.round(S(2))));
    text(ctx, k, cx + kw / 2, y, { size: 11, align: 'center', bold: true, outline: false });
    text(ctx, l, cx + kw + S(6), y, { size: 11, color: C.muted });
    cx += widths[i] + gap;
  });
}

// ---------- modal confirm ----------
export const modal = {
  active: false, nav: new Nav(), msg: '', yes: null, danger: false, t: 0,
  open(msg, yes, danger = false) { this.active = true; this.msg = msg; this.yes = yes; this.danger = danger; this.t = 0; this.nav.setFocus('no'); sfx('click'); },
  layout() {
    const w = Math.min(S(380), G.W - S(32)), h = S(104) + Math.max(44, S(40)) - S(40) + (this.th || S(20)), x = (G.W - w) / 2, y = (G.H - h) / 2, bw = (w - S(48)) / 2, bh = Math.max(44, S(40));
    return { x, y, w, h, items: [{ id: 'yes', x: x + S(16), y: y + h - bh - S(16), w: bw, h: bh, act: () => { this.active = false; this.yes?.(); } },
      { id: 'no', x: x + w - bw - S(16), y: y + h - bh - S(16), w: bw, h: bh, act: () => { this.active = false; } }] };
  },
  update(dt) {
    this.t += dt;
    this.nav.update(this.layout().items, dt, this.t < 0.15);
    if (this.t > 0.15 && input.pressed('back')) { this.active = false; sfx('click'); }
  },
  draw(ctx) {
    const L = this.layout(), k = easeBack(this.t / 0.25);
    dim(ctx, 0.6 * clamp(this.t / 0.15, 0, 1));
    ctx.save();
    ctx.translate(G.W / 2, G.H / 2); ctx.scale(k, k); ctx.translate(-G.W / 2, -G.H / 2);
    panel(ctx, L.x, L.y, L.w, L.h, { border: this.danger ? C.danger : C.ember, glow: this.danger ? C.danger : null });
    this.th = textBlock(ctx, this.msg, G.W / 2, L.y + S(24), L.w - S(40), { size: 12, align: 'center', maxLines: 4 });
    button(ctx, this.nav, L.items[0], t('ui.yes'), { small: true, col: this.danger ? C.danger : C.ember });
    button(ctx, this.nav, L.items[1], t('ui.no'), { small: true });
    ctx.restore();
  },
};

// ---------- scene fades ----------
export const fade = { a: 0, dir: 0, cb: null };
export function go(scene, data) {
  if (fade.dir === 1) return;
  fade.dir = 1; fade.cb = () => setScene(scene, data);
}
export function fadeIn() { fade.dir = -1; if (fade.a <= 0) fade.a = 0.6; }
export function updateFade(dt) {
  if (fade.dir === 1) { fade.a = Math.min(1, fade.a + dt / 0.18); if (fade.a >= 1) { fade.dir = 0; const cb = fade.cb; fade.cb = null; cb?.(); } }
  else if (fade.dir === -1) { fade.a = Math.max(0, fade.a - dt / 0.28); if (fade.a <= 0) fade.dir = 0; }
}
export function drawFade(ctx) { if (fade.a > 0) { ctx.fillStyle = `rgba(11,10,18,${fade.a})`; ctx.fillRect(0, 0, G.W, G.H); } }
export const fading = () => fade.dir === 1;

// ---------- shared menu backdrop: drifting forest + fireflies ----------
const flies = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), ph: Math.random() * 7, sp: 0.4 + Math.random() * 0.8, s: 0.6 + Math.random() * 1.4, hue: Math.random() < 0.8 ? 0 : 1 }));
export function backdrop(ctx, dt, o = {}) {
  const bg = img('titlebg');
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, G.W, G.H);
  const p = input.pointer || { x: G.W / 2, y: G.H / 2 };
  const px = ((p.x || G.W / 2) / G.W - 0.5), py = ((p.y || G.H / 2) / G.H - 0.5);
  if (bg) {
    const z = 1.08 + Math.sin(G.t * 0.07) * 0.04, s = Math.max(G.W / bg.width, G.H / bg.height) * z;
    const w = bg.width * s, h = bg.height * s;
    ctx.save(); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bg, (G.W - w) / 2 - px * S(18) + Math.sin(G.t * 0.05) * S(10), (G.H - h) / 2 - py * S(10), w, h);
    ctx.restore();
  }
  // vignette + darkening for legibility
  const g = ctx.createRadialGradient(G.W / 2, G.H * 0.45, Math.min(G.W, G.H) * 0.2, G.W / 2, G.H / 2, Math.max(G.W, G.H) * 0.75);
  g.addColorStop(0, `rgba(11,10,18,${o.dark ?? 0.15})`); g.addColorStop(1, `rgba(11,10,18,${Math.min(1, (o.dark ?? 0.15) + 0.6)})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, G.W, G.H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const f of flies) {
    f.ph += dt * f.sp; f.x += Math.cos(f.ph * 0.7) * dt * 0.012 + px * dt * -0.004; f.y -= dt * 0.008 * f.sp;
    if (f.y < -0.05) { f.y = 1.05; f.x = Math.random(); }
    f.x = (f.x + 1) % 1;
    const x = f.x * G.W - px * S(30) * f.s, y = f.y * G.H + Math.sin(f.ph) * S(8), a = 0.35 + 0.65 * Math.max(0, Math.sin(f.ph * 2.3)), r = S(2 + f.s * 4);
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
    const c = f.hue ? '160,255,190' : '255,200,90';
    gg.addColorStop(0, `rgba(${c},${a * 0.9})`); gg.addColorStop(0.25, `rgba(${c},${a * 0.35})`); gg.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = gg; ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
  }
  ctx.restore();
}

// Screen header: title on a ribbon plus a gold readout.
export function header(ctx, title, showGold = true) {
  const s = safe(), y = s.t + S(34);
  const w = Math.min(G.W - S(32), measure(ctx, title, 22, true) + S(80));
  panel(ctx, G.W / 2 - w / 2, y - S(20), w, S(40), { border: C.ember });
  text(ctx, title, G.W / 2, y, { size: 22, bold: true, align: 'center', color: C.gold, glow: 'rgba(255,180,58,0.5)' });
  if (showGold) goldChip(ctx, G.W - s.r - S(16), y, G.save?.gold || 0, 'right');
}
export function goldChip(ctx, x, y, v, align = 'left') {
  const str = fmtNum(v), w = measure(ctx, str, 14, true) + S(44), h = S(30), x0 = align === 'right' ? x - w : x;
  panel(ctx, x0, y - h / 2, w, h, { studs: false, border: '#8a6a2a' });
  icon(ctx, 'coin', x0 + S(16), y, S(20));
  text(ctx, str, x0 + S(30), y + S(1), { size: 14, bold: true, color: C.gold });
  return w;
}

// Small solid label chip (NEW, Lv 2 → 3, ...).
export function badge(ctx, s, cx, cy, col) {
  const tw = measure(ctx, s, 11, true) + S(14), h = S(18);
  ctx.fillStyle = C.ink; ctx.fillRect(Math.round(cx - tw / 2) - 1, Math.round(cy - h / 2) - 1, Math.round(tw) + 2, Math.round(h) + 2);
  ctx.fillStyle = col; ctx.fillRect(Math.round(cx - tw / 2), Math.round(cy - h / 2), Math.round(tw), Math.round(h));
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(Math.round(cx - tw / 2), Math.round(cy - h / 2), Math.round(tw), Math.max(1, Math.round(S(2))));
  text(ctx, s, cx, cy + S(0.5), { size: 11, bold: true, align: 'center', color: C.ink, outline: false });
}
