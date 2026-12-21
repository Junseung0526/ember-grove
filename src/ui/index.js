// UI entry: the contract object main.js drives (enter/update/draw/drawHud) plus tip().
import { G } from '../state.js';
import { setScene } from '../main.js';
import { input } from '../engine/input.js';
import { sfx } from '../engine/audio.js';
import { title, heroes, shop, settings, pause, setMenuDt } from './menus.js';
import { levelup } from './levelup.js';
import { chest } from './chest.js';
import { results } from './results.js';
import { updateHud, drawHud, pauseRect } from './hud.js';
import { tip, updateTips, drawTips } from './tips.js';
import { modal, fade, fadeIn, updateFade, drawFade, fading } from './widgets.js';

export { tip };

const SCENES = { title, heroes, shop, settings, pause, levelup, chest, results };
const PLAYLIKE = new Set(['play', 'levelup', 'chest', 'pause']);
let prev = null, last = 0;

export const ui = {
  enter(scene, data) {
    const p = prev; prev = scene;
    modal.active = false;
    SCENES[scene]?.enter?.(data, p);
    if (fade.a > 0) fadeIn();
    else if (scene === 'title' || scene === 'results') { fade.a = scene === 'title' ? 1 : 0.7; fadeIn(); }
  },
  update(dt) {
    // UI animates on real time even while the world is in hitstop / slow-mo
    const now = performance.now() / 1000, rdt = last ? Math.min(0.05, Math.max(0, now - last)) : dt || 0.016;
    last = now;
    setMenuDt(rdt);
    updateFade(rdt);
    updateTips(rdt);
    if (G.run && PLAYLIKE.has(G.scene)) updateHud(rdt, G.run);
    if (fading()) return;
    if (modal.active) { modal.update(rdt); return; }
    if (G.scene === 'play') return playInput();
    SCENES[G.scene]?.update(rdt);
  },
  draw(ctx) {
    ctx.save();
    if (G.run && PLAYLIKE.has(G.scene)) drawHud(ctx, G.run);
    SCENES[G.scene]?.draw(ctx);
    if (modal.active) modal.draw(ctx);
    drawTips(ctx);
    drawFade(ctx);
    ctx.restore();
  },
  drawHud,
};

function playInput() {
  const run = G.run;
  if (!run || run.over) return;
  const p = input.pointer, r = pauseRect();
  const hit = p.clicked && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  if (input.pressed('pause') || hit) { sfx('click'); setScene('pause'); }
}
