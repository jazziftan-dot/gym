// IndexedDB: alle Daten der App liegen lokal im Browser.
//
// Neue Datenbereiche (Object Stores) kommen ausschliesslich über eine neue
// Migration ans Ende von MIGRATIONS. Bestehende Migrationen nie ändern.
// Regeln (wichtig für Export/Import):
//   - Jeder Store hat einen keyPath (In-line-Keys), damit put(record) reicht.
//   - Nur JSON-taugliche Werte speichern (Datum als ISO-String oder Zeitstempel in ms).

const DB_NAME = 'gym';

const MIGRATIONS = [
  // v1: Grundgerüst
  (db) => {
    db.createObjectStore('settings', { keyPath: 'key' });
  },
  // v2: Training
  (db) => {
    // Eigene Übungen sowie Änderungen/Löschungen von Standardübungen (siehe exercises.js)
    db.createObjectStore('exercises', { keyPath: 'id' });
    // Abgeschlossene Trainings. id = w_<startedAt>_<zufall> → nach id sortiert = nach Zeit sortiert
    const workouts = db.createObjectStore('workouts', { keyPath: 'id' });
    workouts.createIndex('startedAt', 'startedAt');
    workouts.createIndex('exerciseIds', 'exerciseIds', { multiEntry: true });
    db.createObjectStore('templates', { keyPath: 'id' });
  },
  // v3: Liegestütze und Körpermasse – ein Datensatz pro Tag (date = «YYYY-MM-DD», siehe tracking.js)
  (db) => {
    db.createObjectStore('pushups', { keyPath: 'date' });
    db.createObjectStore('body', { keyPath: 'date' });
  },
  // v4: Lieblingsrezepte { id (Rezept-id aus data/rezepte.json), addedAt }
  (db) => {
    db.createObjectStore('recipeFavorites', { keyPath: 'id' });
  },
  // v5: Progress-Fotos – Angaben mit kleinem Vorschaubild (photos) und das Bild als JPEG-Data-URL
  // (photoImages, gleiche id). Getrennt, damit die Galerie nicht alle grossen Bilder laden muss.
  (db) => {
    const photos = db.createObjectStore('photos', { keyPath: 'id' });
    photos.createIndex('date', 'date');
    db.createObjectStore('photoImages', { keyPath: 'id' });
  },
  // v6: angeschaute Rezepte (für das Badge «50 Rezepte angeschaut») { id (Rezept-id), firstViewedAt, lastViewedAt, count }
  (db) => {
    db.createObjectStore('recipeViews', { keyPath: 'id' });
  },
];

export const DB_VERSION = MIGRATIONS.length;

/** Stores, die keine Nutzerdaten enthalten (zählen nicht für die Backup-Erinnerung) */
const INTERNAL_STORES = ['settings'];

/**
 * Fotos sind im Backup optional (Einstellungen → «Fotos ins Backup aufnehmen»).
 * Enthält ein Backup diese Stores nicht, bleiben die vorhandenen Fotos beim Import erhalten.
 */
export const PHOTO_STORES = ['photos', 'photoImages'];

let dbPromise;

export function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = request.result;
        for (let v = event.oldVersion; v < DB_VERSION; v++) {
          MIGRATIONS[v](db, request.transaction);
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        // Eine neuere App-Version (anderer Tab) will die Datenbank aktualisieren
        db.onversionchange = () => {
          db.close();
          window.location.reload();
        };
        resolve(db);
      };

      request.onerror = () => reject(request.error);
    });
    dbPromise.catch(() => {
      dbPromise = undefined;
    });
  }
  return dbPromise;
}

export function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen.'));
  });
}

// --- Änderungen melden (z. B. für die Erfolge) ------------------------------

const changeListeners = new Set();

/** fn(storeName) wird nach jeder Änderung an Nutzerdaten aufgerufen (nicht bei 'settings') */
export function onDataChange(fn) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}

/** Nach eigenen Transaktionen aufrufen (put/remove/updateRecord/importAll melden selbst) */
export function notifyDataChange(storeName) {
  if (INTERNAL_STORES.includes(storeName)) return;
  for (const fn of changeListeners) {
    try {
      fn(storeName);
    } catch (err) {
      console.error(err);
    }
  }
}

// --- Einfache Zugriffe -------------------------------------------------------

export async function get(storeName, key) {
  const db = await openDB();
  return requestToPromise(db.transaction(storeName).objectStore(storeName).get(key));
}

export async function getAll(storeName) {
  const db = await openDB();
  return requestToPromise(db.transaction(storeName).objectStore(storeName).getAll());
}

export async function put(storeName, value) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await transactionDone(tx);
  notifyDataChange(storeName);
}

export async function remove(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await transactionDone(tx);
  notifyDataChange(storeName);
}

/**
 * Datensatz lesen, ändern und zurückschreiben – in einer Transaktion, damit schnelle
 * Doppel-Tipps nichts überschreiben. update(alt | undefined) gibt den neuen Datensatz
 * zurück oder null (= löschen). Ergebnis: der neue Datensatz bzw. null.
 */
export async function updateRecord(storeName, key, update) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  const done = transactionDone(tx);
  let result = null;
  let failure = null;
  store.get(key).onsuccess = (event) => {
    try {
      result = update(event.target.result) ?? null;
      if (result) store.put(result);
      else store.delete(key);
    } catch (err) {
      failure = err;
      tx.abort();
    }
  };
  try {
    await done;
  } catch (err) {
    throw failure ?? err;
  }
  notifyDataChange(storeName);
  return result;
}

// --- Einstellungen (Schlüssel-Wert) ------------------------------------------

export async function getSetting(key, fallback = null) {
  const row = await get('settings', key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  return put('settings', { key, value });
}

// --- Ganze Datenbank ---------------------------------------------------------

/** Anzahl Einträge in allen Stores mit Nutzerdaten */
export async function countUserRecords() {
  const db = await openDB();
  const names = [...db.objectStoreNames].filter((name) => !INTERNAL_STORES.includes(name));
  if (names.length === 0) return 0;
  const tx = db.transaction(names);
  const counts = await Promise.all(names.map((name) => requestToPromise(tx.objectStore(name).count())));
  return counts.reduce((sum, n) => sum + n, 0);
}

/**
 * Liest alle Stores aus – Grundlage für das JSON-Backup.
 * exclude: Stores, die nicht ins Backup sollen (z. B. PHOTO_STORES); sie stehen dann in excludedStores.
 */
export async function exportAll({ exclude = [] } = {}) {
  const db = await openDB();
  const names = [...db.objectStoreNames].filter((name) => !exclude.includes(name));
  const tx = db.transaction(names);
  const lists = await Promise.all(names.map((name) => requestToPromise(tx.objectStore(name).getAll())));
  const stores = Object.fromEntries(names.map((name, i) => [name, lists[i]]));
  const excludedStores = [...db.objectStoreNames].filter((name) => exclude.includes(name));
  return {
    app: 'gym',
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    ...(excludedStores.length && { excludedStores }),
    stores,
  };
}

/** Werden beim Import dieses Backups die vorhandenen Fotos behalten? (Backup ohne Fotos) */
export function keepsPhotos(backup) {
  return PHOTO_STORES.some((name) => !(name in (backup?.stores ?? {})));
}

/** Prüft, ob ein eingelesenes Objekt ein gültiges Backup ist. Wirft sonst einen Fehler. */
export function validateBackup(backup) {
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(backup) || backup.app !== 'gym' || !isObject(backup.stores)) {
    throw new Error('Das ist keine gültige Backup-Datei dieser App.');
  }
  if (!Number.isInteger(backup.schemaVersion) || backup.schemaVersion < 1) {
    throw new Error('Die Backup-Datei ist beschädigt (Version fehlt).');
  }
  if (backup.schemaVersion > DB_VERSION) {
    throw new Error('Das Backup stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  }
  for (const [name, records] of Object.entries(backup.stores)) {
    if (!Array.isArray(records)) {
      throw new Error(`Die Backup-Datei ist beschädigt (Bereich «${name}»).`);
    }
  }
}

/**
 * Ersetzt ALLE Daten durch den Inhalt des Backups – in einer einzigen Transaktion:
 * Entweder klappt alles, oder es bleibt alles beim Alten.
 * Ausnahme Fotos: Fehlen sie im Backup (ohne Fotos exportiert oder älter als v5), bleiben die vorhandenen.
 */
export async function importAll(backup) {
  validateBackup(backup);
  const db = await openDB();
  const keep = keepsPhotos(backup) ? PHOTO_STORES : [];
  const names = [...db.objectStoreNames].filter((name) => !keep.includes(name));
  const tx = db.transaction(names, 'readwrite');
  const done = transactionDone(tx);
  try {
    for (const name of names) {
      const store = tx.objectStore(name);
      store.clear();
      for (const record of backup.stores[name] ?? []) {
        store.put(record);
      }
    }
  } catch (err) {
    tx.abort();
    done.catch(() => {});
    throw new Error(`Das Backup konnte nicht eingespielt werden: ${err.message}`);
  }
  await done;
  notifyDataChange('*');
}
