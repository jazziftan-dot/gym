// Home: Übersicht (Trainings diese Woche, Liegestütz-Serie, Gewichtstrend), Liegestütze heute,
// Körpergewicht, Bauchumfang, Progress-Fotos und Tagesziele
//   #/home                 diese Ansicht
//   #/home/liegestuetze    Liegestütze im Detail (home-liegestuetze.js)
//   #/home/koerper         Gewicht und Bauchumfang im Detail (home-koerper.js)

import { computeAchievements } from '../achievement-store.js';
import { nextAchievements, progressText } from '../achievements.js';
import { getBackupStatus } from '../backup.js';
import { medalHtml } from '../celebrate.js';
import { getSetting, setSetting } from '../db.js';
import { monthLabel, REVIEW_SEEN_KEY, reviewReminder } from '../review.js';
import { listBodyEntries, saveBodyValues } from '../body.js';
import { formatDate, formatNumber, relativeDay } from '../format.js';
import { icons } from '../icons.js';
import { getPhotoSnooze, listPhotos, snoozePhotoReminder } from '../photo-store.js';
import { photoReminder } from '../photos.js';
import { findGoal } from '../nutrition.js';
import { getProfile, saveProfile, targetsForProfile } from '../profile.js';
import { addRound, getPushupGoal, listPushupDays, removeRoundAt } from '../pushups.js';
import { isIOSBrowserTab } from '../pwa.js';
import { startOfWeek } from '../stats.js';
import {
  bodySeries,
  currentAverage,
  keyToTime,
  dayTotals,
  defaultRoundReps,
  maxTests,
  PUSHUP_LIMITS,
  pushupStreak,
  testThisWeek,
  todayKey,
  validateBodyInput,
  validateReps,
  weightTrend,
} from '../tracking.js';
import { esc, renderErrors, showToast, targetsHtml } from '../ui.js';
import { countWorkoutsSince, getActiveWorkout, listWorkouts } from '../workouts.js';
import { fillThumbs, thumbHtml } from './fotos-teile.js';
import { renderBody, WAIST_HINT, waistChart, waistHead, WEIGHT_HINT, weightChart, weightHead } from './home-koerper.js';
import { maxTestChart, renderPushups, TEST_HINT } from './home-liegestuetze.js';

/** Auffrischen der Erfolge-Karte (nur eine Home-Ansicht hört zu) */
let onAchievements = null;

/** Ab dieser Abweichung (kg) vom Profilgewicht schlägt die App vor, das Profil anzupassen */
const PROFILE_WEIGHT_TOLERANCE = 1;

export async function render(root, ctx, { params, query }) {
  const [sub] = params;
  if (sub === 'liegestuetze') return renderPushups(root, ctx, query);
  if (sub === 'koerper') return renderBody(root, ctx, query);
  return renderHome(root, ctx);
}

async function renderHome(root, ctx) {
  const [backup, profile, activeWorkout, days, goal, bodyEntries, workoutsThisWeek, photos, photoSnooze, achievements, workouts, reviewSeen] = await Promise.all([
    getBackupStatus(),
    getProfile(),
    getActiveWorkout(),
    listPushupDays(),
    getPushupGoal(),
    listBodyEntries(),
    countWorkoutsSince(startOfWeek(Date.now())),
    listPhotos(),
    getPhotoSnooze(),
    computeAchievements(),
    listWorkouts(),
    getSetting(REVIEW_SEEN_KEY, null),
  ]);
  const reviewMonth = reviewReminder({ workouts, pushupDays: days, bodyEntries, photos }, reviewSeen);
  const reminder = photoReminder(photos, todayKey(), { snoozedUntil: photoSnooze });
  const state = {
    today: todayKey(),
    profile,
    days,
    goal,
    bodyEntries,
    workoutsThisWeek,
    reps: defaultRoundReps(days, goal),
    testOpen: false,
  };

  root.innerHTML = `
    <section class="summary summary--3 overview" data-ref="overview" aria-label="Übersicht"></section>
    ${activeWorkout ? workoutBanner(activeWorkout) : ''}
    ${reviewMonth ? reviewBanner(reviewMonth) : ''}
    ${backup.due ? backupBanner(backup.lastBackupAt) : ''}
    ${reminder ? photoBanner(reminder) : ''}
    ${isIOSBrowserTab() ? installBanner() : ''}
    <section class="card" data-ref="pushups"></section>
    <section class="card" data-ref="weight"></section>
    <section class="card" data-ref="waist"></section>
    <section class="card" data-ref="photos">${photosCard(photos)}</section>
    <section class="card" data-ref="achievements">${achievementsCard(achievements)}</section>
    <section class="card" data-ref="targets"></section>`;
  fillThumbs(root, photos);

  const $ = (ref) => root.querySelector(`[data-ref="${ref}"]`);

  const paintOverview = () => {
    const streak = pushupStreak(state.days, state.goal, state.today);
    $('overview').innerHTML = `
      <a class="summary__item" href="#/verlauf/woche">
        <span class="summary__value">${state.workoutsThisWeek}</span>
        <span class="summary__label">${state.workoutsThisWeek === 1 ? 'Training' : 'Trainings'} diese Woche</span>
      </a>
      <a class="summary__item" href="#/home/liegestuetze">
        <span class="summary__value">${streak.current > 0 ? icons.flame : ''}${streak.current}</span>
        <span class="summary__label">${streak.current === 1 ? 'Tag' : 'Tage'} Liegestütze in Folge</span>
      </a>
      <a class="summary__item" href="#/home/koerper">${weightTile(state)}</a>`;
  };

  const paintPushups = () => {
    $('pushups').innerHTML = pushupCard(state);
    const chart = maxTestChart(state.days, { compact: true });
    if (chart) $('pushups').querySelector('[data-ref="test-chart"]').append(chart);
  };

  const paintWeight = () => {
    $('weight').innerHTML = weightCard(state);
    const chart = weightChart(state.bodyEntries, { compact: true });
    if (chart) $('weight').querySelector('[data-ref="chart"]').append(chart);
  };

  const paintWaist = () => {
    $('waist').innerHTML = waistCard(state);
    const chart = waistChart(state.bodyEntries, { compact: true });
    if (chart) $('waist').querySelector('[data-ref="chart"]').append(chart);
  };

  const paintTargets = () => {
    $('targets').innerHTML = `
      <div class="card__head">
        <h2 class="card__title">Deine Tagesziele</h2>
        <a class="link-btn" href="#/profil">Anpassen</a>
      </div>
      ${targetsHtml(targetsForProfile(state.profile))}
      <p class="hint">Geschätzt für dein Ziel «${esc(findGoal(state.profile.goal)?.label ?? '')}» mit ${formatNumber(state.profile.weightKg, state.profile.weightKg % 1 ? 1 : 0)} kg.</p>`;
  };

  paintOverview();
  paintPushups();
  paintWeight();
  paintWaist();
  paintTargets();

  // Neuer Erfolg (z. B. nach einer Liegestütz-Runde): nur diese Karte neu zeichnen
  window.removeEventListener('gym:achievements', onAchievements);
  onAchievements = async () => {
    if (!root.isConnected) return;
    $('achievements').innerHTML = achievementsCard(await computeAchievements());
  };
  window.addEventListener('gym:achievements', onAchievements);

  /** Neuer Tag, während die App offen war? Dann alles neu aufbauen. */
  const checkDay = () => {
    if (state.today === todayKey()) return false;
    ctx.refresh();
    return true;
  };

  const reloadPushups = async () => {
    state.days = await listPushupDays();
    paintPushups();
    paintOverview();
  };

  const reloadBody = async () => {
    state.bodyEntries = await listBodyEntries();
    paintWeight();
    paintWaist();
    paintOverview();
  };

  const setReps = (value) => {
    const { min, max } = PUSHUP_LIMITS.reps;
    state.reps = Math.min(max, Math.max(min, value));
    const input = $('pushups').querySelector('[name="reps"]');
    input.value = String(state.reps);
    $('pushups').querySelector('[data-action="reps-minus"]').disabled = state.reps <= min;
    $('pushups').querySelector('[data-action="reps-plus"]').disabled = state.reps >= max;
  };

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action } = button.dataset;
    if (action === 'backup') ctx.navigate('einstellungen');
    if (action === 'review-dismiss') {
      await setSetting(REVIEW_SEEN_KEY, button.dataset.month);
      root.querySelector('[data-ref="review-banner"]')?.remove();
      showToast('Den Rückblick findest du jederzeit unter Verlauf → Kalender.');
    }
    if (action === 'photo-snooze') {
      await snoozePhotoReminder(state.today);
      root.querySelector('[data-ref="photo-banner"]')?.remove();
      showToast('Erinnerung in 7 Tagen wieder.');
    }
    if (action === 'reps-minus' || action === 'reps-plus') {
      const current = validateReps($('pushups').querySelector('[name="reps"]').value).value ?? state.reps;
      setReps(current + (action === 'reps-plus' ? 1 : -1));
    }
    if (action === 'test-open' || action === 'test-cancel') {
      state.testOpen = action === 'test-open';
      paintPushups();
      if (state.testOpen) $('pushups').querySelector('[name="testReps"]').focus();
    }
    if (action === 'sync-profile') {
      const weightKg = Number(button.dataset.weight);
      state.profile = { ...state.profile, weightKg };
      await saveProfile(state.profile);
      showToast(`Profil auf ${formatNumber(weightKg, weightKg % 1 ? 1 : 0)} kg gesetzt. Tagesziele neu berechnet.`);
      paintWeight();
      paintTargets();
    }
  });

  root.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (checkDay()) return;
    const form = event.target;
    const ref = form.dataset.ref;

    if (ref === 'round-form') {
      const { value: reps, error } = validateReps(form.elements.reps.value);
      renderErrors(form, error ? { reps: error } : {});
      if (error) return;
      state.reps = reps;
      const before = pushupStreak(state.days, state.goal, state.today);
      const at = Date.now();
      await addRound(state.today, reps, { at });
      await reloadPushups();
      const after = pushupStreak(state.days, state.goal, state.today);
      const undo = {
        actionLabel: 'Rückgängig',
        duration: 5000,
        onAction: async () => {
          await removeRoundAt(state.today, at);
          await reloadPushups();
        },
      };
      if (!before.todayDone && after.todayDone) {
        showToast(`Tagesziel geschafft! ${after.current} ${after.current === 1 ? 'Tag' : 'Tage'} in Folge.`, { ...undo, icon: icons.flame });
      } else {
        showToast(`Runde ${after.roundsToday} eingetragen: ${reps}.`, undo);
      }
    }

    if (ref === 'test-form') {
      const { value: reps, error } = validateReps(form.elements.testReps.value);
      renderErrors(form, error ? { testReps: error } : {});
      if (error) return;
      const previousBest = Math.max(0, ...maxTests(state.days).map((t) => t.reps));
      await addRound(state.today, reps, { test: true });
      state.testOpen = false;
      await reloadPushups();
      showToast(
        previousBest && reps > previousBest ? `Max-Test: ${reps}. Neuer Bestwert (bisher ${previousBest})!` : `Max-Test gespeichert: ${reps}. Zählt auch als Runde.`,
        { icon: previousBest && reps > previousBest ? icons.trophy : '', duration: 5000 },
      );
    }

    if (ref === 'weight-form' || ref === 'waist-form') {
      const field = ref === 'weight-form' ? 'weightKg' : 'waistCm';
      const { values, errors } = validateBodyInput({ [field]: form.elements[field].value }, { required: [field] });
      renderErrors(form, errors);
      if (!values) {
        form.elements[field].focus();
        return;
      }
      const replaced = state.bodyEntries.some((e) => e.date === state.today && typeof e[field] === 'number');
      await saveBodyValues(state.today, values);
      form.elements[field].blur();
      await reloadBody();
      const label = field === 'weightKg' ? `Gewicht ${formatNumber(values[field], values[field] % 1 ? 1 : 0)} kg` : `Bauchumfang ${formatNumber(values[field], values[field] % 1 ? 1 : 0)} cm`;
      showToast(`${label} ${replaced ? 'für heute geändert' : 'gespeichert'}.`);
    }
  });
}

// --- Übersicht --------------------------------------------------------------------

function weightTile(state) {
  const series = bodySeries(state.bodyEntries, 'weightKg');
  const trend = weightTrend(series, state.today);
  if (trend) {
    // Pfeil statt Vorzeichen (der Pfeil ist für Screenreader ausgeblendet → Wort dazu)
    const { diff } = trend;
    const arrow = diff < 0 ? `${icons.arrowDown}<span class="visually-hidden">minus </span>` : diff > 0 ? `${icons.arrowUp}<span class="visually-hidden">plus </span>` : '±';
    return `
      <span class="summary__value">${arrow}${formatNumber(Math.abs(diff), diff % 1 ? 1 : 0)}</span>
      <span class="summary__label">kg zur Vorwoche</span>`;
  }
  const avg = currentAverage(series, state.today);
  const value = avg ?? series.at(-1)?.value;
  return value !== undefined
    ? `<span class="summary__value">${formatNumber(value, value % 1 ? 1 : 0)}</span>
       <span class="summary__label">${avg !== null ? 'kg Gewicht, Ø 7 Tage' : 'kg Gewicht (letzte Messung)'}</span>`
    : `<span class="summary__value">–</span>
       <span class="summary__label">Gewicht eintragen</span>`;
}

// --- Liegestütze ------------------------------------------------------------------

function pushupCard(state) {
  const { goal, today } = state;
  const todayDay = state.days.find((d) => d.date === today);
  const rounds = todayDay?.rounds ?? [];
  const totals = dayTotals(todayDay);
  const streak = pushupStreak(state.days, goal, today);
  const slots = Math.max(goal.rounds, rounds.length);
  const weekTest = testThisWeek(state.days, today);
  const { min: limitMin, max: limitMax } = PUSHUP_LIMITS.reps;

  const slot = (i) => {
    const round = rounds[i];
    if (!round) {
      return `<li class="round"><span class="round__reps">–</span><span class="round__label">Runde ${i + 1}</span></li>`;
    }
    const low = round.reps < goal.min;
    return `
      <li class="round round--done${low ? ' round--low' : ''}">
        <span class="round__reps">${round.reps}</span>
        <span class="round__label">${round.test ? 'Max-Test' : `Runde ${i + 1}`}</span>
      </li>`;
  };

  let status;
  if (streak.todayDone) {
    status = `<p class="status-ok">${icons.flame}<span>Tagesziel geschafft · ${streak.current} ${streak.current === 1 ? 'Tag' : 'Tage'} in Folge</span></p>`;
  } else if (streak.current > 0) {
    status = `<p class="status-line">${icons.flame}<span>Noch ${streak.roundsLeft} ${streak.roundsLeft === 1 ? 'Runde' : 'Runden'} – dann ${streak.current + 1} Tage in Folge.</span></p>`;
  } else {
    const left = streak.roundsLeft;
    const text = streak.roundsToday === 0 ? `${left} ${left === 1 ? 'Runde' : 'Runden'} heute` : `Noch ${left} ${left === 1 ? 'Runde' : 'Runden'}`;
    status = `<p class="status-line">${icons.flame}<span>${text} – dann beginnt deine Serie.</span></p>`;
  }

  return `
    <div class="card__head">
      <h2 class="card__title">Liegestütze heute</h2>
      <a class="link-btn" href="#/home/liegestuetze">Verlauf</a>
    </div>
    <ul class="rounds" style="--cols:${Math.min(slots, 5)}" aria-label="Runden heute">
      ${Array.from({ length: slots }, (_, i) => slot(i)).join('')}
    </ul>
    <p class="rounds__total">${
      totals.rounds > goal.rounds ? `${totals.rounds} Runden` : `${totals.rounds} von ${goal.rounds} ${goal.rounds === 1 ? 'Runde' : 'Runden'}`
    } · ${formatNumber(totals.reps)} Wdh. · Ziel ${goal.min}–${goal.max} pro Runde</p>

    <form class="round-form" data-ref="round-form" novalidate>
      <div class="field" data-field="reps">
        <div class="stepper stepper--input" role="group" aria-label="Anzahl Liegestütze">
          <button type="button" class="stepper__btn" data-action="reps-minus" aria-label="Eine weniger" ${state.reps <= limitMin ? 'disabled' : ''}>${icons.minus}</button>
          <input class="input stepper__input" name="reps" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off"
            enterkeyhint="done" value="${state.reps}" aria-label="Anzahl Liegestütze dieser Runde" aria-describedby="round-reps-error">
          <button type="button" class="stepper__btn" data-action="reps-plus" aria-label="Eine mehr" ${state.reps >= limitMax ? 'disabled' : ''}>${icons.plus}</button>
        </div>
        <p class="field__error" id="round-reps-error" hidden></p>
      </div>
      <button type="submit" class="btn btn--primary btn--block btn--xl">${icons.plus}<span>${totals.rounds >= goal.rounds ? 'Weitere Runde eintragen' : `Runde ${totals.rounds + 1} eintragen`}</span></button>
    </form>
    ${status}

    <div class="card__divider"></div>
    <div class="card__head">
      <h3 class="card__subtitle">Max-Test</h3>
      ${weekTest !== null ? `<span class="tag">Diese Woche: ${weekTest}</span>` : '<span class="tag tag--open">Diese Woche offen</span>'}
    </div>
    <div data-ref="test-chart"></div>
    ${
      state.testOpen
        ? `<form class="inline-form" data-ref="test-form" novalidate>
            ${inlineNumberField({ name: 'testReps', label: 'Wie viele am Stück?', unit: 'Wdh.', inputmode: 'numeric', button: 'Speichern' })}
            <button type="button" class="btn btn--ghost btn--block" data-action="test-cancel">Abbrechen</button>
          </form>`
        : `${weekTest === null ? `<p class="card__text">${TEST_HINT}</p>` : ''}
           <button type="button" class="btn btn--secondary btn--block" data-action="test-open">${icons.trophy}<span>Max-Test eintragen</span></button>`
    }`;
}

// --- Körpergewicht und Bauchumfang ----------------------------------------------------

function weightCard(state) {
  const series = bodySeries(state.bodyEntries, 'weightKg');
  const todayEntry = state.bodyEntries.find((e) => e.date === state.today && typeof e.weightKg === 'number');
  const reference = currentAverage(series, state.today) ?? series.at(-1)?.value;
  const profileWeight = state.profile.weightKg;
  const showSync = reference !== undefined && Math.abs(reference - profileWeight) >= PROFILE_WEIGHT_TOLERANCE;
  const kg = (v) => formatNumber(v, v % 1 ? 1 : 0);
  return `
    <div class="card__head">
      <h2 class="card__title card__title--icon">${icons.scale}<span>Körpergewicht</span></h2>
      <a class="link-btn" href="#/home/koerper">Alle</a>
    </div>
    ${series.length ? weightHead(state.bodyEntries, state.today) : `<p class="card__text">${WEIGHT_HINT}</p>`}
    <div data-ref="chart"></div>
    <form class="inline-form" data-ref="weight-form" novalidate>
      ${inlineNumberField({
        name: 'weightKg',
        label: todayEntry ? `Heute: ${kg(todayEntry.weightKg)} kg – ändern` : 'Gewicht heute',
        unit: 'kg',
        inputmode: 'decimal',
        placeholder: series.length ? kg(series.at(-1).value) : '',
        button: 'Speichern',
      })}
    </form>
    ${
      showSync
        ? `<div class="notice">
            <p class="notice__text">Deine Tagesziele rechnen mit ${kg(profileWeight)} kg, aktuell sind es ${currentAverage(series, state.today) !== null ? 'im Schnitt ' : ''}${kg(reference)} kg.</p>
            <button type="button" class="btn btn--secondary btn--block" data-action="sync-profile" data-weight="${reference}">Profil auf ${kg(reference)} kg setzen</button>
          </div>`
        : ''
    }`;
}

function waistCard(state) {
  const has = state.bodyEntries.some((e) => typeof e.waistCm === 'number');
  const todayEntry = state.bodyEntries.find((e) => e.date === state.today && typeof e.waistCm === 'number');
  const last = bodySeries(state.bodyEntries, 'waistCm').at(-1);
  const cm = (v) => formatNumber(v, v % 1 ? 1 : 0);
  return `
    <div class="card__head">
      <h2 class="card__title card__title--icon">${icons.ruler}<span>Bauchumfang</span></h2>
      ${has ? '<a class="link-btn" href="#/home/koerper">Alle</a>' : '<span class="tag">optional</span>'}
    </div>
    ${has ? waistHead(state.bodyEntries) : `<p class="card__text">${WAIST_HINT}</p>`}
    <div data-ref="chart"></div>
    <form class="inline-form" data-ref="waist-form" novalidate>
      ${inlineNumberField({
        name: 'waistCm',
        label: todayEntry ? `Heute: ${cm(todayEntry.waistCm)} cm – ändern` : 'Bauchumfang heute',
        unit: 'cm',
        inputmode: 'decimal',
        placeholder: last ? cm(last.value) : '',
        button: 'Speichern',
      })}
    </form>`;
}

/** Zahlenfeld mit Einheit und Knopf in einer Zeile */
function inlineNumberField({ name, label, unit, inputmode, placeholder = '', button }) {
  const id = `field-${name}`;
  return `
    <div class="field" data-field="${name}">
      <label class="field__label" for="${id}">${esc(label)}</label>
      <div class="inline-form__row">
        <div class="input-wrap">
          <input class="input" id="${id}" name="${name}" type="text" inputmode="${inputmode}" ${inputmode === 'numeric' ? 'pattern="[0-9]*"' : ''}
            autocomplete="off" enterkeyhint="done" placeholder="${esc(placeholder)}" aria-describedby="${id}-error">
          <span class="input-wrap__unit">${esc(unit)}</span>
        </div>
        <button type="submit" class="btn btn--primary">${esc(button)}</button>
      </div>
      <p class="field__error" id="${id}-error" hidden></p>
    </div>`;
}

// --- Hinweise ---------------------------------------------------------------------

function workoutBanner(workout) {
  const done = workout.exercises.reduce((sum, e) => sum + e.sets.filter((s) => s.done).length, 0);
  const title = workout.name === 'Training' ? 'Training läuft' : `«${workout.name}» läuft`;
  return `
    <section class="banner banner--info">
      <div class="banner__body">
        <span class="banner__icon">${icons.dumbbell}</span>
        <div>
          <p class="banner__title">${esc(title)}</p>
          <p class="banner__text">${done} ${done === 1 ? 'Satz' : 'Sätze'} abgehakt. Weiter geht’s!</p>
        </div>
      </div>
      <a class="btn btn--primary btn--block" href="#/training">${icons.play}<span>Weiter trainieren</span></a>
    </section>`;
}

function backupBanner(lastBackupAt) {
  const text = lastBackupAt
    ? `Dein letztes Backup ist vom ${formatDate(lastBackupAt)} (${relativeDay(lastBackupAt)}).`
    : 'Du hast noch kein Backup deiner Daten erstellt.';
  return `
    <section class="banner" role="alert">
      <div class="banner__body">
        <span class="banner__icon">${icons.alert}</span>
        <div>
          <p class="banner__title">Zeit für ein Backup</p>
          <p class="banner__text">${text} Sichere deine Daten, damit nichts verloren geht.</p>
        </div>
      </div>
      <button type="button" class="btn btn--primary btn--block" data-action="backup">${icons.download}<span>Jetzt sichern</span></button>
    </section>`;
}

function reviewBanner(month) {
  return `
    <section class="banner banner--info banner--review" data-ref="review-banner">
      <div class="banner__body">
        <span class="banner__icon">${icons.calendar}</span>
        <div>
          <p class="banner__title">Dein Rückblick für ${esc(monthLabel(month, { year: false }))} ist bereit</p>
          <p class="banner__text">Trainings, Rekorde, Liegestütze, Gewicht und Erfolge des Monats auf einen Blick.</p>
        </div>
      </div>
      <div class="button-row">
        <a class="btn btn--primary" href="#/rueckblick/${month}?zurueck=home">${icons.chart}<span>Ansehen</span></a>
        <button type="button" class="btn btn--ghost" data-action="review-dismiss" data-month="${month}">Ausblenden</button>
      </div>
    </section>`;
}

function photoBanner({ lastDate, days }) {
  return `
    <section class="banner banner--info" data-ref="photo-banner">
      <div class="banner__body">
        <span class="banner__icon">${icons.camera}</span>
        <div>
          <p class="banner__title">Zeit für ein Progress-Foto</p>
          <p class="banner__text">Dein letztes Foto ist vom ${formatDate(keyToTime(lastDate))} (vor ${days} Tagen). Ein Foto pro Monat zeigt deinen Fortschritt am besten.</p>
        </div>
      </div>
      <div class="button-row">
        <a class="btn btn--primary" href="#/fotos/neu">${icons.camera}<span>Foto</span></a>
        <button type="button" class="btn btn--ghost" data-action="photo-snooze">Später</button>
      </div>
    </section>`;
}

function photosCard(photos) {
  if (!photos.length) {
    return `
      <h2 class="card__title">Progress-Fotos</h2>
      <p class="card__text">Halte deinen Fortschritt fest: vorne, seitlich und hinten – am besten einmal pro Monat.</p>
      <a class="btn btn--secondary btn--block" href="#/fotos/neu">${icons.camera}<span>Erstes Foto aufnehmen</span></a>`;
  }
  const lastDate = photos[0].date; // listPhotos: neueste zuerst
  const latest = photos.filter((p) => p.date === lastDate);
  const time = keyToTime(lastDate);
  return `
    <div class="card__head">
      <h2 class="card__title">Progress-Fotos</h2>
      <a class="link-btn" href="#/fotos">Alle (${photos.length})</a>
    </div>
    <div class="photo-row">${latest.map((p) => thumbHtml(p, { href: `#/fotos/foto/${encodeURIComponent(p.id)}` })).join('')}</div>
    <p class="hint">Letztes Foto: ${formatDate(time)} (${relativeDay(time)})</p>
    <div class="button-row">
      <a class="btn btn--secondary" href="#/fotos/neu">${icons.camera}<span>Neues Foto</span></a>
      ${photos.length >= 2 ? `<a class="btn btn--secondary" href="#/fotos/vergleich">${icons.compare}<span>Vergleich</span></a>` : ''}
    </div>`;
}

function achievementsCard(results) {
  const unlocked = results.filter((r) => r.unlocked).sort((a, b) => b.at - a.at);
  const [next] = nextAchievements(results, 1);
  return `
    <div class="card__head">
      <h2 class="card__title">Erfolge</h2>
      <a class="link-btn" href="#/erfolge">Alle</a>
    </div>
    <a class="ach-home" href="#/erfolge" aria-label="Erfolge: ${unlocked.length} von ${results.length} freigeschaltet">
      <span class="ach-home__medals">${
        unlocked.length
          ? unlocked.slice(0, 4).map((badge) => medalHtml(badge, { size: 'sm' })).join('')
          : medalHtml({ ...results[0], unlocked: false }, { size: 'sm' })
      }</span>
      <span class="ach-home__count"><strong>${unlocked.length}</strong>/${results.length}</span>
    </a>
    ${
      next
        ? `<p class="ach-home__next">Nächster: <strong>${esc(next.title)}</strong> – ${esc(progressText(next))}</p>
           <span class="ach-bar ach-bar--off" aria-hidden="true"><span style="width:${Math.round(next.ratio * 100)}%"></span></span>`
        : ''
    }`;
}

function installBanner() {
  return `
    <section class="banner banner--info">
      <div class="banner__body">
        <span class="banner__icon">${icons.addToHome}</span>
        <div>
          <p class="banner__title">Als App installieren</p>
          <p class="banner__text">In Safari auf «Teilen» (evtl. unter «…») → «Zum Home-Bildschirm». Dann läuft die App offline und im Vollbild. Daten aus diesem Safari-Tab werden nicht übernommen.</p>
        </div>
      </div>
    </section>`;
}
