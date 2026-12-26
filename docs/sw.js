// Garde l'interface en mémoire pour qu'elle s'ouvre vite. Les données de la famille ne sont jamais mises en cache.
const V = 'v10', F = ['./', 'app.js', 'outils.js', 'scan.js', 'lecture.js', 'assistant.js', 'catalogue.js', 'recettes.js', 'dessins.js', 'config.js', 'style.css', 'supabase.js', 'rubik.woff2', 'manifest.webmanifest', 'icone-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Les lecteurs (plusieurs Mo) ne changent qu'avec V : une fois téléchargés, on ne les redemande plus.
  if (e.request.url.includes('/lecteurs/')) return e.respondWith(caches.open(V).then(async k => await k.match(e.request) ?? fetch(e.request).then(r => { if (r.ok) k.put(e.request, r.clone()); return r; })));
  // no-cache : toujours vérifier la dernière version, pour ne jamais mélanger deux versions du site.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
