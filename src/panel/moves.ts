/** Galería: cada tarjeta muestra el movimiento (se mueve al pasar por encima) y con un clic lo hace. */
import cuy from '../../assets/cuy/manifest.json';
import dog from '../../assets/dog/manifest.json';
import sizes from '../../assets/props/medidas.json';
import type { Move, MoveGroup, MoveProp } from '../main/moves';
import type { Species } from '../shared/types';
import { $, el, panel } from './panel';

interface MovesView {
  name: string;
  species: Species;
  /** Carpeta de los videos de su color, o '' si está en un estilo dibujado. */
  videos: string;
  filter: string;
  keyboard: string;
  groups: MoveGroup[];
}

interface Clip { width: number; height: number; anchorX: number; anchorY: number; zoom: number }
interface Shot { x: number; y: number; u: number; w: number; h: number }

const shots = sizes as Record<string, Shot>;
/** La tarjeta mide esto, en unidades del dibujo (el perro mide 175 de largo). */
const STAGE_W = 214;
const STAGE_H = (STAGE_W * 2) / 3;
const FLOOR = 10;
/** Alto del asiento del sofá. */
const SEAT: Record<Species, number> = { dog: 16, cuy: 12 };

const status = $<HTMLParagraphElement>('status');
const groups = $<HTMLDivElement>('groups');
let shown = '';

/** En qué momento del video se ve más claro lo que hace (0 a 1). */
const MOMENT: Record<string, number> = { quieto: 0, frente: 0, echado: 0, dormir: 0.3, sentarse: 0.97, echarse: 0.97, girar: 0.35, comer: 0.35, correr: 0.3 };

/** Coloca una imagen: su punto (`ax`, `ay`) queda en (`x`, `y`) desde el centro del suelo; `u`: px de la imagen por unidad. */
function put(node: HTMLElement, w: number, h: number, ax: number, ay: number, u: number, x: number, y: number, k: number): void {
  const left = STAGE_W / 2 + (x - ax / u) * k;
  const top = STAGE_H - FLOOR - (y + ay / u) * k;
  Object.assign(node.style, {
    left: `${(left / STAGE_W) * 100}%`,
    top: `${(top / STAGE_H) * 100}%`,
    width: `${((w / u) * k / STAGE_W) * 100}%`,
    height: `${((h / u) * k / STAGE_H) * 100}%`,
  });
}

/** Qué objetos lleva cada movimiento: [imagen, x, y, ancho en unidades (o null si ya trae su medida), ¿delante?]. */
function propsOf(prop: MoveProp, view: MovesView): [string, number, number, number | null, boolean][] {
  const s = view.species;
  const small = s === 'cuy';
  const seat = SEAT[s];
  switch (prop) {
    case 'water': return small ? [['bebedero', 86, 37, 47.6, true]] : [['agua', 82, -5, 58, true]];
    case 'meal': return [['plato', small ? 66 : 84, -5, 74, true], [`comida-${s}`, small ? 66 : 84, -5, 74, true], ['plato-frente', small ? 66 : 84, -5, 74, true]];
    case 'blanket': return [[`manta-${s}`, 0, 0, null, true]];
    case 'sofa': return [['cama-sofa', 0, -seat, small ? 176 : 232, false], ['cama-sofa-borde', 0, -seat, small ? 176 : 232, true]];
    case 'phone': return [[`celular-${s}`, small ? 0.8 : -2.2, -2, null, true]];
    case 'keyboard': return [[`teclado-${view.keyboard}`, small ? 0 : -2, -9, small ? 92 : 84, true]];
    case 'toy': return [[`juguete-${s}`, small ? 66 : 92, 0, small ? 24 : 34, true]];
    case 'ball': return [['pelota', small ? 66 : 92, 0, 20, true]];
  }
}

/** El cuy no baja la cabeza a un plato: toma de su bebedero con la cabeza en alto. */
const clipOf = (move: Move, view: MovesView): string => (move.prop === 'water' && view.species === 'cuy' ? 'ladrar' : move.clip);

function stage(move: Move, view: MovesView): HTMLElement {
  const box = el('span', { className: 'stage' });
  box.setAttribute('aria-hidden', 'true');
  const pack = view.species === 'cuy' ? cuy : dog;
  const clipName = clipOf(move, view);
  const clip = (pack.clips as Record<string, Clip>)[clipName];
  if (!view.videos || !clip) {
    box.append(el('span', { className: 'emoji', textContent: move.icon }));
    return box;
  }
  const u = pack.dogLengthPx / 175 / clip.zoom;
  const extra = move.prop ? propsOf(move.prop, view) : [];
  // Que quepa entero: el movimiento y sus cosas.
  let k = Math.min((STAGE_W - 12) / (clip.width / u), (STAGE_H - FLOOR - 6) / (clip.anchorY / u), 1.5);
  let y = 0;
  let x = (clip.anchorX - clip.width / 2) / u;
  if (move.prop === 'sofa') {
    k = view.species === 'cuy' ? 1.05 : 0.82;
    y = SEAT[view.species];
    x = 0;
  } else if (move.prop === 'water' || move.prop === 'meal' || move.prop === 'ball' || move.prop === 'toy') {
    k = Math.min(k, 0.92);
    x -= 20;
    // El bebedero cuelga más arriba que el cuy.
    if (clipName === 'ladrar') k = Math.min(k, (STAGE_H - FLOOR - 4) / 132);
  } else if (move.prop === 'blanket') {
    k = Math.min(k, 0.95);
  }
  if (move.view === 'peek') y = view.species === 'cuy' ? -30 : -52;
  if (move.view === 'close') {
    k *= 1.75;
    y = view.species === 'cuy' ? -26 : -58;
  }
  const add = (node: HTMLElement): void => box.append(node);
  const back = extra.filter((p) => !p[4]);
  const front = extra.filter((p) => p[4]);
  const drawProps = (list: typeof extra): void => {
    for (const [name, px, py, wide] of list) {
      const s = shots[name];
      if (!s) continue;
      const img = el('img', { src: `../assets/props/${name}.webp`, alt: '' });
      put(img, s.w, s.h, wide ? s.w / 2 : s.x, wide ? s.h : s.y, wide ? s.w / wide : s.u, x + px, y + py, k);
      add(img);
    }
  };
  drawProps(back);
  const base = `../assets/${view.species}/`;
  // Quieto en su mejor momento hasta que pasas por encima; mientras carga, la foto (los otros colores no tienen).
  const video = el('video', { src: `${view.videos}${clipName}.webm`, muted: true, loop: true, playsInline: true, preload: 'auto' });
  const layers: HTMLElement[] = [video];
  if (view.videos === base) layers.unshift(el('img', { className: 'still', src: `${base}${clipName}.webp`, alt: '' }));
  video.addEventListener('loadeddata', () => {
    if (video.paused) rest(video, clipName);
    if (!video.seeking) box.classList.add('live');
  }, { once: true });
  video.addEventListener('seeked', () => box.classList.add('live'), { once: true });
  for (const node of layers) {
    put(node, clip.width, clip.height, clip.anchorX, clip.anchorY, u, x, y, k);
    if (view.filter) node.style.filter = view.filter;
    add(node);
  }
  drawProps(front);
  return box;
}

function rest(video: HTMLVideoElement, clip: string): void {
  video.pause();
  video.currentTime = (video.duration || 0) * (MOMENT[clip] ?? 0.5);
}

function card(move: Move, view: MovesView): HTMLButtonElement {
  const box = stage(move, view);
  const name = el('span', { className: 'name' }, move.label);
  if (move.locked) name.append(el('small', { textContent: `🔒 ${move.locked}` }));
  const button = el('button', { type: 'button', className: 'move' }, box, name);
  const video = box.querySelector('video');
  if (move.locked) button.setAttribute('aria-disabled', 'true');
  if (video) {
    const play = (): void => {
      if (!video.paused) return;
      video.currentTime = 0;
      void video.play().catch(() => undefined);
    };
    const stop = (): void => {
      if (button.matches(':hover, :focus-visible')) return;
      rest(video, clipOf(move, view));
    };
    button.addEventListener('pointerenter', play);
    button.addEventListener('focus', play);
    button.addEventListener('pointerleave', stop);
    button.addEventListener('blur', stop);
  }
  button.addEventListener('click', async () => {
    if (move.locked) {
      status.textContent = `${move.label}: ${move.locked.charAt(0).toLowerCase()}${move.locked.slice(1)}.`;
      return;
    }
    const ok = await panel().invoke<boolean>('moves:do', move.id);
    status.textContent = ok ? `${move.icon} ${move.label}` : 'Ahora no puede. Prueba en un momento.';
  });
  return button;
}

async function load(): Promise<void> {
  const view = await panel().invoke<MovesView>('moves:get');
  const key = JSON.stringify(view);
  if (key === shown) return;
  shown = key;
  $('title').textContent = view.name ? `Movimientos de ${view.name}` : 'Movimientos';
  groups.replaceChildren(...view.groups.map((g) => el('div', {}, el('h2', { textContent: g.title }), el('div', { className: 'grid' }, ...g.moves.map((m) => card(m, view))))));
}

panel().on('settings:changed', () => void load());
void load();
