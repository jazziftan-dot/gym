// Muskeln (rein, ohne Browser): Liste für Anleitungen und Heatmap, Zuordnung pro Übung
//
// Jede Übung trainiert Hauptmuskeln (primary, zählt 1 Satz) und Hilfsmuskeln (secondary, zählt 0,5 Sätze).
// Standardübungen: Zuordnung in exercises.js. Eigene Übungen: im Datensatz (muscles), sonst nach Muskelgruppe.
// Heatmap: Sätze pro Muskel in einem Zeitraum (muscleLoad), Farbstufe nach Sätzen pro Woche (heatLevel).

import { localDateKey } from './format.js';
import { addDays, startOfWeek } from './stats.js';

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

// --- Heatmap: Sätze pro Muskel ------------------------------------------------------

/** Zielbereich: Sätze pro Muskel und Woche */
export const TARGET_SETS = { min: 10, max: 20 };

/** Farbstufen der Heatmap (Sätze pro Woche): 0 = grau, dann hell → kräftig */
export const HEAT_LEGEND = [
  { level: 0, label: '0' },
  { level: 1, label: 'unter 5' },
  { level: 2, label: '5–9' },
  { level: 3, label: `${TARGET_SETS.min}–${TARGET_SETS.max}` },
  { level: 4, label: `über ${TARGET_SETS.max}` },
];

export function heatLevel(perWeek) {
  if (!(perWeek > 0)) return 0;
  if (perWeek < 5) return 1;
  if (perWeek < TARGET_SETS.min) return 2;
  if (perWeek <= TARGET_SETS.max) return 3;
  return 4;
}

/** 'keine' | 'unter' | 'ziel' | 'ueber' (Zielbereich 10–20 Sätze pro Woche) */
export function targetStatus(perWeek) {
  if (!(perWeek > 0)) return 'keine';
  if (perWeek < TARGET_SETS.min) return 'unter';
  return perWeek <= TARGET_SETS.max ? 'ziel' : 'ueber';
}

export const HEAT_RANGES = [
  { id: 'woche', label: 'Diese Woche' },
  { id: 'vorwoche', label: 'Letzte Woche' },
  { id: '4wochen', label: '4 Wochen' },
];

/**
 * Zeitraum [from, to) in ms: diese Woche (Mo–So), letzte Woche oder die letzten 28 Tage bis heute.
 * weeks = Anzahl Wochen, durch die für «pro Woche» geteilt wird.
 */
export function heatRange(id, now = Date.now()) {
  const monday = startOfWeek(now);
  if (id === 'vorwoche') return { id, from: addDays(monday, -7), to: monday, weeks: 1 };
  if (id === '4wochen') {
    const today = new Date(now).setHours(0, 0, 0, 0);
    return { id, from: addDays(today, -27), to: addDays(today, 1), weeks: 4 };
  }
  return { id: 'woche', from: monday, to: addDays(monday, 7), weeks: 1 };
}

/** Quelle «Liegestütze» in der Heatmap (eine Runde = ein Satz) */
export const PUSHUP_SOURCE = { id: 'liegestuetze', name: 'Liegestütze (täglich)', kind: 'liegestuetze' };

/**
 * Sätze pro Muskel im Zeitraum [from, to).
 *   workouts:    gespeicherte Trainings (nur abgehakte Sätze)
 *   pushupDays:  [{ date: 'YYYY-MM-DD', rounds: [...] }]
 *   exerciseFor: Trainings-Eintrag → aktuelle Übung (Name und Muskeln), Standard: der Eintrag selbst
 * Ergebnis: Liste in der Reihenfolge von MUSCLES:
 *   { id, label, sets, perWeek, level, status, sources: [{ id, name, kind, role, sets, value }] }
 *   sources: Übungen absteigend nach angerechneten Sätzen (value); sets = echte Sätze bzw. Runden
 */
export function muscleLoad({ workouts = [], pushupDays = [], from, to, weeks = 1, exerciseFor = (entry) => entry }) {
  const byId = new Map(MUSCLES.map((m) => [m.id, { ...m, sets: 0, sources: new Map() }]));
  const add = (source, muscles, count) => {
    for (const [role, ids, weight] of [
      ['primary', muscles.primary, PRIMARY_WEIGHT],
      ['secondary', muscles.secondary, SECONDARY_WEIGHT],
    ]) {
      for (const id of ids) {
        const item = byId.get(id);
        if (!item) continue;
        item.sets += count * weight;
        const key = `${source.id}|${role}`;
        const entry = item.sources.get(key) ?? { id: source.id, name: source.name, kind: source.kind, role, sets: 0, value: 0 };
        entry.sets += count;
        entry.value += count * weight;
        item.sources.set(key, entry);
      }
    }
  };

  for (const workout of workouts) {
    if (!(workout.startedAt >= from && workout.startedAt < to)) continue;
    for (const entry of workout.exercises ?? []) {
      const count = entry.sets?.length ?? 0;
      if (!count) continue;
      const exercise = exerciseFor(entry) ?? entry;
      add({ id: entry.exerciseId, name: exercise.name ?? entry.name, kind: 'uebung' }, musclesOf(exercise), count);
    }
  }

  const fromKey = localDateKey(from);
  const toKey = localDateKey(to);
  for (const day of pushupDays) {
    const count = day.rounds?.length ?? 0;
    if (count && day.date >= fromKey && day.date < toKey) add(PUSHUP_SOURCE, PUSHUP_MUSCLES, count);
  }

  return [...byId.values()].map((item) => {
    const perWeek = item.sets / weeks;
    return {
      ...item,
      perWeek,
      level: heatLevel(perWeek),
      status: targetStatus(perWeek),
      sources: [...item.sources.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'de')),
    };
  });
}

/** Die meisttrainierten Muskeln (mit mindestens einem Satz), absteigend */
export function topMuscles(load, count = 3) {
  return load
    .filter((m) => m.sets > 0)
    .sort((a, b) => b.sets - a.sets || MUSCLES.findIndex((m) => m.id === a.id) - MUSCLES.findIndex((m) => m.id === b.id))
    .slice(0, count);
}
