// Tab «Verlauf»
//   #/verlauf                         zuletzt gewählter Bereich (zuerst: Woche)
//   #/verlauf/woche?w=YYYY-MM-DD      Wochenübersicht (Montag der Woche)
//   #/verlauf/kalender?m=YYYY-MM&d=TT Kalender
//   #/verlauf/liste                   alle Trainings
//   #/verlauf/uebungen                Übungen mit Rekorden
//   #/verlauf/muskeln                 Muskel-Heatmap (Sätze pro Muskel)
//   #/verlauf/training/<id>           Training-Details (?zurueck=<pfad>)
//   #/verlauf/uebung/<id>             Übung: Diagramm, Rekorde, alle Einheiten

import { LOCALE } from '../config.js';
import { listExercises, MUSCLE_GROUPS } from '../exercises.js';
import { formatDuration, formatMetric, formatNumber, localDateKey } from '../format.js';
import { icons } from '../icons.js';
import {
  addDays,
  historyFromWorkouts,
  isoWeek,
  monthGrid,
  movementPattern,
  RECORD_KINDS,
  recordsFromHistory,
  startOfWeek,
  weekSummary,
} from '../stats.js';
import { esc, safePath, segmentLinks } from '../ui.js';
import { listWorkouts } from '../workouts.js';
import { renderWorkoutDetail } from './training-einheit.js';
import { renderMuscleMap } from './verlauf-muskeln.js';
import { renderExerciseHistory } from './verlauf-uebung.js';

const SEGMENTS = [
  { id: 'woche', label: 'Woche' },
  { id: 'kalender', label: 'Kalender' },
  { id: 'liste', label: 'Liste' },
  { id: 'uebungen', label: 'Übungen' },
  { id: 'muskeln', label: 'Muskeln' },
];
let lastSegment = 'woche';

const dayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit' });
const shortDate = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit' });
const monthFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });

export async function render(root, ctx, { params, query }) {
  const [sub, id] = params;
  if (sub === 'training') {
    return renderWorkoutDetail(root, ctx, id, query, { back: safePath(query.get('zurueck'), `verlauf/${lastSegment}`) });
  }
  if (sub === 'uebung') {
    return renderExerciseHistory(root, ctx, id, { back: safePath(query.get('zurueck'), 'verlauf/uebungen') });
  }

  const segment = SEGMENTS.some((s) => s.id === sub) ? sub : lastSegment;
  lastSegment = segment;
  const tabs = segmentLinks(
    SEGMENTS.map((s) => ({ ...s, href: `#/verlauf/${s.id}` })),
    segment,
    'Ansicht wählen',
  );
  // Die Heatmap zählt auch Liegestütze – darum auch ohne Trainings
  if (segment === 'muskeln') return renderMuscleMap(root, ctx, { tabs });

  const [workouts, exercises] = await Promise.all([listWorkouts(), listExercises()]);

  if (workouts.length === 0) {
    root.innerHTML = `
      ${tabs}
      <section class="card">
        <h2 class="card__title">Noch keine Trainings</h2>
        <p class="card__text">Sobald du ein Training beendest, siehst du hier deine Woche, den Kalender, alle Trainings, deine Rekorde und die Muskel-Heatmap.</p>
        <a class="btn btn--primary btn--block" href="#/training">${icons.play}<span>Zum Training</span></a>
      </section>`;
    return;
  }

  const exercisesById = new Map(exercises.map((e) => [e.id, e]));
  const view = { woche: weekView, kalender: calendarView, liste: listView, uebungen: exercisesView }[segment];
  root.innerHTML = tabs + view({ workouts, exercisesById, query });
}

// --- Woche -------------------------------------------------------------------------

function weekView({ workouts, exercisesById, query }) {
  const thisWeek = startOfWeek(Date.now());
  const requested = query.get('w') ? startOfWeek(new Date(`${query.get('w')}T12:00:00`).getTime()) : thisWeek;
  const weekStart = Number.isFinite(requested) && requested <= thisWeek ? requested : thisWeek;
  const patternOf = (entry) => movementPattern(exercisesById.get(entry.exerciseId) ?? entry);
  const week = weekSummary(workouts, weekStart, patternOf);
  const weekEnd = addDays(weekStart, 6);
  const isCurrent = weekStart === thisWeek;
  const firstWorkout = Math.min(...workouts.map((w) => w.startedAt));
  const hasOlder = weekStart > startOfWeek(firstWorkout);
  const here = `verlauf/woche?w=${localDateKey(weekStart)}`;

  return `
    <div class="pager">
      ${pagerLink(hasOlder ? `#/verlauf/woche?w=${localDateKey(addDays(weekStart, -7))}` : null, 'Vorherige Woche', icons.chevronLeft)}
      <div class="pager__label">
        <strong>${isCurrent ? 'Diese Woche' : `KW ${isoWeek(weekStart)}`}</strong>
        <span>${shortDate.format(weekStart)}–${shortDate.format(weekEnd)}</span>
      </div>
      ${pagerLink(isCurrent ? null : `#/verlauf/woche?w=${localDateKey(addDays(weekStart, 7))}`, 'Nächste Woche', icons.chevronRight)}
    </div>

    <div class="summary summary--3">
      <div class="summary__item"><span class="summary__value">${week.count}</span><span class="summary__label">${week.count === 1 ? 'Training' : 'Trainings'}</span></div>
      <div class="summary__item"><span class="summary__value">${week.sets}</span><span class="summary__label">Sätze</span></div>
      <div class="summary__item"><span class="summary__value">${formatNumber(week.volumeKg)}</span><span class="summary__label">kg Volumen</span></div>
    </div>

    ${week.count === 0 ? `<p class="empty">${isCurrent ? 'Diese Woche noch kein Training.' : 'In dieser Woche kein Training.'}</p>` : `
    <section class="card">
      <h2 class="card__title">Sätze pro Muskelgruppe</h2>
      ${groupBars(week.groups)}
      <a class="btn btn--ghost btn--block card__more" href="#/verlauf/muskeln"><span>Muskel-Heatmap ansehen</span>${icons.chevronRight}</a>
    </section>

    <section class="card">
      <h2 class="card__title">Druck und Zug</h2>
      ${balanceSection(week)}
    </section>

    <section class="card">
      <h2 class="card__title">Trainings</h2>
      <div class="link-list link-list--plain">${week.workouts.map((w) => workoutRow(w, here)).join('')}</div>
    </section>`}`;
}

function pagerLink(href, label, icon) {
  return href
    ? `<a class="icon-btn pager__btn" href="${href}" aria-label="${label}">${icon}</a>`
    : `<span class="icon-btn pager__btn" aria-hidden="true"></span>`;
}

/** Waagrechte Balken: Sätze je Muskelgruppe, Wert am Balkenende */
function groupBars(groups) {
  const max = Math.max(1, ...Object.values(groups));
  return `
    <div class="bars" role="list">
      ${MUSCLE_GROUPS.map((group) => {
        const value = groups[group.id] ?? 0;
        return `
          <div class="bars__row" role="listitem" aria-label="${esc(group.label)}: ${saetze(value)}">
            <span class="bars__label">${esc(group.label)}</span>
            <span class="bars__track">
              ${value ? `<span class="bars__bar" style="width:calc((100% - 40px) * ${(value / max).toFixed(3)})"></span>` : ''}
              <span class="bars__value">${value}</span>
            </span>
          </div>`;
      }).join('')}
    </div>`;
}

/** Druck/Zug als geteilter Balken mit Legende, dazu Warnung oder Bestätigung */
function balanceSection(week) {
  const { druck, zug, balance } = week;
  if (balance === 'leer') return '<p class="card__text">Diese Woche keine Druck- oder Zugübungen.</p>';
  const total = druck + zug;
  const part = (cls, value, name) =>
    value
      ? `<span class="split__part split__part--${cls}" style="flex-grow:${value}" title="${name}: ${saetze(value)}">${(value / total) * 100 >= 12 ? value : ''}</span>`
      : '';
  return `
    <div class="split" role="img" aria-label="Druck ${saetze(druck)}, Zug ${saetze(zug)}">
      ${part('druck', druck, 'Druck')}${part('zug', zug, 'Zug')}
    </div>
    <ul class="legend">
      <li><span class="legend__key legend__key--druck"></span><span><strong>Druck ${druck}</strong> · Brust, Schultern, Trizeps</span></li>
      <li><span class="legend__key legend__key--zug"></span><span><strong>Zug ${zug}</strong> · Rücken, Bizeps, Face Pulls</span></li>
    </ul>
    ${
      balance === 'zuVielDruck'
        ? `<div class="banner banner--compact" role="alert">
            <div class="banner__body">
              <span class="banner__icon">${icons.alert}</span>
              <div>
                <p class="banner__title">Deutlich mehr Druck als Zug</p>
                <p class="banner__text">${saetze(druck)} Druck, aber ${zug === 0 ? 'keinen einzigen Satz' : `nur ${saetze(zug)}`} Zug. Für Haltung und gesunde Schultern mindestens gleich viel ziehen – z. B. Rudern, Latzug oder Face Pulls.</p>
              </div>
            </div>
          </div>`
        : `<p class="status-ok">${icons.check}<span>Ausgeglichen: ${saetze(druck)} Druck, ${saetze(zug)} Zug.</span></p>`
    }`;
}

// --- Kalender ----------------------------------------------------------------------

function calendarView({ workouts, query }) {
  const now = new Date();
  const match = /^(\d{4})-(\d{2})$/.exec(query.get('m') ?? '');
  let year = match ? Number(match[1]) : now.getFullYear();
  let month = match ? Number(match[2]) - 1 : now.getMonth();
  if (year * 12 + month > now.getFullYear() * 12 + now.getMonth()) {
    year = now.getFullYear();
    month = now.getMonth();
  }
  const monthKey = (y, m) => `${new Date(y, m, 1).getFullYear()}-${String(new Date(y, m, 1).getMonth() + 1).padStart(2, '0')}`;
  const here = `verlauf/kalender?m=${monthKey(year, month)}`;

  // Trainings nach Tag (lokales Datum)
  const byDay = new Map();
  for (const workout of workouts) {
    const key = localDateKey(workout.startedAt);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(workout);
  }
  const inMonth = workouts.filter((w) => {
    const d = new Date(w.startedAt);
    return d.getFullYear() === year && d.getMonth() === month;
  });
  const first = Math.min(...workouts.map((w) => w.startedAt));
  const firstDate = new Date(first);
  const hasOlder = year * 12 + month > firstDate.getFullYear() * 12 + firstDate.getMonth();
  const isCurrent = year === now.getFullYear() && month === now.getMonth();
  const todayKey = localDateKey(Date.now());
  const selected = Number(query.get('d')) || null;
  const selectedKey = selected ? localDateKey(new Date(year, month, selected)) : null;

  const cell = (day) => {
    if (!day) return '<span class="cal__day cal__day--empty" aria-hidden="true"></span>';
    const key = localDateKey(new Date(year, month, day));
    const list = byDay.get(key) ?? [];
    const classes = ['cal__day', key === todayKey ? 'cal__day--today' : '', list.length ? 'cal__day--training' : '', key === selectedKey ? 'cal__day--selected' : '']
      .filter(Boolean)
      .join(' ');
    if (!list.length) return `<span class="${classes}"><span class="cal__num">${day}</span></span>`;
    const href = list.length === 1
      ? `#/verlauf/training/${encodeURIComponent(list[0].id)}?zurueck=${encodeURIComponent(here)}`
      : `#/${here}&d=${day}`;
    const label = `${dayFormat.format(new Date(year, month, day))}: ${list.map((w) => w.name).join(', ')}`;
    return `<a class="${classes}" href="${href}" aria-label="${esc(label)}"><span class="cal__num">${day}</span></a>`;
  };

  const dayList = selectedKey ? byDay.get(selectedKey) ?? [] : [];
  return `
    <div class="pager">
      ${pagerLink(hasOlder ? `#/verlauf/kalender?m=${monthKey(year, month - 1)}` : null, 'Vorheriger Monat', icons.chevronLeft)}
      <div class="pager__label">
        <strong>${monthFormat.format(new Date(year, month, 1))}</strong>
        <span>${inMonth.length} ${inMonth.length === 1 ? 'Training' : 'Trainings'}</span>
      </div>
      ${pagerLink(isCurrent ? null : `#/verlauf/kalender?m=${monthKey(year, month + 1)}`, 'Nächster Monat', icons.chevronRight)}
    </div>

    <section class="card cal">
      <div class="cal__head" aria-hidden="true">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="cal__grid">${monthGrid(year, month).flat().map(cell).join('')}</div>
      <p class="cal__legend"><span class="cal__dot"></span>Trainingstag – antippen für die Details</p>
    </section>
    ${
      isCurrent
        ? ''
        : `<a class="btn btn--secondary btn--block review-link" href="#/rueckblick/${monthKey(year, month)}?zurueck=${encodeURIComponent(here)}">${icons.chart}<span>Monatsrückblick ${esc(monthFormat.format(new Date(year, month, 1)).split(' ')[0])}</span></a>`
    }

    ${
      dayList.length
        ? `<section class="card">
            <h2 class="card__title">${dayFormat.format(new Date(year, month, selected))}</h2>
            <div class="link-list link-list--plain">${dayList.map((w) => workoutRow(w, `${here}&d=${selected}`)).join('')}</div>
          </section>`
        : ''
    }
    ${
      inMonth.length
        ? `<section class="card">
            <h2 class="card__title">Trainings im ${monthFormat.format(new Date(year, month, 1)).split(' ')[0]}</h2>
            <div class="link-list link-list--plain">${inMonth.map((w) => workoutRow(w, here)).join('')}</div>
          </section>`
        : '<p class="empty">In diesem Monat kein Training.</p>'
    }`;
}

// --- Liste -------------------------------------------------------------------------

function listView({ workouts }) {
  const months = new Map();
  for (const workout of workouts) {
    const d = new Date(workout.startedAt);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    if (!months.has(key)) months.set(key, { label: monthFormat.format(d), items: [] });
    months.get(key).items.push(workout);
  }
  return [...months.values()]
    .map(
      ({ label, items }) => `
      <section class="group">
        <h2 class="group__title">${esc(label)} <span class="group__count">${items.length}</span></h2>
        <div class="link-list">${items.map((w) => workoutRow(w, 'verlauf/liste')).join('')}</div>
      </section>`,
    )
    .join('');
}

function workoutRow(workout, back) {
  return `
    <a class="link-row" href="#/verlauf/training/${encodeURIComponent(workout.id)}?zurueck=${encodeURIComponent(back)}">
      <span class="link-row__main">
        <span class="link-row__title">${esc(workout.name)}</span>
        <span class="link-row__sub">${dayFormat.format(workout.startedAt)} · ${formatDuration(workout.durationSec)} · ${workout.totals.sets} Sätze${workout.totals.volumeKg ? ` · ${formatNumber(workout.totals.volumeKg)} kg` : ''}</span>
      </span>
      ${icons.chevronRight}
    </a>`;
}

// --- Übungen -----------------------------------------------------------------------

function exercisesView({ workouts, exercisesById }) {
  const ids = new Set(workouts.flatMap((w) => w.exerciseIds ?? w.exercises.map((e) => e.exerciseId)));
  const items = [...ids].map((id) => {
    const history = historyFromWorkouts(workouts, id);
    const latest = history.at(-1);
    const exercise = exercisesById.get(id);
    const type = exercise?.type ?? latest.type;
    return {
      id,
      name: exercise?.name ?? latest.name,
      group: exercise?.group ?? latest.group,
      type,
      count: history.length,
      lastAt: latest.startedAt,
      records: recordsFromHistory(type, history),
    };
  });

  return `
    <p class="intro">Persönliche Rekorde und Entwicklung. Antippen für das Diagramm.</p>
    ${MUSCLE_GROUPS.map((group) => {
      const list = items.filter((i) => i.group === group.id).sort((a, b) => a.name.localeCompare(b.name, 'de'));
      if (!list.length) return '';
      return `
        <section class="group">
          <h2 class="group__title">${esc(group.label)}</h2>
          <div class="link-list">${list.map(exerciseRow).join('')}</div>
        </section>`;
    }).join('')}`;
}

function exerciseRow(item) {
  const kinds = (RECORD_KINDS[item.type] ?? []).filter((k) => k.perSet && item.records[k.id]).slice(0, 2);
  const best = kinds.map((k) => `${k.id === 'e1rm' ? '1-RM ' : ''}${formatMetric(item.records[k.id].value, k.unit)}`).join(' · ');
  return `
    <a class="link-row" href="#/verlauf/uebung/${encodeURIComponent(item.id)}">
      <span class="link-row__main">
        <span class="link-row__title">${esc(item.name)}</span>
        <span class="link-row__sub">${best ? `${icons.trophy}${esc(best)} · ` : ''}${item.count}× · zuletzt ${shortDate.format(item.lastAt)}</span>
      </span>
      ${icons.chevronRight}
    </a>`;
}

function saetze(n) {
  return `${n} ${n === 1 ? 'Satz' : 'Sätze'}`;
}
