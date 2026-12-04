// Liegestütze und Körpermasse: reine Rechenfunktionen (ohne Browser, in Node testbar)
//
// Ein Tag ist immer ein Schlüssel «YYYY-MM-DD» in lokaler Zeit.
//   Liegestütze (Store 'pushups'): { date, rounds: [{ reps, at, test?, backfilled? }] }
//     test: true = wöchentlicher Max-Test (zählt auch als Runde des Tages)
//     backfilled: true = für einen früheren Tag nachgetragen (at ist dann keine echte Uhrzeit)
//   Körper (Store 'body'):         { date, weightKg?, waistCm?, updatedAt }
//   Tagesziel (Setting 'pushupGoal'): { rounds, min, max }

import { localDateKey, parseNumber } from './format.js';
import { startOfWeek } from './stats.js';

export const DEFAULT_PUSHUP_GOAL = { rounds: 3, min: 15, max: 20 };
export const PUSHUP_LIMITS = { reps: { min: 1, max: 300 }, rounds: { min: 1, max: 10 } };
export const BODY_LIMITS = { weightKg: { min: 35, max: 250 }, waistCm: { min: 40, max: 200 } };
/** Fenster für den gleitenden Durchschnitt beim Gewicht */
export const AVERAGE_DAYS = 7;

const round1 = (value) => Math.round(value * 10) / 10;
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

// --- Tage ---------------------------------------------------------------------------

export const todayKey = (now = Date.now()) => localDateKey(now);

function parts(key) {
  return key.split('-').map(Number);
}

/** Laufende Tagesnummer, um Abstände zu zählen (unabhängig von der Sommerzeit) */
export function dayNumber(key) {
  const [y, m, d] = parts(key);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/** «2026-12-04» + 1 → «2026-12-05» */
export function addDaysKey(key, days) {
  const [y, m, d] = parts(key);
  return localDateKey(new Date(y, m - 1, d + days));
}

/** Zeitpunkt für Diagramme: Mittag des Tages (lokale Zeit) */
export function keyToTime(key) {
  const [y, m, d] = parts(key);
  return new Date(y, m - 1, d, 12).getTime();
}

/** Montag der Woche, in der der Tag liegt */
export function weekStartKey(key) {
  return localDateKey(startOfWeek(keyToTime(key)));
}

export function isValidDateKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return localDateKey(keyToTime(key)) === key;
}

// --- Liegestütze --------------------------------------------------------------------

/** Gespeichertes Ziel mit Standardwerten ergänzen */
export function normalizeGoal(goal) {
  const g = { ...DEFAULT_PUSHUP_GOAL, ...(goal ?? {}) };
  return g.max < g.min ? { ...g, max: g.min } : g;
}

/** Runden, Wiederholungen und Max-Test eines Tages */
export function dayTotals(day) {
  const rounds = day?.rounds ?? [];
  const tests = rounds.filter((r) => r.test).map((r) => r.reps);
  return {
    rounds: rounds.length,
    reps: rounds.reduce((sum, r) => sum + r.reps, 0),
    test: tests.length ? Math.max(...tests) : null,
  };
}

/** Tagesziel geschafft: genug Runden (der Max-Test zählt als Runde) */
export function isGoalDay(day, goal) {
  return dayTotals(day).rounds >= goal.rounds;
}

/**
 * Serie: Tage hintereinander mit geschafftem Tagesziel.
 * Ist heute noch nicht geschafft, zählt die Serie bis gestern – sie reisst erst, wenn der Tag vorbei ist.
 */
export function pushupStreak(days, goal, today) {
  const done = new Set(days.filter((d) => isGoalDay(d, goal)).map((d) => d.date));
  const todayDone = done.has(today);
  let current = 0;
  for (let key = todayDone ? today : addDaysKey(today, -1); done.has(key); key = addDaysKey(key, -1)) current += 1;

  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of [...done].sort()) {
    run = previous !== null && dayNumber(key) - dayNumber(previous) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = key;
  }
  const roundsToday = dayTotals(days.find((d) => d.date === today)).rounds;
  return { current, best, todayDone, roundsToday, roundsLeft: Math.max(0, goal.rounds - roundsToday) };
}

/** Bester Max-Test der laufenden Woche (Montag bis heute) oder null */
export function testThisWeek(days, today) {
  const from = weekStartKey(today);
  const tests = days.filter((d) => d.date >= from && d.date <= today).map((d) => dayTotals(d).test).filter((t) => t !== null);
  return tests.length ? Math.max(...tests) : null;
}

/** Alle Max-Tests (bester pro Tag), älteste zuerst – fürs Diagramm */
export function maxTests(days) {
  return [...days]
    .sort(byDate)
    .map((d) => ({ date: d.date, reps: dayTotals(d).test }))
    .filter((t) => t.reps !== null)
    .map((t) => ({ ...t, x: keyToTime(t.date) }));
}

/** Wiederholungen seit Montag */
export function weekReps(days, today) {
  const from = weekStartKey(today);
  return days.filter((d) => d.date >= from && d.date <= today).reduce((sum, d) => sum + dayTotals(d).reps, 0);
}

/** Vorschlag für die nächste Runde: zuletzt eingetragene normale Runde, sonst Untergrenze des Ziels */
export function defaultRoundReps(days, goal) {
  for (const day of [...days].sort(byDate).reverse()) {
    const rounds = (day.rounds ?? []).filter((r) => !r.test);
    if (rounds.length) return rounds.at(-1).reps;
  }
  return goal.min;
}

function parseInteger(raw, { min, max }) {
  const value = parseNumber(raw);
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Anzahl Liegestütze einer Runde oder eines Tests */
export function validateReps(raw) {
  const { min, max } = PUSHUP_LIMITS.reps;
  const value = parseInteger(raw, PUSHUP_LIMITS.reps);
  return value === null ? { value: null, error: `Bitte eine ganze Zahl von ${min} bis ${max} eingeben.` } : { value, error: null };
}

/** Tagesziel aus dem Formular */
export function validateGoal(raw) {
  const errors = {};
  const rounds = parseInteger(raw.rounds, PUSHUP_LIMITS.rounds);
  const min = parseInteger(raw.min, PUSHUP_LIMITS.reps);
  const max = parseInteger(raw.max, PUSHUP_LIMITS.reps);
  if (rounds === null) errors.rounds = `Eine ganze Zahl von ${PUSHUP_LIMITS.rounds.min} bis ${PUSHUP_LIMITS.rounds.max}.`;
  if (min === null) errors.min = `Eine ganze Zahl von ${PUSHUP_LIMITS.reps.min} bis ${PUSHUP_LIMITS.reps.max}.`;
  if (max === null) errors.max = `Eine ganze Zahl von ${PUSHUP_LIMITS.reps.min} bis ${PUSHUP_LIMITS.reps.max}.`;
  else if (min !== null && max < min) errors.max = 'Mindestens so viel wie «von».';
  return Object.keys(errors).length ? { goal: null, errors } : { goal: { rounds, min, max }, errors };
}

// --- Körpergewicht und Bauchumfang --------------------------------------------------------

/** Werte eines Felds als Reihe [{ date, value }], älteste zuerst */
export function bodySeries(entries, field) {
  return entries
    .filter((e) => typeof e[field] === 'number')
    .map((e) => ({ date: e.date, value: e[field] }))
    .sort(byDate);
}

/**
 * Gleitender Durchschnitt: zu jedem Messtag der Schnitt aller Messungen der letzten `days` Kalendertage
 * (inklusive dieses Tages). Fehlende Tage werden einfach übersprungen.
 */
export function movingAverage(points, days = AVERAGE_DAYS) {
  const sorted = [...points].sort(byDate);
  return sorted.map((point, i) => {
    const n = dayNumber(point.date);
    const window = [];
    for (let j = i; j >= 0 && n - dayNumber(sorted[j].date) < days; j--) window.push(sorted[j].value);
    return { ...point, avg: round1(mean(window)) };
  });
}

function windowValues(points, today, fromDaysAgo, toDaysAgo) {
  const t = dayNumber(today);
  return points
    .filter((p) => {
      const ago = t - dayNumber(p.date);
      return ago >= fromDaysAgo && ago <= toDaysAgo;
    })
    .map((p) => p.value);
}

/** Schnitt der letzten 7 Tage (bis heute) oder null */
export function currentAverage(points, today, days = AVERAGE_DAYS) {
  const values = windowValues(points, today, 0, days - 1);
  return values.length ? round1(mean(values)) : null;
}

/**
 * Trend: Schnitt der letzten 7 Tage minus Schnitt der 7 Tage davor.
 * null, solange eines der beiden Fenster leer ist.
 */
export function weightTrend(points, today, days = AVERAGE_DAYS) {
  const current = windowValues(points, today, 0, days - 1);
  const previous = windowValues(points, today, days, 2 * days - 1);
  if (!current.length || !previous.length) return null;
  return {
    current: round1(mean(current)),
    previous: round1(mean(previous)),
    diff: round1(mean(current) - mean(previous)),
  };
}

const BODY_FIELDS = {
  weightKg: { label: 'ein Gewicht', unit: 'kg' },
  waistCm: { label: 'einen Umfang', unit: 'cm' },
};

/**
 * Eingaben für Gewicht und/oder Bauchumfang prüfen.
 * Leere Felder werden ausgelassen; required: Felder, die nicht leer sein dürfen.
 * Ist alles leer, meldet das erste Feld einen Fehler.
 */
export function validateBodyInput(raw, { required = [] } = {}) {
  const values = {};
  const errors = {};
  for (const [field, meta] of Object.entries(BODY_FIELDS)) {
    if (!(field in raw)) continue;
    const text = String(raw[field] ?? '').trim();
    const { min, max } = BODY_LIMITS[field];
    if (!text) {
      if (required.includes(field)) errors[field] = `Bitte ${meta.label} zwischen ${min} und ${max} ${meta.unit} eingeben.`;
      continue;
    }
    const value = parseNumber(text);
    if (!(value >= min && value <= max)) errors[field] = `Bitte ${meta.label} zwischen ${min} und ${max} ${meta.unit} eingeben.`;
    else values[field] = round1(value);
  }
  if (!Object.keys(values).length && !Object.keys(errors).length) {
    errors[Object.keys(raw).find((f) => f in BODY_FIELDS) ?? 'weightKg'] = 'Bitte mindestens einen Wert eingeben.';
  }
  return Object.keys(errors).length ? { values: null, errors } : { values, errors };
}
