/**
 * El último recordatorio que sonó, para poder posponerlo un rato desde el menú.
 */
export const SNOOZE_CHOICES: [number, string][] = [[5, '5 minutos'], [15, '15 minutos'], [60, '1 hora']];
/** Pasado este tiempo ya no se ofrece. */
const OFFER_MS = 30 * 60_000;

export class Snooze {
  private last: { text: string; at: number } | null = null;

  rang(texts: string[], now: number): void {
    if (texts.length) this.last = { text: texts.join(' · '), at: now };
  }

  /** El recordatorio que todavía se puede posponer, o null. */
  current(now: number): string | null {
    return this.last && now - this.last.at < OFFER_MS ? this.last.text : null;
  }

  /** Lo pospone: devuelve el recordatorio nuevo y deja de ofrecerlo. */
  take(minutes: number, now: number): { text: string; at: number } | null {
    const text = this.current(now);
    if (!text) return null;
    this.last = null;
    return { text, at: now + minutes * 60_000 };
  }
}
