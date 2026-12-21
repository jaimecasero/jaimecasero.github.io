const CACHE_NAME = 'capoeira-v1.10.0';
const ASSETS_TO_CACHE = [
    './capoeira.html',
    './capoeira.js',
    './capoeira.css',
    './capoeira_manifest.json',
    './img/berimbot_192.png',
    './img/berimbot_512.png',
    './audio/gunga-chi.wav',
    './audio/gunga-din.wav',
    './audio/gunga-don.wav',
    './audio/medio-chi.wav',
    './audio/medio-din.wav',
    './audio/medio-don.wav',
    './audio/viola-chi.wav',
    './audio/viola-din.wav',
    './audio/viola-don.wav',
    './audio/atabaqueDak.wav',
    './audio/atabaqueDum.wav',
    './audio/pandeiro-slap.wav',
    './audio/pandeiro-tum.wav',
    './audio/agogo_dom.wav',
    './audio/agogo_dim.wav',
    './audio/palma.wav',
    './audio/metro-1.wav',
    './audio/metro-n.wav',
];

// Install: cache all assets
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            console.log('[SW] Caching all assets');
            return cache.addAll(ASSETS_TO_CACHE);
        })
    );
    // Activate immediately without waiting for old SW to finish
    self.skipWaiting();
});

// Activate: clean up old caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames
                    .filter((name) => name !== CACHE_NAME)
                    .map((name) => {
                        console.log('[SW] Deleting old cache:', name);
                        return caches.delete(name);
                    })
            );
        })
    );
    // Take control of all pages immediately
    self.clients.claim();
});

// Fetch: network first for app code (so updates and new beats show up), cache first for audio/images
self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;
    const isMedia = /\.(wav|png|jpe?g)$/.test(new URL(event.request.url).pathname);
    if (isMedia) {
        event.respondWith(
            caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
                if (response && response.status === 200 && response.type === 'basic') {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                }
                return response;
            }))
        );
        return;
    }
    event.respondWith(
        fetch(event.request).then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
                const copy = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return response;
        }).catch(() => caches.match(event.request, {ignoreSearch: true}))
    );
});
