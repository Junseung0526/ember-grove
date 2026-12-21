// Network-first for code/pages, cache-first for images/fonts. Bump CACHE on every release.
const CACHE = 'ember-grove-v3';
const PRECACHE = [
  './', 'index.html', 'manifest.webmanifest',
  'src/main.js', 'src/state.js',
  'src/engine/assets.js', 'src/engine/audio.js', 'src/engine/input.js', 'src/engine/save.js', 'src/engine/i18n.js',
  'src/lang/ko.js', 'src/lang/en.js',
  'src/game/content.js', 'src/game/world.js', 'src/game/weapons.js', 'src/game/render.js',
  'src/ui/index.js', 'src/ui/hud.js', 'src/ui/menus.js', 'src/ui/levelup.js', 'src/ui/chest.js', 'src/ui/results.js',
  'src/ui/widgets.js', 'src/ui/tips.js',
  'assets/fonts/galmuri.css', 'assets/fonts/Galmuri11.woff2', 'assets/fonts/Galmuri11-Bold.woff2',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
];

self.addEventListener('install', e => {
  // add individually: a missing file must not abort the whole install
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(PRECACHE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('ember-grove-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const store = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate' || /\.(js|html|css|webmanifest)$/.test(url.pathname)) {
    e.respondWith(fetch(req).then(res => store(req, res)).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => store(req, res))));
});
