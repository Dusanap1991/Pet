/**
 * Los accesorios de las mascotas realistas: fotos de objetos en 3D (`scripts/props`), con la misma
 * luz de los videos. Los estilos dibujados siguen usando los accesorios dibujados.
 */
import data from '../../assets/props/medidas.json';

/** `x`, `y`: punto de apoyo en la imagen; `u`: píxeles por unidad del dibujo. */
export interface Shot { x: number; y: number; u: number; w: number; h: number }

const shots = data as Record<string, Shot>;
const images = new Map<string, HTMLImageElement>();
const shadows = new Map<string, HTMLCanvasElement>();

export const shot = (name: string): Shot => shots[name];
export const propUrl = (name: string): string => `../assets/props/${name}.webp`;

/** La imagen, o null si todavía no termina de cargar (la pide la primera vez). */
export function propImage(name: string): HTMLImageElement | null {
  let img = images.get(name);
  if (!img) {
    img = new Image();
    img.src = propUrl(name);
    images.set(name, img);
    // Decodificada antes de usarla: que no se trabe el primer cuadro.
    void img.decode().catch(() => undefined);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Una imagen para poner en la página. */
export function propHtml(name: string, cls = ''): string {
  return `<img class="prop ${cls}" src="${propUrl(name)}" alt="" draggable="false">`;
}

/** Silueta oscura y difusa: la sombra que hace sobre el pelo. */
function shadowOf(name: string, img: HTMLImageElement): HTMLCanvasElement {
  let c = shadows.get(name);
  if (!c) {
    const k = 0.25, pad = 12;
    c = document.createElement('canvas');
    c.width = Math.ceil(img.naturalWidth * k) + pad * 2;
    c.height = Math.ceil(img.naturalHeight * k) + pad * 2;
    const ctx = c.getContext('2d') as CanvasRenderingContext2D;
    ctx.filter = 'blur(4px)';
    ctx.drawImage(img, pad, pad, img.naturalWidth * k, img.naturalHeight * k);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#1a0f08';
    ctx.fillRect(0, 0, c.width, c.height);
    shadows.set(name, c);
  }
  return c;
}

/**
 * Dibuja un accesorio con su punto de apoyo en (0, 0); `k` son píxeles por unidad.
 * `shade`: cuánta sombra deja en lo que ya está dibujado (la mascota). Falso si aún no carga.
 */
export function drawProp(ctx: CanvasRenderingContext2D, name: string, k: number, shade = 0.5): boolean {
  const img = propImage(name);
  const s = shots[name];
  if (!img || !s) return false;
  const z = k / s.u;
  if (shade > 0) {
    const c = shadowOf(name, img);
    ctx.save();
    // Solo cae sobre la mascota, nunca en el aire.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha *= shade;
    ctx.drawImage(c, (-s.x - 48) * z, (-s.y - 48) * z + k * 1.1, c.width * 4 * z, c.height * 4 * z);
    ctx.restore();
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -s.x * z, -s.y * z, s.w * z, s.h * z);
  return true;
}
