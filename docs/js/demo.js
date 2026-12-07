// Testdaten: Beispieldaten für die letzten 3 Monate, um alle Funktionen auszuprobieren – und wieder löschen.
//
// Erzeugt: Trainings (2–3 pro Woche mit Steigerung), tägliche Liegestütze mit Max-Test am Montag,
// Gewicht und Bauchumfang, Progress-Fotos (gezeichnete Platzhalter) und angeschaute Rezepte.
// Alles ist markiert (demo: true, bei Liegestützen pro Runde) und lässt sich restlos entfernen.
// Tage, an denen schon echte Daten liegen, werden übersprungen. Beim Löschen werden die Erfolge und
// der Rückblick-Hinweis auf den Stand vor den Testdaten zurückgesetzt.

import { getAll, getSetting, notifyDataChange, openDB, PHOTO_STORES, transactionDone } from './db.js';
import { BUILTIN_EXERCISES } from './exercises.js';
import { localDateKey } from './format.js';
import { fitSize, THUMB_QUALITY, THUMB_SIZE } from './photos.js';
import { monthKeyOf, REVIEW_SEEN_KEY, shiftMonth } from './review.js';
import { addDaysKey, dayNumber, keyToTime } from './tracking.js';
import { computeTotals } from './workouts.js';

export const DEMO_SETTING = 'demoData';
const ACHIEVEMENTS_SETTING = 'achievements';
const HOUR = 3600e3;
const [PHOTOS, PHOTO_IMAGES] = PHOTO_STORES;
const DATA_STORES = ['workouts', 'pushups', 'body', 'recipeViews', PHOTOS, PHOTO_IMAGES];

/** Zufallszahlen mit festem Startwert → jedes Mal die gleichen Testdaten */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const roundTo = (value, step) => Math.round(value / step) * step;
const lerp = (from, to, t) => from + (to - from) * t;

/** Trainingspläne: [Übung, Start, Ziel, Schritt] – Gewicht in kg, Wdh. bzw. Sekunden */
const PLANS = [
  {
    name: 'Rücken & Bizeps',
    weekday: 1, // Montag
    exercises: [
      ['latzug-breit', 45, 57.5, 2.5],
      ['langhantelrudern', 50, 65, 2.5],
      ['klimmzuege', 2, 8, 1],
      ['kurzhantel-curls', 12, 16, 1],
      ['face-pulls', 20, 27.5, 2.5],
    ],
  },
  {
    name: 'Brust & Schultern',
    weekday: 4, // Donnerstag
    exercises: [
      ['bankdruecken', 60, 75, 2.5],
      ['schulterdruecken-kh', 16, 22, 1],
      ['dips', 6, 12, 1],
      ['trizepsdruecken-kabel', 25, 32.5, 2.5],
      ['seitheben', 8, 11, 1],
    ],
  },
  {
    name: 'Beine & Bauch',
    weekday: 6, // Samstag
    optional: 0.65, // nicht jede Woche
    exercises: [
      ['kniebeugen', 80, 102.5, 2.5],
      ['rumaenisches-kreuzheben', 70, 87.5, 2.5],
      ['beinpresse', 120, 155, 5],
      ['wadenheben', 60, 75, 2.5],
      ['plank', 45, 90, 5],
    ],
  },
];

/** Wochentag 1 = Montag … 7 = Sonntag */
const weekdayOf = (key) => ((new Date(keyToTime(key)).getDay() + 6) % 7) + 1;

function workoutFor(plan, date, progress, rand, index) {
  const startedAt = keyToTime(date) + (17.5 + rand() * 2) * HOUR;
  const exercises = plan.exercises.map(([id, from, to, step]) => {
    const exercise = BUILTIN_EXERCISES.find((e) => e.id === id);
    const value = roundTo(lerp(from, to, progress), step);
    let sets;
    if (exercise.type === 'gewicht') {
      // Aufwärmsatz bei schweren Übungen, dann 3 Arbeitssätze
      const reps = progress > 0.5 ? [10, 10, 9] : [10, 9, 8];
      sets = reps.map((r) => ({ reps: r, weightKg: value, seconds: null }));
      if (value >= 60) sets.unshift({ reps: 10, weightKg: roundTo(value * 0.5, 2.5), seconds: null });
    } else if (exercise.type === 'koerpergewicht') {
      sets = [value, Math.max(1, value - 1), Math.max(1, value - 2)].map((r) => ({ reps: r, weightKg: null, seconds: null }));
    } else {
      sets = [value, value, roundTo(value * 0.8, 5)].map((s) => ({ reps: null, weightKg: null, seconds: s }));
    }
    return { exerciseId: id, name: exercise.name, group: exercise.group, type: exercise.type, sets };
  });
  const durationSec = Math.round((48 + rand() * 22) * 60);
  return {
    id: `demo_w_${date}_${index}`,
    startedAt: Math.round(startedAt),
    endedAt: Math.round(startedAt + durationSec * 1000),
    date,
    durationSec,
    name: plan.name,
    templateId: null,
    exerciseIds: exercises.map((e) => e.exerciseId),
    exercises,
    totals: computeTotals(exercises),
    demo: true,
  };
}

/**
 * Testdaten planen (ohne Fotos). Zeitraum: Anfang des Monats vor 3 Monaten bis gestern.
 * existing: { pushupDates, bodyDates, recipeViewIds } – Sets mit vorhandenen echten Einträgen
 */
export function planDemoData({ now = Date.now(), weightKg = 80, existing = {}, recipeIds = [], seed = 20260 } = {}) {
  const rand = random(seed);
  const today = localDateKey(now);
  const start = `${shiftMonth(monthKeyOf(now), -3)}-01`;
  const end = addDaysKey(today, -1);
  const days = [];
  for (let key = start; key <= end; key = addDaysKey(key, 1)) days.push(key);
  const span = Math.max(1, days.length - 1);
  const progressOf = (key) => (dayNumber(key) - dayNumber(start)) / span;
  const { pushupDates = new Set(), bodyDates = new Set(), recipeViewIds = new Set() } = existing;

  // Trainings
  const workouts = [];
  const sessions = new Map(PLANS.map((p) => [p.name, 0]));
  days.forEach((date, i) => {
    for (const plan of PLANS) {
      if (weekdayOf(date) !== plan.weekday) continue;
      if (plan.optional && rand() > plan.optional) continue;
      if (rand() < 0.06) continue; // mal fällt ein Training aus
      sessions.set(plan.name, sessions.get(plan.name) + 1);
      workouts.push(workoutFor(plan, date, progressOf(date), rand, i));
    }
  });

  // Liegestütze: fast jeden Tag 3 Runden, ein paar Lücken; montags Max-Test
  const missed = new Set([9, 23, 47].map((i) => days[i]).filter(Boolean));
  const pushups = [];
  for (const date of days) {
    if (pushupDates.has(date)) continue;
    const progress = progressOf(date);
    const base = Math.round(lerp(15, 25, progress));
    const count = missed.has(date) ? (rand() < 0.5 ? 1 : 0) : 3;
    const rounds = [];
    for (let r = 0; r < count; r++) {
      rounds.push({ reps: base + Math.round(rand() * 4) - 1, at: keyToTime(date) + [7.5, 12.5, 19][r] * HOUR, demo: true });
    }
    if (weekdayOf(date) === 1 && count) {
      rounds.push({ reps: Math.round(lerp(26, 44, progress) + rand() * 2), at: keyToTime(date) + 20 * HOUR, test: true, demo: true });
    }
    if (rounds.length) pushups.push({ date, rounds });
  }

  // Gewicht (an ~5 von 7 Tagen) und Bauchumfang (sonntags): leicht sinkend
  const body = [];
  for (const date of days) {
    if (bodyDates.has(date)) continue;
    const progress = progressOf(date);
    const entry = { date, updatedAt: keyToTime(date) + 7 * HOUR, demo: true };
    if (rand() < 0.72) entry.weightKg = Math.round((weightKg + lerp(3, 0, progress) + (rand() - 0.5) * 0.8) * 10) / 10;
    if (weekdayOf(date) === 7) entry.waistCm = Math.round((lerp(94, 90.5, progress) + (rand() - 0.5) * 0.6) * 10) / 10;
    if (entry.weightKg || entry.waistCm) body.push(entry);
  }

  // Angeschaute Rezepte (ein Teil davon)
  const recipeViews = recipeIds
    .filter((id) => !recipeViewIds.has(id))
    .slice(0, 24)
    .map((id, i) => {
      const at = keyToTime(days[Math.min(days.length - 1, Math.floor((i / 24) * days.length))]) + 12 * HOUR;
      return { id, firstViewedAt: at, lastViewedAt: at, count: 1, demo: true };
    });

  // Fotos: am 2. jedes Monats vorne, seitlich und hinten
  const photoDates = [];
  for (let month = monthKeyOf(start); `${month}-02` <= end; month = shiftMonth(month, 1)) photoDates.push(`${month}-02`);
  const photos = photoDates.flatMap((date) => ['vorne', 'seitlich', 'hinten'].map((view) => ({ date, view, progress: progressOf(date) })));

  return { start, end, workouts, pushups, body, recipeViews, photos };
}

// --- Fotos zeichnen (Browser) ----------------------------------------------------------

function drawFigure(g, w, h, view, progress) {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#262c35');
  bg.addColorStop(1, '#101317');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  const cx = w / 2;
  const waist = lerp(118, 98, progress) * (view === 'seitlich' ? 0.62 : 1);
  const chest = (view === 'seitlich' ? 82 : 150) + progress * 8;
  g.fillStyle = view === 'hinten' ? '#7c8794' : '#8e9aa8';
  // Kopf
  g.beginPath();
  g.arc(cx, 150, 46, 0, Math.PI * 2);
  g.fill();
  // Rumpf
  g.beginPath();
  g.moveTo(cx - chest, 230);
  g.quadraticCurveTo(cx - chest - 10, 330, cx - waist, 470);
  g.lineTo(cx - waist + 6, 560);
  g.lineTo(cx + waist - 6, 560);
  g.lineTo(cx + waist, 470);
  g.quadraticCurveTo(cx + chest + 10, 330, cx + chest, 230);
  g.quadraticCurveTo(cx, 200, cx - chest, 230);
  g.fill();
  // Beine
  g.fillRect(cx - waist + 8, 560, waist - 14, 220);
  g.fillRect(cx + 6, 560, waist - 14, 220);
  if (view !== 'seitlich') {
    // Arme
    g.save();
    g.lineCap = 'round';
    g.strokeStyle = g.fillStyle;
    g.lineWidth = 34 + progress * 6;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + side * (chest - 8), 250);
      g.lineTo(cx + side * (chest + 22), 420);
      g.lineTo(cx + side * (chest + 18), 540);
      g.stroke();
    }
    g.restore();
  }
}

function photoImage({ date, view, progress }) {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 800;
  const g = canvas.getContext('2d');
  drawFigure(g, 600, 800, view, progress);
  g.fillStyle = '#b4f03c';
  g.font = '700 30px system-ui, sans-serif';
  g.fillText('TESTFOTO', 28, 52);
  g.fillStyle = '#f2f4f7';
  g.font = '500 26px system-ui, sans-serif';
  const [y, m, d] = date.split('-');
  g.fillText(`${view} · ${d}.${m}.${y}`, 28, 770);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.8);

  const small = fitSize(600, 800, THUMB_SIZE);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = small.width;
  thumbCanvas.height = small.height;
  thumbCanvas.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
  const thumb = thumbCanvas.toDataURL('image/jpeg', THUMB_QUALITY);
  canvas.width = 0;
  thumbCanvas.width = 0;
  return { dataUrl, thumb, width: 600, height: 800, bytes: dataUrl.length + thumb.length };
}

// --- Speichern und Löschen ----------------------------------------------------------

export async function getDemoInfo() {
  return getSetting(DEMO_SETTING, null);
}

/**
 * Testdaten erzeugen. weightKg = Gewicht aus dem Profil (Startpunkt fürs Gewicht).
 * recipeIds = ids der Rezepte (für «angeschaut»). Gibt eine Zusammenfassung zurück.
 */
export async function createDemoData({ weightKg, recipeIds = [], now = Date.now() }) {
  if (await getDemoInfo()) throw new Error('Es gibt bereits Testdaten. Bitte zuerst löschen.');
  const [pushupDays, bodyEntries, recipeViews, achievements, reviewSeen] = await Promise.all([
    getAll('pushups'),
    getAll('body'),
    getAll('recipeViews'),
    getSetting(ACHIEVEMENTS_SETTING, null),
    getSetting(REVIEW_SEEN_KEY, null),
  ]);
  const plan = planDemoData({
    now,
    weightKg,
    recipeIds,
    existing: {
      pushupDates: new Set(pushupDays.map((d) => d.date)),
      bodyDates: new Set(bodyEntries.map((e) => e.date)),
      recipeViewIds: new Set(recipeViews.map((v) => v.id)),
    },
  });

  // Fotos vorher zeichnen: eine Transaktion für alles → die Erfolge werden einmal geprüft und gefeiert
  const photos = plan.photos.map((photo, i) => {
    const image = photoImage(photo);
    const id = `demo_p_${photo.date}_${photo.view}`;
    return {
      meta: {
        id,
        date: photo.date,
        view: photo.view,
        note: 'Testfoto',
        width: image.width,
        height: image.height,
        bytes: image.bytes,
        thumb: image.thumb,
        createdAt: keyToTime(photo.date) + 8 * HOUR + i * 1000,
        demo: true,
      },
      image: { id, dataUrl: image.dataUrl },
    };
  });

  const db = await openDB();
  const tx = db.transaction([...DATA_STORES, 'settings'], 'readwrite');
  const done = transactionDone(tx);
  // Merken, was vorher war (für das Löschen)
  tx.objectStore('settings').put({
    key: DEMO_SETTING,
    value: { createdAt: now, from: plan.start, to: plan.end, achievementsBefore: achievements, reviewSeenBefore: reviewSeen },
  });
  for (const w of plan.workouts) tx.objectStore('workouts').put(w);
  for (const d of plan.pushups) tx.objectStore('pushups').put(d);
  for (const e of plan.body) tx.objectStore('body').put(e);
  for (const v of plan.recipeViews) tx.objectStore('recipeViews').put(v);
  for (const { meta, image } of photos) {
    tx.objectStore(PHOTOS).put(meta);
    tx.objectStore(PHOTO_IMAGES).put(image);
  }
  await done;
  notifyDataChange('*');
  return {
    workouts: plan.workouts.length,
    pushupDays: plan.pushups.length,
    bodyEntries: plan.body.length,
    photos: photos.length,
    recipeViews: plan.recipeViews.length,
  };
}

/** Alle Testdaten entfernen und Erfolge/Rückblick-Hinweis zurücksetzen (eine Transaktion) */
export async function deleteDemoData() {
  const info = await getDemoInfo();
  const [workouts, pushupDays, bodyEntries, recipeViews, photos] = await Promise.all(['workouts', 'pushups', 'body', 'recipeViews', PHOTOS].map((store) => getAll(store)));

  const db = await openDB();
  const tx = db.transaction([...DATA_STORES, 'settings'], 'readwrite');
  const done = transactionDone(tx);
  for (const w of workouts.filter((x) => x.demo)) tx.objectStore('workouts').delete(w.id);
  for (const day of pushupDays) {
    if (!day.rounds?.some((r) => r.demo)) continue;
    // Selbst eingetragene Runden an einem Testtag bleiben
    const rounds = day.rounds.filter((r) => !r.demo);
    if (rounds.length) tx.objectStore('pushups').put({ ...day, rounds });
    else tx.objectStore('pushups').delete(day.date);
  }
  for (const e of bodyEntries.filter((x) => x.demo)) tx.objectStore('body').delete(e.date);
  for (const v of recipeViews.filter((x) => x.demo)) tx.objectStore('recipeViews').delete(v.id);
  for (const p of photos.filter((x) => x.demo)) {
    tx.objectStore(PHOTOS).delete(p.id);
    tx.objectStore(PHOTO_IMAGES).delete(p.id);
  }
  const settings = tx.objectStore('settings');
  if (info) {
    if (info.achievementsBefore) settings.put({ key: ACHIEVEMENTS_SETTING, value: info.achievementsBefore });
    else settings.delete(ACHIEVEMENTS_SETTING);
    if (info.reviewSeenBefore) settings.put({ key: REVIEW_SEEN_KEY, value: info.reviewSeenBefore });
    else settings.delete(REVIEW_SEEN_KEY);
  }
  settings.delete(DEMO_SETTING);
  await done;
  notifyDataChange('*');
}
