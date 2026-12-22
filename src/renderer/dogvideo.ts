/**
 * Estilo "Realista": el perro es un video de un perro de verdad (con fondo
 * transparente), uno por cada movimiento. Este módulo elige qué video mostrar
 * según lo que esté haciendo el perro, encadena las transiciones (sentarse,
 * levantarse) y lo ubica en pantalla.
 *
 * Los videos salen de scripts/clips/process.py (ver media/clips/LEEME.md).
 */
import manifest from '../../assets/dog/manifest.json';
import type { DogState } from './dog/dog';

type ClipName = keyof typeof manifest.clips;
type Clip = (typeof manifest.clips)[ClipName];

import type { Mask, MaskTable, Transitions } from './masks';

/**
 * Las siluetas pesan más de 1 MB y solo cambian cuando cambian los videos, así
 * que viven en su propio archivo y se cargan aparte (sin frenar el arranque).
 * Mientras llegan, el perro se toca por su rectángulo.
 */
let MASKS: MaskTable | null = null;
/** Por qué cuadro entrar a cada video para que la pose calce (scripts/clips/transitions.py). */
let LINKS: Transitions | null = null;
let masksLoading: Promise<void> | null = null;
function loadMasks(): void {
  masksLoading ??= import('./masks').then((m) => {
    MASKS = m.MASKS;
    LINKS = m.TRANSITIONS;
  });
}
const decoded = new Map<string, Uint8Array>();
function bits(m: Mask, name: ClipName, frame: number): Uint8Array {
  const key = `${name}:${frame}`;
  let out = decoded.get(key);
  if (!out) {
    const raw = atob(m.frames[frame]);
    out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    if (decoded.size > 4000) decoded.clear();
    decoded.set(key, out);
  }
  return out;
}

/** Largo del perro (cola a nariz) en unidades del dibujo: así mide lo mismo que en los otros estilos. */
const DOG_LENGTH_UNITS = 175;
/** Las transiciones se aceleran: en el video original duran más de lo que conviene en pantalla. */
const TRANSITION_RATE = 1.7;
/** Echarse es más pausado que sentarse. */
const LIE_RATE = 1.45;
/** Media vuelta: tranquilo o en pleno juego. */
const TURN_RATE = 1.9;
const FAST_TURN_RATE = 3;
/** Cuadro de "girar" en que está justo de frente. */
const TURN_FRONT = Math.floor(manifest.clips.girar.frames / 2);

export interface VideoView {
  state: DogState;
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

/** Fundido entre videos: corto si las poses calzan, más largo si no. */
const FADE_MIN_MS = 60;
const FADE_PER_DIFF_MS = 15;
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
  private fading: { name: ClipName; flip: boolean; until: number } | null = null;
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
  private pending: { name: ClipName; rate: number; since: number; from: number; diff: number; sought: boolean } | null = null;
  private lastSweep = 0;

  constructor(parent: HTMLElement, before: Element | null, private readonly base: string) {
    loadMasks();
    for (const name of Object.keys(manifest.clips) as ClipName[]) {
      const clip = manifest.clips[name];
      const v = document.createElement('video');
      v.className = 'dog-video';
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.loop = clip.loop;
      v.style.width = `${clip.width}px`;
      v.style.height = `${clip.height}px`;
      v.style.visibility = 'hidden';
      v.addEventListener('ended', () => this.onEnded(name));
      parent.insertBefore(v, before);
      this.videos.set(name, v);
    }
    for (const name of ALWAYS_LOADED) this.load(name);
  }

  private load(name: ClipName): void {
    if (this.loaded.has(name)) return;
    const clip = manifest.clips[name];
    const v = this.videos.get(name)!;
    v.poster = `${this.base}${clip.poster}`;
    v.src = `${this.base}${clip.file}`;
    this.loaded.add(name);
  }

  private unload(name: ClipName): void {
    const v = this.videos.get(name);
    if (!v || !this.loaded.has(name)) return;
    v.pause();
    v.removeAttribute('src');
    v.removeAttribute('poster');
    v.load();
    this.loaded.delete(name);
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

  /** Filtro de color (el amigo usa el mismo video con otro pelaje). */
  setFilter(filter: string): void {
    for (const v of this.videos.values()) v.style.filter = filter;
  }

  /** Saca los videos de la página (cuando se va el amigo). */
  destroy(): void {
    for (const v of this.videos.values()) {
      v.pause();
      v.removeAttribute('src');
      v.load();
      v.remove();
    }
    this.videos.clear();
    this.current = null;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    for (const [name, v] of this.videos) {
      v.style.display = on ? '' : 'none';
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
    const clip = manifest.clips[name];
    const n = MASKS?.[name].frames.length ?? clip.frames;
    return Math.min(n - 1, Math.max(0, Math.floor(v.currentTime * manifest.clips[name].fps))) % n;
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
    const m = MASKS?.[name];
    if (!m) {
      const clip = manifest.clips[name];
      return u >= -pad && u <= clip.width + pad && w >= -pad && w <= clip.height + pad;
    }
    const data = bits(m, name, this.frameOf(name));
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
    const m = name && MASKS?.[name];
    if (!name || !m) return null;
    const f = this.frameOf(name);
    const [hx, hy] = m.head[f];
    const [nx, ny] = LINKS?.mouth[name]?.[f] ?? m.nose[f];
    return { head: this.toScreen(hx, hy), nose: this.toScreen(nx, ny) };
  }

  /** Patas apoyadas en pantalla, en el cuadro actual (para pruebas). */
  feetOnScreen(): number[] {
    const name = this.current;
    const f = name ? MASKS?.[name].feet?.[this.frameOf(name)] : null;
    return f ? f.map(([x]) => this.toScreen(x, manifest.clips[name!].anchorY).x) : [];
  }

  currentFrame(): string {
    return this.current ? `${this.current}:${this.frameOf(this.current)}` : '';
  }

  /** Para la sombra: dónde está el suelo, el ancho del cuerpo y cada pata apoyada, en pantalla. */
  shadow(): { groundY: number; x0: number; x1: number; feet: { x: number; w: number }[] } | null {
    const name = this.current;
    if (!name) return null;
    const m = MASKS?.[name];
    const clip = manifest.clips[name];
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
    const px = MASKS?.[name].ground?.[this.frameOf(name)] ?? manifest.clips[name].groundSpeed;
    return px === null ? null : ((px * v.playbackRate * DOG_LENGTH_UNITS) / manifest.dogLengthPx) * manifest.clips[name].zoom;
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
    const g = MASKS?.frenar.ground ?? [];
    let px = 0;
    for (let i = from; i < g.length; i++) px += g[i];
    return ((px / manifest.clips.frenar.fps) * DOG_LENGTH_UNITS) / manifest.dogLengthPx;
  }

  /** Dónde lo sostiene la mano en el video de colgar: lo alto de la cabeza (promedio de los cuadros). */
  private handPoint(): { x: number; y: number } {
    const m = MASKS?.colgando;
    if (!m || !m.head.length) return { x: manifest.clips.colgando.anchorX, y: 6 };
    let sx = 0, sy = 0;
    for (const [hx, hy] of m.head) {
      sx += hx;
      sy += hy;
    }
    return { x: sx / m.head.length, y: sy / m.head.length + 6 };
  }

  /** Distancia de la mano a las patas cuando cuelga, en unidades del dibujo (para que al soltarlo caiga desde ahí). */
  hangHeight(): number {
    const c = manifest.clips.colgando;
    return (((c.anchorY - this.handPoint().y) * DOG_LENGTH_UNITS) / manifest.dogLengthPx) * c.zoom;
  }

  /** Velocidad del suelo en los videos con cinta, en unidades del dibujo por segundo (o null si no se midió). */
  static groundSpeeds(): { walk: number | null; run: number | null; sniff: number | null } {
    const toUnits = (px: number | null | undefined): number | null => (px ? (px * DOG_LENGTH_UNITS) / manifest.dogLengthPx : null);
    const c = manifest.clips as Record<string, { groundSpeed?: number | null }>;
    return { walk: toUnits(c.caminar?.groundSpeed), run: toUnits(c.correr?.groundSpeed), sniff: toUnits(c.olfatear?.groundSpeed) };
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
    const clip = manifest.clips[name];
    const now = performance.now();
    if (this.pending?.name !== name) {
      this.load(name);
      const link = this.current ? LINKS?.enter[`${this.current}>${name}`] : undefined;
      // Un par de cuadros más adelante: lo que tarda en aparecer.
      const at = link ? Math.min(link.f.length - 1, Math.floor((this.frameOf(this.current!) + 2) / LINKS!.step)) : 0;
      this.pending = { name, rate, since: now, from: from ?? link?.f[at] ?? 0, diff: link ? Number(link.d[at]) : 6, sought: false };
    }
    const p = this.pending;
    // Primero termina el fundido en curso: si se pisan, el perro queda transparente.
    if (this.fading && now < this.fading.until) return false;
    if (!p.sought && next.readyState >= 1) {
      p.sought = true;
      const t = p.from > 0 ? (p.from + 0.5) / clip.fps : 0;
      if (Math.abs(next.currentTime - t) > 0.001) next.currentTime = t;
    }
    const ready = p.sought && next.readyState >= 2 && !next.seeking;
    if (this.current && !ready && now - p.since < LOAD_WAIT_MS) return false;
    this.pending = null;

    this.dropFading();
    const prev = this.current;
    next.playbackRate = rate;
    next.style.visibility = 'visible';
    next.style.zIndex = '1';
    if (prev && prev !== name) {
      // El nuevo aparece encima y el anterior recién se va cuando el nuevo ya va por la
      // mitad: así el perro nunca queda transparente.
      const ms = FADE_MIN_MS + p.diff * FADE_PER_DIFF_MS;
      const old = this.videos.get(prev)!;
      old.style.zIndex = '0';
      next.style.transition = 'none';
      next.style.opacity = '0';
      void next.offsetWidth;
      next.style.transition = `opacity ${ms}ms linear`;
      next.style.opacity = '1';
      old.style.transition = `opacity ${Math.round(ms / 2)}ms linear ${Math.round(ms / 2)}ms`;
      old.style.opacity = '0';
      this.fading = { name: prev, flip: this.place.flip, until: now + ms + 20 };
    } else {
      next.style.transition = 'none';
      next.style.opacity = '1';
    }
    this.current = name;
    this.stepEnded = false;
    if (this.visible) void next.play().catch(() => {});
    return true;
  }

  private dropFading(): void {
    if (!this.fading) return;
    const v = this.videos.get(this.fading.name);
    if (v && this.fading.name !== this.current) {
      v.style.visibility = 'hidden';
      v.pause();
    }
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
      if (pose === 'sit' && wantPose === 'sit') {
        // Sentado: gira pasando por el frente.
        this.turnSince = 0;
        return [{ clip: 'frente', rate: 1, from: 0, to: 9, pose: 'sit', facing: view.facing }];
      }
      // Echado no se da vuelta: se para primero y después gira. De frente no se nota.
      if (pose === 'front' || wantPose === 'front') this.shownFacing = view.facing;
    }
    this.turnSince = 0;

    if (pose !== wantPose) {
      if (wantPose === 'stand' && pose === 'lie') return [{ clip: 'pararse', rate, pose: 'stand' }];
      if (wantPose === 'stand' && pose === 'sit') return [{ clip: 'levantarse', rate, pose: 'stand' }];
      // Estaba de frente (sentado mirándote o recién caído): gira hacia su lado al pararse.
      if (wantPose === 'stand' && pose === 'front' && this.current === 'frente') {
        return [{ clip: 'girar', rate: TURN_RATE, from: TURN_FRONT + 1, pose: 'stand' }];
      }
      if (wantPose === 'lie') return [{ clip: 'echarse', rate: LIE_RATE, pose: 'lie' }];
      if (wantPose === 'sit' && pose === 'lie') {
        // Se incorpora solo hasta quedar sentado: el mismo punto por el que se echa desde sentado.
        const sat = LINKS?.enter['sentado>echarse']?.f[0] ?? 35;
        return [{ clip: 'pararse', rate, to: manifest.clips.pararse.frames - 1 - sat, pose: 'sit' }];
      }
      if ((wantPose === 'sit' || wantPose === 'front') && pose === 'stand') return [{ clip: 'sentarse', rate, pose: 'sit' }];
    }

    // El bostezo está filmado de frente: gira hacia ti, bosteza y vuelve a su lado.
    if (want === 'bostezar' && this.current !== 'bostezar') {
      return [
        ...this.pause(),
        { clip: 'girar', rate: TURN_RATE, from: 0, to: TURN_FRONT, mirror: true, pose: 'stand' },
        { clip: 'bostezar', rate: 1.1, from: 0, pose: 'stand' },
        { clip: 'girar', rate: TURN_RATE, from: TURN_FRONT + 1, pose: 'stand' },
      ];
    }

    if (want === 'caminar') {
      if (this.current && STANDING.has(this.current)) {
        return [{ clip: 'arrancar', rate: 1, pose: 'stand', soft: 'caminar' }];
      }
      // Cerca de su destino: frena con el video, entrando en la misma parte del paso.
      if (this.current === 'caminar' && view.remaining !== null && LINKS && MASKS) {
        const options = LINKS.stops[this.frameOf('caminar')]?.map((f) => ({ f, d: this.stopDistance(f) })) ?? [];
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
    if (this.fading && now >= this.fading.until) this.dropFading();

    if (dragging || (view.state === 'land' && view.landFront)) {
      // Levantado en alto: cuelga del pellejo, de frente. Recién agarrado (aún cerca del
      // suelo) o soltado de lado: el video de estar de pie, inclinado.
      this.clearQueue();
      this.shownFacing = view.facing;
      // Colgando ya está de frente: al caer pasa directo a sentado de frente.
      const front = view.hanging || view.landFront;
      this.shownPose = front ? 'front' : 'stand';
      this.play(view.landFront ? 'frente' : front ? 'colgando' : 'quieto');
    } else {
      // Si está bostezando y de pronto hay que correr, no espera a terminar.
      if (this.queue.length > 1 && RUN.includes(view.state)) this.clearQueue();
      if (!this.runQueue()) {
        this.queue = this.plan(want, view, now);
        if (!this.queue.length || !this.runQueue()) {
          // La reverencia antes de jugar es el comienzo del estiramiento, más rápido.
          const bite = manifest.clips.atrapar.frames / manifest.clips.atrapar.fps;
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
    this.place = this.put(name, flip, view, x, y, scale);
    // Sostiene la mirada mientras el mouse siga encima.
    const gaze = LOOKS[name];
    if (gaze) {
      const f = this.frameOf(name);
      this.videos.get(name)!.playbackRate = view.hovering && f >= gaze[0] && f <= gaze[1] ? HOLD_RATE : 1.1;
    }
    if (this.fading) this.put(this.fading.name, this.fading.flip, view, x, y, scale);
  }

  private put(name: ClipName, flip: boolean, view: VideoView, x: number, y: number, scale: number): typeof this.place {
    const clip: Clip = manifest.clips[name];
    const k = ((DOG_LENGTH_UNITS * scale) / manifest.dogLengthPx) * clip.zoom;
    let left = flip ? x + clip.anchorX * k : x - clip.anchorX * k;
    let top = y - clip.anchorY * k * view.squash;
    const px = x + view.pivotX, py = y + view.pivotY;
    let tilt = view.tilt;
    if (name === 'colgando' && view.state === 'drag') {
      // Cuelga de tu cursor por el pellejo (lo alto de la cabeza), con un leve vaivén.
      // Desde donde lo agarraste pasa a quedar bajo tu mano en un instante, sin saltar; y si
      // está cerca del suelo, las patas quedan apoyadas (no se hunde).
      const now = performance.now();
      if (now - this.hangAt > 200) this.hang = 0;
      this.hang = Math.min(1, this.hang + Math.min(50, now - this.hangAt) / 170);
      this.hangAt = now;
      const t = this.hang * this.hang * (3 - 2 * this.hang);
      const hand = this.handPoint();
      left += (px - hand.x * k - left) * t;
      top += (Math.min(py - hand.y * k, y + view.floor - clip.anchorY * k) - top) * t;
      tilt = view.sway * t;
    }
    this.videos.get(name)!.style.transform =
      `translate(${px}px, ${py}px) rotate(${tilt}rad) translate(${-px}px, ${-py}px) ` +
      `translate(${left}px, ${top}px) scale(${flip ? -k : k}, ${k * view.squash})`;
    return { left, top, k, flip, squash: view.squash, tilt, px, py };
  }
}
