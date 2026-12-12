// =============================================================================
// sw.js - Service worker: guarda la app completa en el dispositivo para que
// abra sin internet. Estrategia: responde desde la copia guardada y, si hay
// red, la actualiza por detras (la version nueva se ve en la apertura siguiente).
// Al publicar cambios, subir VERSION para descartar la copia vieja.
// =============================================================================
const VERSION = 'r84-0.1.0';
const CACHE = 'ride84coach-' + VERSION;

const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tailwind.css',
  './css/app.css',
  './js/config.js',
  './js/app.js',
  './js/storage.js',
  './js/seed.js',
  './js/sync.js',
  './js/tecnica.js',
  './js/pwa.js',
  './vendor/chart.umd.min.js',
  './vendor/fonts/fonts.css',
  './vendor/fontawesome/css/all.min.css',
  './vendor/fontawesome/webfonts/fa-solid-900.woff2',
  './vendor/fontawesome/webfonts/fa-regular-400.woff2',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './vendor/fonts/Inter-latin.woff2',
  './vendor/fonts/Inter-latin-ext.woff2',
  './vendor/fonts/JetBrainsMono-latin.woff2',
  './vendor/fonts/JetBrainsMono-latin-ext.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ride84coach-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Solo archivos de la propia app; Garmin, proxies y la nube van directo a la red.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/') || url.pathname.includes('/wp-json/') || url.pathname.endsWith('/entrar')) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const fromNetwork = fetch(req)
        .then((resp) => {
          if (resp && resp.ok && resp.type === 'basic') cache.put(req, resp.clone());
          return resp;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(fromNetwork);
        return cached;
      }
      const resp = await fromNetwork;
      if (resp) return resp;
      if (req.mode === 'navigate') {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      return new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })
  );
});
