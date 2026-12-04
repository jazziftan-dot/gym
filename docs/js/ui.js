// Kleine UI-Helfer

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
export function showToast(message, { actionLabel, onAction, duration = 3000 } = {}) {
  const el = document.getElementById('toast');
  clearTimeout(toastTimer);
  el.innerHTML = `<span class="toast__text">${esc(message)}</span>`;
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
