// Tagesbedarf aus dem Profil schätzen. Reine Rechenlogik ohne Browser-Abhängigkeiten.
//
// Kalorien: Grundumsatz nach Mifflin-St Jeor × Aktivitätsfaktor × Zielfaktor, als Spanne ±100 kcal.
// Protein:  1.6–2.0 g pro kg Bezugsgewicht. Wasser: ca. 35 ml pro kg Bezugsgewicht.
//           Bezugsgewicht = Körpergewicht, bei BMI über 30 das Gewicht bei BMI 30
//           (Fettmasse braucht kaum Protein und Wasser).
// Fett:     25–30 % der Kalorien. Kohlenhydrate: der Rest.

export const SEXES = [
  { id: 'm', label: 'Männlich' },
  { id: 'w', label: 'Weiblich' },
];

export const ACTIVITY_LEVELS = [
  { id: 'kaum', factor: 1.2, label: 'Kaum aktiv', hint: 'Sitzender Alltag, kein Sport' },
  { id: 'leicht', factor: 1.375, label: 'Leicht aktiv', hint: '1–2× Sport pro Woche' },
  { id: 'aktiv', factor: 1.55, label: 'Aktiv', hint: '3–4× Sport pro Woche' },
  { id: 'sehr', factor: 1.725, label: 'Sehr aktiv', hint: '5–6× Sport pro Woche' },
  { id: 'extrem', factor: 1.9, label: 'Extrem aktiv', hint: 'Täglich hartes Training oder körperliche Arbeit' },
];

export const GOALS = [
  { id: 'fett', factor: 0.85, label: 'Fett abbauen', hint: 'Leichtes Kaloriendefizit, viel Protein für die Muskeln' },
  { id: 'halten', factor: 1, label: 'Gewicht halten', hint: 'Stärker werden bei gleichem Gewicht' },
  { id: 'aufbau', factor: 1.1, label: 'Muskeln aufbauen', hint: 'Leichter Kalorienüberschuss' },
];

const PROTEIN_G_PER_KG = { min: 1.6, max: 2.0 };
const FAT_SHARE = { min: 0.25, max: 0.3 };
const WATER_ML_PER_KG = 35;
const REFERENCE_BMI_CAP = 30;
const KCAL_SPREAD = 100;

const roundTo = (value, step) => Math.round(value / step) * step;
const round1 = (value) => Math.round(value * 10) / 10;
const mid = ({ min, max }) => (min + max) / 2;

export const findActivity = (id) => ACTIVITY_LEVELS.find((a) => a.id === id);
export const findGoal = (id) => GOALS.find((g) => g.id === id);
export const findSex = (id) => SEXES.find((s) => s.id === id);

/** Grundumsatz in kcal pro Tag (Mifflin-St Jeor) */
export function basalMetabolicRate({ sex, age, heightCm, weightKg }) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'w' ? -161 : 5);
}

/**
 * @param {{ sex: 'm'|'w', age: number, heightCm: number, weightKg: number, activity: string, goal: string }} input
 */
export function calculateTargets({ sex, age, heightCm, weightKg, activity, goal }) {
  const activityLevel = findActivity(activity);
  const goalInfo = findGoal(goal);
  if (!activityLevel || !goalInfo) throw new Error('Unbekannte Aktivität oder unbekanntes Ziel.');

  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);

  const bmr = basalMetabolicRate({ sex, age, heightCm, weightKg });
  const tdee = bmr * activityLevel.factor; // Gesamtumsatz
  const kcalCenter = tdee * goalInfo.factor;
  const kcal = { min: roundTo(kcalCenter - KCAL_SPREAD, 50), max: roundTo(kcalCenter + KCAL_SPREAD, 50) };

  const referenceWeight = Math.min(weightKg, REFERENCE_BMI_CAP * heightM * heightM);
  const protein = {
    min: roundTo(referenceWeight * PROTEIN_G_PER_KG.min, 5),
    max: roundTo(referenceWeight * PROTEIN_G_PER_KG.max, 5),
  };

  const kcalMid = mid(kcal);
  const fat = { min: roundTo((kcalMid * FAT_SHARE.min) / 9, 5), max: roundTo((kcalMid * FAT_SHARE.max) / 9, 5) };
  const carbs = Math.max(0, roundTo((kcalMid - mid(protein) * 4 - mid(fat) * 9) / 4, 10));

  return {
    bmr: roundTo(bmr, 10),
    tdee: roundTo(tdee, 10),
    kcal,
    protein,
    fat,
    carbs,
    waterL: round1((referenceWeight * WATER_ML_PER_KG) / 1000),
    bmi: round1(bmi),
  };
}
