// Vorlage bearbeiten: Name, Übungen und Satzanzahl. Jede Änderung wird sofort gespeichert.
//   #/training/vorlage/<id>

import { groupLabel, listExercises } from '../exercises.js';
import { icons } from '../icons.js';
import { esc, renderErrors, showToast, textField } from '../ui.js';
import { deleteTemplate, getActiveWorkout, getTemplate, saveTemplate, startWorkout } from '../workouts.js';
import { openPicker } from './training-auswahl.js';

const MAX_SETS = 10;

export async function renderTemplateEditor(root, ctx, id) {
  ctx.setBack('training');
  const [template, exercises] = await Promise.all([id ? getTemplate(id) : null, listExercises()]);
  if (!template) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Vorlage nicht gefunden</h2>
        <p class="card__text">Diese Vorlage gibt es nicht mehr.</p>
        <a class="btn btn--primary btn--block" href="#/training">Zur Übersicht</a>
      </section>`;
    return;
  }
  ctx.setTitle('Vorlage');
  const byId = new Map(exercises.map((e) => [e.id, e]));

  root.innerHTML = `
    <section class="card">
      <form novalidate data-ref="name-form">
        ${textField({ name: 'name', label: 'Name', value: template.name, maxlength: 40 })}
      </form>
    </section>

    <section class="card">
      <h2 class="card__title">Übungen</h2>
      <div class="stack" data-ref="list"></div>
      <button type="button" class="btn btn--secondary btn--block card__action" data-action="add">${icons.plus}<span>Übung hinzufügen</span></button>
    </section>

    <button type="button" class="btn btn--primary btn--block btn--xl" data-action="start">${icons.play}<span>Training starten</span></button>
    <button type="button" class="btn btn--ghost btn--danger btn--block" data-action="delete">${icons.trash}<span>Vorlage löschen</span></button>`;

  const $list = root.querySelector('[data-ref="list"]');
  const $form = root.querySelector('[data-ref="name-form"]');
  const $name = $form.querySelector('input[name="name"]');

  const save = async () => {
    try {
      Object.assign(template, await saveTemplate(template));
    } catch (err) {
      console.error(err);
      showToast(`Speichern fehlgeschlagen: ${err.message}`, { duration: 5000 });
    }
  };

  const renderList = () => {
    $list.innerHTML = template.exercises.length
      ? template.exercises.map((entry, i) => templateRow(entry, i, byId.get(entry.exerciseId))).join('')
      : '<p class="card__text">Noch keine Übungen in dieser Vorlage.</p>';
    root.querySelector('[data-action="start"]').disabled = !template.exercises.some((e) => byId.has(e.exerciseId));
  };
  renderList();

  // Name: beim Verlassen des Feldes bzw. mit «Fertig» speichern
  const saveName = async () => {
    const name = String($name.value).trim().replace(/\s+/g, ' ');
    renderErrors($form, name ? {} : { name: 'Bitte einen Namen eingeben.' });
    if (!name || name === template.name) return;
    template.name = name;
    await save();
    showToast('Name gespeichert.');
  };
  $name.addEventListener('change', saveName);
  $form.addEventListener('submit', (event) => {
    event.preventDefault();
    $name.blur();
  });

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    const index = Number(button.closest('[data-index]')?.dataset.index);

    if (action === 'sets-minus' || action === 'sets-plus') {
      const entry = template.exercises[index];
      entry.sets = Math.min(MAX_SETS, Math.max(1, entry.sets + (action === 'sets-plus' ? 1 : -1)));
      renderList();
      await save();
    }

    if (action === 'move-up' && index > 0) {
      const [entry] = template.exercises.splice(index, 1);
      template.exercises.splice(index - 1, 0, entry);
      renderList();
      await save();
    }

    if (action === 'remove') {
      template.exercises.splice(index, 1);
      renderList();
      await save();
    }

    if (action === 'add') openPicker(ctx, `vorlage/${encodeURIComponent(template.id)}`);

    if (action === 'start') {
      if (await getActiveWorkout()) {
        showToast('Es läuft bereits ein Training.', { actionLabel: 'Anzeigen', onAction: () => ctx.navigate('training') });
        return;
      }
      button.disabled = true;
      await startWorkout({ template });
      await ctx.updateBadges();
      ctx.navigate('training');
    }

    if (action === 'delete') {
      if (!window.confirm(`Vorlage «${template.name}» löschen? Deine gespeicherten Trainings bleiben erhalten.`)) return;
      await deleteTemplate(template.id);
      showToast('Vorlage gelöscht.');
      ctx.navigate('training');
    }
  });
}

function templateRow(entry, index, exercise) {
  const name = exercise ? exercise.name : 'Gelöschte Übung';
  const sub = exercise ? groupLabel(exercise.group) : 'Wird beim Start übersprungen';
  return `
    <div class="tpl-row ${exercise ? '' : 'tpl-row--missing'}" data-index="${index}">
      <div class="tpl-row__head">
        <div class="tpl-row__text">
          <p class="tpl-row__name">${esc(name)}</p>
          <p class="tpl-row__sub">${esc(sub)}</p>
        </div>
        ${index > 0 ? `<button type="button" class="icon-btn" data-action="move-up" aria-label="${esc(name)} nach oben">${icons.chevronUp}</button>` : ''}
        <button type="button" class="icon-btn" data-action="remove" aria-label="${esc(name)} entfernen">${icons.trash}</button>
      </div>
      <div class="stepper" role="group" aria-label="Sätze für ${esc(name)}">
        <button type="button" class="stepper__btn" data-action="sets-minus" aria-label="Ein Satz weniger" ${entry.sets <= 1 ? 'disabled' : ''}>${icons.minus}</button>
        <span class="stepper__value"><strong>${entry.sets}</strong> ${entry.sets === 1 ? 'Satz' : 'Sätze'}</span>
        <button type="button" class="stepper__btn" data-action="sets-plus" aria-label="Ein Satz mehr" ${entry.sets >= MAX_SETS ? 'disabled' : ''}>${icons.plus}</button>
      </div>
    </div>`;
}
