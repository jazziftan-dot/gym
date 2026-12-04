// Profil-Formular: beim ersten Start als Willkommens-Bildschirm, danach über Einstellungen → Profil bearbeiten

import { importBackupInteractive } from '../backup.js';
import { icons } from '../icons.js';
import { ACTIVITY_LEVELS, GOALS, SEXES, calculateTargets } from '../nutrition.js';
import { getProfile, profileAge, saveProfile, validateProfileInput } from '../profile.js';
import { esc, showToast, targetsHtml } from '../ui.js';

export async function render(root, ctx) {
  const existing = await getProfile();
  const onboarding = !existing;
  const values = existing
    ? {
        sex: existing.sex,
        age: String(profileAge(existing)),
        heightCm: String(existing.heightCm),
        weightKg: String(existing.weightKg),
        activity: existing.activity,
        goal: existing.goal,
      }
    : {};

  root.innerHTML = `
    ${
      onboarding
        ? `<p class="intro">Gib kurz deine Daten ein. Die App schätzt daraus, wie viele Kalorien und wie viel Protein du pro Tag brauchst. Deine Daten bleiben nur auf diesem Gerät.</p>`
        : ''
    }
    <form class="page" novalidate data-ref="form">
      <section class="card">
        <h2 class="card__title">Über dich</h2>
        ${choiceGroup({ name: 'sex', legend: 'Geschlecht', options: SEXES, value: values.sex, columns: 2 })}
        ${numberField({ name: 'age', label: 'Alter', unit: 'Jahre', value: values.age, inputmode: 'numeric' })}
        ${numberField({ name: 'heightCm', label: 'Grösse', unit: 'cm', value: values.heightCm, inputmode: 'numeric' })}
        ${numberField({ name: 'weightKg', label: 'Gewicht', unit: 'kg', value: values.weightKg, inputmode: 'decimal' })}
      </section>

      <section class="card">
        <h2 class="card__title">Wie aktiv bist du?</h2>
        ${choiceGroup({ name: 'activity', legend: 'Aktivität', options: ACTIVITY_LEVELS, value: values.activity, hideLegend: true })}
      </section>

      <section class="card">
        <h2 class="card__title">Dein Ziel</h2>
        ${choiceGroup({ name: 'goal', legend: 'Ziel', options: GOALS, value: values.goal, hideLegend: true })}
      </section>

      <section class="card" aria-live="polite">
        <h2 class="card__title">Dein Tagesbedarf</h2>
        <div data-ref="preview"></div>
        <p class="hint">Eine Schätzung. Wenn sich dein Gewicht über 2–3 Wochen nicht wie gewünscht entwickelt, passe Aktivität oder Ziel an.</p>
      </section>

      <button type="submit" class="btn btn--primary btn--block">${onboarding ? 'Los geht’s' : 'Speichern'}</button>
      ${onboarding ? '' : '<button type="button" class="btn btn--secondary btn--block" data-action="cancel">Abbrechen</button>'}
    </form>

    ${
      onboarding
        ? `<section class="card">
            <h2 class="card__title">Neues iPhone?</h2>
            <p class="card__text">Wenn du schon eine Backup-Datei hast, kannst du alle Daten direkt wiederherstellen.</p>
            <button type="button" class="btn btn--secondary btn--block" data-action="import">${icons.upload}<span>Backup importieren</span></button>
          </section>`
        : ''
    }`;

  const form = root.querySelector('[data-ref="form"]');
  const preview = root.querySelector('[data-ref="preview"]');
  let showErrors = false;

  const update = () => {
    const { profile, errors } = validateProfileInput(Object.fromEntries(new FormData(form)));
    if (showErrors) renderErrors(form, errors);
    preview.innerHTML = profile
      ? targetsHtml(calculateTargets({ ...profile, age: profileAge(profile) }))
      : '<p class="card__text">Fülle alle Felder aus, dann siehst du hier deinen Bedarf.</p>';
  };

  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { profile, errors } = validateProfileInput(Object.fromEntries(new FormData(form)));
    showErrors = true;
    renderErrors(form, errors);
    if (!profile) {
      form.querySelector('.field--invalid')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    try {
      await saveProfile(profile);
    } catch (err) {
      console.error(err);
      showToast(`Speichern fehlgeschlagen: ${err.message}`, { duration: 5000 });
      return;
    }
    if (onboarding) {
      ctx.navigate('home');
    } else {
      showToast('Profil gespeichert.');
      ctx.navigate('einstellungen');
    }
  });

  root.querySelector('[data-action="cancel"]')?.addEventListener('click', () => ctx.navigate('einstellungen'));
  root.querySelector('[data-action="import"]')?.addEventListener('click', () => importBackupInteractive(ctx));
}

function numberField({ name, label, unit, value = '', inputmode }) {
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

function choiceGroup({ name, legend, options, value, columns = 1, hideLegend = false }) {
  return `
    <fieldset class="field choices ${columns === 2 ? 'choices--2' : ''}" data-field="${name}">
      <legend class="field__label ${hideLegend ? 'visually-hidden' : ''}">${esc(legend)}</legend>
      <div class="choices__list">
        ${options
          .map(
            (option) => `
          <label class="choice">
            <input class="choice__input visually-hidden" type="radio" name="${name}" value="${option.id}" ${option.id === value ? 'checked' : ''}>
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

function renderErrors(form, errors) {
  for (const field of form.querySelectorAll('[data-field]')) {
    const message = errors[field.dataset.field];
    const errorEl = field.querySelector('.field__error');
    field.classList.toggle('field--invalid', Boolean(message));
    errorEl.textContent = message ?? '';
    errorEl.hidden = !message;
    field.querySelector('.input')?.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}
