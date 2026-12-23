/** Sus cosas: la cama donde duerme (o su mini sofá), sus platos y un juguete. Aparecen cuando las necesita, o están siempre en su rincón. Van detrás de la mascota y no atrapan clics. */
import type { BedKind, CornerThing, Species } from '../shared/types';
import { propHtml, shot } from './props';
import { SOFA_SEAT, sofaSvg } from './cozy';
import { WATER_W, bottle, bottleTip, emptyBowl, placeBottle, waterBowl } from './treats';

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
/** Desde la orilla hacia adentro. */
const ORDER: CornerThing[] = ['bed', 'bowl', 'water', 'toy'];

/** Lo que la mascota necesita saber de sus cosas. */
export interface Nook {
  /** Dónde va su cama (`shown`: ya está ahí), o null si no tiene. */
  bed: { x: number; half: number; shown: boolean } | null;
  /** Lo que ocupan ahora en el suelo, para no ponerse encima. */
  taken: { left: number; right: number } | null;
}

/** Cuánto se queda una cosa después de usarla (s). */
const LINGER: Record<CornerThing, number> = { bed: 2.5, bowl: 12, water: 0, toy: 4 };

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
  private hop = 0;
  private hopDir = 1;
  /** Siempre a la vista, o cada una aparece cuando la necesita. */
  private always = false;
  private has: CornerThing[] = [];
  /** Cuánto se ve cada cosa (0 a 1) y cuánto le queda antes de irse (s). */
  private readonly vis: Record<CornerThing, number> = { bed: 0, bowl: 0, water: 0, toy: 0 };
  private readonly stay: Record<CornerThing, number> = { bed: 0, bowl: 0, water: 0, toy: 0 };
  /** Dónde sacó el juguete o el plato (centro, px). */
  private readonly put = { bowl: 0, toy: 0 };
  /** 0 = pegado a la izquierda, 1 = a la derecha. */
  at = 1;
  nook: Nook = { bed: null, taken: null };
  /** Dónde está el plato de agua, si está siempre a la vista. */
  waterX: number | null = null;
  /** Dónde está el plato de comida, si se ve. */
  bowlX: number | null = null;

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

  set(corner: { bed: BedKind; x: number; always: boolean; has: CornerThing[] }, species: Species, real: boolean): void {
    this.at = corner.x;
    this.always = corner.always;
    this.has = corner.has;
    this.real = real;
    this.want = { bed: corner.bed, species };
    this.build();
  }

  owns(thing: CornerThing): boolean {
    return this.has.includes(thing);
  }

  /** Hay algo con un lugar fijo que mover: todo si está siempre a la vista; si no, la cama. */
  get movable(): boolean {
    return this.fixed().length > 0;
  }

  private fixed(): CornerThing[] {
    return ORDER.filter((t) => this.owns(t) && (this.always || t === 'bed') && !(t === 'water' && this.hangs));
  }

  /** El cuy toma de un bebedero que cuelga del costado: no ocupa lugar en el suelo. */
  private get hangs(): boolean {
    return this.want?.species === 'cuy';
  }

  /** Va en la orilla opuesta a su rincón. */
  get bottleSide(): 1 | -1 {
    return this.at > 0.5 ? -1 : 1;
  }

  /** Saca el juguete o el plato en `x` (si no estaba a la vista) y dice dónde quedó, o null si no tiene. */
  bring(thing: 'bowl' | 'toy', x: number): number | null {
    if (!this.owns(thing)) return null;
    if (!this.always && this.vis[thing] < 0.05) this.put[thing] = x;
    this.stay[thing] = LINGER[thing];
    return this.put[thing];
  }

  /** Alguna está apareciendo, yéndose o saltando. */
  get changing(): boolean {
    return this.hop > 0 || ORDER.some((t) => this.vis[t] > 0 && this.vis[t] < 1);
  }

  /** Cambia la cama por el sofá, y de vuelta. */
  setSofa(on: boolean): void {
    this.wantSofa = on;
  }

  private wantSofa = false;

  private updateSofa(): void {
    if (this.wantSofa === this.sofa) return;
    // Si aparecen y se van, el sofá no se convierte en cama a la vista: se cambia cuando ya no está.
    if (!this.always && !this.wantSofa && this.vis.bed > 0) return;
    this.sofa = this.wantSofa;
    this.build();
    if (this.vis.bed > 0) for (const el of [this.bed, this.rim]) el.animate?.([{ opacity: 0 }, {}], { duration: 380, easing: 'ease-out' });
  }

  private build(): void {
    if (!this.want) return;
    const { bed, species } = this.want;
    const { real } = this;
    const look = `${bed}/${species}/${real}/${this.sofa}`;
    if (look === this.look) return;
    this.look = look;
    this.kind = this.sofa ? 'sofa' : bed;
    this.water.innerHTML = this.hangs ? bottle(real, this.bottleSide) : (real ? '<i class="under"></i>' : '') + waterBowl(real);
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

  private sizeOf(thing: CornerThing, species: Species): number {
    return thing === 'bowl' ? BOWL_W : thing === 'water' ? WATER_W : SIZE[species][thing];
  }

  private width(species: Species): number {
    return this.fixed().reduce((w, t) => w + this.sizeOf(t, species) + GAP, 0);
  }

  /** El juguete da un salto cuando juega con él; si lo sacó para jugar, rueda un poco más allá. */
  nudge(dir: number, scale: number, width: number): void {
    this.hop = 1;
    this.hopDir = dir;
    this.stay.toy = LINGER.toy;
    if (this.always) return;
    const room = 60 * scale;
    this.rollTo = Math.max(room, Math.min(width - room, this.put.toy + dir * (55 + Math.random() * 60) * scale));
  }

  private rollTo: number | null = null;

  /** `using`: lo que está usando la mascota. `showAll`: las estás moviendo. */
  update(dt: number, width: number, floorY: number, scale: number, species: Species, inBed: number, busy: { bowl: boolean; water: boolean }, using: { bed: boolean; toy: boolean; bowl: boolean }, showAll: boolean): void {
    this.updateSofa();
    const { bed, toy } = SIZE[species];
    for (const t of ORDER) {
      if (t !== 'water' && using[t]) this.stay[t] = LINGER[t];
      else this.stay[t] = Math.max(0, this.stay[t] - dt);
      const on = this.owns(t) && (this.always || this.stay[t] > 0 || (showAll && t === 'bed'));
      this.vis[t] = Math.max(0, Math.min(1, this.vis[t] + (on ? dt / 0.35 : -dt / 0.5)));
    }
    // La cama va contra la orilla y lo demás hacia adentro.
    const w = this.width(species) * scale;
    const left = Math.max(0, width - w) * this.at;
    const right = this.at > 0.5;
    const xs: Partial<Record<CornerThing, number>> = {};
    let from = GAP / 2;
    for (const t of this.fixed()) {
      const size = this.sizeOf(t, species);
      xs[t] = left + (right ? w - (from + size) * scale : from * scale) + (size * scale) / 2;
      from += size + GAP;
    }
    if (this.always) {
      if (xs.bowl !== undefined) this.put.bowl = xs.bowl;
      if (xs.toy !== undefined) this.put.toy = xs.toy;
      this.rollTo = null;
    } else if (this.rollTo !== null) {
      this.put.toy += (this.rollTo - this.put.toy) * (1 - Math.exp(-5 * dt));
      if (Math.abs(this.rollTo - this.put.toy) < 0.5) this.rollTo = null;
    }
    this.waterX = !this.always || !this.owns('water') ? null : this.hangs ? bottleTip(this.bottleSide, width, scale) : xs.water ?? null;
    this.bowlX = this.vis.bowl > 0.3 ? this.put.bowl : null;

    const ratio = (name: string, drawn: number): number => (this.real ? shot(name).h / shot(name).w : drawn);
    const show = (thing: CornerThing, el: HTMLElement, center: number, units: number, ratio: number, hidden = false, extra = '', fade = 1): void => {
      const v = this.vis[thing];
      const off = v <= 0 || hidden;
      el.style.visibility = off ? 'hidden' : 'visible';
      if (off) return;
      const k = v * v * (3 - 2 * v);
      el.style.opacity = (k * fade).toFixed(2);
      el.style.width = `${units * scale}px`;
      el.style.transform = `translate(${(center - (units * scale) / 2).toFixed(1)}px, ${(floorY + 2 - units * ratio * scale).toFixed(1)}px)${extra}${k < 1 ? ` scale(${(0.8 + 0.2 * k).toFixed(3)})` : ''}`;
    };
    const bedR = ratio(`cama-${this.kind}`, this.sofa ? 111 / 232 : 62 / 210);
    const bedW = this.sofa ? bed * SOFA_K : bed;
    show('bed', this.bed, xs.bed ?? 0, bedW, bedR);
    show('bed', this.rim, xs.bed ?? 0, bedW, bedR, false, '', inBed);
    this.lift += ((this.sofa ? (this.real ? SOFA_SEAT.real : SOFA_SEAT.drawn) * (bed / SIZE.dog.bed) : BED_LIFT) - this.lift) * (1 - Math.exp(-10 * dt));
    show('water', this.water, xs.water ?? 0, WATER_W, ratio('agua', 34 / 80), busy.water || !this.always);
    if (this.hangs && this.waterX !== null) placeBottle(this.water, this.bottleSide, this.waterX, floorY, scale, this.real);
    show('bowl', this.bowl, this.put.bowl, BOWL_W, ratio('plato', 40 / 90), busy.bowl);
    this.hop = Math.max(0, this.hop - dt / 0.9);
    const h = Math.abs(Math.sin(this.hop * Math.PI * 2)) * this.hop;
    const sway = this.always ? this.hopDir * Math.sin(this.hop * Math.PI) * 10 * scale : 0;
    show('toy', this.toy, this.put.toy + sway, toy, ratio(`juguete-${species}`, species === 'dog' ? 21 / 44 : 28.6 / 30), false,
      ` translateY(${(-h * 24 * scale).toFixed(1)}px) rotate(${(h * 40 * this.hopDir).toFixed(1)}deg)`);

    const half = (bed * scale) / 2;
    this.nook = {
      bed: xs.bed === undefined ? null : { x: xs.bed, half, shown: this.vis.bed > 0.5 },
      taken: this.always && w > 0 ? { left, right: left + w } : this.vis.bed > 0 && xs.bed !== undefined ? { left: xs.bed - half, right: xs.bed + half } : null,
    };
  }
}
