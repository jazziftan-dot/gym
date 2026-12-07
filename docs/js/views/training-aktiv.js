// Laufendes Training: Sätze erfassen und abhaken, Pausentimer, Training beenden

import { formatClock, formatDayMonth, formatDecimal, formatNumber, parseNumber } from '../format.js';
import { icons } from '../icons.js';
import { liveRecords } from '../stats.js';
import { primeAudio, startRestTimer, stopRestTimer } from '../timer.js';
import { esc, showToast } from '../ui.js';
import { openGuide } from './anleitung.js';
import { openPicker } from './training-auswahl.js';
import {
  clearActiveWorkout,
  computeTotals,
  describeSets,
  finishActiveWorkout,
  getRestSeconds,
  historyForExercises,
  missingField,
  REST_TIMER_OPTIONS,
  saveActiveWorkout,
  setRestSeconds,
} from '../workouts.js';

const FIELD_LABELS = { weightKg: 'Gewicht', reps: 'Wiederholungen', seconds: 'Sekunden' };

export async function renderActive(root, ctx, workout) {
  ctx.setTitle(workout.name === 'Training' ? 'Training läuft' : workout.name);
  let restSeconds = await getRestSeconds();
  // Frühere Einheiten je Übung → neue Rekorde erkennen
  const histories = await historyForExercises(workout.exercises.map((e) => e.exerciseId)).catch((err) => {
    console.warn('Rekorde nicht verfügbar:', err);
    return new Map();
  });

  /** Rekord-Markierung an den Sätzen einer Übung neu bestimmen; gibt die Rekorde zurück */
  const updateRecords = (exIndex) => {
    const entry = workout.exercises[exIndex];
    const records = liveRecords(entry, histories.get(entry.exerciseId) ?? []);
    entry.sets.forEach((set, i) => {
      if (records.has(i)) set.record = records.get(i).kind.id;
      else delete set.record;
      const no = $exercises.querySelector(`[data-ex="${exIndex}"] [data-set="${i}"] .set__no`);
      if (no) no.outerHTML = setNumber(set, i);
    });
    return records;
  };

  root.innerHTML = `
    <section class="card workout-head">
      <div class="workout-head__stats">
        <div><span class="workout-head__value" data-ref="elapsed">0:00</span><span class="workout-head__label">Dauer</span></div>
        <div><span class="workout-head__value" data-ref="sets">0/0</span><span class="workout-head__label">Sätze</span></div>
        <div><span class="workout-head__value" data-ref="volume">0</span><span class="workout-head__label">kg Volumen</span></div>
      </div>
      <button type="button" class="btn btn--secondary btn--block" data-action="rest-cycle">${icons.timer}<span data-ref="rest-label"></span></button>
    </section>

    <div class="stack" data-ref="exercises"></div>

    <button type="button" class="btn btn--secondary btn--block" data-action="add-exercise">${icons.plus}<span>Übung hinzufügen</span></button>
    <button type="button" class="btn btn--primary btn--block" data-action="finish">${icons.check}<span>Training beenden</span></button>
    <button type="button" class="btn btn--ghost btn--block" data-action="discard">Training verwerfen</button>`;

  const $exercises = root.querySelector('[data-ref="exercises"]');
  const $elapsed = root.querySelector('[data-ref="elapsed"]');

  const save = () =>
    saveActiveWorkout(workout).catch((err) => {
      console.error(err);
      showToast(`Speichern fehlgeschlagen: ${err.message}`, { duration: 5000 });
    });

  const renderExercises = () => {
    $exercises.innerHTML = workout.exercises.length
      ? workout.exercises.map((entry, i) => exerciseCard(entry, i)).join('')
      : '<section class="card"><p class="card__text">Noch keine Übungen. Füge unten eine hinzu.</p></section>';
    updateStats();
  };

  const replaceCard = (exIndex) => {
    const card = $exercises.querySelector(`[data-ex="${exIndex}"]`);
    card.outerHTML = exerciseCard(workout.exercises[exIndex], exIndex);
    updateStats();
  };

  const updateStats = () => {
    const totals = computeTotals(workout.exercises);
    const allSets = workout.exercises.reduce((sum, e) => sum + e.sets.length, 0);
    root.querySelector('[data-ref="sets"]').textContent = `${totals.sets}/${allSets}`;
    root.querySelector('[data-ref="volume"]').textContent = formatNumber(Math.round(totals.volumeKg));
  };

  const updateRestLabel = () => {
    root.querySelector('[data-ref="rest-label"]').textContent = restSeconds
      ? `Pausentimer: ${restSeconds} s`
      : 'Pausentimer: aus';
  };

  // Laufende Trainingsdauer; stoppt, sobald die Ansicht nicht mehr angezeigt wird
  const tick = () => {
    $elapsed.textContent = formatClock(Math.max(0, (Date.now() - workout.startedAt) / 1000));
  };
  tick();
  let wasShown = false;
  let ticks = 0;
  const clock = setInterval(() => {
    ticks += 1;
    if (root.isConnected) wasShown = true;
    else if (wasShown || ticks > 10) {
      clearInterval(clock);
      return;
    }
    tick();
  }, 1000);

  renderExercises();
  updateRestLabel();

  // --- Eingaben ----------------------------------------------------------------

  root.addEventListener('input', (event) => {
    const input = event.target.closest('[data-field]');
    if (!input) return;
    const { exIndex, setIndex } = position(input);
    const entry = workout.exercises[exIndex];
    const field = input.dataset.field;
    const parsed = parseNumber(input.value);
    const value = Number.isNaN(parsed) ? null : field === 'weightKg' ? parsed : Math.round(parsed);
    const previous = entry.sets[setIndex][field];
    entry.sets[setIndex][field] = value;

    // Gleiche Werte in den folgenden, noch offenen Sätzen mitziehen
    for (let i = setIndex + 1; i < entry.sets.length; i++) {
      const set = entry.sets[i];
      if (set.done || set[field] !== previous) continue;
      set[field] = value;
      const other = $exercises.querySelector(`[data-ex="${exIndex}"] [data-set="${i}"] [data-field="${field}"]`);
      if (other) other.value = value == null ? '' : formatDecimal(value);
    }
    if (entry.sets[setIndex].done) updateRecords(exIndex);
    updateStats();
    save();
  });

  // --- Knöpfe ------------------------------------------------------------------

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;

    if (action === 'toggle-set') {
      primeAudio(); // Ton für das Ende der Pause freischalten (iOS)
      const { exIndex, setIndex } = position(button);
      const entry = workout.exercises[exIndex];
      const set = entry.sets[setIndex];
      if (!set.done) {
        const missing = missingField(entry.type, set);
        if (missing) {
          showToast(`Bitte zuerst ${FIELD_LABELS[missing]} eintragen.`);
          button.closest('.set').querySelector(`[data-field="${missing}"]`)?.focus();
          return;
        }
      }
      set.done = !set.done;
      set.doneAt = set.done ? Date.now() : null;
      const row = button.closest('.set');
      row.classList.toggle('set--done', set.done);
      button.setAttribute('aria-pressed', String(set.done));
      const record = updateRecords(exIndex).get(setIndex);
      updateStats();
      save();
      if (set.done) startRestTimer(restSeconds);
      if (set.done && record) {
        showToast(`Neuer Rekord! ${entry.name}: ${recordText(record)}`, { duration: 5000, icon: icons.trophy });
        navigator.vibrate?.(80);
      }
      return;
    }

    if (action === 'info') {
      // Anleitung als Bottom Sheet – das Training bleibt offen, der Pausentimer läuft weiter
      const { exIndex } = position(button);
      const entry = workout.exercises[exIndex];
      openGuide(entry, { editHref: `#/uebungen/${encodeURIComponent(entry.exerciseId)}?zurueck=training` });
      return;
    }

    if (action === 'apply-suggestion' || action === 'dismiss-suggestion') {
      const { exIndex } = position(button);
      const entry = workout.exercises[exIndex];
      const { suggestion } = entry;
      if (action === 'apply-suggestion') {
        for (const set of entry.sets) {
          if (!set.done && (set.weightKg == null || set.weightKg === suggestion.fromKg)) set.weightKg = suggestion.weightKg;
        }
        showToast(`${formatDecimal(suggestion.weightKg)} kg eingetragen. Viel Erfolg!`);
      }
      entry.suggestionState = action === 'apply-suggestion' ? 'applied' : 'dismissed';
      replaceCard(exIndex);
      save();
      return;
    }

    if (action === 'add-set') {
      const { exIndex } = position(button);
      const sets = workout.exercises[exIndex].sets;
      const template = sets[sets.length - 1] ?? {};
      sets.push({ reps: template.reps ?? null, weightKg: template.weightKg ?? null, seconds: template.seconds ?? null, done: false, doneAt: null });
      replaceCard(exIndex);
      save();
      return;
    }

    if (action === 'remove-set') {
      const { exIndex } = position(button);
      const sets = workout.exercises[exIndex].sets;
      if (sets.length <= 1) return;
      if (sets[sets.length - 1].done && !window.confirm('Der letzte Satz ist schon abgehakt. Trotzdem entfernen?')) return;
      sets.pop();
      replaceCard(exIndex);
      save();
      return;
    }

    if (action === 'remove-exercise') {
      const { exIndex } = position(button);
      const entry = workout.exercises[exIndex];
      const hasDone = entry.sets.some((s) => s.done);
      if (!window.confirm(`«${entry.name}» aus dem Training entfernen?${hasDone ? '\n\nAbgehakte Sätze dieser Übung gehen verloren.' : ''}`)) return;
      workout.exercises.splice(exIndex, 1);
      renderExercises();
      save();
      return;
    }

    if (action === 'rest-cycle') {
      const index = REST_TIMER_OPTIONS.indexOf(restSeconds);
      restSeconds = REST_TIMER_OPTIONS[(index + 1) % REST_TIMER_OPTIONS.length];
      updateRestLabel();
      await setRestSeconds(restSeconds);
      if (!restSeconds) stopRestTimer();
      return;
    }

    if (action === 'add-exercise') {
      await save();
      openPicker(ctx, 'aktiv');
      return;
    }

    if (action === 'finish') {
      await save();
      const doneCount = computeTotals(workout.exercises).sets;
      const openCount = workout.exercises.reduce((sum, e) => sum + e.sets.filter((s) => !s.done).length, 0);
      if (doneCount === 0) {
        if (!window.confirm('Du hast noch keinen Satz abgehakt. Training ohne Speichern verwerfen?')) return;
        await discard();
        return;
      }
      if (openCount > 0 && !window.confirm(`${openCount} ${openCount === 1 ? 'Satz ist' : 'Sätze sind'} nicht abgehakt und ${openCount === 1 ? 'wird' : 'werden'} nicht gespeichert. Training beenden?`)) return;
      button.disabled = true;
      try {
        const saved = await finishActiveWorkout();
        clearInterval(clock);
        stopRestTimer();
        await ctx.updateBadges();
        ctx.navigate(`training/einheit/${encodeURIComponent(saved.id)}?neu=1`);
      } catch (err) {
        console.error(err);
        showToast(`Training konnte nicht gespeichert werden: ${err.message}`, { duration: 6000 });
        button.disabled = false;
      }
      return;
    }

    if (action === 'discard') {
      if (!window.confirm('Training verwerfen? Alle Eingaben dieses Trainings gehen verloren.')) return;
      await discard();
    }
  });

  async function discard() {
    clearInterval(clock);
    stopRestTimer();
    await clearActiveWorkout();
    await ctx.updateBadges();
    showToast('Training verworfen.');
    ctx.navigate('training');
  }
}

/** Index von Übung und Satz aus dem DOM lesen */
function position(el) {
  return {
    exIndex: Number(el.closest('[data-ex]').dataset.ex),
    setIndex: Number(el.closest('[data-set]')?.dataset.set),
  };
}

const valueOf = (v) => (v == null ? '' : formatDecimal(v));

function exerciseCard(entry, exIndex) {
  const isTime = entry.type === 'zeit';
  const weightLabel = entry.type === 'koerpergewicht' ? '+kg' : 'kg';
  return `
    <section class="card exercise" data-ex="${exIndex}">
      <div class="exercise__head">
        <div class="exercise__titles">
          <h2 class="exercise__name">${esc(entry.name)}</h2>
          <p class="exercise__last">${lastText(entry)}</p>
        </div>
        <div class="exercise__actions">
          <button type="button" class="icon-btn" data-action="info" aria-label="Anleitung: ${esc(entry.name)}">${icons.info}</button>
          <button type="button" class="icon-btn" data-action="remove-exercise" aria-label="${esc(entry.name)} entfernen">${icons.trash}</button>
        </div>
      </div>
      ${entry.suggestion && !entry.suggestionState ? suggestionBox(entry) : ''}
      <div class="sets ${isTime ? 'sets--time' : ''}">
        <div class="sets__head" aria-hidden="true">
          <span>Satz</span>
          ${isTime ? '<span>Sekunden</span>' : `<span>${weightLabel}</span><span>Wdh.</span>`}
          <span></span>
        </div>
        ${entry.sets.map((set, setIndex) => setRow(entry, set, setIndex, weightLabel)).join('')}
      </div>
      <div class="button-row">
        <button type="button" class="btn btn--secondary" data-action="add-set">${icons.plus}<span>Satz</span></button>
        <button type="button" class="btn btn--secondary" data-action="remove-set" ${entry.sets.length <= 1 ? 'disabled' : ''}>${icons.minus}<span>Satz</span></button>
      </div>
    </section>`;
}

function setRow(entry, set, setIndex, weightLabel) {
  const n = setIndex + 1;
  const inputs =
    entry.type === 'zeit'
      ? `<input class="input input--set" data-field="seconds" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off"
           value="${valueOf(set.seconds)}" placeholder="0" aria-label="Satz ${n}: Sekunden">`
      : `<input class="input input--set" data-field="weightKg" type="text" inputmode="decimal" autocomplete="off"
           value="${valueOf(set.weightKg)}" placeholder="${entry.type === 'koerpergewicht' ? '0' : ''}" aria-label="Satz ${n}: ${weightLabel === '+kg' ? 'Zusatzgewicht' : 'Gewicht'} in kg">
         <input class="input input--set" data-field="reps" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off"
           value="${valueOf(set.reps)}" aria-label="Satz ${n}: Wiederholungen">`;
  return `
    <div class="set ${set.done ? 'set--done' : ''}" data-set="${setIndex}">
      ${setNumber(set, setIndex)}
      ${inputs}
      <button type="button" class="set__check" data-action="toggle-set" aria-pressed="${set.done}" aria-label="Satz ${n} abhaken">${icons.check}</button>
    </div>`;
}

/** Satznummer, bei einem neuen Rekord ein Pokal */
function setNumber(set, setIndex) {
  return set.record
    ? `<span class="set__no set__no--record" role="img" aria-label="Satz ${setIndex + 1}: neuer Rekord">${icons.trophy}</span>`
    : `<span class="set__no">${setIndex + 1}</span>`;
}

/** «55 kg (bisher 50 kg)», «1-RM 64.2 kg (bisher 62 kg)», «12 Wdh. (bisher 10)» */
function recordText({ kind, value, previous }) {
  const unit = kind.unit === 'Wdh.' ? ' Wdh.' : ` ${kind.unit}`;
  const prefix = kind.id === 'e1rm' ? '1-RM ' : kind.id === 'bestWeight' && kind.label.includes('Zusatz') ? '+' : '';
  const before = previous > 0 ? `bisher ${formatDecimal(previous)}${unit}` : 'bisher ohne';
  return `${prefix}${formatDecimal(value)}${unit} (${before})`;
}

function suggestionBox(entry) {
  const { weightKg, fromKg, repTarget } = entry.suggestion;
  return `
    <div class="suggestion">
      <p class="suggestion__text">${icons.trendUp}<span>Letztes Mal alle Sätze mit ${formatDecimal(fromKg)} kg auf ${repTarget} Wdh. geschafft. Heute <strong>${formatDecimal(weightKg)} kg</strong>?</span></p>
      <div class="button-row">
        <button type="button" class="btn btn--primary" data-action="apply-suggestion">Ja, ${formatDecimal(weightKg)} kg</button>
        <button type="button" class="btn btn--secondary" data-action="dismiss-suggestion">Nein danke</button>
      </div>
    </div>`;
}

/** «Letztes Mal (28.11.): 3 × 60 kg × 8 · Ziel 10 Wdh.» */
function lastText(entry) {
  const target = entry.type === 'gewicht' && entry.repTarget ? ` · Ziel ${entry.repTarget} Wdh.` : '';
  if (!entry.last || entry.last.sets.length === 0) return `Zum ersten Mal – viel Erfolg!${target}`;
  return `Letztes Mal (${formatDayMonth(entry.last.startedAt)}): ${esc(describeSets(entry.type, entry.last.sets))}${target}`;
}
