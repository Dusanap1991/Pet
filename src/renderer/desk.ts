/**
 * El teclado de la mascota: aparece desde abajo cuando se pone a trabajar, y cada
 * vez que aprietas una tecla, una de sus patas aprieta otra.
 *
 * Las medidas van en píxeles del video (o en unidades del dibujo), desde el punto
 * donde se apoya la mascota.
 */
import type { KeyboardKind } from '../shared/types';

export interface DeskPlan {
  /** Centro del teclado, borde de atrás, fondo, anchos (atrás y adelante) y grosor. */
  cx: number;
  back: number;
  depth: number;
  wBack: number;
  wFront: number;
  thick: number;
  /** Dónde descansa cada pata. */
  paws: [PawPlan, PawPlan];
}

export interface PawPlan {
  x: number;
  y: number;
  /** Desde qué altura se mueve la pierna, y a qué distancia de su centro deja de moverse. */
  top: number;
  half: number;
  /** Bordes de la pata: lo que se dibuja sobre el teclado. */
  left: number;
  right: number;
}

/** Medidas para los videos de frente (px del video). */
export const PHOTO_DESK: Record<'dog' | 'cuy', DeskPlan> = {
  dog: {
    cx: -8, back: -40, depth: 80, wBack: 262, wFront: 308, thick: 12,
    paws: [
      { x: -61, y: -7, top: -150, half: 24, left: -90, right: -46 },
      { x: 41, y: -7, top: -150, half: 25, left: 10, right: 66 },
    ],
  },
  cuy: {
    cx: 3, back: -34, depth: 76, wBack: 244, wFront: 290, thick: 12,
    paws: [
      { x: -59, y: -9, top: -72, half: 28, left: -96, right: -24 },
      { x: 65, y: -9, top: -72, half: 28, left: 30, right: 102 },
    ],
  },
};

/** Para los estilos dibujados y el 3D (unidades del dibujo). Las patas las dibuja el teclado. */
export function drawnDesk(cx: number): DeskPlan {
  const paw = (x: number): PawPlan => ({ x: cx + x, y: 1, top: 0, half: 0, left: 0, right: 0 });
  return { cx, back: -9, depth: 25, wBack: 84, wFront: 98, thick: 4, paws: [paw(-17), paw(17)] };
}

interface Key { u: number; v: number; w: number; tint: number; down: number }
interface Paw { x: number; y: number; fx: number; fy: number; tx: number; ty: number; t: number; lift: number; key: Key | null; hit: boolean }

const ROWS = 4;
const COLS = 11;
/** Cada teclado: colores de las teclas, y del cuerpo (canto de abajo, canto y cubierta). */
const THEMES: Record<KeyboardKind, { keys: string[]; edge: string; side: string; top: [string, string]; glow?: boolean }> = {
  pastel: { keys: ['#fdf1f6', '#f7c6d9', '#d5c9f2', '#fdf1f6', '#c6d8f5', '#f9d8e4'], edge: '#d99db5', side: '#e7b1c6', top: ['#f3c9d9', '#fbdfe9'] },
  white: { keys: ['#ffffff', '#ffffff', '#f4f6f9', '#ffffff', '#e3e9f1', '#ffffff'], edge: '#aab3bf', side: '#c6cdd7', top: ['#d5dbe3', '#e8ecf1'] },
  black: { keys: ['#474c55', '#474c55', '#3c4048', '#474c55', '#5b626d', '#474c55'], edge: '#0f1114', side: '#1a1d21', top: ['#22262b', '#2c3137'] },
  rgb: { keys: ['#2d3038'], edge: '#0b0c10', side: '#15171c', top: ['#1a1d24', '#22262f'], glow: true },
  retro: { keys: ['#efe6cd', '#efe6cd', '#cfc2a2', '#efe6cd', '#e0d4b5', '#c9724f'], edge: '#8f8262', side: '#b3a582', top: ['#c9bb97', '#d9cdac'] },
};
/** Un golpe: la pata se levanta, va a la tecla y la aprieta. */
const STROKE_S = 0.13;
const HIT_AT = 0.62;

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * k)).join(',')})`;
};
const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Desk {
  private readonly keys: Key[] = [];
  private readonly paws: [Paw, Paw];
  private next = 0;
  private waiting = 0;
  private lastPress = -1e9;
  private shown = 0;
  /** Pequeño cabeceo con cada tecla. */
  bob = 0;
  private bobV = 0;
  /** Qué teclado tiene. */
  kind: KeyboardKind = 'pastel';
  /** Teclas por segundo (suavizado). */
  rate = 0;
  private t = 0;

  constructor() {
    for (let r = 0; r < ROWS; r++) {
      // La última fila lleva la barra espaciadora.
      const widths = r === ROWS - 1 ? [1.4, 1.2, 1.2, 4.4, 1.4, 1.4] : Array.from({ length: COLS }, () => 1);
      let u = 0;
      widths.forEach((w, i) => {
        this.keys.push({ u: u / COLS, v: r / ROWS, w: w / COLS, tint: (i * 5 + r * 7 + ((i * r) % 3)) % 6, down: 0 });
        u += w;
      });
    }
    const paw = (): Paw => ({ x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, t: 1, lift: 0, key: null, hit: true });
    this.paws = [paw(), paw()];
  }

  /** Apretaste `n` teclas: las mismas aprieta ella (sin atrasarse si escribes muy rápido). */
  press(n: number): void {
    this.rate += n * 0.7;
    this.waiting = Math.min(3, this.waiting + n);
    this.lastPress = performance.now();
  }

  /** 0 = guardado, 1 = en su lugar. */
  get show(): number {
    return smooth(this.shown);
  }

  get typing(): boolean {
    return performance.now() - this.lastPress < 600 || (this.shown > 0 && this.shown < 1);
  }

  update(dt: number, on: boolean, plan: DeskPlan): void {
    this.shown = Math.max(0, Math.min(1, this.shown + (on ? dt / 0.4 : -dt / 0.25)));
    this.t += dt;
    // Cada tecla suma 0,7 y se olvida a razón de 0,7 por segundo: a ritmo parejo, queda en teclas por segundo.
    this.rate *= Math.exp(-0.7 * dt);
    if (!on) this.waiting = 0;
    for (const k of this.keys) k.down = Math.max(0, k.down - dt / 0.12);
    if (this.waiting > 0 && this.shown > 0.95) {
      const free = [this.next, 1 - this.next].find((i) => this.paws[i].t >= 1);
      if (free !== undefined) {
        this.strike(free, plan);
        this.next = 1 - free;
        this.waiting--;
      }
    }
    for (const p of this.paws) {
      if (p.t >= 1) continue;
      // Mientras más rápido escribes, más rápidos los golpes.
      p.t = Math.min(1, p.t + (dt / STROKE_S) * (1 + Math.min(1, Math.max(0, this.rate - 3) / 5)));
      const k = Math.min(1, p.t / HIT_AT);
      const e = smooth(k);
      p.x = p.fx + (p.tx - p.fx) * e;
      p.y = p.fy + (p.ty - p.fy) * e;
      p.lift = Math.sin(Math.PI * Math.pow(k, 0.8));
      if (k >= 1) {
        p.lift = 0;
        if (!p.hit && p.key) {
          p.hit = true;
          this.bobV += 26;
        }
      }
    }
    // La tecla sigue abajo mientras la pata la aprieta.
    for (const p of this.paws) if (p.hit && p.key && p.t < 1) p.key.down = 1;
    this.bobV += (-this.bob * 420 - this.bobV * 26) * dt;
    this.bob += this.bobV * dt;
  }

  private strike(i: number, plan: DeskPlan): void {
    const p = this.paws[i];
    const home = plan.paws[i];
    // Una tecla cerca de donde descansa esa pata.
    const near = this.keys
      .map((k) => ({ k, at: this.at(plan, k.u + k.w / 2, k.v + 0.55 / ROWS) }))
      .filter(({ k, at }) => k !== p.key && Math.abs(at.x - home.x) < plan.wBack * 0.1 && Math.abs(at.y - home.y) < plan.depth * 0.24);
    const pick = near[Math.floor(Math.random() * near.length)];
    if (!pick) return;
    // La pata tapa varias teclas: se acerca a la elegida sin estirar la pierna de más.
    const reach = (d: number, max: number): number => Math.max(-max, Math.min(max, d * 0.5));
    Object.assign(p, { fx: p.x, fy: p.y, tx: reach(pick.at.x - home.x, plan.wBack * 0.036), ty: reach(pick.at.y - home.y, plan.depth * 0.09), t: 0, key: pick.k, hit: false });
  }

  /** Cuánto se corre cada pata respecto de donde descansa. */
  pawOffset(i: 0 | 1, plan: DeskPlan): [number, number] {
    const p = this.paws[i];
    return [p.x * this.show, (p.y - p.lift * plan.depth * 0.24) * this.show];
  }

  /** Un punto de la cubierta: `u` de izquierda a derecha, `v` de atrás hacia adelante (0..1). */
  private at(plan: DeskPlan, u: number, v: number): { x: number; y: number } {
    const m = 0.035;
    const uu = m + u * (1 - 2 * m), vv = 0.07 + v * 0.85;
    return { x: plan.cx + (uu - 0.5) * (plan.wBack + (plan.wFront - plan.wBack) * vv), y: plan.back + plan.depth * vv };
  }

  /** Un cuadrilátero con las esquinas redondeadas. */
  private quad(ctx: CanvasRenderingContext2D, q: { x: number; y: number }[], r: number): void {
    ctx.beginPath();
    ctx.moveTo((q[0].x + q[1].x) / 2, (q[0].y + q[1].y) / 2);
    for (let i = 1; i <= 4; i++) ctx.arcTo(q[i % 4].x, q[i % 4].y, q[(i + 1) % 4].x, q[(i + 1) % 4].y, r);
    ctx.closePath();
  }

  /** Dibuja el teclado. El origen de `ctx` es el punto de apoyo de la mascota, ya en su escala. */
  draw(ctx: CanvasRenderingContext2D, plan: DeskPlan): void {
    if (this.shown <= 0) return;
    const { cx, back, depth: d, wBack, wFront, thick } = plan;
    const theme = THEMES[this.kind];
    ctx.save();
    ctx.globalAlpha = Math.min(1, this.show * 2);
    ctx.translate(0, (1 - this.show) * (d + thick) * 1.15);
    const body = (dy: number): { x: number; y: number }[] => [
      { x: cx - wBack / 2, y: back + dy }, { x: cx + wBack / 2, y: back + dy },
      { x: cx + wFront / 2, y: back + d + dy }, { x: cx - wFront / 2, y: back + d + dy },
    ];
    const r = d * 0.13;
    // Sombra suave, canto y cubierta.
    ctx.save();
    ctx.shadowColor = 'rgba(40,25,40,0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    this.quad(ctx, body(thick), r);
    ctx.fillStyle = theme.edge;
    ctx.fill();
    ctx.restore();
    this.quad(ctx, body(thick * 0.45), r);
    ctx.fillStyle = theme.side;
    ctx.fill();
    this.quad(ctx, body(0), r);
    const g = ctx.createLinearGradient(0, back, 0, back + d);
    g.addColorStop(0, theme.top[0]);
    g.addColorStop(1, theme.top[1]);
    ctx.fillStyle = g;
    ctx.fill();

    const tall = d * 0.085;
    const gapU = 0.1 / COLS, gapV = 0.13 / ROWS;
    for (const k of this.keys) {
      const [u0, u1, v0, v1] = [k.u + gapU, k.u + k.w - gapU, k.v + gapV, k.v + 1 / ROWS - gapV];
      const q = [this.at(plan, u0, v0), this.at(plan, u1, v0), this.at(plan, u1, v1), this.at(plan, u0, v1)];
      const kr = d * 0.045;
      const color = theme.keys[k.tint % theme.keys.length];
      this.quad(ctx, q, kr);
      ctx.fillStyle = shade(color, 0.76);
      if (theme.glow) {
        // Luces: el arcoíris recorre el teclado, y la tecla apretada brilla más.
        const hue = (((k.u + k.w / 2) * 300 + k.v * 60 - this.t * 70) % 360 + 360) % 360;
        ctx.strokeStyle = `hsl(${hue} 95% ${58 + 22 * k.down}%)`;
        ctx.lineWidth = d * 0.05;
        ctx.stroke();
        ctx.fillStyle = `hsl(${hue} 90% ${42 + 25 * k.down}%)`;
      }
      ctx.fill();
      const up = tall * (1 - 0.85 * k.down);
      // La cara de arriba es un poco más chica: se ve el canto de la tecla.
      this.quad(ctx, q.map((p, i) => ({ x: p.x + (i === 0 || i === 3 ? 1 : -1) * d * 0.012, y: p.y - up })), kr);
      ctx.fillStyle = k.down > 0.05 ? shade(color, 0.93) : color;
      ctx.fill();
    }
    ctx.restore();
  }

  /** Sombra de cada pata sobre las teclas: más tenue cuando está en el aire. */
  drawPawShadows(ctx: CanvasRenderingContext2D, plan: DeskPlan): void {
    if (this.shown < 0.9) return;
    plan.paws.forEach((home, i) => {
      const p = this.paws[i];
      ctx.fillStyle = `rgba(70,35,50,${0.2 - 0.1 * p.lift})`;
      ctx.beginPath();
      ctx.ellipse(home.x + p.x, home.y + p.y + plan.depth * 0.035, plan.wBack * 0.088, plan.depth * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  /** Patitas dibujadas, para los estilos que no son de fotos. */
  drawPaws(ctx: CanvasRenderingContext2D, plan: DeskPlan, fur: string, line: string): void {
    if (this.shown <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, this.show * 2);
    ctx.lineWidth = plan.wBack * 0.018;
    ctx.strokeStyle = line;
    ctx.fillStyle = fur;
    ([0, 1] as const).forEach((i) => {
      const [dx, dy] = this.pawOffset(i, plan);
      const x = plan.paws[i].x + dx, y = plan.paws[i].y + dy, r = plan.wBack * 0.078;
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.4, r, r * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (const t of [-0.32, 0.32]) {
        ctx.moveTo(x + r * t, y + r * 0.4);
        ctx.lineTo(x + r * t, y - r * 0.08);
      }
      ctx.stroke();
    });
    ctx.restore();
  }
}
