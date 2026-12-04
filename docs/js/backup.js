// Backup: Export und Import aller Daten als JSON-Datei, Erinnerung nach 14 Tagen

import { BACKUP_REMINDER_DAYS, DAY_MS } from './config.js';
import { countUserRecords, exportAll, getSetting, importAll, setSetting, validateBackup } from './db.js';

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

export async function createBackupFile() {
  const data = await exportAll();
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
