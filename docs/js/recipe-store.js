// Rezepte laden (data/rezepte.json), Favoriten (Store 'recipeFavorites') und angeschaute Rezepte
// (Store 'recipeViews', für das Badge «50 Rezepte angeschaut») speichern

import { getAll, put, remove, updateRecord } from './db.js';
import { parseRecipeFile } from './recipes.js';

const RECIPES_URL = 'data/rezepte.json';

let loading = null;

/**
 * Rezepte einmal pro App-Start laden. Ergebnis: { recipes, invalid }.
 * Wirft mit einer verständlichen Meldung, wenn die Datei fehlt oder kein gültiges JSON ist.
 */
export function loadRecipes() {
  loading ??= (async () => {
    let response;
    try {
      response = await fetch(RECIPES_URL);
    } catch {
      throw new Error('Die Rezepte konnten nicht geladen werden. Bitte mit Internet einmal neu öffnen.');
    }
    if (!response.ok) throw new Error(`Die Rezepte konnten nicht geladen werden (Fehler ${response.status}).`);
    let data;
    try {
      data = await response.json();
    } catch (err) {
      throw new Error(`Die Datei rezepte.json ist kein gültiges JSON: ${err.message}`);
    }
    return parseRecipeFile(data);
  })();
  loading.catch(() => {
    loading = null; // beim nächsten Mal neu versuchen
  });
  return loading;
}

export async function getRecipe(id) {
  const { recipes } = await loadRecipes();
  return recipes.find((r) => r.id === id) ?? null;
}

/** ids aller Lieblingsrezepte */
export async function listFavoriteIds() {
  return new Set((await getAll('recipeFavorites')).map((f) => f.id));
}

export async function setFavorite(id, favorite) {
  if (favorite) await put('recipeFavorites', { id, addedAt: Date.now() });
  else await remove('recipeFavorites', id);
}

/** Alle Favoriten mit Zeitpunkt { id, addedAt } */
export const listFavorites = () => getAll('recipeFavorites');

/** Rezept wurde geöffnet: erstes Mal merken, danach nur zählen */
export function recordRecipeView(id, now = Date.now()) {
  return updateRecord('recipeViews', id, (view) => ({
    id,
    firstViewedAt: view?.firstViewedAt ?? now,
    lastViewedAt: now,
    count: (view?.count ?? 0) + 1,
  }));
}

export const listRecipeViews = () => getAll('recipeViews');
