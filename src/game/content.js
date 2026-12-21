// All gameplay data tables. Text lives in i18n (weapon.<id>.name etc).
// Weapon stats: base + cumulative perLv deltas (additive), then scaled by player stats in world.weaponStats().
//   dmg: damage per hit, cd: seconds between casts, count: projectiles/arcs/beams, speed: px/s (or rad/s for orbit),
//   area: size multiplier, pierce: extra hits (bounces for wisp), dur: lifetime seconds.

export const WEAPONS = {
  swing: { icon: 'w_swing', maxLv: 8, evolveWith: 'oil', evolvesTo: 'halo', color: '#ffb43a',
    base: { dmg: 20, cd: 1.2, count: 1, speed: 0, area: 1, pierce: 99, dur: 0.22 },
    perLv: [{ dmg: 8 }, { count: 1 }, { area: 0.2 }, { dmg: 8, cd: -0.12 }, { area: 0.2 }, { count: 1 }, { dmg: 14, cd: -0.12 }] },
  dart: { icon: 'w_dart', maxLv: 8, evolveWith: 'flint', evolvesTo: 'meteor', color: '#ff8a2a',
    base: { dmg: 13, cd: 0.85, count: 1, speed: 470, area: 1, pierce: 0, dur: 1.4 },
    perLv: [{ count: 1 }, { dmg: 5 }, { cd: -0.12 }, { count: 1, pierce: 1 }, { dmg: 6 }, { count: 1 }, { dmg: 9, pierce: 1 }] },
  orbit: { icon: 'w_orbit', maxLv: 8, evolveWith: 'wick', evolvesTo: 'swarm', color: '#d8ff6a',
    base: { dmg: 13, cd: 1.5, count: 2, speed: 3.2, area: 1, pierce: 99, dur: 3.5 },
    perLv: [{ count: 1 }, { dmg: 5 }, { area: 0.2, speed: 0.5 }, { count: 1 }, { dur: 1.5, dmg: 4 }, { count: 1 }, { dmg: 7, area: 0.2, dur: 1 }] },
  lance: { icon: 'w_lance', maxLv: 8, evolveWith: 'shade', evolvesTo: 'fullmoon', color: '#bfe4ff',
    base: { dmg: 24, cd: 1.7, count: 1, speed: 0, area: 1, pierce: 99, dur: 0.3 },
    perLv: [{ dmg: 9 }, { count: 1 }, { area: 0.2 }, { cd: -0.25 }, { dmg: 13 }, { count: 1 }, { dmg: 18, area: 0.25 }] },
  patch: { icon: 'w_patch', maxLv: 8, evolveWith: null, evolvesTo: null, color: '#ff5a2a',
    base: { dmg: 7, cd: 2.4, count: 1, speed: 0, area: 1, pierce: 99, dur: 3 },
    perLv: [{ count: 1 }, { dmg: 3 }, { area: 0.2 }, { dur: 1, count: 1 }, { dmg: 4 }, { cd: -0.45 }, { count: 1, dmg: 3, area: 0.2 }] },
  torch: { icon: 'w_torch', maxLv: 8, evolveWith: null, evolvesTo: null, color: '#ffa03a',
    base: { dmg: 26, cd: 1.9, count: 1, speed: 1, area: 1, pierce: 99, dur: 0.6 },
    perLv: [{ dmg: 8 }, { count: 1 }, { area: 0.2 }, { cd: -0.25 }, { count: 1 }, { dmg: 12 }, { count: 1, area: 0.25 }] },
  bell: { icon: 'w_nova', maxLv: 8, evolveWith: null, evolvesTo: null, color: '#ffe9a0',
    base: { dmg: 15, cd: 2.8, count: 1, speed: 0, area: 1, pierce: 99, dur: 0.55 },
    perLv: [{ dmg: 6 }, { area: 0.2 }, { cd: -0.3 }, { count: 1 }, { dmg: 9, area: 0.15 }, { cd: -0.3 }, { dmg: 13, count: 1 }] },
  wisp: { icon: 'w_wisp', maxLv: 8, evolveWith: null, evolvesTo: null, color: '#8ad8ff',
    base: { dmg: 11, cd: 1.5, count: 1, speed: 300, area: 1, pierce: 2, dur: 3.2 },
    perLv: [{ pierce: 1 }, { dmg: 4 }, { count: 1 }, { pierce: 2 }, { dmg: 5, speed: 60 }, { count: 1 }, { dmg: 8, pierce: 2 }] },
};

export const EVOLUTIONS = {
  halo: { icon: 'e_halo', from: 'swing', needs: 'oil', color: '#ffcf4a',
    base: { dmg: 24, cd: 1.1, count: 1, speed: 0, area: 1, pierce: 99, dur: 0.25 } },
  swarm: { icon: 'e_swarm', from: 'orbit', needs: 'wick', color: '#fff3a0',
    base: { dmg: 22, cd: 0.7, count: 8, speed: 3.6, area: 1.25, pierce: 99, dur: 0 } },
  fullmoon: { icon: 'e_moon', from: 'lance', needs: 'shade', color: '#dff0ff',
    base: { dmg: 40, cd: 1.3, count: 8, speed: 0.6, area: 1.2, pierce: 99, dur: 0.35 } },
  meteor: { icon: 'e_meteor', from: 'dart', needs: 'flint', color: '#ff6a2a',
    base: { dmg: 55, cd: 0.8, count: 4, speed: 0, area: 1, pierce: 99, dur: 0.55 } },
};

// stat keys: dmg, dur, area, cd (multiplier, lower = faster), speed, magnet, armor, regen, luck
export const PASSIVES = {
  oil:     { icon: 'p_oil',     maxLv: 5, stat: 'dmg',    perLv: 0.08 },
  wick:    { icon: 'p_wick',    maxLv: 5, stat: 'dur',    perLv: 0.10 },
  shade:   { icon: 'p_shade',   maxLv: 5, stat: 'area',   perLv: 0.08 },
  flint:   { icon: 'p_flint',   maxLv: 5, stat: 'cd',     perLv: -0.06 },
  moth:    { icon: 'p_moth',    maxLv: 5, stat: 'speed',  perLv: 0.08 },
  compass: { icon: 'p_compass', maxLv: 5, stat: 'magnet', perLv: 0.20 },
  moss:    { icon: 'p_moss',    maxLv: 5, stat: 'armor',  perLv: 1, extra: { regen: 0.2 } },
  acorn:   { icon: 'p_acorn',   maxLv: 5, stat: 'luck',   perLv: 0.10 },
};

// bonus: dmg/area/cd/speed/magnet/luck as fractions, maxhp/armor/regen as flat.
// tint/light: used when the hero has no dedicated art (player sprite is recoloured) and for the lantern glow.
export const HEROES = {
  keeper:  { sprite: 'player', anim: { walk: 'player_walk', cast: 'player_cast', hurt: 'player_hurt' }, weapon: 'dart',
    bonus: { regen: 0.3, maxhp: 10 }, unlock: null, light: '#ffa050' },
  firefly: { sprite: 'hero_firefly', anim: { walk: 'hero_firefly_walk' }, weapon: 'orbit',
    bonus: { speed: 0.10, magnet: 0.25, regen: 0.2, dmg: 0.10 }, unlock: { gold: 300 }, tint: '#d8ff6a', light: '#d8ff80' },
  moon:    { sprite: 'hero_moon', anim: { walk: 'hero_moon_walk' }, weapon: 'lance',
    bonus: { area: 0.10, cd: -0.05 }, unlock: { gold: 600 }, tint: '#9fc8ff', light: '#a0c8ff' },
  wood:    { sprite: 'hero_wood', anim: { walk: 'hero_wood_walk' }, weapon: 'swing',
    bonus: { maxhp: 40, armor: 2 }, unlock: { gold: 900 }, tint: '#9ad070', light: '#ffc070' },
};

// Enemy archetypes. r = collision radius, size = draw height, mass scales knockback (higher = less).
// ai: chase | wobble | erratic | ranged | lunge | charge | boss | eclipse.  fb: fallback art if sprite missing.
export const ENEMIES = {
  slime:  { hp: 12,  spd: 52,  size: 46,  dmg: 7,  xp: 1,  r: 17, mass: 1,   ai: 'chase' },
  bat:    { hp: 9,   spd: 104, size: 42,  dmg: 5,  xp: 1,  r: 14, mass: 0.8, ai: 'wobble', fly: 26 },
  shroom: { hp: 30,  spd: 60,  size: 52,  dmg: 9,  xp: 2,  r: 19, mass: 1.2, ai: 'chase' },
  wisp:   { hp: 24,  spd: 52,  size: 48,  dmg: 7,  xp: 3,  r: 17, mass: 0.9, ai: 'ranged', fly: 18 },
  moth:   { hp: 16,  spd: 138, size: 44,  dmg: 6,  xp: 2,  r: 15, mass: 0.7, ai: 'erratic', fly: 22, fb: { sprite: 'bat', tint: '#e8c46a' } },
  wolf:   { hp: 42,  spd: 92,  size: 58,  dmg: 11, xp: 3,  r: 21, mass: 1.3, ai: 'lunge', fb: { sprite: 'beetle', tint: '#9a9ab8' } },
  beetle: { hp: 80,  spd: 44,  size: 62,  dmg: 12, xp: 4,  r: 25, mass: 2.5, ai: 'chase', facesRight: true },
  golem:  { hp: 200, spd: 34,  size: 78,  dmg: 18, xp: 8,  r: 31, mass: 5,   ai: 'chase' },
  knight: { hp: 330, spd: 40,  size: 74,  dmg: 22, xp: 10, r: 28, mass: 6,   ai: 'charge', fb: { sprite: 'golem', tint: '#7a7ad8' } },
  boss:   { hp: 1900, spd: 44, size: 200, dmg: 26, xp: 80, r: 74, mass: 99, ai: 'boss', boss: true },
  eclipse:{ hp: 7500, spd: 58, size: 220, dmg: 32, xp: 0,  r: 78, mass: 99, ai: 'eclipse', boss: true, final: true,
    fb: { sprite: 'boss', tint: '#8a5ad8' } },
};

// Spawn director. alive = target enemy count (linear between keys), sawtooth dips on boss events.
export const DIRECTOR = {
  alive: [[0, 18], [60, 35], [120, 60], [150, 30], [240, 100], [300, 145], [420, 200], [450, 120], [540, 270], [600, 270]],
  bossTrim: 30,            // alive target while a boss is up (sawtooth dip)
  finalTrim: 45,           // after the eclipse spawns
  hpPerMin: 0.05,
  hpPerMin2: 0.03,         // quadratic term: late-game builds snowball, so does the horde
  dmgPerMin: 0.08,
  ramp: 4,                 // alive target regrowth per second after a boss dip
  breather: 8,             // seconds of low density after a (non-final) boss dies
  // [from second, type, weight]; weights fade in, earliest types fade out later
  mix: [
    [0, 'slime', 10], [20, 'bat', 7], [55, 'shroom', 7], [90, 'wisp', 4], [110, 'moth', 6],
    [140, 'beetle', 5], [180, 'wolf', 5], [220, 'golem', 3], [330, 'knight', 2],
  ],
  fadeOut: { slime: 300, bat: 420 },      // weight halves after this time
  elites: { first: 70, every: 60, wave: 300, waveCount: 5 },
  bosses: [[150, 'boss'], [450, 'boss'], [600, 'eclipse']],
  events: [[210, 'batline', 40], [360, 'slimering', 80], [510, 'batline', 60]],
};

export const xpNeed = lv => Math.floor(5 + lv * 3 + lv * lv * 0.5 + lv * lv * lv * 0.02);

export const SHOP = {
  might:   { icon: 'up_damage', maxLv: 5, cost: [60, 120, 220, 360, 550], stat: 'dmg',    per: 0.08 },
  vigor:   { icon: 'up_hp',     maxLv: 5, cost: [50, 100, 180, 300, 460], stat: 'maxhp',  per: 15 },
  haste:   { icon: 'up_rate',   maxLv: 5, cost: [80, 160, 280, 440, 650], stat: 'cd',     per: -0.04 },
  swift:   { icon: 'up_speed',  maxLv: 5, cost: [40, 90, 160, 260, 400],  stat: 'speed',  per: 0.04 },
  greed:   { icon: 'coin',      maxLv: 5, cost: [70, 140, 240, 380, 560], stat: 'greed',  per: 0.10 },
  magnet:  { icon: 'up_magnet', maxLv: 5, cost: [30, 70, 130, 210, 320],  stat: 'magnet', per: 0.10 },
  luck:    { icon: 'p_acorn',   maxLv: 5, cost: [60, 130, 230, 370, 560], stat: 'luck',   per: 0.06 },
  revival: { icon: 'up_heal',   maxLv: 1, cost: [700],                   stat: 'revives', per: 1 },
  reroll:  { icon: 'up_multi',  maxLv: 3, cost: [120, 300, 600],          stat: 'rerolls', per: 1 },
  banish:  { icon: 'up_pierce', maxLv: 3, cost: [150, 350, 700],          stat: 'banishes', per: 1 },
  insight: { icon: 'up_orbit',  maxLv: 1, cost: [900],                   stat: 'choices', per: 1 },
};

export const RARITY = {
  // base chances (scaled by luck); levels = how many weapon/passive levels the card grants
  chance: { legend: 0.006, epic: 0.025, rare: 0.08 },
  levels: { common: 1, rare: 2, epic: 3, legend: 4 },
  color: { common: '#c8c8d8', rare: '#3ad6ff', epic: '#c46aff', legend: '#ffb43a' },
};

export const GEM_TIERS = [ // by xp value
  { max: 2.99, tint: null, size: 20 },
  { max: 9.99, tint: '#5aff7a', size: 24 },
  { max: Infinity, tint: '#ff4a5a', size: 30 },
];
