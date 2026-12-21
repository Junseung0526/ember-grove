// Level-up choice screen: light burst, staggered rarity cards, reroll / banish.
import { G } from '../state.js';
import { setScene } from '../main.js';
import { applyOption, rerollOptions, banishOption, levelupOptions } from '../game/world.js';
import { WEAPONS, PASSIVES, RARITY as RAR } from '../game/content.js';
import { sfx } from '../engine/audio.js';
import { input } from '../engine/input.js';
import { t } from '../engine/i18n.js';
import { tip } from './tips.js';
import {
  C, RARITY, S, clamp, easeBack, easeOut, panel, text, textBlock, iconFrame, icon, itemInfo, rarityName, fmtStat, Nav, button,
  focusRing, keyHints, safe, portrait, dim, diamond, badge,
} from './widgets.js';

let digit = 0, hotkey = '';
addEventListener('keydown', e => {
  const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
  if (m) digit = +m[1];
  if (e.code === 'KeyR') hotkey = 'reroll';
  if (e.code === 'KeyX') hotkey = 'banish';
});

// Current level of the item an option touches, and the level it leads to.
// applied: the option is already in the run (chests), so derive the old level from the rarity's level gain.
export function optLevels(run, o, applied) {
  if (o.kind !== 'weapon' && o.kind !== 'passive') return { cur: 0, next: 1 };
  const gain = RAR?.levels?.[o.rarity] || 1;
  if (applied) return { cur: Math.max(0, (o.lv || 1) - gain), next: o.lv || 1 };
  const list = o.kind === 'weapon' ? run?.weapons : run?.passives, cur = (list || []).find(w => w.id === o.id)?.lv || 0;
  const next = Math.min(itemInfo(o.kind, o.id).max, o.lv > cur ? o.lv : cur + gain);
  return { cur, next };
}
// Human-readable list of what the option changes.
export function optLines(run, o, applied) {
  const info = itemInfo(o.kind, o.id), { cur, next } = optLevels(run, o, applied);
  if (o.kind === 'weapon') {
    if (!cur) return [info.desc];
    if (t(`weapon.${o.id}.lv${next}`) !== `weapon.${o.id}.lv${next}`) return [t(`weapon.${o.id}.lv${next}`)];
    const sum = {};
    for (let lv = cur + 1; lv <= next; lv++) for (const [k, v] of Object.entries(WEAPONS?.[o.id]?.perLv?.[lv - 2] || {})) sum[k] = (sum[k] || 0) + v;
    const lines = Object.entries(sum).map(([k, v]) => fmtStat(k, v, 'weapon'));
    return lines.length ? lines : [info.desc];
  }
  if (o.kind === 'passive') {
    const p = PASSIVES?.[o.id], n = next - cur, lines = [];
    if (p) { lines.push(fmtStat(p.stat, p.perLv * n)); for (const [k, v] of Object.entries(p.extra || {})) lines.push(fmtStat(k, v * n)); }
    return cur ? lines : [info.desc, ...lines];
  }
  if (o.kind === 'gold') return [o.amount ? t('ui.opt.goldN', { n: o.amount }) : info.desc];
  if (o.kind === 'heal') return [o.amount ? t('ui.opt.healN', { n: o.amount < 1 ? Math.round(o.amount * 100) + '%' : o.amount }) : info.desc];
  return [info.desc];
}

export const levelup = {
  nav: new Nav(), t: 0, opts: [], banishMode: false, leaving: null, swapT: 0,
  enter(data) {
    this.t = 0; this.leaving = null; this.banishMode = false; this.swapT = 0; digit = 0; hotkey = '';
    this.opts = data?.options || (G.run ? levelupOptions(G.run) : []);
    this.nav.setFocus('c0');
    sfx('levelup');
    tip('levelup');
    if (this.opts.some(o => o.kind === 'evolve')) tip('evolve');
  },
  layout() {
    const s = safe(), n = Math.max(1, this.opts.length), por = portrait(), gap = S(14), bh = Math.max(44, S(42));
    const top = s.t + S(por ? 200 : 132), bottom = G.H - s.b - bh - S(40);
    let cards;
    if (por) {
      const cw = Math.min(S(480), G.W - s.l - s.r - S(28)), ch = Math.min(S(128), (bottom - top - gap * (n - 1)) / n);
      const y0 = top + Math.max(0, (bottom - top - n * ch - (n - 1) * gap) / 2);
      cards = this.opts.map((o, i) => ({ id: 'c' + i, i, x: (G.W - cw) / 2, y: y0 + i * (ch + gap), w: cw, h: ch, horiz: true }));
    } else {
      const cw = Math.min(S(220), (G.W - s.l - s.r - S(40) - gap * (n - 1)) / n), ch = Math.min(S(290), bottom - top);
      const x0 = (G.W - n * cw - (n - 1) * gap) / 2, y0 = top + (bottom - top - ch) / 2;
      cards = this.opts.map((o, i) => ({ id: 'c' + i, i, x: x0 + i * (cw + gap), y: y0, w: cw, h: ch }));
    }
    cards.forEach(c => { c.act = () => this.pick(c.i); });
    const bw = Math.min(S(190), (G.W - S(48)) / 2), by = G.H - s.b - bh - S(18);
    this.titleY = top - S(46);
    return [...cards,
      { id: 'reroll', x: G.W / 2 - bw - S(8), y: by, w: bw, h: bh, act: () => this.reroll() },
      { id: 'banish', x: G.W / 2 + S(8), y: by, w: bw, h: bh, act: () => this.toggleBanish() }];
  },
  pick(i) {
    const o = this.opts[i]; if (!o || this.leaving) return;
    if (this.banishMode) {
      if (!(G.run.banishes > 0)) return;
      const r = banishOption(G.run, o);
      this.opts = Array.isArray(r) ? r : this.opts.filter(x => x !== o);
      this.banishMode = false; this.swapT = 0.3; sfx('explode');
      if (!this.opts.length) setScene('play');
      return;
    }
    this.leaving = { i, t: 0 };
    sfx(o.kind === 'evolve' ? 'evolve' : 'pickup');
  },
  reroll() {
    if (!(G.run?.rerolls > 0) || this.leaving) { sfx('hurt'); return; }
    const r = rerollOptions(G.run);
    this.opts = Array.isArray(r) ? r : levelupOptions(G.run);
    this.banishMode = false; this.swapT = 0.35; this.t = Math.max(this.t, 0.2);
    sfx('chest');
  },
  toggleBanish() {
    if (!(G.run?.banishes > 0) || this.leaving) { sfx('hurt'); return; }
    this.banishMode = !this.banishMode;
  },
  update(dt) {
    this.t += dt; this.swapT = Math.max(0, this.swapT - dt);
    if (this.leaving) {
      if ((this.leaving.t += dt) > 0.32) { applyOption(G.run, this.opts[this.leaving.i]); setScene('play'); }
      return;
    }
    const lock = this.t < 0.45;
    this.nav.update(this.layout(), dt, lock);
    if (lock) { digit = 0; hotkey = ''; return; }
    if (digit) { if (digit <= this.opts.length) { this.nav.setFocus('c' + (digit - 1)); this.pick(digit - 1); } digit = 0; }
    if (hotkey === 'reroll') this.reroll(); else if (hotkey === 'banish') { this.toggleBanish(); sfx('click'); }
    hotkey = '';
    if (input.pressed('back') && this.banishMode) { this.banishMode = false; sfx('click'); }
  },
  draw(ctx) {
    const k = clamp(this.t / 0.25, 0, 1);
    dim(ctx, 0.66 * k);
    this.burst(ctx);
    const its = this.layout(), run = G.run;
    // title
    const tk = easeBack(this.t / 0.4);
    ctx.save(); ctx.translate(G.W / 2, this.titleY); ctx.scale(tk, tk);
    text(ctx, this.banishMode ? t('ui.lvup.banishHint') : t('ui.lvup.title'), 0, 0, { size: this.banishMode ? 18 : 30, bold: true, align: 'center', color: this.banishMode ? C.danger : C.gold, glow: this.banishMode ? 'rgba(255,90,90,0.6)' : 'rgba(255,180,58,0.7)' });
    if (!this.banishMode) text(ctx, t('ui.lvup.sub', { lv: run?.level ?? '' }), 0, S(28), { size: 12, align: 'center', color: '#e8d8ff' });
    ctx.restore();
    for (const it of its) if (it.id[0] === 'c') this.card(ctx, it);
    const rr = run?.rerolls || 0, bn = run?.banishes || 0;
    const ba = clamp((this.t - 0.5) / 0.3, 0, 1);
    ctx.save(); ctx.globalAlpha = ba;
    button(ctx, this.nav, its.find(i => i.id === 'reroll'), `${t('ui.lvup.reroll')} ×${rr}`, { disabled: !rr, size: 13, small: true });
    button(ctx, this.nav, its.find(i => i.id === 'banish'), this.banishMode ? t('ui.cancel') : `${t('ui.lvup.banish')} ×${bn}`, { disabled: !bn, size: 13, small: true, col: C.danger });
    ctx.restore();
    keyHints(ctx, G.W / 2, G.H - safe().b - S(8), [['1-4', '✚', t('ui.select')], ['R', '—', t('ui.lvup.reroll')], ['X', '—', t('ui.lvup.banish')]].filter(h => input.lastDevice !== 'pad' || h[1] !== '—'));
  },
  burst(ctx) {
    const cx = G.W / 2, cy = G.H * 0.5, R = Math.hypot(G.W, G.H) * 0.6, k = easeOut(this.t / 0.5), fadeK = 0.35 + 0.65 * Math.max(0, 1 - this.t / 0.8);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * k);
    g.addColorStop(0, `rgba(255,200,110,${0.45 * fadeK})`); g.addColorStop(0.4, `rgba(255,140,60,${0.12 * fadeK})`); g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, G.W, G.H);
    ctx.translate(cx, cy); ctx.rotate(G.t * 0.15);
    ctx.fillStyle = `rgba(255,210,140,${0.07 * fadeK + 0.03})`;
    for (let i = 0; i < 14; i++) { ctx.rotate(Math.PI * 2 / 14); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * k, -R * 0.07); ctx.lineTo(R * k, R * 0.07); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  },
  card(ctx, it) {
    const o = this.opts[it.i]; if (!o) return;
    const run = G.run, info = itemInfo(o.kind, o.id), rar = o.kind === 'evolve' ? 'legend' : o.rarity || 'common', col = RARITY[rar] || C.text;
    const delay = 0.12 + it.i * 0.09, a = easeBack((this.t - delay) / 0.42);
    if (a <= 0) return;
    const f = this.nav.is(it.id), lv = this.leaving, chosen = lv && lv.i === it.i;
    let sc = 0.7 + 0.3 * a + (f && !lv ? 0.03 : 0), dy = (1 - a) * S(70) - (f && !lv ? S(6) : 0), alpha = clamp(a * 1.5, 0, 1);
    if (this.swapT > 0) { const q = this.swapT / 0.35; sc *= 1 - q * 0.15; alpha *= 1 - q; }
    if (lv) { const q = clamp(lv.t / 0.3, 0, 1); if (chosen) sc *= 1 + q * 0.12; else { dy += q * S(60); alpha *= 1 - q; } }
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    ctx.save(); ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy + dy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    const evo = o.kind === 'evolve', glow = evo || rar === 'legend' || rar === 'epic' || f;
    const border = this.banishMode ? (f ? C.danger : '#7a3a4a') : evo ? `hsl(${42 + Math.sin(G.t * 4) * 8},100%,${60 + Math.sin(G.t * 6) * 12}%)` : col;
    panel(ctx, it.x, it.y, it.w, it.h, { border, glow: glow ? (this.banishMode ? C.danger : col) : null, glowSize: f ? 26 : 16, stud: col, fillTop: evo ? '#4a3016' : '#2c1d48', fill: evo ? '#22140e' : '#170f28' });
    if (evo) this.shimmer(ctx, it);
    const { cur, next } = optLevels(run, o), isNew = (o.kind === 'weapon' || o.kind === 'passive') && !cur;
    const lvText = evo ? t('ui.lvup.evolve') : isNew ? t('ui.lvup.new') : o.kind === 'weapon' || o.kind === 'passive' ? `Lv ${cur} → ${next}` : '';
    const lines = optLines(run, o);
    if (it.horiz) {
      const is = Math.min(it.h - S(24), S(68)), ix = it.x + S(14), iy = it.y + (it.h - is) / 2;
      iconFrame(ctx, info.icon, ix, iy, is, rar, { glow: evo });
      const tx = ix + is + S(14), tw = it.x + it.w - tx - S(12);
      text(ctx, info.name, tx, it.y + S(20), { size: 15, bold: true, color: evo ? C.gold : C.text, maxW: tw - S(90) });
      text(ctx, rarityName(rar), it.x + it.w - S(14), it.y + S(20), { size: 11, align: 'right', bold: true, color: col });
      text(ctx, lvText, tx, it.y + S(40), { size: 11, bold: true, color: isNew || evo ? C.ember : C.xp });
      let y = it.y + S(52);
      for (const l of lines) { if (y > it.y + it.h - S(16)) break; y += textBlock(ctx, l, tx, y, tw, { size: 11, color: '#e0d4f5', maxLines: 2, lh: 1.3 }); }
    } else {
      text(ctx, rarityName(rar), it.x + it.w / 2, it.y + S(18), { size: 11, align: 'center', bold: true, color: col });
      const is = Math.min(it.w * 0.46, S(84), it.h * 0.28), iy = it.y + S(34);
      iconFrame(ctx, info.icon, it.x + (it.w - is) / 2, iy, is, rar, { glow: evo || f });
      let y = iy + is + S(18);
      text(ctx, info.name, it.x + it.w / 2, y, { size: 15, bold: true, align: 'center', color: evo ? C.gold : C.text, maxW: it.w - S(16) });
      y += S(20);
      if (lvText) { badge(ctx, lvText, it.x + it.w / 2, y, isNew || evo ? C.ember : C.xp); y += S(20); }
      y += S(4);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(Math.round(it.x + S(14)), Math.round(y - S(6)), Math.round(it.w - S(28)), 1);
      for (const l of lines) { if (y > it.y + it.h - S(30)) break; y += textBlock(ctx, l, it.x + it.w / 2, y, it.w - S(24), { size: 11, align: 'center', color: '#e0d4f5', maxLines: 3, lh: 1.35 }) + S(2); }
    }
    if (!input.isTouch || input.lastDevice !== 'touch') {
      const kx = it.horiz ? it.x + S(10) : it.x + S(14), ky = it.horiz ? it.y + S(10) : it.y + S(16);
      text(ctx, it.i + 1, kx, ky, { size: 11, bold: true, color: C.muted, align: 'center' });
    }
    if (this.banishMode && f) { ctx.fillStyle = 'rgba(255,60,80,0.14)'; ctx.fillRect(it.x, it.y, it.w, it.h); }
    if (chosen) { ctx.fillStyle = `rgba(255,240,200,${0.5 * (1 - lv.t / 0.32)})`; ctx.fillRect(it.x, it.y, it.w, it.h); }
    if (f && !lv) focusRing(ctx, it.x, it.y, it.w, it.h, this.banishMode ? C.danger : col);
    ctx.restore();
  },
  shimmer(ctx, it) {
    ctx.save();
    ctx.beginPath(); ctx.rect(it.x + S(3), it.y + S(3), it.w - S(6), it.h - S(6)); ctx.clip();
    const p = ((G.t * 0.6) % 1.6) - 0.3, x = it.x + p * (it.w + it.h);
    const g = ctx.createLinearGradient(x - it.h, it.y, x, it.y + it.h);
    g.addColorStop(0, 'rgba(255,220,120,0)'); g.addColorStop(0.5, 'rgba(255,230,150,0.28)'); g.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(it.x, it.y, it.w, it.h);
    for (let i = 0; i < 8; i++) {
      const sx = it.x + ((i * 97 + G.t * 30 * (1 + i % 3)) % it.w), sy = it.y + it.h - ((G.t * 40 * (1 + i % 2) + i * 53) % it.h);
      diamond(ctx, sx, sy, S(1.5 + (i % 2)), 'rgba(255,230,150,0.8)', 'rgba(0,0,0,0)');
    }
    ctx.restore();
  },
};
