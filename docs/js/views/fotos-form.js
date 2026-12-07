// Progress-Foto hinzufügen (#/fotos/neu) oder bearbeiten (#/fotos/bearbeiten/<id>)
//
// Das Foto wird sofort nach der Auswahl verkleinert (max. 1600 px, JPEG 80 %) und erst beim
// Speichern abgelegt. Gewicht und Bauchumfang landen im Store 'body' (gleicher Tag) – so zeigt
// auch Home den Wert, und ein später nachgetragener Wert erscheint beim Foto.

import { listBodyEntries, saveBodyValues } from '../body.js';
import { formatNumber } from '../format.js';
import { icons } from '../icons.js';
import { addPhoto, getPhoto, getPhotoImage, listPhotos, processImage, updatePhotoMeta } from '../photo-store.js';
import { NOTE_MAX, nextMissingView, PHOTO_VIEWS, validatePhotoMeta } from '../photos.js';
import { todayKey, validateBodyInput } from '../tracking.js';
import { dateField, numberField, renderErrors, showToast, textAreaField } from '../ui.js';

export async function renderPhotoForm(root, ctx, { id = null } = {}) {
  const editing = Boolean(id);
  ctx.setTitle(editing ? 'Foto bearbeiten' : 'Neues Foto');
  ctx.setBack(editing ? `fotos/foto/${encodeURIComponent(id)}` : 'fotos');
  const today = todayKey();
  const [photos, bodyEntries, photo] = await Promise.all([listPhotos(), listBodyEntries(), editing ? getPhoto(id) : null]);
  if (editing && !photo) {
    root.innerHTML = `<section class="card"><h2 class="card__title">Foto nicht gefunden</h2><a class="btn btn--secondary btn--block" href="#/fotos">Zu allen Fotos</a></section>`;
    return;
  }

  const date = photo?.date ?? today;
  const bodyOn = (day) => bodyEntries.find((e) => e.date === day) ?? {};
  const fmt = (value) => (typeof value === 'number' ? formatNumber(value, value % 1 ? 1 : 0) : '');
  let image = null; // Ergebnis von processImage

  root.innerHTML = `
    <form class="stack" novalidate data-ref="form">
      <section class="card photo-pick" data-field="image">
        <div class="photo-pick__preview" data-ref="preview" ${editing ? '' : 'hidden'}><img alt="Vorschau" data-ref="preview-img"></div>
        ${editing ? '' : `
        <div class="photo-pick__buttons" data-ref="pick">
          <label class="btn btn--primary btn--block">
            ${icons.camera}<span data-ref="camera-label">Foto aufnehmen</span>
            <input type="file" accept="image/*" capture="environment" class="visually-hidden" data-ref="camera">
          </label>
          <label class="btn btn--secondary btn--block">
            ${icons.image}<span>Aus Galerie wählen</span>
            <input type="file" accept="image/*" class="visually-hidden" data-ref="gallery">
          </label>
        </div>
        <p class="photo-pick__status" data-ref="status" aria-live="polite"></p>
        <p class="field__error" hidden></p>`}
      </section>

      <section class="card">
        <fieldset class="field" data-field="view">
          <legend class="field__label">Ansicht</legend>
          <div class="segments segments--radio">
            ${PHOTO_VIEWS.map((v) => `
              <label class="segment">
                <input type="radio" name="view" value="${v.id}" class="visually-hidden" ${v.id === (photo?.view ?? nextMissingView(photos, date)) ? 'checked' : ''}>
                <span>${v.label}</span>
              </label>`).join('')}
          </div>
          <p class="field__error" hidden></p>
        </fieldset>
        ${dateField({ name: 'date', label: 'Datum', value: date, max: today })}
        <div class="field-row">
          ${numberField({ name: 'weightKg', label: 'Gewicht', unit: 'kg', value: fmt(bodyOn(date).weightKg), inputmode: 'decimal' })}
          ${numberField({ name: 'waistCm', label: 'Bauchumfang', unit: 'cm', value: fmt(bodyOn(date).waistCm), inputmode: 'decimal' })}
        </div>
        <p class="hint">Gewicht und Bauchumfang vom selben Tag – sie werden auch bei «Körper» gespeichert. Bauchumfang ist freiwillig.</p>
        ${textAreaField({ name: 'note', label: 'Notiz (freiwillig)', value: photo?.note ?? '', rows: 3, maxlength: NOTE_MAX, placeholder: 'z. B. morgens, nüchtern, gleiches Licht' })}
      </section>

      <button type="submit" class="btn btn--primary btn--block btn--xl" data-ref="save">${icons.check}<span>${editing ? 'Änderungen speichern' : 'Foto speichern'}</span></button>
    </form>`;

  const form = root.querySelector('[data-ref="form"]');
  const $ = (ref) => root.querySelector(`[data-ref="${ref}"]`);
  const touched = new Set(); // Felder, die der Nutzer selbst geändert hat

  if (editing) {
    $('preview-img').src = photo.thumb;
    getPhotoImage(photo.id).then((dataUrl) => dataUrl && ($('preview-img').src = dataUrl));
  }

  const onFile = async (input) => {
    const file = input.files?.[0];
    input.value = ''; // dieselbe Datei soll erneut wählbar sein
    if (!file) return;
    const $error = root.querySelector('[data-field="image"] .field__error');
    $error.hidden = true;
    $('status').textContent = 'Foto wird verkleinert …';
    try {
      image = await processImage(file);
      $('preview-img').src = image.dataUrl;
      $('preview').hidden = false;
      $('status').textContent = `${image.width} × ${image.height} px, ca. ${formatNumber(Math.round(image.bytes / 1024))} KB`;
      $('camera-label').textContent = 'Anderes Foto aufnehmen';
    } catch (err) {
      $('status').textContent = '';
      $error.textContent = err.message;
      $error.hidden = false;
    }
  };
  if (!editing) {
    $('camera').addEventListener('change', (e) => onFile(e.target));
    $('gallery').addEventListener('change', (e) => onFile(e.target));
  }

  form.addEventListener('input', (event) => {
    if (event.target.name === 'weightKg' || event.target.name === 'waistCm') touched.add(event.target.name);
  });

  // Anderes Datum: Werte dieses Tages vorschlagen (solange nicht selbst eingetippt), fehlende Ansicht wählen
  form.elements.date.addEventListener('change', () => {
    const day = form.elements.date.value;
    for (const field of ['weightKg', 'waistCm']) {
      if (!touched.has(field)) form.elements[field].value = fmt(bodyOn(day)[field]);
    }
    if (!editing) {
      const view = nextMissingView(photos, day);
      form.querySelector(`input[name="view"][value="${view}"]`).checked = true;
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const raw = Object.fromEntries(new FormData(form));
    const meta = validatePhotoMeta(raw, today);
    const errors = { ...meta.errors };
    if (!editing && !image) errors.image = 'Bitte zuerst ein Foto aufnehmen oder wählen.';

    // Gewicht/Bauchumfang: nur prüfen, wenn etwas eingetragen ist
    const bodyRaw = {};
    for (const field of ['weightKg', 'waistCm']) if (String(raw[field] ?? '').trim()) bodyRaw[field] = raw[field];
    const body = Object.keys(bodyRaw).length ? validateBodyInput(bodyRaw) : { values: {}, errors: {} };
    Object.assign(errors, body.errors);

    renderErrors(form, errors);
    if (Object.keys(errors).length) {
      root.querySelector('.field--invalid')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const $save = $('save');
    $save.disabled = true;
    try {
      // Nur geänderte Werte schreiben (sonst bekäme der Tag ohne Grund ein neues updatedAt)
      const existing = bodyOn(meta.value.date);
      const changed = Object.fromEntries(Object.entries(body.values).filter(([field, value]) => existing[field] !== value));
      if (Object.keys(changed).length) await saveBodyValues(meta.value.date, changed);
      if (editing) {
        await updatePhotoMeta(photo.id, meta.value);
        showToast('Foto gespeichert.');
        ctx.navigate(`fotos/foto/${encodeURIComponent(photo.id)}`);
      } else {
        await addPhoto(meta.value, image);
        const missing = PHOTO_VIEWS.filter((v) => v.id !== meta.value.view && !photos.some((p) => p.date === meta.value.date && p.view === v.id));
        showToast(missing.length ? `Foto gespeichert. Noch offen: ${missing.map((v) => v.label.toLowerCase()).join(', ')}.` : 'Foto gespeichert.');
        ctx.navigate('fotos');
      }
    } catch (err) {
      console.error(err);
      showToast(err.message, { duration: 6000 });
      $save.disabled = false;
    }
  });
}

