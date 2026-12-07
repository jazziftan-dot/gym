// Progress-Fotos speichern und verkleinern (Browser: IndexedDB und Canvas). Regeln: photos.js
//
// Die Fotos bleiben auf dem Gerät. Ins Backup kommen sie nur, wenn «Fotos ins Backup aufnehmen»
// eingeschaltet ist (Setting backupIncludePhotos, Standard aus).

import { get, getAll, getSetting, notifyDataChange, openDB, PHOTO_STORES, setSetting, transactionDone } from './db.js';
import { fitSize, PHOTO_MAX_SIZE, PHOTO_QUALITY, snoozeUntil, sortPhotos, THUMB_QUALITY, THUMB_SIZE } from './photos.js';

const [META, IMAGES] = PHOTO_STORES;

const newPhotoId = () => `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

/** Alle Fotos (nur Angaben und Vorschaubild), neueste zuerst */
export async function listPhotos() {
  return sortPhotos(await getAll(META));
}

export const getPhoto = (id) => get(META, id);

/** Das grosse Bild als Data-URL (oder null) */
export async function getPhotoImage(id) {
  return (await get(IMAGES, id))?.dataUrl ?? null;
}

async function write(run) {
  const db = await openDB();
  const tx = db.transaction(PHOTO_STORES, 'readwrite');
  const done = transactionDone(tx);
  run(tx.objectStore(META), tx.objectStore(IMAGES));
  try {
    await done;
  } catch (err) {
    if (err?.name === 'QuotaExceededError') {
      throw new Error('Auf dem Gerät ist zu wenig Speicher frei, um das Foto zu sichern.');
    }
    throw err;
  }
  notifyDataChange(META);
}

/** Neues Foto speichern. meta = { date, view, note }, image = Ergebnis von processImage. Gibt die id zurück. */
export async function addPhoto(meta, image) {
  const id = newPhotoId();
  const record = {
    id,
    date: meta.date,
    view: meta.view,
    ...(meta.note && { note: meta.note }),
    width: image.width,
    height: image.height,
    bytes: image.bytes,
    thumb: image.thumb,
    createdAt: Date.now(),
    ...(meta.demo && { demo: true }),
  };
  await write((photos, images) => {
    photos.put(record);
    images.put({ id, dataUrl: image.dataUrl });
  });
  return id;
}

/** Datum, Ansicht oder Notiz ändern */
export async function updatePhotoMeta(id, { date, view, note }) {
  const photo = await getPhoto(id);
  if (!photo) throw new Error('Das Foto gibt es nicht mehr.');
  const { note: _old, ...rest } = photo;
  await write((photos) => photos.put({ ...rest, date, view, ...(note && { note }), updatedAt: Date.now() }));
}

export async function deletePhoto(id) {
  await write((photos, images) => {
    photos.delete(id);
    images.delete(id);
  });
}

/** Anzahl und ungefähre Grösse aller Fotos (für den Backup-Schalter) */
export async function photoStorageInfo() {
  const photos = await getAll(META);
  return { count: photos.length, bytes: photos.reduce((sum, p) => sum + (p.bytes ?? 0), 0) };
}

// --- Einstellungen -------------------------------------------------------------------

export const getBackupIncludesPhotos = async () => (await getSetting('backupIncludePhotos', false)) === true;
export const setBackupIncludesPhotos = (value) => setSetting('backupIncludePhotos', Boolean(value));

/** Erinnerung «neues Foto» auf Home: bis zu diesem Tag ausgeblendet */
export const getPhotoSnooze = () => getSetting('photoReminderSnoozedUntil', null);
export const snoozePhotoReminder = (today) => setSetting('photoReminderSnoozedUntil', snoozeUntil(today));

// --- Bild verkleinern ----------------------------------------------------------------

async function loadImage(file) {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Bitte ein Foto wählen.');
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Das Bild konnte nicht gelesen werden. Bitte ein Foto im Format JPEG oder PNG wählen.');
  }
  return { img, release: () => URL.revokeObjectURL(url) };
}

function render(source, width, height, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, width, height);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  // Speicher sofort freigeben (iOS hat wenig Platz für Canvas)
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

/**
 * Foto für die Speicherung vorbereiten: längere Seite max. 1600 px, JPEG 80 %, dazu ein
 * Vorschaubild (360 px). Die Ausrichtung aus der Kamera (EXIF) übernimmt der Browser.
 * → { dataUrl, thumb, width, height, bytes }
 */
export async function processImage(file) {
  const { img, release } = await loadImage(file);
  try {
    const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, PHOTO_MAX_SIZE);
    const dataUrl = render(img, width, height, PHOTO_QUALITY);
    const small = fitSize(width, height, THUMB_SIZE);
    const thumb = render(img, small.width, small.height, THUMB_QUALITY);
    if (!dataUrl.startsWith('data:image/jpeg')) throw new Error('Das Foto konnte nicht umgewandelt werden.');
    return { dataUrl, thumb, width, height, bytes: dataUrl.length + thumb.length };
  } finally {
    release();
  }
}
