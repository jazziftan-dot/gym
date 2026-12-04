// Auswertungen für Verlauf, Rekorde und Progression.
// Rein, ohne Browser und Datenbank → in Node testbar.
//
// «Verlauf einer Übung» (history) = Liste von Einheiten, ältere zuerst:
//   [{ workoutId, startedAt, name, type, sets: [{ reps, weightKg, seconds }] }]

export const DEFAULT_REP_TARGET = 10;
export const DEFAULT_INCREMENT_KG = 2.5;

const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;

/** Geschätztes 1-RM nach Epley: Gewicht × (1 + Wdh. / 30). Bei 1 Wdh. = Gewicht. */
export function epley(weightKg, reps) {
  if (!(weightKg > 0) || !(reps > 0)) return 0;
  return reps === 1 ? weightKg : round1(weightKg * (1 + reps / 30));
}

/** Wert eines einzelnen Satzes für eine Kennzahl */
function setValue(kind, type, set) {
  const reps = set.reps ?? 0;
  if (kind === 'maxSeconds') return set.seconds ?? 0;
  if (reps <= 0) return 0;
  if (kind === 'bestWeight') return set.weightKg ?? 0;
  if (kind === 'e1rm') return type === 'gewicht' ? epley(set.weightKg ?? 0, reps) : 0;
  if (kind === 'maxReps') return reps;
  return 0;
}

/** Kennzahlen einer Übung in einem Training (nur erledigte Sätze) */
export function sessionStats(type, sets) {
  const stats = { bestWeight: 0, e1rm: 0, volume: 0, maxReps: 0, totalReps: 0, maxSeconds: 0, totalSeconds: 0 };
  for (const set of sets) {
    if (set.done === false) continue;
    if (type === 'zeit') {
      stats.maxSeconds = Math.max(stats.maxSeconds, set.seconds ?? 0);
      stats.totalSeconds += set.seconds ?? 0;
      continue;
    }
    const reps = set.reps ?? 0;
    if (reps <= 0) continue;
    stats.maxReps = Math.max(stats.maxReps, reps);
    stats.totalReps += reps;
    stats.bestWeight = Math.max(stats.bestWeight, set.weightKg ?? 0);
    stats.volume += (set.weightKg ?? 0) * reps;
    stats.e1rm = Math.max(stats.e1rm, setValue('e1rm', type, set));
  }
  stats.volume = round1(stats.volume);
  return stats;
}

/** Kennzahlen fürs Diagramm, je nach Art der Übung */
export const METRICS = {
  gewicht: [
    { id: 'bestWeight', label: 'Gewicht', unit: 'kg' },
    { id: 'e1rm', label: '1-RM', unit: 'kg' },
    { id: 'volume', label: 'Volumen', unit: 'kg' },
  ],
  koerpergewicht: [
    { id: 'maxReps', label: 'Meiste Wdh.', unit: 'Wdh.' },
    { id: 'totalReps', label: 'Wdh. gesamt', unit: 'Wdh.' },
    { id: 'bestWeight', label: 'Zusatz-kg', unit: 'kg' },
  ],
  zeit: [
    { id: 'maxSeconds', label: 'Längste Zeit', unit: 's' },
    { id: 'totalSeconds', label: 'Zeit gesamt', unit: 's' },
  ],
};

/** Persönliche Rekorde je Art. perSet: Rekord eines einzelnen Satzes, sonst eines ganzen Trainings. */
export const RECORD_KINDS = {
  gewicht: [
    { id: 'bestWeight', label: 'Schwerstes Gewicht', unit: 'kg', perSet: true },
    { id: 'e1rm', label: '1-RM (geschätzt)', unit: 'kg', perSet: true },
    { id: 'volume', label: 'Volumen in einem Training', unit: 'kg', perSet: false },
  ],
  koerpergewicht: [
    { id: 'maxReps', label: 'Meiste Wdh. in einem Satz', unit: 'Wdh.', perSet: true },
    { id: 'bestWeight', label: 'Schwerstes Zusatzgewicht', unit: 'kg', perSet: true },
    { id: 'totalReps', label: 'Wdh. in einem Training', unit: 'Wdh.', perSet: false },
  ],
  zeit: [
    { id: 'maxSeconds', label: 'Längste Zeit', unit: 's', perSet: true },
    { id: 'totalSeconds', label: 'Zeit in einem Training', unit: 's', perSet: false },
  ],
};

/** Welche Satz-Rekorde während des Trainings gemeldet werden (wichtigster zuerst) */
const LIVE_KINDS = { gewicht: ['bestWeight', 'e1rm'], koerpergewicht: ['bestWeight', 'maxReps'], zeit: ['maxSeconds'] };

export const recordKind = (type, id) => (RECORD_KINDS[type] ?? []).find((k) => k.id === id);

/**
 * Bestwerte aus einem Verlauf: { [kindId]: { value, startedAt, workoutId, set? } }
 * Bei Gleichstand zählt der frühere. Einheiten mit anderer Art werden übersprungen.
 */
export function recordsFromHistory(type, history) {
  const records = {};
  const consider = (id, value, session, set) => {
    if (value > 0 && value > (records[id]?.value ?? 0)) {
      records[id] = { value, startedAt: session.startedAt, workoutId: session.workoutId, ...(set ? { set: { reps: set.reps ?? null, weightKg: set.weightKg ?? null, seconds: set.seconds ?? null } } : {}) };
    }
  };
  for (const session of history) {
    if ((session.type ?? type) !== type) continue;
    for (const kind of RECORD_KINDS[type] ?? []) {
      if (kind.perSet) {
        for (const set of session.sets) if (set.done !== false) consider(kind.id, setValue(kind.id, type, set), session, set);
      } else {
        consider(kind.id, sessionStats(type, session.sets)[kind.id], session);
      }
    }
  }
  return records;
}

/**
 * Prüft beim Abhaken, ob ein Satz einen neuen Rekord aufstellt.
 * baseline: Bestwerte bisher ({ kindId: value }) – aus früheren Trainings und den
 * schon abgehakten Sätzen von heute. Ohne frühere Trainings (hasHistory = false) gibt es
 * keine Meldung, sonst wäre beim ersten Mal jeder Satz ein «Rekord».
 * Gibt { kind, value, previous } zurück oder null.
 */
export function checkSetRecord(type, set, baseline, hasHistory) {
  if (!hasHistory) return null;
  for (const id of LIVE_KINDS[type] ?? []) {
    const value = setValue(id, type, set);
    const previous = baseline[id] ?? 0;
    if (value > 0 && value > previous) return { kind: recordKind(type, id), value, previous };
  }
  return null;
}

/** Bestwerte als einfache Zahlen ({ kindId: value }) aus Rekorden */
export function baselineFrom(records) {
  return Object.fromEntries(Object.entries(records).map(([id, r]) => [id, r.value]));
}

/** Bestwerte um einen weiteren Satz ergänzen (gibt ein neues Objekt zurück) */
export function raiseBaseline(type, baseline, set) {
  const next = { ...baseline };
  for (const id of LIVE_KINDS[type] ?? []) next[id] = Math.max(next[id] ?? 0, setValue(id, type, set));
  return next;
}

/**
 * Rekorde der abgehakten Sätze einer Übung im laufenden Training, in der Reihenfolge
 * des Abhakens. history = frühere Einheiten dieser Übung.
 * → Map(setIndex → { kind, value, previous })
 */
export function liveRecords(entry, history) {
  const earlier = history.filter((s) => s.type === entry.type);
  let baseline = baselineFrom(recordsFromHistory(entry.type, earlier));
  const done = entry.sets
    .map((set, index) => ({ set, index }))
    .filter(({ set }) => set.done)
    .sort((a, b) => (a.set.doneAt ?? 0) - (b.set.doneAt ?? 0));
  const result = new Map();
  for (const { set, index } of done) {
    const record = checkSetRecord(entry.type, set, baseline, earlier.length > 0);
    if (record) result.set(index, record);
    baseline = raiseBaseline(entry.type, baseline, set);
  }
  return result;
}

/** Verlauf einer Übung aus allen Trainings (ältere zuerst) */
export function historyFromWorkouts(workouts, exerciseId) {
  const sessions = [];
  for (const workout of workouts) {
    const entry = workout.exercises.find((e) => e.exerciseId === exerciseId);
    if (entry) sessions.push({ workoutId: workout.id, startedAt: workout.startedAt, name: entry.name, type: entry.type, group: entry.group, sets: entry.sets });
  }
  return sessions.sort((a, b) => a.startedAt - b.startedAt);
}

/**
 * Neue Rekorde in einem Training im Vergleich zu allen früheren Trainings.
 * Übungen, die zum ersten Mal gemacht wurden, zählen nicht.
 * → [{ exerciseId, name, kind, value, previous }]
 */
export function recordsInWorkout(workout, allWorkouts) {
  const earlier = allWorkouts.filter((w) => w.startedAt < workout.startedAt);
  const result = [];
  for (const entry of workout.exercises) {
    const previousSessions = historyFromWorkouts(earlier, entry.exerciseId).filter((s) => s.type === entry.type);
    if (previousSessions.length === 0) continue;
    const before = recordsFromHistory(entry.type, previousSessions);
    const now = recordsFromHistory(entry.type, [{ workoutId: workout.id, startedAt: workout.startedAt, type: entry.type, sets: entry.sets }]);
    for (const kind of RECORD_KINDS[entry.type] ?? []) {
      const value = now[kind.id]?.value ?? 0;
      const previous = before[kind.id]?.value ?? 0;
      if (value > previous) result.push({ exerciseId: entry.exerciseId, name: entry.name, kind, value, previous });
    }
  }
  return result;
}

// --- Progression ----------------------------------------------------------------

export const repTargetOf = (exercise) => exercise.repTarget ?? DEFAULT_REP_TARGET;
export const incrementOf = (exercise) => exercise.increment ?? DEFAULT_INCREMENT_KG;

/**
 * Vorschlag fürs nächste Mal: Wurde mit dem Arbeitsgewicht (= schwerstes Gewicht)
 * in allen Sätzen das Wiederholungsziel erreicht, gibt es + Steigerung
 * (2,5 kg, bei kleinen Übungen 1 kg). Leichtere Sätze (Aufwärmen) zählen nicht.
 * → { weightKg, fromKg, repTarget, increment, sets } oder null
 */
export function progressionSuggestion(exercise, lastSets) {
  if (exercise.type !== 'gewicht' || !lastSets?.length) return null;
  const sets = lastSets.filter((s) => s.done !== false && (s.reps ?? 0) > 0);
  if (sets.length === 0) return null;
  const working = Math.max(...sets.map((s) => s.weightKg ?? 0));
  if (!(working > 0)) return null;
  const workSets = sets.filter((s) => (s.weightKg ?? 0) === working);
  const repTarget = repTargetOf(exercise);
  if (!workSets.every((s) => s.reps >= repTarget)) return null;
  const increment = incrementOf(exercise);
  return { weightKg: round2(working + increment), fromKg: working, repTarget, increment, sets: workSets.length };
}

// --- Druck und Zug ----------------------------------------------------------------

const GROUP_PATTERN = { brust: 'druck', schultern: 'druck', trizeps: 'druck', ruecken: 'zug', bizeps: 'zug' };

/** 'druck', 'zug' oder null (Beine, Bauch). Eine Übung kann es mit pattern selbst festlegen. */
export function movementPattern(exercise) {
  if (exercise && exercise.pattern !== undefined) return exercise.pattern;
  return GROUP_PATTERN[exercise?.group] ?? null;
}

/**
 * 'ok', 'leer' oder 'zuVielDruck'. Warnung, wenn es deutlich mehr Druck- als Zugsätze
 * sind: mindestens 4 Sätze mehr und mehr als das 1,5-Fache.
 */
export function balanceStatus(druck, zug) {
  if (druck + zug === 0) return 'leer';
  if (druck - zug >= 4 && druck > zug * 1.5) return 'zuVielDruck';
  return 'ok';
}

// --- Kalender und Wochen ------------------------------------------------------------

/** Montag 00:00 (lokale Zeit) der Woche, in der ts liegt */
export function startOfWeek(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** Tage addieren (sommerzeitfest) */
export function addDays(ts, days) {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** Kalenderwoche nach ISO 8601 */
export function isoWeek(ts) {
  const d = new Date(ts);
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
}

/**
 * Wochenübersicht ab weekStart (Montag).
 * patternOf(entry) → 'druck' | 'zug' | null
 */
export function weekSummary(workouts, weekStart, patternOf = movementPattern) {
  const end = addDays(weekStart, 7);
  const list = workouts.filter((w) => w.startedAt >= weekStart && w.startedAt < end).sort((a, b) => a.startedAt - b.startedAt);
  const groups = {};
  let sets = 0;
  let volumeKg = 0;
  let druck = 0;
  let zug = 0;
  for (const workout of list) {
    volumeKg += workout.totals?.volumeKg ?? 0;
    for (const entry of workout.exercises) {
      const n = entry.sets.length;
      groups[entry.group] = (groups[entry.group] ?? 0) + n;
      sets += n;
      const pattern = patternOf(entry);
      if (pattern === 'druck') druck += n;
      if (pattern === 'zug') zug += n;
    }
  }
  return { workouts: list, count: list.length, sets, volumeKg: round1(volumeKg), groups, druck, zug, balance: balanceStatus(druck, zug) };
}

/** Monatsraster (Montag zuerst): Wochen mit 7 Tagen, Tage ausserhalb des Monats = null */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const cells = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
