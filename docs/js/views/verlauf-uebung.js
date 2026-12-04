// Verlauf einer Übung: Diagramm (bestes Gewicht, 1-RM, Volumen), Rekorde, Progression, alle Einheiten
//   #/verlauf/uebung/<id>

import { lineChart } from '../chart.js';
import { LOCALE } from '../config.js';
import { getExercise } from '../exercises.js';
import { formatDecimal, formatMetric, formatWeekdayDate } from '../format.js';
import { icons } from '../icons.js';
import {
  incrementOf,
  METRICS,
  progressionSuggestion,
  RECORD_KINDS,
  recordsFromHistory,
  repTargetOf,
  sessionStats,
} from '../stats.js';
import { esc } from '../ui.js';
import { describeSet, describeSets, historyForExercises } from '../workouts.js';

const dateFormat = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
const lastMetric = new Map(); // Übung → zuletzt gewählte Kennzahl

export async function renderExerciseHistory(root, ctx, id, { back }) {
  ctx.setBack(back);
  const [exercise, histories] = await Promise.all([getExercise(id), historyForExercises([id])]);
  const all = histories.get(id) ?? [];
  const latest = all.at(-1);
  const type = exercise?.type ?? latest?.type ?? 'gewicht';
  const name = exercise?.name ?? latest?.name ?? 'Übung';
  ctx.setTitle(name);
  const here = `verlauf/uebung/${encodeURIComponent(id)}`;

  if (!latest) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">${esc(name)}</h2>
        <p class="card__text">Diese Übung hast du noch in keinem gespeicherten Training gemacht.</p>
        <a class="btn btn--primary btn--block" href="#/training">Zum Training</a>
      </section>`;
    return;
  }

  // Nur Einheiten mit der aktuellen Art (falls die Übung umgestellt wurde)
  const history = all.filter((s) => s.type === type);
  const points = history.map((s) => ({ x: s.startedAt, stats: sessionStats(type, s.sets) }));
  const metrics = (METRICS[type] ?? []).filter((m) => points.some((p) => p.stats[m.id] > 0));
  let metricId = metrics.some((m) => m.id === lastMetric.get(id)) ? lastMetric.get(id) : metrics[0]?.id;
  const records = recordsFromHistory(type, history);

  root.innerHTML = `
    ${
      metrics.length > 1
        ? `<div class="segments" role="tablist" aria-label="Kennzahl wählen">
            ${metrics.map((m) => `<button type="button" class="segment" role="tab" data-metric="${m.id}" aria-selected="${m.id === metricId}">${esc(m.label)}</button>`).join('')}
          </div>`
        : ''
    }
    <section class="card">
      <div class="chart-head" data-ref="chart-head"></div>
      <div data-ref="chart"></div>
      <p class="hint" data-ref="chart-hint"></p>
    </section>

    ${type === 'gewicht' ? progressionCard(exercise ?? { type }, latest, id, here) : ''}

    <section class="card">
      <h2 class="card__title card__title--icon">${icons.trophy}<span>Persönliche Rekorde</span></h2>
      <ul class="record-list">
        ${(RECORD_KINDS[type] ?? [])
          .filter((kind) => records[kind.id])
          .map((kind) => recordRow(type, kind, records[kind.id], here))
          .join('')}
      </ul>
    </section>

    <section class="group">
      <h2 class="group__title">Alle Einheiten <span class="group__count">${all.length}</span></h2>
      <div class="link-list">${[...all].reverse().map((s) => sessionRow(s, here)).join('')}</div>
    </section>`;

  const $chart = root.querySelector('[data-ref="chart"]');
  const renderChart = () => {
    const metric = metrics.find((m) => m.id === metricId);
    if (!metric) {
      $chart.innerHTML = '<p class="chart__empty">Noch keine Daten.</p>';
      return;
    }
    const data = points.filter((p) => p.stats[metric.id] > 0).map((p) => ({ x: p.x, y: p.stats[metric.id] }));
    const current = data.at(-1)?.y ?? 0;
    const best = Math.max(...data.map((d) => d.y));
    root.querySelector('[data-ref="chart-head"]').innerHTML = `
      <div>
        <p class="chart-head__label">${esc(metricTitle(metric, type))}</p>
        <p class="chart-head__value">${formatMetric(current, metric.unit)}</p>
      </div>
      <div class="chart-head__side">
        <span>Bestwert</span>
        <strong>${formatMetric(best, metric.unit)}</strong>
      </div>`;
    $chart.replaceChildren(
      lineChart({
        points: data,
        title: metricTitle(metric, type),
        formatValue: (v) => formatMetric(v, metric.unit),
        formatDate: (x) => formatWeekdayDate(x),
      }),
    );
    root.querySelector('[data-ref="chart-hint"]').textContent = metricHint(metric.id, data.length);
  };
  renderChart();

  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-metric]');
    if (!button) return;
    metricId = button.dataset.metric;
    lastMetric.set(id, metricId);
    for (const b of root.querySelectorAll('[data-metric]')) b.setAttribute('aria-selected', String(b === button));
    renderChart();
  });
}

function metricTitle(metric, type) {
  return {
    bestWeight: type === 'koerpergewicht' ? 'Meistes Zusatzgewicht' : 'Bestes Gewicht pro Training',
    e1rm: 'Geschätztes 1-RM',
    volume: 'Volumen pro Training',
    maxReps: 'Meiste Wdh. in einem Satz',
    totalReps: 'Wdh. pro Training',
    maxSeconds: 'Längste Zeit',
    totalSeconds: 'Zeit pro Training',
  }[metric.id] ?? metric.label;
}

function metricHint(metricId, count) {
  const base = {
    e1rm: 'Geschätztes Maximalgewicht für 1 Wiederholung nach der Epley-Formel: Gewicht × (1 + Wdh. ÷ 30). Bester Satz pro Training.',
    volume: 'Volumen = Gewicht × Wiederholungen, alle Sätze zusammen.',
    bestWeight: 'Schwerstes Gewicht, mit dem du in diesem Training einen Satz geschafft hast.',
  }[metricId] ?? '';
  const more = count < 2 ? ' Ab dem zweiten Training siehst du hier eine Linie.' : ' Antippen oder waagrecht streichen zeigt die Werte.';
  return `${base}${more}`.trim();
}

function recordRow(type, kind, record, here) {
  let detail = '';
  if (record.set && kind.id === 'e1rm') detail = ` (aus ${describeSet(type, record.set)})`;
  else if (record.set && kind.id === 'bestWeight' && type === 'gewicht') detail = ` × ${record.set.reps}`;
  const prefix = kind.id === 'bestWeight' && type === 'koerpergewicht' ? '+' : '';
  return `
    <li>
      <a class="record-list__link" href="#/verlauf/training/${encodeURIComponent(record.workoutId)}?zurueck=${encodeURIComponent(here)}">
        <span class="record-list__name">${esc(kind.label)}</span>
        <span class="record-list__value"><strong>${prefix}${formatMetric(record.value, kind.unit)}</strong>${esc(detail)} · ${dateFormat.format(record.startedAt)}</span>
      </a>
    </li>`;
}

function progressionCard(exercise, latest, id, here) {
  const suggestion = progressionSuggestion({ ...exercise, type: 'gewicht' }, latest.sets);
  const target = repTargetOf(exercise);
  const step = incrementOf(exercise);
  const edit = `<a class="link-btn" href="#/uebungen/${encodeURIComponent(id)}?zurueck=${encodeURIComponent(here)}">Ziel ändern</a>`;
  if (suggestion) {
    return `
      <section class="card card--highlight">
        <div class="card__head"><h2 class="card__title card__title--icon">${icons.trendUp}<span>Nächstes Mal</span></h2>${edit}</div>
        <p class="card__text">Letztes Mal alle Sätze mit ${formatDecimal(suggestion.fromKg)} kg auf ${target} Wdh. geschafft. Beim nächsten Training schlägt die App <strong>${formatDecimal(suggestion.weightKg)} kg</strong> vor.</p>
      </section>`;
  }
  const working = Math.max(0, ...latest.sets.map((s) => s.weightKg ?? 0));
  return `
    <section class="card">
      <div class="card__head"><h2 class="card__title card__title--icon">${icons.trendUp}<span>Ziel</span></h2>${edit}</div>
      <p class="card__text">${target} Wdh. in allen Sätzen${working ? ` mit ${formatDecimal(working)} kg` : ''} – dann schlägt die App +${formatDecimal(step)} kg vor. Letztes Mal: ${esc(describeSets('gewicht', latest.sets))}.</p>
    </section>`;
}

function sessionRow(session, here) {
  return `
    <a class="link-row" href="#/verlauf/training/${encodeURIComponent(session.workoutId)}?zurueck=${encodeURIComponent(here)}">
      <span class="link-row__main">
        <span class="link-row__title">${formatWeekdayDate(session.startedAt)}</span>
        <span class="link-row__sub">${esc(describeSets(session.type, session.sets))}</span>
      </span>
      ${icons.chevronRight}
    </a>`;
}
