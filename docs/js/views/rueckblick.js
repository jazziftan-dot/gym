// Monatsrückblick: alles Wichtige eines abgeschlossenen Monats auf einem Bildschirm (für einen Screenshot),
// darunter die vollständige Liste der Rekorde. Rechenregeln: review.js.
//   #/rueckblick                 letzter abgeschlossener Monat
//   #/rueckblick/YYYY-MM         bestimmter Monat (?zurueck=<pfad> für den Zurück-Knopf)

import { getUnlockedMap } from '../achievement-store.js';
import { listBodyEntries } from '../body.js';
import { medalHtml } from '../celebrate.js';
import { getSetting, setSetting } from '../db.js';
import { listExercises } from '../exercises.js';
import { formatDayMonth, formatDuration, formatMetric, formatNumber } from '../format.js';
import { icons } from '../icons.js';
import { listPhotos } from '../photo-store.js';
import { getPushupGoal, listPushupDays } from '../pushups.js';
import { availableMonths, buildReview, isValidMonthKey, monthKeyOf, monthLabel, REVIEW_SEEN_KEY, shiftMonth } from '../review.js';
import { RECORD_KINDS } from '../stats.js';
import { keyToTime } from '../tracking.js';
import { esc, safePath } from '../ui.js';
import { listWorkouts } from '../workouts.js';
import { fillThumbs } from './fotos-teile.js';

const MAX_TILE_ROWS = 3;

/** Neu freigeschaltete Erfolge (z. B. die rückwirkende Prüfung beim App-Start) → Rückblick neu zeichnen */
let onAchievements = null;

export async function render(root, ctx, { params, query }) {
  const back = safePath(query.get('zurueck'), 'verlauf/kalender');
  ctx.setBack(back);

  window.removeEventListener('gym:achievements', onAchievements);
  onAchievements = () => {
    if (root.isConnected) ctx.refresh();
  };
  window.addEventListener('gym:achievements', onAchievements);

  const [workouts, exercises, pushupDays, pushupGoal, bodyEntries, photos, unlocked, seen] = await Promise.all([
    listWorkouts(),
    listExercises(),
    listPushupDays(),
    getPushupGoal(),
    listBodyEntries(),
    listPhotos(),
    getUnlockedMap(),
    getSetting(REVIEW_SEEN_KEY, null),
  ]);
  const data = { workouts, pushupDays, pushupGoal, bodyEntries, photos, unlocked };
  const months = availableMonths(data);

  if (!months.length) {
    const next = monthLabel(shiftMonth(monthKeyOf(Date.now()), 1), { year: false });
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Noch kein Rückblick</h2>
        <p class="card__text">Sobald ein Monat mit Trainings, Liegestützen, Gewicht oder Fotos abgeschlossen ist, erscheint hier dein Rückblick – frühestens Anfang ${esc(next)}.</p>
      </section>`;
    return;
  }

  const [requested] = params;
  const key = isValidMonthKey(requested) && months.includes(requested) ? requested : months[0];
  const index = months.indexOf(key);
  const older = months[index + 1] ?? null;
  const newer = months[index - 1] ?? null;
  const backQuery = `?zurueck=${encodeURIComponent(back)}`;

  const exercisesById = new Map(exercises.map((e) => [e.id, e]));
  const review = buildReview(key, { ...data, exerciseFor: (entry) => exercisesById.get(entry.exerciseId) ?? entry });

  // Angeschaut → Hinweis auf Home verschwindet (nur vorwärts, ältere Monate ändern nichts)
  if (!seen || key > seen) setSetting(REVIEW_SEEN_KEY, key).then(() => ctx.updateBadges());

  const monthName = monthLabel(key, { year: false });
  root.innerHTML = `
    <div class="pager review__pager">
      ${pagerLink(older && `#/rueckblick/${older}${backQuery}`, `Rückblick ${monthLabel(older ?? key)}`, icons.chevronLeft)}
      <div class="pager__label">
        <strong>${esc(review.label)}</strong>
      </div>
      ${pagerLink(newer && `#/rueckblick/${newer}${backQuery}`, `Rückblick ${monthLabel(newer ?? key)}`, icons.chevronRight)}
    </div>

    <div class="review" data-ref="review">
      ${trainingTile(review.training)}
      <div class="review__row">
        ${pushupTile(review.pushups)}
        ${weightTile(review.weight, monthName)}
      </div>
      <div class="review__row">
        ${musclesTile(review.muscles)}
        ${recordsTile(review.records)}
      </div>
      <div class="review__row">
        ${photosTile(review.photos)}
        ${achievementsTile(review.achievements)}
      </div>
    </div>

    ${recordsCard(review.records, monthName)}`;

  fillThumbs(root, [review.photos.before, review.photos.after].filter(Boolean));
}

function pagerLink(href, label, icon) {
  return href
    ? `<a class="icon-btn pager__btn" href="${href}" aria-label="${esc(label)}">${icon}</a>`
    : `<span class="icon-btn pager__btn" aria-hidden="true"></span>`;
}

const num = (value) => formatNumber(value, Number.isInteger(value) ? 0 : 1);

/** «▲ 13 %» / «▼ 5 %» / «±0 %» / «neu»; null → nichts (es gab vorher nichts und jetzt auch nicht) */
function changeHtml(change, current) {
  if (change === null) return current > 0 ? '<span class="review__change">neu</span>' : '<span class="review__change">–</span>';
  const icon = change > 0 ? icons.arrowUp : change < 0 ? icons.arrowDown : '';
  const text = `${change > 0 ? '+' : change < 0 ? '−' : '±'}${Math.abs(change)} %`;
  return `<span class="review__change">${icon}${text}</span>`;
}

function stat(value, label, change, current) {
  return `
    <div class="review__stat">
      <span class="review__value">${value}</span>
      <span class="review__label">${label}</span>
      ${changeHtml(change, current)}
    </div>`;
}

/** Trainingszeit kurz: «45 min», «7.5 h», «12 h» */
function shortDuration(seconds) {
  if (!seconds) return '0 min';
  if (seconds < 3600) return formatDuration(seconds);
  return `${num(Math.round((seconds / 3600) * 10) / 10)} h`;
}

function trainingTile(t) {
  return `
    <section class="review__tile review__tile--wide" aria-label="Training">
      <h2 class="review__title">${icons.dumbbell}Training <span class="review__hint">vs. Vormonat</span></h2>
      <div class="review__stats">
        ${stat(String(t.count), t.count === 1 ? 'Training' : 'Trainings', t.change.count, t.count)}
        ${stat(esc(shortDuration(t.durationSec)), 'Trainingszeit', t.change.durationSec, t.durationSec)}
        ${stat(formatNumber(t.volumeKg), 'kg Volumen', t.change.volumeKg, t.volumeKg)}
      </div>
    </section>`;
}

function pushupTile(p) {
  return `
    <section class="review__tile" aria-label="Liegestütze">
      <h2 class="review__title">${icons.flame}Liegestütze</h2>
      <p class="review__big">${formatNumber(p.total)}</p>
      <p class="review__sub">gesamt · ${p.activeDays} ${p.activeDays === 1 ? 'Tag' : 'Tage'}</p>
      <p class="review__big review__big--sm">${p.longestStreak} ${p.longestStreak === 1 ? 'Tag' : 'Tage'}</p>
      <p class="review__sub">längste Serie</p>
    </section>`;
}

function weightTile(w, monthName) {
  if (!w) {
    return `
      <section class="review__tile" aria-label="Gewicht">
        <h2 class="review__title">${icons.scale}Gewicht</h2>
        <p class="review__empty">Keine Messung im ${esc(monthName)}.</p>
      </section>`;
  }
  const diff = w.diff === 0 ? '±0 kg' : `${w.diff > 0 ? '+' : '−'}${num(Math.abs(w.diff))} kg`;
  const range = w.measurements > 1 ? `${num(w.start)} → ${num(w.end)} kg` : `${num(w.end)} kg, 1 Messung`;
  return `
    <a class="review__tile review__tile--link" href="#/home/koerper" aria-label="Gewicht: ${esc(range)}, Differenz ${esc(diff)} (Ø 7 Tage). Antippen für das Diagramm.">
      <h2 class="review__title">${icons.scale}Gewicht</h2>
      <p class="review__big">${diff}</p>
      <p class="review__sub">${range} <span class="review__hint">Ø 7 Tage</span></p>
      ${sparkline(w.points)}
    </a>`;
}

/** Kleines Diagramm: Messungen als graue Punkte, 7-Tage-Schnitt als Linie (Details: Antippen → Körper) */
function sparkline(points) {
  if (points.length < 2) return '';
  const W = 160;
  const H = 36;
  const P = 5;
  const values = points.flatMap((p) => [p.value, p.avg]);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < 1) {
    const mid = (max + min) / 2;
    min = mid - 0.5;
    max = mid + 0.5;
  }
  const t0 = keyToTime(points[0].date);
  const t1 = keyToTime(points.at(-1).date);
  const x = (date) => P + ((keyToTime(date) - t0) / (t1 - t0 || 1)) * (W - 2 * P);
  const y = (value) => P + (1 - (value - min) / (max - min)) * (H - 2 * P);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.avg).toFixed(1)}`).join('');
  const last = points.at(-1);
  return `
    <svg class="review__spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      ${points.map((p) => `<circle class="review__spark-dot" cx="${x(p.date).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="2.2"/>`).join('')}
      <path class="review__spark-line" d="${line}"/>
      <circle class="review__spark-end" cx="${x(last.date).toFixed(1)}" cy="${y(last.avg).toFixed(1)}" r="3.5"/>
    </svg>`;
}

function musclesTile(muscles) {
  return `
    <section class="review__tile" aria-label="Meisttrainierte Muskeln">
      <h2 class="review__title">${icons.chart}Muskeln <span class="review__hint">Sätze</span></h2>
      ${
        muscles.length
          ? `<ol class="review__list">${muscles
              .map((m) => `<li><span class="review__name">${esc(m.label)}</span><span class="review__num">${num(m.sets)}</span></li>`)
              .join('')}</ol>`
          : '<p class="review__empty">Kein Training.</p>'
      }
    </section>`;
}

/** Pro Übung der wichtigste Rekord (Reihenfolge wie in RECORD_KINDS: z. B. Gewicht vor 1-RM vor Volumen) */
function recordsByExercise(records) {
  const byExercise = new Map();
  for (const record of records) {
    const rank = (Object.values(RECORD_KINDS).find((list) => list.includes(record.kind)) ?? []).indexOf(record.kind);
    const current = byExercise.get(record.exerciseId);
    if (!current || rank < current.rank) byExercise.set(record.exerciseId, { ...record, rank });
  }
  return [...byExercise.values()];
}

function recordsTile(records) {
  const top = recordsByExercise(records);
  const shown = top.slice(0, MAX_TILE_ROWS);
  return `
    <section class="review__tile" aria-label="Neue Rekorde">
      <h2 class="review__title">${icons.trophy}Rekorde <span class="review__hint">${records.length}</span></h2>
      ${
        shown.length
          ? `<ul class="review__list">${shown
              .map((r) => `<li><span class="review__name">${esc(r.name)}</span><span class="review__num">${esc(formatMetric(r.value, r.kind.unit))}</span></li>`)
              .join('')}</ul>
`
          : '<p class="review__empty">Keine neuen Rekorde.</p>'
      }
    </section>`;
}

function photosTile({ before, after }) {
  const figure = (photo, label) => `
    <figure class="review__photo">
      <img data-thumb="${esc(photo.id)}" alt="${label}: ${formatDayMonth(keyToTime(photo.date))}" width="${photo.width}" height="${photo.height}" decoding="async">
      <figcaption><strong>${label}</strong> <span>${formatDayMonth(keyToTime(photo.date))}</span></figcaption>
    </figure>`;
  if (!before) {
    return `
      <section class="review__tile" aria-label="Fotos">
        <h2 class="review__title">${icons.camera}Fotos</h2>
        <p class="review__empty">Keine Fotos in diesem Monat.</p>
      </section>`;
  }
  const inner = `<div class="review__photos">${figure(before, after ? 'Vorher' : 'Foto')}${after ? figure(after, 'Nachher') : ''}</div>`;
  return after
    ? `<a class="review__tile review__tile--link" href="#/fotos/vergleich?vorher=${encodeURIComponent(before.id)}&amp;nachher=${encodeURIComponent(after.id)}" aria-label="Vorher-Nachher-Vergleich öffnen">
        <h2 class="review__title">${icons.compare}Fotos</h2>${inner}</a>`
    : `<section class="review__tile" aria-label="Fotos"><h2 class="review__title">${icons.camera}Foto</h2>${inner}</section>`;
}

function achievementsTile(badges) {
  return `
    <a class="review__tile review__tile--link" href="#/erfolge" aria-label="${badges.length} neue Erfolge – alle Erfolge ansehen">
      <h2 class="review__title">${icons.trophy}Erfolge <span class="review__hint">${badges.length}</span></h2>
      ${
        badges.length
          ? `<div class="review__medals">${badges.slice(-4).map((b) => medalHtml(b, { size: 'sm' })).join('')}</div>
             <p class="review__sub review__sub--clip">${esc(badges.at(-1).title)}${badges.length > 1 ? ` +${badges.length - 1}` : ''}</p>`
          : '<p class="review__empty">Keine neuen Erfolge.</p>'
      }
    </a>`;
}

function recordsCard(records, monthName) {
  if (!records.length) return '';
  return `
    <section class="card">
      <h2 class="card__title">Alle Rekorde im ${esc(monthName)}</h2>
      <ul class="record-list">
        ${records
          .map(
            (r) => `
          <li class="record-list__item">
            <span class="record-list__name">${esc(r.name)}</span>
            <span class="record-list__value">${esc(r.kind.label)}: <strong>${esc(formatMetric(r.value, r.kind.unit))}</strong>${r.previous > 0 ? ` (bisher ${esc(formatMetric(r.previous, r.kind.unit))})` : ''} · ${formatDayMonth(r.startedAt)}</span>
          </li>`,
          )
          .join('')}
      </ul>
    </section>`;
}
