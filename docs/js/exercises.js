// Übungsbibliothek
//
// Die Standardübungen stehen hier im Code (neue kommen mit App-Updates automatisch dazu).
// Im Store 'exercises' liegen nur:
//   - eigene Übungen:                     { id: 'u_…', name, group, type, createdAt, updatedAt }
//   - geänderte Standardübungen:          { id: <Standard-id>, name, group, type, updatedAt }
//   - gelöschte Standardübungen:          { id: <Standard-id>, deleted: true }
// listExercises() führt beides zusammen.

import { get, getAll, put, remove } from './db.js';

export const MUSCLE_GROUPS = [
  { id: 'brust', label: 'Brust' },
  { id: 'ruecken', label: 'Rücken' },
  { id: 'schultern', label: 'Schultern' },
  { id: 'bizeps', label: 'Bizeps' },
  { id: 'trizeps', label: 'Trizeps' },
  { id: 'beine', label: 'Beine' },
  { id: 'bauch', label: 'Bauch' },
];

/** Wie eine Übung erfasst wird */
export const EXERCISE_TYPES = [
  { id: 'gewicht', label: 'Mit Gewicht', hint: 'Gewicht in kg × Wiederholungen' },
  { id: 'koerpergewicht', label: 'Körpergewicht', hint: 'Wiederholungen, optional mit Zusatzgewicht' },
  { id: 'zeit', label: 'Auf Zeit', hint: 'Dauer in Sekunden, z. B. Plank' },
];

const ex = (id, name, group, type = 'gewicht') => ({ id, name, group, type });

export const BUILTIN_EXERCISES = [
  // Brust
  ex('bankdruecken', 'Bankdrücken (Langhantel)', 'brust'),
  ex('schraegbankdruecken-kh', 'Schrägbankdrücken (Kurzhantel)', 'brust'),
  ex('butterfly', 'Butterfly (Maschine)', 'brust'),
  ex('kabelzug-crossover', 'Kabelzug-Crossover', 'brust'),
  ex('dips', 'Dips', 'brust', 'koerpergewicht'),
  ex('liegestuetze', 'Liegestütze', 'brust', 'koerpergewicht'),

  // Rücken
  ex('klimmzuege', 'Klimmzüge (Obergriff)', 'ruecken', 'koerpergewicht'),
  ex('chin-ups', 'Chin-ups (Untergriff)', 'ruecken', 'koerpergewicht'),
  ex('latzug-breit', 'Latzug (breit)', 'ruecken'),
  ex('latzug-eng', 'Latzug (eng, neutraler Griff)', 'ruecken'),
  ex('langhantelrudern', 'Langhantelrudern', 'ruecken'),
  ex('kurzhantelrudern', 'Kurzhantelrudern (einarmig)', 'ruecken'),
  ex('kabelrudern', 'Kabelrudern (sitzend)', 'ruecken'),
  ex('t-bar-rudern', 'T-Bar-Rudern', 'ruecken'),
  ex('maschinenrudern', 'Rudern an der Maschine', 'ruecken'),
  ex('kreuzheben', 'Kreuzheben', 'ruecken'),
  ex('rueckenstrecker', 'Rückenstrecker (Hyperextensions)', 'ruecken', 'koerpergewicht'),

  // Schultern
  ex('schulterdruecken-kh', 'Schulterdrücken (Kurzhantel)', 'schultern'),
  ex('military-press', 'Military Press (Langhantel)', 'schultern'),
  ex('seitheben', 'Seitheben (Kurzhantel)', 'schultern'),
  ex('reverse-butterfly', 'Reverse Butterfly', 'schultern'),
  ex('face-pulls', 'Face Pulls', 'schultern'),

  // Bizeps
  ex('langhantel-curls', 'Langhantel-Curls', 'bizeps'),
  ex('kurzhantel-curls', 'Kurzhantel-Curls', 'bizeps'),
  ex('hammer-curls', 'Hammer-Curls', 'bizeps'),
  ex('sz-curls', 'SZ-Curls', 'bizeps'),
  ex('scottcurls', 'Scottcurls (Preacher Curls)', 'bizeps'),
  ex('konzentrationscurls', 'Konzentrationscurls', 'bizeps'),
  ex('kabel-curls', 'Kabel-Curls', 'bizeps'),

  // Trizeps
  ex('trizepsdruecken-kabel', 'Trizepsdrücken am Kabel', 'trizeps'),
  ex('french-press', 'French Press (SZ-Stange)', 'trizeps'),
  ex('trizeps-ueberkopf', 'Überkopf-Trizepsstrecken', 'trizeps'),
  ex('enges-bankdruecken', 'Enges Bankdrücken', 'trizeps'),
  ex('bankdips', 'Bankdips', 'trizeps', 'koerpergewicht'),

  // Beine
  ex('kniebeugen', 'Kniebeugen (Langhantel)', 'beine'),
  ex('beinpresse', 'Beinpresse', 'beine'),
  ex('rumaenisches-kreuzheben', 'Rumänisches Kreuzheben', 'beine'),
  ex('ausfallschritte', 'Ausfallschritte (Kurzhantel)', 'beine'),
  ex('beinstrecker', 'Beinstrecker', 'beine'),
  ex('beinbeuger', 'Beinbeuger', 'beine'),
  ex('wadenheben', 'Wadenheben', 'beine'),

  // Bauch
  ex('crunches', 'Crunches', 'bauch', 'koerpergewicht'),
  ex('beinheben-haengend', 'Beinheben (hängend)', 'bauch', 'koerpergewicht'),
  ex('kabel-crunches', 'Kabel-Crunches', 'bauch'),
  ex('russian-twists', 'Russian Twists', 'bauch', 'koerpergewicht'),
  ex('plank', 'Plank (Unterarmstütz)', 'bauch', 'zeit'),
];

const BUILTIN_BY_ID = new Map(BUILTIN_EXERCISES.map((e) => [e.id, e]));
const GROUP_ORDER = new Map(MUSCLE_GROUPS.map((g, i) => [g.id, i]));

export const groupLabel = (id) => MUSCLE_GROUPS.find((g) => g.id === id)?.label ?? 'Sonstige';
export const typeLabel = (id) => EXERCISE_TYPES.find((t) => t.id === id)?.label ?? '';

/** Alle Übungen (Standard + eigene, mit Änderungen), sortiert nach Muskelgruppe und Name */
export async function listExercises() {
  const stored = await getAll('exercises');
  const byId = new Map(BUILTIN_EXERCISES.map((e) => [e.id, { ...e, builtin: true }]));
  for (const record of stored) {
    if (record.deleted) byId.delete(record.id);
    else byId.set(record.id, { ...byId.get(record.id), ...record, builtin: BUILTIN_BY_ID.has(record.id) });
  }
  return [...byId.values()].sort(
    (a, b) =>
      (GROUP_ORDER.get(a.group) ?? 99) - (GROUP_ORDER.get(b.group) ?? 99) || a.name.localeCompare(b.name, 'de'),
  );
}

export async function getExercise(id) {
  const record = await get('exercises', id);
  if (record?.deleted) return null;
  const builtin = BUILTIN_BY_ID.get(id);
  if (!record && !builtin) return null;
  return { ...builtin, ...record, builtin: Boolean(builtin) };
}

/** Prüft die Eingaben aus dem Formular */
export function validateExerciseInput(raw) {
  const errors = {};
  const name = String(raw.name ?? '').trim().replace(/\s+/g, ' ');
  if (!name) errors.name = 'Bitte einen Namen eingeben.';
  else if (name.length > 60) errors.name = 'Höchstens 60 Zeichen.';
  if (!MUSCLE_GROUPS.some((g) => g.id === raw.group)) errors.group = 'Bitte eine Muskelgruppe wählen.';
  if (!EXERCISE_TYPES.some((t) => t.id === raw.type)) errors.type = 'Bitte auswählen.';
  if (Object.keys(errors).length > 0) return { exercise: null, errors };
  return { errors, exercise: { name, group: raw.group, type: raw.type } };
}

/** Neue Übung anlegen (ohne id) oder bestehende ändern. Gibt die gespeicherte Übung zurück. */
export async function saveExercise({ id, name, group, type }) {
  const now = Date.now();
  const existing = id ? await get('exercises', id) : null;
  const record = {
    id: id ?? `u_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    group,
    type,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await put('exercises', record);
  return { ...record, builtin: BUILTIN_BY_ID.has(record.id) };
}

/** Gelöschte Standardübungen (zum Wiederherstellen) */
export async function hiddenBuiltinIds() {
  return (await getAll('exercises')).filter((r) => r.deleted && BUILTIN_BY_ID.has(r.id)).map((r) => r.id);
}

/** Alle gelöschten Standardübungen wieder einblenden (im Originalzustand) */
export async function restoreHiddenBuiltins() {
  const ids = await hiddenBuiltinIds();
  for (const id of ids) await remove('exercises', id);
  return ids.length;
}

/** Suchtext vereinheitlichen: «Rückenstrecker», «rueckenstrecker» und «ruckenstrecker» passen zusammen */
export function searchKey(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Passt die Übung zur Suche? Sucht im Namen und in der Muskelgruppe. */
export function matchesSearch(exercise, query) {
  const words = searchKey(query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const haystack = searchKey(`${exercise.name} ${groupLabel(exercise.group)}`);
  return words.every((word) => haystack.includes(word));
}

/** Löscht eine Übung. Bisherige Trainings bleiben unverändert (sie enthalten eine Kopie des Namens). */
export async function deleteExercise(id) {
  if (BUILTIN_BY_ID.has(id)) await put('exercises', { id, deleted: true, updatedAt: Date.now() });
  else await remove('exercises', id);
}
