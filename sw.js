const CACHE_NAME = 'huerta-urbana-static-v181';
const ASSETS = [
  './',
  './style.min.css?v=8.0',
  './entregaCalendario.js?v=1.0',
  './script.min.js?v=9.0',
  './auth.js?v=59.0',
  './img/favicon.png',
  './img/banners/banner-1-600.webp',
  './img/banners/banner-1-1200.webp',
  './img/categorias/frutas.webp',
  './img/categorias/verduras.webp',
  './img/categorias/huevos.webp',
  './img/categorias/market.webp',
  './manifest.json',
  './img/icon-maskable-192.png',
  './img/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Cacheando assets estáticos');
      return cache.addAll(ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[SW] Borrando caché viejo:', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);

  // 1. Datos externos, Precios, version.json y Firebase Auth: Network Only (Siempre red, nunca caché)
  if (
    url.hostname.includes('script.google.com') ||
    url.pathname === '/api/catalogo' ||
    url.pathname === '/version.json' ||
    url.pathname.startsWith('/__/') ||
    url.search.includes('getPreciosWeb')
  ) {
    e.respondWith(fetch(e.request));
    return;
  }

  // 2. Archivos críticos: Network First (Priorizar red para frescura, fallback a caché si offline)
  const isNetworkFirst = 
    e.request.mode === 'navigate' || 
    url.pathname.endsWith('index.html') || 
    url.pathname === '/' ||
    url.pathname.includes('script.js') ||
    url.pathname.includes('script.min.js') ||
    url.pathname.includes('entregaCalendario.js') ||
    url.pathname.includes('style.css') ||
    url.pathname.includes('style.min.css') ||
    url.pathname.includes('auth.js');

  if (isNetworkFirst) {
    e.respondWith(
      fetch(e.request)
        .catch(() => {
          console.log('[SW] Modo offline: sirviendo desde caché', url.pathname);
          return caches.match(e.request, { ignoreSearch: true }).then((cached) => {
            if (cached) return cached;
            if (e.request.mode === 'navigate') {
              return caches.match('./');
            }
            return cached;
          });
        })
    );
    return;
  }

  // 3. Resto de assets: Cache First (respetar ?v= para cache-busting real de fotos)
  const hasVersionParam = /[?&]v=/.test(url.search || '');
  const matchOpts = hasVersionParam ? { ignoreSearch: false } : { ignoreSearch: true };
  e.respondWith(
    caches.match(e.request, matchOpts).then((response) => {
      return response || fetch(e.request);
    })
  );
});
