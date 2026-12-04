// Liegestütze: Serie, Max-Tests als Diagramm, alle Tage, nachtragen, Tagesziel
//   #/home/liegestuetze           (?alle=1: alle Tage statt nur der letzten)
// maxTestChart und roundsSummary nutzt auch die Home-Übersicht.

import { lineChart } from '../chart.js';
import { LOCALE } from '../config.js';
import { formatNumber, formatWeekdayDate, localDateKey } from '../format.js';
import { icons } from '../icons.js';
import { addRound, getPushupGoal, listPushupDays, removeRound, savePushupGoal } from '../pushups.js';
import {
  dayTotals,
  defaultRoundReps,
  isGoalDay,
  isValidDateKey,
  keyToTime,
  maxTests,
  pushupStreak,
  todayKey,
  validateGoal,
  validateReps,
  weekReps,
} from '../tracking.js';
import { choiceGroup, dateField, esc, numberField, renderErrors, showToast } from '../ui.js';

const LIST_LIMIT = 60;
const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
const dateOf = (key) => formatWeekdayDate(keyToTime(key));

export const TEST_HINT =
  'Einmal pro Woche so viele saubere Liegestütze wie möglich am Stück: Körper gerade, Brust bis knapp über den Boden. Der Test zählt auch als Runde des Tages.';

/** Max-Tests über die Zeit */
export function maxTestChart(days, { compact = false } = {}) {
  const tests = maxTests(days);
  if (!tests.length) return null;
  return lineChart({
    points: tests.map((t) => ({ x: t.x, y: t.reps })),
    title: 'Max-Test Liegestütze',
    formatValue: (v) => `${v} Wdh.`,
    formatDate: formatWeekdayDate,
    compact,
  });
}

/** «3 Runden · 54 Wdh. · Max-Test 32» */
export function roundsSummary(day) {
  const { rounds, reps, test } = dayTotals(day);
  return [`${rounds} ${rounds === 1 ? 'Runde' : 'Runden'}`, `${formatNumber(reps)} Wdh.`, test !== null ? `Max-Test ${test}` : null]
    .filter(Boolean)
    .join(' · ');
}

const KINDS = [
  { id: 'runde', label: 'Runde' },
  { id: 'test', label: 'Max-Test' },
];

export async function renderPushups(root, ctx, query) {
  ctx.setTitle('Liegestütze');
  ctx.setBack('home');
  const showAll = query.get('alle') === '1';
  const openDates = new Set();
  // Nachtragen: Datum und Art bleiben nach dem Eintragen stehen (mehrere Runden für denselben Tag)
  const addForm = { date: null, kind: 'runde', reps: null };
  let days = [];
  let goal;
  const load = async () => {
    [days, goal] = await Promise.all([listPushupDays(), getPushupGoal()]);
  };
  await load();

  const paint = () => {
    const today = todayKey();
    const streak = pushupStreak(days, goal, today);
    const tests = maxTests(days);
    const best = tests.length ? Math.max(...tests.map((t) => t.reps)) : null;
    const newest = [...days].reverse();
    const shown = showAll ? newest : newest.slice(0, LIST_LIMIT);

    root.innerHTML = `
      <div class="summary">
        <div class="summary__item"><span class="summary__value">${streak.current}</span><span class="summary__label">${streak.current === 1 ? 'Tag' : 'Tage'} in Folge</span></div>
        <div class="summary__item"><span class="summary__value">${streak.best}</span><span class="summary__label">Längste Serie</span></div>
        <div class="summary__item"><span class="summary__value">${formatNumber(weekReps(days, today))}</span><span class="summary__label">Wdh. diese Woche</span></div>
        <div class="summary__item"><span class="summary__value">${best ?? '–'}</span><span class="summary__label">Bester Max-Test</span></div>
      </div>

      <section class="card">
        <h2 class="card__title card__title--icon">${icons.trophy}<span>Max-Test</span></h2>
        ${tests.length ? '<div data-ref="chart"></div>' : '<p class="card__text">Noch kein Max-Test eingetragen.</p>'}
        <p class="hint">${TEST_HINT}</p>
      </section>

      <section class="card">
        <h2 class="card__title">Nachtragen</h2>
        <form class="stack" data-ref="add-form" novalidate>
          ${dateField({ name: 'date', label: 'Datum', value: addForm.date ?? today, max: today })}
          ${choiceGroup({ name: 'kind', legend: 'Art', options: KINDS, value: addForm.kind, columns: 2 })}
          ${numberField({ name: 'reps', label: 'Anzahl', unit: 'Wdh.', value: String(addForm.reps ?? defaultRoundReps(days, goal)), inputmode: 'numeric' })}
          <button type="submit" class="btn btn--primary btn--block">${icons.plus}<span>Eintragen</span></button>
        </form>
      </section>

      <section class="card">
        <h2 class="card__title">Tagesziel</h2>
        <form class="stack" data-ref="goal-form" novalidate>
          ${numberField({ name: 'rounds', label: 'Runden pro Tag', unit: 'Runden', value: String(goal.rounds), inputmode: 'numeric' })}
          <div class="field-row">
            ${numberField({ name: 'min', label: 'Wdh. pro Runde von', unit: 'Wdh.', value: String(goal.min), inputmode: 'numeric' })}
            ${numberField({ name: 'max', label: 'bis', unit: 'Wdh.', value: String(goal.max), inputmode: 'numeric' })}
          </div>
          <button type="submit" class="btn btn--secondary btn--block">Ziel speichern</button>
        </form>
        <p class="hint">Ein Tag zählt für die Serie, sobald du so viele Runden eingetragen hast. Die Wiederholungen sind dein Richtwert pro Runde.</p>
      </section>

      <section class="group">
        <h2 class="group__title">Alle Tage <span class="group__count">${days.length}</span></h2>
        ${
          days.length
            ? `<div class="day-list">${shown.map((day) => dayItem(day, goal, openDates.has(day.date))).join('')}</div>
               ${shown.length < newest.length ? `<a class="btn btn--secondary btn--block" href="#/home/liegestuetze?alle=1">Alle ${newest.length} Tage anzeigen</a>` : ''}`
            : '<p class="empty">Noch keine Liegestütze eingetragen.</p>'
        }
      </section>`;
    const chart = maxTestChart(days);
    if (chart) root.querySelector('[data-ref="chart"]').append(chart);
  };
  paint();

  const reload = async () => {
    await load();
    paint();
  };

  // Geöffnete Tage merken (toggle blubbert nicht → Capture)
  root.addEventListener(
    'toggle',
    (event) => {
      const date = event.target.dataset?.date;
      if (!date) return;
      if (event.target.open) openDates.add(date);
      else openDates.delete(date);
    },
    true,
  );

  root.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);

    if (form.dataset.ref === 'add-form') {
      const date = String(data.get('date') ?? '');
      const { value: reps, error } = validateReps(data.get('reps'));
      const errors = error ? { reps: error } : {};
      if (!isValidDateKey(date) || date > todayKey()) errors.date = 'Bitte ein Datum bis heute wählen.';
      renderErrors(form, errors);
      if (Object.keys(errors).length) return;
      const test = data.get('kind') === 'test';
      await addRound(date, reps, { test, at: atForDate(date), backfilled: date !== todayKey() });
      Object.assign(addForm, { date, kind: test ? 'test' : 'runde', reps });
      openDates.add(date);
      showToast(`${test ? 'Max-Test' : 'Runde'} mit ${reps} eingetragen (${dateOf(date)}).`);
      await reload();
    }

    if (form.dataset.ref === 'goal-form') {
      const { goal: newGoal, errors } = validateGoal({ rounds: data.get('rounds'), min: data.get('min'), max: data.get('max') });
      renderErrors(form, errors);
      if (!newGoal) return;
      await savePushupGoal(newGoal);
      showToast(`Tagesziel: ${newGoal.rounds} ${newGoal.rounds === 1 ? 'Runde' : 'Runden'} à ${newGoal.min}–${newGoal.max}.`);
      await reload();
    }
  });

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action="delete-round"]');
    if (!button) return;
    const { date } = button.dataset;
    const index = Number(button.dataset.index);
    const round = days.find((d) => d.date === date)?.rounds[index];
    if (!round) return;
    await removeRound(date, index);
    await reload();
    showToast(`${round.test ? 'Max-Test' : 'Runde'} mit ${round.reps} gelöscht.`, {
      actionLabel: 'Rückgängig',
      duration: 6000,
      onAction: async () => {
        await addRound(date, round.reps, { test: Boolean(round.test), at: round.at, backfilled: Boolean(round.backfilled) });
        openDates.add(date);
        await reload();
      },
    });
  });
}

/** Nachgetragen für einen früheren Tag: Zeitpunkt Ende des Tages (sortiert nach vorhandenen Runden) */
function atForDate(date) {
  const now = Date.now();
  if (localDateKey(now) === date) return now;
  return keyToTime(date) + 11 * 60 * 60 * 1000; // 23:00 des Tages
}

function dayItem(day, goal, open) {
  const done = isGoalDay(day, goal);
  const rounds = day.rounds.map((round, i) => {
    const time = round.backfilled ? 'nachgetragen' : localDateKey(round.at) === day.date ? timeFormat.format(round.at) : '';
    const name = `Runde ${i + 1}${round.test ? ' · Max-Test' : ''}`;
    return `
      <li class="day__round">
        <span class="day__round-text">${name}: <strong>${round.reps}</strong>${time ? ` <span class="day__time">${time}</span>` : ''}</span>
        <button type="button" class="icon-btn" data-action="delete-round" data-date="${esc(day.date)}" data-index="${i}"
          aria-label="${esc(`${name} vom ${dateOf(day.date)} löschen`)}">${icons.trash}</button>
      </li>`;
  });
  return `
    <details class="day" data-date="${esc(day.date)}" ${open ? 'open' : ''}>
      <summary class="day__head">
        <span class="day__main">
          <span class="day__title">${dateOf(day.date)}</span>
          <span class="day__sub">${roundsSummary(day)}</span>
        </span>
        ${done ? `<span class="day__badge" role="img" aria-label="Tagesziel geschafft">${icons.check}</span>` : ''}
        <span class="day__chevron">${icons.chevronRight}</span>
      </summary>
      <ul class="day__rounds">${rounds.join('')}</ul>
    </details>`;
}
