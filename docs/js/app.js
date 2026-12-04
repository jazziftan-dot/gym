// Einstiegspunkt: Tab-Navigation (Hash-Router), Start der Datenbank und des Service Workers

import { ensureFirstUse, getBackupStatus } from './backup.js';
import { openDB } from './db.js';
import { icons } from './icons.js';
import { getProfile } from './profile.js';
import { registerServiceWorker, requestPersistentStorage } from './pwa.js';
import * as home from './views/home.js';
import * as training from './views/training.js';
import * as verlauf from './views/verlauf.js';
import * as rezepte from './views/rezepte.js';
import * as einstellungen from './views/einstellungen.js';
import * as profil from './views/profil.js';

const ROUTES = [
  { id: 'home', label: 'Home', icon: icons.home, view: home },
  { id: 'training', label: 'Training', icon: icons.dumbbell, view: training },
  { id: 'verlauf', label: 'Verlauf', icon: icons.chart, view: verlauf },
  { id: 'rezepte', label: 'Rezepte', icon: icons.utensils, view: rezepte },
  { id: 'einstellungen', label: 'Einstellungen', icon: icons.settings, view: einstellungen },
  // Ohne eigenen Tab; parent bestimmt, welcher Tab hervorgehoben wird
  { id: 'profil', label: 'Profil', view: profil, tab: false, parent: 'einstellungen' },
];
const DEFAULT_ROUTE = 'home';

/** Erster Start: ohne Profil gibt es nur den Willkommens-Bildschirm */
const ONBOARDING = { id: 'willkommen', label: 'Willkommen', view: profil };

const $view = document.getElementById('view');
const $title = document.getElementById('view-title');
const $tabbar = document.getElementById('tabbar');

/** Wird an jede Ansicht übergeben */
const ctx = {
  navigate: (id) => {
    const hash = `#/${id}`;
    if (window.location.hash === hash) renderRoute(); // gleicher Hash löst kein hashchange aus
    else window.location.hash = hash;
  },
  refresh: async () => {
    await renderRoute();
    await updateBackupBadge();
  },
  updateBackupBadge: () => updateBackupBadge(),
};

function currentRouteId() {
  const id = window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return ROUTES.some((route) => route.id === id) ? id : DEFAULT_ROUTE;
}

function renderTabbar() {
  $tabbar.innerHTML = ROUTES.filter((route) => route.tab !== false).map(
    (route) => `<a class="tab" href="#/${route.id}" data-route="${route.id}">${route.icon}<span>${route.label}</span></a>`,
  ).join('');

  // Erneutes Tippen auf den aktiven Tab scrollt nach oben (wie bei iOS-Apps)
  $tabbar.addEventListener('click', (event) => {
    const tab = event.target.closest('.tab');
    if (tab && window.location.hash === `#/${tab.dataset.route}`) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}

let renderCounter = 0;

async function renderRoute() {
  const token = ++renderCounter;
  const hasProfile = Boolean(await getProfile());
  if (token !== renderCounter) return;

  const route = hasProfile ? ROUTES.find((r) => r.id === currentRouteId()) : ONBOARDING;
  const activeTab = route.parent ?? route.id;

  $tabbar.hidden = !hasProfile;
  $title.textContent = route.label;
  document.title = `${route.label} · Gym`;
  for (const tab of $tabbar.querySelectorAll('.tab')) {
    if (tab.dataset.route === activeTab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }

  // Ansicht ausserhalb des DOM aufbauen und erst dann einsetzen,
  // damit schnelles Tab-Wechseln keine alten Inhalte einblendet.
  const page = document.createElement('div');
  page.className = 'page';
  try {
    await route.view.render(page, ctx);
  } catch (err) {
    console.error(err);
    page.innerHTML = `<section class="card"><h2 class="card__title">Fehler</h2><p class="card__text">Diese Ansicht konnte nicht geladen werden.</p></section>`;
  }
  if (token !== renderCounter) return;

  $view.replaceChildren(page);
  window.scrollTo(0, 0);
}

async function updateBackupBadge() {
  try {
    const { due } = await getBackupStatus();
    const tab = $tabbar.querySelector('[data-route="einstellungen"]');
    tab.classList.toggle('tab--alert', due);
    tab.setAttribute('aria-label', due ? 'Einstellungen – Backup fällig' : 'Einstellungen');
  } catch (err) {
    console.warn('Backup-Status nicht verfügbar:', err);
  }
}

async function init() {
  renderTabbar();
  window.addEventListener('hashchange', renderRoute);

  try {
    await openDB();
    await ensureFirstUse();
  } catch (err) {
    console.error(err);
    $view.innerHTML = `<div class="page"><section class="card"><h2 class="card__title">Speicher nicht verfügbar</h2><p class="card__text">Die App kann keine Daten speichern. Im privaten Modus von Safari funktioniert das nicht.</p></section></div>`;
    return;
  }

  requestPersistentStorage();
  await renderRoute();
  await updateBackupBadge();

  // Tage vergehen, während die App im Hintergrund liegt
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') updateBackupBadge();
  });

  registerServiceWorker();
}

init();
