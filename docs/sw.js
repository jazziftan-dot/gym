// Service Worker: macht die App offline nutzbar.
//
// Bei JEDER Änderung an einer Datei der App:
//   1. VERSION erhöhen (sonst bekommt das iPhone die neue Version nicht)
//   2. neue Dateien in ASSETS eintragen

const VERSION = '0.5.0';
const CACHE_PREFIX = 'gym-'; // Präfix, weil sich alle GitHub-Pages-Projekte die Domain teilen
const CACHE = `${CACHE_PREFIX}${VERSION}`;

const ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'css/styles.css',
  'js/app.js',
  'js/backup.js',
  'js/chart.js',
  'js/config.js',
  'js/db.js',
  'js/exercises.js',
  'js/format.js',
  'js/icons.js',
  'js/nutrition.js',
  'js/profile.js',
  'js/pwa.js',
  'js/stats.js',
  'js/tracking.js',
  'js/pushups.js',
  'js/body.js',
  'js/timer.js',
  'js/ui.js',
  'js/workouts.js',
  'js/views/home.js',
  'js/views/training.js',
  'js/views/training-aktiv.js',
  'js/views/training-auswahl.js',
  'js/views/training-einheit.js',
  'js/views/training-vorlage.js',
  'js/views/uebungen.js',
  'js/views/verlauf.js',
  'js/views/verlauf-uebung.js',
  'js/views/home-liegestuetze.js',
  'js/views/home-koerper.js',
  'js/views/rezepte.js',
  'js/views/einstellungen.js',
  'js/views/profil.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' umgeht den HTTP-Cache von GitHub Pages (10 Minuten)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

// Cache zuerst: schnell und auch ohne Empfang im Gym
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = await cache.match('index.html');
        if (shell) return shell;
      }
      return fetch(request);
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_VERSION') event.ports[0]?.postMessage(VERSION);
});
