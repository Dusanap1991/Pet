/** Partículas sueltas alrededor de la mascota: corazones, "z" de sueño, "!", gotas y migas. */
import { drawProp, propImage } from './props';

type Kind = 'heart' | 'z' | 'bang' | 'crumb' | 'drop';

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  gravity: number;
  /** Inclinación propia (−1 a 1). */
  turn: number;
}

/** En foto: qué imagen usa cada una y cuántas unidades mide de ancho. */
const PHOTO: Partial<Record<Kind, [name: string, wide: number]>> = { heart: ['corazon', 16], drop: ['gota', 11], crumb: ['miga', 8] };

const OUTLINE = '#3A2212';
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export class Fx {
  private items: Particle[] = [];
  private photo = false;

  /** En foto, para la mascota realista; dibujadas para las otras. */
  set real(on: boolean) {
    this.photo = on;
    if (on) for (const [name] of Object.values(PHOTO)) propImage(name);
  }

  private add(p: Omit<Particle, 'turn'>): void {
    this.items.push({ ...p, turn: rand(-1, 1) });
  }

  get active(): boolean {
    return this.items.length > 0;
  }

  heart(x: number, y: number, s: number): void {
    this.add({
      kind: 'heart', x: x + rand(-10, 10) * s, y, vx: rand(-14, 14) * s, vy: -rand(34, 52) * s,
      life: 0, max: 1.3, size: rand(6.5, 9) * s, gravity: 0,
    });
  }

  z(x: number, y: number, s: number): void {
    this.add({ kind: 'z', x, y, vx: 10 * s, vy: -17 * s, life: 0, max: 2.4, size: 12 * s, gravity: 0 });
  }

  bang(x: number, y: number, s: number): void {
    this.add({ kind: 'bang', x, y, vx: 0, vy: -10 * s, life: 0, max: 0.75, size: 22 * s, gravity: 0 });
  }

  /** Gota de agua que cae junto al perro; `delay` escalona varias. */
  drop(x: number, y: number, s: number, delay = 0): void {
    this.add({
      kind: 'drop', x: x + rand(-26, 26) * s, y: y + rand(-8, 8) * s, vx: 0, vy: 10 * s,
      life: -delay, max: 1.1, size: rand(5, 7) * s, gravity: 160 * s,
    });
  }

  /** Una gotita de sudor que salta desde la sien, hacia `dir`. */
  sweat(x: number, y: number, s: number, dir: number): void {
    this.add({ kind: 'drop', x, y, vx: dir * rand(26, 42) * s, vy: -rand(38, 54) * s, life: 0, max: 0.8, size: rand(3.4, 4.4) * s, gravity: 190 * s });
  }

  crumb(x: number, y: number, s: number, wet = false): void {
    this.add({
      kind: wet ? 'drop' : 'crumb', x, y, vx: rand(-60, 60) * s, vy: -rand(40, 95) * s,
      life: 0, max: 0.55, size: rand(1.4, 2.6) * s, gravity: 420 * s,
    });
  }

  update(dt: number): void {
    for (const p of this.items) {
      p.life += dt;
      if (p.life < 0) continue;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'heart') p.x += Math.sin(p.life * 7) * 12 * dt;
    }
    this.items = this.items.filter((p) => p.life < p.max);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.items) {
      if (p.life < 0) continue;
      const k = p.life / p.max;
      const alpha = Math.min(1, p.life / 0.1) * (k > 0.65 ? (1 - k) / 0.35 : 1);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      if (this.photo && this.drawPhoto(ctx, p, k)) {
        ctx.restore();
        continue;
      }
      switch (p.kind) {
        case 'heart': {
          const r = p.size * Math.min(1, 0.4 + p.life * 4);
          ctx.beginPath();
          ctx.moveTo(0, r * 0.9);
          ctx.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.8, -r * 1.3, 0, -r * 0.45);
          ctx.bezierCurveTo(r * 0.8, -r * 1.3, r * 1.6, -r * 0.2, 0, r * 0.9);
          ctx.closePath();
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(1.5, p.size * 0.32);
          ctx.strokeStyle = OUTLINE;
          ctx.stroke();
          ctx.fillStyle = '#FF5C7A';
          ctx.fill();
          break;
        }
        case 'z':
        case 'bang': {
          const size = p.kind === 'z' ? p.size * (0.7 + k * 0.7) : p.size * Math.min(1, 0.5 + p.life * 6);
          ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(2.5, size * 0.22);
          ctx.strokeStyle = OUTLINE;
          const text = p.kind === 'z' ? 'z' : '!';
          ctx.strokeText(text, 0, 0);
          ctx.fillStyle = p.kind === 'z' ? '#FFFFFF' : '#FFD23F';
          ctx.fillText(text, 0, 0);
          break;
        }
        case 'drop': {
          const r = p.size;
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.7);
          ctx.bezierCurveTo(r * 0.5, -r * 0.8, r, -r * 0.2, r, r * 0.3);
          ctx.arc(0, r * 0.3, r, 0, Math.PI);
          ctx.bezierCurveTo(-r, -r * 0.2, -r * 0.5, -r * 0.8, 0, -r * 1.7);
          ctx.closePath();
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(1.5, r * 0.35);
          ctx.strokeStyle = OUTLINE;
          ctx.stroke();
          ctx.fillStyle = '#4FB3F6';
          ctx.fill();
          break;
        }
        case 'crumb': {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fillStyle = '#F3E3BF';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = OUTLINE;
          ctx.stroke();
          break;
        }
      }
      ctx.restore();
    }
  }

  /** Falso si la imagen todavía no carga (se dibuja mientras tanto). */
  private drawPhoto(ctx: CanvasRenderingContext2D, p: Particle, k: number): boolean {
    if (p.kind === 'z' || p.kind === 'bang') {
      // Las letras, limpias y con una sombra suave en vez del contorno.
      const size = p.kind === 'z' ? p.size * (0.7 + k * 0.7) : p.size * Math.min(1, 0.5 + p.life * 6);
      ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgb(20 14 8 / 75%)';
      ctx.shadowBlur = size * 0.3;
      ctx.shadowOffsetY = size * 0.06;
      ctx.fillStyle = p.kind === 'z' ? '#FFFFFF' : '#FFC93A';
      ctx.fillText(p.kind === 'z' ? 'z' : '!', 0, 0);
      return true;
    }
    const [name, wide] = PHOTO[p.kind] as [string, number];
    let across = p.size * 2.1;
    if (p.kind === 'heart') {
      // Se infla al salir y se mece mientras sube.
      across = p.size * 2.5 * Math.min(1, 0.4 + p.life * 4);
      ctx.rotate(p.turn * 0.22 + Math.sin(p.life * 5 + p.turn * 3) * 0.12);
    } else if (p.kind === 'drop') {
      // La punta queda siempre atrás, según hacia dónde vuela.
      across = p.size * 2;
      ctx.rotate(Math.atan2(-p.vx, p.vy));
    } else {
      ctx.rotate(p.turn * 3 + p.life * p.turn * 9);
    }
    return drawProp(ctx, name, across / wide, 0);
  }
}
