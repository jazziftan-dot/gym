// Verlauf → Muskeln: Heatmap der Sätze pro Muskel (#/verlauf/muskeln)
//
// Zeitraum (diese Woche, letzte Woche, 4 Wochen), Seite (vorne/hinten) und gewählter Muskel wechseln
// ohne neue Route – die Seite springt dabei nicht nach oben. Rechenregeln: muscles.js (muscleLoad).

import { LOCALE } from '../config.js';
import { listExercises } from '../exercises.js';
import { BODY_SIDES, bodySvg, sideOfMuscle } from '../body-map.js';
import { formatNumber } from '../format.js';
import { icons } from '../icons.js';
import { HEAT_LEGEND, HEAT_RANGES, heatRange, muscleLoad, PUSHUP_SOURCE, TARGET_SETS } from '../muscles.js';
import { listPushupDays } from '../pushups.js';
import { addDays } from '../stats.js';
import { esc } from '../ui.js';
import { listWorkouts } from '../workouts.js';

// Bleibt erhalten, solange die App offen ist
const state = { range: 'woche', side: 'vorne', selected: null };

const shortDate = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit' });

/** 12.5 → «12.5», 12 → «12» (höchstens eine Nachkommastelle) */
export function formatSets(value) {
  const rounded = Math.round(value * 10) / 10;
  return formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1);
}
const setsWord = (value) => (value === 1 ? 'Satz' : 'Sätze');

const STATUS_TEXT = {
  keine: 'Nicht trainiert',
  unter: `Unter dem Zielbereich (${TARGET_SETS.min}–${TARGET_SETS.max})`,
  ziel: 'Im Zielbereich',
  ueber: `Über dem Zielbereich (${TARGET_SETS.min}–${TARGET_SETS.max})`,
};

/** tabs = Segment-Leiste des Verlaufs (HTML) */
export async function renderMuscleMap(root, ctx, { tabs }) {
  const [workouts, exercises, pushupDays] = await Promise.all([listWorkouts(), listExercises(), listPushupDays()]);
  const exercisesById = new Map(exercises.map((e) => [e.id, e]));
  const exerciseFor = (entry) => exercisesById.get(entry.exerciseId) ?? entry;

  root.innerHTML = `
    ${tabs}
    <div class="segments segments--sub" role="group" aria-label="Zeitraum">
      ${HEAT_RANGES.map((r) => `<button type="button" class="segment" data-range="${r.id}" aria-pressed="${r.id === state.range}">${r.label}</button>`).join('')}
    </div>
    <div data-ref="content"></div>`;

  const content = root.querySelector('[data-ref="content"]');

  const draw = () => {
    const range = heatRange(state.range);
    const load = muscleLoad({ workouts, pushupDays, ...range, exerciseFor });
    const byId = new Map(load.map((m) => [m.id, { ...m, text: valueText(m, range) }]));
    if (state.selected && !byId.has(state.selected)) state.selected = null;
    const total = load.reduce((sum, m) => sum + m.sets, 0);
    content.innerHTML = `
      <p class="heat__period">${shortDate.format(range.from)}–${shortDate.format(addDays(range.to, -1))} · ${
        range.weeks > 1 ? 'Ø Sätze pro Muskel und Woche' : 'Sätze pro Muskel'
      }</p>

      <section class="card heat" aria-label="Muskel-Heatmap">
        <div class="segments segments--small heat__sides" role="group" aria-label="Körperseite">
          ${BODY_SIDES.map((s) => `<button type="button" class="segment" data-side="${s.id}" aria-pressed="${s.id === state.side}">${s.label}</button>`).join('')}
        </div>
        <div class="heat__bodies" data-show="${state.side}">
          ${BODY_SIDES.map((s) => `
            <figure class="body" data-side="${s.id}">
              ${bodySvg(s.id, byId, { selected: state.selected })}
              <figcaption>${s.label}</figcaption>
            </figure>`).join('')}
        </div>
        <ul class="heat-legend" aria-label="Farben: Sätze pro Woche">
          ${HEAT_LEGEND.map((l) => `<li><span class="heat-swatch" data-level="${l.level}"></span>${l.label}${l.level === 3 ? ' <strong>Ziel</strong>' : ''}</li>`).join('')}
        </ul>
        <div class="heat__detail" data-ref="detail" aria-live="polite">${detailHtml(byId.get(state.selected), range)}</div>
      </section>

      <section class="card">
        <h2 class="card__title">Alle Muskeln</h2>
        ${total === 0 ? `<p class="card__text">${emptyText(state.range)}</p>` : ''}
        <ul class="heat-list">
          ${load.map((m) => `
            <li>
              <button type="button" class="heat-row${m.id === state.selected ? ' is-selected' : ''}" data-muscle="${m.id}" aria-pressed="${m.id === state.selected}">
                <span class="heat-swatch" data-level="${m.level}"></span>
                <span class="heat-row__label">${esc(m.label)}</span>
                ${m.status === 'ziel' ? `<span class="heat-row__ok" aria-label="im Zielbereich">${icons.check}</span>` : ''}
                <span class="heat-row__value">${formatSets(m.perWeek)}</span>
              </button>
            </li>`).join('')}
        </ul>
        <p class="hint">Hauptmuskel = 1 Satz, Hilfsmuskel = ½ Satz. Liegestütze: eine Runde zählt als Satz (Brust, dazu Trizeps und vordere Schulter). Zielbereich: ${TARGET_SETS.min}–${TARGET_SETS.max} Sätze pro Muskel und Woche.</p>
      </section>`;
  };

  const select = (id, { fromList = false } = {}) => {
    state.selected = state.selected === id && !fromList ? null : id;
    if (state.selected && fromList) state.side = sideOfMuscle(state.selected);
    draw();
    if (fromList && state.selected) {
      root.querySelector('.heat')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  root.addEventListener('click', (event) => {
    const range = event.target.closest('[data-range]');
    if (range) {
      state.range = range.dataset.range;
      root.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b === range)));
      draw();
      return;
    }
    const side = event.target.closest('button[data-side]');
    if (side) {
      state.side = side.dataset.side;
      root.querySelectorAll('button[data-side]').forEach((b) => b.setAttribute('aria-pressed', String(b === side)));
      root.querySelector('.heat__bodies').dataset.show = state.side;
      return;
    }
    const muscle = event.target.closest('[data-muscle]');
    if (muscle) select(muscle.dataset.muscle, { fromList: muscle.classList.contains('heat-row') });
  });

  // Tastatur: Muskeln im Bild mit Enter oder Leertaste wählen
  root.addEventListener('keydown', (event) => {
    const muscle = event.target.closest?.('g[data-muscle]');
    if (muscle && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      select(muscle.dataset.muscle);
      root.querySelector(`g[data-muscle="${muscle.dataset.muscle}"]`)?.focus();
    }
  });

  draw();
}

function valueText(muscle, range) {
  return range.weeks > 1
    ? `Ø ${formatSets(muscle.perWeek)} ${setsWord(muscle.perWeek)} pro Woche`
    : `${formatSets(muscle.sets)} ${setsWord(muscle.sets)}`;
}

function emptyText(rangeId) {
  return {
    woche: 'Diese Woche noch keine Sätze und keine Liegestütze.',
    vorwoche: 'Letzte Woche keine Sätze und keine Liegestütze.',
    '4wochen': 'In den letzten 4 Wochen keine Sätze und keine Liegestütze.',
  }[rangeId];
}

function detailHtml(muscle, range) {
  if (!muscle) {
    return `<p class="heat__hint">${icons.info}<span>Tippe auf einen Muskel, um Sätze und Übungen zu sehen.</span></p>`;
  }
  const value = range.weeks > 1
    ? `<p class="heat__value"><strong>${formatSets(muscle.perWeek)}</strong> Ø ${setsWord(muscle.perWeek)} pro Woche <span>· ${formatSets(muscle.sets)} in 4 Wochen</span></p>`
    : `<p class="heat__value"><strong>${formatSets(muscle.sets)}</strong> ${setsWord(muscle.sets)}</p>`;
  const sources = muscle.sources.length
    ? `<ul class="heat-sources">
        ${muscle.sources.map((s) => {
          const unit = s.kind === PUSHUP_SOURCE.kind ? (s.sets === 1 ? 'Runde' : 'Runden') : setsWord(s.sets);
          const role = s.role === 'primary' ? 'Hauptmuskel' : `Hilfsmuskel, zählt ${formatSets(s.value)}`;
          return `<li><span class="heat-sources__name">${esc(s.name)}</span><span class="heat-sources__meta">${s.sets} ${unit} · ${role}</span></li>`;
        }).join('')}
      </ul>`
    : `<p class="card__text">${range.id === 'woche' ? 'Diese Woche' : 'In diesem Zeitraum'} keine Übung für diesen Muskel.</p>`;
  return `
    <div class="heat__head">
      <h3 class="heat__title">${esc(muscle.label)}</h3>
      <span class="heat-status heat-status--${muscle.status}">${STATUS_TEXT[muscle.status]}</span>
    </div>
    ${value}
    ${sources}`;
}
