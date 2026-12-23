/** Reglas de la caza (patos con el perro, pimentones con el cuy). Sin nada de pantalla: se prueban solas. */

/** Cuántos blancos salen en cada ronda. */
export const WAVES = [1, 1, 2, 2, 2, 2] as const;
export const TOTAL = WAVES.reduce<number>((a, b) => a + b, 0);

/** Tiros por ronda: siempre sobran dos. */
export function shotsFor(targets: number): number {
  return targets + 2;
}

/** Cuánto se queda dando vueltas antes de escaparse, en segundos (cada ronda un poco menos). */
export function stayFor(wave: number): number {
  return 7.5 - wave * 0.45;
}

/** Velocidad en px/s. En pantallas anchas va más rápido, para que cruzarlas cueste lo mismo. */
export function speedFor(wave: number, scale: number, width: number): number {
  return (190 + wave * 30) * Math.sqrt(scale) * Math.min(1.7, Math.max(0.75, width / 1500));
}

/** Puntos: 100 por acertar, hasta 100 más por rápido y 50 por cada acierto seguido (hasta 200). */
export function points(age: number, stay: number, streak: number): number {
  const quick = Math.max(0, Math.min(1, 1 - age / stay));
  return 100 + Math.round(quick * 10) * 10 + Math.min(4, Math.max(0, streak - 1)) * 50;
}

export function verdict(hits: number): string {
  if (hits === TOTAL) return '¡Perfecto!';
  if (hits >= 7) return '¡Qué puntería!';
  if (hits >= 4) return '¡Bien!';
  return hits > 0 ? 'Hay que practicar…' : 'Se escaparon todos 🙈';
}
