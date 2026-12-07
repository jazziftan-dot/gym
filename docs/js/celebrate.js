// Feier, wenn ein Erfolg freigeschaltet wird: Fenster mit Medaille, kurzer Animation und Vibration.
//
// Vibration: navigator.vibrate gibt es nur auf Android. iOS (ab 18) gibt beim Umschalten eines
// <input type="checkbox" switch> ein kurzes haptisches Feedback – das wird hier als Ersatz
// versucht. Ob es spürbar ist, hängt von iOS-Version und Einstellungen ab (kein Fehler, wenn nicht).

import { ACHIEVEMENT_CATEGORIES } from './achievements.js';
import { formatDate } from './format.js';
import { icons } from './icons.js';
import { esc } from './ui.js';

const MAX_LISTED = 4;

/** Medaille als HTML: Kategorie-Symbol und Kurzwert (z. B. «30»), gesperrt grau mit Schloss */
export function medalHtml(badge, { size = '' } = {}) {
  const category = ACHIEVEMENT_CATEGORIES.find((c) => c.id === badge.category);
  const state = badge.unlocked ? 'medal--on' : 'medal--off';
  return `
    <span class="medal ${state} ${size ? `medal--${size}` : ''}" aria-hidden="true">
      <span class="medal__icon">${icons[category?.icon] ?? icons.trophy}</span>
      <span class="medal__short">${esc(badge.short)}</span>
      ${badge.unlocked ? '' : `<span class="medal__lock">${icons.lock}</span>`}
    </span>`;
}

/** Kurzes haptisches Feedback (Android: Vibration, iOS 18+: Schalter-Haptik, sonst nichts) */
export function haptic(pattern = [40, 60, 40, 60, 90]) {
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
      return;
    }
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.append(input);
    document.head.append(label);
    label.click();
    label.remove();
  } catch {
    // ohne Vibration geht es auch
  }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let open = null;
let pending = [];

/**
 * Neu freigeschaltete Badges feiern.
 * retroactive = aus bereits vorhandenen Daten erkannt (erster Start nach dem Update, Import).
 * onShowAll = Knopf «Alle Erfolge» (z. B. navigate('erfolge')).
 */
export function celebrate(badges, { retroactive = false, onShowAll } = {}) {
  if (!badges?.length) return;
  // Läuft schon eine Feier: neue Badges danach zeigen
  if (open) {
    pending.push(...badges);
    return;
  }

  const lead = badges[0];
  const many = badges.length > 1;
  const title = retroactive
    ? many
      ? `${badges.length} Erfolge freigeschaltet`
      : 'Erfolg freigeschaltet'
    : many
      ? `${badges.length} neue Erfolge!`
      : 'Neuer Erfolg!';
  const intro = retroactive ? 'Aus deinen bisherigen Daten erkannt.' : '';
  const listed = badges.slice(0, MAX_LISTED);
  const rest = badges.length - listed.length;

  const dialog = document.createElement('dialog');
  dialog.className = 'celebrate';
  dialog.setAttribute('aria-labelledby', 'celebrate-title');
  dialog.innerHTML = `
    <div class="celebrate__panel">
      <div class="celebrate__stage" aria-hidden="true">
        <span class="celebrate__burst">${Array.from({ length: 14 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>
        ${medalHtml({ ...lead, unlocked: true }, { size: 'xl' })}
      </div>
      <h2 class="celebrate__title" id="celebrate-title">${esc(title)}</h2>
      ${intro ? `<p class="celebrate__intro">${intro}</p>` : ''}
      <ul class="celebrate__list">
        ${listed
          .map(
            (badge) => `
          <li class="celebrate__item">
            ${many ? medalHtml({ ...badge, unlocked: true }, { size: 'sm' }) : ''}
            <span class="celebrate__text">
              <strong>${esc(badge.title)}</strong>
              ${many ? '' : `<span>${esc(badge.text)}</span>`}
              ${retroactive && badge.at ? `<span class="celebrate__date">Erreicht am ${formatDate(badge.at)}</span>` : ''}
            </span>
          </li>`,
          )
          .join('')}
      </ul>
      ${rest > 0 ? `<p class="celebrate__more">und ${rest} weitere</p>` : ''}
      <div class="celebrate__actions">
        <button type="button" class="btn btn--primary btn--block" data-action="close">Weiter</button>
        ${onShowAll ? `<button type="button" class="btn btn--ghost btn--block" data-action="all">Alle Erfolge ansehen</button>` : ''}
      </div>
    </div>`;
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('[data-action="close"]').focus({ preventScroll: true });
  open = dialog;

  if (!reducedMotion()) dialog.classList.add('celebrate--animate');
  haptic(retroactive ? [30, 50, 30] : undefined);

  const close = (then) => {
    if (dialog.dataset.closing) return;
    dialog.dataset.closing = '1';
    const finish = () => {
      dialog.close();
      dialog.remove();
      open = null;
      then?.();
      if (pending.length) {
        const next = pending;
        pending = [];
        celebrate(next, { onShowAll });
      }
    };
    if (reducedMotion()) {
      finish();
      return;
    }
    dialog.classList.add('celebrate--closing');
    setTimeout(finish, 180);
  };

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'close') close();
    if (action === 'all') close(onShowAll);
  });
  // Seitenwechsel (z. B. Zurück-Geste) schliesst die Feier
  window.addEventListener('hashchange', () => close(), { once: true });
}
