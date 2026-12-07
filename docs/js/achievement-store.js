// Erfolge: Daten laden, auswerten (achievements.js), Freischaltungen merken und melden
//
// Setting 'achievements' = { unlocked: { [badge-id]: Zeitpunkt (ms) }, updatedAt }
// Einmal freigeschaltet bleibt freigeschaltet – auch wenn z. B. ein Favorit wieder entfernt wird.
// Geprüft wird nach jeder Änderung an Nutzerdaten (db.js → onDataChange) und beim App-Start.

import { evaluateAchievements, newlyUnlocked } from './achievements.js';
import { listBodyEntries } from './body.js';
import { getSetting, setSetting } from './db.js';
import { listPhotos } from './photo-store.js';
import { getProfile } from './profile.js';
import { getPushupGoal, listPushupDays } from './pushups.js';
import { listFavorites, listRecipeViews } from './recipe-store.js';
import { listWorkouts } from './workouts.js';

const KEY = 'achievements';

export async function getUnlockedMap() {
  return (await getSetting(KEY, null))?.unlocked ?? {};
}

async function loadData() {
  const [pushupDays, pushupGoal, workouts, bodyEntries, photos, recipeViews, favorites, profile] = await Promise.all([
    listPushupDays(),
    getPushupGoal(),
    listWorkouts(),
    listBodyEntries(),
    listPhotos(),
    listRecipeViews(),
    listFavorites(),
    getProfile(),
  ]);
  return { pushupDays, pushupGoal, workouts, bodyEntries, photos, recipeViews, favorites, profile, now: Date.now() };
}

/** Alle Badges mit Fortschritt (gespeicherte Freischaltungen eingerechnet) */
export async function computeAchievements() {
  const [data, stored] = await Promise.all([loadData(), getUnlockedMap()]);
  return evaluateAchievements(data, stored);
}

let unlockHandler = null;
/**
 * handler(badges, { retroactive }) wird mit neu freigeschalteten Badges aufgerufen (Feier in app.js).
 * retroactive = erste Prüfung überhaupt (Update auf diese Version, Import eines älteren Backups):
 * die Badges stammen aus bereits vorhandenen Daten.
 */
export function setUnlockHandler(handler) {
  unlockHandler = handler;
}

let queue = Promise.resolve();

/** Neu erreichte Badges speichern und melden. Gibt sie zurück (neueste zuerst). */
export function checkAchievements({ announce = true } = {}) {
  // Nacheinander ausführen, damit ein Badge nicht doppelt gefeiert wird
  queue = queue.then(async () => {
    const [data, setting] = await Promise.all([loadData(), getSetting(KEY, null)]);
    const retroactive = setting === null;
    const stored = setting?.unlocked ?? {};
    const fresh = newlyUnlocked(evaluateAchievements(data, stored), stored).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    // Auch ohne neue Badges speichern, dass geprüft wurde → später gilt nichts mehr als «rückwirkend»
    if (!fresh.length && !retroactive) return [];
    const unlocked = { ...stored };
    for (const badge of fresh) unlocked[badge.id] = badge.at ?? Date.now();
    await setSetting(KEY, { unlocked, updatedAt: Date.now() });
    if (announce && fresh.length) unlockHandler?.(fresh, { retroactive });
    return fresh;
  });
  const result = queue;
  queue = queue.catch((err) => {
    console.error(err);
    return [];
  });
  return result;
}

let timer = null;
/** Kurz warten (mehrere Änderungen hintereinander → eine Prüfung) */
export function scheduleAchievementCheck(delay = 350) {
  clearTimeout(timer);
  timer = setTimeout(() => checkAchievements().catch(() => {}), delay);
}
