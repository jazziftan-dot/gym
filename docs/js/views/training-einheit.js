// Gespeichertes Training: Zusammenfassung, Rekorde, Vorschläge, als Vorlage speichern, löschen
//   #/training/einheit/<id>        (direkt nach dem Beenden mit ?neu=1)
//   #/verlauf/training/<id>        (aus dem Verlauf, back = Rücksprung)

import { LOCALE } from '../config.js';
import { listExercises } from '../exercises.js';
import { formatDecimal, formatDuration, formatMetric, formatNumber, formatWeekdayDate } from '../format.js';
import { icons } from '../icons.js';
import { progressionSuggestion, recordsInWorkout } from '../stats.js';
import { esc, renderErrors, showToast, textField } from '../ui.js';
import {
  createTemplateFromWorkout,
  deleteWorkout,
  describeSet,
  getTemplate,
  getWorkout,
  listWorkouts,
  saveTemplate,
  templateExercisesFromWorkout,
} from '../workouts.js';

const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });

export async function renderWorkoutDetail(root, ctx, id, query, { back = 'training' } = {}) {
  const justFinished = query.get('neu') === '1';
  ctx.setBack(back);
  const workout = id ? await getWorkout(id) : null;
  if (!workout) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Training nicht gefunden</h2>
        <p class="card__text">Dieses Training gibt es nicht mehr.</p>
        <a class="btn btn--primary btn--block" href="#/${esc(back)}">Zurück</a>
      </section>`;
    return;
  }
  ctx.setTitle(justFinished ? 'Gut gemacht!' : workout.name);
  const [template, allWorkouts, exercises] = await Promise.all([
    workout.templateId ? getTemplate(workout.templateId) : null,
    listWorkouts(),
    listExercises(),
  ]);
  const records = recordsInWorkout(workout, allWorkouts);
  const exercisesById = new Map(exercises.map((e) => [e.id, e]));
  const suggestions = justFinished
    ? workout.exercises
        .map((entry) => ({ entry, suggestion: progressionSuggestion({ ...exercisesById.get(entry.exerciseId), type: entry.type }, entry.sets) }))
        .filter((s) => s.suggestion)
    : [];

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

    ${records.length ? recordsCard(records) : ''}
    ${suggestions.length ? suggestionsCard(suggestions) : ''}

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
      ctx.navigate(back);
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
      <a class="done-list__name" href="#/verlauf/uebung/${encodeURIComponent(entry.exerciseId)}">${esc(entry.name)}${icons.chevronRight}</a>
      <ol class="done-list__sets">${lines.join('')}</ol>
    </div>`;
}

function recordsCard(records) {
  // Pro Übung ein Eintrag, darunter alle Rekordarten
  const byExercise = new Map();
  for (const r of records) {
    if (!byExercise.has(r.exerciseId)) byExercise.set(r.exerciseId, { name: r.name, items: [] });
    byExercise.get(r.exerciseId).items.push(r);
  }
  return `
    <section class="card card--highlight">
      <h2 class="card__title card__title--icon">${icons.trophy}<span>${records.length === 1 ? 'Neuer Rekord' : `${records.length} neue Rekorde`}</span></h2>
      <ul class="record-list">
        ${[...byExercise.values()]
          .map(
            ({ name, items }) => `
          <li>
            <span class="record-list__name">${esc(name)}</span>
            ${items
              .map(
                (r) =>
                  `<span class="record-list__value">${esc(r.kind.label)}: <strong>${formatMetric(r.value, r.kind.unit)}</strong>${r.previous > 0 ? ` (bisher ${formatMetric(r.previous, r.kind.unit)})` : ''}</span>`,
              )
              .join('')}
          </li>`,
          )
          .join('')}
      </ul>
    </section>`;
}

function suggestionsCard(items) {
  return `
    <section class="card">
      <h2 class="card__title card__title--icon">${icons.trendUp}<span>Nächstes Mal mehr Gewicht</span></h2>
      <p class="card__text">Hier hast du in allen Sätzen dein Wiederholungsziel geschafft. Beim nächsten Training schlägt die App vor:</p>
      <ul class="record-list">
        ${items
          .map(
            ({ entry, suggestion }) => `
          <li>
            <span class="record-list__name">${esc(entry.name)}</span>
            <span class="record-list__value">${formatDecimal(suggestion.fromKg)} kg → <strong>${formatDecimal(suggestion.weightKg)} kg</strong> (Ziel ${suggestion.repTarget} Wdh. geschafft)</span>
          </li>`,
          )
          .join('')}
      </ul>
    </section>`;
}
