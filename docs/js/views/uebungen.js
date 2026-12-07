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
import { guideToForm } from '../guides.js';
import { icons } from '../icons.js';
import { GROUP_DEFAULT_MUSCLES, MUSCLES, musclesOf } from '../muscles.js';
import { incrementOf, repTargetOf } from '../stats.js';
import { choiceGroup, esc, numberField, renderErrors, safePath, showToast, textAreaField, textField } from '../ui.js';
import { openGuide } from './anleitung.js';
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

    <p class="hint">${exercises.length} Übungen, davon ${ownCount} eigene. Tippe auf ${icons.info.replace('<svg', '<svg class="hint__icon"')} für die Anleitung, auf den Namen zum Bearbeiten oder Löschen.</p>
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

  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-guide]');
    if (!button) return;
    const exercise = exercises.find((e) => e.id === button.dataset.guide);
    if (exercise) openGuide(exercise, { editHref: `#/uebungen/${encodeURIComponent(exercise.id)}` });
  });

  root.querySelector('[data-action="restore"]')?.addEventListener('click', async () => {
    const count = await restoreHiddenBuiltins();
    showToast(`${count} ${count === 1 ? 'Übung' : 'Übungen'} wiederhergestellt.`);
    ctx.refresh();
  });
}

function libraryRow(exercise) {
  return `
    <div class="lib-row" data-id="${esc(exercise.id)}">
      <a class="link-row" href="#/uebungen/${encodeURIComponent(exercise.id)}">
        <span class="link-row__main">
          <span class="link-row__title">${esc(exercise.name)}</span>
          <span class="link-row__sub">${esc(typeLabel(exercise.type))}${exercise.builtin ? '' : ' · <span class="tag">Eigene</span>'}</span>
        </span>
      </a>
      <button type="button" class="icon-btn lib-row__info" data-guide="${esc(exercise.id)}" aria-label="Anleitung: ${esc(exercise.name)}">${icons.info}</button>
    </div>`;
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
      ${musclesCard(musclesOf(exercise ?? { group: 'brust' }))}
      ${
        exercise?.builtin
          ? `<section class="card">
               <h2 class="card__title">Anleitung</h2>
               <p class="card__text">Beschreibung, Ausführung, Technik-Hinweise und häufige Fehler dieser Standardübung.</p>
               <button type="button" class="btn btn--secondary btn--block" data-action="guide">${icons.info}<span>Anleitung ansehen</span></button>
             </section>`
          : guideCard(exercise?.guide)
      }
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
  // Muskeln: neue Übung übernimmt die Auswahl der Muskelgruppe, bis man selbst etwas ändert
  let musclesTouched = Boolean(exercise);
  const setMuscles = ({ primary, secondary }) => {
    for (const box of form.querySelectorAll('input[name="primary"], input[name="secondary"]')) {
      box.checked = (box.name === 'primary' ? primary : secondary).includes(box.value);
    }
  };
  if (!exercise) setMuscles({ primary: [], secondary: [] });
  form.addEventListener('change', (event) => {
    const { name, value, checked } = event.target;
    if (name === 'type') updateProgression();
    if (name === 'group' && !musclesTouched) setMuscles(GROUP_DEFAULT_MUSCLES[value] ?? { primary: [], secondary: [] });
    if (name === 'primary' || name === 'secondary') {
      musclesTouched = true;
      // Ein Muskel ist entweder Haupt- oder Hilfsmuskel
      if (checked) {
        const other = form.querySelector(`input[name="${name === 'primary' ? 'secondary' : 'primary'}"][value="${value}"]`);
        if (other) other.checked = false;
      }
    }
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
      muscles: { primary: data.getAll('primary'), secondary: data.getAll('secondary') },
      guide: exercise?.builtin
        ? null
        : { description: data.get('description'), steps: data.get('steps'), tips: data.get('tips'), mistakes: data.get('mistakes') },
    });
    renderErrors(form, errors);
    if (!input) {
      const invalid = form.querySelector('.field--invalid');
      invalid?.scrollIntoView({ block: 'center' });
      invalid?.querySelector('input:not([type="checkbox"]), textarea')?.focus();
      return;
    }
    // Leere eigene Anleitung = keine Anleitung
    const saved = await saveExercise({ id: exercise?.id, ...input, guide: input.guide ?? null });
    showToast(exercise ? 'Übung gespeichert.' : `«${saved.name}» hinzugefügt.`);
    if (!exercise) preselectExercise(back, saved.id);
    ctx.navigate(back);
  });

  form.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'cancel') ctx.navigate(back);
    if (action === 'guide') openGuide(exercise);
    if (action === 'delete') {
      if (!window.confirm(`«${exercise.name}» löschen? Bisherige Trainings mit dieser Übung bleiben erhalten.`)) return;
      await deleteExercise(exercise.id);
      showToast('Übung gelöscht.');
      ctx.navigate('uebungen');
    }
  });
}

/** Haupt- und Hilfsmuskeln als Auswahl-Chips */
function musclesCard(muscles) {
  const picks = (name, selected) =>
    MUSCLES.map(
      (m) => `
      <label class="pick-chip">
        <input class="visually-hidden" type="checkbox" name="${name}" value="${m.id}" ${selected.includes(m.id) ? 'checked' : ''}>
        <span>${esc(m.label)}</span>
      </label>`,
    ).join('');
  return `
    <section class="card" data-field="muscles">
      <h2 class="card__title">Muskeln</h2>
      <p class="card__text">Für die Anleitung und die Muskel-Heatmap: Ein Satz zählt bei Hauptmuskeln ganz, bei Hilfsmuskeln halb.</p>
      <fieldset class="muscle-pick">
        <legend class="field__label">Hauptmuskeln</legend>
        <div class="pick-chips pick-chips--primary">${picks('primary', muscles.primary)}</div>
      </fieldset>
      <fieldset class="muscle-pick">
        <legend class="field__label">Hilfsmuskeln</legend>
        <div class="pick-chips pick-chips--secondary">${picks('secondary', muscles.secondary)}</div>
      </fieldset>
      <p class="field__error" hidden></p>
    </section>`;
}

/** Eigene Anleitung: Texte, Listen mit einer Zeile pro Eintrag */
function guideCard(guide) {
  const form = guideToForm(guide);
  return `
    <section class="card" data-field="guide">
      <h2 class="card__title">Anleitung</h2>
      <p class="card__text">Optional. Erscheint im Training über ${icons.info.replace('<svg', '<svg class="hint__icon"')}. Bei den Listen eine Zeile pro Schritt bzw. Hinweis.</p>
      ${textAreaField({ name: 'description', label: 'Kurze Beschreibung', value: form.description, rows: 3, placeholder: 'Worum geht es bei der Übung?' })}
      ${textAreaField({ name: 'steps', label: 'Ausführung Schritt für Schritt', value: form.steps, rows: 5, placeholder: 'Ausgangsposition einnehmen\nGewicht kontrolliert …' })}
      ${textAreaField({ name: 'tips', label: 'Technik-Hinweise', value: form.tips, rows: 4 })}
      ${textAreaField({ name: 'mistakes', label: 'Häufige Fehler', value: form.mistakes, rows: 3 })}
      <p class="field__error" hidden></p>
    </section>`;
}
