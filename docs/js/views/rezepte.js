// Rezepte-Tab
//   #/rezepte          Liste mit Suche, Kategorien, Favoriten, Filter und Sortierung
//   #/rezepte/<id>     ein Rezept mit Portionenrechner (rezepte-detail.js)
// Suche, Filter und Scroll-Position bleiben erhalten, solange die App offen ist.

import { formatNumber } from '../format.js';
import { icons } from '../icons.js';
import { listFavoriteIds, loadRecipes, setFavorite } from '../recipe-store.js';
import {
  activeFilterCount,
  CATEGORIES,
  categoryLabel,
  DEFAULT_FILTERS,
  filterRecipes,
  KCAL_FILTERS,
  PROTEIN_FILTERS,
  SORTS,
  sortRecipes,
  TIME_FILTERS,
} from '../recipes.js';
import { esc, showToast } from '../ui.js';
import { renderRecipe } from './rezepte-detail.js';

const state = { ...DEFAULT_FILTERS, filtersOpen: false, scrollY: 0 };

export async function render(root, ctx, { params }) {
  if (params[0]) return renderRecipe(root, ctx, params[0]);
  return renderList(root, ctx);
}

async function renderList(root, ctx) {
  let data;
  let favorites;
  try {
    [data, favorites] = await Promise.all([loadRecipes(), listFavoriteIds()]);
  } catch (err) {
    root.innerHTML = loadError(err);
    root.querySelector('[data-action="retry"]').addEventListener('click', () => ctx.refresh());
    return;
  }
  const { recipes, invalid } = data;
  ctx.setScroll(state.scrollY);

  root.innerHTML = `
    <div class="search">
      <span class="search__icon">${icons.search}</span>
      <input class="input input--search" type="search" placeholder="Rezept oder Zutat suchen" aria-label="Rezepte suchen"
        autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" data-ref="search" value="${esc(state.query)}">
    </div>

    <nav class="chips" aria-label="Kategorie" data-ref="chips"></nav>

    <details class="filters" data-ref="filters" ${state.filtersOpen ? 'open' : ''}>
      <summary class="filters__summary">
        <span class="filters__title">Filter und Sortierung</span>
        <span class="filters__state" data-ref="filter-state"></span>
        <span class="filters__chevron">${icons.chevronRight}</span>
      </summary>
      <div class="filters__body">
        ${selectField('maxTime', 'Zeit', [['0', 'Alle'], ...TIME_FILTERS.map((v) => [String(v), `bis ${v} min`])])}
        ${selectField('minProtein', 'Protein', [['0', 'Alle'], ...PROTEIN_FILTERS.map((v) => [String(v), `ab ${v} g`])])}
        ${selectField('maxKcal', 'Kalorien', [['0', 'Alle'], ...KCAL_FILTERS.map((v) => [String(v), `bis ${v} kcal`])])}
        ${selectField('sort', 'Sortieren nach', SORTS.map((s) => [s.id, s.label]))}
        <button type="button" class="btn btn--ghost btn--block filters__reset" data-action="reset">Filter zurücksetzen</button>
      </div>
    </details>

    <p class="results-count" data-ref="count" aria-live="polite"></p>
    <div class="results" data-ref="results"></div>
    ${invalid.length ? invalidNotice(invalid) : ''}`;

  const $search = root.querySelector('[data-ref="search"]');
  const $results = root.querySelector('[data-ref="results"]');
  // Nur Favoriten zählen, deren Rezept es (noch) gibt
  const favoriteCount = () => recipes.filter((r) => favorites.has(r.id)).length;

  const paintChips = () => {
    const items = [
      { id: 'alle', label: 'Alle' },
      { id: 'favoriten', label: 'Favoriten', icon: icons.star, count: favoriteCount() },
      ...CATEGORIES,
    ];
    root.querySelector('[data-ref="chips"]').innerHTML = items
      .map(
        (c) => `
        <button type="button" class="chip ${c.icon ? 'chip--fav' : ''}" data-category="${c.id}" aria-pressed="${state.category === c.id}">
          ${c.icon ?? ''}<span>${esc(c.label)}</span>${c.count ? `<span class="chip__count">${c.count}</span>` : ''}
        </button>`,
      )
      .join('');
  };

  const paintFilterState = () => {
    const count = activeFilterCount(state);
    root.querySelector('[data-ref="filter-state"]').textContent = count ? `${count} aktiv` : '';
    for (const select of root.querySelectorAll('[data-filter]')) select.value = String(state[select.dataset.filter]);
  };

  const paintResults = () => {
    const list = sortRecipes(filterRecipes(recipes, state, favorites), state.sort);
    const grouped = state.sort === 'kategorie';
    const sortLabel = SORTS.find((s) => s.id === state.sort)?.label ?? '';
    root.querySelector('[data-ref="count"]').textContent =
      `${list.length} ${list.length === 1 ? 'Rezept' : 'Rezepte'}${grouped ? '' : ` · ${sortLabel}`}`;

    if (!list.length) {
      $results.innerHTML = emptyState(state, favoriteCount());
      return;
    }
    if (grouped) {
      $results.innerHTML = CATEGORIES.map((c) => {
        const items = list.filter((r) => r.category === c.id);
        if (!items.length) return '';
        return `
          <section class="group">
            <h2 class="group__title">${esc(c.label)} <span class="group__count">${items.length}</span></h2>
            <div class="recipe-list">${items.map((r) => recipeRow(r, favorites, false)).join('')}</div>
          </section>`;
      }).join('');
    } else {
      $results.innerHTML = `<div class="recipe-list">${list.map((r) => recipeRow(r, favorites, true)).join('')}</div>`;
    }
  };

  const update = () => {
    paintChips();
    paintFilterState();
    paintResults();
  };
  update();

  $search.addEventListener('input', () => {
    state.query = $search.value;
    paintResults();
  });
  $search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $search.blur(); // Tastatur schliessen
  });

  root.querySelector('[data-ref="filters"]').addEventListener('toggle', (event) => {
    state.filtersOpen = event.target.open;
  });

  root.addEventListener('change', (event) => {
    const key = event.target.dataset.filter;
    if (!key) return;
    state[key] = key === 'sort' ? event.target.value : Number(event.target.value);
    paintFilterState();
    paintResults();
  });

  root.addEventListener('click', async (event) => {
    const chip = event.target.closest('.chip');
    if (chip) {
      state.category = chip.dataset.category;
      paintChips();
      paintResults();
      return;
    }

    if (event.target.closest('[data-action="reset"]')) {
      Object.assign(state, { maxTime: 0, minProtein: 0, maxKcal: 0, sort: DEFAULT_FILTERS.sort });
      update();
      return;
    }

    if (event.target.closest('[data-action="reset-all"]')) {
      Object.assign(state, DEFAULT_FILTERS);
      $search.value = '';
      update();
      return;
    }

    const favButton = event.target.closest('[data-action="fav"]');
    if (favButton) {
      const { id } = favButton.dataset;
      const name = recipes.find((r) => r.id === id)?.name ?? '';
      const toggle = async (on) => {
        await setFavorite(id, on);
        if (on) favorites.add(id);
        else favorites.delete(id);
        paintChips();
        paintResults();
      };
      const on = !favorites.has(id);
      await toggle(on);
      if (on) showToast(`«${name}» bei den Favoriten gespeichert.`);
      else showToast(`«${name}» aus den Favoriten entfernt.`, { actionLabel: 'Rückgängig', duration: 5000, onAction: () => toggle(true) });
      return;
    }

    // Beim Öffnen eines Rezepts die Position merken (Zurück landet wieder hier)
    if (event.target.closest('.recipe-row__link')) state.scrollY = window.scrollY;
  });
}

function selectField(key, label, options) {
  const id = `filter-${key}`;
  return `
    <div class="field">
      <label class="field__label" for="${id}">${esc(label)}</label>
      <select class="input select" id="${id}" data-filter="${key}">
        ${options.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join('')}
      </select>
    </div>`;
}

function recipeRow(recipe, favorites, showCategory) {
  const fav = favorites.has(recipe.id);
  const { protein, kcal } = recipe.perServing;
  return `
    <div class="recipe-row" data-id="${esc(recipe.id)}">
      <a class="recipe-row__link" href="#/rezepte/${encodeURIComponent(recipe.id)}">
        <span class="recipe-row__title">${esc(recipe.name)}</span>
        <span class="recipe-row__meta">
          ${icons.clock}<span>${recipe.timeMin} min</span>
          ${showCategory ? `<span aria-hidden="true">·</span><span>${esc(categoryLabel(recipe.category))}</span>` : ''}
        </span>
        <span class="recipe-row__macros">
          <span class="macro"><strong>${formatNumber(protein)} g</strong> Protein</span>
          <span class="macro"><strong>${formatNumber(kcal)}</strong> kcal</span>
        </span>
      </a>
      <button type="button" class="fav-btn" data-action="fav" data-id="${esc(recipe.id)}" aria-pressed="${fav}"
        aria-label="${esc(`${recipe.name} als Favorit`)}">${icons.star}</button>
    </div>`;
}

function emptyState(filters, favoriteCount) {
  if (filters.category === 'favoriten' && favoriteCount === 0) {
    return `
      <section class="card empty-card">
        <div class="empty-card__icon">${icons.star}</div>
        <p class="card__text">Noch keine Favoriten. Tippe in der Liste oder im Rezept auf den Stern, um ein Rezept hier zu sammeln.</p>
      </section>`;
  }
  return `
    <section class="card empty-card">
      <p class="card__text">Keine Rezepte gefunden. Versuche es mit weniger Filtern oder einem anderen Suchbegriff.</p>
      <button type="button" class="btn btn--secondary btn--block" data-action="reset-all">Suche und Filter zurücksetzen</button>
    </section>`;
}

function invalidNotice(invalid) {
  return `
    <section class="card card--warning">
      <h2 class="card__title card__title--icon">${icons.alert}<span>${invalid.length} ${invalid.length === 1 ? 'Rezept wird' : 'Rezepte werden'} nicht angezeigt</span></h2>
      <p class="card__text">In der Datei rezepte.json ${invalid.length === 1 ? 'ist ein Eintrag' : 'sind Einträge'} unvollständig:</p>
      <ul class="invalid-list">
        ${invalid.map((i) => `<li><strong>${esc(i.name)}</strong><br>${i.errors.map(esc).join('<br>')}</li>`).join('')}
      </ul>
    </section>`;
}

function loadError(err) {
  return `
    <section class="card">
      <h2 class="card__title card__title--icon">${icons.alert}<span>Rezepte nicht verfügbar</span></h2>
      <p class="card__text">${esc(err.message)}</p>
      <button type="button" class="btn btn--primary btn--block" data-action="retry">Erneut versuchen</button>
    </section>`;
}
