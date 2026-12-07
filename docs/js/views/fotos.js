// Progress-Fotos (ohne eigenen Tab, gehört zu Home)
//   #/fotos                      Zeitstrahl aller Fotos (Filter nach Ansicht)
//   #/fotos/neu                  Foto aufnehmen oder wählen (fotos-form.js)
//   #/fotos/foto/<id>            ein Foto mit Datum, Gewicht, Bauchumfang und Notiz
//   #/fotos/bearbeiten/<id>      Datum, Ansicht, Notiz ändern (fotos-form.js)
//   #/fotos/vergleich?vorher=&nachher=   zwei Fotos überlagern (fotos-vergleich.js)

import { listBodyEntries } from '../body.js';
import { LOCALE } from '../config.js';
import { formatDate, formatNumber, relativeDay } from '../format.js';
import { icons } from '../icons.js';
import { deletePhoto, getPhoto, getPhotoImage, listPhotos } from '../photo-store.js';
import { bodyValueFor, PHOTO_VIEWS, photoTimeline, photoViewLabel } from '../photos.js';
import { keyToTime } from '../tracking.js';
import { esc, showToast } from '../ui.js';
import { renderPhotoForm } from './fotos-form.js';
import { bodyText, fillThumbs, thumbHtml } from './fotos-teile.js';
import { renderCompare } from './fotos-vergleich.js';

// Filter bleibt erhalten, solange die App offen ist
let viewFilter = 'alle';

const monthFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
const dayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit' });

export async function render(root, ctx, { params, query }) {
  const [sub, id] = params;
  if (sub === 'neu') return renderPhotoForm(root, ctx, { query });
  if (sub === 'bearbeiten') return renderPhotoForm(root, ctx, { id, query });
  if (sub === 'vergleich') return renderCompare(root, ctx, { query });
  if (sub === 'foto') return renderPhoto(root, ctx, id);
  return renderTimeline(root, ctx);
}

const privacyHint = `<p class="hint hint--icon">${icons.lock}<span>Deine Fotos bleiben auf diesem Gerät. Ins Backup kommen sie nur, wenn du es in den Einstellungen einschaltest.</span></p>`;

async function renderTimeline(root, ctx) {
  ctx.setTitle('Progress-Fotos');
  ctx.setBack('home');
  const [photos, bodyEntries] = await Promise.all([listPhotos(), listBodyEntries()]);

  if (!photos.length) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Noch keine Fotos</h2>
        <p class="card__text">Fotos zeigen Fortschritte, die die Waage nicht sieht. Am besten einmal pro Monat: vorne, seitlich und hinten – mit gleichem Licht, gleicher Pose und gleichem Abstand.</p>
        <a class="btn btn--primary btn--block" href="#/fotos/neu">${icons.camera}<span>Erstes Foto aufnehmen</span></a>
      </section>
      ${privacyHint}`;
    return;
  }

  root.innerHTML = `
    <div class="button-row">
      <a class="btn btn--primary" href="#/fotos/neu">${icons.plus}<span>Foto</span></a>
      ${photos.length >= 2 ? `<a class="btn btn--secondary" href="#/fotos/vergleich">${icons.compare}<span>Vergleichen</span></a>` : ''}
    </div>
    <div class="segments segments--sub" role="group" aria-label="Ansicht filtern">
      ${[{ id: 'alle', label: 'Alle' }, ...PHOTO_VIEWS].map((v) => `<button type="button" class="segment" data-filter="${v.id}" aria-pressed="${v.id === viewFilter}">${v.label}</button>`).join('')}
    </div>
    <div data-ref="timeline"></div>
    ${privacyHint}`;

  const draw = () => {
    const shown = viewFilter === 'alle' ? photos : photos.filter((p) => p.view === viewFilter);
    const $timeline = root.querySelector('[data-ref="timeline"]');
    $timeline.innerHTML = shown.length
      ? `<ol class="timeline">
          ${photoTimeline(shown).map((month) => `
            <li class="timeline__month">
              <h2 class="timeline__title">${esc(monthFormat.format(keyToTime(`${month.key}-15`)))}</h2>
              <ol class="timeline__days">
                ${month.days.map((day) => {
                  const body = bodyText(bodyEntries, day.date);
                  const notes = day.photos.filter((p) => p.note);
                  return `
                    <li class="timeline__day">
                      <div class="timeline__head">
                        <strong>${esc(dayFormat.format(keyToTime(day.date)))}</strong>
                        ${body ? `<span>${esc(body)}</span>` : ''}
                      </div>
                      <div class="photo-row">${day.photos.map((p) => thumbHtml(p, { href: `#/fotos/foto/${encodeURIComponent(p.id)}` })).join('')}</div>
                      ${notes.map((p) => `<p class="timeline__note">${notes.length > 1 ? `<span>${photoViewLabel(p.view)}:</span> ` : ''}${esc(p.note)}</p>`).join('')}
                    </li>`;
                }).join('')}
              </ol>
            </li>`).join('')}
        </ol>`
      : `<p class="empty">Keine Fotos mit der Ansicht «${esc(photoViewLabel(viewFilter))}».</p>`;
    fillThumbs($timeline, shown);
  };

  root.addEventListener('click', (event) => {
    const filter = event.target.closest('[data-filter]');
    if (!filter) return;
    viewFilter = filter.dataset.filter;
    root.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === filter)));
    draw();
  });
  draw();
}

async function renderPhoto(root, ctx, id) {
  ctx.setBack('fotos');
  const [photo, bodyEntries] = await Promise.all([getPhoto(id), listBodyEntries()]);
  if (!photo) {
    ctx.setTitle('Foto');
    root.innerHTML = `<section class="card"><h2 class="card__title">Foto nicht gefunden</h2><p class="card__text">Dieses Foto gibt es nicht mehr.</p><a class="btn btn--secondary btn--block" href="#/fotos">Zu allen Fotos</a></section>`;
    return;
  }
  ctx.setTitle(`${photoViewLabel(photo.view)}, ${formatDate(keyToTime(photo.date))}`);
  const value = (field, unit) => {
    const found = bodyValueFor(bodyEntries, photo.date, field);
    if (!found) return '–';
    const text = `${formatNumber(found.value, found.value % 1 ? 1 : 0)} ${unit}`;
    return found.exact ? text : `${text} (Messung vom ${formatDate(keyToTime(found.date))})`;
  };

  root.innerHTML = `
    <figure class="photo-full" style="aspect-ratio:${photo.width} / ${photo.height}">
      <img alt="${esc(photoViewLabel(photo.view))}, ${esc(formatDate(keyToTime(photo.date)))}" data-ref="image">
    </figure>
    <section class="card">
      <dl class="kv">
        <div><dt>Datum</dt><dd>${esc(formatDate(keyToTime(photo.date)))} (${esc(relativeDay(keyToTime(photo.date)))})</dd></div>
        <div><dt>Ansicht</dt><dd>${esc(photoViewLabel(photo.view))}</dd></div>
        <div><dt>Gewicht</dt><dd>${esc(value('weightKg', 'kg'))}</dd></div>
        <div><dt>Bauchumfang</dt><dd>${esc(value('waistCm', 'cm'))}</dd></div>
      </dl>
      ${photo.note ? `<p class="photo-note">${esc(photo.note)}</p>` : ''}
    </section>
    <div class="stack">
      <a class="btn btn--primary btn--block" href="#/fotos/vergleich?nachher=${encodeURIComponent(photo.id)}">${icons.compare}<span>Vergleichen</span></a>
      <a class="btn btn--secondary btn--block" href="#/fotos/bearbeiten/${encodeURIComponent(photo.id)}">${icons.edit}<span>Bearbeiten</span></a>
      <button type="button" class="btn btn--ghost btn--danger btn--block" data-action="delete">${icons.trash}<span>Foto löschen</span></button>
    </div>`;

  const $img = root.querySelector('[data-ref="image"]');
  $img.src = photo.thumb; // sofort etwas zeigen, dann das grosse Bild
  getPhotoImage(photo.id).then((dataUrl) => {
    if (dataUrl) $img.src = dataUrl;
  });

  root.querySelector('[data-action="delete"]').addEventListener('click', async () => {
    if (!window.confirm('Dieses Foto löschen? Das lässt sich nicht rückgängig machen.')) return;
    await deletePhoto(photo.id);
    showToast('Foto gelöscht.');
    ctx.navigate('fotos');
  });
}
