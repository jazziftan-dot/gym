// Erfolge und Badges (rein, ohne Browser)
//
// Jedes Badge wird aus allen gespeicherten Daten berechnet – auch rückwirkend – und bekommt den
// Zeitpunkt, an dem es erreicht wurde. Freigeschaltete Badges merkt sich achievement-store.js
// (Setting 'achievements'), damit sie bleiben, auch wenn sich Daten später ändern.
//
// Ergebnis pro Badge: { ...Definition, value, target, unlocked, at } – value/target für die
// Fortschrittsanzeige («18/30 Tage»), at = Zeitpunkt (ms) oder null.

import { formatNumber, localDateKey } from './format.js';
import { addDays, recordsInWorkout, startOfWeek } from './stats.js';
import { dayNumber, dayTotals, isGoalDay, keyToTime, movingAverage, normalizeGoal, pushupStreak } from './tracking.js';

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'liegestuetze', label: 'Liegestütze', icon: 'flame' },
  { id: 'training', label: 'Training', icon: 'dumbbell' },
  { id: 'kraft', label: 'Kraft', icon: 'trophy' },
  { id: 'koerper', label: 'Körper', icon: 'scale' },
  { id: 'ernaehrung', label: 'Ernährung', icon: 'utensils' },
];

const PULLUP_IDS = ['klimmzuege', 'chin-ups'];
const BENCH_ID = 'bankdruecken';
const HEAVY_IDS = ['kniebeugen', 'kreuzheben'];
const HEAVY_KG = 100;

const round1 = (value) => Math.round(value * 10) / 10;

/** Erster Zeitpunkt, an dem der (laufend steigende) Wert das Ziel erreicht. events: [{ at, value }] zeitlich sortiert */
function firstReach(events, target) {
  return events.find((e) => e.value >= target)?.at ?? null;
}

// --- Vorberechnungen (einmal pro Auswertung) ------------------------------------------

function pushupFacts({ pushupDays, pushupGoal, today }) {
  const goal = normalizeGoal(pushupGoal);
  const days = [...pushupDays].sort((a, b) => (a.date < b.date ? -1 : 1));

  // Serie: Länge der laufenden Serie an jedem geschafften Tag
  const streakEvents = [];
  let run = 0;
  let previous = null;
  for (const day of days.filter((d) => isGoalDay(d, goal))) {
    run = previous && dayNumber(day.date) - dayNumber(previous) === 1 ? run + 1 : 1;
    previous = day.date;
    streakEvents.push({ at: keyToTime(day.date), value: run });
  }

  // Summe aller Wiederholungen, Tag für Tag
  const totalEvents = [];
  let total = 0;
  for (const day of days) {
    total += dayTotals(day).reps;
    totalEvents.push({ at: keyToTime(day.date), value: total });
  }

  // Bester Max-Test bis zu jedem Tag
  const testEvents = [];
  let bestTest = 0;
  for (const day of days) {
    const test = dayTotals(day).test;
    if (test !== null && test > bestTest) {
      bestTest = test;
      testEvents.push({ at: keyToTime(day.date), value: bestTest });
    }
  }

  return { streakEvents, currentStreak: pushupStreak(days, goal, today).current, totalEvents, total, testEvents, bestTest };
}

function trainingFacts({ workouts, bodyEntries, profile, now }) {
  const sorted = [...workouts].sort((a, b) => a.startedAt - b.startedAt);
  const countEvents = sorted.map((w, i) => ({ at: w.startedAt, value: i + 1 }));

  // Wochen (Mo–So) mit mindestens 2 Trainings, Folge von Wochen
  const perWeek = new Map();
  for (const w of sorted) {
    const week = startOfWeek(w.startedAt);
    if (!perWeek.has(week)) perWeek.set(week, []);
    perWeek.get(week).push(w.startedAt);
  }
  const goodWeeks = [...perWeek.entries()].filter(([, list]) => list.length >= 2).sort((a, b) => a[0] - b[0]);
  const weekEvents = [];
  let run = 0;
  let previousWeek = null;
  for (const [week, list] of goodWeeks) {
    run = previousWeek !== null && addDays(previousWeek, 7) === week ? run + 1 : 1;
    previousWeek = week;
    weekEvents.push({ at: list[1], value: run }); // erreicht mit dem 2. Training der Woche
  }
  // Laufende Folge: bis zu dieser Woche (falls schon 2 Trainings), sonst bis letzte Woche
  const good = new Set(goodWeeks.map(([week]) => week));
  const thisWeek = startOfWeek(now);
  let currentWeeks = 0;
  for (let week = good.has(thisWeek) ? thisWeek : addDays(thisWeek, -7); good.has(week); week = addDays(week, -7)) currentWeeks += 1;

  // Sätze der Kraft-Badges
  const pullupEvents = [];
  let bestPullups = 0;
  const benchEvents = [];
  let bestBench = 0;
  const heavyEvents = [];
  let bestHeavy = 0;
  const weights = [...bodyEntries].filter((e) => typeof e.weightKg === 'number').sort((a, b) => (a.date < b.date ? -1 : 1));
  const bodyWeightAt = (ts) => {
    let found = null;
    for (const e of weights) if (keyToTime(e.date) <= ts + 12 * 3600e3) found = e.weightKg;
    return found ?? weights[0]?.weightKg ?? profile?.weightKg ?? null;
  };
  for (const w of sorted) {
    for (const entry of w.exercises ?? []) {
      for (const set of entry.sets ?? []) {
        const reps = set.reps ?? 0;
        if (PULLUP_IDS.includes(entry.exerciseId) && reps > bestPullups) {
          bestPullups = reps;
          pullupEvents.push({ at: w.startedAt, value: reps });
        }
        if (entry.exerciseId === BENCH_ID && reps >= 1 && (set.weightKg ?? 0) > 0) {
          bestBench = Math.max(bestBench, set.weightKg);
          const bw = bodyWeightAt(w.startedAt);
          if (bw && set.weightKg >= bw) benchEvents.push({ at: w.startedAt, value: 1 });
        }
        if (HEAVY_IDS.includes(entry.exerciseId) && reps >= 1 && (set.weightKg ?? 0) > bestHeavy) {
          bestHeavy = set.weightKg;
          heavyEvents.push({ at: w.startedAt, value: bestHeavy });
        }
      }
    }
  }

  // Persönliche Rekorde: pro Training und Übung zählt ein neuer Rekord einmal
  const recordEvents = [];
  let records = 0;
  for (const w of sorted) {
    const exercises = new Set(recordsInWorkout(w, sorted).map((r) => r.exerciseId));
    if (exercises.size) {
      records += exercises.size;
      recordEvents.push({ at: w.startedAt, value: records });
    }
  }

  return {
    countEvents,
    count: sorted.length,
    weekEvents,
    currentWeeks,
    pullupEvents,
    bestPullups,
    benchEvents,
    bestBench,
    currentBodyWeight: weights.at(-1)?.weightKg ?? profile?.weightKg ?? null,
    heavyEvents,
    bestHeavy,
    recordEvents,
    records,
  };
}

function bodyFacts({ bodyEntries, photos, today }) {
  const points = bodyEntries
    .filter((e) => typeof e.weightKg === 'number')
    .map((e) => ({ date: e.date, value: e.weightKg }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  // Startgewicht = erste Messung; verglichen wird mit dem gleitenden 7-Tage-Schnitt (einzelne Ausreisser zählen nicht)
  const start = points[0]?.value ?? null;
  const averaged = movingAverage(points);
  const lossEvents = [];
  let bestLoss = 0;
  for (const p of averaged) {
    const loss = round1(start - p.avg);
    if (loss > bestLoss) {
      bestLoss = loss;
      lossEvents.push({ at: keyToTime(p.date), value: loss });
    }
  }
  const currentLoss = averaged.length ? Math.max(0, round1(start - averaged.at(-1).avg)) : 0;

  // Fotos: erstes Foto und Monate in Folge
  const sortedPhotos = [...photos].sort((a, b) => (a.date < b.date ? -1 : 1));
  const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
  const monthEvents = [];
  let run = 0;
  let previousMonth = null;
  for (const photo of sortedPhotos) {
    const m = monthIndex(photo.date);
    if (m === previousMonth) continue; // erstes Foto des Monats zählt
    run = previousMonth !== null && m === previousMonth + 1 ? run + 1 : 1;
    previousMonth = m;
    monthEvents.push({ at: keyToTime(photo.date), value: run });
  }
  // Laufende Folge: bis zu diesem Monat (falls schon ein Foto), sonst bis letzten Monat
  const months = new Set(sortedPhotos.map((p) => monthIndex(p.date)));
  const thisMonth = monthIndex(today);
  let currentMonths = 0;
  for (let m = months.has(thisMonth) ? thisMonth : thisMonth - 1; months.has(m); m -= 1) currentMonths += 1;

  return {
    start,
    lossEvents,
    currentLoss,
    firstPhotoAt: sortedPhotos.length ? keyToTime(sortedPhotos[0].date) : null,
    photoCount: sortedPhotos.length,
    monthEvents,
    currentMonths,
  };
}

function nutritionFacts({ recipeViews, favorites }) {
  const views = [...recipeViews].sort((a, b) => a.firstViewedAt - b.firstViewedAt);
  const favs = [...favorites].sort((a, b) => a.addedAt - b.addedAt);
  return {
    viewEvents: views.map((v, i) => ({ at: v.firstViewedAt, value: i + 1 })),
    views: views.length,
    favoriteEvents: favs.map((f, i) => ({ at: f.addedAt, value: i + 1 })),
    favorites: favs.length,
  };
}

// --- Definitionen ------------------------------------------------------------------------

const fmt = (n) => formatNumber(n);

/** Schwellen-Badge: value = laufender Wert, at = erstes Erreichen */
const reach = (eventsKey, valueKey, target) => (facts) => ({
  value: facts[valueKey],
  target,
  at: firstReach(facts[eventsKey], target),
});

export const ACHIEVEMENTS = [
  // Liegestütze
  ...[7, 30, 100, 365].map((n) => ({
    id: `ls-serie-${n}`,
    category: 'liegestuetze',
    short: String(n),
    title: `${n} Tage Serie`,
    text: `${n} Tage in Folge das Liegestütz-Tagesziel geschafft.`,
    unit: 'Tage',
    // Fortschritt = laufende Serie; freigeschaltet, sobald irgendwann eine Serie so lang war
    compute: (f) => ({ value: f.currentStreak, target: n, at: firstReach(f.streakEvents, n) }),
  })),
  ...[1000, 10000, 50000].map((n) => ({
    id: `ls-total-${n}`,
    category: 'liegestuetze',
    short: `${n / 1000}k`,
    title: `${fmt(n)} Liegestütze`,
    text: `Insgesamt ${fmt(n)} Liegestütze gemacht.`,
    unit: 'Wdh.',
    compute: reach('totalEvents', 'total', n),
  })),
  ...[30, 40, 50].map((n) => ({
    id: `ls-test-${n}`,
    category: 'liegestuetze',
    short: String(n),
    title: `${n} am Stück`,
    text: `Beim Max-Test erstmals ${n} Liegestütze am Stück.`,
    unit: 'Wdh.',
    compute: reach('testEvents', 'bestTest', n),
  })),

  // Training
  {
    id: 'tr-1',
    category: 'training',
    short: '1',
    title: 'Erstes Training',
    text: 'Das erste Training abgeschlossen.',
    unit: 'Training',
    compute: reach('countEvents', 'count', 1),
  },
  ...[10, 50, 100, 250].map((n) => ({
    id: `tr-${n}`,
    category: 'training',
    short: String(n),
    title: `${n} Trainings`,
    text: `${n} Trainings abgeschlossen.`,
    unit: 'Trainings',
    compute: reach('countEvents', 'count', n),
  })),
  {
    id: 'tr-4wochen',
    category: 'training',
    short: '4×2',
    title: 'Dranbleiben',
    text: '4 Wochen in Folge mindestens 2 Trainings pro Woche.',
    unit: 'Wochen',
    compute: (f) => ({ value: f.currentWeeks, target: 4, at: firstReach(f.weekEvents, 4) }),
  },

  // Kraft
  ...[
    [1, 'Erster Klimmzug', 'Den ersten Klimmzug geschafft (Ober- oder Untergriff).'],
    [5, '5 Klimmzüge', '5 Klimmzüge am Stück.'],
    [10, '10 Klimmzüge', '10 Klimmzüge am Stück.'],
  ].map(([n, title, text]) => ({
    id: `kr-klimmzug-${n}`,
    category: 'kraft',
    short: String(n),
    title,
    text,
    unit: 'Wdh.',
    compute: reach('pullupEvents', 'bestPullups', n),
  })),
  {
    id: 'kr-bank-kg',
    category: 'kraft',
    short: '×1',
    title: 'Eigenes Gewicht',
    text: 'Bankdrücken (Langhantel) mit dem eigenen Körpergewicht.',
    unit: 'kg',
    compute: (f) => ({
      value: f.bestBench,
      target: f.currentBodyWeight ? Math.round(f.currentBodyWeight) : null,
      at: f.benchEvents[0]?.at ?? null,
    }),
  },
  {
    id: 'kr-100kg',
    category: 'kraft',
    short: '100',
    title: '100 kg bewegt',
    text: `Kniebeuge oder Kreuzheben mit ${HEAVY_KG} kg.`,
    unit: 'kg',
    compute: reach('heavyEvents', 'bestHeavy', HEAVY_KG),
  },
  {
    id: 'kr-rekorde-10',
    category: 'kraft',
    short: '10',
    title: '10 Rekorde',
    text: '10 neue persönliche Rekorde (pro Training und Übung einer).',
    unit: 'Rekorde',
    compute: reach('recordEvents', 'records', 10),
  },

  // Körper
  {
    id: 'kp-foto-1',
    category: 'koerper',
    short: '1',
    title: 'Erstes Foto',
    text: 'Das erste Progress-Foto aufgenommen.',
    unit: 'Foto',
    compute: (f) => ({ value: f.photoCount, target: 1, at: f.firstPhotoAt }),
  },
  {
    id: 'kp-foto-6monate',
    category: 'koerper',
    short: '6',
    title: '6 Monate Fotos',
    text: '6 Monate in Folge mindestens ein Progress-Foto pro Monat.',
    unit: 'Monate',
    compute: (f) => ({ value: f.currentMonths, target: 6, at: firstReach(f.monthEvents, 6) }),
  },
  ...[2, 5].map((n) => ({
    id: `kp-minus-${n}`,
    category: 'koerper',
    short: `−${n}`,
    title: `−${n} kg`,
    text: `${n} kg unter dem Startgewicht (erste Messung), gemessen am 7-Tage-Schnitt.`,
    unit: 'kg',
    compute: (f) => ({ value: f.currentLoss, target: n, at: firstReach(f.lossEvents, n) }),
  })),

  // Ernährung
  {
    id: 'er-rezepte-50',
    category: 'ernaehrung',
    short: '50',
    title: 'Rezept-Entdecker',
    text: '50 verschiedene Rezepte angeschaut.',
    unit: 'Rezepte',
    compute: reach('viewEvents', 'views', 50),
  },
  {
    id: 'er-favoriten-10',
    category: 'ernaehrung',
    short: '10',
    title: '10 Favoriten',
    text: '10 Rezepte als Favoriten gespeichert.',
    unit: 'Favoriten',
    compute: reach('favoriteEvents', 'favorites', 10),
  },
];

/**
 * Alle Badges auswerten.
 * data: { pushupDays, pushupGoal, workouts, bodyEntries, photos, recipeViews, favorites, profile, today, now }
 * stored: { [id]: Zeitpunkt } bereits freigeschaltete Badges (bleiben freigeschaltet)
 */
export function evaluateAchievements(data, stored = {}) {
  const input = {
    pushupDays: [],
    pushupGoal: null,
    workouts: [],
    bodyEntries: [],
    photos: [],
    recipeViews: [],
    favorites: [],
    profile: null,
    now: Date.now(),
    ...data,
  };
  input.today ??= localDateKey(input.now);
  const facts = {
    ...pushupFacts(input),
    ...trainingFacts(input),
    ...bodyFacts(input),
    ...nutritionFacts(input),
  };
  return ACHIEVEMENTS.map((def) => {
    const { value, target, at } = def.compute(facts);
    const storedAt = stored[def.id] ?? null;
    const unlockedAt = storedAt ?? at;
    return {
      ...def,
      value: Math.max(0, value ?? 0),
      target,
      unlocked: unlockedAt !== null,
      at: unlockedAt,
      // Anteil für «fast geschafft» (0–1)
      ratio: unlockedAt !== null ? 1 : target ? Math.min(0.99, Math.max(0, (value ?? 0) / target)) : 0,
    };
  });
}

/** Neu freigeschaltet = jetzt erreicht, aber noch nicht gespeichert */
export function newlyUnlocked(results, stored = {}) {
  return results.filter((r) => r.unlocked && !(r.id in stored));
}

/** Die gesperrten Badges, die am nächsten dran sind */
export function nextAchievements(results, count = 3) {
  return results
    .filter((r) => !r.unlocked && r.ratio > 0)
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, count);
}

/** Fortschritt als Text, z. B. «18/30 Tage», «1’250/10’000 Wdh.», «62.5/80 kg» */
export function progressText(result) {
  if (result.target === null || result.target === undefined) return 'Körpergewicht fehlt';
  const number = (n) => formatNumber(n, Number.isInteger(n) ? 0 : 1);
  return `${number(Math.min(result.value, result.target))}/${number(result.target)} ${result.unit}`;
}
