// Körpergewicht und Bauchumfang: ein Datensatz pro Tag (Store 'body')
// { date: 'YYYY-MM-DD', weightKg?, waistCm?, updatedAt }. Rechenregeln: siehe tracking.js

import { getAll, remove, updateRecord } from './db.js';

const STORE = 'body';
const FIELDS = ['weightKg', 'waistCm'];

/** Alle Einträge, älteste zuerst */
export async function listBodyEntries() {
  return (await getAll(STORE)).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Werte für einen Tag setzen (andere Werte des Tages bleiben erhalten) */
export function saveBodyValues(date, values) {
  return updateRecord(STORE, date, (entry) => ({ ...(entry ?? {}), date, ...values, updatedAt: Date.now() }));
}

/** Einen Wert eines Tages löschen; bleibt nichts übrig, verschwindet der Tag */
export function removeBodyValue(date, field) {
  return updateRecord(STORE, date, (entry) => {
    if (!entry) return null;
    const { [field]: _removed, ...rest } = entry;
    return FIELDS.some((f) => typeof rest[f] === 'number') ? { ...rest, updatedAt: Date.now() } : null;
  });
}

export const removeBodyEntry = (date) => remove(STORE, date);
