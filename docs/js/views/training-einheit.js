// Gespeichertes Training: Zusammenfassung, als Vorlage speichern, löschen
//   #/training/einheit/<id>        (direkt nach dem Beenden mit ?neu=1)

import { LOCALE } from '../config.js';
import { formatDuration, formatNumber, formatWeekdayDate } from '../format.js';
import { icons } from '../icons.js';
import { esc, renderErrors, showToast, textField } from '../ui.js';
import {
  createTemplateFromWorkout,
  deleteWorkout,
  describeSet,
  getTemplate,
  getWorkout,
  saveTemplate,
  templateExercisesFromWorkout,
} from '../workouts.js';

const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });

export async function renderWorkoutDetail(root, ctx, id, query) {
  const justFinished = query.get('neu') === '1';
  ctx.setBack('training');
  const workout = id ? await getWorkout(id) : null;
  if (!workout) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Training nicht gefunden</h2>
        <p class="card__text">Dieses Training gibt es nicht mehr.</p>
        <a class="btn btn--primary btn--block" href="#/training">Zur Übersicht</a>
      </section>`;
    return;
  }
  ctx.setTitle(justFinished ? 'Gut gemacht!' : workout.name);
  const template = workout.templateId ? await getTemplate(workout.templateId) : null;

  root.innerHTML = `
    ${justFinished ? `<section class="banner banner--info" role="status"><div class="banner__body"><span class="banner__icon">${icons.check}</span><div><p class="banner__title">Training gespeichert</p><p class="banner__text">Beim nächsten Mal sind deine Werte von heute schon eingetragen.</p></div></div></section>` : ''}

    <section class="card">
      <h2 class="card__title">${esc(workout.name)}</h2>
      <p class="card__text">${formatWeekdayDate(workout.startedAt)} · ${timeFormat.format(workout.startedAt)}–${timeFormat.format(workout.endedAt)}</p>
      <div class="summary">
        <div class="summary__item"><span class="summary__value">${formatDuration(workout.durationSec)}</span><span class="summary__label">Dauer</span></div>
        <div class="summary__item"><span class="summary__value">${formatNumber(workout.totals.volumeKg)} kg</span><span class="summary__label">Volumen</span></div>
        <div class="summary__item"><span class="summary__value">${workout.totals.sets}</span><span class="summary__label">Sätze</span></div>
        <div class="summary__item"><span class="summary__value">${workout.totals.reps}</span><span class="summary__label">Wiederholungen</span></div>
      </div>
    </section>

    <section class="card">
      <h2 class="card__title">Übungen</h2>
      <div class="done-list">${workout.exercises.map(exerciseSummary).join('')}</div>
    </section>

    <section class="card" data-ref="template-card">
      ${templateSection(workout, template)}
    </section>

    ${justFinished ? '<a class="btn btn--primary btn--block" href="#/training">Fertig</a>' : ''}
    <button type="button" class="btn btn--ghost btn--danger btn--block" data-action="delete">${icons.trash}<span>Training löschen</span></button>`;

  root.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const name = String(new FormData(form).get('templateName') ?? '').trim().replace(/\s+/g, ' ');
    const errors = name ? {} : { templateName: 'Bitte einen Namen eingeben, z. B. «Oberkörper Zug».' };
    renderErrors(form, errors);
    if (!name) {
      form.querySelector('input')?.focus();
      return;
    }
    const saved = await createTemplateFromWorkout(workout, name);
    showToast(`Vorlage «${saved.name}» gespeichert.`);
    root.querySelector('[data-ref="template-card"]').innerHTML = savedText(saved.name);
  });

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    if (button.dataset.action === 'update-template' && template) {
      await saveTemplate({ ...template, exercises: templateExercisesFromWorkout(workout) });
      showToast(`Vorlage «${template.name}» aktualisiert.`);
      root.querySelector('[data-ref="template-card"]').innerHTML = savedText(template.name);
    }

    if (button.dataset.action === 'delete') {
      if (!window.confirm('Dieses Training löschen? Das kann nicht rückgängig gemacht werden.')) return;
      await deleteWorkout(workout.id);
      showToast('Training gelöscht.');
      ctx.navigate('training');
    }
  });
}

function templateSection(workout, template) {
  const sameAsTemplate =
    template && JSON.stringify(template.exercises) === JSON.stringify(templateExercisesFromWorkout(workout));
  return `
    <h2 class="card__title">Als Vorlage speichern</h2>
    ${
      template
        ? sameAsTemplate
          ? `<p class="card__text">Gestartet mit der Vorlage «${esc(template.name)}».</p>`
          : `<p class="card__text">Gestartet mit der Vorlage «${esc(template.name)}». Übungen oder Satzanzahl haben sich geändert.</p>
             <button type="button" class="btn btn--secondary btn--block" data-action="update-template">Vorlage «${esc(template.name)}» aktualisieren</button>`
        : '<p class="card__text">Speichere die Übungen und die Satzanzahl, um sie später mit einem Tipp wieder zu starten.</p>'
    }
    <form novalidate class="template-form">
      ${textField({ name: 'templateName', label: template ? 'Oder als neue Vorlage' : 'Name der Vorlage', placeholder: 'z. B. Oberkörper Zug', maxlength: 40 })}
      <button type="submit" class="btn btn--secondary btn--block">${icons.plus}<span>Als Vorlage speichern</span></button>
    </form>`;
}

function savedText(name) {
  return `
    <h2 class="card__title">Vorlage gespeichert</h2>
    <p class="card__text">«${esc(name)}» findest du unter Training → Vorlagen.</p>`;
}

function exerciseSummary(entry) {
  const lines = entry.sets.map((set, i) => `<li><span class="done-list__no">${i + 1}</span>${esc(describeSet(entry.type, set))}</li>`);
  return `
    <div class="done-list__item">
      <p class="done-list__name">${esc(entry.name)}</p>
      <ol class="done-list__sets">${lines.join('')}</ol>
    </div>`;
}
