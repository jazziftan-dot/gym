// Bottom Sheet: Inhalt von unten einblenden, ohne die aktuelle Seite zu verlassen (z. B. Anleitung im Training).
// Schliessen: Knopf, Tipp auf den abgedunkelten Hintergrund, nach unten wischen, Escape, Seitenwechsel.
// Technisch ein <dialog> (Fokus bleibt im Sheet, Escape funktioniert, liegt über Tab-Leiste und Meldungen).

import { icons } from './icons.js';
import { esc } from './ui.js';

let current = null;

/**
 * Sheet öffnen. body = HTML-Inhalt. Gibt { el, body, close } zurück.
 * onClose wird nach dem Schliessen aufgerufen.
 */
export function openSheet({ title, body = '', onClose } = {}) {
  current?.close({ animate: false });

  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  dialog.setAttribute('aria-labelledby', 'sheet-title');
  dialog.innerHTML = `
    <div class="sheet__panel" data-ref="panel">
      <div class="sheet__head" data-ref="drag">
        <span class="sheet__grab" aria-hidden="true"></span>
        <h2 class="sheet__title" id="sheet-title">${esc(title)}</h2>
        <button type="button" class="icon-btn sheet__close" data-action="sheet-close" aria-label="Schliessen">${icons.close}</button>
      </div>
      <div class="sheet__body" data-ref="body">${body}</div>
    </div>`;
  document.body.append(dialog);
  document.documentElement.classList.add('sheet-open');
  dialog.showModal();
  // Nicht gleich den Schliessen-Knopf fokussieren (sonst sieht man einen Fokusrahmen)
  dialog.querySelector('[data-ref="body"]').setAttribute('tabindex', '-1');
  dialog.querySelector('[data-ref="body"]').focus({ preventScroll: true });

  const panel = dialog.querySelector('[data-ref="panel"]');
  let closed = false;

  const finish = () => {
    dialog.close();
    dialog.remove();
    if (current === handle) current = null;
    if (!current) document.documentElement.classList.remove('sheet-open');
    window.removeEventListener('hashchange', onHashChange);
    onClose?.();
  };

  const close = ({ animate = true } = {}) => {
    if (closed) return;
    closed = true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!animate || reduced) {
      finish();
      return;
    }
    dialog.classList.add('sheet--closing');
    panel.style.transform = '';
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      finish();
    };
    panel.addEventListener('animationend', end, { once: true });
    setTimeout(end, 320); // falls keine Animation läuft
  };

  const onHashChange = () => close({ animate: false });
  window.addEventListener('hashchange', onHashChange);

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault(); // Escape: mit Animation schliessen
    close();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close(); // Tipp auf den Hintergrund
    if (event.target.closest('[data-action="sheet-close"]')) close();
  });

  // Nach unten wischen (am Kopf des Sheets)
  const drag = dialog.querySelector('[data-ref="drag"]');
  let startY = null;
  let startT = 0;
  let deltaY = 0;
  drag.addEventListener(
    'touchstart',
    (event) => {
      startY = event.touches[0].clientY;
      startT = Date.now();
      deltaY = 0;
      panel.style.transition = 'none';
    },
    { passive: true },
  );
  drag.addEventListener(
    'touchmove',
    (event) => {
      if (startY == null) return;
      deltaY = Math.max(0, event.touches[0].clientY - startY);
      panel.style.transform = `translateY(${deltaY}px)`;
    },
    { passive: true },
  );
  drag.addEventListener('touchend', () => {
    if (startY == null) return;
    startY = null;
    panel.style.transition = '';
    const fast = deltaY > 40 && Date.now() - startT < 250;
    if (deltaY > 110 || fast) close();
    else panel.style.transform = '';
  });

  const handle = { el: dialog, body: dialog.querySelector('[data-ref="body"]'), close };
  current = handle;
  return handle;
}

/** Offenes Sheet schliessen (falls vorhanden) */
export function closeSheet() {
  current?.close();
}
