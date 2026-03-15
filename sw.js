const VERSION = '2.0.1';
const STATIC_CACHE = 'gestion-static-' + VERSION;
const RUNTIME_CACHE = 'gestion-runtime-' + VERSION;
const OFFLINE_URL = './offline.html';
const CORE_ASSETS = [
    './',
    './index.html',
    './offline.html',
    './manifest.webmanifest',
    './manifest-pc.webmanifest',
    './manifest-mobile.webmanifest',
    './shared/auth.js',
    './shared/config.js',
    './shared/pwa.js',
    './img/logo.webp',
    './img/lpsolutionswithe.webp',
    './img/lpsolutionsblack.webp',
    './pc/index.html',
    './pc/login.html',
    './pc/css/main.css',
    './pc/js/main.js',
    './pc/js/login.js',
    './mobile/index.html',
    './mobile/login.html',
    './mobile/css/mobile-styles.css',
    './mobile/js/mobile-main.js',
    './mobile/js/login.js'
];

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(STATIC_CACHE)
            .then(function (cache) {
                return cache.addAll(CORE_ASSETS);
            })
            .then(function () {
                return self.skipWaiting();
            })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil((async function () {
        const cacheNames = await caches.keys();
        await Promise.all(
            cacheNames
                .filter(function (name) {
                    return name.startsWith('gestion-static-') || name.startsWith('gestion-runtime-');
                })
                .filter(function (name) {
                    return name !== STATIC_CACHE && name !== RUNTIME_CACHE;
                })
                .map(function (name) {
                    return caches.delete(name);
                })
        );
        await self.clients.claim();
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        clients.forEach(function (client) {
            client.postMessage({ type: 'SW_VERSION', version: VERSION });
        });
    })());
});

self.addEventListener('message', function (event) {
    if (!event.data || typeof event.data !== 'object') {
        return;
    }

    if (event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
        return;
    }

    if (event.data.type === 'GET_VERSION' && event.source) {
        event.source.postMessage({ type: 'SW_VERSION', version: VERSION });
    }
});

self.addEventListener('fetch', function (event) {
    const request = event.request;

    if (request.method !== 'GET') {
        return;
    }

    const requestUrl = new URL(request.url);
    if (!isSupportedRuntimeUrl(requestUrl)) {
        return;
    }

    if (requestUrl.origin !== self.location.origin && request.destination !== 'style' && request.destination !== 'script' && request.destination !== 'font' && request.destination !== 'image') {
        return;
    }

    event.respondWith(networkFirst(request));
});

function isSupportedRuntimeUrl(requestUrl) {
    return requestUrl.protocol === 'http:' || requestUrl.protocol === 'https:';
}

async function networkFirst(request) {
    const cache = await caches.open(RUNTIME_CACHE);

    try {
        const networkResponse = await fetch(request, { cache: 'no-store' });
        if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
            cache.put(request, networkResponse.clone());
        }
        return networkResponse;
    } catch (error) {
        const cachedResponse = await cache.match(request) || await caches.match(request);
        if (cachedResponse) {
            return cachedResponse;
        }

        if (request.mode === 'navigate') {
            const offlineResponse = await caches.match(OFFLINE_URL);
            if (offlineResponse) {
                return offlineResponse;
            }
        }

        throw error;
    }
}