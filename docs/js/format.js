import { LOCALE, DAY_MS } from './config.js';

const dateFormat = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });

/** 04.12.2026 */
export function formatDate(value) {
  return dateFormat.format(new Date(value));
}

const numberFormats = new Map();

/** 2’500 bzw. 3.1 (Schweizer Format) */
export function formatNumber(value, decimals = 0) {
  if (!numberFormats.has(decimals)) {
    numberFormats.set(
      decimals,
      new Intl.NumberFormat(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    );
  }
  return numberFormats.get(decimals).format(value);
}

/** { min: 2500, max: 2700 } → «2’500–2’700» */
export function formatRange({ min, max }, decimals = 0) {
  return min === max ? formatNumber(min, decimals) : `${formatNumber(min, decimals)}–${formatNumber(max, decimals)}`;
}

/** Anzahl Kalendertage zwischen zwei Zeitpunkten (lokale Zeit) */
export function daysBetween(from, to = Date.now()) {
  const a = new Date(from);
  const b = new Date(to);
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / DAY_MS); // runden wegen Sommer-/Winterzeit
}

/** «heute», «gestern», «vor 5 Tagen» */
export function relativeDay(value) {
  const days = daysBetween(value);
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  return `vor ${days} Tagen`;
}
