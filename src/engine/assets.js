// Asset loader: magenta-keyed sprites, animation strips split into frames, cached flash/tint variants.
// Every name in MANIFEST is tried; missing files resolve to null silently (one console.info summary).

// Files currently in assets/ + names from .dev/ASSETS_PENDING.txt (may appear later).
export const MANIFEST = [
  'bat', 'bat_move', 'beetle', 'beetle_move', 'boss', 'boss_attack', 'boss_move', 'bush', 'chest', 'chest_anim',
  'coin', 'coin_anim', 'darkbolt', 'darkbolt_anim', 'fireball', 'fireball_anim', 'flowers', 'gem', 'gem_anim',
  'golem', 'golem_move', 'ground', 'heart', 'lamp', 'lamp_anim', 'logo', 'magnet', 'pine', 'player', 'player_cast',
  'player_hurt', 'player_walk', 'rock', 'shroom', 'shroom_move', 'slime', 'slime_move', 'stump', 'titlebg', 'tree',
  'up_damage', 'up_heal', 'up_hp', 'up_magnet', 'up_multi', 'up_orbit', 'up_pierce', 'up_rate', 'up_speed',
  'w_nova', 'wisp', 'wisp_attack', 'wisp_move',
  // pending
  'w_swing', 'w_dart', 'w_orbit', 'w_lance', 'w_patch', 'w_torch', 'w_wisp', 'e_halo', 'e_swarm', 'e_moon', 'e_meteor',
  'p_oil', 'p_wick', 'p_shade', 'p_flint', 'p_moth', 'p_compass', 'p_moss', 'p_acorn', 'hero_firefly', 'hero_moon',
  'hero_wood', 'wolf', 'moth', 'knight', 'eclipse', 'moonbeam', 'torch', 'cinder', 'explosion', 'meteor',
];

// Frame counts per strip (from v1); unknown strips default to 4.
const ANIM_FRAMES = {
  player_walk: 4, player_cast: 3, player_hurt: 2, slime_move: 4, bat_move: 4, shroom_move: 4, wisp_move: 4, wisp_attack: 3,
  beetle_move: 4, golem_move: 4, boss_move: 4, boss_attack: 3, fireball_anim: 4, darkbolt_anim: 4, gem_anim: 4,
  coin_anim: 4, lamp_anim: 3, chest_anim: 3,
};
const STRIP_RE = /_(walk|cast|hurt|move|attack|anim)$/;
const UNKEYED = new Set(['ground', 'titlebg']);

const IMG = {}, ANIM = {};
const flashCache = new Map(), tintCache = new Map(), flashByCanvas = new WeakMap();

function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }

function loadImage(src) {
  return new Promise(ok => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });
}

// Remove magenta background with soft alpha, despill fringes, crop to visible content (+1px pad for smooth sampling).
export function keyMagenta(img) {
  const w = img.width, h = img.height, c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h), p = d.data, n = w * h;
  // Flood-fill the background: start from magenta-ish border pixels and any pure magenta (enclosed holes),
  // spread through magenta-ish pixels. Purple shading inside a sprite is never touched.
  const mag = new Uint8Array(n), bg = new Uint8Array(n), stack = [];
  for (let k = 0; k < n; k++) {
    const i = k * 4, r = p[i], b = p[i + 2], m = Math.min(r, b) - p[i + 1];
    if (m > 24 && r >= 70 && b >= 70) mag[k] = m > 105 && r > 140 && b > 140 ? 2 : 1;
  }
  for (let k = 0; k < n; k++) {
    const x = k % w, y = (k / w) | 0;
    if (mag[k] === 2 || (mag[k] && (x === 0 || y === 0 || x === w - 1 || y === h - 1))) { bg[k] = 1; stack.push(k); }
  }
  while (stack.length) {
    const k = stack.pop(), x = k % w;
    if (x > 0 && mag[k - 1] && !bg[k - 1]) { bg[k - 1] = 1; stack.push(k - 1); }
    if (x < w - 1 && mag[k + 1] && !bg[k + 1]) { bg[k + 1] = 1; stack.push(k + 1); }
    if (k >= w && mag[k - w] && !bg[k - w]) { bg[k - w] = 1; stack.push(k - w); }
    if (k < n - w && mag[k + w] && !bg[k + w]) { bg[k + w] = 1; stack.push(k + w); }
  }
  for (let k = 0; k < n; k++) {
    if (!bg[k]) continue;
    const i = k * 4, r = p[i], gg = p[i + 1], b = p[i + 2], m = Math.min(r, b) - gg; // magenta strength
    if (mag[k] === 2) { p[i + 3] = 0; continue; }
    // smoothstep alpha ramp between weak and strong magenta
    let s = Math.min(1, (m - 24) / 81); s = s * s * (3 - 2 * s);
    p[i + 3] = Math.round(p[i + 3] * (1 - s));
    const lim = gg + 18; // despill: pull red/blue back toward green so edges don't glow pink
    if (r > lim) p[i] = lim + (r - lim) * (1 - s) * 0.35;
    if (b > lim) p[i + 2] = lim + (b - lim) * (1 - s) * 0.35;
  }
  // Second pass: opaque pixels touching transparency get a light despill + alpha soften (kills 1px pink halos).
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const a = new Uint8Array(n);
  for (let k = 0; k < n; k++) a[k] = p[k * 4 + 3];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x, i = k * 4;
    if (a[k] <= 20) continue;
    const edge = (x > 0 && a[k - 1] < 20) || (x < w - 1 && a[k + 1] < 20) || (y > 0 && a[k - w] < 20) || (y < h - 1 && a[k + w] < 20);
    if (edge) {
      const r = p[i], gg = p[i + 1], b = p[i + 2];
      if (Math.min(r, b) - gg > 10) { const lim = gg + 10; if (r > lim) p[i] = lim; if (b > lim) p[i + 2] = lim; p[i + 3] = p[i + 3] * 0.8; }
    }
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  g.putImageData(d, 0, 0);
  if (x1 < 0) return canvas(1, 1);
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1);
  const o = canvas(x1 - x0 + 1, y1 - y0 + 1);
  o.getContext('2d').drawImage(c, -x0, -y0);
  return o;
}

// Split a keyed strip (one row of n poses) at empty columns; equal split if gaps aren't clean.
// All frames share one width, centred on each pose, so bottom-centre anchoring doesn't jitter.
export function splitStrip(c, n) {
  const w = c.width, h = c.height, p = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, occ = new Uint8Array(w);
  for (let x = 0; x < w; x++) { let k = 0; for (let y = 0; y < h; y++) if (p[(y * w + x) * 4 + 3] > 20 && ++k > 1) break; occ[x] = k > 1 ? 1 : 0; }
  let runs = [], s = -1;
  for (let x = 0; x < w; x++) { if (occ[x] && s < 0) s = x; if (!occ[x] && s >= 0) { runs.push([s, x]); s = -1; } }
  if (s >= 0) runs.push([s, w]);
  runs = runs.filter(r => r[1] - r[0] > w * 0.02);
  while (runs.length > n) { // merge the pair with the smallest gap (stray bits of one pose)
    let bi = 0, bg = 1e9;
    for (let i = 0; i < runs.length - 1; i++) { const gp = runs[i + 1][0] - runs[i][1]; if (gp < bg) { bg = gp; bi = i; } }
    runs.splice(bi, 2, [runs[bi][0], runs[bi + 1][1]]);
  }
  if (runs.length < n) runs = Array.from({ length: n }, (_, i) => [Math.round(i * w / n), Math.round((i + 1) * w / n)]);
  const fw = Math.max(...runs.map(r => r[1] - r[0]));
  return runs.map(([a, b]) => {
    const o = canvas(fw, h);
    o.getContext('2d').drawImage(c, -Math.round((a + b) / 2 - fw / 2), 0);
    return o;
  });
}

export async function loadAll(onProgress) {
  let done = 0;
  const missing = [], total = MANIFEST.length;
  const tick = () => { done++; if (onProgress) try { onProgress(done / total); } catch (e) { console.error(e); } };
  if (onProgress) onProgress(0);
  await Promise.all(MANIFEST.map(async name => {
    const im = await loadImage(`assets/${name}.png`);
    try {
      if (!im) missing.push(name);
      else if (UNKEYED.has(name)) IMG[name] = im;
      else if (STRIP_RE.test(name)) {
        const fr = splitStrip(keyMagenta(im), ANIM_FRAMES[name] || 4);
        ANIM[name] = fr; IMG[name] = fr[0];
      } else IMG[name] = keyMagenta(im);
    } catch (e) { console.warn('asset failed', name, e); }
    tick();
  }));
  console.info(`[assets] loaded ${total - missing.length}/${total}` + (missing.length ? `; missing (fallbacks): ${missing.join(', ')}` : ''));
}

export function img(name) { return IMG[name] || null; }
export function frames(name) { return ANIM[name] || null; }
export function has(name) { return !!(IMG[name] || ANIM[name]); }

function white(c) {
  const o = canvas(c.width, c.height), g = o.getContext('2d');
  g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height);
  return o;
}

// White silhouette for hit flash. Accepts an asset name or a canvas (e.g. an animation frame).
export function flash(src) {
  if (typeof src === 'string') {
    if (flashCache.has(src)) return flashCache.get(src);
    const c = IMG[src]; if (!c) return null;
    const f = white(c); flashCache.set(src, f); return f;
  }
  if (!src) return null;
  let f = flashByCanvas.get(src);
  if (!f) { f = white(src); flashByCanvas.set(src, f); }
  return f;
}

// Colour-multiplied copy that keeps shading and alpha (for elites, missing-art fallbacks, gem tiers).
export function tinted(name, color) {
  const key = name + '|' + color;
  if (tintCache.has(key)) return tintCache.get(key);
  const c = IMG[name]; if (!c) return null;
  const o = canvas(c.width, c.height), g = o.getContext('2d');
  g.drawImage(c, 0, 0);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, o.width, o.height);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(c, 0, 0);
  tintCache.set(key, o); return o;
}
