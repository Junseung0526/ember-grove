// Menu scenes: title, heroes, shop, settings, pause.
import { G } from '../state.js';
import { setScene } from '../main.js';
import { newRun, endRun } from '../game/world.js';
import { HEROES, SHOP } from '../game/content.js';
import { img, frames, tinted } from '../engine/assets.js';
import { sfx, music, setVolumes } from '../engine/audio.js';
import { input } from '../engine/input.js';
import { save, resetSave } from '../engine/save.js';
import { t, setLang, lang } from '../engine/i18n.js';
import {
  C, S, clamp, easeOut, easeBack, panel, text, textBlock, measure, icon, iconFrame, itemInfo, fmtStat, fmtTime, fmtNum,
  Nav, button, slider, toggle, rowBg, keyHints, modal, go, backdrop, header, goldChip, safe, portrait, dim, diamond, tri, focusRing, } from './widgets.js';

let dt = 0;
const fsOK = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
export function toggleFullscreen() {
  try {
    if (isFs()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    else { const el = document.documentElement; const p = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el); p?.catch?.(() => {}); }
  } catch (e) { /* not allowed here */ }
  if (G.save) { G.save.settings.fullscreen = !isFs(); save(); }
}
const btnH = () => Math.max(44, S(44));
const backHint = () => [['Esc', 'B', t('ui.back')]];

// ======================= title =======================
export const title = {
  nav: new Nav(), t: 0,
  enter() { this.t = 0; music('title'); },
  items() {
    const ids = ['start', 'shop', 'settings', ...(fsOK() ? ['fullscreen'] : [])];
    const L = this.layout(), w = Math.min(S(260), G.W - S(64)), h = btnH(), gap = S(10);
    return ids.map((id, i) => ({ id, x: G.W / 2 - w / 2, y: L.menuY + i * (h + gap), w, h, act: () => this.act(id) }));
  },
  layout() {
    const lw = Math.min(G.W * (portrait() ? 0.86 : 0.5), S(460)), logo = img('logo'), lh = logo ? lw * logo.height / logo.width : S(100);
    const n = fsOK() ? 4 : 3, menuH = n * (btnH() + S(10)) + S(14);
    const top = safe().t + S(10), avail = G.H - top - safe().b - S(60);
    const ly = top + Math.max(0, (avail - lh - menuH - S(16)) * 0.4);
    return { lw, lh, ly, menuY: ly + lh + S(30) };
  },
  act(id) {
    if (id === 'start') go('heroes');
    else if (id === 'shop') go('shop');
    else if (id === 'settings') go('settings');
    else toggleFullscreen();
  },
  update(d) { this.t += d; this.nav.update(this.items(), d, this.t < 0.3); },
  draw(ctx) {
    backdrop(ctx, dt);
    const L = this.layout(), k = easeOut(this.t / 0.9), logo = img('logo'), s = safe();
    if (logo) {
      const y = L.ly + Math.sin(G.t * 1.6) * S(5) - (1 - k) * S(30);
      ctx.save(); ctx.globalAlpha = k;
      ctx.shadowColor = 'rgba(255,150,40,0.55)'; ctx.shadowBlur = S(30) * (0.8 + 0.2 * Math.sin(G.t * 2));
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(logo, G.W / 2 - L.lw / 2, y, L.lw, L.lh);
      ctx.restore();
    } else text(ctx, 'Ember Grove', G.W / 2, L.ly + L.lh / 2, { size: 44, bold: true, align: 'center', color: C.ember });
    text(ctx, t('ui.tagline'), G.W / 2, L.ly + L.lh + S(10), { size: 12, align: 'center', color: '#f3e0c0', alpha: k * 0.95 });
    const its = this.items();
    const labels = { start: t('ui.start'), shop: t('ui.shop'), settings: t('ui.settings'), fullscreen: isFs() ? t('ui.windowed') : t('ui.fullscreen') };
    its.forEach((it, i) => {
      const a = easeBack((this.t - 0.25 - i * 0.07) / 0.4);
      ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.translate(0, (1 - a) * S(20));
      button(ctx, this.nav, { ...it, y: it.y + S(6) }, labels[it.id], { col: it.id === 'start' ? C.ember : C.ember });
      ctx.restore();
    });
    goldChip(ctx, G.W - s.r - S(14), s.t + S(26), G.save?.gold || 0, 'right');
    const b = G.save?.best || {};
    if (b.time || b.kills) {
      const str = `${t('ui.best')}  ${fmtTime(b.time)}  ·  ${t('ui.res.kills')} ${fmtNum(b.kills)}  ·  Lv ${b.level || 1}`;
      const w = measure(ctx, str, 11) + S(28), y = s.t + S(26);
      panel(ctx, s.l + S(14), y - S(15), w, S(30), { studs: false, border: '#5a4680' });
      text(ctx, str, s.l + S(28), y, { size: 11, color: '#e8d8ff' });
    }
    text(ctx, 'v1.0', G.W - s.r - S(12), G.H - s.b - S(12), { size: 11, align: 'right', color: C.muted });
    keyHints(ctx, G.W / 2, G.H - s.b - S(20), [['↑↓', '✚', t('ui.move')], ['Enter', 'A', t('ui.select')]]);
  },
};

// ======================= heroes =======================
const heroIds = () => Object.keys(HEROES || {});
const unlocked = id => !HEROES[id]?.unlock || !!G.save?.heroes?.[id];
export const heroes = {
  nav: new Nav(), t: 0, shake: {}, flash: {},
  enter() { this.t = 0; music('title'); this.nav.setFocus(G.hero && HEROES[G.hero] ? G.hero : heroIds()[0]); },
  layout() {
    const s = safe(), ids = heroIds(), por = portrait(), cols = por ? 2 : Math.min(4, ids.length), rows = Math.ceil(ids.length / cols);
    const top = s.t + S(70), bottom = G.H - s.b - btnH() - S(36), gap = S(14);
    const cw = Math.min(S(230), (G.W - s.l - s.r - S(32) - gap * (cols - 1)) / cols);
    const ch = Math.min(S(350), (bottom - top - gap * (rows - 1)) / rows);
    const tw = cols * cw + (cols - 1) * gap, th = rows * ch + (rows - 1) * gap, x0 = (G.W - tw) / 2, y0 = top + (bottom - top - th) / 2;
    const cards = ids.map((id, i) => ({ id, x: x0 + (i % cols) * (cw + gap), y: y0 + Math.floor(i / cols) * (ch + gap), w: cw, h: ch, twoTap: true, act: () => this.pick(id) }));
    const bw = Math.min(S(200), (G.W - S(48)) / 2), by = G.H - s.b - btnH() - S(16);
    return [...cards,
      { id: 'back', x: G.W / 2 - bw - S(8), y: by, w: bw, h: btnH(), act: () => go('title') },
      { id: 'go', x: G.W / 2 + S(8), y: by, w: bw, h: btnH(), act: () => this.pick(G.hero) }];
  },
  pick(id) {
    const h = HEROES[id]; if (!h) return;
    if (!unlocked(id)) {
      const cost = h.unlock.gold || 0;
      if ((G.save.gold || 0) >= cost) {
        G.save.gold -= cost; G.save.heroes[id] = true; save();
        this.flash[id] = 1; G.hero = id; sfx('levelup');
      } else { this.shake[id] = 1; sfx('hurt'); }
      return;
    }
    G.hero = id;
    G.run = newRun(id);
    go('play');
  },
  update(d) {
    this.t += d;
    const its = this.layout();
    this.nav.update(its, d, this.t < 0.25);
    const f = this.nav.fid;
    if (HEROES[f] && unlocked(f)) G.hero = f;
    for (const k in this.shake) this.shake[k] = Math.max(0, this.shake[k] - d * 2.5);
    for (const k in this.flash) this.flash[k] = Math.max(0, this.flash[k] - d * 1.5);
    if (input.pressed('back') && this.t > 0.25) { sfx('click'); go('title'); }
  },
  draw(ctx) {
    backdrop(ctx, dt, { dark: 0.45 });
    header(ctx, t('ui.heroes.title'));
    const its = this.layout();
    its.forEach((it, i) => {
      if (!HEROES[it.id]) return;
      const a = easeBack((this.t - i * 0.06) / 0.45);
      ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.translate(0, (1 - a) * S(40));
      this.card(ctx, it);
      ctx.restore();
    });
    const sel = HEROES[G.hero] && unlocked(G.hero);
    button(ctx, this.nav, its.find(i => i.id === 'back'), t('ui.back'));
    button(ctx, this.nav, its.find(i => i.id === 'go'), t('ui.heroes.start'), { disabled: !sel, sub: sel ? t(`hero.${G.hero}.name`) : null, subCol: C.gold, size: sel ? 14 : 16 });
    keyHints(ctx, G.W / 2, G.H - safe().b - btnH() - S(30), [['←→', '✚', t('ui.move')], ['Enter', 'A', t('ui.heroes.start')], ...backHint()]);
  },
  card(ctx, it) {
    const id = it.id, h = HEROES[id], open = unlocked(id), f = this.nav.is(id), chosen = G.hero === id && open;
    const sh = (this.shake[id] || 0) * Math.sin(G.t * 60) * S(6);
    const x = it.x + sh, y = it.y - (f ? S(4) : 0), w = it.w, hh = it.h;
    panel(ctx, x, y, w, hh, { border: f ? C.ember : chosen ? '#c98a2e' : C.border, glow: f ? 'rgba(255,180,58,0.6)' : null, fillTop: open ? '#2c1d48' : '#1a1428', fill: open ? '#1b1430' : '#120e1c' });
    // portrait stage
    const stageH = Math.min(hh * 0.42, w * 0.9), cx = x + w / 2, base = y + S(12) + stageH;
    const g = ctx.createRadialGradient(cx, base - stageH * 0.35, 2, cx, base - stageH * 0.35, stageH * 0.7);
    g.addColorStop(0, open ? (h.light || '#ffa050') + '55' : 'rgba(80,60,120,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x + S(6), y + S(6), w - S(12), stageH + S(10));
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(cx, base, w * 0.22, S(5), 0, 0, Math.PI * 2); ctx.fill();
    const spr = heroSprite(h, f), sz = stageH * 0.86;
    if (spr) {
      const k = sz / Math.max(spr.width, spr.height), bob = f ? Math.abs(Math.sin(G.t * 6)) * S(3) : Math.sin(G.t * 2 + it.x) * S(1.5);
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      if (!open) ctx.globalAlpha *= 0.55;
      ctx.drawImage(spr, cx - spr.width * k / 2, base - spr.height * k - bob, spr.width * k, spr.height * k);
      if (!open) { ctx.globalCompositeOperation = 'source-atop'; }
      ctx.restore();
    }
    if (this.flash[id]) { ctx.fillStyle = `rgba(255,230,160,${this.flash[id] * 0.6})`; ctx.fillRect(x, y, w, hh); }
    // text
    let ty = base + S(16);
    text(ctx, t(`hero.${id}.name`), cx, ty, { size: 16, bold: true, align: 'center', color: open ? C.gold : C.muted, maxW: w - S(16) });
    ty += S(14);
    const rest = y + hh - ty - S(40);
    const dh = textBlock(ctx, t(`hero.${id}.desc`), cx, ty, w - S(20), { size: 11, align: 'center', color: '#d8cbef', maxLines: rest > S(90) ? 3 : 2 });
    ty += dh + S(6);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(Math.round(x + S(12)), Math.round(ty), Math.round(w - S(24)), 1);
    ty += S(14);
    const wi = itemInfo('weapon', h.weapon);
    if (ty < y + hh - S(36)) {
      iconFrame(ctx, wi.icon, x + S(12), ty - S(11), S(22), 'common');
      text(ctx, wi.name, x + S(40), ty, { size: 11, color: C.text, maxW: w - S(52) });
      ty += S(20);
    }
    for (const [k, v] of Object.entries(h.bonus || {})) {
      if (ty > y + hh - S(34)) break;
      diamond(ctx, x + S(22), ty, S(3), C.heal);
      text(ctx, fmtStat(k, v), x + S(32), ty, { size: 11, color: C.heal, maxW: w - S(42) });
      ty += S(16);
    }
    // footer
    const fy = y + hh - S(18);
    if (!open) {
      const cost = h.unlock?.gold || 0, can = (G.save?.gold || 0) >= cost;
      ctx.fillStyle = 'rgba(10,6,18,0.7)'; ctx.fillRect(Math.round(x + S(8)), Math.round(fy - S(13)), Math.round(w - S(16)), Math.round(S(26)));
      lockGlyph(ctx, x + S(22), fy, S(1));
      icon(ctx, 'coin', cx - S(4), fy, S(16));
      text(ctx, fmtNum(cost), cx + S(8), fy, { size: 13, bold: true, color: can ? C.gold : C.danger });
      text(ctx, t('ui.heroes.locked'), x + w - S(12), fy, { size: 11, align: 'right', color: C.muted });
    } else if (chosen) {
      text(ctx, t('ui.heroes.chosen'), cx, fy, { size: 11, align: 'center', bold: true, color: C.ember });
    }
    if (f) focusRing(ctx, x, y, w, hh);
  },
};
function heroSprite(h, moving) {
  if (img(h.sprite)) { const fr = frames(h.anim?.walk); return moving && fr ? fr[Math.floor(G.t * 8) % fr.length] : img(h.sprite); }
  if (h.tint) return tinted('player', h.tint) || img('player');
  const fr = frames('player_walk');
  return moving && fr ? fr[Math.floor(G.t * 8) % fr.length] : img('player');
}
function lockGlyph(ctx, x, y, k) {
  const u = Math.max(1, Math.round(S(2)));
  ctx.fillStyle = C.ink; ctx.fillRect(Math.round(x - u * 4) - 1, Math.round(y - u) - 1, u * 8 + 2, u * 6 + 2);
  ctx.fillStyle = C.muted; ctx.fillRect(Math.round(x - u * 4), Math.round(y - u), u * 8, u * 6);
  ctx.strokeStyle = C.muted; ctx.lineWidth = u; ctx.beginPath(); ctx.arc(Math.round(x), Math.round(y - u), u * 2.5, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = C.ink; ctx.fillRect(Math.round(x - u / 2), Math.round(y + u), u, u * 2);
}

// ======================= shop =======================
const shopIds = () => Object.keys(SHOP || {});
const shopLv = id => G.save?.shop?.[id] || 0;
function refundTotal() {
  let s = 0;
  for (const id of shopIds()) for (let i = 0; i < shopLv(id); i++) s += SHOP[id].cost[i] || 0;
  return s;
}
export const shop = {
  nav: new Nav(), t: 0, shake: {}, flash: {},
  enter() { this.t = 0; music('title'); this.nav.setFocus(shopIds()[0]); },
  layout() {
    const s = safe(), ids = shopIds(), por = portrait(), wide = G.H < S(560) && G.W > G.H * 1.6;
    const cols = por ? 2 : wide ? 6 : 4, rows = Math.ceil(ids.length / cols), gap = S(10);
    const detailH = S(70), by = G.H - s.b - btnH() - S(16);
    const top = s.t + S(70), bottom = by - detailH - S(20);
    const tw = Math.min(S(220) * cols + gap * (cols - 1), G.W - s.l - s.r - S(32));
    const cw = (tw - gap * (cols - 1)) / cols, ch = Math.min(S(92), (bottom - top - gap * (rows - 1)) / rows);
    const x0 = (G.W - tw) / 2, y0 = top + Math.max(0, (bottom - top - rows * ch - (rows - 1) * gap) / 2);
    const tiles = ids.map((id, i) => ({ id, x: x0 + (i % cols) * (cw + gap), y: y0 + Math.floor(i / cols) * (ch + gap), w: cw, h: ch, twoTap: true, act: () => this.buy(id) }));
    const bw = Math.min(S(200), (G.W - S(48)) / 2);
    this.detail = { x: x0, y: y0 + rows * ch + (rows - 1) * gap + S(14), w: tw, h: detailH };
    return [...tiles,
      { id: 'back', x: G.W / 2 - bw - S(8), y: by, w: bw, h: btnH(), act: () => go('title') },
      { id: 'refund', x: G.W / 2 + S(8), y: by, w: bw, h: btnH(), act: () => this.refund() }];
  },
  buy(id) {
    const d = SHOP[id], lv = shopLv(id);
    if (lv >= d.maxLv) { this.shake[id] = 1; sfx('hurt'); return; }
    const cost = d.cost[lv];
    if ((G.save.gold || 0) < cost) { this.shake[id] = 1; sfx('hurt'); return; }
    G.save.gold -= cost; G.save.shop[id] = lv + 1; save();
    this.flash[id] = 1; sfx('levelup');
  },
  refund() {
    const total = refundTotal();
    if (!total) { sfx('hurt'); return; }
    modal.open(t('ui.shop.refundAsk', { gold: fmtNum(total) }), () => {
      G.save.gold += total; G.save.shop = {}; save(); sfx('pickup');
    }, true);
  },
  update(d) {
    this.t += d;
    this.nav.update(this.layout(), d, this.t < 0.25);
    for (const k in this.shake) this.shake[k] = Math.max(0, this.shake[k] - d * 2.5);
    for (const k in this.flash) this.flash[k] = Math.max(0, this.flash[k] - d * 2);
    if (input.pressed('back') && this.t > 0.25) { sfx('click'); go('title'); }
  },
  draw(ctx) {
    backdrop(ctx, dt, { dark: 0.5 });
    header(ctx, t('ui.shop.title'));
    const its = this.layout();
    its.forEach((it, i) => {
      if (!SHOP[it.id]) return;
      const a = easeBack((this.t - i * 0.03) / 0.35);
      ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.translate(0, (1 - a) * S(20));
      this.tile(ctx, it);
      ctx.restore();
    });
    const fid = this.nav.fid, D = this.detail;
    panel(ctx, D.x, D.y, D.w, D.h, { studs: false, border: '#5a4680', fillTop: '#1e1532', fill: '#150f24' });
    if (SHOP[fid]) {
      const d = SHOP[fid], lv = shopLv(fid);
      text(ctx, t(`shop.${fid}.name`), D.x + S(14), D.y + S(18), { size: 13, bold: true, color: C.gold });
      const cur = fmtStat(d.stat, d.per * lv), nxt = lv < d.maxLv ? fmtStat(d.stat, d.per * (lv + 1)) : t('ui.shop.max');
      text(ctx, `${lv ? cur : '—'}  ▸  ${nxt}`, D.x + D.w - S(14), D.y + S(18), { size: 11, align: 'right', color: C.heal });
      textBlock(ctx, t(`shop.${fid}.desc`), D.x + S(14), D.y + S(32), D.w - S(28), { size: 11, color: '#d8cbef', maxLines: 2 });
    } else if (fid === 'refund') {
      textBlock(ctx, t('ui.shop.refundHint', { gold: fmtNum(refundTotal()) }), D.x + S(14), D.y + S(14), D.w - S(28), { size: 11, color: '#d8cbef', maxLines: 3 });
    }
    button(ctx, this.nav, its.find(i => i.id === 'back'), t('ui.back'));
    button(ctx, this.nav, its.find(i => i.id === 'refund'), t('ui.shop.refund'), { col: C.danger, disabled: !refundTotal() });
  },
  tile(ctx, it) {
    const id = it.id, d = SHOP[id], lv = shopLv(id), max = lv >= d.maxLv, cost = max ? 0 : d.cost[lv], can = !max && (G.save?.gold || 0) >= cost;
    const f = this.nav.is(id), sh = (this.shake[id] || 0) * Math.sin(G.t * 60) * S(5), pr = this.nav.press(id) * S(2);
    const x = it.x + sh + pr, y = it.y + pr, w = it.w - pr * 2, h = it.h - pr * 2;
    panel(ctx, x, y, w, h, { studs: false, border: f ? C.ember : max ? '#c98a2e' : C.border, glow: f ? 'rgba(255,180,58,0.5)' : null, fillTop: f ? '#33214f' : C.panel2 });
    if (this.flash[id]) { ctx.fillStyle = `rgba(255,230,160,${this.flash[id] * 0.5})`; ctx.fillRect(x, y, w, h); }
    const is = Math.min(h - S(16), S(48));
    iconFrame(ctx, d.icon, x + S(8), y + (h - is) / 2, is, max ? 'legend' : lv ? 'rare' : 'common');
    const tx = x + is + S(16), tw = w - is - S(24);
    text(ctx, t(`shop.${id}.name`), tx, y + h * 0.27, { size: 12, bold: true, maxW: tw, color: f ? '#fff6e0' : C.text });
    // level pips
    const pw = Math.min(S(12), (tw - S(4)) / d.maxLv - S(3)), ph = S(6);
    for (let i = 0; i < d.maxLv; i++) {
      const px = Math.round(tx + i * (pw + S(3))), py = Math.round(y + h * 0.52 - ph / 2);
      ctx.fillStyle = C.ink; ctx.fillRect(px - 1, py - 1, Math.round(pw) + 2, Math.round(ph) + 2);
      ctx.fillStyle = i < lv ? C.ember : '#3e2f5c'; ctx.fillRect(px, py, Math.round(pw), Math.round(ph));
      if (i < lv) { ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(px, py, Math.round(pw), Math.max(1, Math.round(ph / 3))); }
    }
    const cy = y + h * 0.78;
    if (max) text(ctx, t('ui.shop.max'), tx, cy, { size: 11, bold: true, color: C.gold });
    else {
      icon(ctx, 'coin', tx + S(7), cy, S(14));
      text(ctx, fmtNum(cost), tx + S(18), cy, { size: 12, bold: true, color: can ? C.gold : C.danger });
      if (f) text(ctx, t('ui.shop.buy'), x + w - S(10), cy, { size: 11, align: 'right', color: can ? C.ember : C.muted });
    }
    if (f) focusRing(ctx, x, y, w, h);
  },
};

// ======================= settings =======================
export const settings = {
  nav: new Nav(), t: 0, from: 'title',
  enter(data, prev) { this.t = 0; if (prev && prev !== 'settings') this.from = prev === 'pause' ? 'pause' : 'title'; this.nav.setFocus('master'); },
  close() { save(); if (this.from === 'pause') setScene('pause'); else go('title'); },
  rows() {
    const st = G.save.settings, vol = () => setVolumes({ master: st.master, music: st.music, sfx: st.sfx });
    const sl = (id, after) => ({ id, kind: 'slider', label: t(`ui.set.${id}`), get: () => st[id],
      adj: dir => { st[id] = clamp(Math.round((st[id] + dir * 0.1) * 10) / 10, 0, 1); after?.(); sfx('hover'); },
      drag: v => { st[id] = Math.round(v * 20) / 20; after?.(); } });
    const tg = (id, key) => ({ id, kind: 'toggle', label: t(`ui.set.${id}`), get: () => !!st[key], adj: () => { st[key] = !st[key]; sfx('click'); save(); }, act: () => { st[key] = !st[key]; save(); } });
    const rows = [sl('master', vol), sl('music', vol), sl('sfx', vol), sl('shake'), tg('flash', 'flash'), tg('dmg', 'dmgNumbers'),
      { id: 'lang', kind: 'choice', label: t('ui.set.lang'), adj: () => this.switchLang(), act: () => this.switchLang() }];
    if (fsOK()) rows.push({ id: 'fullscreen', kind: 'fs', label: t('ui.set.fullscreen'), act: () => toggleFullscreen(), adj: () => { toggleFullscreen(); sfx('click'); } });
    if (this.from !== 'pause') rows.push({ id: 'reset', kind: 'button', label: t('ui.set.reset'), act: () => this.reset() });
    rows.push({ id: 'back', kind: 'button', label: t('ui.back'), act: () => this.close() });
    return rows;
  },
  switchLang() {
    const l = lang() === 'ko' ? 'en' : 'ko';
    setLang(l); G.save.settings.lang = l; save(); document.documentElement.lang = l;
  },
  reset() {
    modal.open(t('ui.set.resetAsk'), () => modal.open(t('save.reset.confirm'), () => {
      resetSave(); G.hero = 'keeper'; sfx('explode');
      const st = G.save.settings; setVolumes({ master: st.master, music: st.music, sfx: st.sfx });
    }, true), true);
  },
  layout() {
    const s = safe(), rows = this.rows(), rh = btnH(), gap = S(6), top = s.t + S(70), avail = G.H - top - s.b - S(30);
    const cols = rows.length * (rh + gap) > avail && G.W > G.H ? 2 : 1, per = Math.ceil(rows.length / cols);
    const w = Math.min(S(520), (G.W - s.l - s.r - S(64) - S(20) * (cols - 1)) / cols);
    const tw = cols * w + (cols - 1) * S(20), x0 = (G.W - tw) / 2;
    const y0 = top + Math.max(0, (avail - per * (rh + gap)) / 2);
    const pw = tw + S(28), ph = per * (rh + gap) + S(22);
    this.box = { x: x0 - S(14), y: y0 - S(14), w: pw, h: ph };
    return rows.map((r, i) => ({ ...r, x: x0 + Math.floor(i / per) * (w + S(20)), y: y0 + (i % per) * (rh + gap), w, h: rh }));
  },
  update(d) {
    this.t += d;
    this.nav.update(this.layout(), d, this.t < 0.2);
    if ((input.pressed('back') || (this.from === 'pause' && input.pressed('pause'))) && this.t > 0.2) { sfx('click'); this.close(); }
  },
  draw(ctx) {
    backdrop(ctx, dt, { dark: 0.6 });
    header(ctx, t('ui.settings'), false);
    const its = this.layout(), B = this.box, st = G.save.settings;
    panel(ctx, B.x, B.y, B.w, B.h, { fillTop: 'rgba(36,24,58,0.94)', fill: 'rgba(27,20,48,0.94)' });
    for (const it of its) {
      if (it.kind === 'slider') slider(ctx, this.nav, it, it.label, it.get());
      else if (it.kind === 'toggle') toggle(ctx, this.nav, it, it.label, it.get());
      else if (it.kind === 'fs') toggle(ctx, this.nav, it, it.label, isFs());
      else if (it.kind === 'choice') {
        const f = this.nav.is(it.id), cy = it.y + it.h / 2;
        rowBg(ctx, it, f);
        text(ctx, it.label, it.x + S(14), cy, { size: 12, color: f ? '#fff6e0' : C.text });
        const vx = it.x + it.w - S(70);
        text(ctx, t('lang.name'), vx, cy, { size: 12, align: 'center', bold: true, color: C.gold });
        tri(ctx, vx - S(52), cy, S(4), -1, f ? C.ember : C.muted); tri(ctx, vx + S(52), cy, S(4), 1, f ? C.ember : C.muted);
      } else {
        const danger = it.id === 'reset';
        button(ctx, this.nav, { ...it, x: it.x + S(4), w: it.w - S(8) }, it.label, { small: true, col: danger ? C.danger : C.ember });
      }
    }
    keyHints(ctx, G.W / 2, G.H - safe().b - S(14), [['↑↓', '✚', t('ui.move')], ['←→', '✚', t('ui.adjust')], ...backHint()]);
  },
};

// ======================= pause =======================
export const pause = {
  nav: new Nav(), t: 0,
  enter(data, prev) { this.t = 0; if (prev !== 'settings') this.nav.setFocus('resume'); sfx('click'); },
  layout() {
    const s = safe(), por = portrait(), bw = Math.min(S(240), G.W - S(48)), bh = btnH(), gap = S(10);
    const ids = ['resume', 'settings', 'restart', 'quit'], menuH = ids.length * (bh + gap) + S(60);
    const wr = Math.max(1, Math.ceil((G.run?.weapons?.length || 0) / 2)), buildW = Math.min(S(360), G.W - S(40)), buildH = S(114) + wr * S(30);
    let mx, my, bx, by;
    if (por) { mx = (G.W - bw) / 2; my = Math.max(s.t + S(90), (G.H - menuH - buildH - S(20)) / 2); bx = (G.W - buildW) / 2; by = my + menuH + S(10); }
    else { const tw = bw + S(30) + buildW; mx = (G.W - tw) / 2; my = (G.H - menuH) / 2; bx = mx + bw + S(30); by = (G.H - buildH) / 2; }
    this.build = { x: bx, y: by, w: buildW, h: buildH };
    this.menu = { x: mx - S(16), y: my - S(10), w: bw + S(32), h: menuH + S(10) };
    return ids.map((id, i) => ({ id, x: mx, y: my + S(54) + i * (bh + gap), w: bw, h: bh, act: () => this.act(id) }));
  },
  act(id) {
    if (id === 'resume') setScene('play');
    else if (id === 'settings') go('settings');
    else if (id === 'restart') modal.open(t('ui.pause.restartAsk'), () => { endRun(G.run); G.run = newRun(G.hero); go('play'); });
    else modal.open(t('ui.pause.quitAsk'), () => { endRun(G.run); G.run = null; go('title'); });
  },
  update(d) {
    this.t += d;
    this.nav.update(this.layout(), d, this.t < 0.15);
    if (this.t > 0.15 && (input.pressed('back') || input.pressed('pause'))) { sfx('click'); setScene('play'); }
  },
  draw(ctx) {
    dim(ctx, 0.62 * clamp(this.t / 0.15, 0, 1));
    const its = this.layout(), M = this.menu, k = easeBack(this.t / 0.3);
    ctx.save(); ctx.globalAlpha = clamp(this.t / 0.15, 0, 1); ctx.translate(0, (1 - k) * S(16));
    panel(ctx, M.x, M.y, M.w, M.h);
    text(ctx, t('ui.pause.title'), M.x + M.w / 2, M.y + S(32), { size: 22, bold: true, align: 'center', color: C.gold });
    const L = { resume: t('ui.pause.resume'), settings: t('ui.settings'), restart: t('ui.pause.restart'), quit: t('ui.pause.quit') };
    for (const it of its) button(ctx, this.nav, it, L[it.id], { col: it.id === 'quit' ? C.danger : C.ember });
    this.drawBuild(ctx);
    ctx.restore();
    keyHints(ctx, G.W / 2, G.H - safe().b - S(16), [['↑↓', '✚', t('ui.move')], ['Enter', 'A', t('ui.select')], ['Esc', 'B', t('ui.pause.resume')]]);
  },
  drawBuild(ctx) {
    const B = this.build, run = G.run; if (!run) return;
    panel(ctx, B.x, B.y, B.w, B.h, { studs: false, border: '#5a4680' });
    text(ctx, t('ui.pause.build'), B.x + S(14), B.y + S(18), { size: 13, bold: true, color: C.gold });
    text(ctx, `${fmtTime(run.time)} · ${t('ui.res.kills')} ${fmtNum(run.kills)} · Lv ${run.level}`, B.x + B.w - S(14), B.y + S(18), { size: 11, align: 'right', color: C.muted });
    const cols = 2, cw = (B.w - S(28)) / cols, rh = S(30);
    let y = B.y + S(42);
    text(ctx, t('ui.pause.weapons'), B.x + S(14), y, { size: 11, color: C.muted }); y += S(10);
    const ws = run.weapons || [];
    ws.forEach((w, i) => {
      const info = itemInfo('weapon', w.id), x = B.x + S(14) + (i % cols) * cw, yy = y + Math.floor(i / cols) * rh;
      iconFrame(ctx, info.icon, x, yy, S(26), info.evo ? 'legend' : 'common');
      text(ctx, info.name, x + S(32), yy + S(8), { size: 11, maxW: cw - S(40) });
      text(ctx, info.evo ? t('ui.lvup.evolved') : w.lv >= info.max ? 'MAX' : `Lv ${w.lv}`, x + S(32), yy + S(21), { size: 11, color: info.evo || w.lv >= info.max ? C.gold : C.muted });
    });
    if (!ws.length) text(ctx, '—', B.x + S(14), y + S(12), { size: 11, color: C.muted });
    y += Math.max(1, Math.ceil(ws.length / cols)) * rh + S(8);
    text(ctx, t('ui.pause.passives'), B.x + S(14), y, { size: 11, color: C.muted }); y += S(10);
    const ps = run.passives || [], ss = S(30);
    ps.forEach((p, i) => { const info = itemInfo('passive', p.id); iconFrame(ctx, info.icon, B.x + S(14) + i * (ss + S(6)), y, ss, 'rare', { lv: p.lv, max: p.lv >= info.max }); });
    if (!ps.length) text(ctx, '—', B.x + S(14), y + S(12), { size: 11, color: C.muted });
  },
};

export function setMenuDt(d) { dt = d; }
