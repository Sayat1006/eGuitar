import { clamp } from './geometry.js';

export const TIPS_ALL = [8, 4, 12, 16, 20];

/**
 * Саусақ жылдамдығы (экран биіктігі/с) → дыбыс күші 0…1.
 * Тым баяу қозғалыс шерту емес – null.
 */
export function speedToVelocity(speed, sensitivity = 1) {
  const v = speed * sensitivity;
  if (v < 0.35) return null;
  return clamp(0.15 + 0.85 * ((v - 0.35) / 3.2) ** 0.65);
}
