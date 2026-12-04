import { getBackupStatus } from '../backup.js';
import { formatDate, relativeDay } from '../format.js';
import { icons } from '../icons.js';
import { isIOSBrowserTab } from '../pwa.js';
import { placeholder } from '../ui.js';

export async function render(root, ctx) {
  const backup = await getBackupStatus();

  root.innerHTML = `
    ${backup.due ? backupBanner(backup.lastBackupAt) : ''}
    ${isIOSBrowserTab() ? installBanner() : ''}
    ${placeholder({
      icon: icons.home,
      title: 'Deine Tagesübersicht',
      text: 'Hier siehst du bald auf einen Blick, wie dein Tag läuft.',
      items: ['Protein und Kalorien von heute', 'Liegestütze von heute', 'Nächstes Training'],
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
