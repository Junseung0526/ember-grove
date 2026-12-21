// Boot, main loop, scene switching.
import { G } from './state.js';
import * as assets from './engine/assets.js';
import { initAudio, audioRunning, music, setVolumes } from './engine/audio.js';
import { input, drawTouch } from './engine/input.js';
import * as saveMod from './engine/save.js';
import { setLang } from './engine/i18n.js';
import { ui } from './ui/index.js';
import * as world from './game/world.js';
import { drawWorld } from './game/render.js';

const canvas = document.querySelector('canvas') || document.body.appendChild(document.createElement('canvas'));
const ctx = canvas.getContext('2d', { alpha: false });
const MENU = new Set(['title', 'heroes', 'shop', 'settings']);
const WORLD_SCENES = new Set(['play', 'levelup', 'chest', 'pause', 'results']);

function resize() {
  G.W = innerWidth; G.H = innerHeight;
  G.dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(G.W * G.dpr); canvas.height = Math.round(G.H * G.dpr);
  canvas.style.width = G.W + 'px'; canvas.style.height = G.H + 'px';
  const m = Math.min(G.W, G.H) / 720;
  G.ui = Math.max(0.75, Math.min(1.6, m));
  G.zoom = Math.max(0.7, Math.min(1.4, m));
}
addEventListener('resize', resize);
resize();

export function setScene(name, data) {
  const prev = G.scene;
  G.scene = name;
  if (MENU.has(name) && !MENU.has(prev)) music('title');
  ui.enter(name, data);
}

// ---------------------------------------------------------------- audio unlock on first gesture
let audioOn = false;
const UNLOCK_EVS = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown'];
function unlockAudio() {
  initAudio(); // idempotent; resumes the context inside the gesture
  if (!audioRunning() || audioOn) return;
  audioOn = true;
  for (const ev of UNLOCK_EVS) removeEventListener(ev, unlockAudio);
  const s = G.save && G.save.settings;
  if (s) setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
  if (MENU.has(G.scene)) music('title');
  else if (G.run && !G.run.over) music(G.run.boss ? 'boss' : 'run');
}
for (const ev of UNLOCK_EVS) addEventListener(ev, unlockAudio, { passive: true });

addEventListener('pagehide', () => { if (G.run && !G.run.ended) world.endRun(G.run); });
addEventListener('visibilitychange', () => { if (document.hidden && G.scene === 'play' && G.run && !G.run.over) setScene('pause'); });

// ---------------------------------------------------------------- boot scene
const boot = { p: 0, done: false };
function drawBoot() {
  const W = G.W, H = G.H, u = G.ui;
  ctx.fillStyle = '#0b0a12'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.font = `${Math.round(33 * u)}px Galmuri`;
  ctx.lineWidth = 5; ctx.strokeStyle = '#120a1a'; ctx.strokeText('Ember Grove', W / 2, H * 0.42);
  ctx.fillStyle = '#ffb43a'; ctx.fillText('Ember Grove', W / 2, H * 0.42);
  const bw = Math.min(360, W * 0.6) * u, bh = 12 * u, x = (W - bw) / 2, y = H * 0.52;
  ctx.fillStyle = '#1b1430'; ctx.fillRect(x - 3, y - 3, bw + 6, bh + 6);
  ctx.strokeStyle = '#6a4a9a'; ctx.lineWidth = 2; ctx.strokeRect(x - 3, y - 3, bw + 6, bh + 6);
  ctx.fillStyle = '#ffb43a'; ctx.fillRect(x, y, bw * boot.p, bh);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, y, bw * boot.p, bh / 3);
  ctx.font = `${Math.round(11 * u)}px Galmuri`; ctx.fillStyle = '#998ab8';
  ctx.fillText(Math.round(boot.p * 100) + '%', W / 2, y + bh + 18 * u);
  // flickering ember
  const f = 0.6 + Math.sin(G.t * 9) * 0.2 + Math.sin(G.t * 23) * 0.1;
  const gr = ctx.createRadialGradient(W / 2, H * 0.3, 0, W / 2, H * 0.3, 40 * u);
  gr.addColorStop(0, `rgba(255,180,58,${f})`); gr.addColorStop(1, 'rgba(255,180,58,0)');
  ctx.fillStyle = gr; ctx.fillRect(W / 2 - 40 * u, H * 0.3 - 40 * u, 80 * u, 80 * u);
}

async function start() {
  try { await Promise.race([document.fonts.load('16px Galmuri'), new Promise(r => setTimeout(r, 2500))]); } catch { /* font optional */ }
  await assets.loadAll(p => { boot.p = typeof p === 'number' ? (p > 1 ? p / 100 : p) : boot.p; });
  boot.p = 1;
  const s = saveMod.load();
  if (s && !G.save) G.save = s;
  setLang(G.save?.settings?.lang || 'ko');
  boot.done = true;
  setScene('title');
}

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const rdt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now; G.t += rdt;
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  try {
    if (G.scene === 'boot') drawBoot();
    else {
      const run = G.run;
      if (run && G.scene === 'play') {
        world.update(run, rdt);
        if (run.over) { if (run.overT >= 1.5 && !run.ended) setScene('results', world.endRun(run)); }
        else if (run.slowmo <= 0 && run.hitstop <= 0) {
          if (run.pending.levelups > 0) { run.pending.levelups--; setScene('levelup', { options: world.levelupOptions(run) }); }
          else if (run.pending.chests.length) setScene('chest', world.openChest(run));
        }
      }
      ctx.fillStyle = '#0b0a12'; ctx.fillRect(0, 0, G.W, G.H);
      if (run && WORLD_SCENES.has(G.scene)) drawWorld(ctx);
      ui.update(rdt);
      ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
      ui.draw(ctx);
      if (G.scene === 'play') drawTouch(ctx);
    }
  } catch (err) { console.error(err); }
  input.update();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
start();

if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

window.__G = G;
window.__eg = { world, setScene, drawWorld, ui };
