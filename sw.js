// Service worker: keeps the app itself available offline.
// Raise VERSION on every release (it must match APP in store.js) so phones pick up the new files.
const VERSION = '1.0.1';
const PREFIX = 'wellness-';
const CACHE = PREFIX + VERSION;
const SHELL = ['./', 'index.html', 'styles.css', 'room.js', 'questions.js', 'model.js', 'store.js', 'app.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'one/', 'one/index.html', 'one/one.js', 'one/manifest.webmanifest', 'one/icon-180.png', 'one/icon-192.png', 'one/icon-512.png'];
const fill = () => caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))));

self.addEventListener('install', e => { e.waitUntil(fill().then(() => self.skipWaiting())); });

// Only this app's old copies are removed. Other apps share this address, and their files are theirs.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});

// Another app at this address can delete every saved copy it finds. When this app opens it asks for a check,
// and the copy is put back if it is missing and the files online are still this version.
self.addEventListener('message', e => {
  if (e.data !== 'check-offline-copy') return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const have = await Promise.all(SHELL.map(u => c.match(u)));
    if (have.every(Boolean)) return;
    try {
      const r = await fetch(new Request('sw.js', { cache: 'reload' }));
      if (r.ok && (await r.text()).includes("const VERSION = '" + VERSION + "'")) await fill();
    } catch (err) { /* offline: try again next time */ }
  })());
});
