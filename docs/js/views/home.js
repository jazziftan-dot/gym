import { getBackupStatus } from '../backup.js';
import { formatDate, relativeDay } from '../format.js';
import { icons } from '../icons.js';
import { findGoal } from '../nutrition.js';
import { getProfile, targetsForProfile } from '../profile.js';
import { isIOSBrowserTab } from '../pwa.js';
import { esc, placeholder, targetsHtml } from '../ui.js';
import { getActiveWorkout } from '../workouts.js';

export async function render(root, ctx) {
  const [backup, profile, activeWorkout] = await Promise.all([getBackupStatus(), getProfile(), getActiveWorkout()]);

  root.innerHTML = `
    ${activeWorkout ? workoutBanner(activeWorkout) : ''}
    ${backup.due ? backupBanner(backup.lastBackupAt) : ''}
    ${isIOSBrowserTab() ? installBanner() : ''}
    <section class="card">
      <div class="card__head">
        <h2 class="card__title">Deine Tagesziele</h2>
        <a class="link-btn" href="#/profil">Anpassen</a>
      </div>
      ${targetsHtml(targetsForProfile(profile))}
      <p class="hint">Geschätzt für dein Ziel «${esc(findGoal(profile.goal)?.label ?? '')}».</p>
    </section>
    ${placeholder({
      icon: icons.home,
      title: 'Deine Tagesübersicht',
      text: 'Hier siehst du bald, wie viel du heute schon geschafft hast.',
      items: ['Gegessene Kalorien und Protein von heute', 'Liegestütze von heute', 'Trainings dieser Woche'],
    })}`;

  root.querySelector('[data-action="backup"]')?.addEventListener('click', () => ctx.navigate('einstellungen'));
}

function workoutBanner(workout) {
  const done = workout.exercises.reduce((sum, e) => sum + e.sets.filter((s) => s.done).length, 0);
  const title = workout.name === 'Training' ? 'Training läuft' : `«${workout.name}» läuft`;
  return `
    <section class="banner banner--info">
      <div class="banner__body">
        <span class="banner__icon">${icons.dumbbell}</span>
        <div>
          <p class="banner__title">${esc(title)}</p>
          <p class="banner__text">${done} ${done === 1 ? 'Satz' : 'Sätze'} abgehakt. Weiter geht’s!</p>
        </div>
      </div>
      <a class="btn btn--primary btn--block" href="#/training">${icons.play}<span>Weiter trainieren</span></a>
    </section>`;
}

function backupBanner(lastBackupAt) {
  const text = lastBackupAt
    ? `Dein letztes Backup ist vom ${formatDate(lastBackupAt)} (${relativeDay(lastBackupAt)}).`
    : 'Du hast noch kein Backup deiner Daten erstellt.';
  return `
    <section class="banner" role="alert">
      <div class="banner__body">
        <span class="banner__icon">${icons.alert}</span>
        <div>
          <p class="banner__title">Zeit für ein Backup</p>
          <p class="banner__text">${text} Sichere deine Daten, damit nichts verloren geht.</p>
        </div>
      </div>
      <button type="button" class="btn btn--primary btn--block" data-action="backup">${icons.download}<span>Jetzt sichern</span></button>
    </section>`;
}

function installBanner() {
  return `
    <section class="banner banner--info">
      <div class="banner__body">
        <span class="banner__icon">${icons.addToHome}</span>
        <div>
          <p class="banner__title">Als App installieren</p>
          <p class="banner__text">In Safari auf «Teilen» (evtl. unter «…») → «Zum Home-Bildschirm». Dann läuft die App offline und im Vollbild. Daten aus diesem Safari-Tab werden nicht übernommen.</p>
        </div>
      </div>
    </section>`;
}
