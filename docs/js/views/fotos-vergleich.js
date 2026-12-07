// Zwei Progress-Fotos vergleichen (#/fotos/vergleich?vorher=<id>&nachher=<id>)
//
// Beide Bilder liegen übereinander; der Schieberegler zeigt links «Vorher» und rechts «Nachher».
// Ohne Angabe: ältestes und neuestes Foto derselben Ansicht (defaultComparePair). Vorher ist immer
// das ältere Foto. Gewicht und Bauchumfang vom Tag des Fotos (oder bis 3 Tage daneben).

import { listBodyEntries } from '../body.js';
import { formatDate, formatNumber } from '../format.js';
import { icons } from '../icons.js';
import { getPhotoImage, listPhotos } from '../photo-store.js';
import { BODY_NEAR_DAYS, compareStats, defaultComparePair, orderPair, PHOTO_VIEWS, photoViewLabel } from '../photos.js';
import { openSheet } from '../sheet.js';
import { keyToTime } from '../tracking.js';
import { esc } from '../ui.js';
import { fillThumbs, thumbHtml } from './fotos-teile.js';

const dateText = (photo) => formatDate(keyToTime(photo.date));
const number = (value) => formatNumber(value, value % 1 ? 1 : 0);

export async function renderCompare(root, ctx, { query }) {
  ctx.setTitle('Vergleich');
  ctx.setBack('fotos');
  const [photos, bodyEntries] = await Promise.all([listPhotos(), listBodyEntries()]);
  const byId = new Map(photos.map((p) => [p.id, p]));

  if (photos.length < 2) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Zu wenige Fotos</h2>
        <p class="card__text">Für einen Vergleich brauchst du mindestens zwei Fotos.</p>
        <a class="btn btn--primary btn--block" href="#/fotos/neu">${icons.camera}<span>Foto aufnehmen</span></a>
      </section>`;
    return;
  }

  // Auswahl aus der Adresse, sonst Vorschlag
  let pair = defaultComparePair(photos);
  const wanted = { before: byId.get(query.get('vorher')), after: byId.get(query.get('nachher')) };
  if (wanted.after && !wanted.before) {
    // Nur «nachher» gewählt (vom Foto aus): ältestes Foto derselben Ansicht davor, sonst irgendein anderes
    const partner = [...photos].reverse().find((p) => p.view === wanted.after.view && p.id !== wanted.after.id)
      ?? photos.find((p) => p.id !== wanted.after.id);
    pair = orderPair(partner, wanted.after);
  } else if (wanted.before && wanted.after && wanted.before.id !== wanted.after.id) {
    pair = orderPair(wanted.before, wanted.after);
  }

  root.innerHTML = `
    <div class="compare-pick" data-ref="picks"></div>
    <div class="compare" data-ref="compare" style="--pos:50%">
      <img class="compare__img" data-ref="before" alt="">
      <img class="compare__img compare__img--after" data-ref="after" alt="">
      <div class="compare__line" aria-hidden="true"><span class="compare__knob">${icons.compare}</span></div>
      <span class="compare__tag compare__tag--before" aria-hidden="true">Vorher</span>
      <span class="compare__tag compare__tag--after" aria-hidden="true">Nachher</span>
      <input class="compare__range" type="range" min="0" max="100" value="50" step="1" data-ref="range"
        aria-label="Überblendung: links Vorher, rechts Nachher">
    </div>
    <section class="card" data-ref="stats"></section>`;

  const $ = (ref) => root.querySelector(`[data-ref="${ref}"]`);
  const $compare = $('compare');

  const setPos = (percent) => {
    const value = Math.min(100, Math.max(0, percent));
    $compare.style.setProperty('--pos', `${value}%`);
    $('range').value = String(Math.round(value));
  };

  const draw = () => {
    const { before, after } = pair;
    history.replaceState(null, '', `#/fotos/vergleich?vorher=${encodeURIComponent(before.id)}&nachher=${encodeURIComponent(after.id)}`);
    $('picks').innerHTML = ['before', 'after'].map((role) => {
      const photo = pair[role];
      return `
        <button type="button" class="compare-pick__btn" data-pick="${role}" aria-label="${role === 'before' ? 'Vorher' : 'Nachher'}-Foto wählen: ${esc(photoViewLabel(photo.view))}, ${esc(dateText(photo))}">
          ${thumbHtml(photo, { label: false })}
          <span class="compare-pick__text">
            <small>${role === 'before' ? 'Vorher' : 'Nachher'}</small>
            <strong>${esc(dateText(photo))}</strong>
            <span>${esc(photoViewLabel(photo.view))}</span>
          </span>
        </button>`;
    }).join('');
    fillThumbs($('picks'), photos);

    // Gleiches Seitenverhältnis wie das Vorher-Foto; das Nachher-Foto wird mittig eingepasst
    $compare.style.aspectRatio = `${before.width} / ${before.height}`;
    for (const role of ['before', 'after']) {
      const img = $(role);
      img.src = pair[role].thumb;
      img.alt = `${role === 'before' ? 'Vorher' : 'Nachher'}: ${photoViewLabel(pair[role].view)}, ${dateText(pair[role])}`;
      const id = pair[role].id;
      getPhotoImage(id).then((dataUrl) => {
        if (dataUrl && pair[role].id === id) img.src = dataUrl;
      });
    }
    $('stats').innerHTML = statsHtml(compareStats(before, after, bodyEntries), before, after);
  };

  // Ziehen auf dem Bild (waagrecht); senkrecht scrollt die Seite weiter (touch-action: pan-y)
  let dragging = false;
  const fromEvent = (event) => {
    const rect = $compare.getBoundingClientRect();
    setPos(((event.clientX - rect.left) / rect.width) * 100);
  };
  $compare.addEventListener('pointerdown', (event) => {
    if (event.target === $('range')) return;
    dragging = true;
    $compare.setPointerCapture?.(event.pointerId);
    fromEvent(event);
  });
  $compare.addEventListener('pointermove', (event) => dragging && fromEvent(event));
  const stop = () => {
    dragging = false;
  };
  $compare.addEventListener('pointerup', stop);
  $compare.addEventListener('pointercancel', stop);
  $('range').addEventListener('input', (event) => setPos(Number(event.target.value)));

  $('picks').addEventListener('click', (event) => {
    const button = event.target.closest('[data-pick]');
    if (button) choosePhoto(button.dataset.pick);
  });

  function choosePhoto(role) {
    const current = pair[role];
    const other = pair[role === 'before' ? 'after' : 'before'];
    const sheet = openSheet({ title: role === 'before' ? 'Vorher-Foto wählen' : 'Nachher-Foto wählen' });
    const groups = PHOTO_VIEWS.map((view) => ({ view, list: photos.filter((p) => p.view === view.id && p.id !== other.id) })).filter((g) => g.list.length);
    sheet.body.innerHTML = groups.map((g) => `
      <h3 class="sheet__section">${g.view.label}</h3>
      <div class="photo-grid">
        ${g.list.map((p) => `
          <button type="button" class="photo-grid__item${p.id === current.id ? ' is-selected' : ''}" data-id="${esc(p.id)}" aria-pressed="${p.id === current.id}">
            ${thumbHtml(p, { label: false })}
            <span>${esc(dateText(p))}</span>
          </button>`).join('')}
      </div>`).join('');
    fillThumbs(sheet.body, photos);
    sheet.body.addEventListener('click', (event) => {
      const item = event.target.closest('[data-id]');
      if (!item) return;
      pair = orderPair(byId.get(item.dataset.id), other);
      sheet.close();
      draw();
    });
  }

  draw();
}

function statsHtml(stats, before, after) {
  const row = (label, field, unit) => {
    const { before: a, after: b, delta } = stats[field];
    if (!a && !b) return `<div class="diff"><span class="diff__label">${label}</span><span class="diff__value diff__value--none">nicht gemessen</span></div>`;
    const near = (found) => (found && !found.exact ? '≈ ' : '');
    const values = `${a ? `${near(a)}${number(a.value)}` : '–'} → ${b ? `${near(b)}${number(b.value)}` : '–'} ${unit}`;
    const deltaText = delta === null ? '–' : `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${number(Math.abs(delta))} ${unit}`;
    return `
      <div class="diff">
        <span class="diff__label">${label}</span>
        <span class="diff__value">${deltaText}</span>
        <span class="diff__detail">${values}</span>
      </div>`;
  };
  const sameView = before.view === after.view;
  return `
    <h2 class="card__title">Unterschied</h2>
    <div class="diff-grid">
      <div class="diff">
        <span class="diff__label">Zeitraum</span>
        <span class="diff__value">${stats.days} ${stats.days === 1 ? 'Tag' : 'Tage'}</span>
        <span class="diff__detail">${esc(dateText(before))} → ${esc(dateText(after))}</span>
      </div>
      ${row('Gewicht', 'weightKg', 'kg')}
      ${row('Bauchumfang', 'waistCm', 'cm')}
    </div>
    <p class="hint">Werte vom Tag des Fotos; «≈» = Messung bis ${BODY_NEAR_DAYS} Tage daneben.${sameView ? '' : ' Tipp: Für einen fairen Vergleich zwei Fotos mit derselben Ansicht wählen.'}</p>`;
}
