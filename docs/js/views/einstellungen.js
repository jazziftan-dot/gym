import { createBackupFile, getBackupStatus, importBackupInteractive, saveBackupFile } from '../backup.js';
import { createDemoData, deleteDemoData, getDemoInfo } from '../demo.js';
import { formatDate, formatNumber, relativeDay } from '../format.js';
import { icons } from '../icons.js';
import { getBackupIncludesPhotos, photoStorageInfo, setBackupIncludesPhotos } from '../photo-store.js';
import { formatBytes } from '../photos.js';
import { findActivity, findGoal, findSex } from '../nutrition.js';
import { getProfile, profileAge, targetsForProfile } from '../profile.js';
import { getAppVersion, isStandalone } from '../pwa.js';
import { loadRecipes } from '../recipe-store.js';
import { keyToTime } from '../tracking.js';
import { esc, showToast } from '../ui.js';

export async function render(root, ctx) {
  const [status, profile, withPhotos, photoInfo, demo] = await Promise.all([
    getBackupStatus(),
    getProfile(),
    getBackupIncludesPhotos(),
    photoStorageInfo(),
    getDemoInfo(),
  ]);

  root.innerHTML = `
    ${profileCard(profile)}

    <section class="card">
      <h2 class="card__title">Backup</h2>
      <p class="card__text" data-ref="status"></p>
      <div class="stack">
        <button type="button" class="btn btn--primary btn--block" data-action="export">${icons.download}<span>Backup exportieren</span></button>
        <button type="button" class="btn btn--secondary btn--block" data-action="import">${icons.upload}<span>Backup importieren</span></button>
      </div>
      <label class="switch-row">
        <span class="switch-row__text">
          <span class="switch-row__title">Fotos ins Backup aufnehmen</span>
          <span class="switch-row__hint" data-ref="photo-info"></span>
        </span>
        <input type="checkbox" role="switch" class="switch" data-ref="photos-switch" ${withPhotos ? 'checked' : ''}>
      </label>
      <p class="hint">Speichere die Datei mit «In Dateien sichern», z.&nbsp;B. in iCloud Drive. Beim Import werden alle aktuellen Daten ersetzt.</p>
    </section>

    ${demoCard(demo)}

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

  root.querySelector('[data-action="edit-profile"]')?.addEventListener('click', () => ctx.navigate('profil'));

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
        ctx.updateBadges();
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

  $import.addEventListener('click', () => importBackupInteractive(ctx));

  // Fotos im Backup: Schalter ändert die vorbereitete Datei
  const $photoSwitch = root.querySelector('[data-ref="photos-switch"]');
  const showPhotoInfo = () => {
    const { count, bytes } = photoInfo;
    const size = count ? `${count} ${count === 1 ? 'Foto' : 'Fotos'}, ca. ${formatBytes(bytes)}` : 'Noch keine Fotos';
    root.querySelector('[data-ref="photo-info"]').textContent = $photoSwitch.checked
      ? `${size} – die Backup-Datei wird entsprechend grösser.`
      : `${size}. Ohne Fotos bleibt die Datei klein; die Fotos bleiben nur auf diesem Gerät.`;
  };
  showPhotoInfo();
  $photoSwitch.addEventListener('change', async () => {
    await setBackupIncludesPhotos($photoSwitch.checked);
    showPhotoInfo();
    backupFile = createBackupFile();
    backupFile.catch(() => {});
  });

  // Testdaten
  root.querySelector('[data-action="demo-create"]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const ok = window.confirm(
      'Testdaten für die letzten 3 Monate erzeugen?\n\nTrainings, Liegestütze, Gewicht, Bauchumfang und Testfotos kommen dazu. Deine eigenen Daten bleiben erhalten; Tage mit eigenen Einträgen werden übersprungen. Du kannst alles mit «Testdaten löschen» wieder entfernen.',
    );
    if (!ok) return;
    button.disabled = true;
    try {
      const recipeIds = await loadRecipes()
        .then(({ recipes }) => recipes.map((r) => r.id))
        .catch(() => []);
      const result = await createDemoData({ weightKg: profile?.weightKg ?? 75, recipeIds });
      showToast(`Testdaten erzeugt: ${result.workouts} Trainings, ${result.pushupDays} Tage Liegestütze, ${result.photos} Fotos.`, { duration: 5000 });
      await ctx.refresh();
    } catch (err) {
      console.error(err);
      showToast(`Testdaten konnten nicht erzeugt werden: ${err.message}`, { duration: 5000 });
      button.disabled = false;
    }
  });
  root.querySelector('[data-action="demo-delete"]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (!window.confirm('Alle Testdaten löschen?\n\nDeine eigenen Einträge bleiben erhalten.')) return;
    button.disabled = true;
    try {
      await deleteDemoData();
      showToast('Testdaten gelöscht.');
      await ctx.refresh();
    } catch (err) {
      console.error(err);
      showToast(`Testdaten konnten nicht gelöscht werden: ${err.message}`, { duration: 5000 });
      button.disabled = false;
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

function demoCard(demo) {
  if (demo) {
    return `
      <section class="card" data-ref="demo">
        <h2 class="card__title">Testdaten</h2>
        <p class="card__text">Testdaten sind aktiv (erzeugt am ${formatDate(demo.createdAt)}, für ${formatDate(keyToTime(demo.from))} bis ${formatDate(keyToTime(demo.to))}).</p>
        <button type="button" class="btn btn--ghost btn--danger btn--block" data-action="demo-delete">${icons.trash}<span>Testdaten löschen</span></button>
        <p class="hint">Entfernt alle Testdaten. Erfolge und Rückblick-Hinweis werden auf den Stand vorher zurückgesetzt.</p>
      </section>`;
  }
  return `
    <section class="card" data-ref="demo">
      <h2 class="card__title">Testdaten</h2>
      <p class="card__text">Beispieldaten für die letzten 3 Monate, um Verlauf, Heatmap, Fotos, Erfolge und Monatsrückblick auszuprobieren.</p>
      <button type="button" class="btn btn--secondary btn--block" data-action="demo-create">${icons.plus}<span>Testdaten erzeugen</span></button>
      <p class="hint">Lassen sich jederzeit wieder vollständig löschen. Deine eigenen Daten bleiben unverändert.</p>
    </section>`;
}

function showStatus(el, { lastBackupAt, due }) {
  el.textContent = lastBackupAt
    ? `Letztes Backup: ${formatDate(lastBackupAt)} (${relativeDay(lastBackupAt)})`
    : 'Noch kein Backup erstellt.';
  el.classList.toggle('card__text--warning', due);
}

function profileCard(profile) {
  if (!profile) return '';
  const targets = targetsForProfile(profile);
  const row = (label, value) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
  return `
    <section class="card">
      <h2 class="card__title">Profil</h2>
      <dl class="kv">
        ${row('Geschlecht', findSex(profile.sex)?.label ?? '–')}
        ${row('Alter', `${profileAge(profile)} Jahre`)}
        ${row('Grösse', `${formatNumber(profile.heightCm)} cm`)}
        ${row('Gewicht', `${formatNumber(profile.weightKg, Number.isInteger(profile.weightKg) ? 0 : 1)} kg`)}
        ${row('Aktivität', findActivity(profile.activity)?.label ?? '–')}
        ${row('Ziel', findGoal(profile.goal)?.label ?? '–')}
        ${row('Grundumsatz', `ca. ${formatNumber(targets.bmr)} kcal`)}
        ${row('Gesamtumsatz', `ca. ${formatNumber(targets.tdee)} kcal`)}
        ${row('BMI', formatNumber(targets.bmi, 1))}
      </dl>
      <button type="button" class="btn btn--secondary btn--block card__action" data-action="edit-profile">Profil bearbeiten</button>
    </section>`;
}
