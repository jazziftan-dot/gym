// Ein Rezept: Nährwerte pro Portion, Anteil am Tagesbedarf, Portionenrechner, Zubereitung, Favorit
//   #/rezepte/<id>

import { formatNumber } from '../format.js';
import { icons } from '../icons.js';
import { getProfile, targetsForProfile } from '../profile.js';
import { listFavoriteIds, loadRecipes, recordRecipeView, setFavorite } from '../recipe-store.js';
import { categoryLabel, formatQuantity, scaleIngredients, SERVINGS_LIMITS, shareOfTargets } from '../recipes.js';
import { esc, showToast } from '../ui.js';

/** Gewählte Portionen pro Rezept – bleiben, solange die App offen ist */
const chosenServings = new Map();

const portions = (n) => `${formatNumber(n)} ${n === 1 ? 'Portion' : 'Portionen'}`;

export async function renderRecipe(root, ctx, id) {
  ctx.setTitle('Rezept');
  ctx.setBack('rezepte');

  let recipes;
  try {
    ({ recipes } = await loadRecipes());
  } catch (err) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Rezepte nicht verfügbar</h2>
        <p class="card__text">${esc(err.message)}</p>
        <a class="btn btn--primary btn--block" href="#/rezepte">Zu den Rezepten</a>
      </section>`;
    return;
  }
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) {
    root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Rezept nicht gefunden</h2>
        <p class="card__text">Dieses Rezept gibt es nicht mehr.</p>
        <a class="btn btn--primary btn--block" href="#/rezepte">Zu den Rezepten</a>
      </section>`;
    return;
  }

  const [favorites, profile] = await Promise.all([listFavoriteIds(), getProfile()]);
  recordRecipeView(id).catch((err) => console.error(err)); // für das Badge «50 Rezepte angeschaut»
  let favorite = favorites.has(id);
  let servings = chosenServings.get(id) ?? recipe.servings;
  const share = shareForProfile(recipe, profile);
  const { kcal, protein, carbs, fat } = recipe.perServing;

  root.innerHTML = `
    <header class="recipe-head">
      <span class="tag">${esc(categoryLabel(recipe.category))}</span>
      <h2 class="recipe-head__title">${esc(recipe.name)}</h2>
      <p class="recipe-head__meta">
        <span>${icons.clock}${recipe.timeMin} min</span>
        <span>${icons.users}Rezept für ${portions(recipe.servings)}</span>
      </p>
    </header>

    <button type="button" class="btn btn--secondary btn--block fav-toggle" data-action="fav" aria-pressed="${favorite}"></button>

    <section class="card">
      <h2 class="card__title">Nährwerte pro Portion</h2>
      <div class="summary">
        <div class="summary__item"><span class="summary__value">${formatNumber(kcal)}</span><span class="summary__label">kcal</span></div>
        <div class="summary__item"><span class="summary__value">${formatNumber(protein)} g</span><span class="summary__label">Protein</span></div>
        <div class="summary__item"><span class="summary__value">${formatNumber(carbs)} g</span><span class="summary__label">Kohlenhydrate</span></div>
        <div class="summary__item"><span class="summary__value">${formatNumber(fat)} g</span><span class="summary__label">Fett</span></div>
      </div>
      ${
        share
          ? `<p class="hint">Eine Portion deckt etwa <strong>${share.kcal} %</strong> deines Kalorien- und <strong>${share.protein} %</strong> deines Proteinbedarfs pro Tag.</p>`
          : ''
      }
    </section>

    <section class="card">
      <h2 class="card__title">Zutaten</h2>
      <div class="stepper servings" role="group" aria-label="Portionen">
        <button type="button" class="stepper__btn" data-action="servings-minus" aria-label="Eine Portion weniger">${icons.minus}</button>
        <span class="stepper__value" data-ref="servings" aria-live="polite"></span>
        <button type="button" class="stepper__btn" data-action="servings-plus" aria-label="Eine Portion mehr">${icons.plus}</button>
      </div>
      <ul class="ingredients" data-ref="ingredients"></ul>
      <div class="scale-note" data-ref="scale-note" hidden>
        <p>Mengen für <span data-ref="scale-to"></span> umgerechnet und gerundet. Die Nährwerte gelten weiterhin pro Portion.</p>
        <button type="button" class="link-btn" data-action="servings-reset">Zurück auf ${portions(recipe.servings)}</button>
      </div>
    </section>

    <section class="card">
      <h2 class="card__title">Zubereitung</h2>
      <ol class="steps">
        ${recipe.steps.map((step, i) => `<li class="step"><span class="step__num" aria-hidden="true">${i + 1}</span><p class="step__text">${esc(step)}</p></li>`).join('')}
      </ol>
    </section>

    ${
      recipe.tip
        ? `<section class="card tip">
             <h2 class="card__title">Tipp</h2>
             <p class="tip__text">${esc(recipe.tip)}</p>
           </section>`
        : ''
    }`;

  const paintFavorite = () => {
    const button = root.querySelector('[data-action="fav"]');
    button.setAttribute('aria-pressed', String(favorite));
    button.innerHTML = `${icons.star}<span>${favorite ? 'Favorit' : 'Als Favorit merken'}</span>`;
  };

  const paintServings = () => {
    root.querySelector('[data-ref="servings"]').innerHTML = `<strong>${formatNumber(servings)}</strong> ${servings === 1 ? 'Portion' : 'Portionen'}`;
    root.querySelector('[data-action="servings-minus"]').disabled = servings <= SERVINGS_LIMITS.min;
    root.querySelector('[data-action="servings-plus"]').disabled = servings >= SERVINGS_LIMITS.max;
    root.querySelector('[data-ref="ingredients"]').innerHTML = scaleIngredients(recipe, servings)
      .map(
        (i) => `
        <li class="ingredient">
          <span class="ingredient__amount">${esc(formatQuantity(i.amount, i.unit))}</span>
          <span class="ingredient__name">${esc(i.name)}${i.note ? ` <span class="ingredient__note">${esc(i.note)}</span>` : ''}</span>
        </li>`,
      )
      .join('');
    const scaled = servings !== recipe.servings;
    root.querySelector('[data-ref="scale-note"]').hidden = !scaled;
    root.querySelector('[data-ref="scale-to"]').textContent = portions(servings);
  };

  paintFavorite();
  paintServings();

  root.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;

    if (action.startsWith('servings-')) {
      if (action === 'servings-minus') servings = Math.max(SERVINGS_LIMITS.min, servings - 1);
      if (action === 'servings-plus') servings = Math.min(SERVINGS_LIMITS.max, servings + 1);
      if (action === 'servings-reset') servings = recipe.servings;
      if (servings === recipe.servings) chosenServings.delete(id);
      else chosenServings.set(id, servings);
      paintServings();
      return;
    }

    if (action === 'fav') {
      favorite = !favorite;
      paintFavorite();
      await setFavorite(id, favorite);
      showToast(favorite ? 'Bei den Favoriten gespeichert.' : 'Aus den Favoriten entfernt.');
    }
  });
}

/** Anteil am Tagesbedarf – ohne gültiges Profil einfach weglassen statt die Seite abbrechen */
function shareForProfile(recipe, profile) {
  if (!profile) return null;
  try {
    return shareOfTargets(recipe.perServing, targetsForProfile(profile));
  } catch {
    return null;
  }
}
