/** Su rincón: la cama donde duerme (o su mini sofá), sus platos y un juguete. Va detrás de la mascota y no atrapa clics. */
import type { BedKind, Species } from '../shared/types';
import { propHtml, shot } from './props';
import { SOFA_SEAT, sofaSvg } from './cozy';
import { WATER_W, emptyBowl, waterBowl } from './treats';

interface BedLook { rim: [string, string, string]; wall: string; cushion: [string, string]; deco: string; puffs?: boolean }

const paw = (x: number, y: number, c: string): string =>
  `<g fill="${c}"><ellipse cx="${x}" cy="${y + 1.6}" rx="3.4" ry="2.7"/><circle cx="${x - 3.6}" cy="${y - 1.6}" r="1.3"/><circle cx="${x - 1.2}" cy="${y - 3.1}" r="1.35"/><circle cx="${x + 1.2}" cy="${y - 3.1}" r="1.35"/><circle cx="${x + 3.6}" cy="${y - 1.6}" r="1.3"/></g>`;
const star = (x: number, y: number, r: number): string => {
  const p = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? r * 0.45 : r;
    return `${(x + Math.cos(a) * k).toFixed(1)},${(y + Math.sin(a) * k).toFixed(1)}`;
  });
  return `<polygon points="${p.join(' ')}" fill="#ffe08a"/>`;
};

const BEDS: Record<BedKind, BedLook> = {
  classic: { rim: ['#e6d3b3', '#cfb388', '#a5835a'], wall: '#b89a70', cushion: ['#fbf4e6', '#dccbb0'], deco: paw(105, 53, '#8c6a45') },
  blue: { rim: ['#6d95d2', '#456ba8', '#2c4a7c'], wall: '#36588e', cushion: ['#eef4ff', '#bccbe6'], deco: star(62, 53, 3.2) + star(105, 54, 4) + star(148, 53, 3.2) },
  cloud: { rim: ['#ffffff', '#eaf0fa', '#bdc9de'], wall: '#bccae2', cushion: ['#fdfbff', '#d9def0'], deco: '', puffs: true },
  royal: {
    rim: ['#b93a5b', '#8e1f3f', '#5a0f26'], wall: '#6f1731', cushion: ['#fff0c4', '#dcb765'],
    deco: `<path d="M12 41 C40 50 170 50 198 41" fill="none" stroke="#e9bd4d" stroke-width="1.8"/><path d="M97 57 L95.5 50.6 L100.6 53.4 L105 48.6 L109.4 53.4 L114.5 50.6 L113 57 Z" fill="#f0c654" stroke="#a97a16" stroke-width=".6"/>`,
  },
};

const RIM = 'M6 34 C14 42 50 46 105 46 C160 46 196 42 204 34 C210 48 200 60 176 60 L34 60 C10 60 0 48 6 34 Z';

function bedSvg(kind: BedKind, rimOnly: boolean): string {
  const b = BEDS[kind];
  const id = `bed-${kind}-${rimOnly ? 'r' : 'f'}`;
  // La cama nube lleva el borde abombado.
  const puffs = b.puffs
    ? Array.from({ length: 9 }, (_, i) => `<ellipse cx="${17 + i * 22}" cy="${51 - Math.sin((i / 8) * Math.PI) * -1.5}" rx="15" ry="9.4" fill="url(#${id}-p)"/>`).join('')
    : '';
  const rim = b.puffs
    ? `<path d="${RIM}" fill="url(#${id}-g)"/>${puffs}`
    : `<path d="${RIM}" fill="url(#${id}-g)"/><path d="M13 40 C40 47.6 170 47.6 197 40" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".35"/>`;
  const back = rimOnly ? '' : `
    <ellipse cx="105" cy="60" rx="104" ry="3.6" fill="#1e1610" opacity=".22"/>
    <path d="M7 38 C3 14 28 7 58 7 L152 7 C182 7 207 14 203 38 L203 46 L7 46 Z" fill="${b.wall}"/>
    <path d="M14 26 C20 13 40 10.6 60 10.6 L150 10.6 C170 10.6 190 13 196 26" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".28"/>
    <ellipse cx="105" cy="37" rx="92" ry="15" fill="url(#${id}-c)"/>
    <path d="M40 33 C70 29 140 29 170 33" fill="none" stroke="#5a4630" stroke-width="1" opacity=".14"/>`;
  return `<svg viewBox="0 0 210 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="${id}-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.rim[0]}"/><stop offset=".45" stop-color="${b.rim[1]}"/><stop offset="1" stop-color="${b.rim[2]}"/></linearGradient>
    <radialGradient id="${id}-c" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="${b.cushion[0]}"/><stop offset="1" stop-color="${b.cushion[1]}"/></radialGradient>
    <radialGradient id="${id}-p" cx="45%" cy="25%" r="85%"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="${b.rim[1]}"/><stop offset="1" stop-color="${b.rim[2]}"/></radialGradient>
  </defs>${back}${rim}${b.deco}</svg>`;
}

const TOY: Record<Species, string> = {
  // Hueso de goma para el perro, pelota de heno para el cuy.
  dog: `<svg viewBox="0 0 44 22" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><linearGradient id="toy-d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8d80"/><stop offset=".5" stop-color="#e5483d"/><stop offset="1" stop-color="#a3261f"/></linearGradient></defs>
  <ellipse cx="22" cy="20.4" rx="19" ry="1.6" fill="#1e1610" opacity=".25"/>
  <path d="M9 2.4 C13 2.4 14.4 5.6 14.2 7.6 L29.8 7.6 C29.6 5.6 31 2.4 35 2.4 C39.4 2.4 41.8 6.6 39.6 10.2 C42.6 13.6 40.6 19.6 35.6 19.6 C31.6 19.6 29.8 17 29.8 14.4 L14.2 14.4 C14.2 17 12.4 19.6 8.4 19.6 C3.4 19.6 1.4 13.6 4.4 10.2 C2.2 6.6 4.6 2.4 9 2.4 Z" fill="url(#toy-d)"/>
  <path d="M7 5.4 C9 4.2 11 5 11.8 6.6 M15.5 9.2 L28.5 9.2" stroke="#fff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity=".5"/>
</svg>`,
  cuy: `<svg viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><radialGradient id="toy-c" cx="40%" cy="32%" r="72%"><stop offset="0" stop-color="#f0dc8c"/><stop offset=".6" stop-color="#c9a748"/><stop offset="1" stop-color="#86692a"/></radialGradient></defs>
  <ellipse cx="15" cy="28.6" rx="12" ry="1.6" fill="#1e1610" opacity=".25"/>
  <circle cx="15" cy="16" r="12.6" fill="url(#toy-c)"/>
  <g fill="none" stroke="#7d6126" stroke-width=".9" stroke-linecap="round" opacity=".65"><path d="M4 13 C10 8 20 8 26 14"/><path d="M3.6 19 C10 15 20 16 26 21"/><path d="M9 6 C7 13 8 21 13 28"/><path d="M19 4.6 C23 11 22 21 18 27.6"/></g>
  <g fill="none" stroke="#fbeeb4" stroke-width=".8" stroke-linecap="round" opacity=".8"><path d="M6 10 L2.6 7.4 M24 8 L27.4 5.8 M25.6 22 L28.6 24"/><path d="M8 11 C12 7.6 17 7.4 21 9.4"/></g>
</svg>`,
};

/** Medidas en unidades del dibujo. */
const SIZE = { dog: { bed: 216, toy: 34 }, cuy: { bed: 184, toy: 24 } } as const;
const BOWL_W = 74;
const GAP = 7;

export interface CornerSpots {
  bed: { x: number; half: number };
  bowl: number;
  water: number;
  toy: number;
  left: number;
  right: number;
}

/** Cuánto sube la mascota al acostarse en la cama (unidades del dibujo). */
const BED_LIFT = 13;
/** El sofá es un poco más ancho que la cama. */
const SOFA_K = 232 / 216;

export class Corner {
  private readonly box: HTMLDivElement;
  private readonly bed: HTMLDivElement;
  private readonly rim: HTMLDivElement;
  private readonly bowl: HTMLDivElement;
  private readonly water: HTMLDivElement;
  private readonly toy: HTMLDivElement;
  private look = '';
  private want: { bed: BedKind; species: Species } | null = null;
  /** Está de pausa: en vez de la cama, su mini sofá. */
  private sofa = false;
  /** Cuánto sube la mascota al acostarse (unidades del dibujo). */
  lift = BED_LIFT;
  /** En foto (mascota realista) o dibujado. */
  private real = false;
  private kind: BedKind | 'sofa' = 'classic';
  private shown = false;
  private hop = 0;
  private hopDir = 1;
  /** 0 = pegado a la izquierda, 1 = a la derecha. */
  at = 1;
  spots: CornerSpots | null = null;

  constructor(stage: HTMLElement, canvas: HTMLElement) {
    const el = (cls: string): HTMLDivElement => Object.assign(document.createElement('div'), { className: `corner-thing ${cls}` });
    this.box = Object.assign(document.createElement('div'), { className: 'corner' });
    this.bed = el('bed');
    this.bowl = el('bowl');
    this.water = el('water');
    this.toy = el('toy');
    this.rim = el('rim');
    this.box.append(this.bed, this.bowl, this.water, this.toy);
    // Todo detrás de la mascota, menos el borde de la cama: ese la tapa cuando está adentro.
    stage.insertBefore(this.box, stage.firstChild);
    canvas.after(this.rim);
  }

  set(corner: { bed: BedKind; x: number } | null, species: Species, real: boolean): void {
    this.shown = !!corner;
    this.box.classList.toggle('on', this.shown);
    if (!corner) {
      this.spots = null;
      this.rim.style.opacity = '0';
      return;
    }
    this.at = corner.x;
    this.real = real;
    this.want = { bed: corner.bed, species };
    this.build();
  }

  /** Cambia la cama por el sofá, y de vuelta. */
  setSofa(on: boolean): void {
    if (on === this.sofa) return;
    this.sofa = on;
    this.build();
    for (const el of [this.bed, this.rim]) el.animate?.([{ opacity: 0 }, {}], { duration: 380, easing: 'ease-out' });
  }

  private build(): void {
    if (!this.want) return;
    const { bed, species } = this.want;
    const { real } = this;
    const look = `${bed}/${species}/${real}/${this.sofa}`;
    if (look === this.look) return;
    this.look = look;
    this.kind = this.sofa ? 'sofa' : bed;
    this.water.innerHTML = (real ? '<i class="under"></i>' : '') + waterBowl(real);
    if (real) {
      const under = '<i class="under"></i>';
      this.bed.innerHTML = under + propHtml(`cama-${this.kind}`);
      this.rim.innerHTML = propHtml(`cama-${this.kind}-borde`);
      this.bowl.innerHTML = under + propHtml('plato');
      this.toy.innerHTML = under + propHtml(`juguete-${species}`);
      return;
    }
    this.bed.innerHTML = this.sofa ? sofaSvg(false) : bedSvg(bed, false);
    this.rim.innerHTML = this.sofa ? sofaSvg(true) : bedSvg(bed, true);
    this.bowl.innerHTML = emptyBowl();
    this.toy.innerHTML = TOY[species];
  }

  /** Dónde quedaría si se suelta con el cursor en `x`. */
  drag(x: number, width: number, scale: number, species: Species): void {
    const w = this.width(species) * scale;
    this.at = Math.max(0, Math.min(1, (x - w / 2) / Math.max(1, width - w)));
  }

  private width(species: Species): number {
    return SIZE[species].bed + BOWL_W + WATER_W + SIZE[species].toy + GAP * 4;
  }

  /** El juguete da un salto cuando juega con él. */
  nudge(dir: number): void {
    this.hop = 1;
    this.hopDir = dir;
  }

  update(dt: number, width: number, floorY: number, scale: number, species: Species, inBed: number, bowlBusy: boolean, waterBusy: boolean): void {
    if (!this.shown) return;
    const { bed, toy } = SIZE[species];
    const w = this.width(species) * scale;
    const left = Math.max(0, width - w) * this.at;
    // La cama va contra la orilla y lo demás hacia adentro.
    const right = this.at > 0.5;
    const place = (from: number, size: number): number => left + (right ? w - (from + size) * scale : from * scale);
    const bedX = place(GAP / 2, bed);
    const bowlX = place(GAP * 1.5 + bed, BOWL_W);
    const waterX = place(GAP * 2.5 + bed + BOWL_W, WATER_W);
    const toyX = place(GAP * 3.5 + bed + BOWL_W + WATER_W, toy);
    const ratio = (name: string, drawn: number): number => (this.real ? shot(name).h / shot(name).w : drawn);
    const put = (el: HTMLElement, x: number, units: number, ratio: number, extra = ''): void => {
      el.style.width = `${units * scale}px`;
      el.style.transform = `translate(${x.toFixed(1)}px, ${(floorY + 2 - units * ratio * scale).toFixed(1)}px)${extra}`;
    };
    const bedR = ratio(`cama-${this.kind}`, this.sofa ? 111 / 232 : 62 / 210);
    const bedW = this.sofa ? bed * SOFA_K : bed;
    for (const el of [this.bed, this.rim]) put(el, bedX - ((bedW - bed) / 2) * scale, bedW, bedR);
    this.lift += ((this.sofa ? (this.real ? SOFA_SEAT.real : SOFA_SEAT.drawn) * (bed / SIZE.dog.bed) : BED_LIFT) - this.lift) * (1 - Math.exp(-10 * dt));
    put(this.water, waterX, WATER_W, ratio('agua', 34 / 80));
    this.water.style.visibility = waterBusy ? 'hidden' : '';
    put(this.bowl, bowlX, BOWL_W, ratio('plato', 40 / 90));
    this.bowl.style.visibility = bowlBusy ? 'hidden' : '';
    this.hop = Math.max(0, this.hop - dt / 0.9);
    const h = Math.abs(Math.sin(this.hop * Math.PI * 2)) * this.hop;
    put(this.toy, toyX + this.hopDir * Math.sin(this.hop * Math.PI) * 10 * scale, toy, ratio(`juguete-${species}`, species === 'dog' ? 21 / 44 : 28.6 / 30), ` translateY(${(-h * 24 * scale).toFixed(1)}px) rotate(${(h * 40 * this.hopDir).toFixed(1)}deg)`);
    this.rim.style.opacity = inBed.toFixed(2);
    this.spots = {
      bed: { x: bedX + (bed * scale) / 2, half: (bed * scale) / 2 },
      bowl: bowlX + (BOWL_W * scale) / 2,
      water: waterX + (WATER_W * scale) / 2,
      toy: toyX + (toy * scale) / 2,
      left, right: left + w,
    };
  }
}
