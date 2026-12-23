/** Crece contigo: experiencia por lo que hacen juntos, niveles y lo que se desbloquea. */
import type { BedKind, HeadKind, KeyboardKind } from '../shared/types';
import type { Counter } from './achievements';
import { dayKey, readJson, writeJson } from './store';

/** Experiencia por cada cosa, y cuánta se puede juntar al día (lo fácil de repetir tiene menos tope). */
export const XP: Record<Counter, { xp: number; perDay: number }> = {
  tasks: { xp: 12, perDay: 120 },
  focus: { xp: 20, perDay: 160 },
  pomodoros: { xp: 15, perDay: 45 },
  water: { xp: 8, perDay: 80 },
  waterGoals: { xp: 15, perDay: 15 },
  habits: { xp: 8, perDay: 48 },
  stretches: { xp: 10, perDay: 40 },
  reminders: { xp: 3, perDay: 15 },
  early: { xp: 5, perDay: 5 },
  files: { xp: 2, perDay: 10 },
  meals: { xp: 6, perDay: 12 },
  play: { xp: 6, perDay: 30 },
  obeyed: { xp: 3, perDay: 15 },
  treats: { xp: 2, perDay: 10 },
  pets: { xp: 1, perDay: 15 },
};

/** Experiencia total para llegar a un nivel: 40, 120, 240, 400… cada uno cuesta un poco más. */
export function xpFor(level: number): number {
  return 20 * level * (level - 1);
}

export function levelOf(xp: number): number {
  let level = 1;
  while (xp >= xpFor(level + 1)) level++;
  return level;
}

export interface Prize<T extends string> {
  id: T;
  label: string;
  level: number;
}

export const BEDS: Prize<BedKind>[] = [
  { id: 'classic', label: 'Cama de cotelé', level: 1 },
  { id: 'blue', label: 'Cama azul', level: 3 },
  { id: 'cloud', label: 'Cama nube', level: 6 },
  { id: 'royal', label: 'Cama real', level: 9 },
];
export const KEYBOARDS: Prize<KeyboardKind>[] = [
  { id: 'pastel', label: 'Teclado pastel', level: 1 },
  { id: 'white', label: 'Teclado blanco', level: 1 },
  { id: 'black', label: 'Teclado negro', level: 1 },
  { id: 'rgb', label: 'Teclado con luces', level: 3 },
  { id: 'retro', label: 'Teclado retro', level: 5 },
];
export const HEADS: Prize<HeadKind>[] = [
  { id: 'none', label: 'Nada', level: 1 },
  { id: 'bow', label: 'Moño', level: 2 },
  { id: 'flower', label: 'Flor', level: 4 },
  { id: 'cap', label: 'Gorra', level: 7 },
  { id: 'crown', label: 'Corona', level: 10 },
];
const ALL: Prize<string>[] = [...BEDS, ...KEYBOARDS, ...HEADS];

/** Lo que se desbloquea al pasar de un nivel a otro. */
export function unlockedBetween(before: number, after: number): string[] {
  return ALL.filter((p) => p.level > before && p.level <= after).map((p) => p.label);
}

/** ¿Ya puede usarlo? */
export function hasPrize(list: Prize<string>[], id: string, level: number): boolean {
  return list.some((p) => p.id === id && p.level <= level);
}

/** Lo próximo que se desbloquea, o null si ya lo tiene todo. */
export function nextPrize(level: number): { level: number; labels: string[] } | null {
  const next = Math.min(...ALL.filter((p) => p.level > level).map((p) => p.level));
  return Number.isFinite(next) ? { level: next, labels: ALL.filter((p) => p.level === next).map((p) => p.label) } : null;
}

/** Lo que hicieron antes de que existieran los niveles da, como mucho, para llegar al nivel 4: que quede por descubrir. */
const PAST_MAX = xpFor(4);

export interface GrowthView {
  level: number;
  /** Experiencia dentro del nivel, y cuánta pide el siguiente. */
  into: number;
  need: number;
  next: { level: number; labels: string[] } | null;
}

export class Growth {
  xp = 0;
  private day = '';
  private today: Partial<Record<Counter, number>> = {};
  private dirty = false;

  /** `past`: lo que ya hicieron juntos antes de que existieran los niveles, para no partir de cero. */
  constructor(private readonly file: string | undefined, past: (c: Counter) => number = () => 0) {
    const raw = readJson(file) as { xp?: unknown; day?: unknown; today?: Record<string, unknown> } | undefined;
    if (typeof raw?.xp === 'number' && Number.isFinite(raw.xp) && raw.xp >= 0) {
      this.xp = raw.xp;
      if (typeof raw.day === 'string') this.day = raw.day;
      for (const [k, v] of Object.entries(raw.today ?? {})) if (k in XP && typeof v === 'number' && v >= 0) this.today[k as Counter] = v;
    } else {
      for (const [c, { xp }] of Object.entries(XP)) this.xp += Math.max(0, past(c as Counter)) * xp;
      this.xp = Math.min(this.xp, PAST_MAX);
      this.dirty = true;
      this.save();
    }
  }

  get level(): number {
    return levelOf(this.xp);
  }

  /** Suma lo que corresponda. Si subió de nivel, devuelve el nuevo nivel y lo que desbloqueó. */
  add(counter: Counter, n: number, now: number): { level: number; prizes: string[] } | null {
    if (n <= 0) return null;
    const key = dayKey(now);
    if (key !== this.day) {
      this.day = key;
      this.today = {};
    }
    const { xp, perDay } = XP[counter];
    const had = this.today[counter] ?? 0;
    const gain = Math.min(xp * n, perDay - had);
    if (gain <= 0) return null;
    const before = this.level;
    this.today[counter] = had + gain;
    this.xp += gain;
    this.dirty = true;
    const after = this.level;
    if (after === before) return null;
    this.save();
    return { level: after, prizes: unlockedBetween(before, after) };
  }

  view(): GrowthView {
    const level = this.level;
    return { level, into: this.xp - xpFor(level), need: xpFor(level + 1) - xpFor(level), next: nextPrize(level) };
  }

  save(): void {
    if (!this.dirty) return;
    this.dirty = false;
    writeJson(this.file, { xp: this.xp, day: this.day, today: this.today });
  }
}
