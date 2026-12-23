/** Lentes, audífonos y adornos para la cabeza. Se dibujan sobre la cabeza real del video. */
import type { HeadKind, Outfit } from '../shared/types';
import { drawHat } from './hats';
import { drawProp } from './props';

export type HatKind = Outfit | HeadKind | 'nightcap';

type Ctx = CanvasRenderingContext2D;

/** La foto de cada adorno. Los que tienen lado y frente llevan las dos. */
const PHOTO: Partial<Record<NonNullable<HatKind>, { name: string; views: boolean; side: [x: number, y: number]; front: [x: number, y: number]; turn?: number; size?: number }>> = {
  nightcap: { name: 'dormir', views: true, side: [0, 4.6], front: [0, 1.4], size: 1.06 },
  santa: { name: 'navidad', views: true, side: [-1, 2.2], front: [0, 1], size: 1.02 },
  witch: { name: 'bruja', views: true, side: [-0.5, 2.4], front: [0, 1.6] },
  cap: { name: 'gorra', views: true, side: [-1, 3.8], front: [0, 0.8], size: 1.08 },
  crown: { name: 'corona', views: true, side: [-0.5, 3.2], front: [0, 3.4], size: 0.92 },
  bow: { name: 'mono', views: false, side: [-4.5, 0.4], front: [-7, -0.6], turn: -0.3, size: 0.68 },
  flower: { name: 'flor', views: false, side: [-5, 1.6], front: [-8, -0.6], turn: -0.15, size: 0.6 },
};

/** Cuánto se doblan con el movimiento: los de tela, la punta; los rígidos, nada. */
const SOFT: Partial<Record<NonNullable<HatKind>, number>> = { santa: 1, nightcap: 1, witch: 0.45 };

/** El balanceo de la punta de un gorro: un resorte suave que sigue a la cabeza. */
export class Sway {
  bend = 0;
  private v = 0;
  private x: number | null = null;
  private a = 0;
  private speed = 0;

  /** `x`: dónde está la cabeza en la pantalla (unidades del dibujo); `a`: su inclinación. */
  update(dt: number, x: number, a: number): void {
    if (dt <= 0) return;
    const move = this.x === null ? 0 : x - this.x;
    // Un salto grande es otra pose o la pusiste en otro lado: no es movimiento.
    const now = Math.abs(move) > 40 ? 0 : move / dt + ((a - this.a) / dt) * 14;
    this.speed += (now - this.speed) * (1 - Math.exp(-10 * dt));
    this.x = x;
    this.a = a;
    const goal = Math.max(-0.16, Math.min(0.16, -this.speed / 1500));
    this.v += ((goal - this.bend) * 130 - this.v * 11) * dt;
    this.bend = Math.max(-0.2, Math.min(0.2, this.bend + this.v * dt));
  }
}

/** El adorno en foto, sobre la mascota realista. */
function drawPhotoHat(ctx: Ctx, kind: HatKind, w: number, front: boolean): boolean {
  const p = kind && PHOTO[kind];
  if (!p) return false;
  const k = w / 24;
  ctx.save();
  const [x, y] = front ? p.front : p.side;
  ctx.translate(x * k, y * k);
  ctx.rotate(p.turn ?? 0);
  const ok = drawProp(ctx, p.views ? `${p.name}-${front ? 'frente' : 'lado'}` : p.name, k * (p.size ?? 1), 0.55);
  ctx.restore();
  return ok;
}

function gradient(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, c] of stops) g.addColorStop(at, c);
  return g;
}

/** Cualquier cosa que va sobre la cabeza: borde centrado en (0, 0), `w` de ancho, mirando a la derecha. */
export function drawHead(ctx: Ctx, kind: HatKind, w: number): void {
  if (!kind || kind === 'none') return;
  if (kind === 'santa' || kind === 'witch' || kind === 'scarf') return drawHat(ctx, kind, w);
  ctx.save();
  ctx.scale(w / 24, w / 24);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (kind === 'nightcap') {
    // Gorro de dormir azul a rayas, que cae hacia atrás.
    const cone = new Path2D('M-10 0 C-9 -10 -3 -15 3 -13.5 C-4 -17 -15 -14 -17 -3 C-13 -10 9 -19 10.5 0 Z');
    ctx.fillStyle = gradient(ctx, -12, -14, 9, 0, [[0, '#2f477f'], [0.5, '#5a7cc4'], [1, '#3a5796']]);
    ctx.fill(cone);
    ctx.save();
    ctx.clip(cone);
    ctx.strokeStyle = 'rgba(235,242,255,.55)';
    ctx.lineWidth = 1.3;
    for (let i = -4; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 4.2, 1);
      ctx.quadraticCurveTo(i * 3.4 - 1, -9, i * 2.2 - 5, -18);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#f4f1ea';
    ctx.beginPath();
    ctx.arc(-17, -2, 2.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = gradient(ctx, 0, -2.6, 0, 2.4, [[0, '#ffffff'], [1, '#d6d3cb']]);
    ctx.beginPath();
    ctx.roundRect(-11.5, -2.6, 23, 5, 2.5);
    ctx.fill();
  } else if (kind === 'bow') {
    ctx.translate(-4, 1);
    ctx.rotate(-0.22);
    for (const side of [-1, 1]) {
      ctx.fillStyle = gradient(ctx, 0, -6, side * 10, 5, [[0, '#a3174a'], [0.45, '#f0558a'], [1, '#c92a63']]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(side * 4, -8, side * 11, -9, side * 10.5, -1);
      ctx.bezierCurveTo(side * 11, 6, side * 4, 5, 0, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,10,45,.45)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(side * 1.5, -0.4);
      ctx.quadraticCurveTo(side * 5, -2.6, side * 8, -2);
      ctx.stroke();
    }
    ctx.fillStyle = gradient(ctx, 0, -2.8, 0, 2.8, [[0, '#f77fa8'], [1, '#b81f55']]);
    ctx.beginPath();
    ctx.ellipse(0, -0.3, 2.3, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'flower') {
    ctx.translate(-5, 1);
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.fillStyle = gradient(ctx, 0, 0, 0, -8, [[0, '#f5b9cf'], [0.4, '#ffffff'], [1, '#e9e4ee']]);
      ctx.beginPath();
      ctx.ellipse(0, -4.7, 2.7, 4.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,100,130,.28)';
      ctx.lineWidth = 0.4;
      ctx.stroke();
      ctx.restore();
    }
    const c = ctx.createRadialGradient(-0.8, -0.8, 0.3, 0, 0, 2.8);
    c.addColorStop(0, '#ffe27a');
    c.addColorStop(1, '#dd9614');
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(0, 0, 2.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'cap') {
    ctx.fillStyle = '#17325c';
    ctx.beginPath();
    ctx.moveTo(7, -2.6);
    ctx.bezierCurveTo(14, -3.6, 20, -1.6, 20.5, 1);
    ctx.bezierCurveTo(16, 1.4, 11, 1.4, 6, 1.6);
    ctx.fill();
    ctx.fillStyle = gradient(ctx, -9, -11, 9, 1, [[0, '#1b3b6e'], [0.45, '#3f73bd'], [1, '#234a86']]);
    ctx.beginPath();
    ctx.moveTo(-10.5, 1.4);
    ctx.bezierCurveTo(-11.5, -14, 10.5, -15, 11, 1.4);
    ctx.quadraticCurveTo(0, 2.8, -10.5, 1.4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,28,58,.4)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0.3, -10.6);
    ctx.quadraticCurveTo(-4.6, -6, -4.6, 1.8);
    ctx.moveTo(0.3, -10.6);
    ctx.quadraticCurveTo(5.4, -6, 5.6, 1.8);
    ctx.stroke();
    ctx.fillStyle = '#5b8fd8';
    ctx.beginPath();
    ctx.ellipse(0.3, -10.6, 1.5, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'crown') {
    ctx.fillStyle = gradient(ctx, -9, 0, 9, 0, [[0, '#a8710c'], [0.35, '#ffe48a'], [0.6, '#eeb62e'], [1, '#9c6507']]);
    ctx.beginPath();
    ctx.moveTo(-9, 1);
    ctx.lineTo(-10.4, -8.6);
    ctx.lineTo(-5, -4.2);
    ctx.lineTo(0, -11.4);
    ctx.lineTo(5, -4.2);
    ctx.lineTo(10.4, -8.6);
    ctx.lineTo(9, 1);
    ctx.quadraticCurveTo(0, 3, -9, 1);
    ctx.fill();
    ctx.strokeStyle = '#8a5a08';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    for (const [x, y, c] of [[-10.4, -9, '#e8475f'], [0, -11.8, '#49a7e8'], [10.4, -9, '#e8475f'], [-5, -0.4, '#49c08a'], [0, 0, '#e8475f'], [5, -0.4, '#49c08a']] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x, y, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath();
      ctx.arc(x - 0.4, y - 0.45, 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Lentes redondos vistos de frente: centro en (0, 0), `gap` es la distancia entre los ojos. */
export function drawGlasses(ctx: Ctx, gap: number): void {
  ctx.save();
  ctx.scale(gap / 20, gap / 20);
  ctx.lineCap = 'round';
  const r = 7.4;
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(214,232,250,.2)';
    ctx.beginPath();
    ctx.arc(side * 10, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(side * 10, 0, r - 2, Math.PI * 1.08, Math.PI * 1.42);
    ctx.stroke();
  }
  const frame = (color: string, width: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(side * 10 + r, 0);
      ctx.arc(side * 10, 0, r, 0, Math.PI * 2);
      ctx.moveTo(side * (10 + r), -1.2);
      ctx.lineTo(side * (13.6 + r), -2.6);
    }
    ctx.moveTo(-10 + r, -1.4);
    ctx.quadraticCurveTo(0, -4, 10 - r, -1.4);
    ctx.stroke();
  };
  frame('#2a211d', 2);
  frame('rgba(150,120,100,.55)', 0.5);
  ctx.restore();
}

function cup(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  ctx.fillStyle = '#1d2026';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = gradient(ctx, x - rx, y - ry, x + rx, y + ry, [[0, '#6d7684'], [0.5, '#3a404b'], [1, '#23272f']]);
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 0.74, ry * 0.76, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5ec2ef';
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 0.24, ry * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
}

function band(ctx: Ctx, path: (c: Ctx) => void): void {
  for (const [color, width] of [['#1d2026', 3.4], ['#59616e', 1.3]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    path(ctx);
    ctx.stroke();
  }
}

/** Audífonos de frente: `half` es la distancia del centro a cada oreja, `top` lo alto de la cabeza. */
export function drawHeadphonesFront(ctx: Ctx, half: number, top: number): void {
  const k = half / 26;
  ctx.save();
  ctx.scale(k, k);
  ctx.lineCap = 'round';
  const t = top / k;
  band(ctx, (c) => {
    c.moveTo(-26, 0);
    c.bezierCurveTo(-25, t * 1.28, 25, t * 1.28, 26, 0);
  });
  cup(ctx, -26, 2, 4.6, 8);
  cup(ctx, 26, 2, 4.6, 8);
  ctx.restore();
}

/** Audífonos de perfil: (0, 0) es lo alto de la cabeza, (`ex`, `ey`) la oreja y `k` la escala. */
export function drawHeadphonesSide(ctx: Ctx, ex: number, ey: number, k: number): void {
  ctx.save();
  ctx.scale(k, k);
  ctx.lineCap = 'round';
  const x = ex / k, y = ey / k;
  band(ctx, (c) => {
    c.moveTo(2.5, -0.6);
    c.quadraticCurveTo(-1, -1.5, x * 0.7, y * 0.5);
    c.lineTo(x, y);
  });
  cup(ctx, x, y, 6.6, 7.6);
  ctx.restore();
}

/** Medidas de una cabeza de frente, con el origen entre los ojos. */
export interface FrontHead {
  /** Distancia entre los ojos. */
  gap: number;
  /** Lo alto de la cabeza (negativo: hacia arriba) y el ancho de lo que lleva encima. */
  top: number;
  hat: number;
  /** Del centro a cada oreja, y a qué altura están. */
  half: number;
  earY: number;
}

/** Y de lado, con el origen donde va el gorro: ojo, oreja y ancho del gorro. */
export interface SideHead {
  eye: [number, number];
  ear: [number, number];
  hat: number;
}

/**
 * Qué lleva puesto y cuánto se ve cada cosa: aparecen y se van con un fundido.
 * Un adorno a la vez en la cabeza; con los audífonos, ninguno.
 */
export class Wardrobe {
  private kind: HatKind = null;
  private hatA = 0;
  private glassesA = 0;
  private phonesA = 0;
  /** Accesorios en foto (mascota realista) o dibujados. */
  real = false;

  update(dt: number, want: { hat: HatKind; glasses: boolean; phones: boolean }): void {
    const step = (v: number, on: boolean, up = 0.3, down = 0.14): number => Math.max(0, Math.min(1, v + (on ? dt / up : -dt / down)));
    this.glassesA = step(this.glassesA, want.glasses);
    this.phonesA = step(this.phonesA, want.phones);
    const hat = want.phones || want.hat === 'none' ? null : want.hat;
    this.hatA = step(this.hatA, hat === this.kind && !!hat);
    if (this.hatA === 0) this.kind = hat;
  }

  /** Algo está apareciendo o yéndose. */
  get changing(): boolean {
    return [this.hatA, this.glassesA, this.phonesA].some((a) => a > 0 && a < 1);
  }

  private fade(ctx: Ctx, alpha: number, draw: () => void): void {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    draw();
    ctx.restore();
  }

  /**
   * `sink`: cuánto se hunde en el pelo (gorra, corona y gorro de dormir van más calados).
   * `view`: 1 = de lado mirando a la derecha, 0 = de frente, -1 = a la izquierda (entre medio, un fundido).
   * `bend`: hacia dónde se va la punta, si es de tela.
   */
  hat(ctx: Ctx, w: number, sink = 0, view = 1, bend = 0): void {
    const kind = this.kind;
    const deep = kind === 'cap' || kind === 'crown' || kind === 'nightcap';
    const side = Math.min(1, Math.abs(view));
    const one = (front: boolean): void => {
      if (!front && view < 0) ctx.scale(-1, 1);
      if (this.real && drawPhotoHat(ctx, kind, w, front)) return;
      if (deep) ctx.translate(0, sink);
      drawHead(ctx, kind, kind === 'cap' || kind === 'nightcap' ? w * 1.14 : w);
    };
    this.fade(ctx, this.hatA, () => {
      // El borde queda fijo en la cabeza; se mueve lo de arriba.
      ctx.transform(1, 0, -bend * ((kind && SOFT[kind]) ?? 0), 1, 0, 0);
      if (side < 1) this.fade(ctx, Math.min(1, (1 - side) * 2), () => one(true));
      this.fade(ctx, side, () => one(false));
    });
  }

  /** Lentes y audífonos de frente (y el adorno, si `hat`). */
  front(ctx: Ctx, h: FrontHead, hat = true): void {
    this.fade(ctx, this.glassesA, () => {
      if (!this.real || !drawProp(ctx, 'lentes', h.gap / 20, 0.45)) drawGlasses(ctx, h.gap);
    });
    this.fade(ctx, this.phonesA, () => {
      // Un modelo para cada cabeza: la del cuy es más redonda.
      if (this.real && drawProp(ctx, h.top < -0.7 * h.gap ? 'audifonos-cuy' : 'audifonos-dog', h.gap / 20, 0.55)) return;
      ctx.translate(0, h.earY);
      drawHeadphonesFront(ctx, h.half, h.top - h.earY);
    });
    if (hat) {
      ctx.save();
      ctx.translate(0, h.top);
      this.hat(ctx, h.hat, 0, 0);
      ctx.restore();
    }
  }

  side(ctx: Ctx, h: SideHead): void {
    this.fade(ctx, this.glassesA, () => {
      ctx.translate(h.eye[0], h.eye[1]);
      const r = h.hat * 0.26;
      ctx.strokeStyle = '#2a211d';
      ctx.lineWidth = h.hat * 0.065;
      ctx.fillStyle = 'rgba(214,232,250,.2)';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.86, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.moveTo(-r * 0.86, -r * 0.1);
      ctx.lineTo((h.ear[0] - h.eye[0]) * 0.72, (h.ear[1] - h.eye[1]) * 0.6);
      ctx.stroke();
    });
    this.fade(ctx, this.phonesA, () => drawHeadphonesSide(ctx, h.ear[0], h.ear[1], h.hat / 28));
    this.hat(ctx, h.hat);
  }
}
