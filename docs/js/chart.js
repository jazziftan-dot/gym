// Liniendiagramm (SVG) für den Verlauf einer Kennzahl: eine Reihe, Fadenkreuz mit Tooltip.
// Antippen oder mit dem Finger waagrecht streichen zeigt den Wert des nächsten Punkts;
// mit der Tastatur: Pfeiltasten. Alle Werte stehen zusätzlich in der Liste darunter.

import { LOCALE } from './config.js';
import { esc } from './ui.js';

const W = 340;
const H = 210;
const M = { top: 26, right: 18, bottom: 30, left: 46 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

/** «Schöne» Achsenwerte zwischen min und max (etwa count Stück) */
export function niceTicks(min, max, count = 4) {
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.1);
    min -= pad;
    max += pad;
  }
  const rough = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

const tickFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const compactFormat = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 });
const formatTick = (v) => (Math.abs(v) >= 10000 ? compactFormat.format(v) : tickFormat.format(v));

/**
 * points: [{ x: Zeitstempel, y: Zahl }] (ältere zuerst)
 * formatValue(y) → «62.5 kg», formatDate(x) → «03.12.2026», title → Name der Kennzahl
 * Gibt ein Element zurück, das direkt eingehängt werden kann.
 */
export function lineChart({ points, formatValue, formatDate, title }) {
  const wrap = document.createElement('div');
  wrap.className = 'chart';
  if (points.length === 0) {
    wrap.innerHTML = '<p class="chart__empty">Noch keine Daten.</p>';
    return wrap;
  }

  const ys = points.map((p) => p.y);
  const ticks = niceTicks(Math.max(0, Math.min(...ys)), Math.max(...ys));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const x0 = points[0].x;
  const x1 = points[points.length - 1].x;
  const sx = (x) => (x1 === x0 ? M.left + PW / 2 : M.left + ((x - x0) / (x1 - x0)) * PW);
  const sy = (y) => M.top + PH - ((y - yMin) / (yMax - yMin)) * PH;
  const coords = points.map((p) => ({ ...p, cx: sx(p.x), cy: sy(p.y) }));

  const sameYear = new Date(x0).getFullYear() === new Date(x1).getFullYear();
  const axisDate = new Intl.DateTimeFormat(LOCALE, sameYear ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: '2-digit' });

  const line = coords.map((c, i) => `${i ? 'L' : 'M'}${c.cx.toFixed(1)},${c.cy.toFixed(1)}`).join('');
  const baseY = M.top + PH;
  const area = coords.length > 1 ? `${line}L${coords.at(-1).cx.toFixed(1)},${baseY}L${coords[0].cx.toFixed(1)},${baseY}Z` : '';

  // Beschriftung nur am letzten Punkt und am Bestwert (falls woanders)
  const last = coords.at(-1);
  const best = coords.reduce((a, b) => (b.y > a.y ? b : a));
  const labels = [last];
  if (best !== last && Math.abs(best.cx - last.cx) > 70) labels.push(best);
  const showAllMarkers = coords.length <= 24;

  const label = (c) => {
    const anchor = c.cx > W - M.right - 30 ? 'end' : c.cx < M.left + 30 ? 'start' : 'middle';
    return `<text class="chart__label" x="${c.cx.toFixed(1)}" y="${(c.cy - 10).toFixed(1)}" text-anchor="${anchor}">${esc(formatValue(c.y))}</text>`;
  };

  const first = coords[0];
  wrap.innerHTML = `
    <svg class="chart__svg" viewBox="0 0 ${W} ${H}" tabindex="0" role="img"
      aria-label="${esc(`${title}: ${coords.length === 1 ? formatValue(first.y) : `von ${formatValue(first.y)} (${formatDate(first.x)}) auf ${formatValue(last.y)} (${formatDate(last.x)}), Bestwert ${formatValue(best.y)}`}`)}">
      ${ticks
        .map(
          (t) => `
        <line class="chart__grid" x1="${M.left}" x2="${W - M.right}" y1="${sy(t).toFixed(1)}" y2="${sy(t).toFixed(1)}"/>
        <text class="chart__tick" x="${M.left - 8}" y="${(sy(t) + 4).toFixed(1)}" text-anchor="end">${formatTick(t)}</text>`,
        )
        .join('')}
      <line class="chart__axis" x1="${M.left}" x2="${W - M.right}" y1="${baseY}" y2="${baseY}"/>
      <text class="chart__tick" x="${first.cx.toFixed(1)}" y="${H - 8}" text-anchor="${coords.length === 1 ? 'middle' : 'start'}">${axisDate.format(first.x)}</text>
      ${coords.length > 1 ? `<text class="chart__tick" x="${last.cx.toFixed(1)}" y="${H - 8}" text-anchor="end">${axisDate.format(last.x)}</text>` : ''}
      ${area ? `<path class="chart__area" d="${area}"/>` : ''}
      ${coords.length > 1 ? `<path class="chart__line" d="${line}"/>` : ''}
      ${coords
        .filter((c) => showAllMarkers || c === last || c === best)
        .map((c) => `<circle class="chart__dot" cx="${c.cx.toFixed(1)}" cy="${c.cy.toFixed(1)}" r="4"/>`)
        .join('')}
      ${labels.map(label).join('')}
      <g class="chart__focus" data-ref="focus" visibility="hidden">
        <line class="chart__crosshair" y1="${M.top - 6}" y2="${baseY}"/>
        <circle class="chart__dot chart__dot--active" r="6"/>
      </g>
      <rect class="chart__hit" x="${M.left - 12}" y="0" width="${PW + 24}" height="${H}"/>
    </svg>
    <div class="chart__tooltip" data-ref="tooltip" hidden>
      <strong data-ref="tip-value"></strong>
      <span data-ref="tip-date"></span>
    </div>`;

  const svg = wrap.querySelector('svg');
  const focus = wrap.querySelector('[data-ref="focus"]');
  const tooltip = wrap.querySelector('[data-ref="tooltip"]');
  let current = -1;

  const show = (index) => {
    current = Math.max(0, Math.min(coords.length - 1, index));
    const c = coords[current];
    focus.setAttribute('visibility', 'visible');
    focus.querySelector('line').setAttribute('x1', c.cx);
    focus.querySelector('line').setAttribute('x2', c.cx);
    focus.querySelector('circle').setAttribute('cx', c.cx);
    focus.querySelector('circle').setAttribute('cy', c.cy);
    wrap.querySelector('[data-ref="tip-value"]').textContent = formatValue(c.y);
    wrap.querySelector('[data-ref="tip-date"]').textContent = formatDate(c.x);
    tooltip.hidden = false;
    tooltip.style.left = `${Math.min(85, Math.max(15, (c.cx / W) * 100))}%`;
    // Nie den untersuchten Punkt verdecken: liegt er oben, kommt der Tooltip nach unten
    tooltip.classList.toggle('chart__tooltip--below', c.cy < M.top + PH / 2);
  };
  const hide = () => {
    current = -1;
    focus.setAttribute('visibility', 'hidden');
    tooltip.hidden = true;
  };
  const nearest = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    let index = 0;
    coords.forEach((c, i) => {
      if (Math.abs(c.cx - x) < Math.abs(coords[index].cx - x)) index = i;
    });
    return index;
  };

  svg.addEventListener('pointerdown', (event) => show(nearest(event.clientX)));
  svg.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || event.buttons) show(nearest(event.clientX));
  });
  svg.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') hide();
  });
  svg.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(current < 0 ? coords.length - 1 : current + (event.key === 'ArrowRight' ? 1 : -1));
    }
    if (event.key === 'Escape') hide();
  });
  svg.addEventListener('blur', hide);
  return wrap;
}
