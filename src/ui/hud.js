// In-run HUD: XP/level, HP with damage trail, timer, kills/gold, slots, boss bar, banner, low-HP vignette.
import { G, SLOTS } from '../state.js';
import { t } from '../engine/i18n.js';
import { input } from '../engine/input.js';
import { WEAPONS, EVOLUTIONS } from '../game/content.js';
import { C, S, clamp, approach, easeBack, panel, text, bar, icon, iconFrame, itemInfo, fmtTime, fmtNum, safe, diamond } from './widgets.js';

const st = { run: null, hp: 1, trail: 1, trailHold: 0, xp: 0, lv: 0, lvFlash: 0, kills: 0, gold: 0, boss: null, bossHp: 1, bossTrail: 1, banner: null, bannerMax: 1 };

function geo() {
  const s = safe(), x0 = s.l + S(12), y0 = s.t + S(10), x1 = G.W - s.r - S(12);
  const pb = Math.max(44, S(40));
  return { s, x0, y0, x1, badge: S(42), pause: { x: x1 - pb, y: y0 + S(30), w: pb, h: pb } };
}
export const pauseRect = () => geo().pause;

export function updateHud(dt, run) {
  if (!run) return;
  const p = run.player || {};
  if (st.run !== run) Object.assign(st, { run, hp: 1, trail: 1, xp: 0, lv: run.level, kills: run.kills, gold: run.gold, boss: null, banner: null });
  const hp = clamp((p.hp || 0) / (p.maxhp || 1), 0, 1);
  if (hp < st.hp - 0.001) st.trailHold = 0.45;
  st.hp = approach(st.hp, hp, dt, 18);
  if (st.trail < st.hp) st.trail = st.hp;
  else if ((st.trailHold -= dt) <= 0) st.trail = Math.max(st.hp, st.trail - dt * 0.6);
  if (run.level !== st.lv) { st.lv = run.level; st.xp = 0; st.lvFlash = 1; }
  st.lvFlash = Math.max(0, st.lvFlash - dt * 2);
  st.xp = approach(st.xp, clamp((run.xp || 0) / (run.xpNeed || 1), 0, 1), dt, 12);
  st.kills = approach(st.kills, run.kills || 0, dt, 14);
  st.gold = approach(st.gold, run.gold || 0, dt, 10);
  const b = run.boss && run.boss.hp > 0 ? run.boss : null;
  if (b !== st.boss) { st.boss = b; st.bossHp = st.bossTrail = 1; st.bossIn = 0; }
  if (b) {
    const f = clamp(b.hp / (b.maxhp || b.maxHp || 1), 0, 1);
    st.bossHp = approach(st.bossHp, f, dt, 16);
    st.bossTrail = st.bossTrail > st.bossHp ? Math.max(st.bossHp, st.bossTrail - dt * 0.35) : st.bossHp;
    st.bossIn = Math.min(1, (st.bossIn || 0) + dt * 2);
  }
  if (run.banner !== st.banner) { st.banner = run.banner; st.bannerMax = Math.max(0.5, run.banner?.life || 1); st.bannerAge = 0; }
  if (st.banner) st.bannerAge += dt;
}

export function drawHud(ctx, run) {
  if (!run) return;
  const g = geo(), { x0, y0, x1 } = g, p = run.player || {};
  ctx.save();
  lowHp(ctx, run);

  // XP bar + level badge
  const bx = x0 + g.badge + S(6), bw = x1 - bx, bh = S(12);
  bar(ctx, bx, y0 + S(4), bw, bh, st.xp, C.xp, { bg: '#16223a', ticks: 10 });
  if (st.lvFlash > 0) { ctx.fillStyle = `rgba(255,255,255,${st.lvFlash * 0.7})`; ctx.fillRect(bx, y0 + S(4), bw, bh); }
  const bs = g.badge, pop = 1 + st.lvFlash * 0.25;
  ctx.save(); ctx.translate(x0 + bs / 2, y0 + bs / 2); ctx.scale(pop, pop); ctx.translate(-(x0 + bs / 2), -(y0 + bs / 2));
  panel(ctx, x0, y0, bs, bs, { border: C.xp, studs: false, glow: st.lvFlash > 0 ? C.xp : null });
  text(ctx, t('ui.hud.lv'), x0 + bs / 2, y0 + S(11), { size: 11, align: 'center', color: C.xp });
  text(ctx, run.level || 1, x0 + bs / 2, y0 + bs * 0.64, { size: 16, align: 'center', bold: true });
  ctx.restore();

  // HP
  const hy = y0 + S(24), hw = Math.max(S(90), Math.min(S(200), G.W * 0.3 - S(30))), hh = S(14), hx = bx + S(20);
  icon(ctx, 'heart', bx + S(7), hy + hh / 2, S(20));
  const low = st.hp < 0.3;
  bar(ctx, hx, hy, hw, hh, st.hp, low && Math.sin(G.t * 10) > 0 ? '#ff8a8a' : C.danger, { trail: st.trail, bg: '#3a1424' });
  text(ctx, `${Math.ceil(Math.max(0, p.hp || 0))} / ${Math.round(p.maxhp || 0)}`, hx + hw / 2, hy + hh / 2 + S(0.5), { size: 11, align: 'center', bold: true });

  // slots
  const ss = S(30), gap = S(4), sy = hy + hh + S(10);
  drawSlots(ctx, run.weapons || [], 'weapon', x0, sy, ss, gap);
  drawSlots(ctx, run.passives || [], 'passive', x0, sy + ss + gap, ss, gap);

  // timer
  const ty = y0 + S(42);
  text(ctx, fmtTime(run.time), G.W / 2, ty, { size: 24, bold: true, align: 'center', color: '#fff6e0' });

  // kills / gold stacked left of the pause button
  const P = g.pause, rx = P.x - S(10);
  text(ctx, fmtNum(st.kills), rx - S(24), P.y + P.h * 0.28, { size: 13, align: 'right', bold: true });
  icon(ctx, 'slime', rx - S(10), P.y + P.h * 0.28, S(18));
  text(ctx, fmtNum(st.gold), rx - S(24), P.y + P.h * 0.78, { size: 13, align: 'right', bold: true, color: C.gold });
  icon(ctx, 'coin', rx - S(10), P.y + P.h * 0.78, S(18));

  // pause button (always visible: touch players have no Esc)
  const hov = input.pointer && !input.isTouch && input.pointer.x >= P.x && input.pointer.x <= P.x + P.w && input.pointer.y >= P.y && input.pointer.y <= P.y + P.h;
  panel(ctx, P.x, P.y, P.w, P.h, { studs: false, border: hov ? C.ember : C.border });
  const bwid = Math.max(3, Math.round(S(4))), bhgt = Math.round(P.h * 0.4);
  ctx.fillStyle = C.ink; ctx.fillRect(Math.round(P.x + P.w / 2 - bwid * 2) - 1, Math.round(P.y + (P.h - bhgt) / 2) - 1, bwid + 2, bhgt + 2); ctx.fillRect(Math.round(P.x + P.w / 2 + bwid) - 1, Math.round(P.y + (P.h - bhgt) / 2) - 1, bwid + 2, bhgt + 2);
  ctx.fillStyle = C.text; ctx.fillRect(Math.round(P.x + P.w / 2 - bwid * 2), Math.round(P.y + (P.h - bhgt) / 2), bwid, bhgt); ctx.fillRect(Math.round(P.x + P.w / 2 + bwid), Math.round(P.y + (P.h - bhgt) / 2), bwid, bhgt);

  if (st.boss) bossBar(ctx, g);
  if (st.banner) banner(ctx);
  ctx.restore();
}

function drawSlots(ctx, list, kind, x, y, ss, gap) {
  for (let i = 0; i < SLOTS; i++) {
    const it = list[i], sx = x + i * (ss + gap);
    if (!it) { iconFrame(ctx, null, sx, y, ss, 'common', { empty: true }); continue; }
    const evo = kind === 'weapon' && !WEAPONS?.[it.id] && EVOLUTIONS?.[it.id];
    const info = itemInfo(evo ? 'evolve' : kind, it.id), max = !evo && it.lv >= info.max;
    // weapon at max level with its partner passive owned → evolution is ready
    const w = WEAPONS?.[it.id], ready = kind === 'weapon' && max && w?.evolveWith && (G.run?.passives || []).some(p => p.id === w.evolveWith);
    iconFrame(ctx, info.icon, sx, y, ss, evo ? 'legend' : ready ? 'legend' : kind === 'passive' ? 'rare' : 'common', { lv: evo ? null : it.lv, max, glow: ready && Math.sin(G.t * 6) > 0 });
  }
}

function bossBar(ctx, g) {
  const b = st.boss, k = easeBack(st.bossIn), w = Math.min(S(560), G.W - S(40)), h = S(14);
  const x = (G.W - w) / 2, y = G.H - g.s.b - S(34) + (1 - k) * S(80);
  const name = t(`enemy.${b.type || b.kind || b.id || 'boss'}.name`);
  panel(ctx, x - S(10), y - S(26), w + S(20), h + S(36), { border: C.danger, fill: '#1a0c18', fillTop: '#2a1020', glow: 'rgba(255,90,90,0.35)' });
  text(ctx, name, G.W / 2, y - S(12), { size: 13, bold: true, align: 'center', color: '#ffd0d0' });
  bar(ctx, x, y, w, h, st.bossHp, '#d8304a', { trail: st.bossTrail, trailCol: '#ffb0a0', bg: '#2a0e1a', ticks: 20 });
  diamond(ctx, x, y + h / 2, S(6), C.danger); diamond(ctx, x + w, y + h / 2, S(6), C.danger);
}

function banner(ctx) {
  const b = st.banner, age = st.bannerAge, life = b.life ?? 0;
  const inK = easeBack(age / 0.4), outK = clamp(life / 0.5, 0, 1), a = Math.min(clamp(age / 0.2, 0, 1), outK);
  if (a <= 0) return;
  const y = G.H * 0.3, sc = 0.6 + 0.4 * inK;
  ctx.save(); ctx.globalAlpha = a;
  const gw = Math.min(G.W, S(640)), grd = ctx.createLinearGradient(G.W / 2 - gw / 2, 0, G.W / 2 + gw / 2, 0);
  grd.addColorStop(0, 'rgba(18,10,26,0)'); grd.addColorStop(0.5, 'rgba(18,10,26,0.75)'); grd.addColorStop(1, 'rgba(18,10,26,0)');
  ctx.fillStyle = grd; ctx.fillRect(G.W / 2 - gw / 2, y - S(30), gw, S(60));
  ctx.fillStyle = C.ember; ctx.fillRect(G.W / 2 - gw * 0.3 * inK, y - S(30), gw * 0.6 * inK, Math.max(1, S(2))); ctx.fillRect(G.W / 2 - gw * 0.3 * inK, y + S(28), gw * 0.6 * inK, Math.max(1, S(2)));
  ctx.translate(G.W / 2, y); ctx.scale(sc, sc);
  text(ctx, b.text, 0, 0, { size: 30, bold: true, align: 'center', color: b.color || C.gold, glow: 'rgba(255,180,58,0.6)', maxW: G.W * 0.9 / sc });
  ctx.restore();
}

function lowHp(ctx, run) {
  const p = run.player || {}, f = (p.hp || 0) / (p.maxhp || 1);
  if (f >= 0.3 || f <= 0) return;
  const flash = G.save?.settings?.flash !== false;
  const a = ((0.3 - f) / 0.3) * (flash ? 0.45 + 0.25 * Math.sin(G.t * 6) : 0.35);
  const r = Math.max(G.W, G.H) * 0.7, grd = ctx.createRadialGradient(G.W / 2, G.H / 2, r * 0.45, G.W / 2, G.H / 2, r);
  grd.addColorStop(0, 'rgba(255,40,60,0)'); grd.addColorStop(1, `rgba(200,20,40,${a})`);
  ctx.fillStyle = grd; ctx.fillRect(0, 0, G.W, G.H);
}
