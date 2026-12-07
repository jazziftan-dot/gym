// Anleitung einer Übung im Bottom Sheet: Muskeln, Beschreibung, Ausführung, Technik, häufige Fehler.
// Wird im laufenden Training (Info-Symbol) und in der Übungsbibliothek geöffnet.

import { getExercise } from '../exercises.js';
import { guideFor, isEmptyGuide } from '../guides.js';
import { icons } from '../icons.js';
import { muscleLabel, musclesOf } from '../muscles.js';
import { openSheet } from '../sheet.js';
import { esc } from '../ui.js';

/**
 * Anleitung öffnen. exercise: Übung oder Eintrag eines Trainings ({ exerciseId | id, name, group }).
 * editHref: Link zum Bearbeiten (eigene Übung ohne Anleitung → «Anleitung eintragen»)
 */
export async function openGuide(exercise, { editHref = null } = {}) {
  const id = exercise.exerciseId ?? exercise.id;
  const sheet = openSheet({ title: exercise.name, body: '<p class="guide__loading">Anleitung wird geladen …</p>' });
  const full = (await getExercise(id)) ?? { ...exercise, id };
  let guide = null;
  let error = null;
  try {
    guide = await guideFor(full);
  } catch (err) {
    error = err.message;
  }
  sheet.body.innerHTML = guideHtml({ exercise: full, guide, error, editHref });
  sheet.body.dataset.exercise = id;
  return sheet;
}

export function guideHtml({ exercise, guide, error = null, editHref = null }) {
  const muscles = musclesOf(exercise);
  const chips = (ids, kind) => ids.map((m) => `<li class="muscle-chip muscle-chip--${kind}">${esc(muscleLabel(m))}</li>`).join('');
  const musclesBlock = `
    <div class="guide__muscles">
      <div class="guide__muscle-row">
        <h3 class="guide__label">Hauptmuskeln</h3>
        <ul class="muscle-chips">${chips(muscles.primary, 'primary') || '<li class="muscle-chip">–</li>'}</ul>
      </div>
      ${
        muscles.secondary.length
          ? `<div class="guide__muscle-row">
               <h3 class="guide__label">Hilfsmuskeln</h3>
               <ul class="muscle-chips">${chips(muscles.secondary, 'secondary')}</ul>
             </div>`
          : ''
      }
    </div>`;

  if (isEmptyGuide(guide)) {
    const own = exercise.id?.startsWith('u_');
    return `
      ${musclesBlock}
      <div class="guide__empty">
        <p>${esc(error ?? (own ? 'Für diese eigene Übung hast du noch keine Anleitung eingetragen.' : 'Für diese Übung gibt es noch keine Anleitung.'))}</p>
        ${editHref && own ? `<a class="btn btn--secondary btn--block" href="${esc(editHref)}">${icons.edit}<span>Anleitung eintragen</span></a>` : ''}
      </div>`;
  }

  const list = (items, kind) =>
    `<ul class="guide__list guide__list--${kind}">${items
      .map((item) => `<li>${kind === 'tips' ? icons.check : icons.x}<span>${esc(item)}</span></li>`)
      .join('')}</ul>`;

  return `
    ${musclesBlock}
    ${guide.description ? `<p class="guide__desc">${esc(guide.description)}</p>` : ''}
    ${
      guide.steps.length
        ? `<section class="guide__section">
             <h3 class="guide__heading">Ausführung</h3>
             <ol class="steps">${guide.steps
               .map((step, i) => `<li class="step"><span class="step__num" aria-hidden="true">${i + 1}</span><p class="step__text">${esc(step)}</p></li>`)
               .join('')}</ol>
           </section>`
        : ''
    }
    ${guide.tips.length ? `<section class="guide__section"><h3 class="guide__heading">Technik-Hinweise</h3>${list(guide.tips, 'tips')}</section>` : ''}
    ${guide.mistakes.length ? `<section class="guide__section"><h3 class="guide__heading">Häufige Fehler</h3>${list(guide.mistakes, 'mistakes')}</section>` : ''}
    ${editHref && exercise.id?.startsWith('u_') ? `<a class="btn btn--ghost btn--block guide__edit" href="${esc(editHref)}">${icons.edit}<span>Anleitung bearbeiten</span></a>` : ''}`;
}
