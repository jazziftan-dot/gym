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

const amountFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });

/** 3450 → «3’450», 52.5 → «52.5» (höchstens 2 Nachkommastellen, mit Tausender-Trennzeichen) */
export function formatAmount(value) {
  return amountFormat.format(value);
}

/** Wert mit Einheit: «52.5 kg», «12 Wdh.», «60 s» */
export function formatMetric(value, unit) {
  return `${formatAmount(value)} ${unit}`;
}

/** 22.5 → «22.5», 20 → «20» (höchstens 2 Nachkommastellen, ohne Tausender-Trennzeichen) */
export function formatDecimal(value) {
  return String(Math.round(value * 100) / 100);
}

/** «72,5», «72.5», «22.», « 75 » → Zahl; leer oder ungültig → NaN */
export function parseNumber(value) {
  const text = String(value ?? '').trim().replace(',', '.').replace(/\.$/, '');
  if (!/^\d+(\.\d+)?$/.test(text)) return Number.NaN;
  return Number(text);
}

const weekdayDateFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const dayMonthFormat = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit' });

/** «Do., 03.12.2026» */
export function formatWeekdayDate(value) {
  return weekdayDateFormat.format(new Date(value));
}

/** «03.12.» */
export function formatDayMonth(value) {
  return dayMonthFormat.format(new Date(value));
}

/** Sekunden → «4:05» bzw. «1:02:13» (für laufende Uhren) */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Sekunden → «52 min» bzw. «1 h 05 min» */
export function formatDuration(totalSeconds) {
  const minutes = Math.max(1, Math.round(totalSeconds / 60));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

/** Datum als «YYYY-MM-DD» in lokaler Zeit */
export function localDateKey(value) {
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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
