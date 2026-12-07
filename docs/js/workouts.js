// Trainings: laufendes Training, letzte Werte, Abschluss, Vorlagen
//
// Laufendes Training: Setting 'activeWorkout' (wird bei jeder Eingabe gespeichert,
// damit nichts verloren geht, wenn iOS die App im Hintergrund schliesst):
// {
//   id, startedAt, name, templateId,
//   exercises: [{
//     exerciseId, name, group, type, repTarget?, increment?,
//     last: { startedAt, sets: [...] } | null,          ← Werte vom letzten Mal
//     suggestion: { weightKg, fromKg, … } | null,       ← mehr Gewicht vorschlagen
//     suggestionApplied?: true,
//     sets: [{ reps, weightKg, seconds, done, doneAt }]  ← Zahlen oder null
//   }]
// }
//
// Gespeichertes Training (Store 'workouts'): nur abgehakte Sätze, ohne done/doneAt:
// { id, startedAt, endedAt, date, durationSec, name, templateId, exerciseIds,
//   exercises: [{ exerciseId, name, group, type, sets: [{ reps, weightKg, seconds }] }],
//   totals: { volumeKg, sets, reps } }
//
// Vorlage (Store 'templates'): { id, name, exercises: [{ exerciseId, sets }], createdAt, updatedAt }

import { get, getAll, getSetting, notifyDataChange, openDB, put, remove, requestToPromise, setSetting, transactionDone } from './db.js';
import { listExercises } from './exercises.js';
import { formatDecimal, localDateKey } from './format.js';
import { progressionSuggestion } from './stats.js';

const ACTIVE_KEY = 'activeWorkout';
export const DEFAULT_SET_COUNT = 3;
export const REST_TIMER_OPTIONS = [0, 60, 90, 120, 180]; // Sekunden, 0 = aus
export const DEFAULT_REST_SECONDS = 90;
/** Wer vergisst, das Training zu beenden: Ende = spätestens so lange nach dem letzten Satz */
const MAX_TAIL_AFTER_LAST_SET_MS = 20 * 60 * 1000;

/** Zeitlich sortierbare id, z. B. w_1764849600000_k3f9 */
export function newId(prefix, time = Date.now()) {
  return `${prefix}_${time}_${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
}

// --- Pausentimer-Einstellung --------------------------------------------------

export const getRestSeconds = () => getSetting('restTimerSec', DEFAULT_REST_SECONDS);
export const setRestSeconds = (seconds) => setSetting('restTimerSec', seconds);

// --- Kennzahlen ---------------------------------------------------------------

/** Satz zählt als erledigt: im laufenden Training done === true, in gespeicherten Trainings immer */
const isDone = (set) => set.done !== false;

/** Volumen = Gewicht × Wiederholungen (Zeit-Übungen zählen nicht), dazu Anzahl Sätze und Wiederholungen */
export function computeTotals(exercises) {
  let volumeKg = 0;
  let sets = 0;
  let reps = 0;
  for (const exercise of exercises) {
    for (const set of exercise.sets) {
      if (!isDone(set)) continue;
      sets += 1;
      if (exercise.type === 'zeit') continue;
      reps += set.reps ?? 0;
      volumeKg += (set.weightKg ?? 0) * (set.reps ?? 0);
    }
  }
  return { volumeKg: Math.round(volumeKg * 10) / 10, sets, reps };
}

/** Ist ein Satz vollständig genug zum Abhaken? Gibt das fehlende Feld zurück oder null. */
export function missingField(type, set) {
  if (type === 'zeit') return set.seconds > 0 ? null : 'seconds';
  if (!(set.reps > 0)) return 'reps';
  if (type === 'gewicht' && set.weightKg == null) return 'weightKg';
  return null;
}

/** Satz als Text: «60 kg × 8», «+10 kg × 6», «12 Wdh.», «45 s» */
export function describeSet(type, set) {
  if (type === 'zeit') return `${set.seconds ?? 0} s`;
  if (type === 'koerpergewicht') return set.weightKg ? `+${formatDecimal(set.weightKg)} kg × ${set.reps}` : `${set.reps} Wdh.`;
  return `${formatDecimal(set.weightKg ?? 0)} kg × ${set.reps}`;
}

/** Sätze kurz zusammengefasst: «3 × 60 kg × 8» oder «60 kg × 8 · 60 kg × 6» */
export function describeSets(type, sets) {
  const parts = sets.map((set) => describeSet(type, set));
  if (parts.length > 1 && parts.every((p) => p === parts[0])) return `${parts.length} × ${parts[0]}`;
  return parts.join(' · ');
}

// --- Letzte Werte -------------------------------------------------------------

/**
 * Letzte Durchführung je Übung: Map(exerciseId → { startedAt, sets })
 * Nutzt den Index 'exerciseIds' rückwärts: höchste id = neuestes Training.
 */
export async function lastPerformances(exerciseIds) {
  const db = await openDB();
  const tx = db.transaction('workouts');
  const index = tx.objectStore('workouts').index('exerciseIds');
  const result = new Map();
  await Promise.all(
    [...new Set(exerciseIds)].map(
      (exerciseId) =>
        new Promise((resolve, reject) => {
          const request = index.openCursor(IDBKeyRange.only(exerciseId), 'prev');
          request.onsuccess = () => {
            const workout = request.result?.value;
            const entry = workout?.exercises.find((e) => e.exerciseId === exerciseId);
            if (entry) result.set(exerciseId, { startedAt: workout.startedAt, sets: entry.sets });
            resolve();
          };
          request.onerror = () => reject(request.error);
        }),
    ),
  );
  return result;
}

/** Übung fürs laufende Training, vorausgefüllt mit den Werten vom letzten Mal */
export function buildEntry(exercise, last, setCount) {
  const lastSets = last?.sets ?? [];
  const count = Math.max(1, setCount ?? (lastSets.length || DEFAULT_SET_COUNT));
  const sets = Array.from({ length: count }, (_, i) => {
    const source = lastSets[i] ?? lastSets[lastSets.length - 1];
    return {
      reps: source?.reps ?? null,
      weightKg: source?.weightKg ?? null,
      seconds: source?.seconds ?? null,
      done: false,
      doneAt: null,
    };
  });
  return {
    exerciseId: exercise.id,
    name: exercise.name,
    group: exercise.group,
    type: exercise.type,
    ...(exercise.type === 'gewicht' ? { repTarget: exercise.repTarget, increment: exercise.increment } : {}),
    last: last ? { startedAt: last.startedAt, sets: lastSets } : null,
    suggestion: progressionSuggestion(exercise, lastSets),
    sets,
  };
}

/**
 * Alle bisherigen Einheiten je Übung (ältere zuerst), für Rekorde:
 * Map(exerciseId → [{ workoutId, startedAt, name, type, sets }])
 */
export async function historyForExercises(exerciseIds) {
  const db = await openDB();
  const index = db.transaction('workouts').objectStore('workouts').index('exerciseIds');
  const result = new Map();
  await Promise.all(
    [...new Set(exerciseIds)].map(async (exerciseId) => {
      const workouts = await requestToPromise(index.getAll(IDBKeyRange.only(exerciseId)));
      const sessions = workouts
        .map((w) => {
          const entry = w.exercises.find((e) => e.exerciseId === exerciseId);
          return { workoutId: w.id, startedAt: w.startedAt, name: entry.name, type: entry.type, sets: entry.sets };
        })
        .sort((a, b) => a.startedAt - b.startedAt);
      result.set(exerciseId, sessions);
    }),
  );
  return result;
}

/** [{ exerciseId, sets }] → Einträge fürs laufende Training (gelöschte Übungen fallen weg) */
async function buildEntries(specs) {
  const exercises = new Map((await listExercises()).map((e) => [e.id, e]));
  const valid = specs.filter((spec) => exercises.has(spec.exerciseId));
  const last = await lastPerformances(valid.map((spec) => spec.exerciseId));
  return valid.map((spec) => buildEntry(exercises.get(spec.exerciseId), last.get(spec.exerciseId), spec.sets));
}

// --- Laufendes Training -------------------------------------------------------

export const getActiveWorkout = () => getSetting(ACTIVE_KEY);
export const saveActiveWorkout = (workout) => setSetting(ACTIVE_KEY, workout);
export const clearActiveWorkout = () => remove('settings', ACTIVE_KEY);

/** Neues Training aus einer Übungsauswahl oder einer Vorlage */
export async function startWorkout({ exerciseIds = [], template = null }) {
  const specs = template
    ? template.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets }))
    : exerciseIds.map((exerciseId) => ({ exerciseId, sets: null }));
  const startedAt = Date.now();
  const workout = {
    id: newId('w', startedAt),
    startedAt,
    name: template?.name ?? 'Training',
    templateId: template?.id ?? null,
    exercises: await buildEntries(specs),
  };
  await saveActiveWorkout(workout);
  return workout;
}

export async function addExercisesToActive(exerciseIds) {
  const workout = await getActiveWorkout();
  if (!workout) return null;
  const present = new Set(workout.exercises.map((e) => e.exerciseId));
  const entries = await buildEntries(
    exerciseIds.filter((id) => !present.has(id)).map((exerciseId) => ({ exerciseId, sets: null })),
  );
  workout.exercises.push(...entries);
  await saveActiveWorkout(workout);
  return workout;
}

/** Laufendes Training → gespeichertes Training (nur abgehakte Sätze). Ohne erledigte Sätze: null. */
export function summarizeWorkout(active, now = Date.now()) {
  const exercises = active.exercises
    .map((e) => ({
      exerciseId: e.exerciseId,
      name: e.name,
      group: e.group,
      type: e.type,
      sets: e.sets.filter((s) => s.done).map(({ reps, weightKg, seconds }) => ({ reps, weightKg, seconds })),
    }))
    .filter((e) => e.sets.length > 0);
  if (exercises.length === 0) return null;

  const doneTimes = active.exercises.flatMap((e) => e.sets.filter((s) => s.done && s.doneAt).map((s) => s.doneAt));
  const lastDoneAt = doneTimes.length ? Math.max(...doneTimes) : null;
  const endedAt = lastDoneAt ? Math.min(now, lastDoneAt + MAX_TAIL_AFTER_LAST_SET_MS) : now;

  return {
    id: active.id,
    startedAt: active.startedAt,
    endedAt,
    date: localDateKey(active.startedAt),
    durationSec: Math.max(0, Math.round((endedAt - active.startedAt) / 1000)),
    name: active.name,
    templateId: active.templateId ?? null,
    exerciseIds: [...new Set(exercises.map((e) => e.exerciseId))],
    exercises,
    totals: computeTotals(exercises),
  };
}

/** Speichert das laufende Training und beendet es – in einer Transaktion */
export async function finishActiveWorkout() {
  const active = await getActiveWorkout();
  if (!active) return null;
  const workout = summarizeWorkout(active);
  const db = await openDB();
  const tx = db.transaction(['workouts', 'settings'], 'readwrite');
  if (workout) tx.objectStore('workouts').put(workout);
  tx.objectStore('settings').delete(ACTIVE_KEY);
  await transactionDone(tx);
  if (workout) notifyDataChange('workouts');
  return workout;
}

// --- Gespeicherte Trainings ---------------------------------------------------

export const getWorkout = (id) => get('workouts', id);

/** Alle gespeicherten Trainings, neueste zuerst */
export async function listWorkouts() {
  return (await getAll('workouts')).sort((a, b) => b.startedAt - a.startedAt);
}
export const deleteWorkout = (id) => remove('workouts', id);

/** Anzahl Trainings, die ab dem Zeitpunkt begonnen wurden */
export async function countWorkoutsSince(ts) {
  const db = await openDB();
  const index = db.transaction('workouts').objectStore('workouts').index('startedAt');
  return requestToPromise(index.count(IDBKeyRange.lowerBound(ts)));
}

export async function latestWorkout() {
  const db = await openDB();
  const request = db.transaction('workouts').objectStore('workouts').index('startedAt').openCursor(null, 'prev');
  const cursor = await requestToPromise(request);
  return cursor?.value ?? null;
}

// --- Vorlagen -----------------------------------------------------------------

export async function listTemplates() {
  return (await getAll('templates')).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export const getTemplate = (id) => get('templates', id);
export const deleteTemplate = (id) => remove('templates', id);

export async function saveTemplate(template) {
  const record = { ...template, updatedAt: Date.now() };
  await put('templates', record);
  return record;
}

/** Übungen und Satzanzahl eines Trainings als Vorlagen-Inhalt */
export function templateExercisesFromWorkout(workout) {
  return workout.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.length }));
}

export async function createTemplateFromWorkout(workout, name) {
  const now = Date.now();
  return saveTemplate({ id: newId('t', now), name, exercises: templateExercisesFromWorkout(workout), createdAt: now });
}

export async function addExercisesToTemplate(templateId, exerciseIds) {
  const template = await getTemplate(templateId);
  if (!template) return null;
  const present = new Set(template.exercises.map((e) => e.exerciseId));
  for (const exerciseId of exerciseIds) {
    if (!present.has(exerciseId)) template.exercises.push({ exerciseId, sets: DEFAULT_SET_COUNT });
  }
  return saveTemplate(template);
}
