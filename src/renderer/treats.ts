import type { Species } from '../shared/types';
import { WATER_SVG } from './cozy';
import type { TreatTarget } from './dog/dog';
import { propHtml, shot } from './props';

/** Premios y comida: con sombra, volumen y luz, para que calcen con el perro realista. */
export type TreatKind = 'cookie' | 'bone' | 'sausage';

const SVG: Record<TreatKind, { svg: string; w: number; h: number }> = {
  // Galleta para perro redonda, tostada y con puntitos.
  cookie: {
    w: 30,
    h: 14,
    svg: `<svg viewBox="0 0 30 14" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <radialGradient id="ck" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#E9B573"/><stop offset=".7" stop-color="#C0813F"/><stop offset="1" stop-color="#8E5626"/></radialGradient>
  </defs>
  <ellipse cx="15" cy="8" rx="14" ry="5.6" fill="#7A4A20"/>
  <ellipse cx="15" cy="6.6" rx="14" ry="5.4" fill="url(#ck)"/>
  <g fill="#8B5424" opacity=".7"><circle cx="9" cy="6" r=".9"/><circle cx="14" cy="4.6" r=".9"/><circle cx="19.5" cy="6.4" r=".9"/><circle cx="12" cy="8.2" r=".9"/><circle cx="17" cy="8.6" r=".9"/><circle cx="22.5" cy="5" r=".8"/></g>
  <ellipse cx="11" cy="4.6" rx="5" ry="1.3" fill="#fff" opacity=".22"/>
</svg>`,
  },
  // Hueso prensado color marfil, con sombreado.
  bone: {
    w: 44,
    h: 18,
    svg: `<svg viewBox="0 0 44 18" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="bn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF6E2"/><stop offset=".55" stop-color="#EBD6B0"/><stop offset="1" stop-color="#B99A6B"/></linearGradient>
  </defs>
  <g fill="url(#bn)" stroke="#A88A5C" stroke-width=".8">
    <circle cx="7" cy="6" r="4.6"/><circle cx="7" cy="12.5" r="4.6"/>
    <circle cx="37" cy="6" r="4.6"/><circle cx="37" cy="12.5" r="4.6"/>
    <rect x="7" y="5.2" width="30" height="8" rx="3"/>
  </g>
  <rect x="7.5" y="6" width="29" height="6.5" rx="3" fill="url(#bn)"/>
  <path d="M10 7.4 H34" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".55"/>
</svg>`,
  },
  // Salchichita, su favorita.
  sausage: {
    w: 40,
    h: 15,
    svg: `<svg viewBox="0 0 40 15" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="ss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9775A"/><stop offset=".5" stop-color="#A8442A"/><stop offset="1" stop-color="#6E2614"/></linearGradient>
  </defs>
  <path d="M5 8 C5 3.5 9 2.5 20 2.5 C31 2.5 35 3.5 35 8 C35 12.5 31 13 20 13 C9 13 5 12.5 5 8 Z" fill="url(#ss)"/>
  <path d="M3 8 L5 7 L5 9 Z M37 8 L35 7 L35 9 Z" fill="#5A2010"/>
  <path d="M10 5 C15 4 25 4 30 5" stroke="#FFD2C2" stroke-width="1.3" stroke-linecap="round" fill="none" opacity=".6"/>
</svg>`,
  },
};

/** Lo que come un cuy: zanahoria, lechuga y pimentón (su favorito, y lleno de vitamina C). */
const CUY_SVG: Record<TreatKind, { svg: string; w: number; h: number }> = {
  cookie: {
    w: 38,
    h: 14,
    svg: `<svg viewBox="0 0 38 14" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><linearGradient id="zn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB45E"/><stop offset=".55" stop-color="#EE7F1E"/><stop offset="1" stop-color="#B4520C"/></linearGradient></defs>
  <g stroke="#4E9A3A" stroke-width="1.7" stroke-linecap="round" fill="none"><path d="M9 7 C5 5 3 2.5 1 2"/><path d="M9 7 C5 7 3 7 .8 7"/><path d="M9 7.4 C5 9 3.5 11.5 1.4 12"/></g>
  <path d="M8 7 C8 3.4 11 2.4 15 2.8 C24 3.6 33 5.6 37 8 C32 10.6 23 12.6 15 12.4 C11 12.2 8 10.8 8 7 Z" fill="url(#zn)"/>
  <g stroke="#B4520C" stroke-width=".7" stroke-linecap="round" opacity=".7"><path d="M14 4 l1.4 2.4"/><path d="M20 10.8 l1-2"/><path d="M25 5 l.8 1.6"/></g>
  <path d="M12 4.6 C18 4 25 5 30 6.4" stroke="#fff" stroke-width="1" stroke-linecap="round" fill="none" opacity=".45"/>
</svg>`,
  },
  bone: {
    w: 40,
    h: 20,
    svg: `<svg viewBox="0 0 40 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><linearGradient id="lc" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#EAF6C8"/><stop offset=".4" stop-color="#A6D65C"/><stop offset="1" stop-color="#5FA62E"/></linearGradient></defs>
  <path d="M2 14 C6 12 8 6 13 5 C15 1.6 20 3.6 22 2.2 C26 .4 28 4 31 3.6 C35 3.4 34.6 7.6 38 9 C39.6 12 36 14 34.6 16 C31 19 27 17 23 18.4 C17 19.6 13 17.4 9 17.4 C6 17.6 3 16.6 2 14 Z" fill="url(#lc)"/>
  <path d="M3 14.4 C12 13.4 22 11.4 33 9.6 M14 12.8 L18 7 M20 11.8 L25 6.4 M16 12.8 L21 16 M24 11.2 L29 14.6" stroke="#F3FADF" stroke-width="1" stroke-linecap="round" fill="none" opacity=".85"/>
</svg>`,
  },
  sausage: {
    w: 30,
    h: 22,
    svg: `<svg viewBox="0 0 30 22" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><radialGradient id="pm" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#B7E27C"/><stop offset=".5" stop-color="#58A92B"/><stop offset="1" stop-color="#2B6614"/></radialGradient></defs>
  <path d="M15 4.6 C13.6 3.4 14.4 1.6 12.6 .8" stroke="#3B6E1E" stroke-width="2.4" stroke-linecap="round" fill="none"/>
  <path d="M15 5 C18 2.8 25 3.4 27.4 8 C29.6 13 26.4 20.4 21 21 C18.4 21.4 17 20 15 20 C13 20 11.6 21.4 9 21 C3.6 20.4 .4 13 2.6 8 C5 3.4 12 2.8 15 5 Z" fill="url(#pm)"/>
  <path d="M15 5.4 C13.4 9 13.6 15 15 19.6" stroke="#2B6614" stroke-width=".9" fill="none" opacity=".6"/>
  <path d="M7 7.4 C5.6 9.6 5.4 12 6 14" stroke="#fff" stroke-width="1.8" stroke-linecap="round" fill="none" opacity=".55"/>
</svg>`,
  },
};

/** Lo mismo en foto, para las mascotas realistas: imagen y ancho. */
const PHOTO: Record<Species, Record<TreatKind, [name: string, w: number]>> = {
  dog: { cookie: ['galleta', 28], bone: ['hueso', 44], sausage: ['salchicha', 42] },
  cuy: { cookie: ['zanahoria', 42], bone: ['lechuga', 42], sausage: ['pimenton', 28] },
};

function photoArt(species: Species, kind: TreatKind): { svg: string; w: number; h: number } {
  const [name, w] = PHOTO[species][kind];
  const s = shot(name);
  return { svg: propHtml(name), w, h: (w * s.h) / s.w };
}

const photoBowl = (species: Species): string =>
  `<div class="stack">${propHtml('plato')}${propHtml(`comida-${species}`, 'food')}${propHtml('plato-frente')}</div>`;

const BOWL_SVG = `<svg viewBox="0 0 90 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="bw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7C8794"/><stop offset=".3" stop-color="#E9EEF3"/><stop offset=".55" stop-color="#B7C1CC"/><stop offset="1" stop-color="#5F6A76"/></linearGradient>
    <radialGradient id="kb" cx="45%" cy="30%" r="70%"><stop offset="0" stop-color="#B8763C"/><stop offset="1" stop-color="#6E3E18"/></radialGradient>
  </defs>
  <g class="food">
    <ellipse cx="45" cy="15" rx="33" ry="9" fill="url(#kb)"/>
    <g fill="#8A4F22" stroke="#5A3214" stroke-width=".6">
      <ellipse cx="30" cy="12" rx="4" ry="2.6"/><ellipse cx="40" cy="9" rx="4" ry="2.6"/><ellipse cx="51" cy="10" rx="4" ry="2.6"/>
      <ellipse cx="61" cy="13" rx="4" ry="2.6"/><ellipse cx="35" cy="16" rx="4" ry="2.6"/><ellipse cx="46" cy="15" rx="4" ry="2.6"/><ellipse cx="57" cy="17" rx="4" ry="2.6"/>
    </g>
  </g>
  <path d="M6 16 C8 32 20 38 45 38 C70 38 82 32 84 16 Z" fill="url(#bw)"/>
  <ellipse cx="45" cy="16" rx="39" ry="7" fill="none" stroke="#DCE3EA" stroke-width="2.4"/>
  <ellipse cx="45" cy="16" rx="39" ry="7" fill="none" stroke="#4E5864" stroke-width=".7"/>
  <path d="M16 24 C22 31 34 33 42 33" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".45"/>
</svg>`;

/** El plato vacío que está siempre en su rincón (con otros nombres de degradado: conviven los dos). */
export function emptyBowl(): string {
  return BOWL_SVG
    .replace(/<g class="food">[\s\S]*?<\/g>\s*<\/g>/, '<ellipse cx="45" cy="16" rx="38" ry="6.6" fill="#59636f"/><ellipse cx="45" cy="17.6" rx="31" ry="4.2" fill="#8d98a4"/>')
    .replaceAll('bw"', 'ebw"').replaceAll('#bw)', '#ebw)').replaceAll('kb"', 'ekb"');
}

/** Cuánto llena cada cosa (lo usa el ánimo del perro). */
export const FOOD_NAME: Record<Species, Record<TreatKind, string>> = {
  dog: { cookie: 'galleta', bone: 'hueso', sausage: 'salchicha' },
  cuy: { cookie: 'zanahoria', bone: 'lechuga', sausage: 'pimentón' },
};

/** Ancho del plato de agua, en unidades del dibujo. */
export const WATER_W = 58;

/** El plato de agua, con las ondas que se ven mientras bebe. */
export const waterBowl = (real: boolean): string => `<div class="stack water">${real ? propHtml('agua') : WATER_SVG}<i class="ripples${real ? '' : ' drawn'}"><b></b><b></b><b></b></i></div>`;

/**
 * El bebedero del cuy: cuelga del costado de la pantalla. En unidades del dibujo:
 * a qué altura queda la punta, a cuánto de la orilla y a cuánto se para el cuy.
 */
const BOTTLE = { size: 0.82, w: 58, h: 115, x: 5, y: 110, edge: 45 };
export const SIP = { real: { tip: 41, reach: 64 }, drawn: { tip: 33, reach: 62 } };

/** Cuánto ocupa el bebedero desde la orilla. */
export const bottleRoom = (scale: number): number => (BOTTLE.edge - 10) * BOTTLE.size * scale + 8;

/** Dónde queda la punta del bebedero. */
export const bottleTip = (side: 1 | -1, width: number, scale: number): number => {
  const d = BOTTLE.edge * BOTTLE.size * scale;
  return side > 0 ? width - d : d;
};

export const bottle = (real: boolean, side: 1 | -1): string => `<div class="hook${side < 0 ? ' left' : ''}"><div class="bottle">${real ? propHtml('bebedero') : BOTTLE_SVG}<i class="bubbles"><b></b><b></b><b></b></i></div></div>`;

/** Ubica el bebedero con la punta en `x`. */
export function placeBottle(el: HTMLElement, side: 1 | -1, x: number, floorY: number, scale: number, real: boolean): void {
  const k = BOTTLE.size * scale;
  el.style.width = `${BOTTLE.w * k}px`;
  const left = side > 0 ? x - BOTTLE.x * k : x - (BOTTLE.w - BOTTLE.x) * k;
  el.style.transform = `translate(${left.toFixed(1)}px, ${(floorY - SIP[real ? 'real' : 'drawn'].tip * scale - BOTTLE.y * k).toFixed(1)}px)`;
}

const BOTTLE_SVG = `<svg viewBox="-5 -110 58 115" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="bt-y" x1="0" x2="1"><stop offset="0" stop-color="#e09a00"/><stop offset=".3" stop-color="#ffd23c"/><stop offset="1" stop-color="#d88f00"/></linearGradient>
    <linearGradient id="bt-w" x1="0" x2="1"><stop offset="0" stop-color="#6fc3e0" stop-opacity=".85"/><stop offset=".35" stop-color="#c9efFB" stop-opacity=".7"/><stop offset="1" stop-color="#5cb4d4" stop-opacity=".85"/></linearGradient>
    <linearGradient id="bt-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset="1" stop-color="#8e979f"/></linearGradient>
  </defs>
  <g stroke="#3a2a1c" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
    <path d="M39 -93 H48 V-82" fill="none" stroke-width="5.4"/><path d="M39 -93 H48 V-82" fill="none" stroke="#f5b400" stroke-width="2.8"/>
    <rect x="15.4" y="-90" width="23.2" height="68" fill="#eef7fb" fill-opacity=".5"/>
    <path d="M16.2 -71 H37.8 V-23 H16.2 Z" fill="url(#bt-w)" stroke="none"/>
    <path d="M16.2 -71 H37.8" stroke="#fff" stroke-width="1.4"/>
    <path d="M20 -84 V-28" stroke="#fff" stroke-width="2.4" opacity=".7"/>
    <path d="M14 -87 V-95 C14 -103 20 -106 27 -106 C34 -106 40 -103 40 -95 V-87 Z" fill="url(#bt-y)"/>
    <path d="M14.4 -25 H39.6 V-15 C39.6 -12.6 38 -11.6 36 -11.6 H18 C16 -11.6 14.4 -12.6 14.4 -15 Z" fill="url(#bt-y)"/>
    <path d="M-1.2 -2.6 L12.6 -15.4 L16.6 -11 L2.8 1.8 C0.6 3.4 -3 -0.4 -1.2 -2.6 Z" fill="url(#bt-s)"/>
  </g>
</svg>`;

abstract class Item implements TreatTarget {
  y = 0;
  vy = 0;
  landed = false;
  bounced = false;
  hidden = false;
  /** Quién se lo está comiendo. */
  claimedBy: object | null = null;
  readonly el: HTMLDivElement;
  readonly shadow: HTMLDivElement;
  abstract readonly w: number;
  abstract readonly h: number;
  eatTime?: number;

  constructor(public x: number, parent: HTMLElement, className: string, html: string) {
    this.shadow = document.createElement('div');
    this.shadow.className = 'prop-shadow';
    this.el = document.createElement('div');
    this.el.className = className;
    this.el.innerHTML = html;
    parent.append(this.shadow, this.el);
  }

  remove(): void {
    this.el.remove();
    this.shadow.remove();
  }
}

class Treat extends Item {
  readonly w: number;
  readonly h: number;
  /** De la lluvia de premios: se come al tiro y si nadie lo agarra, desaparece. */
  rain = false;
  landedAt = 0;

  /** Lo que cayó en la caza: qué blanco era. */
  prey: number | null = null;
  /** Se agarra entero (el pato no se come: se escapa). */
  whole = false;

  constructor(x: number, readonly kind: TreatKind, scale: number, parent: HTMLElement, species: Species, art = (species === 'cuy' ? CUY_SVG : SVG)[kind]) {
    super(x, parent, 'treat', art.svg);
    this.w = art.w * scale * 0.95;
    this.h = art.h * scale * 0.95;
    this.el.style.width = `${this.w}px`;
    this.y = -60;
  }

  /** Dónde se ve mientras se lo come: en la boca, cada vez más chico. */
  bite: { x: number; y: number; scale: number } | null = null;

  /** Baja la cabeza, lo agarra y se lo come en tres mordiscos. */
  progress(p: number, mouthX: number, mouthY: number): void {
    if (p < 0.24) return;
    const grab = Math.min(1, (p - 0.24) / 0.08);
    const left = this.whole ? 1 : p < 0.34 ? 1 : p < 0.43 ? 0.72 : p < 0.52 ? 0.42 : 0;
    const fromX = this.x, fromY = this.y + this.h / 2;
    this.bite = { x: fromX + (mouthX - fromX) * grab, y: fromY + (mouthY - fromY) * grab, scale: left };
  }
}

/** Un plato: de comida (se va vaciando mientras come) o de agua (se ondula mientras bebe). */
class Bowl extends Item {
  readonly w: number;
  readonly h: number;
  private fill = 1;
  private fadeAt = 0;
  readonly wet: boolean;
  readonly sip?: TreatTarget['sip'];

  /** `placed`: el que ya está en su rincón (no aparece ni se va: siempre estuvo ahí). */
  constructor(x: number, scale: number, parent: HTMLElement, species: Species, private readonly real: boolean, readonly kind: 'meal' | 'water' = 'meal', private readonly placed = false, private readonly side: 1 | -1 | 0 = 0) {
    super(x, parent, side ? 'treat bowl hung' : 'treat bowl', side ? bottle(real, side) : kind === 'water' ? waterBowl(real) : real ? photoBowl(species) : species === 'cuy' ? BOWL_SVG.replace('#B8763C', '#A9D964').replace('#6E3E18', '#4C8A28').replaceAll('#8A4F22', '#7FBF45').replaceAll('#5A3214', '#3F7322') : BOWL_SVG);
    this.wet = kind === 'water';
    this.w = (this.wet ? WATER_W : 74) * scale;
    const name = this.wet ? 'agua' : 'plato';
    this.h = this.w * (real ? shot(name).h / shot(name).w : this.wet ? 34 / 80 : 40 / 90);
    this.el.style.width = `${this.w}px`;
    if (side) {
      this.sip = { side, ...SIP[real ? 'real' : 'drawn'] };
      this.shadow.style.display = 'none';
    }
    this.landed = true;
    this.eatTime = this.wet ? 4.4 : 5.5;
    if (!placed) this.el.classList.add('appear');
  }

  /** Cuelga del costado: no está en el suelo. */
  hang(floorY: number, scale: number): boolean {
    if (!this.side) return false;
    placeBottle(this.el, this.side, this.x, floorY, scale, this.real);
    return true;
  }

  /** Avance de la comida (0 = lleno, 1 = vacío). */
  progress(p: number): void {
    if (this.wet) {
      this.el.classList.toggle('drinking', p > 0.12 && p < 0.96);
      return;
    }
    this.fill = Math.max(0, 1 - p);
    const food = this.el.querySelector<SVGGElement | HTMLElement>('.food');
    if (food && this.real) {
      // El montón baja dentro del plato, detrás del borde de adelante.
      const gone = 1 - this.fill;
      food.style.transform = `translateY(${(gone * 17).toFixed(1)}%) scale(${(1 - 0.32 * gone).toFixed(3)}, ${(1 - 0.5 * gone).toFixed(3)})`;
      food.style.opacity = String(Math.min(1, this.fill * 8));
    } else if (food) {
      food.style.transformOrigin = '45px 26px';
      food.style.transform = `translateY(${(1 - this.fill) * 7}px) scaleX(${0.6 + 0.4 * this.fill})`;
      food.style.opacity = String(this.fill > 0.02 ? 1 : 0);
    }
  }

  /** Vacío: se queda un rato y después desaparece. */
  emptied(now: number): void {
    this.progress(1);
    this.fadeAt = now + (this.placed ? 0 : this.wet ? 5000 : 15_000);
  }

  /** El de su rincón se cambia por el de siempre, sin desvanecerse. */
  get instant(): boolean {
    return this.placed;
  }

  shouldRemove(now: number): boolean {
    return this.fadeAt > 0 && now >= this.fadeAt;
  }
}

/** Cuánto espera en el suelo un premio de la lluvia. */
const RAIN_STAY_MS = 9000;

/** Premios que caen, el plato de comida y los premios escondidos. */
export class Treats {
  private list: Item[] = [];
  /** De quién es la comida que cae. */
  species: Species = 'dog';
  /** En foto (mascota realista) o dibujada. */
  real = false;

  constructor(private parent: HTMLElement) {}

  private art(kind: TreatKind): { svg: string; w: number; h: number } | undefined {
    return this.real ? photoArt(this.species, kind) : undefined;
  }

  get active(): boolean {
    return this.list.some((t) => !t.landed);
  }

  /** Un premio que cae (desde arriba, donde está `x`). */
  spawn(x: number, scale: number, kind: TreatKind = 'bone', rain = false): void {
    const t = new Treat(x, kind, scale, this.parent, this.species, this.art(kind));
    if (rain) {
      t.rain = true;
      t.eatTime = 1.05;
    }
    this.list.push(t);
  }

  /** Un blanco de la caza que llegó al suelo: la mascota lo va a buscar. */
  spawnPrey(x: number, floorY: number, scale: number, k: number, art: { svg: string; w: number; h: number }): void {
    const t = new Treat(x, 'sausage', scale, this.parent, this.species, art);
    t.prey = k;
    t.whole = this.species === 'dog';
    t.rain = true;
    t.eatTime = 1.05;
    t.y = floorY - t.h - 4;
    t.vy = 420;
    this.list.push(t);
  }

  /** Quedan blancos de la caza por recoger. */
  get hunted(): boolean {
    return this.list.some((t) => t instanceof Treat && t.prey !== null);
  }

  /** Se acabó la caza: lo que quedó en el suelo se desvanece. */
  clearPrey(): void {
    for (const t of this.list) {
      if (!(t instanceof Treat) || t.prey === null || t.hidden) continue;
      t.rain = false;
      t.hidden = true;
      t.el.classList.add('leave-fast');
      t.shadow.style.opacity = '0';
      setTimeout(() => this.remove(t), 300);
    }
  }

  isPrey(target: TreatTarget): boolean {
    return target instanceof Treat && target.prey !== null;
  }

  isRain(target: TreatTarget): boolean {
    return target instanceof Treat && target.rain;
  }

  /** Sirve el plato en `x` (si ya hay uno, lo rellena). */
  serve(x: number, scale: number): void {
    const old = this.list.find((t) => t instanceof Bowl && !t.wet) as Bowl | undefined;
    if (old) this.drop(old);
    this.list.push(new Bowl(x, scale, this.parent, this.species, this.real));
  }

  /** Hay un plato de comida servido. */
  get served(): boolean {
    return this.list.some((t) => t instanceof Bowl && !t.wet);
  }

  /** Va a tomar agua, en `x` (`placed`: del que está siempre a la vista; `side`: el bebedero, en qué orilla). */
  pour(x: number, scale: number, placed: boolean, side: 1 | -1 | 0 = 0): void {
    if (this.poured) return;
    this.list.push(new Bowl(x, scale, this.parent, this.species, this.real, 'water', placed, side));
  }

  /** En qué orilla cuelga el bebedero, si está. */
  get hung(): 1 | -1 | null {
    for (const t of this.list) if (t instanceof Bowl && t.sip) return t.sip.side;
    return null;
  }

  get poured(): boolean {
    return this.list.some((t) => t instanceof Bowl && t.wet);
  }

  /** Esconde un premio en `x`: no se ve hasta que el perro lo encuentra olfateando. */
  hide(x: number, scale: number, kind: TreatKind): void {
    const t = new Treat(x, kind, scale, this.parent, this.species, this.art(kind));
    t.hidden = true;
    t.landed = true;
    t.el.style.visibility = 'hidden';
    t.shadow.style.visibility = 'hidden';
    this.list.push(t);
  }

  hiddenOne(): TreatTarget | null {
    return this.list.find((t) => t.hidden) ?? null;
  }

  /** El perro lo encontró: aparece con un pequeño salto. */
  reveal(target: TreatTarget): void {
    const t = target as Item;
    t.hidden = false;
    t.el.style.visibility = '';
    t.shadow.style.visibility = '';
    t.el.classList.add('found');
  }

  update(dt: number, floorY: number, scale: number): void {
    const now = performance.now();
    for (const t of [...this.list]) {
      // Premios de la lluvia que nadie agarró: parpadean y se van.
      if (t instanceof Treat && t.rain && t.landed && !t.claimedBy) {
        t.landedAt ||= now;
        t.el.classList.toggle('blink', now - t.landedAt > RAIN_STAY_MS - 2000);
        if (now - t.landedAt > RAIN_STAY_MS) {
          t.el.classList.add('leave-fast');
          setTimeout(() => this.remove(t), 300);
          t.rain = false;
          t.hidden = true;
          continue;
        }
      }
      if (t instanceof Bowl && t.shouldRemove(now)) {
        if (t.instant) this.drop(t);
        else if (!t.el.classList.contains('leave')) {
          t.el.classList.add('leave');
          setTimeout(() => this.drop(t), 600);
        }
        continue;
      }
      if (t instanceof Bowl && t.hang(floorY, scale)) continue;
      const ground = floorY - t.h + 2;
      if (!t.landed) {
        t.vy += 2300 * dt;
        t.y += t.vy * dt;
        if (t.y >= ground) {
          t.y = ground;
          if (!t.bounced && t.vy > 300) {
            t.vy = -t.vy * 0.32;
            t.bounced = true;
          } else {
            t.vy = 0;
            t.landed = true;
          }
        }
      } else {
        t.y = ground;
      }
      const bite = t instanceof Treat && t.claimedBy ? t.bite : null;
      t.el.style.transform = bite
        ? `translate(${bite.x - t.w / 2}px, ${bite.y - t.h / 2}px) scale(${bite.scale})`
        : `translate(${Math.round(t.x - t.w / 2)}px, ${Math.round(t.y)}px)`;
      // Sombra en el suelo: más chica y tenue mientras el premio va en el aire.
      const air = Math.min(1, Math.max(0, (ground - t.y) / 160));
      const sw = t.w * (1.05 - 0.45 * air);
      t.shadow.style.width = `${sw}px`;
      t.shadow.style.height = `${Math.max(4, t.h * 0.32)}px`;
      t.shadow.style.opacity = String(bite ? 0 : 0.55 * (1 - air));
      t.shadow.style.transform = `translate(${Math.round(t.x - sw / 2)}px, ${Math.round(floorY - t.h * 0.16)}px)`;
    }
  }

  nearest(x: number, by?: { facing: 1 | -1; scale: number }): TreatTarget | null {
    let best: Item | null = null;
    // Darse vuelta toma tiempo: lo que queda atrás cuenta como si estuviera más lejos.
    const cost = (t: Item): number => Math.abs(t.x - x) + (by && (t.x - x) * by.facing < 0 ? 130 * by.scale : 0);
    for (const t of this.list) {
      if (t.hidden || !t.landed || (t instanceof Bowl && (t as Bowl).shouldRemove(Infinity))) continue;
      if (t.claimedBy && t.claimedBy !== by) continue;
      if (t instanceof Bowl && t.eatTime === undefined) continue;
      if (!best || cost(t) < cost(best)) best = t;
    }
    return best;
  }

  kindOf(target: TreatTarget): TreatKind | 'meal' | 'water' {
    return target instanceof Bowl ? target.kind : (target as Treat).kind;
  }

  /** Se lo comió: los premios desaparecen; el plato queda vacío un rato. */
  remove(target: TreatTarget): void {
    const t = target as Item;
    if (t instanceof Bowl && t.eatTime !== undefined) {
      t.eatTime = undefined;
      t.emptied(performance.now());
      return;
    }
    this.drop(t);
  }

  private drop(t: Item): void {
    const i = this.list.indexOf(t);
    if (i < 0) return;
    t.remove();
    this.list.splice(i, 1);
  }
}
