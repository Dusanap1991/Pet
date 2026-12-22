import type { DogCommand, Species } from '../shared/types';

/** Entrenamiento: con cada orden cumplida obedece más seguido (y más rápido si lo premias). */
export const TRAINING_FULL = 30;

export function skillOf(points: number): number {
  return Math.min(1, Math.max(0, points) / TRAINING_FULL);
}

/** Probabilidad de obedecer: 55 % al empezar, 97 % bien entrenado. */
export function obeyChance(points: number): number {
  return 0.55 + 0.42 * skillOf(points);
}

export function trainingLevel(points: number): { level: number; label: string } {
  const s = skillOf(points);
  if (s >= 1) return { level: 4, label: 'Experto' };
  if (s >= 0.6) return { level: 3, label: 'Obediente' };
  if (s >= 0.25) return { level: 2, label: 'Aprendiendo' };
  return { level: 1, label: 'Cachorro' };
}

/** Órdenes que sabe y desde qué nivel: las más vistosas se aprenden entrenando. */
export const COMMANDS: { cmd: DogCommand; label: string; level: number }[] = [
  { cmd: 'sit', label: '🪑 Siéntate', level: 1 },
  { cmd: 'lie', label: '🛏️ Échate', level: 1 },
  { cmd: 'stay', label: '✋ Quieto', level: 1 },
  { cmd: 'look', label: '👀 Mírame', level: 1 },
  { cmd: 'spin', label: '🔄 Gira', level: 1 },
  { cmd: 'bark', label: '🗣️ Habla (ladra)', level: 1 },
  { cmd: 'shake', label: '💦 Sacúdete', level: 2 },
  { cmd: 'tilt', label: '🤔 Ladea la cabeza', level: 2 },
  { cmd: 'yawn', label: '🥱 Bosteza', level: 2 },
  { cmd: 'bow', label: '🙇 Reverencia', level: 3 },
  { cmd: 'sleep', label: '😴 Hazte el dormido', level: 4 },
];
const LEVEL_NAMES = ['', 'Cachorro', 'Aprendiendo', 'Obediente', 'Experto'];

export function commandMenu(points: number, species: Species = 'dog'): { cmd: DogCommand; label: string; known: boolean }[] {
  const { level } = trainingLevel(points);
  return COMMANDS.map((c) => ({
    cmd: c.cmd,
    known: c.level <= level,
    label: c.level <= level ? (c.cmd === 'bark' && species === 'cuy' ? '🗣️ Habla (chilla)' : c.label) : `🔒 ${c.label.replace(/^\S+ /, '')} (nivel ${LEVEL_NAMES[c.level]})`,
  }));
}

/** Si con este punto subió de nivel, el mensaje para celebrarlo. */
export function levelUp(before: number, after: number): string | null {
  const a = trainingLevel(before);
  const b = trainingLevel(after);
  if (b.level <= a.level) return null;
  const learned = COMMANDS.filter((c) => c.level > a.level && c.level <= b.level).map((c) => c.label);
  return `🎓 ¡Subí de nivel: ${b.label}!${learned.length ? `\nAhora también sé: ${learned.join(', ')}` : ''}`;
}
