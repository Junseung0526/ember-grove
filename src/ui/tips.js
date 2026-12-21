// One-time onboarding toasts, remembered in G.save.seenTips.
import { G } from '../state.js';
import { save } from '../engine/save.js';
import { sfx } from '../engine/audio.js';
import { t } from '../engine/i18n.js';
import { C, S, panel, text, wrap, icon, easeBack, clamp, safe } from './widgets.js';

const TIP_ICON = { move: 'player', levelup: 'gem', chest: 'chest', evolve: 'up_damage', boss: 'boss', elite: 'golem' };
const queue = [];
let cur = null;

export function tip(id) {
  const seen = G.save?.seenTips;
  if (!seen || seen[id] || queue.includes(id) || cur?.id === id) return;
  seen[id] = true;
  save();
  queue.push(id);
}

export function updateTips(dt) {
  if (!cur && queue.length) { cur = { id: queue.shift(), life: 0 }; sfx('pickup'); }
  if (cur && (cur.life += dt) > 4.4) cur = null;
}

export function drawTips(ctx) {
  if (!cur) return;
  const L = cur.life, k = L < 0.35 ? easeBack(L / 0.35) : L > 4 ? 1 - clamp((L - 4) / 0.4, 0, 1) : 1;
  const w = Math.min(S(420), G.W - S(24)), msg = t(`ui.tip.${cur.id}`), lines = wrap(ctx, msg, w - S(76), 12);
  const h = Math.max(S(56), S(26) + lines.length * S(17)), x = (G.W - w) / 2;
  const bottom = G.scene === 'levelup' || G.scene === 'chest';
  const y = bottom ? G.H - safe().b - Math.max(44, S(42)) - S(30) - h + (1 - k) * (h + S(120)) : safe().t + S(80) - (1 - k) * (S(80) + h + S(10));
  panel(ctx, x, y, w, h, { border: C.xp, glow: 'rgba(58,214,255,0.5)' });
  icon(ctx, TIP_ICON[cur.id], x + S(32), y + h / 2, S(34));
  lines.forEach((l, i) => text(ctx, l, x + S(60), y + h / 2 + (i - (lines.length - 1) / 2) * S(17), { size: 12 }));
  // lifetime underline
  ctx.fillStyle = C.xp; ctx.fillRect(Math.round(x + S(8)), Math.round(y + h - S(5)), Math.round((w - S(16)) * clamp(1 - L / 4, 0, 1)), Math.max(1, Math.round(S(2))));
}
