import { icons } from '../icons.js';
import { placeholder } from '../ui.js';

export async function render(root) {
  root.innerHTML = placeholder({
    icon: icons.chart,
    title: 'Dein Fortschritt',
    text: 'Hier siehst du bald, wie du stärker wirst.',
    items: ['Vergangene Trainings', 'Entwicklung pro Übung', 'Körpergewicht'],
  });
}
