/** Globo de texto sobre la cabeza del perro. */
export class Bubble {
  private el: HTMLDivElement;
  private hideAt = 0;
  private shown = false;
  /** Último mensaje mostrado y cuándo (para no taparlo con la cuenta regresiva de la rutina). */
  text = '';
  saidAt = 0;
  private w = 0;
  private h = 0;
  /** Orilla que no hay que tapar (−1 izquierda, 1 derecha) y cuánto ocupa lo que hay ahí (px). */
  keep: { side: 1 | -1; px: number } | null = null;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'bubble';
    parent.appendChild(this.el);
  }

  say(text: string, ms = 4000): void {
    this.el.textContent = text;
    this.text = text;
    this.saidAt = performance.now();
    this.el.classList.add('show');
    this.shown = true;
    this.hideAt = performance.now() + ms;
    this.w = this.el.offsetWidth;
    this.h = this.el.offsetHeight;
  }

  dismiss(): void {
    this.hideAt = 0;
  }

  /** `headX`/`headTop` en píxeles de la ventana. */
  update(now: number, headX: number, headTop: number, viewportW: number): void {
    if (!this.shown) return;
    if (now >= this.hideAt) {
      this.shown = false;
      this.el.classList.remove('show');
      return;
    }
    const { keep } = this;
    const lo = keep?.side === -1 ? keep.px : 8, hi = viewportW - (keep?.side === 1 ? keep.px : 8);
    const left = Math.max(lo, Math.min(hi - this.w, headX - this.w / 2));
    const top = Math.max(8, headTop - this.h - 14);
    this.el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    const tail = Math.max(18, Math.min(this.w - 18, headX - left));
    this.el.style.setProperty('--tail', `${Math.round(tail)}px`);
  }
}
