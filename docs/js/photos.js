// Progress-Fotos (rein, ohne Browser): Ansichten, Grössen, Erinnerung, Zeitstrahl, Vergleich
//
// Datensatz im Store 'photos':
//   { id, date: 'YYYY-MM-DD', view: 'vorne'|'seitlich'|'hinten', note?, width, height, bytes, thumb, createdAt, updatedAt? }
// Das Bild selbst liegt im Store 'photoImages' als { id, dataUrl } (JPEG, max. 1600 px).
// Gewicht und Bauchumfang werden nicht im Foto gespeichert, sondern beim Anzeigen aus dem Store 'body'
// gelesen (gleicher Tag) – so stimmen die Zahlen auch, wenn der Wert später nachgetragen wird.

import { formatNumber } from './format.js';
import { addDaysKey, dayNumber } from './tracking.js';

export const PHOTO_VIEWS = [
  { id: 'vorne', label: 'Vorne' },
  { id: 'seitlich', label: 'Seitlich' },
  { id: 'hinten', label: 'Hinten' },
];
export const photoViewLabel = (id) => PHOTO_VIEWS.find((v) => v.id === id)?.label ?? id;
const viewOrder = (id) => PHOTO_VIEWS.findIndex((v) => v.id === id);

export const PHOTO_MAX_SIZE = 1600; // längere Seite in px
export const PHOTO_QUALITY = 0.8; // JPEG
export const THUMB_SIZE = 360;
export const THUMB_QUALITY = 0.7;
export const PHOTO_REMINDER_DAYS = 30;
export const PHOTO_SNOOZE_DAYS = 7;
export const NOTE_MAX = 300;
/** Fehlt am Tag des Fotos ein Wert, gilt eine Messung bis so viele Tage daneben */
export const BODY_NEAR_DAYS = 3;

/** Grösse so verkleinern, dass die längere Seite höchstens max ist (nie vergrössern) */
export function fitSize(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Neueste zuerst; am selben Tag: vorne, seitlich, hinten */
export function sortPhotos(photos) {
  return [...photos].sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? 1 : -1) : viewOrder(a.view) - viewOrder(b.view) || a.createdAt - b.createdAt,
  );
}

/** Zeitstrahl: Monate (neueste zuerst) mit Tagen und deren Fotos */
export function photoTimeline(photos) {
  const months = [];
  for (const photo of sortPhotos(photos)) {
    const monthKey = photo.date.slice(0, 7);
    let month = months.at(-1);
    if (!month || month.key !== monthKey) months.push((month = { key: monthKey, days: [] }));
    let day = month.days.at(-1);
    if (!day || day.date !== photo.date) month.days.push((day = { date: photo.date, photos: [] }));
    day.photos.push(photo);
  }
  return months;
}

/** Hinweis auf Home: { lastDate, days } wenn das letzte Foto älter als 30 Tage ist (und nicht «später» gewählt) */
export function photoReminder(photos, today, { snoozedUntil = null } = {}) {
  if (!photos.length) return null;
  if (snoozedUntil && today < snoozedUntil) return null;
  const lastDate = photos.reduce((max, p) => (p.date > max ? p.date : max), photos[0].date);
  const days = dayNumber(today) - dayNumber(lastDate);
  return days > PHOTO_REMINDER_DAYS ? { lastDate, days } : null;
}

export const snoozeUntil = (today) => addDaysKey(today, PHOTO_SNOOZE_DAYS);

/** Welche Ansicht fehlt an diesem Tag noch? (sonst «vorne») */
export function nextMissingView(photos, date) {
  const taken = new Set(photos.filter((p) => p.date === date).map((p) => p.view));
  return PHOTO_VIEWS.find((v) => !taken.has(v.id))?.id ?? PHOTO_VIEWS[0].id;
}

/**
 * Vorschlag für den Vergleich: ältestes und neuestes Foto derselben Ansicht
 * (die Ansicht des neuesten Fotos, das einen älteren Partner hat). null bei weniger als zwei Fotos.
 */
export function defaultComparePair(photos) {
  const sorted = sortPhotos(photos);
  for (const after of sorted) {
    const same = sorted.filter((p) => p.view === after.view && p.date < after.date);
    if (same.length) return { before: same.at(-1), after };
  }
  return sorted.length >= 2 ? orderPair(sorted.at(-1), sorted[0]) : null;
}

/** Vorher = älteres Foto */
export function orderPair(a, b) {
  const older = a.date < b.date || (a.date === b.date && a.createdAt <= b.createdAt);
  return older ? { before: a, after: b } : { before: b, after: a };
}

/**
 * Wert (weightKg oder waistCm) für einen Tag: am selben Tag, sonst die nächste Messung
 * höchstens BODY_NEAR_DAYS daneben. → { value, date, exact } oder null
 */
export function bodyValueFor(entries, date, field, maxDays = BODY_NEAR_DAYS) {
  let best = null;
  const target = dayNumber(date);
  for (const entry of entries) {
    if (typeof entry[field] !== 'number') continue;
    const distance = Math.abs(dayNumber(entry.date) - target);
    if (distance > maxDays) continue;
    if (!best || distance < best.distance || (distance === best.distance && entry.date < best.date)) {
      best = { value: entry[field], date: entry.date, distance };
    }
  }
  return best && { value: best.value, date: best.date, exact: best.distance === 0 };
}

/** Unterschiede zwischen zwei Fotos: Tage, Gewicht und Bauchumfang (null, wenn ein Wert fehlt) */
export function compareStats(before, after, bodyEntries) {
  const diff = (field) => {
    const a = bodyValueFor(bodyEntries, before.date, field);
    const b = bodyValueFor(bodyEntries, after.date, field);
    return { before: a, after: b, delta: a && b ? Math.round((b.value - a.value) * 10) / 10 : null };
  };
  return {
    days: dayNumber(after.date) - dayNumber(before.date),
    weightKg: diff('weightKg'),
    waistCm: diff('waistCm'),
  };
}

/** Formular prüfen: Datum (nicht in der Zukunft), Ansicht, Notiz */
export function validatePhotoMeta(raw, today) {
  const errors = {};
  const date = String(raw.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) errors.date = 'Bitte ein Datum bis heute wählen.';
  const view = PHOTO_VIEWS.some((v) => v.id === raw.view) ? raw.view : null;
  if (!view) errors.view = 'Bitte eine Ansicht wählen.';
  const note = String(raw.note ?? '').trim().replace(/\s+\n/g, '\n');
  if (note.length > NOTE_MAX) errors.note = `Die Notiz darf höchstens ${NOTE_MAX} Zeichen lang sein.`;
  return Object.keys(errors).length ? { value: null, errors } : { value: { date, view, note }, errors };
}

/** Monate ('YYYY-MM') mit mindestens einem Foto */
export function photoMonths(photos) {
  return [...new Set(photos.map((p) => p.date.slice(0, 7)))].sort();
}

/** Längste Folge von Kalendermonaten mit Foto → { length, endMonth } */
export function longestMonthStreak(photos) {
  const months = photoMonths(photos).map((m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1);
  let best = { length: 0, end: null };
  let run = 0;
  months.forEach((m, i) => {
    run = i > 0 && m === months[i - 1] + 1 ? run + 1 : 1;
    if (run > best.length) best = { length: run, end: m };
  });
  const endMonth = best.end === null ? null : `${Math.floor(best.end / 12)}-${String((best.end % 12) + 1).padStart(2, '0')}`;
  return { length: best.length, endMonth };
}

/** Bytes lesbar: 850 KB, 4.3 MB */
export function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${formatNumber(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${formatNumber(bytes / 1024 / 1024, 1)} MB`;
}
