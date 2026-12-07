// Monatsrückblick (rein, ohne Browser): Kennzahlen eines abgeschlossenen Monats.
//
// Monate als Schlüssel «YYYY-MM» (lokale Zeit). Ein Rückblick gibt es für jeden abgeschlossenen
// Monat ab dem ersten Monat mit Daten. Alles wird aus den gespeicherten Daten berechnet.

import { ACHIEVEMENTS } from './achievements.js';
import { LOCALE } from './config.js';
import { localDateKey } from './format.js';
import { muscleLoad, topMuscles } from './muscles.js';
import { recordsInWorkout } from './stats.js';
import { bodySeries, dayNumber, dayTotals, movingAverage, normalizeGoal, pushupStreak } from './tracking.js';

const pad = (n) => String(n).padStart(2, '0');

/** Setting: zuletzt angeschauter Rückblick ('YYYY-MM') – steuert den Hinweis auf Home */
export const REVIEW_SEEN_KEY = 'reviewSeen';

export const isValidMonthKey = (key) => typeof key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);

/** Monat eines Zeitstempels oder Datums-Schlüssels ('YYYY-MM-DD') */
export function monthKeyOf(value) {
  return (typeof value === 'string' ? value : localDateKey(value)).slice(0, 7);
}

/** Monat verschieben: shiftMonth('2026-01', -1) → '2025-12' */
export function shiftMonth(key, delta) {
  const [year, month] = key.split('-').map(Number);
  const d = new Date(year, month - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Zeitraum [from, to) in ms und als Datums-Schlüssel, dazu die Anzahl Tage */
export function monthRange(key) {
  const [year, month] = key.split('-').map(Number);
  const from = new Date(year, month - 1, 1).getTime();
  const to = new Date(year, month, 1).getTime();
  const next = shiftMonth(key, 1);
  return { from, to, fromKey: `${key}-01`, toKey: `${next}-01`, days: new Date(year, month, 0).getDate() };
}

const monthFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
const monthOnlyFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long' });

/** «November 2026» bzw. ohne Jahr «November» */
export function monthLabel(key, { year = true } = {}) {
  const [y, m] = key.split('-').map(Number);
  return (year ? monthFormat : monthOnlyFormat).format(new Date(y, m - 1, 1));
}

/** Erster Monat mit irgendwelchen Daten (Training, Liegestütze, Körper, Fotos) oder null */
export function firstDataMonth({ workouts = [], pushupDays = [], bodyEntries = [], photos = [] }) {
  const keys = [
    ...workouts.map((w) => monthKeyOf(w.startedAt)),
    ...pushupDays.filter((d) => d.rounds?.length).map((d) => monthKeyOf(d.date)),
    ...bodyEntries.map((e) => monthKeyOf(e.date)),
    ...photos.map((p) => monthKeyOf(p.date)),
  ];
  return keys.length ? keys.sort()[0] : null;
}

/** Abgeschlossene Monate mit Rückblick, neueste zuerst (ab dem ersten Monat mit Daten bis Vormonat) */
export function availableMonths(data, now = Date.now()) {
  const first = firstDataMonth(data);
  const last = shiftMonth(monthKeyOf(now), -1);
  if (!first || first > last) return [];
  const months = [];
  for (let key = last; key >= first; key = shiftMonth(key, -1)) months.push(key);
  return months;
}

/** Hat der Monat überhaupt Daten? (Hinweis auf Home nur dann) */
export function monthHasData(data, key) {
  const inMonth = (value) => monthKeyOf(value) === key;
  return (
    (data.workouts ?? []).some((w) => inMonth(w.startedAt)) ||
    (data.pushupDays ?? []).some((d) => d.rounds?.length && inMonth(d.date)) ||
    (data.bodyEntries ?? []).some((e) => inMonth(e.date)) ||
    (data.photos ?? []).some((p) => inMonth(p.date))
  );
}

/**
 * Hinweis «Dein Rückblick für … ist bereit»: für den Vormonat, solange er nicht angeschaut oder
 * ausgeblendet wurde (Setting reviewSeen = 'YYYY-MM') und nur, wenn es Daten gibt. → Monat oder null
 */
export function reviewReminder(data, seen, now = Date.now()) {
  const key = shiftMonth(monthKeyOf(now), -1);
  if (seen && seen >= key) return null;
  return monthHasData(data, key) ? key : null;
}

/** Veränderung in Prozent (gerundet) oder null, wenn es vorher nichts gab */
export function percentChange(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function trainingTotals(workouts) {
  return {
    count: workouts.length,
    durationSec: workouts.reduce((sum, w) => sum + (w.durationSec ?? 0), 0),
    volumeKg: Math.round(workouts.reduce((sum, w) => sum + (w.totals?.volumeKg ?? 0), 0)),
  };
}

const inRange = (from, to) => (w) => w.startedAt >= from && w.startedAt < to;

/**
 * Neue persönliche Rekorde im Monat. Pro Übung und Art nur der beste Wert des Monats
 * (steigert man sich dreimal, zählt das als ein Eintrag), neueste zuerst.
 * → [{ exerciseId, name, kind, value, previous, startedAt }]
 */
export function monthRecords(monthWorkouts, allWorkouts) {
  const best = new Map();
  const ordered = [...monthWorkouts].sort((a, b) => a.startedAt - b.startedAt);
  // «bisher» = Bestwert vor dem Monat
  const firstPrevious = new Map();
  for (const workout of ordered) {
    for (const record of recordsInWorkout(workout, allWorkouts)) {
      const key = `${record.exerciseId}|${record.kind.id}`;
      if (!firstPrevious.has(key)) firstPrevious.set(key, record.previous);
      const current = best.get(key);
      if (!current || record.value > current.value) best.set(key, { ...record, startedAt: workout.startedAt });
    }
  }
  return [...best.entries()]
    .map(([key, record]) => ({ ...record, previous: firstPrevious.get(key) }))
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** Gewicht im Monat: 7-Tage-Schnitt am ersten und letzten Messtag (glättet Tagesschwankungen) */
export function monthWeight(bodyEntries, key) {
  const points = movingAverage(bodySeries(bodyEntries, 'weightKg')).filter((p) => monthKeyOf(p.date) === key);
  if (!points.length) return null;
  const start = points[0].avg;
  const end = points.at(-1).avg;
  return {
    points: points.map((p) => ({ date: p.date, value: p.value, avg: p.avg })),
    start,
    end,
    diff: Math.round((end - start) * 10) / 10,
    measurements: points.length,
  };
}

/** So viele Tage vor dem 1. bzw. nach dem Monatsende zählt ein Foto noch als «Monatsanfang/-ende» */
export const PHOTO_EDGE_DAYS = 7;

/**
 * Vorher-Nachher-Fotos eines Monats. Bei einem Foto pro Monat (Erinnerung alle 30 Tage) liegt das
 * Foto «vom Monatsende» oft in den ersten Tagen des Folgemonats – darum:
 *   vorher  = Foto am nächsten zum Monatsanfang (bis 7 Tage davor, sonst das erste im Monat)
 *   nachher = Foto am nächsten zum Monatsende   (bis 7 Tage danach, sonst das letzte im Monat)
 * An beiden Tagen dieselbe Ansicht (am liebsten «vorne»). Nur ein Tag → nur ein Foto.
 */
export function monthPhotos(photos, key) {
  const { fromKey, toKey } = monthRange(key);
  const fromDay = dayNumber(fromKey);
  const toDay = dayNumber(toKey); // erster Tag des Folgemonats
  const inMonth = photos.filter((p) => monthKeyOf(p.date) === key);
  const startCandidates = photos.filter((p) => dayNumber(p.date) >= fromDay - PHOTO_EDGE_DAYS && dayNumber(p.date) < toDay);
  const endCandidates = photos.filter((p) => dayNumber(p.date) >= fromDay && dayNumber(p.date) < toDay + PHOTO_EDGE_DAYS);
  if (!startCandidates.length && !endCandidates.length) return { before: null, after: null, count: 0 };

  const closest = (list, day) => list.reduce((best, p) => (!best || Math.abs(dayNumber(p.date) - day) < Math.abs(dayNumber(best.date) - day) ? p : best), null);
  const beforeDate = closest(startCandidates, fromDay)?.date ?? null;
  const afterDate = closest(endCandidates, toDay - 1)?.date ?? null;
  const onDay = (date) => photos.filter((p) => p.date === date).sort((a, b) => a.createdAt - b.createdAt);
  if (!beforeDate || !afterDate || beforeDate >= afterDate) {
    const only = beforeDate ?? afterDate;
    return { before: onDay(only)[0], after: null, count: inMonth.length };
  }
  const startViews = onDay(beforeDate);
  const endViews = onDay(afterDate);
  const common = ['vorne', 'seitlich', 'hinten'].find((view) => startViews.some((p) => p.view === view) && endViews.some((p) => p.view === view));
  return {
    before: common ? startViews.find((p) => p.view === common) : startViews[0],
    after: common ? endViews.find((p) => p.view === common) : endViews[0],
    count: inMonth.length,
  };
}

/** Erfolge, die im Monat freigeschaltet wurden (unlocked = { id: Zeitpunkt }) */
export function monthAchievements(unlocked, from, to) {
  return ACHIEVEMENTS.filter((a) => unlocked[a.id] >= from && unlocked[a.id] < to)
    .map((a) => ({ ...a, unlocked: true, at: unlocked[a.id] }))
    .sort((a, b) => a.at - b.at);
}

/**
 * Rückblick für einen Monat.
 * data: { workouts, pushupDays, pushupGoal, bodyEntries, photos, unlocked, exerciseFor }
 */
export function buildReview(key, data) {
  const { workouts = [], pushupDays = [], pushupGoal = null, bodyEntries = [], photos = [], unlocked = {}, exerciseFor } = data;
  const range = monthRange(key);
  const prevRange = monthRange(shiftMonth(key, -1));
  const monthWorkouts = workouts.filter(inRange(range.from, range.to));
  const current = trainingTotals(monthWorkouts);
  const previous = trainingTotals(workouts.filter(inRange(prevRange.from, prevRange.to)));

  const goal = normalizeGoal(pushupGoal);
  const monthDays = pushupDays.filter((d) => monthKeyOf(d.date) === key);
  const totals = monthDays.map(dayTotals);
  const pushups = {
    total: totals.reduce((sum, t) => sum + t.reps, 0),
    rounds: totals.reduce((sum, t) => sum + t.rounds, 0),
    activeDays: totals.filter((t) => t.rounds > 0).length,
    longestStreak: pushupStreak(monthDays, goal, range.fromKey).best,
    bestTest: Math.max(0, ...totals.map((t) => t.test ?? 0)) || null,
  };

  const load = muscleLoad({ workouts, pushupDays, from: range.from, to: range.to, weeks: range.days / 7, exerciseFor });

  return {
    key,
    label: monthLabel(key),
    range,
    training: {
      ...current,
      previous,
      change: {
        count: percentChange(current.count, previous.count),
        durationSec: percentChange(current.durationSec, previous.durationSec),
        volumeKg: percentChange(current.volumeKg, previous.volumeKg),
      },
    },
    records: monthRecords(monthWorkouts, workouts),
    pushups,
    weight: monthWeight(bodyEntries, key),
    muscles: topMuscles(load, 3),
    achievements: monthAchievements(unlocked, range.from, range.to),
    photos: monthPhotos(photos, key),
  };
}
