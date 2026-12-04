import { icons } from '../icons.js';
import { placeholder } from '../ui.js';

export async function render(root) {
  root.innerHTML = placeholder({
    icon: icons.utensils,
    title: 'Proteinreiche Rezepte',
    text: 'Hier findest du bald Rezepte, die zu deinen Zielen passen.',
    items: ['Rezepte mit Protein- und Kalorienangaben', 'Passend zu deinem Tagesziel'],
  });
}
