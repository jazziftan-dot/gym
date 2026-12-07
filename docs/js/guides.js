// Übungsanleitungen
//
// Quelle für die Standardübungen: data/uebungen.json → { version, anleitungen: [ … ] }. Eine Anleitung dort:
//   { id (= id der Übung in exercises.js), beschreibung, ausfuehrung: [Text], technik: [Text], fehler: [Text] }
// Eigene Übungen speichern ihre Anleitung im Datensatz (exercise.guide) in der internen Form:
//   { description, steps, tips, mistakes }
// Haupt- und Hilfsmuskeln stehen nicht hier, sondern bei der Übung (muscles.js) – sie zählen auch für die Heatmap.

const GUIDES_URL = 'data/uebungen.json';

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const textList = (v) => (Array.isArray(v) ? v.filter(isText).map((t) => t.trim()) : []);

/**
 * Eine Anleitung prüfen und in die interne Form bringen. Ergebnis: { guide, errors }.
 * partial: eigene Anleitung, einzelne Teile dürfen fehlen.
 */
export function normalizeGuide(raw, { partial = false } = {}) {
  const errors = [];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { guide: null, errors: ['Kein Objekt.'] };
  if (typeof raw.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw.id)) {
    errors.push('«id» fehlt oder ist ungültig (nur a–z, 0–9 und Bindestriche).');
  }
  const guide = {
    description: isText(raw.beschreibung) ? raw.beschreibung.trim() : '',
    steps: textList(raw.ausfuehrung),
    tips: textList(raw.technik),
    mistakes: textList(raw.fehler),
  };
  if (!partial) {
    if (!guide.description) errors.push('«beschreibung» fehlt.');
    if (!guide.steps.length) errors.push('«ausfuehrung» braucht mindestens einen Schritt.');
    if (!guide.tips.length) errors.push('«technik» braucht mindestens einen Hinweis.');
    if (!guide.mistakes.length) errors.push('«fehler» braucht mindestens einen Eintrag.');
  }
  if (errors.length) return { guide: null, errors };
  return { guide, errors };
}

/** Ganze Datei prüfen: { guides: Map(id → guide), invalid: [{ index, id, errors }] } */
export function parseGuideFile(data) {
  if (!data || !Array.isArray(data.anleitungen)) throw new Error('In der Datei fehlt die Liste «anleitungen».');
  const guides = new Map();
  const invalid = [];
  data.anleitungen.forEach((raw, index) => {
    const { guide, errors } = normalizeGuide(raw);
    if (guide && guides.has(raw.id)) errors.push(`Die id «${raw.id}» gibt es schon.`);
    if (errors.length) invalid.push({ index, id: raw?.id ?? `Eintrag ${index + 1}`, errors });
    else guides.set(raw.id, guide);
  });
  return { guides, invalid };
}

/** Ist eine Anleitung leer? */
export const isEmptyGuide = (guide) =>
  !guide || (!guide.description && !guide.steps.length && !guide.tips.length && !guide.mistakes.length);

/** Anleitung als Text für die Formularfelder (eine Zeile pro Eintrag) */
export function guideToForm(guide) {
  return {
    description: guide?.description ?? '',
    steps: (guide?.steps ?? []).join('\n'),
    tips: (guide?.tips ?? []).join('\n'),
    mistakes: (guide?.mistakes ?? []).join('\n'),
  };
}

// --- Laden (Browser) ------------------------------------------------------------------

let loading = null;

/** Anleitungen einmal pro App-Start laden: { guides, invalid } */
export function loadGuides() {
  loading ??= (async () => {
    let response;
    try {
      response = await fetch(GUIDES_URL);
    } catch {
      throw new Error('Die Anleitungen konnten nicht geladen werden. Bitte mit Internet einmal neu öffnen.');
    }
    if (!response.ok) throw new Error(`Die Anleitungen konnten nicht geladen werden (Fehler ${response.status}).`);
    let data;
    try {
      data = await response.json();
    } catch (err) {
      throw new Error(`Die Datei uebungen.json ist kein gültiges JSON: ${err.message}`);
    }
    const result = parseGuideFile(data);
    if (result.invalid.length) console.warn('Ungültige Anleitungen in uebungen.json:', result.invalid);
    return result;
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

/** Anleitung zu einer Übung: eigene Anleitung im Datensatz, sonst aus der Datei (null = keine) */
export async function guideFor(exercise) {
  if (!isEmptyGuide(exercise?.guide)) return exercise.guide;
  if (!exercise?.id) return null;
  const { guides } = await loadGuides();
  return guides.get(exercise.id) ?? null;
}
