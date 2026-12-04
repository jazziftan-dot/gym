// Übungen auswählen – für ein neues Training, das laufende Training oder eine Vorlage
//   #/training/auswahl/neu | aktiv | vorlage/<id>
// Die Auswahl bleibt erhalten, solange die App offen ist (z. B. während man
// zwischendurch eine eigene Übung anlegt). Reihenfolge = Reihenfolge des Antippens.

import { groupLabel, listExercises, matchesSearch, MUSCLE_GROUPS, typeLabel } from '../exercises.js';
import { icons } from '../icons.js';
import { esc, showToast } from '../ui.js';
import { addExercisesToActive, addExercisesToTemplate, getActiveWorkout, getTemplate, startWorkout } from '../workouts.js';

const BASE = 'training/auswahl';
const selections = new Map(); // Pfad → Set(exerciseId)

const selectionFor = (path) => {
  if (!selections.has(path)) selections.set(path, new Set());
  return selections.get(path);
};

/** Auswahl leeren und zur Auswahl wechseln. target: 'neu', 'aktiv' oder 'vorlage/<id>' */
export function openPicker(ctx, target) {
  selections.delete(`${BASE}/${target}`);
  ctx.navigate(`${BASE}/${target}`);
}

/** Neu angelegte Übung gleich auswählen (path = Rücksprung-Pfad der Auswahl) */
export function preselectExercise(path, exerciseId) {
  if (path.startsWith(`${BASE}/`)) selectionFor(path).add(exerciseId);
}

export async function renderPicker(root, ctx, rest) {
  const [mode, templateId] = rest;
  const path = `${BASE}/${rest.map(encodeURIComponent).join('/')}`;
  ctx.setTitle('Übungen wählen');

  let present = new Set();
  let backTarget = 'training';
  let confirmLabel = (n) => (n ? `Training starten (${n})` : 'Übungen antippen');

  if (mode === 'neu') {
    if (await getActiveWorkout()) {
      ctx.setBack('training');
      root.innerHTML = notice('Es läuft bereits ein Training', 'Beende zuerst das laufende Training, bevor du ein neues startest.');
      return;
    }
  } else if (mode === 'aktiv') {
    const active = await getActiveWorkout();
    if (!active) {
      ctx.setBack('training');
      root.innerHTML = notice('Kein laufendes Training', 'Das Training wurde bereits beendet.');
      return;
    }
    present = new Set(active.exercises.map((e) => e.exerciseId));
    confirmLabel = (n) => (n ? `${n} ${n === 1 ? 'Übung' : 'Übungen'} hinzufügen` : 'Übungen antippen');
  } else if (mode === 'vorlage' && templateId) {
    const template = await getTemplate(templateId);
    backTarget = `training/vorlage/${encodeURIComponent(templateId)}`;
    if (!template) {
      ctx.setBack('training');
      root.innerHTML = notice('Vorlage nicht gefunden', 'Diese Vorlage gibt es nicht mehr.');
      return;
    }
    present = new Set(template.exercises.map((e) => e.exerciseId));
    confirmLabel = (n) => (n ? `${n} ${n === 1 ? 'Übung' : 'Übungen'} hinzufügen` : 'Übungen antippen');
  } else {
    ctx.navigate('training');
    return;
  }
  ctx.setBack(backTarget);

  const exercises = await listExercises();
  const known = new Set(exercises.map((e) => e.id));
  const selected = selectionFor(path);
  for (const id of selected) if (!known.has(id) || present.has(id)) selected.delete(id);

  root.innerHTML = `
    <div class="search">
      <span class="search__icon">${icons.search}</span>
      <input class="input input--search" type="search" placeholder="Übung oder Muskelgruppe suchen" aria-label="Übungen suchen"
        autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" data-ref="search">
    </div>

    ${MUSCLE_GROUPS.map((group) => {
      const items = exercises.filter((e) => e.group === group.id);
      if (items.length === 0) return '';
      return `
        <section class="group" data-group="${group.id}">
          <h2 class="group__title">${esc(group.label)}</h2>
          <div class="pick-list">${items.map((e) => pickRow(e, present.has(e.id))).join('')}</div>
        </section>`;
    }).join('')}

    <p class="empty" data-ref="empty" hidden>Keine Übung gefunden.</p>

    <a class="btn btn--secondary btn--block" href="#/uebungen/neu?zurueck=${encodeURIComponent(path)}">${icons.plus}<span>Eigene Übung erstellen</span></a>

    <div class="action-bar">
      <button type="button" class="btn btn--primary btn--block" data-action="confirm"></button>
    </div>`;

  const $confirm = root.querySelector('[data-action="confirm"]');

  const update = () => {
    const order = [...selected];
    for (const row of root.querySelectorAll('.pick[data-id]')) {
      const index = order.indexOf(row.dataset.id);
      const isSelected = index >= 0;
      row.setAttribute('aria-pressed', String(isSelected));
      row.querySelector('.pick__mark').textContent = isSelected ? String(index + 1) : '';
    }
    $confirm.textContent = confirmLabel(selected.size);
    $confirm.disabled = selected.size === 0;
  };
  update();

  root.querySelector('[data-ref="search"]').addEventListener('input', (event) => {
    const query = event.target.value;
    let anyVisible = false;
    for (const section of root.querySelectorAll('.group')) {
      let visible = 0;
      for (const row of section.querySelectorAll('.pick')) {
        const exercise = exercises.find((e) => e.id === row.dataset.id);
        const show = matchesSearch(exercise, query);
        row.hidden = !show;
        if (show) visible += 1;
      }
      section.hidden = visible === 0;
      anyVisible ||= visible > 0;
    }
    root.querySelector('[data-ref="empty"]').hidden = anyVisible;
  });

  root.addEventListener('click', async (event) => {
    const row = event.target.closest('.pick[data-id]');
    if (row && !row.disabled) {
      const id = row.dataset.id;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      update();
      return;
    }

    if (event.target.closest('[data-action="confirm"]') && selected.size > 0) {
      $confirm.disabled = true;
      const ids = [...selected];
      try {
        if (mode === 'neu') {
          await startWorkout({ exerciseIds: ids });
          await ctx.updateBadges();
        } else if (mode === 'aktiv') {
          await addExercisesToActive(ids);
        } else {
          await addExercisesToTemplate(templateId, ids);
        }
        selections.delete(path);
        ctx.navigate(backTarget);
      } catch (err) {
        console.error(err);
        showToast(`Das hat nicht geklappt: ${err.message}`, { duration: 5000 });
        $confirm.disabled = false;
      }
    }
  });
}

function pickRow(exercise, isPresent) {
  const sub = isPresent ? 'Schon dabei' : `${typeLabel(exercise.type)}${exercise.builtin ? '' : ' · Eigene'}`;
  return `
    <button type="button" class="pick" data-id="${esc(exercise.id)}" aria-pressed="false" ${isPresent ? 'disabled' : ''}
      aria-label="${esc(exercise.name)} (${esc(groupLabel(exercise.group))})">
      <span class="pick__text">
        <span class="pick__name">${esc(exercise.name)}</span>
        <span class="pick__sub">${esc(sub)}</span>
      </span>
      <span class="pick__mark" aria-hidden="true"></span>
    </button>`;
}

function notice(title, text) {
  return `
    <section class="card">
      <h2 class="card__title">${esc(title)}</h2>
      <p class="card__text">${esc(text)}</p>
      <a class="btn btn--primary btn--block" href="#/training">Zum Training</a>
    </section>`;
}
