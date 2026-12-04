// Liegestütze: Runden pro Tag (Store 'pushups') und Tagesziel (Setting 'pushupGoal').
// Datenform und Rechenregeln: siehe tracking.js

import { getAll, getSetting, setSetting, updateRecord } from './db.js';
import { normalizeGoal } from './tracking.js';

const STORE = 'pushups';

/** Alle Tage mit Liegestützen, älteste zuerst */
export async function listPushupDays() {
  return (await getAll(STORE)).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Runde (oder Max-Test) zu einem Tag hinzufügen. Gibt den gespeicherten Tag zurück.
 * backfilled: für einen früheren Tag nachgetragen (at ist dann keine echte Uhrzeit)
 */
export function addRound(date, reps, { test = false, at = Date.now(), backfilled = false } = {}) {
  const round = { reps, at, ...(test && { test: true }), ...(backfilled && { backfilled: true }) };
  return updateRecord(STORE, date, (day) => ({
    date,
    rounds: [...(day?.rounds ?? []), round].sort((a, b) => a.at - b.at),
  }));
}

/** Runde an Position index löschen; ohne Runden verschwindet der ganze Tag */
export function removeRound(date, index) {
  return updateRecord(STORE, date, (day) => {
    if (!day) return null;
    const rounds = day.rounds.filter((_, i) => i !== index);
    return rounds.length ? { ...day, rounds } : null;
  });
}

/** Letzte Runde eines Tages löschen (für «Rückgängig») – nur, wenn sie noch dieselbe ist */
export function removeRoundAt(date, at) {
  return updateRecord(STORE, date, (day) => {
    if (!day) return null;
    const rounds = day.rounds.filter((r) => r.at !== at);
    return rounds.length ? { ...day, rounds } : null;
  });
}

export async function getPushupGoal() {
  return normalizeGoal(await getSetting('pushupGoal'));
}

export const savePushupGoal = (goal) => setSetting('pushupGoal', goal);
