// Übungsbibliothek
//
// Die Standardübungen stehen hier im Code (neue kommen mit App-Updates automatisch dazu).
// Im Store 'exercises' liegen nur:
//   - eigene Übungen:                     { id: 'u_…', name, group, type, repTarget?, increment?, createdAt, updatedAt }
//   - geänderte Standardübungen:          { id: <Standard-id>, name, group, type, repTarget?, increment?, updatedAt }
//   - gelöschte Standardübungen:          { id: <Standard-id>, deleted: true }
// listExercises() führt beides zusammen.

import { get, getAll, put, remove } from './db.js';
import { DEFAULT_INCREMENT_KG, DEFAULT_REP_TARGET } from './stats.js';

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

// Optionen für Übungen mit Gewicht:
//   reps  Wiederholungsziel (alle Arbeitssätze geschafft → mehr Gewicht vorschlagen), Standard 10
//   small kleine Übung (z. B. Curls): +1 kg statt +2,5 kg
//   pattern 'druck' | 'zug' | null, falls abweichend von der Muskelgruppe
const ex = (id, name, group, type = 'gewicht', { reps, small, pattern } = {}) => ({
  id,
  name,
  group,
  type,
  ...(type === 'gewicht' ? { repTarget: reps ?? DEFAULT_REP_TARGET, increment: small ? 1 : DEFAULT_INCREMENT_KG } : {}),
  ...(pattern !== undefined ? { pattern } : {}),
});
const BW = 'koerpergewicht';

export const BUILTIN_EXERCISES = [
  // Brust
  ex('bankdruecken', 'Bankdrücken (Langhantel)', 'brust', 'gewicht', { reps: 8 }),
  ex('schraegbankdruecken-kh', 'Schrägbankdrücken (Kurzhantel)', 'brust'),
  ex('butterfly', 'Butterfly (Maschine)', 'brust', 'gewicht', { reps: 12 }),
  ex('kabelzug-crossover', 'Kabelzug-Crossover', 'brust', 'gewicht', { reps: 12, small: true }),
  ex('dips', 'Dips', 'brust', BW),
  ex('liegestuetze', 'Liegestütze', 'brust', BW),

  // Rücken
  ex('klimmzuege', 'Klimmzüge (Obergriff)', 'ruecken', BW),
  ex('chin-ups', 'Chin-ups (Untergriff)', 'ruecken', BW),
  ex('latzug-breit', 'Latzug (breit)', 'ruecken'),
  ex('latzug-eng', 'Latzug (eng, neutraler Griff)', 'ruecken'),
  ex('langhantelrudern', 'Langhantelrudern', 'ruecken', 'gewicht', { reps: 8 }),
  ex('kurzhantelrudern', 'Kurzhantelrudern (einarmig)', 'ruecken'),
  ex('kabelrudern', 'Kabelrudern (sitzend)', 'ruecken'),
  ex('t-bar-rudern', 'T-Bar-Rudern', 'ruecken', 'gewicht', { reps: 8 }),
  ex('maschinenrudern', 'Rudern an der Maschine', 'ruecken'),
  ex('kreuzheben', 'Kreuzheben', 'ruecken', 'gewicht', { reps: 6 }),
  ex('rueckenstrecker', 'Rückenstrecker (Hyperextensions)', 'ruecken', BW, { pattern: null }),

  // Schultern
  ex('schulterdruecken-kh', 'Schulterdrücken (Kurzhantel)', 'schultern'),
  ex('military-press', 'Military Press (Langhantel)', 'schultern', 'gewicht', { reps: 8 }),
  ex('seitheben', 'Seitheben (Kurzhantel)', 'schultern', 'gewicht', { reps: 12, small: true }),
  ex('reverse-butterfly', 'Reverse Butterfly', 'schultern', 'gewicht', { reps: 12, small: true, pattern: 'zug' }),
  ex('face-pulls', 'Face Pulls', 'schultern', 'gewicht', { reps: 12, small: true, pattern: 'zug' }),

  // Bizeps
  ex('langhantel-curls', 'Langhantel-Curls', 'bizeps', 'gewicht', { small: true }),
  ex('kurzhantel-curls', 'Kurzhantel-Curls', 'bizeps', 'gewicht', { small: true }),
  ex('hammer-curls', 'Hammer-Curls', 'bizeps', 'gewicht', { small: true }),
  ex('sz-curls', 'SZ-Curls', 'bizeps', 'gewicht', { small: true }),
  ex('scottcurls', 'Scottcurls (Preacher Curls)', 'bizeps', 'gewicht', { reps: 12, small: true }),
  ex('konzentrationscurls', 'Konzentrationscurls', 'bizeps', 'gewicht', { reps: 12, small: true }),
  ex('kabel-curls', 'Kabel-Curls', 'bizeps', 'gewicht', { reps: 12, small: true }),

  // Trizeps
  ex('trizepsdruecken-kabel', 'Trizepsdrücken am Kabel', 'trizeps', 'gewicht', { reps: 12, small: true }),
  ex('french-press', 'French Press (SZ-Stange)', 'trizeps', 'gewicht', { small: true }),
  ex('trizeps-ueberkopf', 'Überkopf-Trizepsstrecken', 'trizeps', 'gewicht', { reps: 12, small: true }),
  ex('enges-bankdruecken', 'Enges Bankdrücken', 'trizeps', 'gewicht', { reps: 8 }),
  ex('bankdips', 'Bankdips', 'trizeps', BW),

  // Beine
  ex('kniebeugen', 'Kniebeugen (Langhantel)', 'beine', 'gewicht', { reps: 8 }),
  ex('beinpresse', 'Beinpresse', 'beine'),
  ex('rumaenisches-kreuzheben', 'Rumänisches Kreuzheben', 'beine'),
  ex('ausfallschritte', 'Ausfallschritte (Kurzhantel)', 'beine', 'gewicht', { small: true }),
  ex('beinstrecker', 'Beinstrecker', 'beine', 'gewicht', { reps: 12 }),
  ex('beinbeuger', 'Beinbeuger', 'beine', 'gewicht', { reps: 12 }),
  ex('wadenheben', 'Wadenheben', 'beine', 'gewicht', { reps: 15 }),

  // Bauch
  ex('crunches', 'Crunches', 'bauch', BW),
  ex('beinheben-haengend', 'Beinheben (hängend)', 'bauch', BW),
  ex('kabel-crunches', 'Kabel-Crunches', 'bauch', 'gewicht', { reps: 15 }),
  ex('russian-twists', 'Russian Twists', 'bauch', BW),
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
  const exercise = { name, group: raw.group, type: raw.type };
  if (raw.type === 'gewicht') {
    const repTarget = Number(String(raw.repTarget ?? DEFAULT_REP_TARGET).trim());
    if (!Number.isInteger(repTarget) || repTarget < 1 || repTarget > 50) errors.repTarget = 'Eine ganze Zahl von 1 bis 50.';
    exercise.repTarget = repTarget;
    exercise.increment = Number(raw.increment) === 1 ? 1 : DEFAULT_INCREMENT_KG;
  }
  if (Object.keys(errors).length > 0) return { exercise: null, errors };
  return { errors, exercise };
}

/** Steigerung pro Schritt: Auswahl im Formular */
export const INCREMENT_OPTIONS = [
  { id: '2.5', label: '+2,5 kg', hint: 'Grössere Übungen' },
  { id: '1', label: '+1 kg', hint: 'Kleine Übungen, z. B. Curls' },
];

/** Neue Übung anlegen (ohne id) oder bestehende ändern. Gibt die gespeicherte Übung zurück. */
export async function saveExercise({ id, name, group, type, repTarget, increment }) {
  const now = Date.now();
  const existing = id ? await get('exercises', id) : null;
  const record = {
    id: id ?? `u_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    group,
    type,
    ...(type === 'gewicht' ? { repTarget: repTarget ?? DEFAULT_REP_TARGET, increment: increment ?? DEFAULT_INCREMENT_KG } : {}),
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
