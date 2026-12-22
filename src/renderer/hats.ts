/** Gorros de temporada para el cuy y para el perro realista. */
import type { Outfit } from '../shared/types';

/** Dibuja el gorro con su borde centrado en (0, 0), de `w` de ancho, mirando a la derecha. */
export function drawHat(ctx: CanvasRenderingContext2D, outfit: Outfit, w: number, sway = 0): void {
  if (outfit !== 'santa' && outfit !== 'witch') return;
  ctx.save();
  ctx.scale(w / 24, w / 24);
  ctx.lineJoin = 'round';
  if (outfit === 'santa') {
    const tip = -12 - sway * 3;
    const g = ctx.createLinearGradient(-10, -14, 8, 0);
    g.addColorStop(0, '#8f1420');
    g.addColorStop(0.5, '#d3252f');
    g.addColorStop(1, '#a81824');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.bezierCurveTo(-9, -11, -4, -17, 2, -16);
    ctx.bezierCurveTo(-3, -17.5, -13, -16, tip, -7 + sway);
    ctx.bezierCurveTo(-11, -13, 9, -20, 10.5, 0);
    ctx.closePath();
    ctx.fill();
    // Pompón y borde peludos.
    const fluff = (x: number, y: number, r: number): void => {
      const f = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
      f.addColorStop(0, '#ffffff');
      f.addColorStop(0.7, '#f1ece4');
      f.addColorStop(1, '#cfc8bd');
      ctx.fillStyle = f;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    fluff(tip, -6 + sway, 3.1);
    for (let i = 0; i <= 8; i++) fluff(-11 + i * 2.75, Math.sin(i * 2.1) * 0.35 - 0.2, 2.6);
  } else {
    ctx.fillStyle = '#241b2e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(-8, 0, 8, 0);
    g.addColorStop(0, '#1b1424');
    g.addColorStop(0.5, '#43345a');
    g.addColorStop(1, '#221a2e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-8, -0.6);
    ctx.quadraticCurveTo(-4, -14, -7 - sway * 2, -22);
    ctx.quadraticCurveTo(4, -15, 8, -0.6);
    ctx.quadraticCurveTo(0, 1.6, -8, -0.6);
    ctx.fill();
    ctx.fillStyle = '#e8892b';
    ctx.beginPath();
    ctx.moveTo(-7.6, -2);
    ctx.quadraticCurveTo(0, 0.4, 7.6, -2);
    ctx.lineTo(7, -4.6);
    ctx.quadraticCurveTo(0, -2.4, -6.9, -4.6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
