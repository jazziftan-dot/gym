// Körper: Gewicht (mit gleitendem 7-Tage-Schnitt) und Bauchumfang
//   #/home/koerper   Diagramme, alle Einträge, eintragen/nachtragen, löschen
// Die Diagramm-Bausteine nutzt auch die Home-Übersicht.

import { listBodyEntries, removeBodyEntry, saveBodyValues } from '../body.js';
import { lineChart } from '../chart.js';
import { formatAmount, formatDayMonth, formatWeekdayDate } from '../format.js';
import { icons } from '../icons.js';
import {
  AVERAGE_DAYS,
  bodySeries,
  currentAverage,
  isValidDateKey,
  keyToTime,
  movingAverage,
  todayKey,
  validateBodyInput,
  weightTrend,
} from '../tracking.js';
import { dateField, esc, numberField, renderErrors, showToast } from '../ui.js';

const LIST_LIMIT = 60;
const round1 = (v) => Math.round(v * 10) / 10;

export const formatKg = (v) => `${formatAmount(v)} kg`;
export const formatCm = (v) => `${formatAmount(v)} cm`;

/** Veränderung mit Vorzeichen: «−1.2 kg», «+0.4 kg», «±0 kg» */
export function signed(diff, unit) {
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : '±';
  return `${sign}${formatAmount(Math.abs(diff))} ${unit}`;
}

const dateOf = (key) => formatWeekdayDate(keyToTime(key));

/** Gewichtsdiagramm: Messungen als Punkte, 7-Tage-Schnitt als Linie */
export function weightChart(entries, { compact = false } = {}) {
  const points = movingAverage(bodySeries(entries, 'weightKg'));
  if (!points.length) return null;
  return lineChart({
    points: points.map((p) => ({ x: keyToTime(p.date), y: p.value })),
    trend: { values: points.map((p) => p.avg), label: `Ø ${AVERAGE_DAYS} Tage`, pointLabel: 'Messung' },
    title: 'Körpergewicht',
    formatValue: formatKg,
    formatDate: formatWeekdayDate,
    compact,
  });
}

export function waistChart(entries, { compact = false } = {}) {
  const points = bodySeries(entries, 'waistCm');
  if (!points.length) return null;
  return lineChart({
    points: points.map((p) => ({ x: keyToTime(p.date), y: p.value })),
    title: 'Bauchumfang',
    formatValue: formatCm,
    formatDate: formatWeekdayDate,
    compact,
    area: false,
  });
}

/** Kopf über dem Gewichtsdiagramm: Ø der letzten 7 Tage (sonst letzte Messung) und Veränderung zur Vorwoche */
export function weightHead(entries, today) {
  const series = bodySeries(entries, 'weightKg');
  if (!series.length) return '';
  const avg = currentAverage(series, today);
  const trend = weightTrend(series, today);
  const last = series.at(-1);
  return `
    <div class="chart-head">
      <div>
        <p class="chart-head__label">${avg !== null ? `Ø letzte ${AVERAGE_DAYS} Tage` : `Letzte Messung (${formatDayMonth(keyToTime(last.date))})`}</p>
        <p class="chart-head__value">${formatKg(avg ?? last.value)}</p>
      </div>
      ${trend ? `<div class="chart-head__side"><span>zur Vorwoche</span><strong>${signed(trend.diff, 'kg')}</strong></div>` : ''}
    </div>`;
}

/** Kopf über dem Bauchumfang: letzte Messung und Veränderung seit der ersten */
export function waistHead(entries) {
  const series = bodySeries(entries, 'waistCm');
  if (!series.length) return '';
  const first = series[0];
  const last = series.at(-1);
  return `
    <div class="chart-head">
      <div>
        <p class="chart-head__label">Letzte Messung (${formatDayMonth(keyToTime(last.date))})</p>
        <p class="chart-head__value">${formatCm(last.value)}</p>
      </div>
      ${series.length > 1 ? `<div class="chart-head__side"><span>seit ${formatDayMonth(keyToTime(first.date))}</span><strong>${signed(round1(last.value - first.value), 'cm')}</strong></div>` : ''}
    </div>`;
}

export const WEIGHT_HINT =
  'Das Gewicht schwankt von Tag zu Tag um 1–2 kg (Wasser, Essen, Salz). Aussagekräftig ist der Ø der letzten 7 Tage. Am besten morgens nach dem Aufstehen wiegen.';
export const WAIST_HINT =
  'Messband auf Höhe des Bauchnabels, morgens, locker ausatmen. Einmal pro Woche reicht. Zeigt Fortschritte am Bauch oft besser als die Waage.';

export async function renderBody(root, ctx, query) {
  ctx.setTitle('Körper');
  ctx.setBack('home');
  const showAll = query.get('alle') === '1';
  let formDate = null; // bleibt nach dem Speichern stehen (z. B. mehrere Tage nachtragen)
  let entries = await listBodyEntries();

  const paint = () => {
    const today = todayKey();
    const newest = [...entries].reverse();
    const shown = showAll ? newest : newest.slice(0, LIST_LIMIT);
    const hasWaist = entries.some((e) => typeof e.waistCm === 'number');
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title card__title--icon">${icons.scale}<span>Körpergewicht</span></h2>
        ${weightHead(entries, today) || '<p class="card__text">Noch kein Gewicht eingetragen.</p>'}
        <div data-ref="weight-chart"></div>
        <p class="hint">${WEIGHT_HINT}</p>
      </section>

      <section class="card">
        <h2 class="card__title card__title--icon">${icons.ruler}<span>Bauchumfang</span> <span class="tag">optional</span></h2>
        ${hasWaist ? waistHead(entries) : '<p class="card__text">Noch kein Bauchumfang eingetragen.</p>'}
        <div data-ref="waist-chart"></div>
        <p class="hint">${WAIST_HINT}</p>
      </section>

      <section class="card">
        <h2 class="card__title">Eintragen oder nachtragen</h2>
        <form class="stack" data-ref="form" novalidate>
          ${dateField({ name: 'date', label: 'Datum', value: formDate ?? today, max: today })}
          ${numberField({ name: 'weightKg', label: 'Gewicht', unit: 'kg', inputmode: 'decimal' })}
          ${numberField({ name: 'waistCm', label: 'Bauchumfang (optional)', unit: 'cm', inputmode: 'decimal' })}
          <button type="submit" class="btn btn--primary btn--block">${icons.check}<span>Speichern</span></button>
        </form>
        <p class="hint">Gibt es für den Tag schon einen Wert, wird er ersetzt. Leere Felder ändern nichts.</p>
      </section>

      <section class="group">
        <h2 class="group__title">Alle Einträge <span class="group__count">${entries.length}</span></h2>
        ${
          entries.length
            ? `<div class="link-list">${shown.map(entryRow).join('')}</div>
               ${shown.length < newest.length ? `<a class="btn btn--secondary btn--block" href="#/home/koerper?alle=1">Alle ${newest.length} Einträge anzeigen</a>` : ''}`
            : '<p class="empty">Noch keine Einträge.</p>'
        }
      </section>`;
    const weight = weightChart(entries);
    if (weight) root.querySelector('[data-ref="weight-chart"]').append(weight);
    const waist = waistChart(entries);
    if (waist) root.querySelector('[data-ref="waist-chart"]').append(waist);
  };
  paint();

  const reload = async () => {
    entries = await listBodyEntries();
    paint();
  };

  root.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    const date = String(data.get('date') ?? '');
    const { values, errors } = validateBodyInput({ weightKg: data.get('weightKg'), waistCm: data.get('waistCm') });
    if (!isValidDateKey(date) || date > todayKey()) errors.date = 'Bitte ein Datum bis heute wählen.';
    renderErrors(form, errors);
    if (Object.keys(errors).length) {
      form.querySelector('.field--invalid input')?.focus();
      return;
    }
    await saveBodyValues(date, values);
    formDate = date;
    showToast(`Gespeichert für ${dateOf(date)}.`);
    await reload();
  });

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action="delete"]');
    if (!button) return;
    const entry = entries.find((e) => e.date === button.dataset.date);
    if (!entry) return;
    await removeBodyEntry(entry.date);
    await reload();
    const { date, weightKg, waistCm } = entry;
    showToast(`Eintrag vom ${dateOf(date)} gelöscht.`, {
      actionLabel: 'Rückgängig',
      duration: 6000,
      onAction: async () => {
        await saveBodyValues(date, { ...(weightKg !== undefined && { weightKg }), ...(waistCm !== undefined && { waistCm }) });
        await reload();
      },
    });
  });
}

function entryRow(entry) {
  const values = [
    typeof entry.weightKg === 'number' ? formatKg(entry.weightKg) : null,
    typeof entry.waistCm === 'number' ? `Bauch ${formatCm(entry.waistCm)}` : null,
  ].filter(Boolean);
  return `
    <div class="list-row">
      <span class="list-row__main">
        <span class="list-row__title">${dateOf(entry.date)}</span>
        <span class="list-row__sub">${esc(values.join(' · '))}</span>
      </span>
      <button type="button" class="icon-btn" data-action="delete" data-date="${esc(entry.date)}" aria-label="Eintrag vom ${dateOf(entry.date)} löschen">${icons.trash}</button>
    </div>`;
}
