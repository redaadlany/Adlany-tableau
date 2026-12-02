// Adlany's Board — cache bach l-app t7el 7ta bla internet
const CACHE = 'adb-v4';
const SHELL = ['./', './index.html', './style.css', './app.js', './config.js', './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname.includes('googleapis.com') && !u.hostname.includes('fonts')) return;
  if (u.hostname.includes('firebaseapp.com') || u.hostname.includes('identitytoolkit')) return;
  e.respondWith(
    fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)).catch(() => {}); return r; })
      .catch(() => caches.match(e.request))
  );
});
