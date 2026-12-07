// Backup: Export und Import aller Daten als JSON-Datei, Erinnerung nach 14 Tagen

import { BACKUP_REMINDER_DAYS, DAY_MS } from './config.js';
import { countUserRecords, exportAll, getSetting, importAll, keepsPhotos, PHOTO_STORES, setSetting, validateBackup } from './db.js';
import { formatDate } from './format.js';
import { showToast } from './ui.js';

/**
 * Reine Logik, ob ein Backup fällig ist:
 * Nur wenn es überhaupt Nutzerdaten gibt und das letzte Backup (bzw. ohne Backup
 * die erste Nutzung) mehr als BACKUP_REMINDER_DAYS zurückliegt.
 */
export function isBackupDue({ lastBackupAt, firstUseAt, userRecordCount, now = Date.now() }) {
  if (!userRecordCount) return false;
  const since = lastBackupAt ?? firstUseAt ?? now;
  return now - since > BACKUP_REMINDER_DAYS * DAY_MS;
}

export async function getBackupStatus() {
  const [lastBackupAt, firstUseAt, userRecordCount] = await Promise.all([
    getSetting('lastBackupAt'),
    getSetting('firstUseAt'),
    countUserRecords(),
  ]);
  return {
    lastBackupAt,
    userRecordCount,
    due: isBackupDue({ lastBackupAt, firstUseAt, userRecordCount }),
  };
}

/** Merkt sich beim ersten Start das Datum (für die Erinnerung, falls nie ein Backup gemacht wird) */
export async function ensureFirstUse() {
  if (!(await getSetting('firstUseAt'))) {
    await setSetting('firstUseAt', Date.now());
  }
}

export function backupFileName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `gym-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

/** Backup-Datei erstellen; Fotos nur, wenn «Fotos ins Backup aufnehmen» eingeschaltet ist */
export async function createBackupFile() {
  const withPhotos = (await getSetting('backupIncludePhotos', false)) === true;
  const data = await exportAll({ exclude: withPhotos ? [] : PHOTO_STORES });
  return new File([JSON.stringify(data, null, 2)], backupFileName(), { type: 'application/json' });
}

/**
 * Gibt die Backup-Datei weiter: auf dem iPhone über das Teilen-Menü («In Dateien sichern»),
 * sonst als Download. Gibt false zurück, wenn der Nutzer abbricht.
 */
export async function saveBackupFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      await setSetting('lastBackupAt', Date.now());
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false;
      // z. B. NotAllowedError → auf Download ausweichen
    }
  }
  downloadFile(file);
  await setSetting('lastBackupAt', Date.now());
  return true;
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Liest und prüft eine Backup-Datei, ohne etwas zu verändern */
export async function readBackupFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('Die Datei konnte nicht gelesen werden (kein gültiges JSON).');
  }
  validateBackup(data);
  return data;
}

/** Ersetzt alle Daten durch das Backup */
export async function restoreBackup(data) {
  await importAll(data);
  // Der aktuelle Stand entspricht jetzt einer vorhandenen Backup-Datei
  await setSetting('lastBackupAt', Date.now());
  await ensureFirstUse();
}

let fileInput;

/** Öffnet die Dateiauswahl. Muss direkt aus einem Tipp-Ereignis aufgerufen werden (iOS). */
function pickBackupFile() {
  if (!fileInput) {
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.className = 'visually-hidden';
    fileInput.tabIndex = -1;
    fileInput.setAttribute('aria-hidden', 'true');
    document.body.append(fileInput);
  }
  return new Promise((resolve) => {
    fileInput.onchange = () => {
      const file = fileInput.files?.[0] ?? null;
      fileInput.value = ''; // dieselbe Datei soll erneut wählbar sein
      resolve(file);
    };
    fileInput.click();
  });
}

/**
 * Ganzer Import-Ablauf: Datei wählen, prüfen, bestätigen, einspielen, Ansicht neu laden.
 * Wird in den Einstellungen und beim Willkommens-Bildschirm (neues iPhone) verwendet.
 */
export async function importBackupInteractive(ctx) {
  const file = await pickBackupFile();
  if (!file) return false;
  try {
    const data = await readBackupFile(file);
    const exportedAt = new Date(data.exportedAt);
    const from = Number.isNaN(exportedAt.getTime()) ? '' : ` vom ${formatDate(exportedAt)}`;
    const photos = keepsPhotos(data)
      ? ' Das Backup enthält keine Fotos – deine Progress-Fotos auf diesem Gerät bleiben erhalten.'
      : ' Auch die Progress-Fotos werden durch die Fotos aus dem Backup ersetzt.';
    if (!window.confirm(`Backup${from} wiederherstellen?\n\nAlle aktuellen Daten werden dabei ersetzt.${photos}`)) return false;
    await restoreBackup(data);
    showToast('Backup wiederhergestellt.');
    await ctx.refresh();
    return true;
  } catch (err) {
    console.error(err);
    showToast(err.message, { duration: 6000 });
    return false;
  }
}
