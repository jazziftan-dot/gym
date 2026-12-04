// Übungsbibliothek: alle Übungen, eigene hinzufügen, bearbeiten und löschen
//   #/uebungen                       Liste
//   #/uebungen/neu?zurueck=<pfad>    neue Übung (zurueck: danach dorthin, z. B. zur Auswahl)
//   #/uebungen/<id>                  Übung bearbeiten

import {
  deleteExercise,
  EXERCISE_TYPES,
  getExercise,
  hiddenBuiltinIds,
  INCREMENT_OPTIONS,
  listExercises,
  matchesSearch,
  MUSCLE_GROUPS,
  restoreHiddenBuiltins,
  saveExercise,
  typeLabel,
  validateExerciseInput,
} from '../exercises.js';
import { icons } from '../icons.js';
import { incrementOf, repTargetOf } from '../stats.js';
import { choiceGroup, esc, numberField, renderErrors, safePath, showToast, textField } from '../ui.js';
import { preselectExercise } from './training-auswahl.js';

export async function render(root, ctx, { params, query }) {
  const [id] = params;
  if (id) return renderForm(root, ctx, id === 'neu' ? null : id, query.get('zurueck'));
  return renderLibrary(root, ctx);
}

async function renderLibrary(root, ctx) {
  ctx.setBack('training');
  const [exercises, hidden] = await Promise.all([listExercises(), hiddenBuiltinIds()]);
  const ownCount = exercises.filter((e) => !e.builtin).length;

  root.innerHTML = `
    <a class="btn btn--primary btn--block" href="#/uebungen/neu">${icons.plus}<span>Eigene Übung</span></a>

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
          <h2 class="group__title">${esc(group.label)} <span class="group__count">${items.length}</span></h2>
          <div class="link-list">${items.map(libraryRow).join('')}</div>
        </section>`;
    }).join('')}

    <p class="empty" data-ref="empty" hidden>Keine Übung gefunden.</p>

    <p class="hint">${exercises.length} Übungen, davon ${ownCount} eigene. Tippe auf eine Übung, um sie zu bearbeiten oder zu löschen.</p>
    ${
      hidden.length
        ? `<button type="button" class="btn btn--secondary btn--block" data-action="restore">${hidden.length} gelöschte ${hidden.length === 1 ? 'Standardübung' : 'Standardübungen'} wiederherstellen</button>`
        : ''
    }`;

  root.querySelector('[data-ref="search"]').addEventListener('input', (event) => {
    let anyVisible = false;
    for (const section of root.querySelectorAll('.group')) {
      let visible = 0;
      for (const row of section.querySelectorAll('[data-id]')) {
        const show = matchesSearch(exercises.find((e) => e.id === row.dataset.id), event.target.value);
        row.hidden = !show;
        if (show) visible += 1;
      }
      section.hidden = visible === 0;
      anyVisible ||= visible > 0;
    }
    root.querySelector('[data-ref="empty"]').hidden = anyVisible;
  });

  root.querySelector('[data-action="restore"]')?.addEventListener('click', async () => {
    const count = await restoreHiddenBuiltins();
    showToast(`${count} ${count === 1 ? 'Übung' : 'Übungen'} wiederhergestellt.`);
    ctx.refresh();
  });
}

function libraryRow(exercise) {
  return `
    <a class="link-row" href="#/uebungen/${encodeURIComponent(exercise.id)}" data-id="${esc(exercise.id)}">
      <span class="link-row__main">
        <span class="link-row__title">${esc(exercise.name)}</span>
        <span class="link-row__sub">${esc(typeLabel(exercise.type))}${exercise.builtin ? '' : ' · <span class="tag">Eigene</span>'}</span>
      </span>
      ${icons.chevronRight}
    </a>`;
}

async function renderForm(root, ctx, id, returnPath) {
  // Nur App-interne Rücksprünge zulassen
  const back = safePath(returnPath, 'uebungen');
  ctx.setBack(back);

  const exercise = id ? await getExercise(id) : null;
  if (id && !exercise) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Übung nicht gefunden</h2>
        <p class="card__text">Diese Übung gibt es nicht mehr.</p>
        <a class="btn btn--primary btn--block" href="#/uebungen">Zu den Übungen</a>
      </section>`;
    return;
  }
  ctx.setTitle(exercise ? 'Übung bearbeiten' : 'Neue Übung');

  root.innerHTML = `
    <form class="page" novalidate data-ref="form">
      <section class="card">
        ${textField({ name: 'name', label: 'Name', value: exercise?.name ?? '', placeholder: 'z. B. Rudern am Kabel (eng)', maxlength: 60 })}
        ${choiceGroup({ name: 'group', legend: 'Muskelgruppe', options: MUSCLE_GROUPS, value: exercise?.group, columns: 2 })}
        ${choiceGroup({ name: 'type', legend: 'Erfassung', options: EXERCISE_TYPES, value: exercise?.type ?? 'gewicht' })}
        ${exercise?.builtin ? '<p class="hint">Standardübung. Bisherige Trainings behalten den alten Namen.</p>' : ''}
      </section>
      <section class="card" data-ref="progression">
        <h2 class="card__title">Steigerung</h2>
        <p class="card__text">Schaffst du mit deinem Arbeitsgewicht in allen Sätzen das Wiederholungsziel, schlägt die App beim nächsten Mal mehr Gewicht vor.</p>
        ${numberField({ name: 'repTarget', label: 'Wiederholungsziel pro Satz', unit: 'Wdh.', value: String(repTargetOf(exercise ?? {})), inputmode: 'numeric' })}
        ${choiceGroup({ name: 'increment', legend: 'Dann mehr Gewicht', options: INCREMENT_OPTIONS, value: String(incrementOf(exercise ?? {})), columns: 2 })}
      </section>
      <button type="submit" class="btn btn--primary btn--block">${icons.check}<span>Speichern</span></button>
      <button type="button" class="btn btn--secondary btn--block" data-action="cancel">Abbrechen</button>
      ${exercise ? `<button type="button" class="btn btn--ghost btn--danger btn--block" data-action="delete">${icons.trash}<span>Übung löschen</span></button>` : ''}
    </form>`;

  const form = root.querySelector('[data-ref="form"]');
  // Steigerung gibt es nur bei Übungen mit Gewicht
  const $progression = form.querySelector('[data-ref="progression"]');
  const updateProgression = () => {
    $progression.hidden = new FormData(form).get('type') !== 'gewicht';
  };
  updateProgression();
  form.addEventListener('change', (event) => {
    if (event.target.name === 'type') updateProgression();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const { exercise: input, errors } = validateExerciseInput({
      name: data.get('name'),
      group: data.get('group'),
      type: data.get('type'),
      repTarget: data.get('repTarget'),
      increment: data.get('increment'),
    });
    renderErrors(form, errors);
    if (!input) {
      form.querySelector('.field--invalid input')?.focus();
      return;
    }
    const saved = await saveExercise({ id: exercise?.id, ...input });
    showToast(exercise ? 'Übung gespeichert.' : `«${saved.name}» hinzugefügt.`);
    if (!exercise) preselectExercise(back, saved.id);
    ctx.navigate(back);
  });

  form.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'cancel') ctx.navigate(back);
    if (action === 'delete') {
      if (!window.confirm(`«${exercise.name}» löschen? Bisherige Trainings mit dieser Übung bleiben erhalten.`)) return;
      await deleteExercise(exercise.id);
      showToast('Übung gelöscht.');
      ctx.navigate('uebungen');
    }
  });
}
