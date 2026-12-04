import { icons } from '../icons.js';
import { placeholder } from '../ui.js';

export async function render(root) {
  root.innerHTML = placeholder({
    icon: icons.dumbbell,
    title: 'Training erfassen',
    text: 'Hier erfasst du bald deine Einheiten im Gym und deine Liegestütze.',
    items: ['Übungen mit Sätzen, Wiederholungen und Gewicht in kg', 'Tägliche Liegestütze'],
  });
}
