// Einstiegspunkt: Tab-Navigation (Hash-Router), Start der Datenbank und des Service Workers

import { checkAchievements, scheduleAchievementCheck, setUnlockHandler } from './achievement-store.js';
import { ensureFirstUse, getBackupStatus } from './backup.js';
import { celebrate } from './celebrate.js';
import { getSetting, onDataChange, openDB } from './db.js';
import { icons } from './icons.js';
import { getProfile } from './profile.js';
import { registerServiceWorker, requestPersistentStorage } from './pwa.js';
import * as home from './views/home.js';
import * as training from './views/training.js';
import * as verlauf from './views/verlauf.js';
import * as rezepte from './views/rezepte.js';
import * as einstellungen from './views/einstellungen.js';
import * as profil from './views/profil.js';
import * as uebungen from './views/uebungen.js';
import * as fotos from './views/fotos.js';
import * as erfolge from './views/erfolge.js';
import * as rueckblick from './views/rueckblick.js';

const ROUTES = [
  { id: 'home', label: 'Home', icon: icons.home, view: home },
  { id: 'training', label: 'Training', icon: icons.dumbbell, view: training },
  { id: 'verlauf', label: 'Verlauf', icon: icons.chart, view: verlauf },
  { id: 'rezepte', label: 'Rezepte', icon: icons.utensils, view: rezepte },
  { id: 'einstellungen', label: 'Einstellungen', icon: icons.settings, view: einstellungen },
  // Ohne eigenen Tab; parent bestimmt, welcher Tab hervorgehoben wird
  { id: 'profil', label: 'Profil', view: profil, tab: false, parent: 'einstellungen' },
  { id: 'uebungen', label: 'Übungen', view: uebungen, tab: false, parent: 'training' },
  { id: 'fotos', label: 'Progress-Fotos', view: fotos, tab: false, parent: 'home' },
  { id: 'erfolge', label: 'Erfolge', view: erfolge, tab: false, parent: 'home' },
  { id: 'rueckblick', label: 'Rückblick', view: rueckblick, tab: false, parent: 'verlauf' },
];
const DEFAULT_ROUTE = 'home';

/** Erster Start: ohne Profil gibt es nur den Willkommens-Bildschirm */
const ONBOARDING = { id: 'willkommen', label: 'Willkommen', view: profil };

const $view = document.getElementById('view');
const $title = document.getElementById('view-title');
const $back = document.getElementById('view-back');
const $tabbar = document.getElementById('tabbar');

/**
 * Wird an jede Ansicht übergeben.
 * navigate('training/vorlage/abc') wechselt zu #/training/vorlage/abc.
 * setTitle/setBack gibt es pro Darstellung (siehe renderRoute).
 */
const ctx = {
  navigate: (path) => {
    const hash = `#/${path}`;
    if (window.location.hash === hash) renderRoute(); // gleicher Hash löst kein hashchange aus
    else window.location.hash = hash;
  },
  refresh: async () => {
    await renderRoute();
    await updateBadges();
  },
  updateBadges: () => updateBadges(),
};

/** #/training/vorlage/abc?neu=1 → { id: 'training', params: ['vorlage', 'abc'], query } */
function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, queryString = ''] = raw.split('?');
  const [id = '', ...params] = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { id, params, query: new URLSearchParams(queryString) };
}

function renderTabbar() {
  $tabbar.innerHTML = ROUTES.filter((route) => route.tab !== false).map(
    (route) => `<a class="tab" href="#/${route.id}" data-route="${route.id}">${route.icon}<span>${route.label}</span></a>`,
  ).join('');

  $back.addEventListener('click', () => {
    if ($back.dataset.target) ctx.navigate($back.dataset.target);
  });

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

  const { id, params, query } = parseHash();
  const known = ROUTES.find((r) => r.id === id);
  const route = !hasProfile ? ONBOARDING : (known ?? ROUTES.find((r) => r.id === DEFAULT_ROUTE));
  const activeTab = route.parent ?? route.id;

  $tabbar.hidden = !hasProfile;
  setTitle(route.label);
  setBack(null);
  for (const tab of $tabbar.querySelectorAll('.tab')) {
    if (tab.dataset.route === activeTab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }

  // Ansicht ausserhalb des DOM aufbauen und erst dann einsetzen,
  // damit schnelles Tab-Wechseln keine alten Inhalte einblendet.
  const page = document.createElement('div');
  page.className = 'page';
  const isCurrent = () => token === renderCounter;
  let scrollY = 0;
  const viewCtx = {
    ...ctx,
    setTitle: (text) => isCurrent() && setTitle(text),
    setBack: (target) => isCurrent() && setBack(target),
    // Nach dem Einsetzen dorthin scrollen statt nach oben (z. B. zurück zur Rezeptliste)
    setScroll: (y) => {
      scrollY = y;
    },
  };
  try {
    await route.view.render(page, viewCtx, { params: known ? params : [], query });
  } catch (err) {
    console.error(err);
    page.innerHTML = `<section class="card"><h2 class="card__title">Fehler</h2><p class="card__text">Diese Ansicht konnte nicht geladen werden.</p></section>`;
  }
  if (token !== renderCounter) return;

  $view.replaceChildren(page);
  window.scrollTo(0, scrollY);
}

function setTitle(text) {
  $title.textContent = text;
  document.title = `${text} · Gym`;
}

/** Zurück-Knopf über dem Titel; target = Pfad wie bei navigate, null = ausblenden */
function setBack(target) {
  $back.hidden = !target;
  $back.dataset.target = target ?? '';
}

/** Punkte an den Tabs: Backup fällig (Einstellungen), Training läuft (Training) */
async function updateBadges() {
  try {
    const [{ due }, activeWorkout] = await Promise.all([getBackupStatus(), getSetting('activeWorkout')]);
    const settingsTab = $tabbar.querySelector('[data-route="einstellungen"]');
    settingsTab.classList.toggle('tab--alert', due);
    settingsTab.setAttribute('aria-label', due ? 'Einstellungen – Backup fällig' : 'Einstellungen');
    const trainingTab = $tabbar.querySelector('[data-route="training"]');
    trainingTab.classList.toggle('tab--live', Boolean(activeWorkout));
    trainingTab.setAttribute('aria-label', activeWorkout ? 'Training – läuft gerade' : 'Training');
  } catch (err) {
    console.warn('Status für die Tabs nicht verfügbar:', err);
  }
}

async function init() {
  $back.innerHTML = `${icons.chevronLeft}<span class="visually-hidden">Zurück</span>`;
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
  await updateBadges();
  startAchievements();

  // Tage vergehen, während die App im Hintergrund liegt
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') updateBadges();
  });

  registerServiceWorker();
}

/**
 * Erfolge: nach jeder Änderung an Nutzerdaten prüfen (kurz verzögert, mehrere Eingaben → eine Prüfung)
 * und beim Start (erkennt Badges rückwirkend). Ohne Profil (Willkommens-Bildschirm) wird nichts gefeiert.
 */
function startAchievements() {
  setUnlockHandler(async (badges, { retroactive }) => {
    if (!(await getProfile())) return;
    celebrate(badges, {
      retroactive,
      onShowAll: () => ctx.navigate('erfolge'),
    });
    // Offene Ansicht «Erfolge» bzw. Karte auf Home auffrischen
    window.dispatchEvent(new CustomEvent('gym:achievements'));
  });
  onDataChange(() => scheduleAchievementCheck());
  getProfile()
    .then((profile) => profile && checkAchievements())
    .catch(console.error);
}

init();
