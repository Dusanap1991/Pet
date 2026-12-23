/**
 * Estilo "Realista": el perro es un video de un perro de verdad (con fondo
 * transparente), uno por cada movimiento. Este módulo elige qué video mostrar
 * según lo que esté haciendo el perro, encadena las transiciones (sentarse,
 * levantarse) y lo ubica en pantalla.
 *
 * Los videos salen de scripts/clips/process.py (ver media/clips/LEEME.md).
 */
import dogManifest from '../../assets/dog/manifest.json';
import dogEyes from '../../assets/dog/ojos.json';
import cuyEyes from '../../assets/cuy/ojos.json';
import cuyManifest from '../../assets/cuy/manifest.json';
import type { Species } from '../shared/types';
import type { DogState } from './dog/dog';
import { PHOTO_DESK, type Desk, type DeskPlan } from './desk';
import { PawWarp } from './paws';
import type { HatTable, Mask, MaskTable, Transitions } from './masks';
import { Morpher, STAGE, type MorphSide } from './morph';

type ClipName = keyof typeof dogManifest.clips;
interface Clip {
  file: string;
  width: number;
  height: number;
  frames: number;
  fps: number;
  loop: boolean;
  anchorX: number;
  anchorY: number;
  groundSpeed: number | null;
  zoom: number;
}

/**
 * Los videos de una mascota y todo lo que se sabe de ellos. Las siluetas pesan
 * más de 1 MB: viven en su propio archivo y se cargan aparte, y solo las de la
 * mascota que se usa. Mientras llegan, se toca por su rectángulo.
 */
class Pack {
  masks: MaskTable | null = null;
  /** Por qué cuadro entrar a cada video para que la pose calce (scripts/clips/transitions.py). */
  links: Transitions | null = null;
  /** Mallas para llevar a la mascota de una pose a otra (scripts/clips/flows.py). */
  flows: Uint8Array | null = null;
  /** Dónde va el gorro en cada cuadro (scripts/clips/gorro.py). */
  hats: HatTable | null = null;
  private loading = false;
  private readonly decoded = new Map<string, Uint8Array>();

  constructor(
    readonly base: string,
    readonly clips: Record<ClipName, Clip>,
    /** Largo de la mascota (cola a nariz) en px del video. */
    readonly lengthPx: number,
    private readonly tables: () => Promise<{ MASKS: MaskTable; TRANSITIONS: Transitions; HATS: HatTable }>,
  ) {}

  /** Cuadro de "girar" en que está justo de frente. */
  get turnFront(): number {
    return Math.floor(this.clips.girar.frames / 2);
  }

  load(): void {
    if (this.loading) return;
    this.loading = true;
    void this.tables().then((m) => {
      this.masks = m.MASKS;
      this.links = m.TRANSITIONS;
      this.hats = m.HATS;
    });
    void this.loadFlows().catch((err) => console.warn('Sin mallas de movimiento, se usa un fundido:', err));
  }

  private async loadFlows(): Promise<void> {
    const res = await fetch(`${this.base}flows.bin`);
    if (!res.ok || !res.body) throw new Error(`flows.bin: ${res.status}`);
    this.flows = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }

  /** La silueta de un cuadro, desempaquetada. */
  bits(m: Mask, name: ClipName, frame: number): Uint8Array {
    const key = `${name}:${frame}`;
    let out = this.decoded.get(key);
    if (!out) {
      const raw = atob(m.frames[frame]);
      out = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
      if (this.decoded.size > 4000) this.decoded.clear();
      this.decoded.set(key, out);
    }
    return out;
  }
}

const PACKS: Record<Species, Pack> = {
  dog: new Pack('../assets/dog/', dogManifest.clips, dogManifest.dogLengthPx, () => import('./masks')),
  cuy: new Pack('../assets/cuy/', cuyManifest.clips, cuyManifest.dogLengthPx, () => import('./masks-cuy')),
};

/** Dónde están los ojos en cada cuadro del video de frente (scripts/clips/ojos.py). */
const EYES: Record<Species, number[][]> = { dog: dogEyes, cuy: cuyEyes };

/** Largo del perro (cola a nariz) en unidades del dibujo: así mide lo mismo que en los otros estilos. */
const DOG_LENGTH_UNITS = 175;
/** Las transiciones se aceleran: en el video original duran más de lo que conviene en pantalla. */
const TRANSITION_RATE = 1.7;
/** Echarse es más pausado que sentarse. */
const LIE_RATE = 1.45;
/** Media vuelta: tranquilo o en pleno juego. */
const TURN_RATE = 1.9;
const FAST_TURN_RATE = 3;

export interface VideoView {
  /** Sentado frente a su teclado. */
  working: boolean;
  state: DogState;
  /** Toma de su bebedero, con la cabeza en alto. */
  sipping: boolean;
  posture: 'stand' | 'sit' | 'lie' | 'sleep';
  facing: 1 | -1;
  squash: number;
  /** Rotación en pantalla (radianes) alrededor de `pivot`. */
  tilt: number;
  /** Punto agarrado, en píxeles relativos al punto de apoyo. */
  pivotX: number;
  pivotY: number;
  /** Cuánto dura el estado actual (el plato de comida dura más que un premio). */
  stateDur: number;
  /** ¿Está avanzando de verdad? Si llegó a destino, las patas no deben seguir andando. */
  moving: boolean;
  /** Levantado en alto (o cayendo así): cuelga del pellejo, de frente. */
  hanging: boolean;
  /** Cayó colgando: aterriza sentado de frente. */
  landFront: boolean;
  /** Sentado mirándote (cumpliendo "siéntate" o "quieto"). */
  faceUser: boolean;
  /** Vaivén mientras lo llevas (radianes). */
  sway: number;
  /** Paseando: cuánto le falta para llegar (unidades del dibujo), para frenar a tiempo. null = no frena con calma. */
  remaining: number | null;
  /** Te está mirando (le dejaste el mouse encima, lo acariciaste o no entendió). */
  looking: boolean;
  /** El mouse sigue encima: sostiene la mirada. */
  hovering: boolean;
  /** Cuánto le falta para tocar el suelo (px). */
  floor: number;
}

/** Dónde va el gorro, en pantalla. */
export interface HatSpot {
  x: number;
  y: number;
  /** Inclinación de la cabeza (radianes). */
  a: number;
  /** Tamaño de la cabeza (1 = de pie, de lado). */
  k: number;
  /** De qué lado se ve: 1 mira a la derecha, 0 de frente, -1 a la izquierda. */
  view: number;
}

/** Un paso de la cola: qué video, desde y hasta qué cuadro. */
interface Step {
  clip: ClipName;
  rate: number;
  from?: number;
  /** Termina al llegar a este cuadro (si no, al terminar el video). */
  to?: number;
  /** Termina tras estos milisegundos. */
  hold?: number;
  /** Al revés de hacia donde mira (la primera mitad de un giro). */
  mirror?: boolean;
  /** Pose en que queda al terminar. */
  pose: Pose;
  /** Al terminar, queda mirando hacia acá. */
  facing?: 1 | -1;
  /** Se corta apenas el perro quiere hacer otra cosa (partir y frenar al caminar). */
  soft?: ClipName;
}

const WALK: DogState[] = ['walk', 'carry'];
/** Con la nariz en el suelo: olfatear, comer, recoger la pelota. */
const NOSE_DOWN: DogState[] = ['sniff', 'pickup', 'search'];
/** Velocidad de algunos videos: trota un poco más rápido que en el original, se ve con más ganas. */
const RATE: Partial<Record<ClipName, number>> = { correr: 1.45 };
/** Siempre cargados (los más usados); el resto se carga al necesitarlo. */
const ALWAYS_LOADED: ClipName[] = ['quieto', 'caminar'];
const UNLOAD_AFTER_MS = 120_000;
/** Si un video tarda en cargar, se cambia igual pasado este tiempo. */
const LOAD_WAIT_MS = 1500;
/** Videos de frente: no se reflejan al darse vuelta (se verían iguales). */
const FRONT_CLIPS = new Set<ClipName>(['colgando', 'frente', 'ladear']);
/** Miradas: hasta qué cuadros está de frente (ahí se demora mientras el mouse siga encima). */
const LOOKS: Partial<Record<ClipName, [number, number]>> = { mirar: [17, 27], mirarSentado: [17, 27], mirarEchado: [17, 27], ladear: [14, 26] };
const HOLD_RATE = 0.3;
/** Trabajando, el perro se queda más rato en la parte del video en que mira hacia abajo, al teclado. */
const WORK_GAZE: Partial<Record<Species, [number, number]>> = { dog: [46, 68] };

/** Cuánto demora en pasar de una pose a otra: más si las poses son más distintas. */
const MORPH_MIN_MS = 140;
const MORPH_PER_DIFF_MS = 28;
/** Sin malla para ese cambio: fundido corto. */
const FADE_MS = 110;
/** De pie y quieto: desde aquí se parte a caminar con el video de partida. */
const STANDING = new Set<ClipName>(['quieto', 'feliz', 'ladrar', 'sacudirse', 'estirarse', 'frenar', 'comer', 'mirar', 'atrapar']);

type Pose = 'stand' | 'sit' | 'lie' | 'front';
const RUN: DogState[] = ['run', 'fetch', 'chase'];
/** Videos en que el perro avanza (filmados en una cinta). */
const MOVING_CLIPS = new Set<ClipName>(['caminar', 'correr', 'olfatear', 'arrancar', 'frenar']);

export class DogVideo {
  private readonly videos = new Map<ClipName, HTMLVideoElement>();
  private current: ClipName | null = null;
  /** Pose que se ve ahora (de pie o sentado), para saber si hace falta una transición. */
  private shownPose: Pose = 'stand';
  /** Transiciones filmadas en curso, una tras otra (sentarse, girar, frenar…). */
  private queue: Step[] = [];
  /** El primer paso de la cola ya está en pantalla. */
  private stepOn = false;
  private stepAt = 0;
  private stepEnded = false;
  private visible = true;
  /** Hacia dónde mira en pantalla (puede ir atrasado: está girando). */
  private shownFacing: 1 | -1 | 0 = 0;
  private turnSince = 0;
  /** Video anterior, desvaneciéndose bajo el actual. */
  private fading: { name: ClipName; flip: boolean; since: number; ms: number; diff: number; at: number; flow: Uint8Array | null | undefined } | null = null;
  /** Videos con el cuadro pedido ya listo para dibujar. */
  private readonly fresh = new Set<ClipName>();
  private filter = '';
  private stopping = false;
  /** Ya terminó esta mirada: no la repite hasta la próxima. */
  private looked: ClipName | null = null;
  /** Recién levantado: 0 = donde lo agarraste, 1 = colgando de tu cursor. */
  private hang = 0;
  private hangAt = 0;
  /** El video que corresponde a lo que hace el perro (puede estar esperando una transición). */
  private want: ClipName = 'quieto';
  /** Desde cuándo el perro espera quieto a que termine una transición para caminar. */
  private waitingSince = 0;
  /** Cómo quedó ubicado el video en el último cuadro (para pasar de pantalla a video y viceversa). */
  private place = { left: 0, top: 0, k: 1, flip: false, squash: 1, tilt: 0, px: 0, py: 0 };

  /** Videos con el archivo cargado (los demás se cargan cuando hacen falta). */
  private readonly loaded = new Set<ClipName>();
  /** Cuándo se vio cada video por última vez (los que no se usan hace rato se descargan). */
  private readonly lastUsed = new Map<ClipName, number>();
  /** Video pedido que todavía está cargando: mientras tanto sigue el anterior. */
  private pending: { name: ClipName; rate: number; since: number; from: number; diff: number; sought: boolean; after: number } | null = null;
  /** Hay que cambiar ya (corre, come, lo tomaste): no espera una pose mejor. */
  private hurry = false;
  /** Velocidad que le toca al video actual. */
  private rate = 1;
  private lastSweep = 0;

  private readonly pack: Pack;

  /** `folder`: subcarpeta con los videos de otro pelaje (mismas poses y siluetas, otro color). */
  constructor(private readonly species: Species, private readonly folder = '') {
    this.pack = PACKS[species];
    this.pack.load();
    for (const name of Object.keys(this.pack.clips) as ClipName[]) {
      const clip = this.pack.clips[name];
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.loop = clip.loop;
      v.addEventListener('ended', () => this.onEnded(name));
      this.videos.set(name, v);
    }
    for (const name of ALWAYS_LOADED) this.load(name);
  }

  private load(name: ClipName): void {
    if (this.loaded.has(name)) return;
    const clip = this.pack.clips[name];
    const v = this.videos.get(name)!;
    v.src = `${this.pack.base}${this.folder}${clip.file}`;
    this.loaded.add(name);
  }

  private unload(name: ClipName): void {
    const v = this.videos.get(name);
    if (!v || !this.loaded.has(name)) return;
    v.pause();
    v.removeAttribute('src');
    v.load();
    this.loaded.delete(name);
    this.fresh.delete(name);
  }

  /**
   * Cada video cargado ocupa memoria aunque no se vea: los que no se usan hace
   * más de 2 minutos se descargan (se vuelven a cargar solos si hacen falta).
   */
  private sweep(now: number): void {
    if (now - this.lastSweep < 10_000) return;
    this.lastSweep = now;
    for (const name of [...this.loaded]) {
      if (ALWAYS_LOADED.includes(name) || name === this.current || name === this.pending?.name || name === this.fading?.name || this.queue.some((q) => q.clip === name)) continue;
      if (now - (this.lastUsed.get(name) ?? 0) > UNLOAD_AFTER_MS) this.unload(name);
    }
  }

  /** Filtro de color (los otros pelajes del perro). */
  setFilter(filter: string): void {
    this.filter = filter;
  }

  /** Saca los videos de la página (al cambiar de mascota o de color). */
  destroy(): void {
    for (const v of this.videos.values()) {
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    this.videos.clear();
    this.current = null;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    for (const [name, v] of this.videos) {
      if (!on) v.pause();
      else if (name === this.current) void v.play().catch(() => {});
    }
    // Con otro estilo no hace falta tener nada cargado.
    if (on) {
      for (const name of ALWAYS_LOADED) this.load(name);
    } else {
      this.queue = [];
      for (const name of [...this.loaded]) if (name !== this.current) this.unload(name);
    }
  }

  private frameOf(name: ClipName): number {
    const v = this.videos.get(name)!;
    const clip = this.pack.clips[name];
    const n = this.pack.masks?.[name].frames.length ?? clip.frames;
    return Math.min(n - 1, Math.max(0, Math.floor(v.currentTime * this.pack.clips[name].fps))) % n;
  }

  /** Del video (px del recorte) a la pantalla. */
  private toScreen(u: number, w: number): { x: number; y: number } {
    const p = this.place;
    const x = p.flip ? p.left - u * p.k : p.left + u * p.k;
    const y = p.top + w * p.k * p.squash;
    const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
    return { x: p.px + (x - p.px) * c - (y - p.py) * s, y: p.py + (x - p.px) * s + (y - p.py) * c };
  }

  /** ¿Hay perro en este punto de la pantalla? Usa la silueta real del cuadro que se ve ahora. */
  hitTest(sx: number, sy: number, pad = 4): boolean {
    const name = this.current;
    if (!name || !this.visible) return false;
    const p = this.place;
    const c = Math.cos(-p.tilt), s = Math.sin(-p.tilt);
    const x = p.px + (sx - p.px) * c - (sy - p.py) * s;
    const y = p.py + (sx - p.px) * s + (sy - p.py) * c;
    const u = p.flip ? (p.left - x) / p.k : (x - p.left) / p.k;
    const w = (y - p.top) / (p.k * p.squash);
    const m = this.pack.masks?.[name];
    if (!m) {
      const clip = this.pack.clips[name];
      return u >= -pad && u <= clip.width + pad && w >= -pad && w <= clip.height + pad;
    }
    const data = this.pack.bits(m, name, this.frameOf(name));
    const r = Math.max(0, Math.ceil(pad / (p.k * m.cell)));
    const cx = Math.floor(u / m.cell), cy = Math.floor(w / m.cell);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const col = cx + dx, row = cy + dy;
        if (col < 0 || row < 0 || col >= m.cols || row >= m.rows) continue;
        const i = row * m.cols + col;
        if (data[i >> 3] & (0x80 >> (i & 7))) return true;
      }
    }
    return false;
  }

  /** Lo alto de la cabeza y la punta de la nariz, en pantalla (para globos, corazones y la boca). */
  landmarks(): { head: { x: number; y: number }; nose: { x: number; y: number } } | null {
    const name = this.current;
    const m = name && this.pack.masks?.[name];
    if (!name || !m) return null;
    const f = this.frameOf(name);
    const [hx, hy] = this.pack.links?.crown?.[name]?.[f] ?? m.head[f];
    const [nx, ny] = this.pack.links?.mouth[name]?.[f] ?? m.nose[f];
    return { head: this.toScreen(hx, hy), nose: this.toScreen(nx, ny) };
  }

  /** El gorro en un cuadro de un video, respecto del punto de apoyo y a tamaño normal. */
  private hatIn(name: ClipName, flip: boolean): HatSpot | null {
    const h = this.pack.hats?.[name]?.[this.frameOf(name)];
    if (!h) return null;
    const c = this.pack.clips[name], m = flip ? -1 : 1;
    return { x: (h[0] - c.anchorX) * c.zoom * m, y: (h[1] - c.anchorY) * c.zoom, a: (h[2] / 1000) * m, k: (h[3] / 100) * c.zoom, view: (h[4] / 100) * m };
  }

  /**
   * Dónde va el gorro: pegado a la cabeza de verdad en el cuadro que se ve. Al
   * pasar de un video a otro va igual que la malla, de una cabeza a la otra.
   */
  hatSpot(): HatSpot | null {
    const name = this.current;
    const p = this.place;
    let h = name && this.hatIn(name, p.flip);
    if (!name || !h) return null;
    const f = this.fading;
    if (f && this.videos.get(f.name)!.readyState >= 2) {
      const from = this.hatIn(f.name, f.flip);
      const t = this.fadeT(f);
      const mix = (a: number, b: number): number => a + (b - a) * t;
      if (from) h = { x: mix(from.x, h.x), y: mix(from.y, h.y), a: mix(from.a, h.a), k: mix(from.k, h.k), view: mix(from.view, h.view) };
    }
    const c = this.pack.clips[name];
    const k = p.k / c.zoom;
    const x = (p.flip ? p.left - c.anchorX * p.k : p.left + c.anchorX * p.k) + h.x * k - p.px;
    const y = p.top + (c.anchorY * p.k + h.y * k) * p.squash - p.py;
    const cos = Math.cos(p.tilt), sin = Math.sin(p.tilt);
    return { x: p.px + x * cos - y * sin, y: p.py + x * sin + y * cos, a: h.a + p.tilt, k: h.k, view: h.view };
  }

  /** Avance del cambio de un video a otro (0 a 1, con partida y llegada suaves). */
  private fadeT(f: { since: number; ms: number }): number {
    const raw = Math.min(1, (performance.now() - f.since) / f.ms);
    return raw * raw * (3 - 2 * raw);
  }

  /** Los dos ojos en pantalla cuando está sentado de frente (para los lentes), o null. */
  eyes(): { x: number; y: number }[] | null {
    if (!this.atFront) return null;
    const e = EYES[this.species][this.frameOf('frente')];
    return e ? [this.toScreen(e[0], e[1]), this.toScreen(e[2], e[3])] : null;
  }

  /** Patas apoyadas en pantalla, en el cuadro actual (para pruebas). */
  feetOnScreen(): number[] {
    const name = this.current;
    const f = name ? this.pack.masks?.[name].feet?.[this.frameOf(name)] : null;
    return f ? f.map(([x]) => this.toScreen(x, this.pack.clips[name!].anchorY).x) : [];
  }

  currentFrame(): string {
    return this.current ? `${this.current}:${this.frameOf(this.current)}` : '';
  }

  /** Para la sombra: dónde está el suelo, el ancho del cuerpo y cada pata apoyada, en pantalla. */
  shadow(): { groundY: number; x0: number; x1: number; feet: { x: number; w: number }[] } | null {
    const name = this.current;
    if (!name) return null;
    const m = this.pack.masks?.[name];
    const clip = this.pack.clips[name];
    const f = this.frameOf(name);
    const ground = this.toScreen(clip.anchorX, clip.anchorY);
    const span = m?.span?.[f] ?? [0, clip.width];
    const a = this.toScreen(span[0], clip.anchorY).x;
    const b = this.toScreen(span[1], clip.anchorY).x;
    const feet = (m?.feet?.[f] ?? []).map(([x, w]) => ({ x: this.toScreen(x, clip.anchorY).x, w: w * this.place.k }));
    return { groundY: ground.y, x0: Math.min(a, b), x1: Math.max(a, b), feet };
  }

  /**
   * Velocidad del suelo en el cuadro que se ve ahora, en unidades del dibujo por
   * segundo. El perro avanza exactamente así y las patas apoyadas quedan quietas
   * sobre el suelo (sin efecto de cinta). 0 = todavía se está levantando: no
   * avanza. null = no hay dato (se usa la velocidad media).
   */
  groundNow(): number | null {
    const name = this.current;
    if (!name || !this.visible) return null;
    const v = this.videos.get(name)!;
    if (v.paused || v.readyState < 2) return null;
    if (!MOVING_CLIPS.has(name)) {
      // Se está levantando (o termina otro video) para salir caminando: no avanza todavía.
      // Por si algo se traba, a los 3 s camina igual.
      if (!MOVING_CLIPS.has(this.want)) {
        this.waitingSince = 0;
        return null;
      }
      const now = performance.now();
      if (!this.waitingSince) this.waitingSince = now;
      return now - this.waitingSince < 3000 ? 0 : null;
    }
    this.waitingSince = 0;
    if (v.ended) return 0;
    const px = this.pack.masks?.[name].ground?.[this.frameOf(name)] ?? this.pack.clips[name].groundSpeed;
    return px === null ? null : ((px * v.playbackRate * DOG_LENGTH_UNITS) / this.pack.lengthPx) * this.pack.clips[name].zoom;
  }

  /** ¿Está frenando al caminar? 'done' = ya se detuvo. */
  stopState(): 'no' | 'braking' | 'done' {
    if (!this.stopping) return 'no';
    return this.current === 'frenar' && this.videos.get('frenar')!.ended ? 'done' : 'braking';
  }

  /** ¿Está en medio de un giro o de pararse, o todavía mira para otro lado? */
  busy(facing: 1 | -1): boolean {
    return this.visible && !!this.shownFacing && (this.queue.length > 0 || this.shownFacing !== facing);
  }

  /** Cuánto avanza todavía si empieza a frenar desde el cuadro `from` (unidades del dibujo). */
  private stopDistance(from: number): number {
    const g = this.pack.masks?.frenar.ground ?? [];
    let px = 0;
    for (let i = from; i < g.length; i++) px += g[i];
    return ((px / this.pack.clips.frenar.fps) * DOG_LENGTH_UNITS) / this.pack.lengthPx;
  }

  /** Dónde lo sostiene la mano en el video de colgar: lo alto de la cabeza (promedio de los cuadros). */
  private handPoint(): { x: number; y: number } {
    const m = this.pack.masks?.colgando;
    if (!m || !m.head.length) return { x: this.pack.clips.colgando.anchorX, y: 6 };
    let sx = 0, sy = 0;
    for (const [hx, hy] of m.head) {
      sx += hx;
      sy += hy;
    }
    return { x: sx / m.head.length, y: sy / m.head.length + 6 };
  }

  /** Distancia de la mano a las patas cuando cuelga, en unidades del dibujo (para que al soltarlo caiga desde ahí). */
  hangHeight(): number {
    const c = this.pack.clips.colgando;
    return (((c.anchorY - this.handPoint().y) * DOG_LENGTH_UNITS) / this.pack.lengthPx) * c.zoom;
  }

  /** Velocidad del suelo en los videos con cinta, en unidades del dibujo por segundo (o null si no se midió). */
  groundSpeeds(): { walk: number | null; run: number | null; sniff: number | null } {
    const toUnits = (px: number | null | undefined): number | null => (px ? (px * DOG_LENGTH_UNITS) / this.pack.lengthPx : null);
    const c = this.pack.clips;
    return { walk: toUnits(c.caminar.groundSpeed), run: toUnits(c.correr.groundSpeed), sniff: toUnits(c.olfatear.groundSpeed) };
  }

  private target(view: VideoView): ClipName {
    const base = this.baseTarget(view);
    if (!view.looking) {
      this.looked = null;
      return base;
    }
    const look: Partial<Record<ClipName, ClipName>> = { quieto: 'mirar', feliz: 'mirar', sentado: 'mirarSentado', echado: 'mirarEchado', frente: 'ladear' };
    const clip = look[base];
    if (!clip) return base;
    if (this.current === clip && this.videos.get(clip)!.ended) this.looked = clip;
    return this.looked === clip ? base : clip;
  }

  private baseTarget(view: VideoView): ClipName {
    if (view.state === 'land' && view.landFront) return 'frente';
    // Un premio se agarra de un bocado; el plato se come con calma.
    if (view.sipping) return 'ladrar';
    if (view.state === 'eat') return view.stateDur > 3 ? 'comer' : 'atrapar';
    // Sin avanzar (llegó a la pelota, el láser está quieto…), nada de patas andando en el lugar.
    if (NOSE_DOWN.includes(view.state)) return view.moving ? 'olfatear' : 'atrapar';
    if (WALK.includes(view.state)) return view.moving ? 'caminar' : 'quieto';
    // Detenido en medio del juego (el láser se quedó quieto): contento, esperando.
    if (RUN.includes(view.state)) return view.moving ? 'correr' : 'feliz';
    if (view.posture === 'sleep') return 'dormir';
    if (view.posture === 'lie') return 'echado';
    if (view.posture === 'sit') return view.faceUser ? 'frente' : 'sentado';
    if (view.state === 'yawn') return 'bostezar';
    if (view.state === 'stretch' || view.state === 'bow') return 'estirarse';
    if (view.state === 'shake') return 'sacudirse';
    if (view.state === 'happy' || view.state === 'land') return 'feliz';
    if (view.state === 'bark') return 'ladrar';
    return 'quieto';
  }

  private poseOf(clip: ClipName): Pose {
    if (clip === 'frente' || clip === 'ladear') return 'front';
    if (clip === 'mirarSentado') return 'sit';
    if (clip === 'mirarEchado') return 'lie';
    if (clip === 'sentado' || clip === 'sentarse') return 'sit';
    if (clip === 'echado' || clip === 'dormir') return 'lie';
    return 'stand';
  }

  /**
   * Cambia de video. Entra por el cuadro que mejor calza con la pose que se ve
   * (o por `from`), y mientras carga o busca ese cuadro sigue el anterior.
   */
  private play(name: ClipName, rate = 1, from?: number): boolean {
    if (this.current === name && from === undefined) {
      this.pending = null;
      return true;
    }
    const next = this.videos.get(name)!;
    const clip = this.pack.clips[name];
    const now = performance.now();
    if (this.pending?.name !== name) {
      this.load(name);
      const link = this.current ? this.pack.links?.enter[`${this.current}>${name}`] : undefined;
      let frame = this.current ? this.frameOf(this.current) + 2 : 0;
      let at = link ? Math.min(link.f.length - 1, Math.floor(frame / this.pack.links!.step)) : 0;
      let wait = 0;
      if (link && !this.hurry && this.pack.clips[this.current!].loop) {
        // Sin apuro: si en el próximo medio segundo pasa por una pose bastante más parecida, espera a esa.
        for (let k = at + 1; k <= Math.min(link.f.length - 1, at + 4); k++) {
          if (Number(link.d[k]) <= Number(link.d[at]) - 2) {
            wait = ((k * this.pack.links!.step - frame) / this.pack.clips[this.current!].fps) * 1000;
            frame = k * this.pack.links!.step;
            at = k;
          }
        }
      }
      const near = this.current ? this.pack.links?.near?.[this.current] : undefined;
      const rep = near ? this.pack.links!.flows?.[`${this.current}>${name}`]?.to[near[Math.min(near.length - 1, frame)]] : undefined;
      this.pending = { name, rate, since: now, from: from ?? rep ?? link?.f[at] ?? 0, diff: link ? Number(link.d[at]) : 4, sought: false, after: now + wait };
    }
    const p = this.pending;
    // Un cambio a la vez: primero llega a la pose anterior.
    if (this.fading && now - this.fading.since < this.fading.ms) return false;
    if (!p.sought && next.readyState >= 1) {
      p.sought = true;
      const t = p.from > 0 ? (p.from + 0.5) / clip.fps : 0;
      if (Math.abs(next.currentTime - t) > 0.001) {
        this.fresh.delete(name);
        next.requestVideoFrameCallback(() => this.fresh.add(name));
        next.currentTime = t;
      } else if (next.readyState >= 2) {
        this.fresh.add(name);
      }
    }
    // Listo de verdad: con el cuadro pedido ya pintado (algunos equipos avisan antes de tiempo).
    const ready = p.sought && next.readyState >= 2 && !next.seeking && (this.fresh.has(name) || now - p.since > 250);
    if (this.current && ((!ready && now - p.since < LOAD_WAIT_MS) || (now < p.after && !this.hurry))) return false;
    this.pending = null;

    this.dropFading();
    const prev = this.current;
    this.rate = rate;
    next.playbackRate = rate;
    if (prev && prev !== name) {
      // La malla se busca al ubicar el video nuevo: depende de para dónde mira cada uno.
      this.fading = { name: prev, flip: this.place.flip, since: now, ms: FADE_MS, diff: p.diff, at: p.from, flow: undefined };
    }
    this.current = name;
    this.stepEnded = false;
    if (this.visible) void next.play().catch(() => {});
    return true;
  }

  /** La malla para ir del cuadro que se ve de `from` al cuadro `at` de `to` (o null si no hay). */
  private flowFor(from: ClipName, to: ClipName, at: number, mirror: boolean): Uint8Array | null {
    if (!this.pack.links?.flows || !this.pack.flows) return null;
    const mid = this.pack.turnFront;
    const a = from === 'girar' && this.frameOf('girar') <= mid + 4 ? 'girar@medio' : from;
    const b = to === 'girar' && at > mid ? 'girar@medio' : to;
    // El giro empieza siempre al revés; en los demás casos, "~" es la malla para el que sale espejado.
    const entry = this.pack.links.flows[`${a}>${b}${mirror && b !== 'girar' ? '~' : ''}`];
    if (!entry) return null;
    const rep = a === 'girar@medio' ? 0 : this.pack.links.near[from][this.frameOf(from)];
    if (rep >= entry.to.length) return null;
    const [gw, gh] = this.pack.links.grid;
    const size = gw * gh * 4;
    const start = (entry.at + rep) * size;
    return this.pack.flows.subarray(start, start + size);
  }

  private dropFading(): void {
    if (!this.fading) return;
    if (this.fading.name !== this.current) this.videos.get(this.fading.name)?.pause();
    this.fading = null;
  }

  private onEnded(name: ClipName): void {
    if (this.stepOn && this.queue[0]?.clip === name) this.stepEnded = true;
  }

  private clearQueue(): void {
    this.queue = [];
    this.stepOn = false;
    this.stepEnded = false;
    this.stopping = false;
  }

  /** Avanza la cola de transiciones. Devuelve true mientras haya una en curso. */
  private runQueue(): boolean {
    for (;;) {
      const step = this.queue[0];
      if (!step) return false;
      if (step.soft && this.want !== step.soft) {
        this.clearQueue();
        return false;
      }
      if (!this.stepOn) {
        const same = this.current === step.clip;
        if (!this.play(step.clip, step.rate, same ? step.from ?? 0 : step.from)) return true;
        this.stepOn = true;
        this.stepAt = performance.now();
      }
      const over = this.stepEnded || (step.hold !== undefined && performance.now() - this.stepAt >= step.hold) || (step.to !== undefined && this.frameOf(step.clip) >= step.to);
      if (!over) return true;
      // Si terminó a mitad de un video (el giro, justo de frente), ahí se queda hasta el siguiente.
      if (!this.stepEnded) this.videos.get(step.clip)!.pause();
      this.shownPose = step.pose;
      if (step.facing) this.shownFacing = step.facing;
      this.queue.shift();
      this.stepOn = false;
      this.stepEnded = false;
      if (step.clip === 'frenar') this.stopping = false;
    }
  }

  /** Entre dos giros seguidos, un instante de pie: el mismo video no puede verse de dos lados a la vez. */
  private pause(): Step[] {
    return this.current === 'girar' ? [{ clip: 'quieto', rate: 1, hold: 90, pose: 'stand' }] : [];
  }

  /** Qué transiciones filmadas hacen falta para pasar de lo que se ve a lo que toca. */
  private plan(want: ClipName, view: VideoView, now: number): Step[] {
    const wantPose = this.poseOf(want);
    const pose = this.shownPose;
    const rate = TRANSITION_RATE;

    // Darse vuelta, con el giro filmado. (Se espera un instante, por si solo dudó.)
    if (view.facing !== this.shownFacing) {
      if (!this.turnSince) this.turnSince = now;
      const playing = RUN.includes(view.state) || view.state === 'spin';
      if (pose === 'stand' && !FRONT_CLIPS.has(want)) {
        if (!playing && !view.moving && now - this.turnSince < 70) return [];
        this.turnSince = 0;
        return [...this.pause(), { clip: 'girar', rate: playing ? FAST_TURN_RATE : TURN_RATE, from: 0, pose: 'stand', facing: view.facing }];
      }
      // Sentado o echado no se da vuelta (nadie gira sin pararse): se para y después gira.
      // De frente no se nota.
      if (pose === 'front' || wantPose === 'front') this.shownFacing = view.facing;
    }
    this.turnSince = 0;

    if (pose !== wantPose) {
      if (wantPose === 'stand' && pose === 'lie') return [{ clip: 'pararse', rate, pose: 'stand' }];
      if (wantPose === 'stand' && pose === 'sit') return [{ clip: 'levantarse', rate, pose: 'stand' }];
      // Estaba de frente (sentado mirándote o recién caído): gira hacia su lado al pararse.
      if (wantPose === 'stand' && pose === 'front' && this.current === 'frente') {
        return [{ clip: 'girar', rate: TURN_RATE, from: this.pack.turnFront + 1, pose: 'stand' }];
      }
      const toSide: Step = { clip: 'girar', rate: TURN_RATE, from: this.pack.turnFront + 1, pose: 'stand' };
      if (wantPose === 'lie') return [...(pose === 'front' ? [toSide] : []), { clip: 'echarse', rate: LIE_RATE, pose: 'lie' }];
      if (wantPose === 'sit' && pose === 'front') return [toSide, { clip: 'sentarse', rate, pose: 'sit' }];
      if (wantPose === 'sit' && pose === 'lie') {
        // Se incorpora solo hasta quedar sentado: el mismo punto por el que se echa desde sentado.
        const sat = this.pack.links?.enter['sentado>echarse']?.f[0] ?? 35;
        return [{ clip: 'pararse', rate, to: this.pack.clips.pararse.frames - 1 - sat, pose: 'sit' }];
      }
      if (wantPose === 'sit' && pose === 'stand') return [{ clip: 'sentarse', rate, pose: 'sit' }];
      if (wantPose === 'front') {
        // Para quedar de frente: medio giro hacia ti (parándose antes si hace falta).
        const half: Step = { clip: 'girar', rate: TURN_RATE, from: 0, to: this.pack.turnFront, mirror: true, pose: 'front' };
        const up: Step[] = pose === 'lie' ? [{ clip: 'pararse', rate, pose: 'stand' }] : pose === 'sit' ? [{ clip: 'levantarse', rate, pose: 'stand' }] : this.pause();
        return [...up, half];
      }
    }

    // El bostezo está filmado de frente: gira hacia ti, bosteza y vuelve a su lado.
    if (want === 'bostezar' && this.current !== 'bostezar') {
      return [
        ...this.pause(),
        { clip: 'girar', rate: TURN_RATE, from: 0, to: this.pack.turnFront, mirror: true, pose: 'stand' },
        { clip: 'bostezar', rate: 1.1, from: 0, pose: 'stand' },
        { clip: 'girar', rate: TURN_RATE, from: this.pack.turnFront + 1, pose: 'stand' },
      ];
    }

    if (want === 'caminar') {
      if (this.current && STANDING.has(this.current)) {
        return [{ clip: 'arrancar', rate: 1, pose: 'stand', soft: 'caminar' }];
      }
      // Cerca de su destino: frena con el video, entrando en la misma parte del paso.
      if (this.current === 'caminar' && view.remaining !== null && this.pack.links && this.pack.masks) {
        const options = this.pack.links.stops[this.frameOf('caminar')]?.map((f) => ({ f, d: this.stopDistance(f) })) ?? [];
        if (options.length && view.remaining <= Math.max(...options.map((o) => o.d))) {
          const left = view.remaining;
          const best = options.reduce((a, b) => (Math.abs(b.d - left) < Math.abs(a.d - left) ? b : a));
          this.stopping = true;
          return [{ clip: 'frenar', rate: 1, from: best.f, pose: 'stand', soft: 'caminar' }];
        }
      }
    }
    return [];
  }

  /** Coloca el video: `x, y` es el punto de apoyo en la ventana; `scale` el tamaño del perro. */
  update(view: VideoView, x: number, y: number, scale: number): void {
    const now = performance.now();
    if (this.current) this.lastUsed.set(this.current, now);
    this.sweep(now);
    const want = this.target(view);
    this.want = want;
    if (!this.shownFacing) this.shownFacing = view.facing;
    const dragging = view.state === 'drag' || view.state === 'fall';
    this.hurry = dragging || view.moving || RUN.includes(view.state) || NOSE_DOWN.includes(view.state) || view.state === 'eat' || view.state === 'spin';
    if (this.fading && now - this.fading.since >= this.fading.ms) this.dropFading();

    if (dragging || (view.state === 'land' && view.landFront)) {
      // Levantado en alto: cuelga del pellejo, de frente. Recién agarrado (aún cerca del
      // suelo) o soltado de lado: el video de estar de pie, inclinado.
      // Al levantarlo de lado, gira hacia ti (rápido) y queda colgando de frente.
      const side = this.shownPose !== 'front' && this.current !== 'colgando';
      if (view.hanging && view.state === 'drag' && side && this.current !== 'girar') {
        this.clearQueue();
        this.queue = [{ clip: 'girar', rate: 4, from: 0, to: this.pack.turnFront, mirror: true, pose: 'front' }];
        this.load('colgando');
      }
      const lifting = view.hanging && view.state === 'drag' && this.queue[0]?.clip === 'girar' && this.runQueue();
      if (!lifting) this.clearQueue();
      this.shownFacing = view.facing;
      // Colgando ya está de frente: al caer pasa directo a sentado de frente.
      const front = view.hanging || view.landFront;
      if (!lifting) {
        this.shownPose = front ? 'front' : 'stand';
        this.play(view.landFront ? 'frente' : front ? 'colgando' : 'quieto');
      }
    } else {
      // Si está bostezando y de pronto hay que correr, no espera a terminar.
      if (this.queue.length > 1 && RUN.includes(view.state)) this.clearQueue();
      if (!this.runQueue()) {
        this.queue = this.plan(want, view, now);
        // Se van cargando todos los que vienen: sin esperas entre un paso y otro.
        for (const q of this.queue) this.load(q.clip);
        if (!this.queue.length || !this.runQueue()) {
          // La reverencia antes de jugar es el comienzo del estiramiento, más rápido.
          const bite = this.pack.clips.atrapar.frames / this.pack.clips.atrapar.fps;
          const rate = want === 'atrapar' ? bite / Math.max(0.7, view.stateDur) : view.state === 'bow' ? 1.8 : RATE[want] ?? 1;
          // La partida termina justo donde empieza la repetición de caminar.
          const from = this.current === 'arrancar' && want === 'caminar' ? 0 : undefined;
          if (this.play(want, rate, from)) this.shownPose = this.poseOf(want);
        }
      }
    }

    const name = this.current ?? 'quieto';
    const step = this.stepOn && this.queue[0]?.clip === name ? this.queue[0] : null;
    // El giro está filmado terminando hacia la derecha: hacia la izquierda va espejado.
    const face = (step?.facing ?? (this.shownFacing || 1)) * (step?.mirror ? -1 : 1);
    const flip = face === -1 && !FRONT_CLIPS.has(name);
    this.place = this.where(name, flip, view, x, y, scale);
    const f = this.fading;
    if (f && f.flow === undefined) {
      f.flow = this.flowFor(f.name, name, f.at, f.flip !== flip);
      if (f.flow) f.ms = MORPH_MIN_MS + f.diff * MORPH_PER_DIFF_MS;
    }
    // Sostiene la mirada mientras el mouse siga encima.
    const gaze = LOOKS[name];
    // Mientras llega a la primera pose, el video nuevo casi espera: si se adelanta, no calza.
    const arriving = this.fading !== null && !MOVING_CLIPS.has(name);
    if (arriving) this.videos.get(name)!.playbackRate = this.rate * 0.3;
    else if (!gaze) this.videos.get(name)!.playbackRate = this.rate;
    // Bebe con calma: el video entero dura lo que se demora.
    if (view.sipping && name === 'ladrar' && !arriving) this.videos.get(name)!.playbackRate = 0.66;
    const down = view.working && name === 'frente' ? WORK_GAZE[this.species] : undefined;
    if (down && !arriving) {
      const f = this.frameOf(name);
      this.videos.get(name)!.playbackRate = f >= down[0] && f <= down[1] ? 0.4 : 1.5;
    }
    if (gaze && !arriving) {
      const f = this.frameOf(name);
      this.videos.get(name)!.playbackRate = view.hovering && f >= gaze[0] && f <= gaze[1] ? HOLD_RATE : 1.1;
    }
  }

  private where(name: ClipName, flip: boolean, view: VideoView, x: number, y: number, scale: number): typeof this.place {
    const clip = this.pack.clips[name];
    const k = ((DOG_LENGTH_UNITS * scale) / this.pack.lengthPx) * clip.zoom;
    let left = flip ? x + clip.anchorX * k : x - clip.anchorX * k;
    let top = y - clip.anchorY * k * view.squash;
    const px = x + view.pivotX, py = y + view.pivotY;
    let tilt = view.tilt;
    if (view.state === 'drag' && view.hanging && (name === 'colgando' || name === 'girar')) {
      // Cuelga de tu cursor por el pellejo (lo alto de la cabeza), con un leve vaivén.
      // Desde donde lo agarraste pasa a quedar bajo tu mano en un instante, sin saltar; y si
      // está cerca del suelo, las patas quedan apoyadas (no se hunde).
      const now = performance.now();
      if (now - this.hangAt > 200) this.hang = 0;
      this.hang = Math.min(1, this.hang + Math.min(50, now - this.hangAt) / 170);
      this.hangAt = now;
      const t = this.hang * this.hang * (3 - 2 * this.hang);
      const head = name === 'girar' ? this.pack.masks?.girar.head[this.frameOf('girar')] : null;
      const hand = head ? { x: head[0], y: head[1] + 6 } : this.handPoint();
      left += (px + (flip ? hand.x : -hand.x) * k - left) * t;
      top += (Math.min(py - hand.y * k, y + view.floor - clip.anchorY * k) - top) * t;
      tilt = view.sway * t;
    }
    return { left, top, k, flip, squash: view.squash, tilt, px, py };
  }

  private side(name: ClipName): MorphSide {
    const c = this.pack.clips[name];
    return { video: this.videos.get(name)!, x: -c.anchorX * c.zoom, y: -c.anchorY * c.zoom, w: c.width * c.zoom, h: c.height * c.zoom };
  }

  /** ¿Hay un cuadro listo para dibujar? Si no, se deja en pantalla el anterior. */
  get drawable(): boolean {
    return !!this.current && this.videos.get(this.current)!.readyState >= 2;
  }

  /**
   * Dibuja al perro. `ctx` tiene el origen en su punto de apoyo (`ox`, `oy` en la ventana).
   * Todo sale de un solo lienzo: nunca hay un instante sin perro ni dos a medias.
   */
  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, desk: Desk | null = null): void {
    const name = this.current;
    if (!name) return;
    const p = this.place;
    const clip = this.pack.clips[name];
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (this.filter) ctx.filter = this.filter;
    ctx.translate(p.px - ox, p.py - oy);
    ctx.rotate(p.tilt);
    ctx.translate(p.left - p.px, p.top - p.py);
    ctx.scale(p.flip ? -p.k : p.k, p.k * p.squash);
    const f = this.fading;
    if (f && this.videos.get(f.name)!.readyState >= 2) {
      const t = this.fadeT(f);
      const from = this.side(f.name), to = this.side(name);
      const mirror = f.flip !== p.flip;
      // El lienzo común está a tamaño normal: el del clip ya incluye su corrección (zoom).
      ctx.scale(1 / clip.zoom, 1 / clip.zoom);
      ctx.translate(clip.anchorX * clip.zoom, clip.anchorY * clip.zoom);
      const morpher = f.flow && this.pack.links ? Morpher.get() : null;
      if (morpher && morpher.draw(from, to, f.flow!, this.pack.links!.grid[0], this.pack.links!.grid[1], this.pack.links!.unit, t, mirror)) {
        ctx.drawImage(morpher.canvas, STAGE.x, STAGE.y);
      } else {
        this.blend(ctx, from, to, t, mirror);
      }
    } else {
      const warp = desk && desk.show > 0 && this.atFront ? this.warp(desk, false) : null;
      ctx.drawImage(warp ?? this.videos.get(name)!, 0, 0, clip.width, clip.height);
    }
    ctx.restore();
  }

  // --------------------------------------------------- frente al teclado

  /** Ya está sentado de frente, quieto: se puede poner el teclado. */
  get atFront(): boolean {
    return this.current === 'frente' && !this.fading && !this.queue.length;
  }

  /** De frente (o ladeando la cabeza): se puede asomar. */
  get facesFront(): boolean {
    return (this.current === 'frente' || this.current === 'ladear') && !this.fading && !this.queue.length;
  }

  /** Ya está echado y quieto: se le puede poner la manta. */
  get settled(): boolean {
    return !this.queue.length && (this.current === 'echado' || this.current === 'dormir' || this.current === 'mirarEchado');
  }

  /** Hacia dónde mira en pantalla. */
  get heading(): 1 | -1 {
    return this.place.flip ? -1 : 1;
  }

  get deskPlan(): DeskPlan {
    return PHOTO_DESK[this.species];
  }

  /** Píxeles de la ventana por cada píxel del video de frente. */
  deskScale(scale: number): number {
    return ((DOG_LENGTH_UNITS * scale) / this.pack.lengthPx) * this.pack.clips.frente.zoom;
  }

  private warp(desk: Desk, only: boolean, fresh = !only): HTMLCanvasElement | null {
    const c = this.pack.clips.frente;
    const plan = this.deskPlan;
    const w = PawWarp.get();
    const ok = w?.draw(this.videos.get('frente')!, c.width, c.height, c.anchorX, c.anchorY, plan, [desk.pawOffset(0, plan), desk.pawOffset(1, plan)], desk.bob, only, fresh);
    return ok ? w!.canvas : null;
  }

  /** Las patas, por encima del teclado (o del celular: ahí el cuerpo se dibujó directo del video). `ctx`: origen en el punto de apoyo, a escala del video. */
  drawPaws(ctx: CanvasRenderingContext2D, desk: Desk, fresh = false): void {
    if (!this.atFront) return;
    const c = this.pack.clips.frente;
    const img = this.warp(desk, true, fresh);
    ctx.save();
    if (this.filter) ctx.filter = this.filter;
    if (img) ctx.drawImage(img, -c.anchorX, -c.anchorY, c.width, c.height);
    else {
      // Sin WebGL: el pedazo de video de cada pata, que sube y baja entero.
      const video = this.videos.get('frente')!;
      this.deskPlan.paws.forEach((p, i) => {
        const [, dy] = desk.pawOffset(i as 0 | 1, this.deskPlan);
        const top = this.deskPlan.back - 4, w = p.right - p.left, h = -top + 8;
        ctx.drawImage(video, c.anchorX + p.left, c.anchorY + top, w, h, p.left, top + Math.min(0, dy) * 0.6, w, h);
      });
    }
    ctx.restore();
  }

  private static mixer: HTMLCanvasElement | null = null;

  /** Fundido exacto: donde está en las dos imágenes, el perro queda siempre opaco. */
  private blend(ctx: CanvasRenderingContext2D, from: MorphSide, to: MorphSide, t: number, mirror: boolean): void {
    const c = (DogVideo.mixer ??= Object.assign(document.createElement('canvas'), { width: STAGE.w, height: STAGE.h }));
    const m = c.getContext('2d')!;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.clearRect(0, 0, STAGE.w, STAGE.h);
    m.translate(-STAGE.x, -STAGE.y);
    m.globalCompositeOperation = 'lighter';
    m.globalAlpha = t;
    m.drawImage(to.video, to.x, to.y, to.w, to.h);
    m.globalAlpha = 1 - t;
    if (mirror) m.scale(-1, 1);
    m.drawImage(from.video, from.x, from.y, from.w, from.h);
    m.globalAlpha = 1;
    m.globalCompositeOperation = 'source-over';
    ctx.drawImage(c, STAGE.x, STAGE.y);
  }
}
