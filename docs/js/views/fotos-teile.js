// Bausteine für Progress-Fotos (Galerie, Vergleich, Home)

import { formatDate, formatNumber } from '../format.js';
import { bodyValueFor, photoViewLabel } from '../photos.js';
import { keyToTime } from '../tracking.js';
import { esc } from '../ui.js';

/** Gewicht/Bauchumfang eines Tages als kurzer Text, z. B. «80.4 kg · 91 cm» */
export function bodyText(entries, date, { near = false } = {}) {
  const parts = [];
  for (const [field, unit] of [['weightKg', 'kg'], ['waistCm', 'cm']]) {
    const found = bodyValueFor(entries, date, field, near ? undefined : 0);
    if (found) parts.push(`${near && !found.exact ? '≈ ' : ''}${formatNumber(found.value, found.value % 1 ? 1 : 0)} ${unit}`);
  }
  return parts.join(' · ');
}

/** Vorschaubilder erst nach dem Einfügen setzen (hält das HTML klein) */
export function fillThumbs(root, photos) {
  const byId = new Map(photos.map((p) => [p.id, p]));
  for (const img of root.querySelectorAll('img[data-thumb]')) {
    const photo = byId.get(img.dataset.thumb);
    if (photo?.thumb) img.src = photo.thumb;
  }
}

export function thumbHtml(photo, { href, label = true } = {}) {
  const alt = `${photoViewLabel(photo.view)}, ${formatDate(keyToTime(photo.date))}`;
  const inner = `<img data-thumb="${esc(photo.id)}" alt="${esc(alt)}" width="${photo.width}" height="${photo.height}" decoding="async">${
    label ? `<span class="photo-thumb__label">${photoViewLabel(photo.view)}</span>` : ''
  }`;
  return href ? `<a class="photo-thumb" href="${href}">${inner}</a>` : `<span class="photo-thumb">${inner}</span>`;
}
