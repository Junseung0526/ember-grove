// Run results: victory/defeat title, counting stats with new-best marks, per-weapon damage bars.
import { G } from '../state.js';
import { newRun } from '../game/world.js';
import { sfx, music } from '../engine/audio.js';
import { input } from '../engine/input.js';
import { t } from '../engine/i18n.js';
import { C, S, clamp, easeBack, easeOut, panel, text, bar, iconFrame, itemInfo, fmtTime, fmtNum, Nav, button, safe, portrait, badge, go } from './widgets.js';

export const results = {
  nav: new Nav(), t: 0, r: null, embers: [],
  enter(data) {
    const run = G.run || {}, d = data || {};
    const pick = (k, alt) => d[k] ?? alt;
    this.r = {
      won: !!pick('won', run.won), time: pick('time', run.time || 0), level: pick('level', run.level || 1), kills: pick('kills', run.kills || 0),
      gold: pick('gold', run.gold || 0), taken: pick('taken', run.stats?.taken || 0), dmgBy: pick('dmgBy', run.stats?.dmgBy || {}),
      hero: pick('hero', G.hero),
    };
    // new records: explicit flags from endRun, else "equals the (already updated) best"
    const best = G.save?.best || {}, nb = typeof d.newBest === 'object' && d.newBest ? d.newBest : { time: typeof d.newBest === 'boolean' ? d.newBest : undefined };
    this.best = {};
    for (const k of ['time', 'kills', 'level']) this.best[k] = nb[k] ?? (this.r[k] > 0 && this.r[k] >= (best[k] || 0) && (G.save?.runs || 0) > 1);
    this.bars = Object.entries(this.r.dmgBy).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
    this.t = 0; this.embers = []; this.nav.setFocus('retry'); this.pinged = 0;
    music('title');
  },
  layout() {
    const s = safe(), bh = Math.max(44, S(44)), por = portrait(), n = 3, gap = S(12);
    const bw = Math.min(S(200), (G.W - s.l - s.r - S(32) - gap * (n - 1)) / n), by = G.H - s.b - bh - S(18);
    const x0 = (G.W - (n * bw + (n - 1) * gap)) / 2;
    const top = s.t + S(por ? 104 : 116), bottom = by - S(18);
    const pw = Math.min(S(380), por ? G.W - S(32) : (G.W - S(60)) / 2);
    if (por) {
      const h1 = S(206), h2 = Math.min(Math.max(S(80), bottom - top - h1 - S(14)), S(54) + Math.max(1, this.bars.length) * S(34));
      const y = top + Math.max(0, (bottom - top - h1 - S(14) - h2) / 2);
      this.stats = { x: (G.W - pw) / 2, y, w: pw, h: h1 };
      this.dmg = { x: (G.W - pw) / 2, y: y + h1 + S(14), w: pw, h: h2 };
    } else {
      const h = Math.min(Math.max(S(228), S(54) + this.bars.length * S(34)), bottom - top), y = top + (bottom - top - h) * 0.3;
      this.stats = { x: G.W / 2 - pw - S(10), y, w: pw, h };
      this.dmg = { x: G.W / 2 + S(10), y, w: pw, h };
    }
    return ['retry', 'heroes', 'title'].map((id, i) => ({ id, x: x0 + i * (bw + gap), y: by, w: bw, h: bh, act: () => this.act(id) }));
  },
  act(id) {
    if (id === 'retry') { G.run = newRun(this.r.hero || G.hero); go('play'); }
    else { G.run = null; go(id); }
  },
  update(dt) {
    this.t += dt;
    this.nav.update(this.layout(), dt, this.t < 0.8);
    // a soft tick as each stat row lands
    const row = Math.floor((this.t - 0.5) / 0.18);
    if (row >= 0 && row < 5 && row >= this.pinged) { this.pinged = row + 1; sfx('pickup'); }
    if (this.r.won && this.embers.length < 70 && Math.random() < dt * 40) this.embers.push({ x: Math.random() * G.W, y: G.H + 10, v: 30 + Math.random() * 60, s: 1 + Math.random() * 2, ph: Math.random() * 6 });
    for (const e of this.embers) { e.y -= e.v * dt; e.ph += dt * 2; }
    this.embers = this.embers.filter(e => e.y > -10);
    if (input.pressed('back') && this.t > 0.8) { sfx('click'); this.act('title'); }
  },
  draw(ctx) {
    const r = this.r, s = safe();
    // own backdrop so this works whether or not the world is still drawn beneath
    const g = ctx.createLinearGradient(0, 0, 0, G.H);
    g.addColorStop(0, r.won ? 'rgba(60,34,20,0.9)' : 'rgba(30,8,20,0.9)'); g.addColorStop(1, 'rgba(11,10,18,0.96)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, G.W, G.H);
    if (r.won) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const e of this.embers) { ctx.fillStyle = `rgba(255,${160 + Math.sin(e.ph) * 50 | 0},60,0.7)`; const z = Math.round(S(e.s * 1.5)); ctx.fillRect(Math.round(e.x + Math.sin(e.ph) * 8), Math.round(e.y), z, z); }
      const rg = ctx.createRadialGradient(G.W / 2, 0, 0, G.W / 2, 0, G.H * 0.7);
      rg.addColorStop(0, 'rgba(255,190,90,0.35)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, G.W, G.H);
      ctx.restore();
    }
    const its = this.layout(), tk = easeBack(this.t / 0.6);
    ctx.save(); ctx.translate(G.W / 2, s.t + S(52)); ctx.scale(tk, tk);
    text(ctx, r.won ? t('ui.res.win') : t('ui.res.lose'), 0, 0, { size: 33, bold: true, align: 'center', color: r.won ? C.gold : '#ff8a8a', glow: r.won ? 'rgba(255,190,80,0.8)' : 'rgba(255,60,80,0.6)', maxW: G.W * 0.9 });
    ctx.restore();
    text(ctx, `${t(`hero.${r.hero}.name`)} · ${r.won ? t('ui.res.winSub') : t('ui.res.loseSub')}`, G.W / 2, s.t + S(86), { size: 12, align: 'center', color: '#e8d8ff', alpha: clamp(this.t / 0.6, 0, 1) });
    this.drawStats(ctx);
    this.drawDmg(ctx);
    const ba = clamp((this.t - 0.8) / 0.3, 0, 1);
    ctx.save(); ctx.globalAlpha = ba;
    const L = { retry: t('ui.res.retry'), heroes: t('ui.res.heroes'), title: t('ui.res.title') };
    for (const it of its) button(ctx, this.nav, it, L[it.id], { size: 14 });
    ctx.restore();
  },
  drawStats(ctx) {
    const P = this.stats, r = this.r, a = easeOut(this.t / 0.4);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(-(1 - a) * S(30), 0);
    panel(ctx, P.x, P.y, P.w, P.h);
    const rows = [['time', t('ui.res.time'), fmtTime, C.text], ['level', t('ui.res.level'), v => `Lv ${Math.round(v)}`, C.xp], ['kills', t('ui.res.kills'), fmtNum, C.text],
      ['gold', t('ui.res.gold'), v => `+${fmtNum(v)}`, C.gold], ['taken', t('ui.res.taken'), fmtNum, C.danger]];
    const rh = Math.min(S(40), (P.h - S(24)) / rows.length);
    rows.forEach(([k, label, fmt, col], i) => {
      const y = P.y + S(12) + rh * (i + 0.5), k2 = clamp((this.t - 0.5 - i * 0.18) / 0.5, 0, 1);
      if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(Math.round(P.x + S(10)), Math.round(y - rh / 2), Math.round(P.w - S(20)), Math.round(rh)); }
      text(ctx, label, P.x + S(20), y, { size: 12, color: C.muted, alpha: k2 > 0 ? 1 : 0.4 });
      const v = r[k] * easeOut(k2);
      text(ctx, fmt(v), P.x + P.w - S(20), y, { size: 16, bold: true, align: 'right', color: col, alpha: k2 > 0 ? 1 : 0.3 });
      if (this.best[k] && k2 >= 1) {
        const bx = P.x + P.w * 0.52, pulse = 1 + Math.sin(G.t * 6) * 0.06;
        ctx.save(); ctx.translate(bx, y); ctx.scale(pulse, pulse); badge(ctx, t('ui.res.newBest'), 0, 0, C.gold); ctx.restore();
      }
    });
    ctx.restore();
  },
  drawDmg(ctx) {
    const P = this.dmg, a = easeOut((this.t - 0.2) / 0.4);
    if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = a; ctx.translate((1 - a) * S(30), 0);
    panel(ctx, P.x, P.y, P.w, P.h, { studs: false, border: '#5a4680' });
    text(ctx, t('ui.res.dmg'), P.x + S(16), P.y + S(20), { size: 13, bold: true, color: C.gold });
    const top = P.y + S(40), list = this.bars, max = list[0]?.[1] || 1, total = list.reduce((s, [, v]) => s + v, 0) || 1;
    const rh = Math.min(S(34), (P.y + P.h - S(10) - top) / Math.max(1, list.length));
    if (!list.length) text(ctx, '—', P.x + S(16), top + S(10), { size: 12, color: C.muted });
    list.forEach(([id, v], i) => {
      if (rh < S(20)) return;
      const info = itemInfo('weapon', id), y = top + i * rh, is = Math.min(rh - S(6), S(26)), k = easeOut((this.t - 0.7 - i * 0.1) / 0.6);
      iconFrame(ctx, info.icon, P.x + S(14), y, is, info.evo ? 'legend' : 'common');
      const bx = P.x + S(22) + is, bw = P.w - is - S(40);
      text(ctx, info.name, bx, y + S(7), { size: 11, maxW: bw * 0.6 });
      text(ctx, `${fmtNum(v * k)} · ${Math.round(v / total * 100)}%`, bx + bw, y + S(7), { size: 11, align: 'right', color: C.muted });
      bar(ctx, bx, y + S(16), bw, Math.max(3, S(6)), (v / max) * k, i === 0 ? C.ember : '#c98a2e');
    });
    ctx.restore();
  },
};
