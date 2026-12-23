import type { DogCommand, RestKind } from '../../shared/types';
import type { BallTarget } from '../ball';
import type { Fx } from '../fx';
import type { View3D } from '../dog3d/dog3d';
import type { VideoView } from '../dogvideo';
import { COATS, DACHSHUND, drawDog, drawDogFront, frontHeight, type DrawExtras, type OutfitKind, type Palette } from './draw';
import { LIE, SIT, SLEEP, STAND, approachPose, clonePose, type Pose } from './pose';

export type DogState =
  | 'idle' | 'walk' | 'sniff' | 'run' | 'sit' | 'lie' | 'sleep'
  | 'alert' | 'eat' | 'happy' | 'bark' | 'drag' | 'fall' | 'land'
  | 'fetch' | 'pickup' | 'carry'
  | 'bow' | 'chase' | 'yawn' | 'stretch' | 'shake' | 'spin' | 'search'
  /** Sentado de frente, escribiendo en su teclado. */
  | 'work'
  /** Sentado de frente, mirando su celular. */
  | 'phone'
  /** Sale corriendo por la orilla, se asoma a verte y vuelve. */
  | 'exit' | 'peek' | 'return'
  /** Se acerca a la pantalla a darte un besito. */
  | 'kiss';

type Posture = 'stand' | 'sit' | 'lie' | 'sleep';

/** El "mundo" en píxeles CSS de la ventana. */
export interface World {
  width: number;
  floorY: number;
  cursorX: number;
  cursorY: number;
  cursorKnown: boolean;
}

export interface PetView {
  state: DogState;
  posture: Posture;
  stateT: number;
  stateDur: number;
  facing: 1 | -1;
  gaitPhase: number;
  moving: boolean;
  squash: number;
  rot: number;
  pivotX: number;
  pivotY: number;
  looking: boolean;
  blink: boolean;
  lift: number;
  scale: number;
}

export interface TreatTarget {
  x: number;
  landed: boolean;
  /** Cuánto demora en comérselo (el plato de comida dura más que un premio). */
  eatTime?: number;
  /** Avance mientras come (0 a 1): el plato se va vaciando. */
  progress?(p: number, mouthX: number, mouthY: number): void;
  /** Quién se lo está comiendo. */
  claimedBy?: object | null;
  /** Es agua: salpica gotas, no migas. */
  wet?: boolean;
  /** Cuelga del costado: se para a esa distancia, mirando hacia la orilla, y toma de la punta (`tip`: a qué altura está). */
  sip?: { side: 1 | -1; reach: number; tip: number };
}

export interface DogHooks {
  say(text: string, ms?: number): void;
  /** El premio más cercano que ya está en el suelo y que nadie se está comiendo. */
  nearestTreat(x: number, by: { facing: 1 | -1; scale: number }): TreatTarget | null;
  eatTreat(t: TreatTarget): void;
  ball(): BallTarget | null;
  /** El perro agarra la pelota con la boca (o la mueve mientras la lleva). */
  carryBall(x: number, y: number): void;
  /** La deja caer; `vx` le da un empujoncito hacia ti. */
  dropBall(vx: number): void;
  /** Trajo la pelota de vuelta. */
  played(): void;
  /** Premio escondido que hay que buscar olfateando (o null). */
  hiddenTreat(): TreatTarget | null;
  /** Lo encontró: el premio aparece. */
  revealTreat(t: TreatTarget): void;
  /** Dónde está el punto del puntero láser (o null si está apagado). */
  laser(): { x: number } | null;
  /** Su cama y lo que ocupan sus cosas. */
  nook(): { bed: { x: number; half: number; shown: boolean } | null; taken: { left: number; right: number } | null };
  /** Saca el juguete o el plato y dice dónde está, o null si no tiene. */
  bring(thing: 'toy' | 'bowl'): number | null;
  /** Le dio sed (o llegó al plato vacío y tiene hambre). */
  need(what: 'water' | 'food'): void;
  /** Le dio un empujón a su juguete. */
  nudgeToy(dir: 1 | -1): void;
}

const TAU = Math.PI * 2;
const GRAVITY = 2300;
/** Distancia (en unidades del perro) entre su centro y la punta del hocico con la cabeza abajo. */
const MOUTH_REACH = 86;
/** Punto de la nuca del que cuelga al levantarlo, en unidades del perro. */
const SCRUFF_X = 25;
const SCRUFF_Y = -58;
/** Inclinación máxima (radianes) cuando cuelga del pellejo. */
const HANG_MAX = 0.4;
/** Altura (en unidades del perro) a la que gira para quedar colgando de frente, y a la que vuelve de lado. */
const FRONT_ON = 92;
const FRONT_OFF = 68;

/** Cómo se ven, desde afuera, los estados que son una variante de otro. */
const LOOKS_LIKE: Partial<Record<DogState, DogState>> = { exit: 'run', return: 'run', peek: 'sit', kiss: 'sit', phone: 'sit' };
const smooth = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

const POSTURES: Record<Posture, Pose> = { stand: STAND, sit: SIT, lie: LIE, sleep: SLEEP };

/** Cuánto y qué tan rápido mueve la cola en cada estado: [amplitud, frecuencia]. */
const WAG: Record<DogState, [number, number]> = {
  idle: [0.1, 5], walk: [0.18, 7], sniff: [0.2, 8], run: [0.25, 10], sit: [0.16, 6],
  lie: [0.06, 3], sleep: [0, 2], alert: [0.04, 4], eat: [0.45, 13], happy: [0.6, 17],
  bark: [0.3, 12], drag: [0, 4], fall: [0, 4], land: [0.12, 6],
  fetch: [0.3, 11], pickup: [0.4, 12], carry: [0.5, 13],
  bow: [0.6, 16], chase: [0.45, 14], search: [0.35, 10], yawn: [0.05, 3], stretch: [0.35, 9], shake: [0.2, 8], spin: [0.5, 15], work: [0.2, 6],
  phone: [0.1, 5], exit: [0.3, 11], peek: [0.4, 12], return: [0.5, 13], kiss: [0.6, 15],
};

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** Desplazamiento de una pata según la fase del paso: apoyo (va hacia atrás) y vuelo (avanza levantada). */
function footOffset(phase: number, stride: number, lift: number): [number, number] {
  const ph = ((phase % 1) + 1) % 1;
  if (ph < 0.5) return [stride / 2 - stride * (ph / 0.5), 0];
  const u = (ph - 0.5) / 0.5;
  const e = u * u * (3 - 2 * u);
  return [-stride / 2 + stride * e, -lift * Math.sin(Math.PI * u)];
}

export class Dog {
  x = 0;
  y = 0;
  facing: 1 | -1 = -1;
  scale: number;
  state: DogState = 'idle';

  private stateT = 0;
  private stateDur = 2;
  private posture: Posture = 'stand';
  private pose: Pose = clonePose(STAND);
  private render: Pose = clonePose(STAND);
  private t = 0;

  private vx = 0;
  private vy = 0;
  private faceVis = -1;
  private targetX = 0;
  private gaitPhase = 0;
  private gait = 0;
  private stride = 13;
  private lift = 5;

  private wagAmp = 0.1;
  private wagFreq = 5;
  private wagPhase = 0;
  private blinkIn = 3;
  private blinkT = 0;

  private rot = 0;
  private rotV = 0;
  private rotTarget = 0;
  private squash = 1;
  private squashV = 0;
  private grabDX = 0;
  private grabDY = 0;
  /** 0..1: cuánto cuelga del pellejo (crece al separarlo del suelo). */
  private hang = 0;
  /** true cuando está lo bastante alto como para verse de frente. */
  private frontOn = false;
  /** 0 = de lado, 1 = de frente (pasa por 0,5 como un giro de papel). */
  private front = 0;
  /** Estilo de dibujo: el 3D cambia cómo cuelga y cómo cae de frente. */
  style3d = false;
  /** Estilo realista (video): sin vista de frente y con velocidades que calcen con los videos. */
  photo = false;
  /** En el estilo realista, dónde está de verdad la cabeza y la boca (relativo al punto de apoyo). */
  headHint: { x: number; y: number } | null = null;
  /** Lo llamaron ("Ven aquí"): corre hasta esta x. */
  private comeX: number | null = null;
  mouthHint: { x: number; y: number } | null = null;
  /** Velocidades medidas en los videos (unidades/s), para que las patas no patinen. */
  /** Hasta dónde llega el hocico (el cuy es más corto). */
  reach = MOUTH_REACH;
  /** Otra mascota con su propio dibujo: ella dice dónde están su cabeza y su boca. */
  other = false;
  photoSpeeds: { walk: number | null; run: number | null; sniff: number | null } = { walk: null, run: null, sniff: null };
  /** Velocidad del suelo del cuadro de video que se ve ahora (estilo realista). */
  photoGround: (() => number | null) | null = null;
  /** Mientras sea > 0, el perro está avanzando (para no mostrar patas andando sin moverse). */
  private movingT = 0;
  /** Estilo realista: distancia de la mano a las patas cuando cuelga del pellejo. */
  photoHang: (() => number | null) | null = null;
  /** Estilo realista: ¿el video está frenando el paseo? */
  photoStop: (() => 'no' | 'braking' | 'done') | null = null;
  /** Estilo realista: ¿todavía está girando o parándose? */
  photoBusy: (() => boolean) | null = null;
  private waitT = 0;
  /** Hay que trabajar (estás escribiendo), y si ya está instalado con su teclado. */
  private workWant = false;
  private desk = false;
  /** Va corriendo a su lugar, a trabajar o a mirar el celular. */
  private sitGo: 'work' | 'phone' | null = null;
  /** Estás en una pausa: descansa contigo. */
  private restKind: RestKind | null = null;
  /** Anotaste un vaso: lo celebra apenas pueda (s que le quedan para hacerlo). */
  private cheerT = 0;
  /** De vez en cuando se asoma o da un besito, y cuánto falta para que pueda (s). */
  surprises = false;
  private surpriseIn = rand(240, 480);
  /** Dónde se ve respecto de su lugar: hundido tras la barra, inclinado desde la orilla o cerca de la pantalla. */
  readonly stage = { sink: 0, lean: 0, zoom: 1 };
  /** Cuánto se hunde al asomarse (el cuy es más bajo). */
  peekDip = 50;
  /** Hasta dónde entra al asomarse de lado. */
  peekIn = 0;
  /** Cuánto se acerca a la pantalla para el besito (sin salirse de su lienzo). */
  kissZoom = 1.65;
  /** Por qué orilla salió, y desde dónde se asoma. */
  private exitSide: 1 | -1 = 1;
  private peekFrom: 'bottom' | 'side' = 'bottom';
  /** 0 = escondido, 1 = saliendo, 2 = mirándote, 3 = escondiéndose. */
  private peekStep = 0;
  /** Está fuera de la pantalla (o entrando). */
  private outside = false;
  /** Llegó un aviso mientras no estaba: ladra al volver. */
  private barkBack = false;
  /** Estilo realista: ¿ya se ve de frente? */
  photoFront: (() => boolean) | null = null;
  /** Lo moviste mientras trabajaba: sigue ahí, no vuelve al rincón. */
  private workHere = false;
  /** Estás en una reunión: se queda sentado de frente, con sus audífonos. */
  private callWant = false;
  /** A qué va caminando: a acostarse en su cama o a jugar con su juguete. */
  private errand: 'bed' | 'toy' | 'bowl' | null = null;
  /** Dónde está el juguete o el plato al que va, cuántas vueltas más juega y si se lo pediste (s). */
  private thingX = 0;
  private toyLeft = 0;
  private toyAsk = 0;
  /** Cuánto falta (s) para que le dé sed, se aburra o reclame comida. */
  private readonly needIn = { water: rand(480, 1080), toy: rand(100, 220), food: rand(40, 90) };
  /** Llegó a la cama: cuánto rato echarse, y cuánto dormir después (0 = no duerme). */
  private restPlan: { lie: number; sleep: number } | null = null;
  private onBed = false;
  /** 0..1: cuánto está adentro de la cama. */
  bedIn = 0;
  /** Mientras sea > 0 no se pone a trabajar (respiración, estiramiento). */
  private workHold = 0;
  /** Mientras sea > 0 y esté sentado, te mira de frente (cumpliendo una orden). */
  private faceUserT = 0;
  /** El mouse está encima (lo avisa la ventana). */
  hovering = false;
  private fastT = 0;
  private hoverT = 0;
  private lookT = 0;
  private lookCool = 0;
  /** Giro hacia la cámara cuando está tranquilo (solo 3D): se ve de tres cuartos. */
  private turn = 0;
  /** Lo soltaron estando de frente: cae y aterriza sentado mirando hacia afuera. */
  private frontFall = false;
  private frontSit = 0;
  private frontScruff = 0;
  private frontEars = 0;

  private awayMode = false;
  private focusMode = false;
  private goalTreat: TreatTarget | null = null;
  /** Tomando del bebedero, con la cabeza en alto. */
  private sipping = false;
  private ate = false;
  private fxTimer = 0;
  private lookBehindT = 0;
  /** Último lanzamiento que ya fue a buscar. */
  private fetchedThrow = 0;
  /** 0 = triste, 100 = feliz; 0 = hambriento, 100 = lleno. */
  private joy = 70;
  private food = 80;
  private palette: Palette = DACHSHUND;
  private outfit: OutfitKind = null;
  /** De noche está más dormilón. */
  night = false;
  /** Lo que lleva puesto (lentes, audífonos, adornos): lo dibuja la vista, en las unidades del dibujo. */
  wear: ((ctx: CanvasRenderingContext2D, front: boolean) => void) | null = null;
  /** Velocidad del cursor (px/s, suavizada) para saber si lo estás moviendo como un juguete. */
  private cursorSpeed = 0;
  private lastCX = NaN;
  private lastCY = NaN;
  private playT = 0;
  private slowT = 0;
  private chaseCooldown = 0;
  /** Cansado de jugar: ignora la pelota y el láser hasta que pase este tiempo (s). */
  private tiredT = 0;
  /** Búsqueda del premio escondido: cuánto se pasa de largo en cada vuelta. */
  private searchSpan = 0;
  private searchDir: 1 | -1 = 1;
  private laserWas = false;
  private world: World = { width: 800, floorY: 600, cursorX: 0, cursorY: 0, cursorKnown: false };

  constructor(scale: number, private fx: Fx, private hooks: DogHooks) {
    this.scale = scale;
  }

  // ---------------------------------------------------------------- estado

  /** true si conviene dibujar a pocos cuadros por segundo. */
  /** Cuánto se inclina al colgar del pellejo: en 3D casi vertical cuando ya mira de frente. */
  private hangMax(): number {
    if (this.photo) return 0.9;
    return this.style3d ? HANG_MAX + 0.75 * this.front : HANG_MAX;
  }

  private yawNow(): number {
    const fv = clamp(this.faceVis, -1, 1);
    const side = -Math.acos(fv) - 0.5 * this.turn * (fv >= 0 ? 1 : -1) * (1 - this.front);
    return side + (-Math.PI / 2 - side) * this.front;
  }

  /** Lo que necesita el estilo realista (video) en este cuadro. */
  /** Lo que necesita saber otra mascota para dibujarse. */
  petView(): PetView {
    return {
      state: this.sipping ? 'bark' : LOOKS_LIKE[this.state] ?? this.state,
      posture: this.posture,
      stateT: this.stateT,
      stateDur: this.stateDur,
      facing: this.facing,
      gaitPhase: this.gaitPhase,
      moving: this.movingT > 0,
      squash: this.squash,
      rot: this.rot,
      pivotX: this.grabDX,
      pivotY: this.grabDY,
      looking: this.facesYou || (this.lookT > 0 && ['idle', 'sit', 'lie', 'alert', 'happy'].includes(this.state)),
      blink: this.blinkT > 0,
      lift: Math.max(0, (this.world.floorY - this.y) / this.scale),
      scale: this.scale,
    };
  }

  videoView(): VideoView {
    return {
      state: LOOKS_LIKE[this.state] ?? this.state,
      sipping: this.sipping,
      posture: this.posture,
      facing: this.facing,
      squash: this.squash,
      tilt: this.rot - this.facing * this.hang * this.hangMax(),
      pivotX: this.grabDX,
      pivotY: this.grabDY,
      stateDur: this.stateDur,
      moving: this.movingT > 0,
      hanging: (this.state === 'drag' && this.frontOn) || (this.state === 'fall' && this.frontFall),
      landFront: this.state === 'land' && this.frontFall,
      faceUser: (this.faceUserT > 0 || this.desk || this.facesYou) && this.posture === 'sit',
      working: this.atDesk || this.onPhone,
      sway: this.rot,
      looking: this.lookT > 0 && ['idle', 'sit', 'lie', 'alert', 'happy', 'peek'].includes(this.state),
      hovering: this.hovering,
      floor: this.world.floorY - this.y,
      remaining: this.state === 'walk' ? Math.abs(this.targetX - this.x) / this.scale : null,
    };
  }

  /** Solo la sombra (para el estilo realista, que dibuja al perro con video). */
  drawShadow(ctx: CanvasRenderingContext2D): void {
    const s = this.scale;
    const height = this.world.floorY - this.y;
    const air = clamp(height / (130 * s), 0, 1);
    if (air >= 1) return;
    ctx.save();
    ctx.globalAlpha = 0.2 * (1 - air);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    const sitting = this.posture !== 'stand';
    ctx.ellipse((sitting ? -6 : 0) * s * this.facing, height + 1.5 * s, (sitting ? 52 : 70) * s * (1 - 0.3 * air), 6 * s, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** Lo que necesita el renderizador 3D en este cuadro. */
  view3d(): View3D {
    const s = this.scale;
    const yaw = this.yawNow();
    const px = this.grabDX / (s * this.facing);
    const py = this.grabDY / s;
    // Mientras lo arrastran, el punto agarrado queda bajo el cursor aunque el perro gire.
    const offsetX = this.state === 'drag' ? this.grabDX / s - px * Math.cos(yaw) : 0;
    return {
      pose: this.render,
      breath: Math.sin(this.t * (this.posture === 'sleep' ? 1.7 : 2.8)) * (this.posture === 'sleep' ? 1.6 : 0.8),
      wag: this.wagAmp * Math.sin(this.wagPhase),
      wagLag: this.wagAmp * Math.sin(this.wagPhase - 0.9),
      yaw,
      tilt: this.hang * this.hangMax() - this.rot * this.facing,
      pivotX: px,
      pivotY: py,
      offsetX,
      squash: this.squash,
      lift: (this.world.floorY - this.y) / s,
    };
  }

  get calm(): boolean {
    return this.state === 'idle' || this.state === 'sit' || this.state === 'lie' || this.state === 'sleep';
  }

  get sleeping(): boolean {
    return this.state === 'sleep';
  }

  get dragging(): boolean {
    return this.state === 'drag';
  }

  /** Posición de la cabeza respecto del punto de apoyo, en píxeles. */
  headOffset(): { x: number; y: number } {
    if ((this.photo || this.other) && this.headHint) return this.headHint;
    return { x: this.pose.headX * this.facing * (1 - this.front) * this.scale, y: this.pose.headY * this.scale };
  }

  place(x: number, world: World): void {
    this.world = world;
    this.x = x;
    this.y = world.floorY;
  }

  setScale(scale: number): void {
    this.scale = scale;
  }

  private enter(state: DogState, dur = 0): void {
    this.errand = null;
    // "idle" es la pausa para acomodarse antes de echarse; cualquier otra cosa cancela la siesta.
    if (state !== 'idle' && state !== 'lie') this.restPlan = null;
    // Se distrajo con otra cosa: deja de jugar.
    if (!['idle', 'walk', 'happy'].includes(state)) this.toyLeft = 0;
    // Si lo interrumpen mientras come, el premio queda libre.
    if (this.state === 'eat' && state !== 'eat' && !this.ate && this.goalTreat?.claimedBy === this) this.goalTreat.claimedBy = null;
    this.state = state;
    this.stateT = 0;
    this.stateDur = dur;
    this.fxTimer = 0;
    this.desk = state === 'work' || state === 'phone' || (state === 'happy' && this.desk);
    if (state !== 'run') this.sitGo = null;
    switch (state) {
      case 'phone':
      case 'peek':
      case 'kiss':
      case 'work':
      case 'sit': this.posture = 'sit'; break;
      case 'lie': this.posture = 'lie'; break;
      case 'sleep': this.posture = 'sleep'; break;
      case 'happy':
      case 'bark':
        if (this.posture === 'sleep') this.posture = 'lie';
        break;
      default: this.posture = 'stand';
    }
    if (state === 'walk') { this.stride = 13; this.lift = 5; }
    if (state === 'sniff') { this.stride = 9; this.lift = 3; }
    if (state === 'run' || state === 'fetch' || state === 'exit' || state === 'return') { this.stride = 21; this.lift = 8; }
    if (state === 'carry') { this.stride = 15; this.lift = 6; }
    if (state === 'eat') this.ate = false;
    this.sipping = false;
    if (state === 'search') { this.stride = 9; this.lift = 3; }
  }

  private atBed(): boolean {
    const { bed } = this.hooks.nook();
    return this.onBed && !!bed && Math.abs(this.x - bed.x) < bed.half * 0.3;
  }

  /** Se echa en su cama (o donde esté, si no tiene) y, si `sleep` > 0, se duerme. */
  private rest(lie: number, sleep = 0): void {
    const { bed } = this.hooks.nook();
    if (!bed || this.atBed()) {
      this.enter('lie', lie);
      this.restPlan = sleep > 0 ? { lie, sleep } : null;
      return;
    }
    const [lo, hi] = this.bounds();
    this.targetX = clamp(bed.x, lo, hi);
    this.enter('walk');
    this.errand = 'bed';
    this.restPlan = { lie, sleep };
  }

  /** Va a jugar con su juguete. */
  private goToy(): boolean {
    return this.goThing('toy');
  }

  /** Aparece el juguete (o el plato vacío) y va hasta él. */
  private goThing(thing: 'toy' | 'bowl'): boolean {
    const x = this.hooks.bring(thing);
    if (x === null) return false;
    const side = x >= this.x ? 1 : -1;
    const [lo, hi] = this.bounds();
    this.targetX = clamp(x - side * this.reach * this.scale, lo, hi);
    this.enter('walk');
    this.errand = thing;
    this.thingX = x;
    return true;
  }

  /** Lo que está usando de sus cosas, para que sigan a la vista. */
  get using(): { bed: boolean; toy: boolean; bowl: boolean } {
    return {
      bed: this.errand === 'bed' || this.onBed,
      toy: this.errand === 'toy' || this.toyLeft > 0,
      bowl: this.errand === 'bowl',
    };
  }

  /** Le pediste que juegue con su juguete. */
  askToy(): void {
    this.toyAsk = 15;
  }

  private noticeToyAsk(): boolean {
    if (this.toyAsk <= 0 || this.awayMode) return false;
    this.toyAsk = 0;
    this.startToy();
    return true;
  }

  /** Juega un rato: lo empuja, lo persigue y lo vuelve a empujar. */
  private startToy(): boolean {
    this.needIn.toy = rand(150, 330);
    if (!this.goToy()) return false;
    this.toyLeft = 2 + Math.floor(Math.random() * 2);
    return true;
  }

  /** Le da sed, se aburre o le da hambre: hace algo al respecto. */
  private noticeNeed(): boolean {
    if (this.night || this.focusMode || this.restKind) return false;
    if (this.needIn.water <= 0) {
      this.needIn.water = rand(900, 1800);
      this.hooks.need('water');
      return false;
    }
    if (this.food < 25 && this.needIn.food <= 0) {
      this.needIn.food = rand(500, 900);
      if (this.goThing('bowl')) return true;
    }
    return this.needIn.toy <= 0 && !this.sad && this.startToy();
  }

  /** Ya tomó agua (contigo o porque le dio sed). */
  drank(): void {
    this.needIn.water = rand(900, 1800);
  }

  /** Cuánto está adentro de la cama: sube al entrar y baja al salir. */
  private updateBed(dt: number): void {
    const { bed } = this.hooks.nook();
    const d = bed ? Math.abs(this.x - bed.x) : Infinity;
    // Comiendo al lado de la cama ya no está adentro, aunque la cola alcance a quedar encima.
    if (!bed || this.state === 'drag' || this.state === 'fall' || this.state === 'eat') this.onBed = false;
    else if (this.errand === 'bed') this.onBed = d < bed.half * 1.1;
    else if (this.state === 'land' && bed.shown && d < bed.half * 0.4) this.onBed = true;
    else if (d > bed.half) this.onBed = false;
    const goal = this.onBed && bed ? clamp(1.5 - d / (bed.half * 0.66), 0, 1) : 0;
    this.bedIn += (goal - this.bedIn) * (1 - Math.exp(-(this.state === 'drag' ? 20 : 9) * dt));
    if (this.bedIn < 0.004) this.bedIn = 0;
  }

  /** Llegó adonde iba caminando. */
  private arrive(): void {
    const { bed } = this.hooks.nook();
    const { errand, restPlan: plan } = this;
    if (errand === 'bed' && bed && plan) {
      // Se da vuelta hacia el centro de la pantalla y se acomoda.
      const inward = bed.x < this.world.width / 2 ? 1 : -1;
      const turns = this.facing !== inward;
      this.enter('idle', turns ? 1.5 : 0.5);
      this.facing = inward;
      this.restPlan = plan;
      return;
    }
    if (errand === 'bowl') {
      // Plato vacío: se sienta al lado y te mira.
      this.enter('sit', rand(5, 8));
      this.facing = this.thingX >= this.x ? 1 : -1;
      this.hooks.need('food');
      return;
    }
    if (errand === 'toy') {
      this.facing = this.thingX >= this.x ? 1 : -1;
      this.hooks.nudgeToy(this.facing);
      this.enter('happy', 1.6);
      return;
    }
    this.enter('idle', rand(1.5, 5));
  }

  /** Vuelve a la rutina después de una interrupción (caricia, ladrido). */
  private resume(): void {
    if (this.awayMode) this.enter('lie', 1.2);
    else if (this.desk) this.enter(this.restKind === 'phone' ? 'phone' : 'work');
    else if (this.posture === 'sit') this.enter('sit', rand(4, 9));
    else if (this.posture === 'lie' || this.posture === 'sleep') this.enter('lie', rand(5, 12));
    else this.enter('idle', rand(1, 3));
  }

  private bounds(): [number, number] {
    const m = 70 * this.scale;
    return [m, Math.max(m, this.world.width - m)];
  }

  get sad(): boolean {
    return this.joy < 35;
  }

  setLook(coat: string, outfit: OutfitKind): void {
    this.palette = COATS[coat] ?? DACHSHUND;
    this.outfit = outfit;
  }

  setMood(joy: number, food: number): void {
    this.joy = joy;
    this.food = food;
  }

  /** "Ven aquí": corre hasta quedar junto al cursor. */
  comeTo(x: number): void {
    if (this.state === 'drag' || this.state === 'fall') return;
    const [lo, hi] = this.bounds();
    const side = x >= this.x ? 1 : -1;
    // Se detiene con la cabeza junto al cursor, no encima.
    this.comeX = clamp(x - side * 60 * this.scale, lo, hi);
    this.goalTreat = null;
    this.awayMode = false;
    this.enter('run');
    this.posture = 'stand';
  }

  /** Empieza o termina de trabajar contigo. */
  setWorking(on: boolean): void {
    if (on === this.workWant) return;
    this.workWant = on;
    if (!on) this.workHere = false;
    // Estaba en camino: ya no hace falta.
    if (!on && this.sitGo === 'work') {
      this.comeX = null;
      this.enter('idle', rand(1, 2));
    }
  }

  /** Empieza o termina una reunión. */
  setInCall(on: boolean): void {
    this.callWant = on;
  }

  /** En una reunión, sentado de frente. */
  get inCall(): boolean {
    return this.desk && this.callWant && this.workHold <= 0;
  }

  /** Terminaste de escribir harto: se estira o celebra contigo, y después sigue. */
  celebrateWork(stretch: boolean): void {
    if (!this.atDesk) return;
    this.workHold = stretch ? 3.2 : 2.6;
    this.enter(stretch ? 'stretch' : 'happy', stretch ? 2 : 2.2);
    this.spawnHeart();
  }

  /** Está sentado frente a su teclado (y no lo está guardando). */
  get atDesk(): boolean {
    return this.desk && this.workWant && this.workHold <= 0 && !this.restKind;
  }

  /** Va a su lugar de trabajo: el rincón más cercano, para no tapar tu documento. */
  private noticeWork(): boolean {
    if (!(this.workWant || this.callWant) || (this.restKind && !this.callWant) || this.workHold > 0 || this.stayT > 0 || this.awayMode) return false;
    this.goSit('work');
    return true;
  }

  /** Descansa contigo: a su cama con la manta, a su sofá, o a sentarse con el celular. */
  private noticeRest(): boolean {
    const kind = this.restKind;
    if (!kind || this.callWant || this.workHold > 0 || this.stayT > 0 || this.awayMode) return false;
    if (kind === 'phone') this.goSit('phone');
    else if (this.posture === 'lie' && (this.atBed() || !this.hooks.nook().bed)) return false;
    else this.rest(rand(20, 35), 0);
    return true;
  }

  /** Empieza o termina de descansar contigo. */
  setResting(kind: RestKind | null): void {
    if (kind === this.restKind) return;
    this.restKind = kind;
    if (kind) {
      if (this.state === 'sleep' && kind === 'phone') this.enter('lie', 1);
      return;
    }
    this.restPlan = null;
    if (this.errand === 'bed') this.enter('idle', rand(1, 2));
    if (this.state === 'lie' || this.state === 'sleep') this.enter('lie', rand(1, 2.5));
    if (this.sitGo === 'phone') {
      this.comeX = null;
      this.enter('idle', rand(1, 2));
    }
  }

  /** Está tapado con su manta. */
  get covered(): boolean {
    return this.restKind === 'blanket' && (this.state === 'lie' || this.state === 'sleep');
  }

  /** Está sentado mirando su celular. */
  get onPhone(): boolean {
    return this.state === 'phone' && this.restKind === 'phone';
  }

  /** Asomado o acercándose: te mira de frente. */
  private get facesYou(): boolean {
    return this.state === 'peek' || this.state === 'kiss' || this.state === 'phone';
  }

  /** Se instala de frente en el lugar más cercano que no tape tu documento ni sus cosas. */
  private goSit(what: 'work' | 'phone'): void {
    const [lo, hi] = this.bounds();
    const margin = 45 * this.scale;
    const left = this.x < (lo + hi) / 2;
    let spot = left ? Math.min(lo + margin, hi) : Math.max(hi - margin, lo);
    // Si ahí está su rincón, se instala justo al lado: el teclado no va encima de la cama.
    const c = this.hooks.nook().taken;
    const need = 95 * this.scale;
    if (c && spot > c.left - need && spot < c.right + need) spot = clamp(left ? c.right + need : c.left - need, lo, hi);
    // Cerca basta, mientras no quede encima de sus cosas.
    const over = !!c && this.x > c.left - need * 0.75 && this.x < c.right + need * 0.75 && Math.abs(this.x - spot) > 8 * this.scale;
    if ((what === 'work' && this.workHere) || (!over && (what === 'phone' || Math.abs(this.x - spot) < 90 * this.scale))) {
      this.enter(what);
      return;
    }
    this.goalTreat = null;
    this.comeX = spot;
    this.enter('run');
    this.sitGo = what;
  }

  /** Anotaste un vaso de agua: lo celebra contigo. */
  cheer(): void {
    this.cheerT = 20;
  }

  private noticeCheer(): boolean {
    // Primero se lee el mensaje; después celebra.
    if (this.cheerT <= 0 || this.cheerT > 18.6 || this.awayMode) return false;
    this.cheerT = 0;
    this.enter('happy', 2);
    this.spawnHeart();
    return true;
  }

  // ------------------------------------------------- se asoma y besitos

  /** Sale por la orilla más cercana, se asoma a mirarte y vuelve. Falso si está en otra cosa. */
  peek(): boolean {
    if (!this.free) return false;
    this.goalTreat = null;
    this.comeX = null;
    this.exitSide = this.x < this.world.width / 2 ? -1 : 1;
    this.enter('exit');
    this.outside = true;
    this.targetX = this.outX();
    return true;
  }

  /** Se acerca a la pantalla a darte un besito. */
  kiss(): boolean {
    if (!this.free) return false;
    this.enter('kiss');
    this.peekStep = 0;
    return true;
  }

  /** ¿Puede dejar lo que está haciendo para una sorpresa? */
  private get free(): boolean {
    return ['idle', 'walk', 'sniff', 'sit', 'lie', 'sleep', 'happy', 'work', 'phone', 'alert', 'bark'].includes(this.state);
  }

  private outX(): number {
    const far = 130 * this.scale;
    return this.exitSide < 0 ? -far : this.world.width + far;
  }

  /** Fuera de la pantalla o asomado: no se lo puede tomar ni mandar. */
  get visiting(): boolean {
    return this.state === 'peek' || this.state === 'return' || this.state === 'exit' || this.state === 'kiss';
  }

  private startReturn(): void {
    this.x = this.outX();
    Object.assign(this.stage, { sink: 0, lean: 0 });
    this.facing = this.exitSide < 0 ? 1 : -1;
    const [lo, hi] = this.bounds();
    const inside = rand(40, 200) * this.scale;
    this.enter('return');
    this.targetX = clamp(this.exitSide < 0 ? lo + inside : hi - inside, lo, hi);
  }

  /** Lo necesitas: vuelve apenas pueda. */
  private hurryBack(): void {
    if (this.state === 'exit') this.startReturn();
    else if (this.state === 'peek' && this.peekStep === 0) this.startReturn();
    else if (this.state === 'peek' && this.peekStep < 3) {
      this.peekStep = 3;
      this.stateT = 0;
    }
  }

  private thinkPeek(): void {
    const { stage } = this;
    const deep = this.peekDip + 90;
    const side = this.exitSide;
    const w = this.world.width;
    /** `k`: 0 = escondido, 1 = asomado. */
    const show = (k: number): void => {
      if (this.peekFrom === 'bottom') {
        stage.sink = deep + (this.peekDip - deep) * k;
        return;
      }
      // Desde la orilla: se inclina hacia adentro, con las patas afuera.
      const at = -88 + (88 + this.peekIn) * k;
      this.x = side < 0 ? at * this.scale : w - at * this.scale;
      stage.lean = -side * (0.12 + 0.4 * k);
    };
    if (this.peekStep === 0) {
      if (this.stateT < 0.05) {
        const [lo, hi] = this.bounds();
        this.peekFrom = Math.random() < 0.6 ? 'bottom' : 'side';
        this.x = this.peekFrom === 'bottom' ? rand(lo, hi) : this.x;
        // Se da vuelta escondido: al salir ya mira hacia adentro.
        this.facing = side < 0 ? 1 : -1;
        this.stateT = 0.05;
      }
      show(0);
      // Espera a estar de frente antes de salir (lo hace escondido).
      if (this.stateT < 1.1 || (this.stateT < 5 && !this.frontReady)) return;
    } else if (this.peekStep === 1) {
      show(smooth(this.stateT / 0.55));
      if (this.stateT < 0.6) return;
      this.lookT = 2.6;
      this.stateDur = rand(3, 4.2);
      if (Math.random() < 0.55) this.hooks.say(['¿Qué haces? 👀', '¡Te pillé trabajando!', 'Aquí estoy 🐾', '¿Me extrañaste?'][Math.floor(Math.random() * 4)], 2600);
    } else if (this.peekStep === 2) {
      show(1);
      if (this.hovering) this.stateDur = Math.min(8, Math.max(this.stateDur, this.stateT + 0.8));
      if (this.stateT < this.stateDur) return;
    } else {
      show(1 - smooth(this.stateT / 0.42));
      if (this.stateT >= 0.45) this.startReturn();
      return;
    }
    this.peekStep++;
    this.stateT = 0;
  }

  private thinkKiss(): void {
    const { stage } = this;
    const near = (k: number): void => {
      stage.zoom = 1 + (this.kissZoom - 1) * k;
      stage.sink = this.peekDip * 1.15 * k;
    };
    if (this.peekStep === 0) {
      if (this.stateT < 0.3 || (this.stateT < 4 && !this.frontReady)) return;
    } else if (this.peekStep === 1) {
      near(smooth(this.stateT / 0.7));
      if (this.stateT < 0.8) return;
      const h = this.headOffset();
      for (let i = 0; i < 5; i++) this.fx.heart(h.x + rand(-16, 16) * this.scale, h.y - rand(6, 26) * this.scale, this.scale * 0.8);
      this.hooks.say('¡Mua! 💋', 2200);
      this.lookT = 0;
    } else if (this.peekStep === 2) {
      // El beso: un empujoncito hacia la pantalla.
      near(1 + 0.16 * Math.sin(Math.min(1, this.stateT / 0.4) * Math.PI));
      if (this.stateT < 1.5) return;
    } else {
      near(1 - smooth(this.stateT / 0.6));
      if (this.stateT < 0.62) return;
      this.enter('sit', rand(2.5, 4));
      this.faceUserT = 2;
      return;
    }
    this.peekStep++;
    this.stateT = 0;
  }

  private get frontReady(): boolean {
    return this.photo ? this.photoFront?.() ?? true : true;
  }

  get stateName(): DogState {
    return this.state;
  }

  /** Durante la rutina de estiramiento: se estira o se queda tranquilo a tu lado. */
  stretchAlong(): void {
    if (this.state === 'drag' || this.state === 'fall') return;
    this.workHold = 25;
    this.enter('stretch', 2);
  }

  /** Durante la respiración guiada: se echa tranquilo a tu lado. */
  restAlong(): void {
    if (this.state === 'drag' || this.state === 'fall') return;
    this.workHold = 70;
    this.enter('lie', 70);
  }

  /** Algo nuevo se acerca (por ejemplo, archivos arrastrados): se pone atento. */
  curious(): void {
    if (!this.calm || this.state === 'sleep') return;
    this.enter('alert', 0.9);
    this.posture = 'stand';
  }

  // ------------------------------------------------------------ interacción

  /** ¿El punto (en píxeles de la ventana) cae sobre el perro? */
  hitTest(px: number, py: number): boolean {
    const lx = (px - this.x) / (this.scale * this.facing);
    const ly = (py - this.y) / this.scale;
    const p = this.pose;
    const pad = 5;
    if (distToSegment(lx, ly, p.rumpX, p.rumpY, p.chestX, p.chestY) < 17 + pad) return true;
    if (Math.hypot(lx - p.headX, ly - p.headY) < 16.5 + pad) return true;
    const sx = p.headX + 9, sy = p.headY + 3.5;
    if (distToSegment(lx, ly, sx, sy, sx + Math.cos(p.snoutAng) * 28, sy + Math.sin(p.snoutAng) * 28) < 9 + pad) return true;
    if (distToSegment(lx, ly, p.chestX + 4, p.chestY - 7, p.headX - 3, p.headY + 5) < 12 + pad) return true;
    return lx > p.rumpX - 12 && lx < p.chestX + 12 && ly > p.rumpY && ly < 3;
  }

  /** Una caricia. */
  pet(): void {
    if (this.state === 'drag' || this.state === 'fall' || this.state === 'land' || this.state === 'eat') return;
    if (['run', 'alert', 'bow', 'chase', 'fetch', 'pickup', 'carry', 'spin', 'exit', 'return'].includes(this.state)) return;
    if (this.state === 'peek' || this.state === 'kiss') {
      // Asomado, se queda un poco más.
      if (this.peekStep === 2) this.stateDur = Math.min(8, Math.max(this.stateDur, this.stateT + 1.6));
      this.spawnHeart();
      return;
    }
    this.enter('happy', 1.9);
    // Sentado o echado, te mira mientras lo acaricias.
    if (this.posture !== 'stand' && !this.desk) this.lookT = 1.9;
    this.spawnHeart();
  }

  grab(cx: number, cy: number): void {
    if (this.visiting) return;
    this.grabDX = cx - this.x;
    this.grabDY = cy - this.y;
    this.vx = 0;
    this.vy = 0;
    if (this.workWant) this.workHere = true;
    this.enter('drag');
  }

  dragTo(cx: number, cy: number, dt: number): void {
    if (this.state !== 'drag') return;
    // El agarre se desliza hasta la nuca: siempre termina colgando del pellejo.
    const slide = 1 - Math.exp(-14 * dt);
    this.grabDX += (SCRUFF_X * this.scale * this.facing - this.grabDX) * slide;
    this.grabDY += (SCRUFF_Y * this.scale - this.grabDY) * slide;
    const edge = this.bounds()[0] * 0.4;
    const nx = clamp(cx - this.grabDX, edge, this.world.width - edge);
    const ny = Math.min(cy - this.grabDY, this.world.floorY);
    if (dt > 0) {
      const k = 0.35;
      this.vx += ((nx - this.x) / dt - this.vx) * k;
      this.vy += ((ny - this.y) / dt - this.vy) * k;
    }
    this.x = nx;
    this.y = ny;
  }

  release(): void {
    if (this.state !== 'drag') return;
    this.vx = clamp(this.vx, -1500, 1500);
    this.vy = clamp(this.vy, -1500, 1500);
    this.frontFall = this.frontOn;
    if (this.frontFall && this.style3d) {
      // En 3D el perro cuelga del punto agarrado: el apoyo pasa a quedar bajo ese punto.
      this.x += this.grabDX * (1 - Math.abs(Math.cos(this.yawNow())));
      this.grabDX = this.facing * SCRUFF_X * this.scale;
    } else if (this.frontFall) {
      // De frente se dibuja desde los pies: el punto de apoyo pasa a estar bajo el perro colgado.
      const hang = (this.photo ? this.photoHang?.() : null) ?? frontHeight(0);
      this.x += this.grabDX;
      this.y = Math.min(this.y + this.grabDY + hang * this.scale, this.world.floorY);
      this.grabDX = 0;
      this.grabDY = 0;
    }
    this.enter('fall');
  }

  // --------------------------------------------------- avisos desde la app

  onAway(): void {
    this.awayMode = true;
    if (this.state === 'idle' || this.state === 'walk' || this.state === 'sniff' || this.state === 'sit' || this.state === 'work') {
      this.rest(1.2);
    } else if (this.state === 'lie') {
      this.stateDur = Math.min(this.stateDur, this.stateT + 1.2);
    }
  }

  onBack(awaySec: number, greeting: string): void {
    const wasResting = this.awayMode && (this.state === 'sleep' || this.state === 'lie');
    this.awayMode = false;
    if (!wasResting) return;
    if (awaySec >= 300) {
      this.posture = 'stand';
      this.hooks.say(greeting, 4500);
      this.enter('happy', 2.4);
      this.spawnHeart();
    } else {
      this.enter('idle', rand(1, 2));
    }
  }

  /** Ladra para llamar la atención y muestra un mensaje. */
  remind(text: string, ms = 9000): void {
    const [lo, hi] = this.bounds();
    if (this.state === 'peek' || this.state === 'return' || (this.state === 'exit' && (this.x < lo || this.x > hi))) {
      // No está: el mensaje sale igual, y él vuelve corriendo a ladrar.
      this.hooks.say(text, ms);
      this.barkBack = true;
      this.hurryBack();
      return;
    }
    if (this.state === 'drag' || this.state === 'fall') {
      this.hooks.say(text, ms);
      return;
    }
    this.posture = 'stand';
    this.hooks.say(text, ms);
    this.enter('bark', 1.4);
  }

  focusStart(text: string): void {
    this.focusMode = true;
    this.remind(text, 5000);
  }

  focusEnd(text: string | null): void {
    this.focusMode = false;
    if (text) this.remind(text);
    else if (this.state === 'lie' || this.state === 'sleep') this.enter('idle', rand(1, 2));
  }

  // -------------------------------------------------------------- lógica

  update(dt: number, world: World): void {
    this.world = world;
    this.t += dt;
    this.stateT += dt;
    this.movingT = Math.max(0, this.movingT - dt);
    this.faceUserT = Math.max(0, this.faceUserT - dt);
    this.workHold = Math.max(0, this.workHold - dt);
    this.cheerT = Math.max(0, this.cheerT - dt);
    this.toyAsk = Math.max(0, this.toyAsk - dt);
    for (const k of ['water', 'toy', 'food'] as const) this.needIn[k] -= dt;
    this.surpriseIn = Math.max(0, this.surpriseIn - dt);
    this.updateBed(dt);
    this.updateLook(dt);

    this.trackCursor(dt, world);
    this.think(dt);

    const airborne = this.state === 'drag' || this.state === 'fall';
    if (!airborne) {
      this.y = world.floorY;
      const [lo, hi] = this.bounds();
      if (!this.outside) this.x = clamp(this.x, lo, hi);
      else if (this.state !== 'exit' && this.state !== 'peek' && this.state !== 'return') {
        // Lo llamaron estando afuera: entra a la carrera.
        const step = 700 * this.scale * dt;
        this.x = this.x < lo ? Math.min(lo, this.x + step) : this.x > hi ? Math.max(hi, this.x - step) : this.x;
        this.outside = this.x < lo || this.x > hi;
      }
    }
    if (this.state !== 'peek' && this.state !== 'kiss') {
      const back = 1 - Math.exp(-12 * dt);
      this.stage.sink -= this.stage.sink * back;
      this.stage.lean -= this.stage.lean * back;
      this.stage.zoom += (1 - this.stage.zoom) * back;
    }

    // Pose: se acerca suavemente al objetivo del estado actual.
    approachPose(this.pose, this.targetPose(), dt, 9, 30);

    // Giro "de papel" al cambiar de lado.
    this.faceVis += (this.facing - this.faceVis) * (1 - Math.exp(-16 * dt));

    // Marcha: las patas se mueven según la distancia recorrida, así no patinan.
    const moving = ['walk', 'sniff', 'run', 'fetch', 'carry', 'chase', 'spin', 'exit', 'return'].includes(this.state);
    this.gait += ((moving ? 1 : 0) - this.gait) * (1 - Math.exp(-12 * dt));

    // Cola.
    const [baseAmp, freq] = WAG[this.state];
    const amp = baseAmp * (0.45 + this.joy / 110);
    this.wagAmp += (amp - this.wagAmp) * (1 - Math.exp(-8 * dt));
    this.wagFreq += (freq - this.wagFreq) * (1 - Math.exp(-8 * dt));
    this.wagPhase += this.wagFreq * dt;

    // Parpadeo.
    this.blinkIn -= dt;
    this.blinkT -= dt;
    if (this.blinkIn <= 0) {
      this.blinkT = 0.13;
      this.blinkIn = rand(2.2, 6);
    }

    // Resortes: balanceo al ser arrastrado y aplastamiento al caer.
    this.rotTarget = this.state === 'drag' ? clamp(-this.vx * 0.0011, -0.55, 0.55) : 0;
    this.rotV += ((this.rotTarget - this.rot) * 90 - this.rotV * 11) * dt;
    this.rot += this.rotV * dt;
    const hangTarget = this.state === 'drag' ? clamp((world.floorY - this.y) / (70 * this.scale), 0, 1) : 0;
    this.hang += (hangTarget - this.hang) * (1 - Math.exp(-(this.state === 'drag' ? 9 : 16) * dt));
    const lift = (world.floorY - this.y) / this.scale;
    if (this.state !== 'drag' || this.other) this.frontOn = false;
    // En video cuelga de tu mano apenas lo levantas; dibujado, desde más arriba.
    else if (lift > (this.photo ? 8 : FRONT_ON)) this.frontOn = true;
    else if (lift < (this.photo ? 2 : FRONT_OFF)) this.frontOn = false;
    if (this.state !== 'fall' && this.state !== 'land') this.frontFall = false;
    const ease = (rate: number): number => 1 - Math.exp(-rate * dt);
    this.front += ((this.frontOn || this.frontFall || ((this.desk || this.facesYou) && !this.photo && !this.other) ? 1 : 0) - this.front) * ease(this.style3d ? 7 : 14);
    const relaxed = (this.state === 'idle' || this.state === 'sit' || this.state === 'lie' || this.state === 'happy' || this.state === 'bark' || this.state === 'yawn');
    this.turn += ((relaxed ? 1 : 0) - this.turn) * ease(2.5);
    const held = this.state === 'drag';
    this.frontSit += ((held || this.state === 'fall' ? 0 : 1) - this.frontSit) * ease(16);
    this.frontScruff += ((held ? 1 : 0) - this.frontScruff) * ease(16);
    this.frontEars += ((this.state === 'fall' ? 1 : 0) - this.frontEars) * ease(12);
    this.squashV += (-(this.squash - 1) * 320 - this.squashV * 16) * dt;
    this.squash += this.squashV * dt;

    this.buildRenderPose();
  }

  /** Con el mouse encima, deja lo que hacía y te mira (en vez de darse vuelta). */
  private updateLook(dt: number): void {
    const s = this.state;
    this.hoverT = this.hovering ? this.hoverT + dt : 0;
    this.lookCool = Math.max(0, this.lookCool - dt);
    const calm = s === 'idle' || s === 'sit' || s === 'lie' || s === 'walk' || s === 'sniff';
    if (this.hoverT > 0.2 && this.lookT <= 0 && this.lookCool <= 0 && calm && !this.awayMode) {
      if (s === 'walk' || s === 'sniff') this.enter('idle', 3);
      this.lookT = 2.6;
      this.lookCool = 7;
    }
    if (this.lookT > 0) {
      this.lookT -= dt * (this.hovering ? 0.45 : 1);
      // Mientras te mira no se va a otra cosa.
      if (calm) this.stateDur = Math.max(this.stateDur, this.stateT + 0.4);
    }
  }

  /** Antes de comer o agarrar algo, espera a terminar de girar (si no, comería mirando a otro lado). */
  private settle(dt: number): void {
    if (this.photo && this.stateT < 0.12 && this.waitT < 1.6 && this.photoBusy?.()) {
      this.stateT = 0;
      this.waitT += dt;
    } else if (this.stateT > 0.12) {
      this.waitT = 0;
    }
  }

  /** ¿Lo tiene justo delante del hocico? No hace falta retroceder para acomodarse. */
  private withinBite(x: number, reach: number): boolean {
    const ahead = (x - this.x) * this.facing;
    return this.photo && ahead > reach * 0.55 && ahead < reach * 1.05;
  }

  private think(dt: number): void {
    switch (this.state) {
      case 'idle':
        if (this.noticeTreat() || this.noticeHidden() || this.noticeLaser() || this.noticeBall() || this.noticeCursor()) return;
        if (this.stateT > 0.3 && (this.noticeCheer() || this.noticeToyAsk() || this.noticeWork())) return;
        if (!this.restPlan && this.stateT > 0.3 && this.noticeRest()) return;
        if (this.restPlan) {
          const { lie, sleep } = this.restPlan;
          // Se acomoda hasta quedar al centro de la cama.
          const { bed } = this.hooks.nook();
          if (bed && this.onBed) this.x += (bed.x - this.x) * (1 - Math.exp(-3 * dt));
          if (this.stateT >= this.stateDur) this.rest(lie, sleep);
          break;
        }
        this.turnTowardCursor(dt);
        if (this.stateT >= this.stateDur) this.chooseFromIdle();
        break;

      case 'walk':
        if (this.noticeTreat() || this.noticeHidden() || this.noticeLaser() || this.noticeBall() || this.noticeCursor()) return;
        if (this.noticeCheer() || this.noticeToyAsk() || this.noticeWork() || (this.errand !== 'bed' && this.noticeRest())) return;
        if (this.moveToward(dt, 42)) this.arrive();
        break;

      case 'sniff':
        if (this.noticeTreat() || this.noticeHidden() || this.noticeLaser() || this.noticeBall() || this.noticeCursor()) return;
        if (this.noticeCheer() || this.noticeToyAsk() || this.noticeWork() || this.noticeRest()) return;
        if (this.moveToward(dt, 20)) this.enter('idle', rand(1.5, 4));
        break;

      case 'sit':
        if (this.noticeTreat() || this.noticeHidden() || this.noticeLaser() || this.noticeBall() || this.noticeCursor()) return;
        if (this.stateT > 0.3 && (this.noticeCheer() || this.noticeToyAsk() || this.noticeWork() || this.noticeRest())) return;
        if (this.stateT >= this.stateDur) {
          const r = Math.random();
          if (this.awayMode || this.focusMode || r < 0.3) this.enter('lie', rand(8, 18));
          else if (r < 0.85) this.enter('idle', rand(1.5, 4));
          else this.enter('sit', rand(4, 8));
        }
        break;

      case 'lie':
        if (this.noticeTreat() || this.noticeHidden() || this.noticeLaser() || this.noticeBall()) return;
        if (this.stateT > 0.3 && (this.noticeCheer() || this.noticeToyAsk() || this.noticeWork() || this.noticeRest())) return;
        if (this.stateT >= this.stateDur) {
          const r = Math.random();
          // Para dormir, a su cama.
          const doze = (dur: number): void => (this.hooks.nook().bed && !this.atBed() ? this.rest(1.5, dur) : this.enter('sleep', dur));
          if (this.restPlan && this.restPlan.sleep > 0) doze(this.restPlan.sleep);
          else if (this.awayMode) doze(1);
          else if (this.restKind) r < 0.5 ? doze(rand(15, 30)) : this.enter('lie', rand(12, 25));
          else if (this.focusMode) r < 0.35 ? doze(rand(20, 45)) : this.enter('lie', rand(20, 40));
          else if (r < (this.night ? 0.75 : 0.4)) doze(this.night ? rand(60, 180) : rand(25, 70));
          else if (r < 0.88) this.enter('idle', rand(1.5, 4));
          else this.enter('lie', rand(6, 12));
        }
        break;

      case 'sleep':
        if (!this.awayMode && (this.noticeTreat() || this.noticeWork())) return;
        this.fxTimer -= dt;
        if (this.fxTimer <= 0) {
          const h = this.headOffset();
          this.fx.z(h.x + 4 * this.scale * this.facing, h.y - 20 * this.scale, this.scale);
          this.fxTimer = 1.5;
        }
        if (!this.awayMode && this.stateT >= this.stateDur) this.enter('lie', rand(2, 4));
        break;

      case 'work':
        if (this.noticeTreat() || this.noticeHidden() || this.noticeLaser() || this.noticeBall()) return;
        // Al terminar guarda el teclado y recién ahí se levanta.
        if (this.atDesk || this.inCall) this.stateDur = this.stateT + 0.35;
        else if (this.stateT >= this.stateDur) this.enter('idle', rand(1, 2.5));
        break;

      case 'phone':
        if (this.noticeTreat() || this.noticeHidden() || this.noticeLaser() || this.noticeBall() || this.noticeCheer()) return;
        if (this.onPhone && !this.callWant) this.stateDur = this.stateT + 0.3;
        else if (this.stateT >= this.stateDur) this.enter('idle', rand(1, 2));
        break;

      case 'exit':
        if (this.moveToward(dt, 200)) {
          this.enter('peek');
          this.peekStep = 0;
        }
        break;

      case 'peek':
        this.thinkPeek();
        break;

      case 'return':
        if (this.moveToward(dt, 190)) {
          this.outside = false;
          if (this.barkBack) this.enter('bark', 1.4);
          else this.enter('happy', 1.4);
          this.barkBack = false;
        }
        break;

      case 'kiss':
        this.thinkKiss();
        break;

      case 'alert':
        if (this.goalTreat) this.facing = this.goalTreat.x >= this.x ? 1 : -1;
        if (this.stateT >= this.stateDur) this.enter(this.goalTreat ? 'run' : 'idle', 1);
        break;

      case 'run': {
        const treat = this.goalTreat;
        if (!treat && this.comeX !== null) {
          this.targetX = this.comeX;
          if (this.moveToward(dt, 200)) {
            this.comeX = null;
            if (this.sitGo) {
              this.enter(this.sitGo);
              break;
            }
            const w = this.world;
            if (w.cursorKnown) this.facing = w.cursorX >= this.x ? 1 : -1;
            this.enter('happy', 1.4);
            this.spawnHeart();
          }
          break;
        }
        if (!treat) {
          this.enter('idle', 1);
          break;
        }
        const reach = (treat.sip?.reach ?? this.reach - (treat.wet ? 14 : 0)) * this.scale;
        // Se detiene con el hocico sobre el premio, del lado desde el que viene.
        const side = treat.x >= this.x ? 1 : -1;
        this.targetX = treat.x - side * reach;
        const [lo, hi] = this.bounds();
        if (treat.sip) this.targetX = treat.x - treat.sip.side * reach;
        else if (this.targetX < lo || this.targetX > hi) this.targetX = treat.x + side * reach;
        if ((!treat.sip && this.withinBite(treat.x, reach)) || this.moveToward(dt, 175)) {
          this.facing = treat.sip?.side ?? (treat.x >= this.x ? 1 : -1);
          treat.claimedBy = this;
          this.enter('eat', treat.eatTime ?? 1.9);
          this.sipping = !!treat.sip;
        }
        break;
      }

      case 'eat': {
        this.settle(dt);
        const treat = this.goalTreat;
        if (treat?.progress && !this.ate) {
          const at = this.mouthOffset();
          treat.progress(Math.min(1, this.stateT / this.stateDur), this.x + at.x, this.y + at.y);
        }
        this.fxTimer -= dt;
        if (!this.ate && this.fxTimer <= 0 && this.stateT > this.stateDur * 0.27) {
          const m = treat?.sip ? { x: treat.x - this.x, y: (5 - treat.sip.tip) * this.scale } : this.mouthOffset();
          this.fx.crumb(m.x, treat?.wet && !this.sipping ? Math.min(m.y, -20 * this.scale) : m.y, this.scale, treat?.wet);
          this.fxTimer = this.sipping ? 0.34 : treat?.wet ? 0.16 : 0.09;
        }
        if (!this.ate && this.stateT >= this.stateDur * ((treat?.eatTime ?? 0) > 3 ? 0.97 : 0.6)) {
          this.ate = true;
          if (treat) this.hooks.eatTreat(treat);
          this.goalTreat = null;
        }
        if (this.stateT >= this.stateDur) {
          // Comida al paso (lluvia de premios): sigue de inmediato con el siguiente.
          if (this.stateDur < 1.3) this.enter('idle', 0.05);
          else {
            this.enter('happy', 1.6);
            this.spawnHeart();
          }
        }
        break;
      }

      case 'fetch': {
        const ball = this.hooks.ball();
        if (!ball || ball.holder !== 'none') {
          this.enter('idle', rand(1, 2));
          break;
        }
        const reach = this.reach * this.scale;
        const side = ball.x >= this.x ? 1 : -1;
        this.targetX = ball.x - side * reach;
        const [lo, hi] = this.bounds();
        if (this.targetX < lo || this.targetX > hi) this.targetX = ball.x + side * reach;
        const arrived = this.moveToward(dt, 190);
        this.facing = ball.x >= this.x ? 1 : -1;
        if (arrived && ball.grabbable) this.enter('pickup', this.photo ? 0.8 : 0.35);
        break;
      }

      case 'pickup': {
        this.settle(dt);
        const ball = this.hooks.ball();
        if (!ball || ball.holder === 'user') {
          this.enter('idle', 1);
          break;
        }
        if (this.stateT >= this.stateDur * 0.6 || ball.holder === 'dog') this.holdBall();
        if (this.stateT >= this.stateDur) {
          // Te la trae: camina hacia donde está el cursor.
          const [lo, hi] = this.bounds();
          const w = this.world;
          const reach = this.reach * this.scale;
          const goal = w.cursorKnown ? w.cursorX : (lo + hi) / 2;
          this.targetX = clamp(goal + (goal >= this.x ? -reach : reach) * 0.7, lo, hi);
          this.enter('carry');
        }
        break;
      }

      case 'carry': {
        const ball = this.hooks.ball();
        if (!ball || ball.holder === 'user') {
          this.enter('idle', 1);
          break;
        }
        const arrived = this.moveToward(dt, 85);
        this.holdBall();
        if (arrived) {
          const w = this.world;
          if (w.cursorKnown) this.facing = w.cursorX >= this.x ? 1 : -1;
          this.hooks.dropBall(this.facing * 70 * this.scale);
          this.fetchedThrow = ball.throwId;
          this.hooks.played();
          this.enter('happy', 1.3);
          this.spawnHeart();
        }
        break;
      }

      case 'bow':
        // Reverencia de juego antes de salir corriendo.
        if (this.world.cursorKnown) this.facing = this.world.cursorX >= this.x ? 1 : -1;
        if (this.stateT >= this.stateDur) {
          this.playT = 0;
          this.slowT = 0;
          this.enter('chase');
        }
        break;

      case 'chase': {
        const w = this.world;
        this.playT += dt;
        const laser = this.hooks.laser();
        if (laser) {
          // Persigue el punto del láser mientras esté encendido.
          // Llega con la nariz sobre el punto (el perro del video tiene la cabeza más adelante que el dibujo).
          const reach = (this.photo ? this.reach * 1.12 : this.reach - 20) * this.scale;
          const side = laser.x >= this.x ? 1 : -1;
          const [lo, hi] = this.bounds();
          this.targetX = clamp(laser.x - side * reach, lo, hi);
          this.moveToward(dt, 230);
          if (Math.abs(this.targetX - this.x) < 4 * this.scale) this.facing = side;
          break;
        }
        if (this.laserWas) {
          this.laserWas = false;
          this.hooks.played();
          this.enter('happy', 1.4);
          this.spawnHeart();
          break;
        }
        // Se aburre si dejas el mouse quieto, si lo subes lejos del suelo o tras un rato.
        this.slowT = this.cursorSpeed < 160 || !this.cursorLow() ? this.slowT + dt : 0;
        if (this.slowT > 1.3 || this.playT > 12) {
          this.chaseCooldown = 8;
          this.hooks.played();
          this.enter('happy', 1.2);
          this.spawnHeart();
          break;
        }
        const reach = (this.reach - 12) * this.scale;
        const side = w.cursorX >= this.x ? 1 : -1;
        const [lo, hi] = this.bounds();
        this.targetX = clamp(w.cursorX - side * reach, lo, hi);
        this.moveToward(dt, 230);
        if (Math.abs(this.targetX - this.x) < 4 * this.scale) this.facing = side;
        break;
      }

      case 'spin': {
        // Persigue su cola: da vueltas en el lugar.
        const period = 0.22;
        const flips = Math.floor(this.stateT / period);
        if (Math.floor((this.stateT - dt) / period) !== flips) this.facing = this.facing === 1 ? -1 : 1;
        this.gaitPhase = (this.gaitPhase + dt * 2.6) % 1;
        if (this.stateT >= this.stateDur) this.enter('idle', rand(1, 2));
        break;
      }

      case 'yawn':
      case 'stretch':
      case 'shake':
        if (this.stateT >= this.stateDur) {
          if (this.state === 'yawn' && this.night) this.rest(rand(10, 25));
          else this.enter('idle', rand(1, 3));
        }
        break;

      case 'search': {
        // Busca olfateando: va y viene pasándose de largo cada vez menos, hasta dar con el premio.
        const hidden = this.hooks.hiddenTreat();
        if (!hidden) {
          this.enter('idle', 1);
          break;
        }
        const reach = this.reach * this.scale;
        const [lo, hi] = this.bounds();
        if (this.moveToward(dt, 24)) {
          const near = Math.abs(hidden.x - this.x) < reach * 1.25 && this.searchSpan < reach * 0.9;
          if (near) {
            this.hooks.revealTreat(hidden);
            const h = this.headOffset();
            this.fx.bang(h.x, h.y - 34 * this.scale, this.scale);
            this.hooks.say('¡Lo encontré! 🐾', 2500);
            this.goalTreat = hidden;
            this.enter('run');
            break;
          }
          this.searchDir = this.searchDir === 1 ? -1 : 1;
          this.searchSpan *= 0.55;
          this.targetX = clamp(hidden.x + this.searchDir * this.searchSpan, lo, hi);
        }
        break;
      }

      case 'happy':
        this.fxTimer += dt;
        if (this.fxTimer >= 0.38) {
          this.fxTimer = 0;
          this.spawnHeart();
        }
        if (this.stateT >= this.stateDur) this.resume();
        break;

      case 'bark':
        if (this.stateT >= this.stateDur) this.resume();
        break;

      case 'drag':
        break;

      case 'fall': {
        this.vy += GRAVITY * dt;
        this.vx *= Math.exp(-1.2 * dt);
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        const [lo, hi] = this.bounds();
        if (this.x < lo) { this.x = lo; this.vx = Math.abs(this.vx) * 0.4; }
        if (this.x > hi) { this.x = hi; this.vx = -Math.abs(this.vx) * 0.4; }
        if (this.y >= this.world.floorY) {
          this.y = this.world.floorY;
          this.squash = clamp(1 - this.vy / 3600, 0.62, 0.97);
          this.squashV = 0;
          this.vx = 0;
          this.vy = 0;
          this.enter('land', this.frontFall ? 1.3 : 0.4);
          // En 3D cae sentado mirándote.
          if (this.frontFall && this.style3d) this.posture = 'sit';
        }
        break;
      }

      case 'land':
        if (this.stateT >= this.stateDur) {
          // Tras caer sentado de frente, se para y sale caminando.
          if (this.frontFall) this.startWalk();
          else this.enter('idle', rand(0.8, 2));
        }
        break;
    }
  }

  private chooseFromIdle(): void {
    if (this.awayMode) return this.rest(1.2);
    if (this.focusMode) return this.rest(rand(20, 40));
    if (this.toyLeft > 0) {
      this.toyLeft--;
      if (this.goToy()) return;
    }
    if (this.noticeNeed()) return;
    if (this.surprises && this.surpriseIn <= 0 && !this.night && !this.sad) {
      this.surpriseIn = rand(600, 1300);
      if (Math.random() < 0.65 ? this.peek() : this.kiss()) return;
    }
    // De vez en cuando, una gracia (de noche, sobre todo bostezos).
    if (Math.random() < (this.night ? 0.2 : 0.13)) {
      const tricks: [DogState, number][] = this.night
        ? [['yawn', 2], ['yawn', 2], ['stretch', 2], ['shake', 1.1]]
        : [['yawn', 2], ['stretch', 2], ['shake', 1.1], ['spin', 1.7], ['spin', 1.7]];
      const [trick, dur] = tricks[Math.floor(Math.random() * tricks.length)];
      if (!(trick === 'spin' && (this.sad || this.food < 25))) return this.enter(trick, dur);
    }
    if (this.night && Math.random() < 0.6) return this.rest(rand(10, 25));
    // Triste o con hambre: se mueve menos.
    const r = Math.random() * (this.sad || this.food < 25 ? 0.6 : 1) + (this.sad ? 0.4 : 0);
    if (r < 0.45) this.startWalk();
    else if (r < 0.62) this.startSniff();
    else if (r < 0.82) this.enter('sit', rand(5, 11));
    else if (r < 0.94) this.enter('lie', rand(8, 18));
    else this.enter('idle', rand(1.5, 4));
  }

  private startWalk(): void {
    const [lo, hi] = this.bounds();
    const minDist = 90 * this.scale;
    let tx = rand(lo, hi);
    if (Math.abs(tx - this.x) < minDist) {
      tx = this.x - lo > hi - this.x ? this.x - rand(minDist, minDist * 3) : this.x + rand(minDist, minDist * 3);
    }
    this.targetX = clamp(tx, lo, hi);
    this.enter('walk');
  }

  private startSniff(): void {
    const [lo, hi] = this.bounds();
    const dir = Math.random() < 0.5 ? -1 : 1;
    this.targetX = clamp(this.x + dir * rand(60, 170) * this.scale, lo, hi);
    this.enter('sniff');
  }

  /** Si hay un premio en el suelo, se pone alerta y va por él. */
  private noticeTreat(): boolean {
    if (this.stayT > 0) return false;
    const treat = this.hooks.nearestTreat(this.x, this);
    if (!treat) return false;
    this.goalTreat = treat;
    // En la lluvia de premios no pierde tiempo: de uno al siguiente.
    if ((treat.eatTime ?? 9) < 1.3) {
      this.enter('run');
      return true;
    }
    this.enter('alert', 0.5);
    this.facing = treat.x >= this.x ? 1 : -1;
    const h = this.headOffset();
    this.fx.bang(h.x, h.y - 34 * this.scale, this.scale);
    return true;
  }

  /** Mide qué tan rápido mueves el cursor. */
  private trackCursor(dt: number, w: World): void {
    if (dt <= 0 || !w.cursorKnown) return;
    if (!Number.isNaN(this.lastCX)) {
      const v = Math.hypot(w.cursorX - this.lastCX, w.cursorY - this.lastCY) / dt;
      this.cursorSpeed += (Math.min(v, 5000) - this.cursorSpeed) * (1 - Math.exp(-6 * dt));
    }
    // Para invitarlo a jugar hay que mover el mouse rápido un rato, no solo pasar por ahí.
    this.fastT = this.cursorSpeed > 900 ? this.fastT + dt : 0;
    this.lastCX = w.cursorX;
    this.lastCY = w.cursorY;
    this.chaseCooldown = Math.max(0, this.chaseCooldown - dt);
    this.tiredT = Math.max(0, this.tiredT - dt);
    this.stayT = Math.max(0, this.stayT - dt);
  }

  /** El cursor anda cerca del suelo, a su alcance. */
  private cursorLow(): boolean {
    const w = this.world;
    return w.cursorY > w.floorY - 170 * this.scale && w.cursorY <= w.floorY + 4;
  }

  /** Si mueves el cursor rápido cerca de él, lo toma como un juguete. */
  private noticeCursor(): boolean {
    const w = this.world;
    if (!w.cursorKnown || this.chaseCooldown > 0 || this.awayMode || this.focusMode || this.sad) return false;
    const away = Math.abs(w.cursorX - this.x);
    if (this.hovering || this.fastT < 0.3 || !this.cursorLow() || away < 120 * this.scale || away > 450 * this.scale) return false;
    this.enter('bow', 0.55);
    return true;
  }

  /** Hay un premio escondido: sale a buscarlo con la nariz en el suelo. */
  private noticeHidden(): boolean {
    if (this.stayT > 0) return false;
    const hidden = this.hooks.hiddenTreat();
    if (!hidden || this.awayMode) return false;
    const [lo, hi] = this.bounds();
    this.searchSpan = Math.max(Math.abs(hidden.x - this.x) * 0.6, 120 * this.scale);
    this.searchDir = hidden.x >= this.x ? 1 : -1;
    // Primera pasada: se pasa de largo del lugar.
    this.targetX = clamp(hidden.x + this.searchDir * this.searchSpan, lo, hi);
    this.enter('search');
    this.hooks.say('Mmm… huele a premio 👃', 2500);
    return true;
  }

  /** El puntero láser encendido: lo persigue. */
  private noticeLaser(): boolean {
    if (this.stayT > 0) return false;
    if (!this.hooks.laser() || this.tiredT > 0 || this.awayMode) return false;
    this.laserWas = true;
    this.playT = 0;
    this.enter('bow', 0.5);
    return true;
  }

  /** "Quieto": se queda sentado sin ir por premios ni pelotas hasta que pase este tiempo (s). */
  private stayT = 0;

  /**
   * Una orden. Obedece con probabilidad `chance` (sube con el entrenamiento).
   * Devuelve si obedeció.
   */
  command(cmd: DogCommand, chance: number): boolean {
    if (['drag', 'fall', 'land', 'eat', 'pickup'].includes(this.state) || this.visiting) return false;
    const w = this.world;
    if (w.cursorKnown) this.facing = w.cursorX >= this.x ? 1 : -1;
    this.goalTreat = null;
    this.comeX = null;
    if (Math.random() > chance) {
      // No entendió: te mira con la cabeza ladeada.
      this.enter('alert', 1.9);
      this.lookT = 1.9;
      return false;
    }
    switch (cmd) {
      case 'sit':
        this.enter('sit', 10);
        this.faceUserT = 10;
        break;
      case 'lie': this.enter('lie', 14); break;
      case 'spin': this.enter('spin', 1.8); break;
      case 'bark': this.enter('bark', 1.4); break;
      case 'look':
        if (this.posture !== 'sit' && this.posture !== 'lie') this.enter('idle', 3.5);
        this.lookT = 2.4;
        break;
      case 'tilt':
        // Se sienta de frente y ladea la cabeza.
        this.enter('sit', 7);
        this.faceUserT = 7;
        this.lookT = 5;
        break;
      case 'shake': this.enter('shake', 1.4); break;
      case 'yawn': this.enter('yawn', 2.4); break;
      case 'bow': this.enter('stretch', 2.3); break;
      case 'sleep': this.enter('sleep', 12); break;
      case 'stay':
        this.stayT = 12;
        this.enter('sit', 12);
        this.faceUserT = 12;
        break;
    }
    return true;
  }

  /** Cansado después de jugar mucho: se echa y no juega por un rato. */
  tire(seconds: number): void {
    this.tiredT = seconds;
    if (this.state === 'drag' || this.state === 'fall') return;
    this.rest(seconds);
  }

  /** Si lanzaste la pelota, va a buscarla. */
  private noticeBall(): boolean {
    if (this.stayT > 0) return false;
    const ball = this.hooks.ball();
    if (!ball || ball.holder !== 'none' || ball.throwId === this.fetchedThrow || this.awayMode || this.focusMode || this.tiredT > 0) return false;
    this.fetchedThrow = ball.throwId;
    this.enter('fetch');
    const h = this.headOffset();
    this.fx.bang(h.x, h.y - 34 * this.scale, this.scale);
    return true;
  }

  private holdBall(): void {
    const m = this.mouthOffset();
    this.hooks.carryBall(this.x + m.x, this.y + m.y - 3 * this.scale);
  }

  /** Avanza hacia `targetX`; devuelve true al llegar. */
  private moveToward(dt: number, speed: number): boolean {
    // En video el perro trota, no corre a toda velocidad: así las patas no patinan.
    if (this.photo) {
      const ps = this.photoSpeeds;
      const s = this.state;
      const measured = s === 'sniff' ? ps.sniff : s === 'walk' || s === 'carry' ? ps.walk : ps.run;
      // Lo mejor: la velocidad del cuadro que se ve (el video acelera y frena en cada paso).
      speed = this.photoGround?.() ?? measured ?? Math.min(speed, 90);
    }
    const dx = this.targetX - this.x;
    const step = speed * this.scale * dt;
    // Frenando con el video: avanza lo que avancen sus patas y llega donde se detiene.
    const stop = this.photo && this.state === 'walk' ? this.photoStop?.() ?? 'no' : 'no';
    if (stop === 'done') return true;
    if (stop === 'braking') {
      this.x += this.facing * step;
      this.movingT = 0.25;
      return false;
    }
    const dist = Math.min(Math.abs(dx), step);
    this.gaitPhase = (this.gaitPhase + dist / this.scale / (2 * this.stride)) % 1;
    if (Math.abs(dx) <= step) {
      this.x = this.targetX;
      return true;
    }
    this.facing = dx > 0 ? 1 : -1;
    this.x += Math.sign(dx) * step;
    this.movingT = 0.25;
    return false;
  }

  /** Parado y quieto: si el cursor lleva un rato a su espalda, se da vuelta. */
  private turnTowardCursor(dt: number): void {
    const w = this.world;
    if (!w.cursorKnown) return;
    const dx = (w.cursorX - this.x) * this.facing;
    const near = Math.hypot(w.cursorX - this.x, w.cursorY - this.y) < 420 * this.scale;
    // Solo si de verdad estás detrás (no encima) y te quedas ahí.
    if (near && !this.hovering && this.lookT <= 0 && dx < -130 * this.scale) {
      this.lookBehindT += dt;
      if (this.lookBehindT > 1.2) {
        this.facing = this.facing === 1 ? -1 : 1;
        this.lookBehindT = 0;
      }
    } else {
      this.lookBehindT = 0;
    }
  }

  private spawnHeart(): void {
    const h = this.headOffset();
    this.fx.heart(h.x, h.y - 22 * this.scale, this.scale);
  }

  private mouthOffset(): { x: number; y: number } {
    if ((this.photo || this.other) && this.mouthHint) return this.mouthHint;
    const p = this.pose;
    const mx = p.headX + 9 + Math.cos(p.snoutAng) * 26;
    const my = p.headY + 3.5 + Math.sin(p.snoutAng) * 26 + 5;
    return { x: mx * this.facing * this.scale, y: my * this.scale };
  }

  // ----------------------------------------------------------------- pose

  private targetPose(): Pose {
    const tp = clonePose(POSTURES[this.posture]);
    const st = this.stateT;

    switch (this.state) {
      case 'search':
      case 'sniff':
        tp.headX = 59;
        tp.headY = -27;
        tp.snoutAng = 0.62 + 0.05 * Math.sin(this.t * 22);
        tp.earAng = 0.05;
        break;
      case 'bow':
      case 'stretch': {
        // Reverencia: patas delanteras estiradas, pecho abajo y cola arriba.
        const k = this.state === 'stretch' ? Math.min(1, Math.sin(Math.min(1, st / this.stateDur) * Math.PI) * 1.6) : 1;
        tp.chestY += 13 * k;
        tp.headY += 15 * k;
        tp.headX += 8 * k;
        tp.ffx += 14 * k;
        tp.ffx2 += 14 * k;
        tp.rumpY -= 3 * k;
        tp.tailAng = -2.15;
        tp.earAng += 0.2 * k;
        if (this.state === 'stretch') {
          tp.eyeOpen = k > 0.6 ? 0 : 1;
          tp.mouthOpen = k > 0.7 ? 0.35 : 0;
        } else {
          tp.mouthOpen = 0.35;
          tp.tongue = 0.8;
        }
        break;
      }
      case 'chase':
        tp.earAng = 0.8;
        tp.tailAng = -2.4;
        tp.mouthOpen = 0.35;
        tp.tongue = 1;
        tp.headY += 4;
        tp.snoutAng += 0.15;
        break;
      case 'spin':
        tp.headY += 3;
        tp.snoutAng += 0.2;
        tp.tailAng = -2.4;
        tp.mouthOpen = 0.3;
        tp.tongue = 0.8;
        break;
      case 'yawn': {
        const k = Math.sin(Math.min(1, st / this.stateDur) * Math.PI);
        tp.snoutAng -= 0.45 * k;
        tp.headY -= 3 * k;
        tp.mouthOpen = k;
        tp.tongue = 0.4 * k;
        tp.eyeOpen = k > 0.35 ? 0 : 1;
        tp.earAng += 0.25 * k;
        break;
      }
      case 'shake': {
        const k = Math.sin(st * 34) * Math.min(1, (this.stateDur - st) * 3);
        tp.earAng += 0.9 * k;
        tp.snoutAng += 0.12 * k;
        tp.headY -= 2;
        tp.eyeOpen = 0;
        tp.chestY += 1.2 * k;
        break;
      }
      case 'fetch':
        tp.earAng = 0.95;
        tp.tailAng = -2.95;
        tp.tailCurl = 0.12;
        tp.mouthOpen = 0.3;
        tp.tongue = 0.9;
        tp.headX += 3;
        tp.headY += 3;
        break;
      case 'pickup':
        tp.headX = 60;
        tp.headY = -25;
        tp.snoutAng = 0.72;
        tp.earAng = 0;
        tp.mouthOpen = 0.45;
        break;
      case 'carry':
        tp.headY -= 3;
        tp.snoutAng = -0.05;
        tp.mouthOpen = 0.42;
        tp.earAng = 0.35;
        tp.tailAng = -2.35;
        break;
      case 'eat':
        tp.headX = 60;
        tp.headY = -25;
        tp.snoutAng = 0.72;
        tp.earAng = 0;
        tp.mouthOpen = st < this.stateDur * 0.85 ? (Math.sin(st * 20) > 0 ? 0.55 : 0.08) : 0;
        break;
      case 'alert':
        tp.headY -= 4;
        tp.earAng = -0.35;
        tp.eyeOpen = 1.3;
        tp.tailAng = -2.15;
        break;
      case 'run':
        tp.earAng = 0.95;
        tp.tailAng = -2.95;
        tp.tailCurl = 0.12;
        tp.mouthOpen = 0.3;
        tp.tongue = 0.9;
        tp.headX += 3;
        tp.headY += 3;
        break;
      case 'happy': {
        tp.eyeHappy = 1;
        tp.mouthOpen = 0.4;
        tp.tongue = 1;
        if (this.posture === 'stand') {
          const hop = Math.abs(Math.sin(st * 9));
          tp.chestY -= 3 * hop;
          tp.headY -= 5 * hop;
          tp.ffy -= 3 * hop;
          tp.ffy2 -= 3 * hop;
        } else {
          tp.headY -= 2;
        }
        break;
      }
      case 'bark': {
        const cycle = st % 0.42;
        const pulse = st < 1.26 && cycle < 0.26 ? Math.sin((Math.PI * cycle) / 0.26) : 0;
        tp.mouthOpen = pulse;
        tp.snoutAng -= 0.1 + 0.3 * pulse;
        tp.headY -= 2 + 4 * pulse;
        tp.chestY -= 2.5 * pulse;
        tp.earAng += 0.25 * pulse;
        break;
      }
      case 'drag': {
        // Cuelga del pellejo: patas, orejas y cola caen hacia el suelo aunque el cuerpo esté inclinado.
        const a = this.hang * this.hangMax();
        const dx = -Math.sin(a), dy = Math.cos(a);
        const len = 21;
        const k = Math.sin(this.t * 9) * 3 * this.hang;
        tp.ffx = tp.chestX - 2 + dx * len + k;
        tp.ffy = tp.chestY + 9 + dy * len;
        tp.ffx2 = tp.chestX - 10 + dx * len - k;
        tp.ffy2 = tp.chestY + 8 + dy * len;
        tp.rfx = tp.rumpX + 2 + dx * len - k;
        tp.rfy = tp.rumpY + 9 + dy * len;
        tp.rfx2 = tp.rumpX - 7 + dx * len + k;
        tp.rfy2 = tp.rumpY + 8 + dy * len;
        tp.tailAng = -Math.PI * 1.5 + a + 0.3;
        tp.tailCurl = 0.22;
        tp.earAng = 0.1 + a * 0.9;
        tp.headY += 3;
        // La cabeza no acompaña del todo la inclinación: queda mirando al frente.
        tp.snoutAng += a * 0.7;
        tp.eyeOpen = 1.3;
        tp.scruff = 1;
        break;
      }
      case 'fall':
        tp.ffx += 9;
        tp.ffx2 += 9;
        tp.rfx -= 9;
        tp.rfx2 -= 9;
        tp.ffy = 0;
        tp.ffy2 = 0;
        tp.rfy = 0;
        tp.rfy2 = 0;
        tp.earAng = 2.2;
        tp.tailAng = -2.0;
        tp.eyeOpen = 1.3;
        break;
      default:
        break;
    }

    // Sigue al cursor con la cabeza cuando está tranquilo.
    const w = this.world;
    const looks = this.state === 'idle' || this.state === 'sit' || this.state === 'lie';
    if (looks && w.cursorKnown) {
      const hx = this.x + tp.headX * this.facing * this.scale;
      const hy = this.y + tp.headY * this.scale;
      const lx = (w.cursorX - hx) * this.facing;
      const ly = w.cursorY - hy;
      if (lx > 12 * this.scale && Math.hypot(lx, ly) < 420 * this.scale) {
        const look = clamp(Math.atan2(ly, lx), -0.75, 0.55);
        tp.snoutAng += look * 0.55;
        tp.headY += look * 4;
        tp.earAng -= look * 0.12;
      }
    }

    // Triste: orejas y cola caídas, cabeza más baja.
    const calmish = this.state === 'idle' || this.state === 'sit' || this.state === 'lie' || this.state === 'walk' || this.state === 'sniff';
    if (this.sad && calmish) {
      tp.earAng += 0.3;
      tp.tailAng = Math.min(tp.tailAng, -3.35);
      tp.tailCurl = 0.04;
      tp.headY += 4;
      tp.snoutAng += 0.12;
    }

    if (this.blinkT > 0 && tp.eyeOpen > 0.5 && tp.eyeHappy < 0.5) tp.eyeOpen = 0;
    return tp;
  }

  /** Pose final = pose suavizada + lo que oscila rápido (pasos, rebote). */
  private buildRenderPose(): void {
    const r = this.render;
    Object.assign(r, this.pose);
    const g = this.gait;
    if (g > 0.01) {
      const ph = this.gaitPhase;
      const [ax, ay] = footOffset(ph, this.stride, this.lift);
      const [bx, by] = footOffset(ph + 0.5, this.stride, this.lift);
      r.ffx += ax * g;
      r.ffy += ay * g;
      r.rfx2 += ax * g;
      r.rfy2 += ay * g;
      r.ffx2 += bx * g;
      r.ffy2 += by * g;
      r.rfx += bx * g;
      r.rfy += by * g;
      const bob = Math.abs(Math.sin(TAU * ph)) * (this.state === 'run' ? 2.6 : 1.3) * g;
      const bob2 = Math.abs(Math.cos(TAU * ph)) * (this.state === 'run' ? 2.2 : 1.0) * g;
      r.chestY -= bob;
      r.headY -= bob * 1.2;
      r.rumpY -= bob2;
      r.earAng += 0.12 * g * Math.sin(TAU * 2 * ph);
    }
  }

  // --------------------------------------------------------------- dibujo

  /** Dibuja con el origen del contexto en el punto de apoyo del perro. */
  draw(ctx: CanvasRenderingContext2D): void {
    const s = this.scale;
    const height = this.world.floorY - this.y;
    const air = clamp(height / (130 * s), 0, 1);
    if (air < 1 && !this.atDesk) {
      ctx.save();
      ctx.globalAlpha = 0.16 * (1 - air);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(4 * s * this.facing, height + 1.5 * s, 64 * s * (1 - 0.3 * air), 5.5 * s, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    const extras: DrawExtras = {
      breath: Math.sin(this.t * (this.posture === 'sleep' ? 1.7 : 2.8)) * (this.posture === 'sleep' ? 1.6 : 0.8),
      wag: this.wagAmp * Math.sin(this.wagPhase),
      wagLag: this.wagAmp * Math.sin(this.wagPhase - 0.9),
      outfit: this.outfit,
      wear: this.wear ?? undefined,
    };

    if (this.front >= 0.5) {
      // Colgando del pellejo, de frente: se balancea como un péndulo desde la mano.
      ctx.save();
      if (this.state === 'drag') {
        ctx.translate(this.grabDX, this.grabDY);
      } else {
        // Cayendo o sentado: se dibuja desde los pies y se aplasta contra el suelo al aterrizar.
        ctx.scale(1 + (1 - this.squash) * 0.5, this.squash);
        ctx.translate(0, -frontHeight(this.frontSit) * s);
      }
      ctx.scale(s * Math.max(0.06, this.front * 2 - 1), s);
      ctx.rotate(this.rot);
      drawDogFront(ctx, {
        t: this.t,
        eyeOpen: this.blinkT > 0 ? 0 : 1,
        sit: this.frontSit,
        scruff: this.frontScruff,
        earLift: this.frontEars,
        outfit: this.outfit,
        wear: this.wear ?? undefined,
      }, this.palette);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.scale(1 + (1 - this.squash) * 0.5, this.squash);
    const fv = Math.abs(this.faceVis) < 0.06 ? 0.06 * (this.faceVis < 0 ? -1 : 1) : this.faceVis;
    ctx.scale(s * fv, s);
    if (this.front > 0.001) {
      // Giro de papel alrededor de la nuca al pasar de lado a de frente.
      const pivotX = this.grabDX / (s * this.facing);
      ctx.translate(pivotX, 0);
      ctx.scale(Math.max(0.06, 1 - this.front * 2), 1);
      ctx.translate(-pivotX, 0);
    }
    if (Math.abs(this.rot) > 0.001 || this.hang > 0.001) {
      const px = this.grabDX / (s * this.facing);
      const py = this.grabDY / s;
      ctx.translate(px, py);
      // Cabeza arriba y cola abajo al colgar, más el balanceo por el movimiento.
      ctx.rotate(this.rot * this.facing - this.hang * this.hangMax());
      ctx.translate(-px, -py);
    }
    drawDog(ctx, this.render, extras, this.palette);
    ctx.restore();
  }
}
