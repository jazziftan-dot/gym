// Körperbild für die Muskel-Heatmap (SVG-Text, rein, ohne Browser)
//
// Vorder- und Rückseite, je 200 × 440. Gezeichnet wird die linke Bildhälfte, die rechte ist gespiegelt.
// Jeder Muskel ist eine Gruppe <g data-muscle="<id>" data-level="0–4">, die Farbe kommt aus styles.css.

import { esc } from './ui.js';

const WIDTH = 200;
const HEIGHT = 440;
const MIRROR = `matrix(-1 0 0 1 ${WIDTH} 0)`;

// Umriss (Kopf, Hals, Hände, Knie, Füsse bleiben in der Grundfarbe)
const SILHOUETTE = [
  'M100 60 L90 60 C80 66 70 68 62 70 C50 72 43 80 42 92 C40 108 40 130 40 150 C38 165 34 185 31 205',
  'C29 220 28 232 29 242 C28 252 30 262 36 266 C42 268 46 260 46 250 C46 246 46 243 46 242',
  'C49 225 54 200 57 180 C59 168 61 160 62 150 C64 135 66 120 67 106 C69 125 72 150 73 175',
  'C74 195 72 212 70 226 C66 250 65 285 69 320 C70 332 72 342 72 350 C68 368 69 390 76 410',
  'C74 418 72 426 76 432 L94 432 C95 424 93 416 90 410 C94 390 95 368 92 350 C93 340 94 330 95 320',
  'C98 290 99 262 100 244 Z',
].join(' ');

const SHOULDER_SIDE = 'M62 71 C51 73 45 80 44 92 C43 102 43 110 45 116 C48 106 50 96 53 88 C56 80 59 75 62 71 Z';
const UPPER_ARM = 'M65 105 C59 112 52 117 46 120 C43 132 42 146 44 158 C50 162 57 160 60 154 C62 140 64 120 65 105 Z';
const FOREARM = 'M44 164 C40 182 35 205 32 236 L45 238 C48 214 53 190 58 166 C53 170 48 169 44 164 Z';

/** Muskelflächen der linken Bildhälfte; Reihenfolge = Zeichenreihenfolge */
const FRONT = [
  ['trapez', 'M91 61 C84 65 76 67 68 69 C76 72 84 72 92 67 Z'],
  ['schulter-seite', SHOULDER_SIDE],
  ['schulter-vorne', 'M64 71 C60 76 56 82 54 90 C51 99 48 108 46 117 C53 114 60 108 65 101 C68 92 70 82 72 73 C69 72 67 71 64 71 Z'],
  ['brust', 'M74 73 C72 84 70 94 68 103 C74 113 86 117 98 114 L98 72 C90 70 82 71 74 73 Z'],
  ['bizeps', UPPER_ARM],
  ['unterarme', FOREARM],
  ['seitlicher-bauch', 'M75 117 C72 114 70 111 69 108 C71 128 73 152 73 176 C73 196 72 208 71 220 C75 221 79 221 82 220 C79 186 76 150 75 117 Z'],
  ['bauch', 'M98 119 C90 120 83 119 78 117 C78 150 80 186 84 220 C89 227 94 231 98 233 Z'],
  ['quadrizeps', 'M72 232 C67 258 67 292 71 324 C77 332 86 333 93 326 C97 298 98 270 98 248 C90 243 80 238 72 232 Z'],
  ['waden', 'M73 354 C70 370 71 390 77 406 L88 406 C92 388 93 370 91 354 C85 358 78 358 73 354 Z'],
];

const BACK = [
  ['trapez', 'M92 57 C88 64 80 68 66 71 C74 76 82 84 86 94 C90 106 94 120 98 136 L98 57 Z'],
  ['schulter-seite', SHOULDER_SIDE],
  ['schulter-hinten', 'M64 72 C60 76 56 82 54 90 C51 99 48 108 46 117 C53 114 60 108 66 102 C72 96 77 91 82 88 C79 81 72 75 64 72 Z'],
  ['trizeps', UPPER_ARM],
  ['unterarme', FOREARM],
  ['latissimus', 'M68 106 C72 101 78 96 85 98 C89 110 92 124 93 138 C92 152 89 168 84 186 C80 182 76 178 73 174 C72 150 70 126 68 106 Z'],
  ['unterer-ruecken', 'M98 140 C97 150 95 162 92 174 C90 182 88 188 87 193 C88 204 90 214 92 221 L98 221 Z'],
  ['seitlicher-bauch', 'M73 180 C77 184 81 188 84 192 C85 203 87 213 89 221 L72 221 C73 208 73 194 73 180 Z'],
  ['gesaess', 'M71 228 C67 242 67 260 73 272 C81 279 91 279 98 275 L98 230 C90 228 80 228 71 228 Z'],
  ['beinbeuger', 'M72 280 C68 298 69 316 73 332 C79 338 88 338 93 332 C97 314 98 296 98 283 C90 285 80 285 72 280 Z'],
  ['waden', 'M73 352 C67 366 68 386 76 404 C80 408 86 408 89 404 C95 386 95 366 91 352 C85 356 78 356 73 352 Z'],
];

export const BODY_SIDES = [
  { id: 'vorne', label: 'Vorne', shapes: FRONT },
  { id: 'hinten', label: 'Hinten', shapes: BACK },
];

/** Auf welcher Seite ist der Muskel zu sehen? (bevorzugt vorne) */
export function sideOfMuscle(id) {
  return BODY_SIDES.find((side) => side.shapes.some(([muscle]) => muscle === id))?.id ?? 'vorne';
}

/**
 * SVG einer Körperseite.
 *   muscles: Map id → { label, level, text } (text = Wert für die Bildschirmleser, z. B. «12 Sätze»)
 *   selected: id des gewählten Muskels (wird umrandet)
 */
export function bodySvg(sideId, muscles, { selected = null, interactive = true } = {}) {
  const side = BODY_SIDES.find((s) => s.id === sideId) ?? BODY_SIDES[0];
  // Gewählter Muskel zuletzt zeichnen, damit sein Rand oben liegt
  const shapes = [...side.shapes].sort(([a], [b]) => (a === selected) - (b === selected));
  const groups = shapes
    .map(([id, d]) => {
      const info = muscles.get(id) ?? { label: id, level: 0, text: '' };
      const attrs = interactive
        ? ` role="button" tabindex="0" aria-label="${esc(info.label)}: ${esc(info.text)}" aria-pressed="${id === selected}"`
        : '';
      return `<g class="body__muscle${id === selected ? ' is-selected' : ''}" data-muscle="${id}" data-level="${info.level}"${attrs}>
        <path d="${d}"/><path d="${d}" transform="${MIRROR}"/>
      </g>`;
    })
    .join('');
  return `
    <svg class="body__svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" ${interactive ? '' : 'aria-hidden="true"'} role="${interactive ? 'group' : 'img'}" aria-label="Körper ${side.label.toLowerCase()}">
      <g class="body__base">
        <ellipse cx="100" cy="32" rx="19" ry="23"/>
        <rect x="90" y="46" width="20" height="18" rx="4"/>
        <path d="${SILHOUETTE}"/><path d="${SILHOUETTE}" transform="${MIRROR}"/>
      </g>
      ${groups}
    </svg>`;
}
