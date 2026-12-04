// Rezepte: reine Funktionen (ohne Browser, in Node testbar)
//
// Quelle ist die Datei data/rezepte.json: { version, rezepte: [ … ] }. Ein Rezept dort:
//   { id, name, kategorie, zeitMin, portionen,
//     zutaten: [{ menge?, einheit?, name, hinweis? }],   ohne menge = «nach Belieben» (z. B. Salz)
//     schritte: [Text], tipp?,
//     proPortion: { kcal, protein, kohlenhydrate, fett } }
// Die App rechnet intern mit der englischen Form (siehe normalizeRecipe).

import { LOCALE } from './config.js';
import { formatAmount } from './format.js';

export const CATEGORIES = [
  { id: 'fruehstueck', label: 'Frühstück' },
  { id: 'mittag-abend', label: 'Mittag/Abend' },
  { id: 'snack', label: 'Snack' },
  { id: 'shake', label: 'Shake' },
  { id: 'meal-prep', label: 'Meal Prep' },
];
export const UNITS = ['g', 'ml', 'Stück'];
export const SERVINGS_LIMITS = { min: 1, max: 20 };

export const categoryLabel = (id) => CATEGORIES.find((c) => c.id === id)?.label ?? id;

// --- Datei prüfen -------------------------------------------------------------------

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';

/**
 * Ein Rezept aus der Datei prüfen und in die interne Form bringen.
 * Ergebnis: { recipe, errors } – bei Fehlern ist recipe null.
 */
export function normalizeRecipe(raw) {
  const errors = [];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { recipe: null, errors: ['Kein Objekt.'] };

  if (typeof raw.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw.id)) {
    errors.push('«id» fehlt oder ist ungültig (nur a–z, 0–9 und Bindestriche).');
  }
  if (!isText(raw.name)) errors.push('«name» fehlt.');
  const category = CATEGORIES.find((c) => c.label === raw.kategorie);
  if (!category) errors.push(`«kategorie» muss eine dieser sein: ${CATEGORIES.map((c) => c.label).join(', ')}.`);
  if (!isNumber(raw.zeitMin) || raw.zeitMin <= 0) errors.push('«zeitMin» muss eine Zahl über 0 sein (Minuten).');
  if (!Number.isInteger(raw.portionen) || raw.portionen < SERVINGS_LIMITS.min) errors.push('«portionen» muss eine ganze Zahl ab 1 sein.');

  const ingredients = [];
  if (!Array.isArray(raw.zutaten) || raw.zutaten.length === 0) errors.push('«zutaten» braucht mindestens eine Zutat.');
  else {
    raw.zutaten.forEach((z, i) => {
      const where = `Zutat ${i + 1}`;
      if (!z || !isText(z.name)) {
        errors.push(`${where}: «name» fehlt.`);
        return;
      }
      const hasAmount = z.menge !== undefined && z.menge !== null;
      if (hasAmount && (!isNumber(z.menge) || z.menge <= 0)) errors.push(`${where} (${z.name}): «menge» muss eine Zahl über 0 sein.`);
      if (hasAmount && !UNITS.includes(z.einheit)) errors.push(`${where} (${z.name}): «einheit» muss g, ml oder Stück sein.`);
      if (!hasAmount && z.einheit !== undefined) errors.push(`${where} (${z.name}): «einheit» ohne «menge».`);
      ingredients.push({
        name: z.name.trim(),
        amount: hasAmount ? z.menge : null,
        unit: hasAmount ? z.einheit : null,
        note: isText(z.hinweis) ? z.hinweis.trim() : null,
      });
    });
  }

  if (!Array.isArray(raw.schritte) || raw.schritte.length === 0 || !raw.schritte.every(isText)) {
    errors.push('«schritte» braucht mindestens einen Schritt (Text).');
  }
  if (raw.tipp !== undefined && !isText(raw.tipp)) errors.push('«tipp» muss ein Text sein.');

  const p = raw.proPortion ?? {};
  const fields = { kcal: 'kcal', protein: 'protein', carbs: 'kohlenhydrate', fat: 'fett' };
  for (const name of Object.values(fields)) {
    if (!isNumber(p[name]) || p[name] < 0) errors.push(`«proPortion.${name}» muss eine Zahl ab 0 sein.`);
  }

  if (errors.length) return { recipe: null, errors };
  const recipe = {
    id: raw.id,
    name: raw.name.trim(),
    category: category.id,
    timeMin: raw.zeitMin,
    servings: raw.portionen,
    ingredients,
    steps: raw.schritte.map((s) => s.trim()),
    tip: raw.tipp?.trim() ?? null,
    perServing: Object.fromEntries(Object.entries(fields).map(([key, name]) => [key, p[name]])),
  };
  recipe.searchText = searchKey([recipe.name, category.label, ...ingredients.map((i) => i.name)].join(' '));
  return { recipe, errors };
}

/**
 * Ganze Datei prüfen. Fehlerhafte Rezepte werden übersprungen und in invalid gemeldet,
 * damit ein Tippfehler nicht alle Rezepte verschwinden lässt.
 * Wirft nur, wenn die Datei als Ganzes nicht passt.
 */
export function parseRecipeFile(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.rezepte)) {
    throw new Error('In der Datei fehlt die Liste «rezepte».');
  }
  const recipes = [];
  const invalid = [];
  const ids = new Set();
  data.rezepte.forEach((raw, index) => {
    const { recipe, errors } = normalizeRecipe(raw);
    if (recipe && ids.has(recipe.id)) errors.push(`Die id «${recipe.id}» gibt es schon.`);
    if (errors.length) {
      invalid.push({ index, name: isText(raw?.name) ? raw.name : `Rezept ${index + 1}`, errors });
      return;
    }
    ids.add(recipe.id);
    recipes.push(recipe);
  });
  return { recipes, invalid };
}

// --- Suche, Filter, Sortierung --------------------------------------------------------

/** Kleinbuchstaben ohne Akzente: «Müesli» → «muesli» */
export function searchKey(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Alle Suchwörter müssen in Name, Kategorie oder Zutaten vorkommen */
export function matchesQuery(recipe, query) {
  const words = searchKey(query).split(' ').filter(Boolean);
  return words.every((word) => recipe.searchText.includes(word));
}

export const TIME_FILTERS = [10, 20, 30, 45];
export const PROTEIN_FILTERS = [20, 30, 40];
export const KCAL_FILTERS = [300, 450, 600];

export const DEFAULT_FILTERS = { query: '', category: 'alle', maxTime: 0, minProtein: 0, maxKcal: 0, sort: 'kategorie' };

/** Anzahl gesetzter Filter (ohne Suche und Kategorie, die sind immer sichtbar) */
export function activeFilterCount(filters) {
  return [filters.maxTime, filters.minProtein, filters.maxKcal].filter(Boolean).length;
}

/**
 * filters: { query, category ('alle' | 'favoriten' | Kategorie-id), maxTime, minProtein, maxKcal } – 0 = egal
 * favorites: Set der Rezept-ids
 */
export function filterRecipes(recipes, filters, favorites = new Set()) {
  return recipes.filter(
    (r) =>
      (filters.category === 'alle' ||
        (filters.category === 'favoriten' ? favorites.has(r.id) : r.category === filters.category)) &&
      (!filters.maxTime || r.timeMin <= filters.maxTime) &&
      (!filters.minProtein || r.perServing.protein >= filters.minProtein) &&
      (!filters.maxKcal || r.perServing.kcal <= filters.maxKcal) &&
      matchesQuery(r, filters.query),
  );
}

const collator = new Intl.Collator(LOCALE);
const byName = (a, b) => collator.compare(a.name, b.name);
const categoryIndex = (r) => CATEGORIES.findIndex((c) => c.id === r.category);

export const SORTS = [
  { id: 'kategorie', label: 'Kategorie', compare: (a, b) => categoryIndex(a) - categoryIndex(b) || byName(a, b) },
  { id: 'zeit', label: 'Zeit (kürzeste zuerst)', compare: (a, b) => a.timeMin - b.timeMin || byName(a, b) },
  { id: 'protein', label: 'Protein (meiste zuerst)', compare: (a, b) => b.perServing.protein - a.perServing.protein || byName(a, b) },
  { id: 'kcal-auf', label: 'Kalorien (wenigste zuerst)', compare: (a, b) => a.perServing.kcal - b.perServing.kcal || byName(a, b) },
  { id: 'kcal-ab', label: 'Kalorien (meiste zuerst)', compare: (a, b) => b.perServing.kcal - a.perServing.kcal || byName(a, b) },
  { id: 'name', label: 'Name (A–Z)', compare: byName },
];

export function sortRecipes(recipes, sortId) {
  const sort = SORTS.find((s) => s.id === sortId) ?? SORTS[0];
  return [...recipes].sort(sort.compare);
}

// --- Portionenrechner ---------------------------------------------------------------

const roundTo = (value, step) => Math.round(value / step) * step;

/**
 * Menge für eine andere Portionenzahl, sinnvoll gerundet:
 * Stück auf ¼ (unter 3) bzw. ½; g/ml auf 0.5 (unter 10), 1 (unter 100), 5 (unter 500), sonst 10.
 * Mit Faktor 1 bleibt die Menge genau so, wie sie im Rezept steht.
 */
export function scaleAmount(amount, unit, factor) {
  if (amount === null || factor === 1) return amount;
  const value = amount * factor;
  if (unit === 'Stück') {
    const step = value < 3 ? 0.25 : 0.5;
    return Math.max(step, roundTo(value, step));
  }
  const step = value < 10 ? 0.5 : value < 100 ? 1 : value < 500 ? 5 : 10;
  return Math.max(step, roundTo(value, step));
}

const FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾' };

/** «150 g», «1.2 l», «1½ Stück»; ohne Menge leer */
export function formatQuantity(amount, unit) {
  if (amount === null || amount === undefined) return '';
  if (unit === 'Stück') {
    const whole = Math.floor(amount);
    const fraction = FRACTIONS[Math.round((amount - whole) * 100) / 100];
    const text = fraction ? `${whole || ''}${fraction}` : formatAmount(amount);
    return `${text} Stück`;
  }
  if (amount >= 1000 && (unit === 'ml' || unit === 'g')) {
    return `${formatAmount(Math.round(amount / 100) / 10)} ${unit === 'ml' ? 'l' : 'kg'}`;
  }
  return `${formatAmount(amount)} ${unit}`;
}

/** Zutaten für eine andere Portionenzahl */
export function scaleIngredients(recipe, servings) {
  const factor = servings / recipe.servings;
  return recipe.ingredients.map((i) => ({ ...i, amount: scaleAmount(i.amount, i.unit, factor) }));
}

/** Anteil einer Portion am Tagesbedarf (Mitte der Spannen aus targetsForProfile), in Prozent */
export function shareOfTargets(perServing, targets) {
  if (!targets) return null;
  const mid = ({ min, max }) => (min + max) / 2;
  return {
    kcal: Math.round((perServing.kcal / mid(targets.kcal)) * 100),
    protein: Math.round((perServing.protein / mid(targets.protein)) * 100),
  };
}
