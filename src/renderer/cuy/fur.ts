/**
 * Las partes del cuy (cuerpo, cabeza de lado y de frente, oreja, patas), con el
 * pelaje dibujado pelo a pelo. Se pintan una sola vez por color y después solo se
 * mueven, así que animarlo casi no cuesta.
 */
import type { CuyCoat } from '../../shared/types';

type RGB = [number, number, number];
const WHITE: RGB = [248, 242, 232];
const CINNAMON: RGB = [203, 126, 62];
const DARK: RGB = [56, 44, 40];
const GOLD: RGB = [226, 176, 106];
const GREY: RGB = [150, 144, 142];

interface Coat {
  body(x: number, y: number): RGB;
  head(x: number, y: number): RGB;
  face(x: number, y: number): RGB;
  ear: RGB;
  skin: RGB;
}

/** Borde irregular entre manchas. */
const wobble = (v: number, seed: number): number => Math.sin(v * 0.31 + seed) * 2.6 + Math.sin(v * 0.83 + seed * 2.1) * 1.3;
const plain = (c: RGB, ear: RGB = c, skin: RGB = [222, 158, 146]): Coat => ({ body: () => c, head: () => c, face: () => c, ear, skin });

export const COATS: Record<CuyCoat, Coat> = {
  tricolor: {
    body: (x, y) => (x < -17 + wobble(y, 1) ? CINNAMON : x < 7 + wobble(y, 4) ? WHITE : DARK),
    head: (x, y) => (x > 9 + wobble(y, 2) * 0.5 || y > 7 + wobble(x, 3) * 0.4 ? WHITE : CINNAMON),
    face: (x) => (Math.abs(x) < 4.5 + wobble(x, 1) * 0.3 ? WHITE : x < 0 ? CINNAMON : DARK),
    ear: [92, 62, 52],
    skin: [226, 164, 150],
  },
  canela: { ...plain(CINNAMON, [150, 88, 62]), head: (x, y) => (y > 9 + wobble(x, 2) * 0.4 ? GOLD : CINNAMON) },
  dorado: { ...plain(GOLD, [206, 150, 120]), body: (x, y) => (y > 10 + wobble(x, 5) ? WHITE : GOLD), head: (x, y) => (x > 13 + wobble(y, 2) * 0.4 ? WHITE : GOLD), face: (x) => (Math.abs(x) < 3.6 ? WHITE : GOLD) },
  blanco: plain(WHITE, [232, 178, 168]),
  negro: { ...plain(DARK, [80, 60, 58], [120, 88, 84]), head: (x, y) => (x > 17 + wobble(y, 1) * 0.4 ? [92, 74, 66] : DARK) },
  gris: { ...plain(GREY, [128, 104, 104]), body: (x, y) => (x > -4 + wobble(y, 2) && x < 14 + wobble(y, 6) ? WHITE : GREY), face: (x) => (Math.abs(x) < 4 ? WHITE : GREY) },
};

/** Pixeles por unidad de las partes ya pintadas. */
export const RES = 5;

export interface Sprite {
  img: HTMLCanvasElement;
  /** Esquina superior izquierda, en unidades, respecto del centro de la parte. */
  x: number;
  y: number;
  w: number;
  h: number;
}

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Part {
  path: string;
  box: [number, number, number, number];
  color(x: number, y: number): RGB;
  /** Hacia dónde va el pelo en cada punto (radianes). */
  lay(x: number, y: number): number;
  hairs: number;
  length: number;
  seed: number;
}

function paint(p: Part): Sprite {
  const [x0, y0, w, h] = p.box;
  const img = document.createElement('canvas');
  img.width = Math.ceil(w * RES);
  img.height = Math.ceil(h * RES);
  const c = img.getContext('2d')!;
  c.scale(RES, RES);
  c.translate(-x0, -y0);
  const shape = new Path2D(p.path);
  const rand = rng(p.seed);
  // Relleno de base: que no se vea el fondo entre los pelos.
  const [mr, mg, mb] = p.color(x0 + w / 2, y0 + h / 2);
  c.fillStyle = `rgb(${mr * 0.8},${mg * 0.8},${mb * 0.8})`;
  c.fill(shape);
  c.save();
  c.clip(shape);
  for (let y = y0; y < y0 + h; y += 1.5) {
    for (let x = x0; x < x0 + w; x += 1.5) {
      const [r, g, b] = p.color(x, y);
      c.fillStyle = `rgb(${r * 0.86},${g * 0.86},${b * 0.86})`;
      c.fillRect(x, y, 1.7, 1.7);
    }
  }
  c.restore();
  // Pelos: los del borde se salen un poco de la silueta.
  c.lineCap = 'round';
  let placed = 0;
  for (let i = 0; placed < p.hairs && i < p.hairs * 4; i++) {
    const x = x0 + rand() * w, y = y0 + rand() * h;
    if (!c.isPointInPath(shape, (x - x0) * RES, (y - y0) * RES)) continue;
    placed++;
    const [r, g, b] = p.color(x + (rand() - 0.5) * 2.4, y + (rand() - 0.5) * 2.4);
    const light = 0.74 + rand() * 0.42;
    const a = p.lay(x, y) + (rand() - 0.5) * 0.55;
    const len = p.length * (0.6 + rand() * 0.7);
    const bend = (rand() - 0.5) * 0.5;
    c.strokeStyle = `rgba(${Math.min(255, r * light)},${Math.min(255, g * light)},${Math.min(255, b * light)},${0.55 + rand() * 0.35})`;
    c.lineWidth = 0.32 + rand() * 0.42;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a) * len * 0.5, y + Math.sin(a) * len * 0.5, x + Math.cos(a + bend) * len, y + Math.sin(a + bend) * len);
    c.stroke();
  }
  // Volumen: luz de arriba, sombra abajo.
  c.globalCompositeOperation = 'source-atop';
  const g = c.createLinearGradient(0, y0, 0, y0 + h);
  g.addColorStop(0, 'rgba(255,248,232,0.26)');
  g.addColorStop(0.38, 'rgba(255,248,232,0)');
  g.addColorStop(0.62, 'rgba(40,22,14,0.04)');
  g.addColorStop(1, 'rgba(40,22,14,0.46)');
  c.fillStyle = g;
  c.fillRect(x0, y0, w, h);
  c.globalCompositeOperation = 'source-over';
  return { img, x: x0, y: y0, w, h };
}

export interface CuyParts {
  body: Sprite;
  head: Sprite;
  face: Sprite;
  coat: Coat;
}

const cache = new Map<CuyCoat, CuyParts>();

export function parts(coat: CuyCoat): CuyParts {
  let out = cache.get(coat);
  if (!out) {
    const k = COATS[coat] ?? COATS.tricolor;
    out = {
      coat: k,
      body: paint({
        path: 'M-43 5C-45 -17 -28 -25 -5 -25.5C17 -26 36 -21 42 -6C45 6 37 19 20 20.5C0 22.5 -20 22.5 -32 19.5C-40 17 -43 12 -43 5Z',
        box: [-52, -33, 104, 62], color: k.body, seed: 7, hairs: 5200, length: 7.5,
        // Hacia la cola, y cayendo por los costados.
        lay: (x, y) => Math.PI - 0.12 - Math.max(0, y + 8) * 0.026 - Math.max(0, -x - 22) * 0.02,
      }),
      head: paint({
        path: 'M-21 6C-23 -12 -10 -19.5 4 -17.5C14 -16 22 -8.5 24.5 -0.5C26 6 22.5 11 14 13.5C4 16.5 -8 17 -14 14.5C-19 12.5 -21 10 -21 6Z',
        box: [-29, -26, 60, 50], color: k.head, seed: 11, hairs: 3000, length: 4.6,
        // Desde el hocico hacia atrás, abriéndose.
        lay: (x, y) => Math.atan2(y - 1, x - 27),
      }),
      face: paint({
        path: 'M0 -18.5C12 -18.5 20 -10 20.5 1C21 11 13 16 0 16.5C-13 16 -21 11 -20.5 1C-20 -10 -12 -18.5 0 -18.5Z',
        box: [-28, -26, 56, 50], color: k.face, seed: 23, hairs: 2900, length: 4.6,
        lay: (x, y) => Math.atan2(y - 6, x),
      }),
    };
    cache.set(coat, out);
  }
  return out;
}
