// Erfolge: alle Badges nach Kategorien – freigeschaltet (mit Datum) oder gesperrt (grau, mit Fortschritt).
//   #/erfolge   diese Ansicht (Tipp auf ein Badge zeigt die Einzelheiten im Bottom Sheet)

import { ACHIEVEMENT_CATEGORIES, nextAchievements, progressText } from '../achievements.js';
import { computeAchievements } from '../achievement-store.js';
import { medalHtml } from '../celebrate.js';
import { formatDate } from '../format.js';
import { icons } from '../icons.js';
import { openSheet } from '../sheet.js';
import { esc } from '../ui.js';

export async function render(root, ctx) {
  ctx.setBack('home');
  const results = await computeAchievements();
  const unlocked = results.filter((r) => r.unlocked);
  const latest = [...unlocked].sort((a, b) => b.at - a.at)[0];
  const next = nextAchievements(results, 3);

  root.innerHTML = `
    <section class="card ach-summary">
      <p class="ach-summary__count"><strong>${unlocked.length}</strong> von ${results.length} Erfolgen freigeschaltet</p>
      ${barHtml(unlocked.length / results.length, { label: 'Anteil freigeschaltet' })}
      ${latest ? `<p class="hint">Zuletzt: «${esc(latest.title)}» am ${formatDate(latest.at)}</p>` : '<p class="hint">Noch keiner – die ersten kommen schnell: ein Training, eine Woche Liegestütze, ein Foto.</p>'}
    </section>

    ${
      next.length
        ? `
    <section class="card">
      <h2 class="card__title">Fast geschafft</h2>
      <ul class="ach-next">
        ${next
          .map(
            (badge) => `
          <li>
            <button type="button" class="ach-next__item" data-id="${badge.id}">
              ${medalHtml(badge, { size: 'sm' })}
              <span class="ach-next__text">
                <span class="ach-next__title">${esc(badge.title)}</span>
                <span class="ach-next__progress">${esc(progressText(badge))}</span>
                ${barHtml(badge.ratio, { muted: true })}
              </span>
            </button>
          </li>`,
          )
          .join('')}
      </ul>
    </section>`
        : ''
    }

    ${ACHIEVEMENT_CATEGORIES.map((category) => categoryHtml(category, results.filter((r) => r.category === category.id))).join('')}

    <p class="hint hint--page">Erfolge werden aus deinen gespeicherten Daten berechnet – auch rückwirkend. Einmal freigeschaltet, bleibt ein Erfolg freigeschaltet.</p>`;

  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-id]');
    if (!button) return;
    const badge = results.find((r) => r.id === button.dataset.id);
    if (badge) showDetail(badge);
  });
}

/** Fortschrittsbalken; muted = grau (gesperrte Badges) */
function barHtml(ratio, { label = '', muted = false } = {}) {
  const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  const aria = label ? `role="img" aria-label="${esc(label)}: ${pct} %"` : 'aria-hidden="true"';
  return `<span class="ach-bar ${muted ? 'ach-bar--off' : ''}" ${aria}><span style="width:${pct}%"></span></span>`;
}

function statusText(badge) {
  return badge.unlocked ? formatDate(badge.at) : progressText(badge);
}

function categoryHtml(category, badges) {
  const done = badges.filter((b) => b.unlocked).length;
  return `
    <section class="card">
      <div class="card__head">
        <h2 class="card__title ach-cat">${icons[category.icon] ?? ''}<span>${esc(category.label)}</span></h2>
        <span class="ach-cat__count">${done}/${badges.length}</span>
      </div>
      <ul class="ach-grid">
        ${badges
          .map(
            (badge) => `
          <li>
            <button type="button" class="ach-tile ${badge.unlocked ? 'is-unlocked' : ''}" data-id="${badge.id}"
              aria-label="${esc(`${badge.title}, ${badge.unlocked ? `freigeschaltet am ${formatDate(badge.at)}` : `gesperrt, ${progressText(badge)}`}`)}">
              ${medalHtml(badge)}
              <span class="ach-tile__title">${esc(badge.title)}</span>
              <span class="ach-tile__status">${esc(statusText(badge))}</span>
              ${badge.unlocked ? '' : barHtml(badge.ratio, { muted: true })}
            </button>
          </li>`,
          )
          .join('')}
      </ul>
    </section>`;
}

function showDetail(badge) {
  const category = ACHIEVEMENT_CATEGORIES.find((c) => c.id === badge.category);
  openSheet({
    title: badge.title,
    body: `
      <div class="ach-detail">
        ${medalHtml(badge, { size: 'xl' })}
        <p class="ach-detail__text">${esc(badge.text)}</p>
        ${
          badge.unlocked
            ? `<p class="ach-detail__state ach-detail__state--on">${icons.check}<span>Freigeschaltet am ${formatDate(badge.at)}</span></p>`
            : `<p class="ach-detail__state">${icons.lock}<span>Noch gesperrt – ${esc(progressText(badge))}</span></p>
               ${barHtml(badge.ratio, { muted: true })}`
        }
        <p class="hint">Kategorie: ${esc(category?.label ?? '')}</p>
      </div>`,
  });
}
