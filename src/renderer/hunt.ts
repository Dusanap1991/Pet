import { TOTAL, WAVES, points, shotsFor, speedFor, stayFor, verdict } from '../shared/hunt';
import type { Species } from '../shared/types';
import { propHtml, propImage, propUrl, shot } from './props';
import { jingle, pop as popSound, quack } from './sound';

/** Pato silvestre, de lado. Las alas son grupos aparte: aletean con CSS. */
const DUCK = `<svg viewBox="0 0 120 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="dk-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9AEA2"/><stop offset=".55" stop-color="#8D8177"/><stop offset="1" stop-color="#D9D2C8"/></linearGradient>
    <linearGradient id="dk-c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7A4128"/><stop offset="1" stop-color="#4E2715"/></linearGradient>
    <radialGradient id="dk-h" cx="55%" cy="30%" r="75%"><stop offset="0" stop-color="#4FB57C"/><stop offset=".5" stop-color="#17714A"/><stop offset="1" stop-color="#073B28"/></radialGradient>
    <linearGradient id="dk-w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6B5D52"/><stop offset=".6" stop-color="#A09386"/><stop offset="1" stop-color="#C9BFB3"/></linearGradient>
  </defs>
  <g class="wing far"><path d="M66 52 C60 34 46 14 28 6 C30 22 34 40 48 56 Z" fill="#5B4F46"/></g>
  <path d="M10 50 L30 46 L30 60 L6 60 Z" fill="#F1ECE4"/><path d="M22 47 C16 40 22 36 26 41" stroke="#20262B" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M20 55 C26 43 52 42 72 47 C84 50 88 56 84 63 C76 74 40 75 26 66 C21 63 18 59 20 55 Z" fill="url(#dk-b)"/>
  <path d="M68 46 C80 44 90 48 89 57 C88 66 80 71 71 71 C76 62 75 53 68 46 Z" fill="url(#dk-c)"/>
  <path d="M83 48 L92 41 L97 47 L89 55 Z" fill="#F7F4EE"/>
  <path d="M86 44 C84 32 92 25 100 26 C109 27 112 36 107 42 C103 48 95 50 90 49 Z" fill="url(#dk-h)"/>
  <path d="M108 33 C114 33 119 36 119 38 C117 41 111 42 106 41 Z" fill="#E5B02B"/><path d="M108 38 C112 38.4 116 38.4 119 38" stroke="#9A6E0D" stroke-width=".9" fill="none"/>
  <circle cx="102" cy="33.5" r="2.3" fill="#0B0B0B"/><circle cx="102.8" cy="32.7" r=".8" fill="#fff"/>
  <path d="M34 70 L24 77 L31 76 L30 80 L40 72 Z" fill="#E07A24"/>
  <g class="wing near"><path d="M72 53 C68 32 56 10 36 0 C36 6 38 10 38 14 C36 13 34 13 32 13 C34 32 38 48 50 58 C58 61 68 60 72 53 Z" fill="url(#dk-w)"/><path d="M62 52 C58 42 52 34 43 28 L41 35 C47 42 50 48 53 55 Z" fill="#2F5FB3"/><path d="M43 28 L41 35 M64 51 C60 41 54 32 44 25" stroke="#fff" stroke-width="1.6" fill="none"/></g>
</svg>`;

/** Pato en el suelo, de espaldas y mareado. */
const DUCK_DOWN = DUCK.replace('viewBox="0 0 120 100"', 'viewBox="0 6 124 70"')
  .replace('class="wing far"', 'class="wing down"').replace('class="wing near"', 'class="wing down"')
  .replace('</defs>', '</defs><g transform="rotate(200 60 48)">')
  .replace('</svg>', '</g><g class="dizzy" fill="#FFD23F" stroke="#A8690A" stroke-width=".8"><path d="M8 30 l2.6 5.4 5.9.8 -4.3 4.1 1 5.9 -5.2-2.8 -5.2 2.8 1-5.9 -4.3-4.1 5.9-.8z"/><path d="M27 20 l2 4.2 4.6.6 -3.4 3.2 .8 4.6 -4-2.2 -4 2.2 .8-4.6 -3.4-3.2 4.6-.6z"/></g></svg>');

const PEPPERS = [
  { id: 'r', a: '#FF9A7A', b: '#DE2B1C', c: '#7E0F0A' },
  { id: 'y', a: '#FFF0A0', b: '#F5B81A', c: '#A8690A' },
  { id: 'g', a: '#C4EC8C', b: '#58A92B', c: '#27600F' },
];

function pepper(k: number, wings = true): string {
  const { id, a, b, c } = PEPPERS[k];
  const leaf = (cls: string, fill: string): string => `<g class="wing ${cls}"><path d="M58 50 C48 36 34 14 12 8 C10 26 22 46 46 58 Z" fill="${fill}"/><path d="M54 52 C42 38 30 24 16 13 M40 38 L28 36 M34 31 L31 20 M46 46 L34 47" stroke="#DDF3B8" stroke-width="1.4" fill="none" opacity=".8" stroke-linecap="round"/></g>`;
  return `<svg viewBox="0 0 120 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><radialGradient id="pp-${id}" cx="36%" cy="30%" r="80%"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient></defs>
  ${wings ? leaf('far', '#3C7A22') : ''}
  <path d="M66 36 C62 30 66 22 58 16" stroke="#3B6E1E" stroke-width="7" stroke-linecap="round" fill="none"/>
  <path d="M66 38 C74 30 94 31 100 45 C106 60 98 84 84 88 C77 90 73 86 66 86 C59 86 55 90 48 88 C34 84 26 60 32 45 C38 31 58 30 66 38 Z" fill="url(#pp-${id})"/>
  <path d="M66 40 C60 52 60 70 65 84 M80 38 C88 50 87 70 80 85" stroke="${c}" stroke-width="2" fill="none" opacity=".45"/>
  <path d="M52 37 C58 33 74 33 80 37 C74 42 58 42 52 37 Z" fill="#4C8A28"/>
  <path d="M42 48 C38 56 38 64 41 71" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".6"/>
  ${wings ? leaf('near', '#6DB33A') : ''}
</svg>`;
}

/** En foto: tiras con un aleteo completo, y lo que se ve de cada una. `wide`: ancho en pantalla (unidades del dibujo). */
const FRAMES = 12;
const REAL_PEPPERS = ['rojo', 'amarillo', 'verde'];
const strip = (species: Species, k: number): { name: string; wide: number } =>
  species === 'cuy' ? { name: `pimenton-${REAL_PEPPERS[k]}-vuela`, wide: 76 } : { name: 'pato-vuela', wide: 92 };
const fallen = (species: Species, k: number): string => (species === 'dog' ? 'pato' : k === 0 ? 'pimenton' : `pimenton-${REAL_PEPPERS[k]}`);

/** Lo que queda en el suelo para que la mascota lo vaya a buscar. */
export function preyArt(species: Species, k: number, real: boolean): { svg: string; w: number; h: number } {
  if (real) {
    const name = fallen(species, k);
    const w = species === 'cuy' ? 36 : 76;
    return { svg: propHtml(name), w, h: (w * shot(name).h) / shot(name).w };
  }
  return species === 'cuy' ? { svg: pepper(k, false).replace('viewBox="0 0 120 100"', 'viewBox="22 10 88 82"'), w: 34, h: 32 } : { svg: DUCK_DOWN, w: 62, h: 35 };
}

interface Target {
  el: HTMLDivElement;
  k: number;
  x: number; y: number; vx: number; vy: number;
  age: number;
  turnIn: number;
  state: 'fly' | 'escape' | 'hit' | 'fall' | 'free';
  t: number;
  spin: number;
}

export interface HuntHooks {
  species: Species;
  /** En foto (mascota realista) o dibujados. */
  real: boolean;
  scale: number;
  sound: boolean;
  /** La mascota comenta. */
  say(text: string, ms: number): void;
  /** Un blanco llegó al suelo en `x`. */
  landed(x: number, k: number): void;
  /** La mascota todavía está recogiendo lo que cayó. */
  fetching(): boolean;
  /** Se acabó (o la cortaste: `null`). */
  over(result: { hits: number; score: number; text: string } | null): void;
}

export class Hunt {
  private readonly root = document.createElement('div');
  private readonly veil = document.createElement('div');
  private readonly aim = document.createElement('div');
  private readonly banner = document.createElement('div');
  private readonly marks: HTMLElement[] = [];
  private readonly ammo: HTMLElement;
  private readonly total: HTMLElement;
  private targets: Target[] = [];
  private wave = -1;
  private shots = 0;
  private streak = 0;
  private done = 0;
  private hits = 0;
  private score = 0;
  /** Segundos hasta la próxima ronda (o hasta el final). */
  private wait = 2.2;
  private playing = false;
  private closed = false;

  constructor(private readonly stage: HTMLElement, private readonly o: HuntHooks) {
    const cuy = o.species === 'cuy';
    // Que estén listas antes de la primera ronda.
    if (o.real) for (const k of cuy ? [0, 1, 2] : [0]) for (const n of [strip(o.species, k).name, fallen(o.species, k), cuy ? 'hoja' : 'pluma']) propImage(n);
    this.root.className = 'hunt';
    // El velo va detrás de las mascotas: no las tiñe.
    this.veil.className = 'hunt-veil';
    stage.prepend(this.veil);
    const hud = document.createElement('div');
    hud.className = o.real ? 'hunt-hud photo' : 'hunt-hud';
    const row = document.createElement('div');
    row.className = 'hunt-marks';
    for (let i = 0; i < TOTAL; i++) {
      const m = document.createElement('span');
      if (o.real) m.innerHTML = propHtml(fallen(o.species, i % 3));
      else m.textContent = cuy ? '🫑' : '🦆';
      row.append(m);
      this.marks.push(m);
    }
    this.ammo = document.createElement('div');
    this.ammo.className = 'hunt-ammo';
    this.total = document.createElement('div');
    this.total.className = 'hunt-score';
    this.total.textContent = '0';
    const quit = document.createElement('div');
    quit.className = 'hunt-quit';
    quit.textContent = 'Esc o clic derecho: salir';
    hud.append(row, this.ammo, this.total, quit);
    this.aim.className = 'hunt-aim';
    this.banner.className = 'hunt-banner';
    this.root.append(hud, this.banner, this.aim);
    stage.append(this.root);
    this.announce(cuy ? '¡Caza de pimentones!' : '¡Caza de patos!', 'Haz clic para atraparlos');
  }

  /** Quedan blancos por salir o volando: la ventana sigue atrapando los clics. */
  get active(): boolean {
    return !this.closed;
  }

  private announce(title: string, sub = ''): void {
    this.banner.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('span'), { textContent: sub }));
    this.banner.classList.remove('on');
    void this.banner.offsetWidth;
    this.banner.classList.add('on');
  }

  private size(): number {
    return 82 * this.o.scale;
  }

  /** Un blanco volando. */
  private flyer(k: number, zoom = 1): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'hunt-target';
    if (this.o.real) {
      const { name, wide } = strip(this.o.species, k);
      const s = shot(name);
      const art = document.createElement('i');
      art.className = 'strip';
      art.style.backgroundImage = `url("${propUrl(name)}")`;
      art.style.aspectRatio = `${s.w / FRAMES} / ${s.h}`;
      // Cada uno aletea a su propio compás.
      art.style.animationDelay = `${-Math.random()}s`;
      el.append(art);
      el.style.width = `${wide * this.o.scale * zoom}px`;
    } else {
      el.innerHTML = this.o.species === 'cuy' ? pepper(k) : DUCK;
      el.style.width = `${this.size() * zoom}px`;
    }
    return el;
  }

  private startWave(width: number, floorY: number): void {
    this.wave++;
    const n = WAVES[this.wave];
    this.shots = shotsFor(n);
    this.playing = true;
    this.showAmmo();
    for (let i = 0; i < n; i++) {
      const v = speedFor(this.wave, this.o.scale, width);
      const dir = Math.random() < 0.5 ? -1 : 1;
      const angle = 0.6 + Math.random() * 0.5;
      const k = (this.wave + i) % PEPPERS.length;
      const el = this.flyer(k);
      el.style.setProperty('--flap', `${0.24 + Math.random() * 0.06}s`);
      this.root.insertBefore(el, this.banner);
      this.targets.push({
        el, k, age: -i * 0.5, turnIn: 1 + Math.random(), state: 'fly', t: 0, spin: 0,
        x: width * (0.2 + Math.random() * 0.6), y: floorY - 20 * this.o.scale,
        vx: Math.cos(angle) * v * dir, vy: -Math.sin(angle) * v,
      });
    }
  }

  private showAmmo(): void {
    this.ammo.textContent = '●'.repeat(this.shots) + '○'.repeat(Math.max(0, shotsFor(WAVES[Math.max(0, this.wave)]) - this.shots));
  }

  shoot(x: number, y: number): void {
    if (!this.playing || this.shots <= 0) return;
    this.shots--;
    this.showAmmo();
    if (this.o.sound) popSound();
    this.burst(x, y, 'hunt-ring', 1);
    const r = this.size() * 0.5 + 6;
    let best: Target | null = null;
    for (const t of this.targets) {
      if (t.state !== 'fly' || t.age < 0) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < r && (!best || d < Math.hypot(best.x - x, best.y - y))) best = t;
    }
    if (best) this.hit(best);
    else this.streak = 0;
    // Sin tiros: los que quedan se van.
    if (this.shots === 0) for (const t of this.targets) if (t.state === 'fly') this.flee(t);
  }

  private hit(t: Target): void {
    this.streak++;
    this.hits++;
    const won = points(Math.max(0, t.age), stayFor(this.wave), this.streak);
    this.score += won;
    this.total.textContent = String(this.score);
    this.marks[this.done++]?.classList.add('got');
    t.state = 'hit';
    t.t = 0;
    t.el.classList.add('hit');
    this.burst(t.x, t.y, `hunt-bit ${this.o.species === 'cuy' ? 'leaf' : 'feather'}${this.o.real ? ' photo' : ''}`, 7);
    this.label(t.x, t.y - this.size() * 0.5, `+${won}${this.streak > 1 ? ` ×${this.streak}` : ''}`);
    if (this.o.sound && this.o.species === 'dog') quack();
  }

  private flee(t: Target): void {
    t.state = 'escape';
    t.vy = -Math.abs(t.vy) - 260;
    this.marks[this.done++]?.classList.add('missed');
    this.streak = 0;
  }

  private label(x: number, y: number, text: string): void {
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    el.style.left = `${Math.round(x - 24)}px`;
    el.style.top = `${Math.round(y)}px`;
    el.addEventListener('animationend', () => el.remove());
    this.root.append(el);
  }

  /** Plumas, hojas o el anillo del tiro. */
  private burst(x: number, y: number, cls: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = cls;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.setProperty('--dx', `${(Math.random() - 0.5) * 150 * this.o.scale}px`);
      el.style.setProperty('--dy', `${(Math.random() * 110 - 25) * this.o.scale}px`);
      el.style.setProperty('--r', `${(Math.random() - 0.5) * 540}deg`);
      el.addEventListener('animationend', () => el.remove());
      this.root.append(el);
    }
  }

  /** El perro lo encontró: el pato se le escapa volando. */
  release(x: number, y: number): void {
    const el = this.flyer(0, 0.85);
    el.style.setProperty('--flap', '.18s');
    this.stage.append(el);
    const dir = Math.random() < 0.5 ? -1 : 1;
    this.targets.push({ el, k: 0, x, y, vx: dir * 190, vy: -330, age: 0, turnIn: 99, state: 'free', t: 0, spin: 0 });
    if (this.o.sound) quack();
  }

  update(dt: number, width: number, floorY: number, cursor: { x: number; y: number }): void {
    if (!this.closed) this.aim.style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
    const half = this.size() / 2;
    for (const t of [...this.targets]) {
      t.age += dt;
      if (t.age < 0) {
        t.el.style.visibility = 'hidden';
        continue;
      }
      t.el.style.visibility = '';
      t.t += dt;
      if (t.state === 'fly') {
        t.turnIn -= dt;
        if (t.turnIn <= 0) {
          // Cambia de rumbo de a poco, nunca en picada.
          t.turnIn = 0.7 + Math.random() * 1.1;
          const v = Math.hypot(t.vx, t.vy);
          const a = (Math.random() - 0.5) * 1.5;
          const dir = Math.random() < 0.35 ? -Math.sign(t.vx) : Math.sign(t.vx);
          t.vx = Math.cos(a) * v * dir;
          t.vy = Math.sin(a) * v;
        }
        const low = floorY - 190 * this.o.scale;
        if ((t.x < half && t.vx < 0) || (t.x > width - half && t.vx > 0)) t.vx = -t.vx;
        if (t.y < 70 + half && t.vy < 0) t.vy = -t.vy;
        if (t.y > low && t.vy > 0 && t.age > 0.8) t.vy = -t.vy;
        if (t.age > stayFor(this.wave)) this.flee(t);
      } else if (t.state === 'hit' && t.t > 0.4) {
        t.state = 'fall';
        t.vx *= 0.15;
        t.vy = 40;
      } else if (t.state === 'fall') {
        t.vy += 1500 * dt;
        t.spin += 420 * dt;
        if (t.y >= floorY - half * 0.6) {
          this.drop(t);
          this.o.landed(Math.max(half, Math.min(width - half, t.x)), t.k);
          continue;
        }
      }
      if (t.state !== 'hit') {
        t.x += t.vx * dt;
        t.y += t.vy * dt;
      }
      if ((t.state === 'escape' || t.state === 'free') && t.y < -this.size()) {
        this.drop(t);
        continue;
      }
      const flying = t.state === 'fly' || t.state === 'escape' || t.state === 'free';
      const tilt = flying ? Math.max(-28, Math.min(28, (t.vy / (Math.abs(t.vx) + 80)) * 26)) : t.spin;
      const bob = flying ? Math.sin(t.age * 9) * 3 : 0;
      t.el.style.transform = `translate(${t.x}px, ${t.y + bob}px) translate(-50%, -50%) scaleX(${t.vx < 0 ? -1 : 1}) rotate(${tilt}deg)`;
    }
    if (this.closed) return;
    if (this.playing) {
      if (this.targets.some((t) => t.state !== 'free')) return;
      this.playing = false;
      this.wait = this.wave === WAVES.length - 1 ? 1.4 : 1.1;
      if (this.done > this.hits && this.streak === 0 && Math.random() < 0.7) {
        const jokes = this.o.species === 'cuy' ? ['¡Mi pimentón! 😩', 'Ji, ji… ¡se escapó!'] : ['¡Se escapó! 🙈', 'Ja, ja… ¡casi!'];
        this.o.say(jokes[Math.floor(Math.random() * jokes.length)], 1800);
      }
      return;
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    // El final espera (hasta 8 s) a que recoja los últimos: terminado el juego, no sale ninguno más.
    if (this.wave === WAVES.length - 1 && this.wait > -8 && (this.o.fetching() || this.targets.length > 0)) return;
    if (this.wave < WAVES.length - 1) this.startWave(width, floorY);
    else this.finish();
  }

  /** ¿Queda algo que dibujar? (también después de terminar: el pato que se va volando) */
  get busy(): boolean {
    return !this.closed || this.targets.length > 0;
  }

  private drop(t: Target): void {
    t.el.remove();
    this.targets = this.targets.filter((o) => o !== t);
  }

  private finish(): void {
    if (this.o.sound) jingle(this.hits >= 4);
    const text = verdict(this.hits);
    this.close();
    this.o.over({ hits: this.hits, score: this.score, text });
  }

  /** Saca lo que quede en pantalla (empieza otra partida). */
  clear(): void {
    for (const t of [...this.targets]) this.drop(t);
  }

  /** La cortaste antes de terminar. */
  stop(): void {
    if (this.closed) return;
    this.close();
    this.o.over(null);
  }

  private close(): void {
    this.closed = true;
    this.targets = this.targets.filter((t) => {
      if (t.state === 'free') {
        // El que iba escapando se pierde de vista junto con el juego.
        t.el.classList.add('bye');
        setTimeout(() => this.drop(t), 350);
        return true;
      }
      t.el.remove();
      return false;
    });
    this.root.classList.add('bye');
    this.veil.classList.add('bye');
    setTimeout(() => {
      this.root.remove();
      this.veil.remove();
    }, 400);
  }
}
