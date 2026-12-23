/** Para descansar contigo: su manta, su celular y (dibujados) el sofá y el plato de agua. */
import type { Species } from '../shared/types';
import { drawProp } from './props';

type Ctx = CanvasRenderingContext2D;

/** Alto del asiento del sofá (unidades, para el perro): el de la foto y el dibujado. */
export const SOFA_SEAT = { real: 16, drawn: 25 };

/** Aparece y se va de a poco. */
export class Fade {
  private v = 0;
  constructor(private readonly up: number, private readonly down: number) {}
  update(dt: number, on: boolean): void {
    this.v = Math.max(0, Math.min(1, this.v + (on ? dt / this.up : -dt / this.down)));
  }
  get at(): number {
    return this.v * this.v * (3 - 2 * this.v);
  }
  get changing(): boolean {
    return this.v > 0 && this.v < 1;
  }
}

/** Lomo de las mascotas dibujadas cuando están echadas (x, alto). */
const DRAWN_BACK: Record<Species, [number, number][]> = {
  dog: [[-63, 0], [-64, 22], [-54, 35], [-34, 38], [-12, 37], [6, 38]],
  cuy: [[-49, 0], [-50, 20], [-40, 38], [-20, 46], [-4, 46]],
};

/** La manta sobre su lomo. Origen en el punto de apoyo, mirando a la derecha; `k`: px por unidad. */
export function drawBlanket(ctx: Ctx, species: Species, k: number, show: number, t: number, real: boolean): void {
  if (show <= 0) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, show * 1.6);
  // Cae desde arriba y se acomoda; después sube y baja apenas con la respiración.
  ctx.translate(-7 * (1 - show) * k, -26 * (1 - show) * k);
  ctx.scale(1, 1 + 0.007 * Math.sin(t * 1.7));
  if (!real || !drawProp(ctx, `manta-${species}`, k, 0.5)) {
    ctx.scale(k, k);
    const back = DRAWN_BACK[species];
    const [ex, ey] = back[back.length - 1];
    const path = new Path2D();
    path.moveTo(back[0][0], 1);
    for (let i = 1; i < back.length - 1; i++) {
      const [x, y] = back[i], [nx, ny] = back[i + 1];
      path.quadraticCurveTo(x, -y - 2, (x + nx) / 2, -(y + ny) / 2 - 2);
    }
    path.lineTo(ex, -ey - 2);
    path.quadraticCurveTo(ex - 1, -ey * 0.5, ex - 9, 1);
    path.closePath();
    ctx.fillStyle = '#e9d9b8';
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    ctx.globalAlpha *= 0.75;
    for (let x = back[0][0] - 6; x < ex + 10; x += 15) {
      ctx.fillStyle = '#4d8090';
      ctx.fillRect(x, -70, 5, 80);
      ctx.fillStyle = '#b4532f';
      ctx.fillRect(x + 10, -70, 1.2, 80);
    }
    for (let y = -62; y < 4; y += 14) {
      ctx.fillStyle = 'rgba(77,128,144,.75)';
      ctx.fillRect(-90, y, 120, 4.5);
      ctx.fillStyle = '#b4532f';
      ctx.fillRect(-90, y + 9, 120, 1.1);
    }
    ctx.restore();
    ctx.strokeStyle = '#4a2c18';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
  }
  ctx.restore();
}

/** Dónde se apoya el celular en cada mascota (unidades), y su medida: [x, ancho, alto]. */
const PHONE: Record<Species, [number, number, number]> = { dog: [-2.2, 25, 48], cuy: [0.8, 48, 25] };

/** La luz de la pantalla en el pecho y la cara: cambia con lo que está viendo. */
export function drawPhoneGlow(ctx: Ctx, species: Species, k: number, show: number, t: number): void {
  if (show <= 0) return;
  const [x, , h] = PHONE[species];
  const cut = Math.floor(t / 1.7);
  const hue = 190 + 70 * Math.sin(cut * 2.4);
  const beat = 0.2 + 0.07 * Math.sin(cut * 5.1) + 0.03 * Math.sin(t * 9);
  ctx.save();
  // Solo sobre la mascota, nunca en el aire.
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createRadialGradient(x * k, -h * k, 2 * k, x * k, -h * k, 46 * k);
  g.addColorStop(0, `hsla(${hue}, 85%, 82%, ${beat * show})`);
  g.addColorStop(1, `hsla(${hue}, 85%, 82%, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect((x - 50) * k, (-h - 50) * k, 100 * k, 100 * k);
  ctx.restore();
}

/** Su celular, apoyado delante. Origen en el punto de apoyo. */
export function drawPhone(ctx: Ctx, species: Species, k: number, show: number, t: number, real: boolean, x = PHONE[species][0]): void {
  if (show <= 0) return;
  const [, w, h] = PHONE[species];
  ctx.save();
  ctx.globalAlpha *= Math.min(1, show * 2);
  ctx.translate(x * k, (2 + (1 - show) * h * 0.8) * k);
  // Un toquecito cada tanto: pasa al siguiente video.
  const tap = Math.max(0, 1 - ((t % 3.4) / 0.25));
  ctx.rotate(0.02 * tap);
  if (!real || !drawProp(ctx, `celular-${species}`, k, 0.45)) {
    ctx.scale(k, k);
    ctx.fillStyle = '#5aa7a0';
    ctx.strokeStyle = '#2b4f4d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h, w, h, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2f6b67';
    ctx.beginPath();
    ctx.roundRect(species === 'cuy' ? w / 2 - 12 : -w / 2 + 2.4, -h + 2.4, 9.6, 9.6, 2.8);
    ctx.fill();
    ctx.fillStyle = '#fff3df';
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.4, 3.4, 2.7, 0, 0, Math.PI * 2);
    for (const [dx, dy] of [[-4, -3.6], [-1.4, -5.6], [1.4, -5.6], [4, -3.6]]) {
      ctx.moveTo(dx + 1.3, -h * 0.4 + dy);
      ctx.arc(dx, -h * 0.4 + dy, 1.3, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.restore();
}

/** Las patitas que sujetan el celular, en los estilos dibujados. */
export function drawPhonePaws(ctx: Ctx, species: Species, k: number, show: number, x: number, fur: string, line: string): void {
  if (show <= 0) return;
  const w = PHONE[species][1];
  ctx.save();
  ctx.globalAlpha *= Math.min(1, show * 2);
  ctx.translate(x * k, 0);
  ctx.scale(k, k);
  ctx.fillStyle = fur;
  ctx.strokeStyle = line;
  ctx.lineWidth = 1.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * (w / 2 + 1), -4, 6.4, 5.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** Sofá dibujado (`rim`: solo lo que queda delante de la mascota). */
export function sofaSvg(rim: boolean): string {
  const id = rim ? 'sfr' : 'sf';
  const back = `
  <ellipse cx="116" cy="108" rx="108" ry="3.4" fill="#1e1610" opacity=".22"/>
  <path d="M20 92 L20 34 C20 16 34 13 60 11 C96 8 136 8 172 11 C198 13 212 16 212 34 L212 92 Z" fill="url(#${id}b)"/>
  <g fill="#8d5a14" opacity=".55">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle cx="${44 + i * 24}" cy="34" r="1.9"/><circle cx="${56 + i * 24}" cy="50" r="1.9"/>`).join('')}</g>
  <path d="M26 74 C40 66 192 66 206 74 L206 90 L26 90 Z" fill="#e0a545"/>
  <path d="M34 73 C60 69 172 69 198 73" stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".4"/>`;
  return `<svg viewBox="0 0 232 111" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dc9c38"/><stop offset="1" stop-color="#a86c1c"/></linearGradient></defs>${rim ? '' : back}
  <path d="M22 86 L210 86 L210 102 L22 102 Z" fill="#b97a22"/>
  <path d="M8 104 L8 62 C8 50 32 50 32 62 L32 104 Z M200 104 L200 62 C200 50 224 50 224 62 L224 104 Z" fill="url(#${id}b)"/>
  <path d="M13 62 C14 56 26 56 27 62 M205 62 C206 56 218 56 219 62" stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".4"/>
  <path d="M16 104 h7 v5 h-7 Z M209 104 h7 v5 h-7 Z" fill="#5d3a20"/></svg>`;
}

export const WATER_SVG = `<svg viewBox="0 0 80 34" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M5 13 C6 27 16 32 40 32 C64 32 74 27 75 13 Z" fill="#f1eadc"/>
  <path d="M8 22 q4 -4 8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0" stroke="#2f7f96" stroke-width="1.6" fill="none"/>
  <ellipse cx="40" cy="13" rx="35" ry="8" fill="#2f7f96"/><ellipse cx="40" cy="13.6" rx="31" ry="6.2" fill="#6cc4da"/>
  <path d="M18 12 C26 9 38 8.6 46 9" stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".7"/></svg>`;
