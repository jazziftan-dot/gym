// Tab «Training»: Übersicht bzw. laufendes Training, dazu die Unterseiten
//   #/training                      Übersicht oder laufendes Training
//   #/training/auswahl/neu          Übungen wählen → neues Training
//   #/training/auswahl/aktiv        Übungen zum laufenden Training hinzufügen
//   #/training/auswahl/vorlage/<id> Übungen zu einer Vorlage hinzufügen
//   #/training/einheit/<id>         gespeichertes Training (nach dem Beenden: ?neu=1)
//   #/training/vorlage/<id>         Vorlage bearbeiten

import { listExercises, MUSCLE_GROUPS } from '../exercises.js';
import { formatDuration, formatNumber, formatWeekdayDate } from '../format.js';
import { icons } from '../icons.js';
import { esc, showToast } from '../ui.js';
import { getActiveWorkout, getTemplate, latestWorkout, listTemplates, startWorkout } from '../workouts.js';
import { renderActive } from './training-aktiv.js';
import { openPicker, renderPicker } from './training-auswahl.js';
import { renderWorkoutDetail } from './training-einheit.js';
import { renderTemplateEditor } from './training-vorlage.js';

export async function render(root, ctx, { params, query }) {
  const [sub, ...rest] = params;
  if (sub === 'auswahl') return renderPicker(root, ctx, rest);
  if (sub === 'einheit') return renderWorkoutDetail(root, ctx, rest[0], query);
  if (sub === 'vorlage') return renderTemplateEditor(root, ctx, rest[0]);

  const active = await getActiveWorkout();
  return active ? renderActive(root, ctx, active) : renderOverview(root, ctx);
}

async function renderOverview(root, ctx) {
  const [templates, last, exercises] = await Promise.all([listTemplates(), latestWorkout(), listExercises()]);
  const names = new Map(exercises.map((e) => [e.id, e.name]));

  root.innerHTML = `
    <button type="button" class="btn btn--primary btn--block btn--xl" data-action="start">${icons.play}<span>Training starten</span></button>

    <section class="card">
      <h2 class="card__title">Vorlagen</h2>
      ${
        templates.length
          ? `<div class="list">${templates.map((t) => templateItem(t, names)).join('')}</div>`
          : '<p class="card__text">Noch keine Vorlagen. Nach dem Training kannst du es als Vorlage speichern, z. B. «Oberkörper Zug», und später direkt starten.</p>'
      }
    </section>

    ${last ? lastWorkoutCard(last) : ''}

    <section class="card">
      <h2 class="card__title">Übungen</h2>
      <p class="card__text">${exercises.length} Übungen in ${MUSCLE_GROUPS.length} Muskelgruppen. Eigene hinzufügen, bearbeiten oder löschen.</p>
      <a class="btn btn--secondary btn--block" href="#/uebungen">Übungen verwalten</a>
    </section>`;

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;

    if (action === 'start') openPicker(ctx, 'neu');
    if (action === 'edit-template') ctx.navigate(`training/vorlage/${encodeURIComponent(id)}`);
    if (action === 'start-template') {
      button.disabled = true;
      try {
        const template = await getTemplate(id);
        const workout = await startWorkout({ template });
        if (workout.exercises.length === 0) showToast('Die Übungen dieser Vorlage gibt es nicht mehr.');
        await ctx.updateBadges();
        ctx.navigate('training');
      } catch (err) {
        console.error(err);
        showToast(`Training konnte nicht gestartet werden: ${err.message}`, { duration: 5000 });
        button.disabled = false;
      }
    }
  });
}

function templateItem(template, names) {
  const exerciseNames = template.exercises.map((e) => names.get(e.exerciseId)).filter(Boolean);
  const summary = exerciseNames.length
    ? `${exerciseNames.length} ${exerciseNames.length === 1 ? 'Übung' : 'Übungen'}: ${exerciseNames.join(', ')}`
    : 'Keine Übungen';
  return `
    <div class="list-item">
      <p class="list-item__title">${esc(template.name)}</p>
      <p class="list-item__sub">${esc(summary)}</p>
      <div class="button-row">
        <button type="button" class="btn btn--primary" data-action="start-template" data-id="${esc(template.id)}">${icons.play}<span>Starten</span></button>
        <button type="button" class="btn btn--secondary" data-action="edit-template" data-id="${esc(template.id)}">${icons.edit}<span>Bearbeiten</span></button>
      </div>
    </div>`;
}

function lastWorkoutCard(workout) {
  return `
    <section class="card">
      <h2 class="card__title">Letztes Training</h2>
      <a class="link-row" href="#/training/einheit/${encodeURIComponent(workout.id)}">
        <span class="link-row__main">
          <span class="link-row__title">${esc(workout.name)}</span>
          <span class="link-row__sub">${formatWeekdayDate(workout.startedAt)} · ${formatDuration(workout.durationSec)} · ${formatNumber(workout.totals.volumeKg)} kg</span>
        </span>
        ${icons.chevronRight}
      </a>
    </section>`;
}
