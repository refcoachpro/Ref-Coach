// Ref Coach service worker: makes the app open and work with no signal at the field.
// Bump VERSION whenever you change any app file so phones pick up the update.
const VERSION = 'v2.4.0';
const SHELL_CACHE = `refcoach-shell-${VERSION}`;
const RUNTIME_CACHE = 'refcoach-runtime';

const SHELL = [
    './',
    './index.html',
    './manifest.webmanifest',
    './css/theme.css',
    './css/tailwind.css',
    './css/app.css',
    './js/app.js',
    './js/store.js',
    './js/sync.js',
    './js/refeval.js',
    './js/voice.js',
    './js/gemini.js',
    './js/firebase-config.js',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/apple-touch-icon.png'
];

// Third-party files worth caching for offline use (Firebase SDK, Google Fonts).
const RUNTIME_HOSTS = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k.startsWith('refcoach-shell-') && k !== SHELL_CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    // App shell: stale-while-revalidate (instant load, refreshes in background)
    if (url.origin === self.location.origin) {
        event.respondWith((async () => {
            const cache = await caches.open(SHELL_CACHE);
            const key = req.mode === 'navigate' ? './index.html' : req;
            const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
            const network = fetch(req).then(res => {
                if (res && res.ok) cache.put(key, res.clone());
                return res;
            }).catch(() => null);
            if (cached) { event.waitUntil(network); return cached; }
            return (await network) || (await cache.match('./index.html')) || Response.error();
        })());
        return;
    }

    // Firebase SDK + fonts: cache-first
    if (RUNTIME_HOSTS.includes(url.hostname) && (url.pathname.startsWith('/firebasejs/') || url.hostname.startsWith('fonts.'))) {
        event.respondWith((async () => {
            const cache = await caches.open(RUNTIME_CACHE);
            const cached = await cache.match(req);
            if (cached) return cached;
            try {
                const res = await fetch(req);
                if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
                return res;
            } catch {
                return Response.error();
            }
        })());
    }
    // Everything else (Firestore, Auth) goes straight to the network.
});
