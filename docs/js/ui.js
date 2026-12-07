// Kleine UI-Helfer

import { formatNumber, formatRange } from './format.js';

/** Text sicher in HTML einsetzen */
export function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

let toastTimer;

/**
 * Kurze Meldung über der Tab-Leiste.
 * duration: 0 = bleibt stehen, bis sie ersetzt oder per Button geschlossen wird.
 */
export function showToast(message, { actionLabel, onAction, duration = 3000, icon = '' } = {}) {
  const el = document.getElementById('toast');
  clearTimeout(toastTimer);
  el.innerHTML = `${icon ? `<span class="toast__icon">${icon}</span>` : ''}<span class="toast__text">${esc(message)}</span>`;
  if (actionLabel) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn--primary';
    button.textContent = actionLabel;
    button.addEventListener('click', () => {
      hideToast();
      onAction?.();
    });
    el.append(button);
  }
  el.hidden = false;
  if (duration) toastTimer = setTimeout(hideToast, duration);
}

export function hideToast() {
  clearTimeout(toastTimer);
  document.getElementById('toast').hidden = true;
}

/** Karte für Tabs, die noch gebaut werden */
export function placeholder({ icon, title, text, items = [] }) {
  return `
    <section class="card placeholder">
      <div class="placeholder__icon">${icon}</div>
      <h2 class="placeholder__title">${esc(title)}</h2>
      <p class="placeholder__text">${esc(text)}</p>
      ${items.length ? `<ul class="placeholder__list">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
      <div><span class="badge">In Arbeit</span></div>
    </section>`;
}

/** Tagesbedarf (Ergebnis von calculateTargets) */
export function targetsHtml(targets) {
  return `
    <div class="stats">
      <div class="stat">
        <span class="stat__label">Kalorien</span>
        <span class="stat__value">${formatRange(targets.kcal)}<small>kcal</small></span>
      </div>
      <div class="stat">
        <span class="stat__label">Protein</span>
        <span class="stat__value">${formatRange(targets.protein)}<small>g</small></span>
      </div>
    </div>
    <dl class="kv kv--compact">
      <div><dt>Fett</dt><dd>${formatRange(targets.fat)} g</dd></div>
      <div><dt>Kohlenhydrate</dt><dd>ca. ${formatNumber(targets.carbs)} g</dd></div>
      <div><dt>Wasser</dt><dd>ca. ${formatNumber(targets.waterL, 1)} l</dd></div>
    </dl>`;
}

// --- Formular-Bausteine -------------------------------------------------------

/** Zahlenfeld mit Einheit rechts (inputmode: 'numeric' oder 'decimal') */
export function numberField({ name, label, unit, value = '', inputmode }) {
  const id = `field-${name}`;
  return `
    <div class="field" data-field="${name}">
      <label class="field__label" for="${id}">${esc(label)}</label>
      <div class="input-wrap">
        <input class="input" id="${id}" name="${name}" type="text" inputmode="${inputmode}"
          ${inputmode === 'numeric' ? 'pattern="[0-9]*"' : ''} autocomplete="off" enterkeyhint="next"
          value="${esc(value)}" aria-describedby="${id}-error">
        <span class="input-wrap__unit">${esc(unit)}</span>
      </div>
      <p class="field__error" id="${id}-error" hidden></p>
    </div>`;
}

/** Datumsfeld (Wert «YYYY-MM-DD»); max verhindert Tage in der Zukunft */
export function dateField({ name, label, value = '', max = '' }) {
  const id = `field-${name}`;
  return `
    <div class="field" data-field="${name}">
      <label class="field__label" for="${id}">${esc(label)}</label>
      <input class="input input--date" id="${id}" name="${name}" type="date" value="${esc(value)}" ${max ? `max="${esc(max)}"` : ''}
        aria-describedby="${id}-error">
      <p class="field__error" id="${id}-error" hidden></p>
    </div>`;
}

/** Einzeiliges Textfeld */
export function textField({ name, label, value = '', placeholder = '', maxlength = 60 }) {
  const id = `field-${name}`;
  return `
    <div class="field" data-field="${name}">
      <label class="field__label" for="${id}">${esc(label)}</label>
      <input class="input input--text" id="${id}" name="${name}" type="text" autocomplete="off" autocapitalize="sentences"
        enterkeyhint="done" maxlength="${maxlength}" placeholder="${esc(placeholder)}" value="${esc(value)}"
        aria-describedby="${id}-error">
      <p class="field__error" id="${id}-error" hidden></p>
    </div>`;
}

/** Mehrzeiliges Textfeld */
export function textAreaField({ name, label, value = '', placeholder = '', rows = 4, maxlength = 4000 }) {
  const id = `field-${name}`;
  return `
    <div class="field" data-field="${name}">
      <label class="field__label" for="${id}">${esc(label)}</label>
      <textarea class="input input--textarea" id="${id}" name="${name}" rows="${rows}" maxlength="${maxlength}" autocapitalize="sentences"
        placeholder="${esc(placeholder)}" aria-describedby="${id}-error">${esc(value)}</textarea>
      <p class="field__error" id="${id}-error" hidden></p>
    </div>`;
}

/** Auswahl als grosse Karten (Radio-Buttons). options: [{ id, label, hint? }] */
export function choiceGroup({ name, legend, options, value, columns = 1, hideLegend = false }) {
  return `
    <fieldset class="field choices ${columns === 2 ? 'choices--2' : ''}" data-field="${name}">
      <legend class="field__label ${hideLegend ? 'visually-hidden' : ''}">${esc(legend)}</legend>
      <div class="choices__list">
        ${options
          .map(
            (option) => `
          <label class="choice">
            <input class="choice__input visually-hidden" type="radio" name="${name}" value="${esc(option.id)}" ${option.id === value ? 'checked' : ''}>
            <span class="choice__body">
              <span class="choice__title">${esc(option.label)}</span>
              ${option.hint ? `<span class="choice__hint">${esc(option.hint)}</span>` : ''}
            </span>
          </label>`,
          )
          .join('')}
      </div>
      <p class="field__error" hidden></p>
    </fieldset>`;
}

/** Fehlermeldungen { feldname: text } an die Felder (data-field) schreiben */
export function renderErrors(form, errors) {
  for (const field of form.querySelectorAll('[data-field]')) {
    const message = errors[field.dataset.field];
    const errorEl = field.querySelector('.field__error');
    if (!errorEl) continue;
    field.classList.toggle('field--invalid', Boolean(message));
    errorEl.textContent = message ?? '';
    errorEl.hidden = !message;
    field.querySelector('.input')?.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}

/** Rücksprung-Pfad aus der Adresse prüfen: nur App-interne Pfade wie «verlauf/woche?w=2026-11-30» */
export function safePath(value, fallback) {
  return value && /^[a-z][\w/%.-]*(\?[\w=&%.-]*)?$/i.test(value) ? value : fallback;
}

/** Umschalter (Segmente) als Links: items [{ id, label, href }] */
export function segmentLinks(items, current, label) {
  return `
    <nav class="segments" aria-label="${esc(label)}">
      ${items.map((item) => `<a class="segment" href="${esc(item.href)}" ${item.id === current ? 'aria-current="page"' : ''}>${esc(item.label)}</a>`).join('')}
    </nav>`;
}
