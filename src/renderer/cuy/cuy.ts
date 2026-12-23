/**
 * El cuy: mismo comportamiento que el perro (Dog), otro cuerpo y otros gestos.
 * Cada estado define una postura; el cuerpo va hacia ella con suavidad, así que
 * nunca hay saltos entre un movimiento y otro.
 */
import type { CuyCoat, Outfit } from '../../shared/types';
import type { PetView } from '../dog/dog';
import { drawHat } from '../hats';
import { parts, type CuyParts, type Sprite } from './fur';

/** Postura, en unidades del dibujo (mirando a la derecha, el suelo en y = 0). */
interface Pose {
  /** Centro del cuerpo. */
  bx: number;
  by: number;
  /** Inclinación del cuerpo (negativo = levanta la cabeza). */
  rot: number;
  sx: number;
  sy: number;
  /** Cabeza respecto del cuerpo. */
  hx: number;
  hy: number;
  hrot: number;
  ear: number;
  /** 0 cerrados, 1 abiertos. */
  eye: number;
  mouth: number;
  /** Cuánto se ven las patas (echado las esconde). */
  legs: number;
  /** 1 = la cara mira de frente. */
  look: number;
  /** Salto. */
  hop: number;
  /** Lo tienen tomado: cuelga estirado. */
  hang: number;
}

const REST: Pose = { bx: 0, by: -25, rot: 0, sx: 1, sy: 1, hx: 39, hy: -5, hrot: 0, ear: 0, eye: 1, mouth: 0, legs: 1, look: 0, hop: 0, hang: 0 };
/** Qué tan rápido llega cada cosa a su lugar (más = más rápido). */
const SPEED: Partial<Record<keyof Pose, number>> = { eye: 26, mouth: 20, hop: 40, look: 13, hang: 11, hrot: 10 };
const TAU = Math.PI * 2;

export class Cuy {
  private pose: Pose = { ...REST };
  private look: CuyParts | null = null;
  private t = 0;
  private step = 0;
  private faceVis = 1;
  /** Olfateo: ráfagas cortas, como los cuyes de verdad. */
  private sniff = 0;
  private sniffT = 0;
  private flick = 0;
  private view: PetView | null = null;
  outfit: Outfit = null;
  /** Lo que lleva puesto. De lado, el origen es donde va el gorro; de frente, entre los ojos. */
  wear: ((ctx: CanvasRenderingContext2D, front: boolean) => void) | null = null;

  setCoat(coat: CuyCoat): void {
    this.look = parts(coat);
  }

  private target(v: PetView): Pose {
    const p: Pose = { ...REST };
    const s = v.state;
    const t = v.stateT;
    const breath = Math.sin(this.t * (v.posture === 'sleep' ? 1.8 : 3.4));
    p.sy += breath * 0.014;
    p.sx -= breath * 0.006;
    p.ear = Math.sin(this.t * 0.7) * 0.05 + this.flick;

    if (v.posture === 'sit') Object.assign(p, { rot: -0.3, bx: -3, by: -27, hx: 35, hy: -9, hrot: 0.16 });
    if (v.posture === 'lie' || v.posture === 'sleep') Object.assign(p, { by: -20.5, sx: 1.07, sy: 0.9 + breath * 0.02, hx: 41, hy: 1, hrot: 0.05, legs: 0.15 });
    if (v.posture === 'sleep') Object.assign(p, { hy: 4, hrot: 0.2, eye: 0, ear: 0.22, legs: 0 });

    if (v.moving) {
      const run = s === 'run' || s === 'fetch' || s === 'chase';
      const w = this.step * TAU;
      p.by += Math.sin(w * 2) * (run ? 1.8 : 0.9);
      p.rot += Math.sin(w * 2 + 0.8) * (run ? 0.05 : 0.022);
      p.sx += (run ? 0.08 : 0.025) + Math.sin(w * 2) * (run ? 0.05 : 0.015);
      p.sy -= run ? 0.05 : 0.015;
      p.hx += run ? 4 : 1.5;
      p.hrot += 0.04;
      p.ear += run ? 0.25 : 0;
    }
    switch (s) {
      case 'eat': case 'pickup': {
        // Baja la cabeza y mastica cortito y rápido.
        const chew = Math.sin(this.t * 34);
        Object.assign(p, { hx: 41, hy: 9 + chew * 0.5, hrot: 0.42 + chew * 0.03, rot: 0.06, mouth: 0.25 + 0.22 * chew });
        break;
      }
      case 'sniff': case 'search':
        Object.assign(p, { hy: 7 + Math.sin(this.t * 9) * 0.7, hx: 42, hrot: 0.34, rot: 0.04 });
        break;
      case 'alert':
        Object.assign(p, { rot: -0.24, by: -27, hy: -11, hx: 36, hrot: 0.05, ear: -0.3 });
        break;
      case 'bark': {
        // "¡Cuy, cuy!": estira el cuello y abre la boca en cada chillido.
        const beat = Math.max(0, Math.sin(t * TAU / 0.42));
        Object.assign(p, { rot: p.rot - 0.1 - beat * 0.06, hy: p.hy - 4 - beat * 2.5, hrot: p.hrot - 0.12 - beat * 0.16, mouth: beat, ear: -0.25 });
        break;
      }
      case 'happy': {
        // "Popcorn": saltitos con giro del cuerpo, de pura alegría.
        if (v.posture === 'stand' && t < 1.35) {
          const phase = (t / 0.45) % 1;
          const n = Math.floor(t / 0.45);
          p.hop = Math.sin(phase * Math.PI) * (20 - n * 4);
          p.rot += Math.sin(phase * Math.PI) * (n % 2 ? 0.26 : -0.3);
          p.hrot += Math.sin(phase * TAU) * 0.22;
          p.sy += phase < 0.12 || phase > 0.9 ? -0.13 : 0.06;
          p.ear = -0.4;
        } else {
          p.hrot += Math.sin(t * 16) * 0.06;
          p.rot += Math.sin(t * 16) * 0.018;
        }
        p.eye = 0.8;
        break;
      }
      case 'yawn': {
        const open = Math.sin(Math.min(1, t / Math.max(0.6, v.stateDur * 0.8)) * Math.PI);
        Object.assign(p, { mouth: open * 1.6, eye: 1 - open, hrot: -0.3 * open, hy: -5 - open * 5, ear: 0.3 * open });
        break;
      }
      case 'stretch': {
        const k = Math.sin(Math.min(1, t / Math.max(0.8, v.stateDur)) * Math.PI);
        Object.assign(p, { sx: 1 + 0.2 * k, sy: 1 - 0.13 * k, by: -25 + 4 * k, rot: 0.13 * k, hx: 39 + 7 * k, hy: -5 + 3 * k, hrot: -0.2 * k, eye: 1 - 0.6 * k });
        break;
      }
      case 'bow':
        Object.assign(p, { rot: 0.2 + Math.sin(this.t * 22) * 0.03, by: -22, hy: 1, hrot: -0.22 });
        break;
      case 'shake':
        p.rot += Math.sin(this.t * 52) * 0.09;
        p.hrot += Math.sin(this.t * 52 + 1.4) * 0.26;
        p.ear = Math.sin(this.t * 52) * 0.6;
        p.eye = 0.2;
        break;
      case 'spin':
        p.hop = Math.abs(Math.sin(t * 7)) * 5;
        p.ear = 0.3;
        break;
      case 'drag': case 'fall':
        Object.assign(p, { hang: 1, sx: 1.13, sy: 0.9, hrot: 0.3, hx: 38, hy: -8, ear: 0.35, legs: 1 });
        break;
    }
    if (v.looking) {
      p.look = 1;
      p.hrot *= 0.3;
      p.hy -= 2;
    }
    if (v.blink) p.eye = 0;
    return p;
  }

  update(dt: number, v: PetView): void {
    this.view = v;
    this.t += dt;
    // Las patas avanzan con la distancia: pasitos cortos y rápidos.
    this.step = v.gaitPhase * 2;
    this.sniffT -= dt;
    if (this.sniffT <= 0) {
      this.sniff = this.sniff ? 0 : 1;
      this.sniffT = this.sniff ? 0.5 + Math.random() * 1.1 : 0.6 + Math.random() * 1.9;
      if (Math.random() < 0.3) this.flick = -0.45;
    }
    this.flick *= Math.exp(-9 * dt);
    const goal = this.target(v);
    for (const k of Object.keys(goal) as (keyof Pose)[]) this.pose[k] += (goal[k] - this.pose[k]) * (1 - Math.exp(-(SPEED[k] ?? 14) * dt));
    this.faceVis += (v.facing - this.faceVis) * (1 - Math.exp(-13 * dt));
  }

  /** Un punto de la cabeza (en sus unidades) respecto del apoyo, en px. */
  private headPoint(x: number, y: number): { x: number; y: number } {
    const p = this.pose, v = this.view!;
    const c = Math.cos(p.hrot), s = Math.sin(p.hrot);
    const hx = p.hx * p.sx + x * c - y * s, hy = p.hy * p.sy + x * s + y * c;
    const a = p.rot - p.hang * 1.05;
    const X = p.bx + hx * Math.cos(a) - hy * Math.sin(a), Y = p.by - p.hop + hx * Math.sin(a) + hy * Math.cos(a);
    return { x: X * this.faceVis * v.scale, y: Y * v.scale };
  }

  head(): { x: number; y: number } {
    return this.headPoint(0, -8);
  }

  mouth(): { x: number; y: number } {
    return this.headPoint(24, 11);
  }

  hit(lx: number, ly: number): boolean {
    const v = this.view;
    if (!v) return false;
    const x = (lx / v.scale) * (this.faceVis < 0 ? -1 : 1), y = ly / v.scale;
    const p = this.pose;
    const pad = 5;
    if (((x - p.bx) / (44 + pad)) ** 2 + ((y - p.by + p.hop) / (27 + pad)) ** 2 < 1) return true;
    const h = this.headPoint(2, 0);
    return Math.hypot(lx - h.x, ly - h.y) < (22 + pad) * v.scale;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const v = this.view;
    if (!v || !this.look) return;
    const p = this.pose;
    const u = v.scale;
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    // Sombra: se achica y aclara al saltar.
    const air = Math.min(1, (v.lift + p.hop) / 90);
    if (air < 1) {
      const y = v.lift * u;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(30,22,16,${0.36 * (1 - air)})`);
      g.addColorStop(0.6, `rgba(30,22,16,${0.18 * (1 - air)})`);
      g.addColorStop(1, 'rgba(30,22,16,0)');
      ctx.save();
      ctx.translate(6 * u * this.faceVis, y - u);
      ctx.scale(54 * u * (1 - 0.35 * air), 5.4 * u);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    const fv = Math.abs(this.faceVis) < 0.12 ? 0.12 * Math.sign(this.faceVis || 1) : this.faceVis;
    ctx.scale(u * (1 + (1 - v.squash) * 0.5), u * v.squash);
    if (p.hang > 0.01) {
      // Cuelga de la nuca, desde donde lo tomaste, y se balancea.
      ctx.translate((v.pivotX / u) * p.hang, (v.pivotY / u) * p.hang);
      ctx.rotate(v.rot * p.hang);
      ctx.translate(-22 * p.hang * Math.sign(fv), 62 * p.hang);
    }
    ctx.scale(fv, 1);
    ctx.translate(p.bx, p.by - p.hop);
    ctx.rotate(p.rot - p.hang * 1.05);

    const gait = v.moving ? 1 : 0;
    const dangle = p.hang > 0.3 || p.hop > 3 ? 1 : 0;
    // Patas del otro lado, más oscuras y atrás.
    this.leg(ctx, 24, 0.5, gait, dangle, 0.78, false);
    this.leg(ctx, -24, 0, gait, dangle, 0.78, true);
    ctx.save();
    ctx.scale(p.sx, p.sy);
    this.sprite(ctx, this.look.body);
    ctx.restore();
    this.leg(ctx, 20, 0, gait, dangle, 1, false);
    this.leg(ctx, -28, 0.5, gait, dangle, 1, true);
    this.drawHead(ctx, p, v);
    ctx.restore();
  }

  private sprite(ctx: CanvasRenderingContext2D, s: Sprite): void {
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
  }

  /** Patita rosada de cuatro dedos; la de atrás es más larga. */
  private leg(ctx: CanvasRenderingContext2D, x: number, phase: number, gait: number, dangle: number, light: number, back: boolean): void {
    const p = this.pose;
    if (p.legs < 0.05) return;
    const w = (this.step + phase) * TAU;
    const swing = gait * Math.sin(w) * (back ? 7 : 6);
    const lift = gait * Math.max(0, Math.cos(w)) * 4 + dangle * -3;
    const [r, g, b] = this.look!.coat.skin.map((c, i) => c * light * [0.9, 0.82, 0.8][i]);
    ctx.save();
    // Las patas quedan en el suelo aunque el cuerpo se incline.
    const a = p.rot - p.hang * 1.05;
    const ground = -(p.by) - (dangle ? 0 : x * Math.sin(p.rot));
    ctx.translate(x * p.sx + swing, (dangle ? 21 : Math.min(27, ground)) - lift - (1 - p.legs) * 5);
    ctx.rotate(dangle ? 0.5 + Math.sin(this.t * 5 + phase * 6) * 0.2 : -a);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    const len = back ? 13 : 9.5;
    ctx.beginPath();
    ctx.ellipse(1, -2.1, len / 2, 2.4, 0, 0, TAU);
    ctx.fill();
    for (let i = 0; i < (back ? 3 : 4); i++) {
      ctx.beginPath();
      ctx.ellipse(len / 2 - 0.4 + (i % 2) * 0.9, -3.4 + i * 1.05, 2.1, 0.95, 0.1, 0, TAU);
      ctx.fill();
    }
    // La pata se pierde en el pelo.
    ctx.strokeStyle = `rgba(60,30,20,${0.25 * light})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-len / 2 + 1, -0.2);
    ctx.lineTo(len / 2, -0.2);
    ctx.stroke();
    ctx.restore();
  }

  private ear(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, k = 1, light = 1): void {
    const [r, g, b] = this.look!.coat.ear;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(k, k);
    const g1 = ctx.createLinearGradient(0, -2, -9, 9);
    g1.addColorStop(0, `rgb(${r * light},${g * light},${b * light})`);
    g1.addColorStop(1, `rgb(${Math.min(255, r * 1.3 + 22) * light},${Math.min(255, g * 1.2 + 16) * light},${Math.min(255, b * 1.2 + 16) * light})`);
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.moveTo(4, -3);
    ctx.bezierCurveTo(-3, -8, -14, -4, -13, 4);
    ctx.bezierCurveTo(-12.5, 9, -8, 11, -4, 8);
    ctx.bezierCurveTo(1, 5, 5, 3, 4, -3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(50,25,18,0.28)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
  }

  private eye(ctx: CanvasRenderingContext2D, x: number, y: number, open: number, r = 3.7): void {
    ctx.save();
    ctx.translate(x, y);
    if (open < 0.18) {
      ctx.strokeStyle = 'rgba(30,18,14,0.85)';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -1.6, r * 0.9, 0.35, Math.PI - 0.35);
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.scale(1, Math.min(1, open));
    ctx.fillStyle = 'rgba(40,22,16,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r + 1, r + 0.7, 0, 0, TAU);
    ctx.fill();
    const g = ctx.createRadialGradient(-0.8, 1.2, 0.3, 0, 0, r);
    g.addColorStop(0, '#5a3826');
    g.addColorStop(0.55, '#24140e');
    g.addColorStop(1, '#0d0705');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(1.2, -1.4, r * 0.29, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(-1.3, 1.3, r * 0.18, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawHead(ctx: CanvasRenderingContext2D, p: Pose, v: PetView): void {
    const L = this.look!;
    const awake = v.posture !== 'sleep';
    const tw = this.sniff && awake ? Math.sin(this.t * 46) : 0;
    ctx.save();
    ctx.translate(p.hx * p.sx, p.hy * p.sy);
    ctx.rotate(p.hrot);
    // Sombra de la cabeza sobre el cuerpo: la separa sin que parezca pegada.
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const sh = ctx.createRadialGradient(-3, 3, 10, -3, 3, 26);
    sh.addColorStop(0, 'rgba(30,16,10,0.34)');
    sh.addColorStop(1, 'rgba(30,16,10,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(-32, -26, 60, 56);
    ctx.restore();

    const side = 1 - p.look;
    if (side > 0.5) {
      const k = side * 2 - 1;
      ctx.scale(0.55 + 0.45 * k, 1);
      this.ear(ctx, -1, -14.5, -0.35 + p.ear, 0.8, 0.74);
      this.sprite(ctx, L.head);
      this.ear(ctx, -6.5, -11.5, -0.1 + p.ear, 1, 1);
      this.eye(ctx, 7.6, -5.2, p.eye);
      // Hocico: nariz que se mueve al olfatear y boca partida.
      const n = tw * 0.45;
      const [r, g, b] = L.coat.skin;
      ctx.fillStyle = `rgb(${r * 0.86},${g * 0.78},${b * 0.78})`;
      ctx.beginPath();
      ctx.ellipse(23.4, 0.2 + n, 1.9, 2.6, 0.25, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(40,16,12,0.7)';
      ctx.beginPath();
      ctx.ellipse(24, 0.4 + n, 0.55, 0.9, 0.5, 0, TAU);
      ctx.fill();
      this.sideMouth(ctx, p.mouth, n);
      this.whiskers(ctx, 19.5, 4.5 + n * 0.6, 1, tw);
      ctx.translate(2.5, -15.6);
      ctx.rotate(-0.06);
      drawHat(ctx, this.outfit, 21, p.hop * 0.06);
      this.wear?.(ctx, false);
    } else {
      const k = 1 - side * 2;
      ctx.scale(0.55 + 0.45 * k, 1);
      ctx.translate(2, 0);
      this.ear(ctx, -13, -12.5, 0.12 + p.ear, 1, 1);
      ctx.save();
      ctx.scale(-1, 1);
      this.ear(ctx, -13, -12.5, 0.12 + p.ear, 1, 0.95);
      ctx.restore();
      this.sprite(ctx, L.face);
      this.eye(ctx, -11.4, -3.4, p.eye, 3.6);
      this.eye(ctx, 11.4, -3.4, p.eye, 3.6);
      const n = tw * 0.4;
      const [r, g, b] = L.coat.skin;
      ctx.fillStyle = `rgb(${r * 0.88},${g * 0.8},${b * 0.8})`;
      ctx.beginPath();
      ctx.moveTo(-3.2, 3 + n);
      ctx.quadraticCurveTo(0, 1.4 + n, 3.2, 3 + n);
      ctx.quadraticCurveTo(2.4, 6.4 + n, 0, 6.8 + n);
      ctx.quadraticCurveTo(-2.4, 6.4 + n, -3.2, 3 + n);
      ctx.fill();
      ctx.strokeStyle = 'rgba(50,24,18,0.7)';
      ctx.lineWidth = 0.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 6.8 + n);
      ctx.lineTo(0, 9);
      ctx.moveTo(-3.4, 10.4);
      ctx.quadraticCurveTo(-1.4, 10.8, 0, 9);
      ctx.quadraticCurveTo(1.4, 10.8, 3.4, 10.4);
      ctx.stroke();
      this.whiskers(ctx, 6, 7, 1, tw);
      ctx.save();
      ctx.scale(-1, 1);
      this.whiskers(ctx, 6, 7, 1, tw);
      ctx.restore();
      ctx.translate(0, -15.4);
      drawHat(ctx, this.outfit, 24);
      ctx.translate(0, 12);
      this.wear?.(ctx, true);
    }
    ctx.restore();
  }

  private sideMouth(ctx: CanvasRenderingContext2D, open: number, n: number): void {
    ctx.lineCap = 'round';
    if (open > 0.12) {
      // Boca abierta, con los dos dientes de arriba.
      const o = Math.min(1.6, open);
      ctx.fillStyle = '#5b1f1c';
      ctx.beginPath();
      ctx.moveTo(22.5, 4.5 + n);
      ctx.quadraticCurveTo(16, 6, 14.5, 7);
      ctx.quadraticCurveTo(16.5, 8 + o * 5.4, 21.5, 6.6 + o * 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fbf3df';
      ctx.beginPath();
      ctx.roundRect(19.3, 4.6 + n, 2.3, 1.4 + o * 1.7, 0.7);
      ctx.fill();
      if (o > 0.7) {
        ctx.fillStyle = '#d98a86';
        ctx.beginPath();
        ctx.ellipse(18.2, 7 + o * 3.2, 2.6, 1.3, -0.15, 0, TAU);
        ctx.fill();
      }
      return;
    }
    ctx.strokeStyle = 'rgba(50,24,18,0.65)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(22.8, 3.4 + n);
    ctx.quadraticCurveTo(21.6, 6.4 + n, 17.2, 7);
    ctx.stroke();
  }

  private whiskers(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, tw: number): void {
    ctx.strokeStyle = 'rgba(255,252,244,0.75)';
    ctx.lineWidth = 0.34;
    for (let i = 0; i < 4; i++) {
      const a = -0.35 + i * 0.26 + tw * 0.05;
      ctx.beginPath();
      ctx.moveTo(x, y + i * 0.6);
      ctx.quadraticCurveTo(x + dir * 6, y + Math.sin(a) * 6, x + dir * 12, y + Math.sin(a) * 13 + 1.5);
      ctx.stroke();
    }
  }
}
