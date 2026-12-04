import { getBackupStatus } from '../backup.js';
import { formatDate, relativeDay } from '../format.js';
import { icons } from '../icons.js';
import { findGoal } from '../nutrition.js';
import { getProfile, targetsForProfile } from '../profile.js';
import { isIOSBrowserTab } from '../pwa.js';
import { esc, placeholder, targetsHtml } from '../ui.js';

export async function render(root, ctx) {
  const [backup, profile] = await Promise.all([getBackupStatus(), getProfile()]);

  root.innerHTML = `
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
      items: ['Gegessene Kalorien und Protein von heute', 'Liegestütze von heute', 'Nächstes Training'],
    })}`;

  root.querySelector('[data-action="backup"]')?.addEventListener('click', () => ctx.navigate('einstellungen'));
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
