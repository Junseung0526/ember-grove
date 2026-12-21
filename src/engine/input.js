// Unified input: keyboard, gamepad (polled), mouse/touch pointer and a floating touch joystick (play scene only).
import { G } from '../state.js';

const DEAD = 0.2, KNOB_R = 60;
const KEYMAP = {
  Enter: ['confirm'], NumpadEnter: ['confirm'], Space: ['confirm'],
  Escape: ['back', 'pause'], Backspace: ['back'], KeyP: ['pause'],
  ArrowLeft: ['left'], KeyA: ['left'], ArrowRight: ['right'], KeyD: ['right'],
  ArrowUp: ['up'], KeyW: ['up'], ArrowDown: ['down'], KeyS: ['down'],
};
const PADMAP = { 0: 'confirm', 1: 'back', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const NO_SCROLL = new Set(['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

const keys = new Set(), edges = new Set();
let padPrev = {}, padMove = { x: 0, y: 0 }, stickDir = { x: 0, y: 0 };
const joy = { id: null, bx: 0, by: 0, x: 0, y: 0 };
const mv = { x: 0, y: 0 };

export const input = {
  pointer: { x: -1, y: -1, down: false, clicked: false },
  isTouch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
  lastDevice: 'kb',
  get move() {
    let x = 0, y = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) y -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) y += 1;
    if (x || y) { const l = Math.hypot(x, y); x /= l; y /= l; }
    x += padMove.x; y += padMove.y;
    if (joy.id !== null) { x += (joy.x - joy.bx) / KNOB_R; y += (joy.y - joy.by) / KNOB_R; }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    mv.x = x; mv.y = y;
    return mv;
  },
  pressed(action) { return edges.has(action); },
  update,
  drawTouch,
};

function joyAllowed() { return !G || G.scene === 'play'; }

addEventListener('keydown', e => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.metaKey || e.ctrlKey) return;
  if (NO_SCROLL.has(e.code)) e.preventDefault();
  input.lastDevice = 'kb';
  if (e.repeat) return;
  keys.add(e.code);
  (KEYMAP[e.code] || []).forEach(a => edges.add(a));
});
addEventListener('keyup', e => { if (e.key === 'Meta') keys.clear(); else keys.delete(e.code); });
addEventListener('blur', reset);
document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
function reset() { keys.clear(); joy.id = null; input.pointer.down = false; }

addEventListener('pointerdown', e => {
  const p = input.pointer, touch = e.pointerType !== 'mouse';
  if (touch) { input.isTouch = true; input.lastDevice = 'touch'; } else input.lastDevice = 'kb';
  if (touch && joy.id === null && joyAllowed() && e.clientX < innerWidth * 0.6) {
    joy.id = e.pointerId; joy.bx = joy.x = e.clientX; joy.by = joy.y = e.clientY;
    return; // joystick touches are never clicks
  }
  p.x = e.clientX; p.y = e.clientY; p.down = true; p.clicked = true;
}, { passive: true });
addEventListener('pointermove', e => {
  if (e.pointerId === joy.id) {
    let dx = e.clientX - joy.bx, dy = e.clientY - joy.by;
    const l = Math.hypot(dx, dy);
    if (l > KNOB_R) { dx *= KNOB_R / l; dy *= KNOB_R / l; }
    joy.x = joy.bx + dx; joy.y = joy.by + dy;
    return;
  }
  input.pointer.x = e.clientX; input.pointer.y = e.clientY;
  if (e.pointerType === 'mouse') input.lastDevice = 'kb';
}, { passive: true });
const up = e => { if (e.pointerId === joy.id) joy.id = null; else input.pointer.down = false; };
addEventListener('pointerup', up);
addEventListener('pointercancel', up);

// Block page scroll / pinch zoom / long-press menu while playing.
const block = e => { if (e.cancelable) e.preventDefault(); };
document.addEventListener('touchstart', block, { passive: false });
document.addEventListener('touchmove', block, { passive: false });
document.addEventListener('gesturestart', block, { passive: false });
document.addEventListener('dblclick', block);
document.addEventListener('contextmenu', block);

function pollPad() {
  padMove.x = padMove.y = 0;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let pad = null;
  for (const p of pads) if (p && p.connected) { pad = p; break; }
  if (!pad) { padPrev = {}; return; }
  const now = {};
  let used = false;
  for (const i in PADMAP) {
    const b = pad.buttons[i], on = !!(b && (b.pressed || b.value > 0.5));
    now[i] = on;
    if (on) { used = true; if (!padPrev[i]) edges.add(PADMAP[i]); }
  }
  padPrev = now;
  let x = pad.axes[0] || 0, y = pad.axes[1] || 0, l = Math.hypot(x, y);
  if (l < DEAD) x = y = 0;
  else { const k = Math.min(1, (l - DEAD) / (1 - DEAD)) / l; x *= k; y *= k; used = true; }
  if (now[14]) x -= 1; if (now[15]) x += 1; if (now[12]) y -= 1; if (now[13]) y += 1;
  padMove.x = x; padMove.y = y;
  // stick flicks also navigate menus (edge on crossing 0.5)
  const sx = x > 0.5 ? 1 : x < -0.5 ? -1 : 0, sy = y > 0.5 ? 1 : y < -0.5 ? -1 : 0;
  if (sx && sx !== stickDir.x && !now[14] && !now[15]) edges.add(sx > 0 ? 'right' : 'left');
  if (sy && sy !== stickDir.y && !now[12] && !now[13]) edges.add(sy > 0 ? 'down' : 'up');
  stickDir.x = sx; stickDir.y = sy;
  if (used) input.lastDevice = 'pad';
}

// Called once per frame at frame END: clears one-frame state, then polls the pad for the next frame.
function update() {
  edges.clear();
  input.pointer.clicked = false;
  if (joy.id !== null && !joyAllowed()) joy.id = null;
  try { pollPad(); } catch (e) { /* some browsers throw without permission */ }
}

export function drawTouch(ctx) {
  if (joy.id === null) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(joy.bx, joy.by, KNOB_R, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,180,58,0.10)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,180,58,0.45)'; ctx.stroke();
  const g = ctx.createRadialGradient(joy.x - 6, joy.y - 6, 2, joy.x, joy.y, 28);
  g.addColorStop(0, 'rgba(255,230,160,0.85)'); g.addColorStop(0.6, 'rgba(255,180,58,0.55)'); g.addColorStop(1, 'rgba(255,120,40,0.15)');
  ctx.beginPath(); ctx.arc(joy.x, joy.y, 26, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  ctx.restore();
}
