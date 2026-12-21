// Global mutable state shared by every module. Shape is frozen by .dev/ARCH.md.
export const G = {
  scene: 'boot',        // 'boot'|'title'|'heroes'|'shop'|'settings'|'play'|'levelup'|'chest'|'pause'|'results'
  W: 0, H: 0, dpr: 1,   // canvas css size; backing store = W*dpr x H*dpr, ctx pre-scaled by dpr
  ui: 1,                // UI scale
  zoom: 1,              // world zoom
  t: 0,                 // real time seconds (always ticks)
  run: null,            // current run (world.newRun) or null
  save: null,           // persistent save (engine/save.js)
  hero: 'keeper',       // selected hero id
};

export const CAPS = { enemies: 300, gems: 400, texts: 150, parts: 700 };
export const SLOTS = 6;          // weapon slots and passive slots
export const FINAL_TIME = 600;   // eclipse wraith spawns at 10:00
