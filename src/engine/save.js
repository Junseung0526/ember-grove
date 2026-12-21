// Persistent save in localStorage: versioned, migrated, and robust to missing/corrupted data.
import { G } from '../state.js';
import { setLang, lang } from './i18n.js';

const KEY = 'emberGrove.save', VERSION = 1;

function defaults() {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    v: VERSION, gold: 0, shop: {}, heroes: { keeper: true }, best: { time: 0, kills: 0, level: 0 },
    runs: 0, wins: 0, totalKills: 0, seenTips: {},
    settings: { master: 0.8, music: 0.6, sfx: 0.8, shake: reduced ? 0.3 : 0.7, flash: true, dmgNumbers: true, lang: lang(), fullscreen: false },
  };
}

// Fill missing keys from defaults, drop values of the wrong type (keeps saves usable after bad edits).
function merge(def, src) {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return def;
  const out = { ...src };
  for (const k in def) {
    const d = def[k], s = src[k];
    if (d && typeof d === 'object') out[k] = Object.keys(d).length ? merge(d, s) : (s && typeof s === 'object' ? s : d);
    else if (typeof s !== typeof d) out[k] = d;
  }
  return out;
}

const MIGRATIONS = {
  // 0: s => { ...; s.v = 1; return s; },  // add steps here when the shape changes
};

function migrate(s) {
  let v = typeof s.v === 'number' ? s.v : 0;
  while (v < VERSION) { if (MIGRATIONS[v]) s = MIGRATIONS[v](s); v++; s.v = v; }
  return s;
}

export function load() {
  let data = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) data = migrate(JSON.parse(raw));
  } catch (e) { console.warn('[save] unreadable save, starting fresh', e); data = null; }
  G.save = merge(defaults(), data);
  G.save.v = VERSION;
  setLang(G.save.settings.lang);
  return G.save;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(G.save)); return true; } catch (e) { return false; }
}

// Wipes progress but keeps settings (language, volume, accessibility).
export function resetSave() {
  const settings = G.save && G.save.settings;
  G.save = defaults();
  if (settings) G.save.settings = merge(G.save.settings, settings);
  save();
  return G.save;
}
