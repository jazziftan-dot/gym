// Muskeln (rein, ohne Browser): Liste für Anleitungen und Heatmap, Zuordnung pro Übung
//
// Jede Übung trainiert Hauptmuskeln (primary, zählt 1 Satz) und Hilfsmuskeln (secondary, zählt 0,5 Sätze).
// Standardübungen: Zuordnung in exercises.js. Eigene Übungen: im Datensatz (muscles), sonst nach Muskelgruppe.

export const MUSCLES = [
  { id: 'brust', label: 'Brust' },
  { id: 'schulter-vorne', label: 'Vordere Schulter' },
  { id: 'schulter-seite', label: 'Seitliche Schulter' },
  { id: 'schulter-hinten', label: 'Hintere Schulter' },
  { id: 'bizeps', label: 'Bizeps' },
  { id: 'trizeps', label: 'Trizeps' },
  { id: 'unterarme', label: 'Unterarme' },
  { id: 'bauch', label: 'Bauch' },
  { id: 'seitlicher-bauch', label: 'Seitliche Bauchmuskeln' },
  { id: 'trapez', label: 'Oberer Rücken/Trapez' },
  { id: 'latissimus', label: 'Latissimus' },
  { id: 'unterer-ruecken', label: 'Unterer Rücken' },
  { id: 'gesaess', label: 'Gesäss' },
  { id: 'quadrizeps', label: 'Quadrizeps' },
  { id: 'beinbeuger', label: 'Beinbeuger' },
  { id: 'waden', label: 'Waden' },
];

const MUSCLE_IDS = new Set(MUSCLES.map((m) => m.id));

export const muscleLabel = (id) => MUSCLES.find((m) => m.id === id)?.label ?? id;

/** Sätze: Hauptmuskel zählt voll, Hilfsmuskel halb */
export const PRIMARY_WEIGHT = 1;
export const SECONDARY_WEIGHT = 0.5;

/** Zuordnung, wenn eine (eigene) Übung keine eigene hat – nach Muskelgruppe */
export const GROUP_DEFAULT_MUSCLES = {
  brust: { primary: ['brust'], secondary: ['schulter-vorne', 'trizeps'] },
  ruecken: { primary: ['latissimus'], secondary: ['trapez', 'bizeps'] },
  schultern: { primary: ['schulter-vorne', 'schulter-seite'], secondary: ['trizeps'] },
  bizeps: { primary: ['bizeps'], secondary: ['unterarme'] },
  trizeps: { primary: ['trizeps'], secondary: [] },
  beine: { primary: ['quadrizeps', 'gesaess'], secondary: ['beinbeuger'] },
  bauch: { primary: ['bauch'], secondary: ['seitlicher-bauch'] },
};

/** Die täglichen Liegestütze: eine Runde zählt wie ein Satz Liegestütze */
export const PUSHUP_MUSCLES = { primary: ['brust'], secondary: ['trizeps', 'schulter-vorne'] };

/** Kurzschreibweise für den Code: «brust / schulter-vorne trizeps» = Haupt / Hilfs */
export function parseMuscles(text) {
  const [primary = '', secondary = ''] = String(text).split('/');
  return normalizeMuscles({ primary: primary.split(/\s+/), secondary: secondary.split(/\s+/) });
}

/** Unbekannte und doppelte Muskeln entfernen; was Hauptmuskel ist, ist nicht zusätzlich Hilfsmuskel */
export function normalizeMuscles(raw) {
  const clean = (list) => [...new Set((Array.isArray(list) ? list : []).filter((id) => MUSCLE_IDS.has(id)))];
  const primary = clean(raw?.primary);
  const secondary = clean(raw?.secondary).filter((id) => !primary.includes(id));
  return { primary, secondary };
}

/** Zuordnung einer Übung (Datensatz oder Trainings-Eintrag); fällt auf die Muskelgruppe zurück */
export function musclesOf(exercise) {
  const own = exercise?.muscles ? normalizeMuscles(exercise.muscles) : null;
  if (own && own.primary.length) return own;
  const fallback = GROUP_DEFAULT_MUSCLES[exercise?.group];
  return fallback ? normalizeMuscles(fallback) : { primary: [], secondary: [] };
}
