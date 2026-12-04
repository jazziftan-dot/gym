// Profil (Körperdaten, Aktivität, Ziel): wird nur lokal in der App gespeichert, nie im Code.
//
// Gespeichert als Setting 'profile':
// { sex: 'm'|'w', birthYear, heightCm, weightKg, activity, goal, updatedAt }
// Statt des Alters wird der Jahrgang gespeichert, damit das Alter jedes Jahr von selbst stimmt.

import { getSetting, setSetting } from './db.js';
import { ACTIVITY_LEVELS, GOALS, SEXES, calculateTargets } from './nutrition.js';

export const LIMITS = {
  age: { min: 16, max: 99 },
  heightCm: { min: 120, max: 230 },
  weightKg: { min: 35, max: 250 },
};

export function getProfile() {
  return getSetting('profile');
}

export function saveProfile(profile) {
  return setSetting('profile', { ...profile, updatedAt: Date.now() });
}

export function profileAge(profile, now = new Date()) {
  return now.getFullYear() - profile.birthYear;
}

/** Tagesbedarf für ein gespeichertes Profil */
export function targetsForProfile(profile, now = new Date()) {
  return calculateTargets({ ...profile, age: profileAge(profile, now) });
}

/** «82,5», «82.5», « 82 » → Zahl; leer oder ungültig → NaN */
export function parseNumber(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return Number.NaN;
  return Number(text);
}

/**
 * Prüft die Eingaben aus dem Formular.
 * @returns {{ profile: object|null, errors: Record<string, string> }}
 */
export function validateProfileInput(raw, now = new Date()) {
  const errors = {};

  if (!SEXES.some((s) => s.id === raw.sex)) errors.sex = 'Bitte auswählen.';

  const age = parseNumber(raw.age);
  if (!Number.isInteger(age) || age < LIMITS.age.min || age > LIMITS.age.max) {
    errors.age = `Bitte ein Alter zwischen ${LIMITS.age.min} und ${LIMITS.age.max} Jahren eingeben.`;
  }

  const heightCm = parseNumber(raw.heightCm);
  if (!(heightCm >= LIMITS.heightCm.min && heightCm <= LIMITS.heightCm.max)) {
    errors.heightCm = `Bitte eine Grösse zwischen ${LIMITS.heightCm.min} und ${LIMITS.heightCm.max} cm eingeben.`;
  }

  const weightKg = parseNumber(raw.weightKg);
  if (!(weightKg >= LIMITS.weightKg.min && weightKg <= LIMITS.weightKg.max)) {
    errors.weightKg = `Bitte ein Gewicht zwischen ${LIMITS.weightKg.min} und ${LIMITS.weightKg.max} kg eingeben.`;
  }

  if (!ACTIVITY_LEVELS.some((a) => a.id === raw.activity)) errors.activity = 'Bitte auswählen.';
  if (!GOALS.some((g) => g.id === raw.goal)) errors.goal = 'Bitte auswählen.';

  if (Object.keys(errors).length > 0) return { profile: null, errors };

  return {
    errors,
    profile: {
      sex: raw.sex,
      birthYear: now.getFullYear() - age,
      heightCm: Math.round(heightCm),
      weightKg: Math.round(weightKg * 10) / 10,
      activity: raw.activity,
      goal: raw.goal,
    },
  };
}
