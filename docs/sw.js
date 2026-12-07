// Service Worker: macht die App offline nutzbar.
//
// Bei JEDER Änderung an einer Datei der App:
//   1. VERSION erhöhen (sonst bekommt das iPhone die neue Version nicht)
//   2. neue Dateien in ASSETS eintragen
// Ausnahme: Dateien in data/ (z. B. rezepte.json) – die holt der Service Worker bei jedem
// Öffnen im Hintergrund neu (siehe DATA_PATH). Neue Rezepte und Anleitungen brauchen darum keine neue VERSION.

const VERSION = '0.7.0';
const CACHE_PREFIX = 'gym-'; // Präfix, weil sich alle GitHub-Pages-Projekte die Domain teilen
const CACHE = `${CACHE_PREFIX}${VERSION}`;
const DATA_PATH = '/data/';

const ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'css/styles.css',
  'js/app.js',
  'js/backup.js',
  'js/body-map.js',
  'js/chart.js',
  'js/config.js',
  'js/db.js',
  'js/exercises.js',
  'js/format.js',
  'js/guides.js',
  'js/icons.js',
  'js/muscles.js',
  'js/nutrition.js',
  'js/profile.js',
  'js/pwa.js',
  'js/stats.js',
  'js/tracking.js',
  'js/pushups.js',
  'js/photos.js',
  'js/photo-store.js',
  'js/achievements.js',
  'js/achievement-store.js',
  'js/celebrate.js',
  'js/review.js',
  'js/demo.js',
  'js/body.js',
  'js/recipes.js',
  'js/recipe-store.js',
  'js/sheet.js',
  'js/timer.js',
  'js/ui.js',
  'js/workouts.js',
  'js/views/anleitung.js',
  'js/views/home.js',
  'js/views/training.js',
  'js/views/training-aktiv.js',
  'js/views/training-auswahl.js',
  'js/views/training-einheit.js',
  'js/views/training-vorlage.js',
  'js/views/uebungen.js',
  'js/views/verlauf.js',
  'js/views/verlauf-uebung.js',
  'js/views/verlauf-muskeln.js',
  'js/views/home-liegestuetze.js',
  'js/views/home-koerper.js',
  'js/views/rezepte.js',
  'js/views/rezepte-detail.js',
  'js/views/einstellungen.js',
  'js/views/profil.js',
  'js/views/fotos.js',
  'js/views/fotos-form.js',
  'js/views/fotos-teile.js',
  'js/views/fotos-vergleich.js',
  'js/views/erfolge.js',
  'js/views/rueckblick.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'data/rezepte.json',
  'data/uebungen.json',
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
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes(DATA_PATH)) {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }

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

// Daten: sofort aus dem Cache, gleichzeitig im Hintergrund neu laden – beim nächsten Öffnen aktuell.
// Ohne Cache-Eintrag (oder offline beim ersten Mal) direkt aus dem Netz.
async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  const network = fetch(event.request, { cache: 'no-cache' }).then(async (response) => {
    if (response.ok) await cache.put(event.request, response.clone());
    return response;
  });
  if (!cached) return network;
  event.waitUntil(network.catch(() => {}));
  return cached;
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_VERSION') event.ports[0]?.postMessage(VERSION);
});
