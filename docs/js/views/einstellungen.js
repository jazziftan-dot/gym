import { createBackupFile, getBackupStatus, readBackupFile, restoreBackup, saveBackupFile } from '../backup.js';
import { formatDate, relativeDay } from '../format.js';
import { icons } from '../icons.js';
import { getAppVersion, isStandalone } from '../pwa.js';
import { showToast } from '../ui.js';

export async function render(root, ctx) {
  const status = await getBackupStatus();

  root.innerHTML = `
    <section class="card">
      <h2 class="card__title">Backup</h2>
      <p class="card__text" data-ref="status"></p>
      <div class="stack">
        <button type="button" class="btn btn--primary btn--block" data-action="export">${icons.download}<span>Backup exportieren</span></button>
        <button type="button" class="btn btn--secondary btn--block" data-action="import">${icons.upload}<span>Backup importieren</span></button>
        <input type="file" class="visually-hidden" accept=".json,application/json" data-ref="file" tabindex="-1" aria-hidden="true">
      </div>
      <p class="hint">Speichere die Datei mit «In Dateien sichern», z.&nbsp;B. in iCloud Drive. Beim Import werden alle aktuellen Daten ersetzt.</p>
    </section>

    <section class="card">
      <h2 class="card__title">App</h2>
      <dl class="kv">
        <div><dt>Version</dt><dd data-ref="version">–</dd></div>
        <div><dt>Installiert</dt><dd>${isStandalone() ? 'Ja' : 'Nein, im Browser'}</dd></div>
        <div><dt>Offline nutzbar</dt><dd>${navigator.serviceWorker?.controller ? 'Ja' : 'Ab dem nächsten Start'}</dd></div>
        <div><dt>Speicher</dt><dd data-ref="storage">–</dd></div>
      </dl>
    </section>`;

  const $status = root.querySelector('[data-ref="status"]');
  const $export = root.querySelector('[data-action="export"]');
  const $import = root.querySelector('[data-action="import"]');
  const $file = root.querySelector('[data-ref="file"]');

  showStatus($status, status);

  // Datei schon vorbereiten: iOS öffnet das Teilen-Menü nur direkt nach dem Tippen
  let backupFile = createBackupFile();
  backupFile.catch(() => {});

  $export.addEventListener('click', async () => {
    $export.disabled = true;
    try {
      const saved = await saveBackupFile(await backupFile);
      if (saved) {
        showToast('Backup erstellt.');
        showStatus($status, await getBackupStatus());
        ctx.updateBackupBadge();
      }
    } catch (err) {
      console.error(err);
      showToast(`Backup fehlgeschlagen: ${err.message}`, { duration: 5000 });
    } finally {
      $export.disabled = false;
      backupFile = createBackupFile();
      backupFile.catch(() => {});
    }
  });

  $import.addEventListener('click', () => $file.click());

  $file.addEventListener('change', async () => {
    const file = $file.files?.[0];
    $file.value = ''; // dieselbe Datei soll erneut wählbar sein
    if (!file) return;
    try {
      const data = await readBackupFile(file);
      const exportedAt = new Date(data.exportedAt);
      const from = Number.isNaN(exportedAt.getTime()) ? '' : ` vom ${formatDate(exportedAt)}`;
      if (!window.confirm(`Backup${from} wiederherstellen?\n\nAlle aktuellen Daten werden dabei ersetzt.`)) return;
      await restoreBackup(data);
      showToast('Backup wiederhergestellt.');
      await ctx.refresh();
    } catch (err) {
      console.error(err);
      showToast(err.message, { duration: 6000 });
    }
  });

  getAppVersion().then((version) => {
    root.querySelector('[data-ref="version"]').textContent = version ?? '–';
  });

  const $storage = root.querySelector('[data-ref="storage"]');
  if (navigator.storage?.persisted) {
    navigator.storage
      .persisted()
      .then((persisted) => {
        $storage.textContent = persisted ? 'Dauerhaft' : 'Nicht garantiert';
      })
      .catch(() => {
        $storage.textContent = 'Unbekannt';
      });
  } else {
    $storage.textContent = 'Unbekannt';
  }
}

function showStatus(el, { lastBackupAt, due }) {
  el.textContent = lastBackupAt
    ? `Letztes Backup: ${formatDate(lastBackupAt)} (${relativeDay(lastBackupAt)})`
    : 'Noch kein Backup erstellt.';
  el.classList.toggle('card__text--warning', due);
}
