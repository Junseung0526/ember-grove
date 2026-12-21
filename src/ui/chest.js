// Treasure chest: chest opens, light pillar, per-item roulette spin, staggered reveal, gold counter.
import { G } from '../state.js';
import { setScene } from '../main.js';
import { WEAPONS, PASSIVES } from '../game/content.js';
import { img, frames } from '../engine/assets.js';
import { sfx } from '../engine/audio.js';
import { input } from '../engine/input.js';
import { t } from '../engine/i18n.js';
import { tip } from './tips.js';
import { optLevels, optLines } from './levelup.js';
import { C, RARITY, S, clamp, easeBack, easeOut, text, textBlock, iconFrame, icon, itemInfo, rarityName, Nav, button, safe, portrait, dim, badge, fmtNum } from './widgets.js';

const OPEN = 1.0, SPIN0 = 1.15, SPIN_FIRST = 1.3, SPIN_NEXT = 0.6;
const RANK = { common: 0, rare: 1, epic: 2, legend: 3 };

export const chest = {
  nav: new Nav(), t: 0, items: [], gold: 0, goldShown: 0, revealed: 0, tick: 0, pool: [], done: false, leaving: false,
  enter(data) {
    this.items = data?.items || []; this.gold = data?.gold || 0; this.goldShown = 0;
    this.t = 0; this.revealed = 0; this.tick = 0; this.done = false; this.leaving = false; this.opened = false;
    this.pool = [...Object.values(WEAPONS || {}), ...Object.values(PASSIVES || {})].map(d => d.icon);
    this.best = this.items.reduce((b, o) => Math.max(b, o.kind === 'evolve' ? 3 : RANK[o.rarity] || 0), 0);
    this.nav.setFocus('ok');
    sfx('chest');
    tip('chest');
  },
  stopAt(i) { return SPIN0 + SPIN_FIRST + i * SPIN_NEXT; },
  get end() { return this.stopAt(Math.max(0, this.items.length - 1)) + 0.4; },
  layout() {
    const s = safe(), bw = Math.min(S(240), G.W - S(48)), bh = Math.max(44, S(44));
    return [{ id: 'ok', x: (G.W - bw) / 2, y: G.H - s.b - bh - S(24), w: bw, h: bh, act: () => this.confirm() }];
  },
  confirm() {
    if (this.leaving) return;
    if (this.t < this.end) { this.skip(); return; }
    this.leaving = true;
    // world.openChest already applied the items and gold; this screen only presents them
    setScene('play');
  },
  skip() {
    this.t = this.end; this.opened = true;
    while (this.revealed < this.items.length) this.revealed++;
    sfx('chestOpen');
  },
  update(dt) {
    const prev = this.t;
    this.t += dt;
    if (!this.opened && this.t >= OPEN) { this.opened = true; sfx('chestOpen'); }
    // roulette ticks slow down as each slot nears its stop
    if (this.t > SPIN0 && this.revealed < this.items.length) {
      const left = this.stopAt(this.revealed) - this.t, rate = 0.04 + Math.max(0, 0.22 - left * 0.16);
      if ((this.tick -= dt) <= 0) { this.tick = rate; sfx('hover'); }
    }
    while (this.revealed < this.items.length && this.t >= this.stopAt(this.revealed)) {
      const o = this.items[this.revealed++];
      sfx(o.kind === 'evolve' ? 'evolve' : (RANK[o.rarity] || 0) >= 2 ? 'levelup' : 'pickup');
    }
    if (this.t > SPIN0) this.goldShown = Math.min(this.gold, this.gold * clamp((this.t - SPIN0) / Math.max(0.6, this.end - SPIN0), 0, 1));
    if (this.t >= this.end) this.goldShown = this.gold;
    this.nav.update(this.layout(), dt, this.t < 0.3 || prev === this.t);
    if (input.pressed('back') && this.t > 0.3 && this.t < this.end) this.skip();
  },
  geo() {
    const por = portrait(), n = Math.max(1, this.items.length), slot = S(por ? 60 : 72), gap = S(por ? 14 : 26);
    const sa = safe(), titleY = sa.t + S(por ? 150 : 100), chestY = G.H - sa.b - Math.max(44, S(44)) - S(80), top = titleY + S(50), bottom = chestY - S(130);
    const rowY = top + Math.max(0, (bottom - top - slot - S(84)) / 2);
    return { por, n, slot, gap, cx: G.W / 2, titleY, chestY, rowY, rowW: n * slot + (n - 1) * gap };
  },
  draw(ctx) {
    const g = this.geo(), T = this.t, col = Object.values(RARITY)[this.best];
    dim(ctx, 0.7 * clamp(T / 0.3, 0, 1));
    // light pillar
    if (T > OPEN - 0.2) {
      const k = easeOut((T - OPEN + 0.2) / 0.5), w = S(110) * k * (1 + 0.06 * Math.sin(G.t * 5));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createLinearGradient(g.cx - w, 0, g.cx + w, 0);
      lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.5, hexA(col, 0.45)); lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg; ctx.fillRect(g.cx - w, 0, w * 2, g.chestY);
      const rg = ctx.createRadialGradient(g.cx, g.chestY - S(30), 0, g.cx, g.chestY - S(30), S(200) * k);
      rg.addColorStop(0, hexA(col, 0.5)); rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, G.W, G.H);
      // rising motes
      for (let i = 0; i < 18; i++) {
        const p = ((G.t * (0.3 + (i % 5) * 0.07) + i * 0.137) % 1), x = g.cx + Math.sin(i * 12.9 + G.t) * w * 0.8, y = g.chestY - p * g.chestY;
        ctx.fillStyle = hexA(col, 0.8 * (1 - p)); ctx.fillRect(Math.round(x), Math.round(y), Math.max(2, Math.round(S(2))), Math.max(2, Math.round(S(2))));
      }
      ctx.restore();
    }
    // chest
    const fr = frames('chest_anim'), shake = T < OPEN ? Math.sin(T * 50) * S(3) * (T / OPEN) : 0;
    const im = fr ? fr[T < OPEN * 0.7 ? 0 : T < OPEN ? 1 : fr.length - 1] : img('chest');
    const pop = easeBack(T / 0.35), ch = S(120) * pop;
    if (im) {
      const k = ch / im.height;
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, g.cx - im.width * k / 2 + shake, g.chestY - ch, im.width * k, ch);
      ctx.restore();
    }
    text(ctx, t('ui.chest.title'), g.cx, g.titleY, { size: 26, bold: true, align: 'center', color: C.gold, glow: 'rgba(255,180,58,0.6)', alpha: clamp(T / 0.3, 0, 1) });
    // slots
    if (T > SPIN0 - 0.15) {
      const x0 = g.cx - g.rowW / 2;
      this.items.forEach((o, i) => this.slot(ctx, o, i, x0 + i * (g.slot + g.gap), g.rowY, g));
    }
    // gold
    if (this.gold > 0 && T > SPIN0) {
      const y = g.chestY + S(26);
      icon(ctx, 'coin', g.cx - S(30), y, S(22));
      text(ctx, `+${fmtNum(this.goldShown)}`, g.cx - S(14), y, { size: 18, bold: true, color: C.gold });
    }
    const done = T >= this.end, it = this.layout()[0];
    ctx.save(); ctx.globalAlpha = done ? clamp((T - this.end) / 0.25 + 0.5, 0, 1) : 0.8;
    button(ctx, this.nav, it, done ? t('ui.confirm') : t('ui.chest.skip'));
    ctx.restore();
  },
  slot(ctx, o, i, x, y, g) {
    const T = this.t, stop = this.stopAt(i), shown = i < this.revealed, info = itemInfo(o.kind, o.id);
    const rar = o.kind === 'evolve' ? 'legend' : o.rarity || 'common', col = RARITY[rar], s = g.slot;
    const appear = easeBack((T - SPIN0 + 0.15 - i * 0.08) / 0.3);
    ctx.save(); ctx.globalAlpha *= clamp(appear, 0, 1);
    if (!shown) {
      // spinning reel: icon changes faster far from the stop time
      const left = Math.max(0, stop - T), idx = Math.floor((T * (6 + left * 14)) + i * 3) % Math.max(1, this.pool.length);
      iconFrame(ctx, null, x, y, s, 'common');
      ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 2, s - 4, s - 4); ctx.clip();
      const off = ((T * (6 + left * 14)) % 1) * s;
      icon(ctx, this.pool[idx], x + s / 2, y + s / 2 - off + s / 2 - s / 2, s * 0.7, { alpha: 0.85 });
      icon(ctx, this.pool[(idx + 1) % this.pool.length], x + s / 2, y + s / 2 - off + s, s * 0.7, { alpha: 0.85 });
      ctx.restore();
      text(ctx, '?', x + s / 2, y + s + S(18), { size: 14, bold: true, align: 'center', color: C.muted });
    } else {
      const since = T - stop, pk = easeBack(since / 0.3), sc = 1 + (1 - clamp(since / 0.3, 0, 1)) * 0.3;
      ctx.save(); ctx.translate(x + s / 2, y + s / 2); ctx.scale(sc, sc); ctx.translate(-(x + s / 2), -(y + s / 2));
      if (since < 0.5 && G.save?.settings?.flash !== false) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const rg = ctx.createRadialGradient(x + s / 2, y + s / 2, 0, x + s / 2, y + s / 2, s * 1.6);
        rg.addColorStop(0, hexA(col, 0.8 * (1 - since / 0.5))); rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg; ctx.fillRect(x - s, y - s, s * 3, s * 3); ctx.restore();
      }
      iconFrame(ctx, info.icon, x, y, s, rar, { glow: true });
      ctx.restore();
      const a = clamp(pk, 0, 1), tw = Math.max(s + g.gap - S(6), S(90));
      ctx.save(); ctx.globalAlpha *= a;
      text(ctx, rarityName(rar), x + s / 2, y - S(12), { size: 11, bold: true, align: 'center', color: col });
      text(ctx, info.name, x + s / 2, y + s + S(16), { size: 12, bold: true, align: 'center', color: o.kind === 'evolve' ? C.gold : C.text, maxW: tw });
      const { cur, next } = optLevels(G.run, o, true);
      const lab = o.kind === 'evolve' ? t('ui.lvup.evolve') : (o.kind === 'weapon' || o.kind === 'passive') ? (cur ? `Lv ${cur} → ${next}` : t('ui.lvup.new')) : '';
      if (lab) badge(ctx, lab, x + s / 2, y + s + S(36), o.kind === 'evolve' || !cur ? C.ember : C.xp);
      if (this.items.length <= 3 && !g.por) textBlock(ctx, optLines(G.run, o, true)[0] || '', x + s / 2, y + s + S(52), tw, { size: 11, align: 'center', color: '#d8cbef', maxLines: 2, lh: 1.3 });
      ctx.restore();
    }
    ctx.restore();
  },
};

function hexA(hex, a) {
  const n = parseInt((hex || '#ffffff').slice(1), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
