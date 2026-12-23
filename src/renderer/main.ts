import { SIZE_SCALE, type Coat, type PetBridge, type PetEvent, type PetReport, type PetSize } from '../shared/types';
import { Ball } from './ball';
import { Corner } from './corner';
import type { DogVideo } from './dogvideo';
import { DogView } from './dogview';
import { Hunt, preyArt } from './hunt';
import { TimerPill } from './timer';
import { DEMO_TASKBAR, setupDemo } from './demo';
import { type Dog, type DogHooks, type World } from './dog/dog';
import { bark, setAmbient, setVoice } from './sound';
import { STR } from './strings';
import { FOOD_NAME, Treats, bottleRoom, bottleTip, type TreatKind } from './treats';

declare global {
  interface Window {
    pet?: PetBridge;
    /** Solo en la vista previa: acceso para pruebas. */
    __pet?: {
      dog: Dog; emit: (e: PetEvent) => void; ball: () => Ball | null; reports: PetReport[]; hit: (x: number, y: number) => boolean;
      video: () => DogVideo | null;
    };
  }
}

const bridge = window.pet;
const demo = !bridge;
const stage = document.getElementById('stage') as HTMLDivElement;
const canvas = document.getElementById('dog') as HTMLCanvasElement;

/** ¿El punto cae sobre la mascota? */
function hitDog(x: number, y: number): boolean {
  return mainView.hit(x, y);
}

const look: { coat: Coat; outfit: 'santa' | 'witch' | 'scarf' | null } = { coat: 'red', outfit: null };

const timerPill = new TimerPill(stage);
const treats = new Treats(stage);
const corner = new Corner(stage, canvas);

let scale = SIZE_SCALE.m;
let soundOn = false;
/** Leer los avisos en voz alta. */
let speakOn = false;
/** "No molestar": sin ladridos. */
let dnd = false;
let ball: Ball | null = null;
/** Cuándo fue el último aviso de agua: un clic en el perro poco después cuenta como "ya tomé". */
let waterAskedAt = 0;
const reports: PetReport[] = [];
/** Cuándo tomó agua la última vez. */
let drankAt = -1e9;
/** Se asoma y da besitos de vez en cuando (Ajustes). */
let surprises = false;
/** Cuándo avisó del descanso: un clic en el perro poco después empieza la rutina de estiramiento. */
let breakAskedAt = 0;
/** Rutina guiada en curso (estiramiento o respiración). */
interface Guided {
  steps: [string, number][];
  icon: string;
  done: string;
  report?: PetReport;
  /** Por cada paso: qué hace el perro. */
  onStep?: (i: number) => void;
}
let routine: { g: Guided; step: number; left: number; timer: number } | null = null;

function stopRoutine(done: boolean): void {
  if (!routine) return;
  const g = routine.g;
  clearInterval(routine.timer);
  routine = null;
  if (done) {
    dog.remind(g.done, 5000);
    if (g.report) report(g.report);
  } else {
    dog.remind(STR.stretchStop, 4000);
  }
}

/** Una rutina guiada: un paso a la vez, con cuenta regresiva en el globo. */
function startGuided(g: Guided): void {
  if (routine) stopRoutine(false);
  breakAskedAt = 0;
  const show = (): void => {
    if (!routine) return;
    const [text] = g.steps[routine.step];
    // Si llegó otro mensaje (un hábito, un aviso), se deja leer unos segundos antes de volver a la rutina.
    if (!bubble.text.startsWith(g.icon) && performance.now() - bubble.saidAt < 4000) return;
    bubble.say(`${g.icon} ${text}\n${routine.left} s`, 2000);
  };
  routine = {
    g,
    step: 0,
    left: g.steps[0][1],
    timer: window.setInterval(() => {
      if (!routine) return;
      routine.left--;
      if (routine.left <= 0) {
        routine.step++;
        if (routine.step >= g.steps.length) return stopRoutine(true);
        routine.left = g.steps[routine.step][1];
        g.onStep?.(routine.step);
      }
      show();
    }, 1000),
  };
  g.onStep?.(0);
  // La pediste tú: se muestra de inmediato aunque haya otro mensaje en pantalla.
  bubble.saidAt = 0;
  show();
}

function startRoutine(): void {
  const n = STR.stretchSteps.length;
  startGuided({
    steps: STR.stretchSteps.map(([t, sec], i) => [`${i + 1}/${n} · ${t}`, sec] as [string, number]),
    icon: '🧘',
    done: STR.stretchDone,
    report: 'stretched',
    onStep: (i) => {
      dog.stretchAlong();
      if (i > 0 && soundOn && !dnd) bark(1, 0.12);
    },
  });
}

/** Respiración en caja: inhala 4, sostén 4, exhala 4, sostén 4; cuatro vueltas. */
function startBreathing(): void {
  const cycle: [string, number][] = [['Inhala por la nariz…', 4], ['Sostén el aire…', 4], ['Exhala despacio…', 4], ['Sostén…', 4]];
  startGuided({
    steps: [['Ponte cómodo. Vamos a respirar juntos.', 3], ...cycle, ...cycle, ...cycle, ...cycle],
    icon: '🌬️',
    done: STR.breatheDone,
    onStep: (i) => {
      if (i === 0) dog.restAlong();
    },
  });
}

function report(kind: PetReport): void {
  if (demo) reports.push(kind);
  bridge?.report(kind);
}

const world: World = { width: 0, floorY: 0, cursorX: -9999, cursorY: -9999, cursorKnown: false };

/** Lo que la mascota puede hacer con lo que hay en pantalla (premios, láser, pelota). */
function hooks(v: DogView): DogHooks {
  return {
    say: (text, ms) => v.bubble.say(text, ms),
    nearestTreat: (x, by) => treats.nearest(x, by),
    eatTreat: (t) => {
      const kind = treats.kindOf(t);
      const fromRain = treats.isRain(t);
      const prey = treats.isPrey(t);
      treats.remove(t);
      if (kind === 'water') {
        drankAt = performance.now();
        dog.drank();
        bubble.say(mainView.species === 'cuy' ? '¡Qué fresquita! 💧' : '¡Slurp! Qué rica 💧', 2500);
      } else if (prey) {
        const s = v.dog.scale;
        // Terminado el juego ya no sale ninguno volando.
        if (treats.species === 'dog' && hunting()) hunt?.release(t.x, world.floorY - 60 * s);
        const h = v.dog.headOffset();
        v.fx.heart(h.x, h.y - 22 * s, s);
      }
      else if (fromRain && rain) {
        rain.score++;
        pop(t.x, world.floorY - 70 * v.dog.scale, `+${rain.score}`);
      }
      else if (!fromRain) onAte(kind);
    },
    hiddenTreat: () => treats.hiddenOne(),
    revealTreat: (t) => treats.reveal(t),
    laser: () => (laserUntil > performance.now() && world.cursorKnown ? { x: laserX } : null),
    ball: () => ball,
    carryBall: (x, y) => ball?.carry(x, y),
    dropBall: (vx) => ball?.drop(vx),
    played: onFetched,
    nook: () => corner.nook,
    bring: (thing) => corner.bring(thing, nearSpot()),
    nudgeToy: (dir) => corner.nudge(dir, scale, world.width),
    need: (what) => {
      if (what === 'water') {
        if (performance.now() - drankAt > 8 * 60_000 && corner.owns('water')) goDrink();
      } else if (!dnd) bubble.say('¿Me sirves comida? 🥣', 3500);
    },
  };
}

const mainView = new DogView(stage, canvas, scale, hooks);
const dog = mainView.dog;
const fx = mainView.fx;
const bubble = mainView.bubble;

/** Ladra (si el sonido está activado) y muestra el mensaje. */
function remind(text: string, ms?: number): void {
  dog.remind(text, ms);
  if (soundOn && !dnd) bark(3);
  say(text);
}

/** Lee el aviso en voz alta (sin los emojis). */
function say(text: string): void {
  if (!speakOn || dnd || !('speechSynthesis' in window)) return;
  const clean = text.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/\s+/g, ' ').trim();
  if (!clean) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'es-ES';
    const voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('es'));
    if (voice) u.voice = voice;
    u.rate = 1.02;
    speechSynthesis.speak(u);
  } catch {
    // Sin voz disponible: no pasa nada.
  }
}

function measure(): void {
  world.width = window.innerWidth;
  world.floorY = window.innerHeight - (demo ? DEMO_TASKBAR : 0) - 2;
}

function sizeCanvas(): void {
  mainView.size();
}

function setSize(size: PetSize): void {
  scale = SIZE_SCALE[size] ?? SIZE_SCALE.m;
  mainView.setScale(scale);
}

function handle(e: PetEvent): void {
  switch (e.type) {
    case 'cursor':
      world.cursorX = e.x;
      world.cursorY = e.y;
      world.cursorKnown = true;
      break;
    case 'away':
      dog.onAway();
      break;
    case 'back':
      dog.onBack(e.awaySec, STR.welcomeBack);
      break;
    case 'break-due':
      remind(STR.breakDue(e.minutes));
      breakAskedAt = performance.now();
      break;
    case 'focus-start':
      dog.focusStart(STR.focusStart(e.minutes));
      break;
    case 'focus-end':
      dog.focusEnd(e.completed ? STR.focusEnd(e.minutes) : null);
      break;
    case 'treat': {
      const kind = e.kind ?? TREAT_KINDS[Math.floor(Math.random() * TREAT_KINDS.length)];
      dropTreat(kind, e.x);
      if (!e.kind) dog.remind(`Sorpresa: ¡${FOOD_NAME[mainView.species][kind]}!`, 2200);
      break;
    }
    case 'meal':
      // En su plato, si está a la vista.
      treats.serve(corner.bowlX ?? farSpot(), scale);
      dog.remind('¡Comida! 🍽️', 2000);
      break;
    case 'hide': {
      const kind = TREAT_KINDS[Math.floor(Math.random() * TREAT_KINDS.length)];
      const margin = 90 * scale;
      let x = margin + Math.random() * (world.width - 2 * margin);
      if (Math.abs(x - dog.x) < 250 * scale) x = farSpot();
      treats.hide(x, scale, kind);
      break;
    }
    case 'laser':
      laserUntil = performance.now() + e.seconds * 1000;
      break;
    case 'command': {
      const ok = dog.command(e.cmd, e.chance);
      if (ok) {
        report('obeyed');
        const praise = ['¡Hecho! 🐾', '¡Listo, jefe!', mainView.species === 'cuy' ? '¿Así? 🐹' : '¿Así? 🐶', '¡Mírame!'];
        // Solo el globo: un aviso normal lo haría ladrar y deshacer la orden.
        bubble.say(e.cmd === 'bark' ? (mainView.species === 'cuy' ? '¡Cuy! ¡Cuy!' : '¡Guau! ¡Guau!') : e.cmd === 'stay' ? 'Quieto… 🧘 (no me muevo)' : e.cmd === 'sleep' ? 'Zzz… (te estoy mirando)' : praise[Math.floor(Math.random() * praise.length)], 2500);
        if (e.cmd === 'bark' && soundOn && !dnd) bark(2);
      } else {
        const confused = ['¿Eh? 🤔', '¿Qué cosa?', 'Mmm… no entendí 🙃'];
        bubble.say(confused[Math.floor(Math.random() * confused.length)], 2500);
      }
      break;
    }
    case 'hunt':
      if (e.on) startHunt();
      else hunt?.stop();
      break;
    case 'work':
      working = e.on;
      solo = e.on && e.solo;
      break;
    case 'keys':
      keysAt = performance.now();
      effort += e.n;
      mainView.desk.press(e.n);
      break;
    case 'meeting':
      dog.setInCall(e.on);
      break;
    case 'move-corner':
      startMoving();
      break;
    case 'treatRain':
      startTreatRain(e.seconds);
      break;
    case 'water': {
      remind(STR.water[Math.floor(Math.random() * STR.water.length)], 8000);
      waterAskedAt = performance.now();
      // Te da el ejemplo: aparece su plato (o su bebedero) y toma agua. Las gotas solas, únicamente si no tiene.
      if (corner.owns('water')) goDrink();
      else sprinkle(4);
      break;
    }
    case 'glass': {
      waterAskedAt = 0;
      // Te acompaña con un trago; si recién tomó (o cumpliste la meta), lo celebra.
      if (e.goal || treats.poured || !corner.owns('water') || performance.now() - drankAt < 4 * 60_000) {
        sprinkle(e.goal ? 7 : 3);
        dog.cheer();
      } else goDrink();
      break;
    }
    case 'drink':
      goDrink();
      if (!dog.visiting) bubble.say('¡Salud! 💧', 2200);
      break;
    case 'rest':
      dog.setResting(e.kind);
      corner.setSofa(e.kind === 'sofa');
      break;
    case 'toy':
      dog.askToy();
      break;
    case 'visit':
      visit = { how: e.how, until: performance.now() + 9000 };
      goVisit();
      break;
    case 'reminder':
      // Se queda hasta que hagas clic en el perro (o un minuto).
      remind(e.text.startsWith('📅') || e.text.startsWith('🔋') ? e.text : `⏰ ${e.text}`, 60_000);
      break;
    case 'notice':
      dog.remind(e.text, e.text.includes('\n') ? 12_000 : 9000);
      say(e.text);
      break;
    case 'settings':
      setSize(e.size);
      soundOn = e.sound;
      speakOn = e.speak;
      look.coat = e.coat;
      look.outfit = e.outfit;
      mainView.setLook(e.coat, e.outfit);
      mainView.setGear(e.head, e.gear);
      mainView.desk.kind = e.keyboard;
      surprises = e.surprises;
      mainView.setSpecies(e.species, e.cuyCoat);
      treats.species = e.species;
      setVoice(e.species);
      void mainView.setStyle(e.style);
      // Las cosas combinan con la mascota: en foto si es realista, dibujadas si es dibujo.
      treats.real = mainView.real;
      corner.set(e.corner, e.species, mainView.real);
      break;
    case 'eyes':
      // Regla 20-20-20: el globo se queda los 20 segundos y después da las gracias.
      remind('👀 Mira algo lejano por 20 segundos…', 20_000);
      setTimeout(() => dog.remind('¡Listo! Tus ojos te lo agradecen.', 3500), 20_500);
      break;
    case 'stretch':
      startRoutine();
      break;
    case 'breathe':
      startBreathing();
      break;
    case 'dnd':
      dnd = e.on;
      break;
    case 'timer':
      timerPill.set(e.endsAt, e.icon, e.label);
      break;
    case 'ambient':
      setAmbient(e.kind);
      break;
    case 'come':
      dog.comeTo(e.x);
      break;
    case 'mood':
      dog.setMood(e.joy, e.food);
      break;
    case 'ball':
      if (e.out && !ball) {
        // Cae desde arriba, lejos del perro, para que corra a buscarla.
        const x = dog.x < world.width / 2 ? world.width * 0.75 : world.width * 0.25;
        ball = new Ball(stage, x, 40, scale, mainView.real);
        ball.vx = (Math.random() - 0.5) * 300;
      } else if (!e.out && ball) {
        ball.remove();
        ball = null;
      }
      break;
  }
}

/** Le pediste que se asome o te dé un besito: apenas termine lo que está haciendo. */
let visit: { how: 'peek' | 'kiss'; until: number } | null = null;
function goVisit(): void {
  if (!visit) return;
  if (visit.how === 'peek' ? dog.peek() : dog.kiss()) visit = null;
  else if (performance.now() > visit.until) {
    visit = null;
    bubble.say('Ahora no puedo 🐾', 2200);
  }
}

/** Un lugar cerca, hacia donde mira si cabe. */
function nearSpot(): number {
  const margin = 110 * scale;
  const { taken } = corner.nook;
  const free = (x: number): boolean => x > margin && x < world.width - margin && !(taken && x > taken.left - 20 * scale && x < taken.right + 20 * scale);
  const [ahead, behind] = [1, -1].map((side) => dog.x + side * dog.facing * 170 * scale);
  return free(ahead) || !free(behind) ? Math.max(margin, Math.min(world.width - margin, ahead)) : behind;
}

/** Unas gotas de celebración sobre su cabeza. */
function sprinkle(n: number): void {
  const head = dog.headOffset();
  for (let i = 0; i < n; i++) fx.drop(head.x, head.y - 30 * scale, scale, i * 0.14);
}

/** Va a tomar agua: a su rincón si está siempre a la vista; si no, a un plato que aparece cerca. */
function goDrink(): void {
  if (mainView.species === 'cuy') {
    // El cuy, de su bebedero: en la orilla que le queda más cerca.
    const side = corner.waterX !== null ? corner.bottleSide : dog.x > world.width / 2 ? 1 : -1;
    treats.pour(bottleTip(side, world.width, scale), scale, corner.waterX !== null, side);
    return;
  }
  treats.pour(corner.waterX ?? nearSpot(), scale, corner.waterX !== null);
}

/** Se comió algo: cada cosa llena distinto; la salchicha es su favorita. */
function onAte(kind: TreatKind | 'meal' | 'water'): void {
  if (kind === 'water') return;
  if (kind === 'meal') {
    report('meal');
    dog.remind('¡Qué rico! Quedé lleno 😋', 4000);
    return;
  }
  report(`treat-${kind}` as PetReport);
  if (kind === 'sausage') {
    dog.remind(mainView.species === 'cuy' ? '¡Pimentón! ¡Mi favorito! 🫑' : '¡Salchicha! ¡Mi favorita! 🌭', 3500);
    const h = dog.headOffset();
    for (let i = 0; i < 3; i++) fx.heart(h.x, h.y - 22 * dog.scale, dog.scale);
  }
}

/** Un texto que sube y se desvanece. */
function pop(x: number, y: number, text: string): void {
  const el = document.createElement('div');
  el.className = 'pop';
  el.textContent = text;
  el.style.left = `${Math.round(x - 12)}px`;
  el.style.top = `${Math.round(y)}px`;
  el.addEventListener('animationend', () => el.remove());
  stage.appendChild(el);
}

/** Lluvia de premios: caen galletas cerca del perro y atrapa todas las que puede. */
let rain: { score: number; timer: number; endsAt: number } | null = null;
function startTreatRain(seconds: number): void {
  if (rain) return;
  rain = { score: 0, endsAt: performance.now() + seconds * 1000, timer: 0 };
  dog.remind(`🌧️ ¡Lluvia de premios! ${seconds} segundos`, 2500);
  const drop = (): void => {
    if (!rain) return;
    if (performance.now() > rain.endsAt) {
      // Espera a que caigan los últimos y da el resultado.
      window.setTimeout(finishTreatRain, 7000);
      return;
    }
    const margin = 70 * scale;
    // Cerca del perro, a un lado y al otro: que tenga que correr, pero que alcance.
    const reach = 330 * scale;
    const x = dog.x + (Math.random() < 0.5 ? -1 : 1) * (90 * scale + Math.random() * reach);
    const kinds: TreatKind[] = ['cookie', 'cookie', 'bone', 'sausage'];
    treats.spawn(Math.max(margin, Math.min(world.width - margin, x)), scale, kinds[Math.floor(Math.random() * kinds.length)], true);
    rain.timer = window.setTimeout(drop, 1000 + Math.random() * 900);
  };
  drop();
}

function finishTreatRain(): void {
  if (!rain) return;
  const score = rain.score;
  rain = null;
  let best = 0;
  try {
    best = Number(localStorage.getItem('pet.rainRecord') ?? 0);
    if (score > best) localStorage.setItem('pet.rainRecord', String(score));
  } catch {
    // Sin almacenamiento: no hay récord.
  }
  report('play');
  const caught = `Atrapé ${score} premio${score === 1 ? '' : 's'}`;
  remind(score > best && best > 0 ? `🏆 ¡Récord! ${caught}` : `¡${caught}!${best ? ` (récord: ${Math.max(best, score)})` : ''}`, 5000);
}

/** Caza de patos con el perro, de pimentones con el cuy. */
let hunt: Hunt | null = null;
/** Mientras se juega, la ventana recibe los clics en toda la pantalla. */
const hunting = (): boolean => hunt?.active ?? false;

function startHunt(): void {
  if (hunting()) return;
  hunt?.clear();
  const species = mainView.species;
  treats.species = species;
  if (routine) stopRoutine(false);
  endPress();
  bubble.dismiss();
  dog.remind(species === 'cuy' ? '¡Pimentones! ¡Yo me los como! 🫑' : '¡Patos! ¡Yo los busco! 🦆', 2200);
  bridge?.setHunting(true);
  hunt = new Hunt(stage, {
    species,
    real: mainView.real,
    scale,
    sound: soundOn && !dnd,
    say: (text, ms) => bubble.say(text, ms),
    landed: (x, k) => treats.spawnPrey(x, world.floorY, scale, k, preyArt(species, k, mainView.real)),
    fetching: () => treats.hunted,
    over: (r) => {
      treats.clearPrey();
      bridge?.setHunting(false);
      // De inmediato: que el escritorio no quede atrapando clics.
      interactive = false;
      bridge?.setInteractive(false);
      if (!r) return;
      const key = `pet.huntRecord.${species}`;
      let best = 0;
      try {
        best = Number(localStorage.getItem(key) ?? 0);
        if (r.score > best) localStorage.setItem(key, String(r.score));
      } catch {
        // Sin almacenamiento: no hay récord.
      }
      report('play');
      const what = species === 'cuy' ? (r.hits === 1 ? 'pimentón' : 'pimentones') : r.hits === 1 ? 'pato' : 'patos';
      const record = best > 0 && r.score > best ? '🏆 ¡Nuevo récord! ' : '';
      bubble.saidAt = 0;
      remind(`${record}${r.text}\n${r.hits} ${what} · ${r.score} puntos${best && !record ? `\n(récord: ${best})` : ''}`, 7000);
    },
  });
}

/** Premios al azar para "sorpresa". */
const TREAT_KINDS: TreatKind[] = ['cookie', 'bone', 'sausage'];

/** Juego de la pelota: cuenta las atrapadas seguidas, se cansa si son muchas y te pide otra. */
let fetches: number[] = [];
let inviteTimer: number | undefined;
function onFetched(): void {
  report('play');
  const now = performance.now();
  fetches = fetches.filter((t) => now - t < 4 * 60_000);
  fetches.push(now);
  const n = fetches.length;
  clearTimeout(inviteTimer);
  if (n >= 8) {
    fetches = [];
    dog.tire(45);
    remind('¡Uf, estoy agotado! Descansemos un ratito 😮‍💨', 5000);
    report('tired');
    return;
  }
  if (n === 3 || n === 5) dog.remind(`¡${n} seguidas! 🎾`, 2500);
  // Si no se la vuelves a tirar, te la pide.
  const id = ball?.throwId;
  inviteTimer = window.setTimeout(() => {
    if (ball && ball.throwId === id && ball.holder === 'none') remind('¡Otra vez! ¡Tírala! 🎾', 3000);
  }, 7000);
}

/** Puntero láser: un punto rojo en el suelo que sigue al cursor por unos segundos. */
let laserUntil = 0;
let laserX = 0;
const laserEl = document.createElement('div');
laserEl.className = 'laser';
stage.appendChild(laserEl);
function updateLaser(): void {
  const on = laserUntil > performance.now() && world.cursorKnown;
  laserEl.classList.toggle('on', on);
  if (!on) return;
  laserX = Math.max(20, Math.min(world.width - 20, world.cursorX));
  laserEl.style.transform = `translate(${Math.round(laserX)}px, ${Math.round(world.floorY - 5)}px)`;
}

/** El premio cae lejos del perro para que tenga que correr a buscarlo. */
function dropTreat(kind: TreatKind = 'bone', at?: number): void {
  if (at !== undefined && at > 20 && at < world.width - 20) {
    treats.spawn(at, scale, kind);
    return;
  }
  const margin = 60 * scale;
  const lo = margin;
  const hi = Math.max(lo, world.width - margin);
  let x = lo + Math.random() * (hi - lo);
  const minDist = Math.min(260 * scale, (hi - lo) / 3);
  if (Math.abs(x - dog.x) < minDist) {
    x = dog.x - lo > hi - dog.x ? dog.x - minDist : dog.x + minDist;
  }
  treats.spawn(Math.max(lo, Math.min(hi, x)), scale, kind);
}

/** Lejos del perro, del lado con más espacio. */
function farSpot(): number {
  const margin = 110 * scale;
  return dog.x < world.width / 2 ? world.width - margin : margin;
}

// ------------------------------------------------------------ puntero

let pressing = false;
let dragging = false;
let holdingBall = false;
let pressX = 0;
let pressY = 0;
let interactive = false;
let strokeAcc = 0;
let strokeCooldown = 0;
let lastCursorX = 0;
let lastCursorY = 0;

function setCursor(x: number, y: number): void {
  world.cursorX = x;
  world.cursorY = y;
  world.cursorKnown = true;
}

window.addEventListener('pointermove', (e) => {
  setCursor(e.clientX, e.clientY);
  if (holdingBall && ball) ball.dragTo(e.clientX, e.clientY, world.floorY);
  if (pressing && !dragging && Math.hypot(e.clientX - pressX, e.clientY - pressY) > 6) {
    dragging = true;
    dog.grab(pressX, pressY);
    bridge?.setDragging(true);
  }
});

window.addEventListener('pointerdown', (e) => {
  setCursor(e.clientX, e.clientY);
  if (moving) {
    e.preventDefault();
    stopMoving(e.button === 0);
    return;
  }
  if (hunting()) {
    e.preventDefault();
    if (e.button === 2) hunt?.stop();
    else if (e.button === 0) hunt?.shoot(e.clientX, e.clientY);
    return;
  }
  if (e.button === 0 && ball && ball.hitTest(e.clientX, e.clientY)) {
    // La pelota va primero: aunque la tenga el perro en la boca, se la puedes quitar.
    holdingBall = true;
    ball.grab();
    ball.dragTo(e.clientX, e.clientY, world.floorY);
    bridge?.setDragging(true);
    e.preventDefault();
    return;
  }
  if (!hitDog(e.clientX, e.clientY)) return;
  if (e.button === 2) {
    bridge?.showMenu();
    return;
  }
  if (e.button !== 0) return;
  pressing = true;
  dragging = false;
  pressX = e.clientX;
  pressY = e.clientY;
  e.preventDefault();
});

function endPress(): void {
  if (holdingBall) {
    holdingBall = false;
    ball?.throw();
    bridge?.setDragging(false);
    return;
  }
  if (!pressing) return;
  if (dragging) {
    dog.release();
    bridge?.setDragging(false);
  } else {
    if (routine) {
      stopRoutine(false);
      return endPressReset();
    }
    if (breakAskedAt && performance.now() - breakAskedAt < 120_000) {
      startRoutine();
      return endPressReset();
    }
    bubble.dismiss();
    dog.pet();
    report('pet');
    if (waterAskedAt && performance.now() - waterAskedAt < 120_000) {
      waterAskedAt = 0;
      report('drank');
    }
  }
  pressing = false;
  dragging = false;
}

function endPressReset(): void {
  pressing = false;
  dragging = false;
}

window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('pointerup', endPress);
window.addEventListener('pointercancel', endPress);
window.addEventListener('blur', endPress);

/** Decide si la ventana debe atrapar clics: solo cuando el cursor está sobre un perro o la pelota. */
function updateInteractivity(dt: number): void {
  const under = world.cursorKnown && !hunting() && !moving && hitDog(world.cursorX, world.cursorY);
  const overBall = world.cursorKnown && !!ball && ball.hitTest(world.cursorX, world.cursorY);
  const over = under || overBall;
  dog.hovering = under && !pressing;
  const want = hunting() || !!moving || pressing || holdingBall || over;
  if (want !== interactive) {
    interactive = want;
    bridge?.setInteractive(want);
  }
  document.body.style.cursor = dragging || holdingBall ? 'grabbing' : over ? 'grab' : '';

  // Pasar el cursor de un lado a otro sobre el perro también cuenta como caricia.
  const moved = Math.hypot(world.cursorX - lastCursorX, world.cursorY - lastCursorY);
  lastCursorX = world.cursorX;
  lastCursorY = world.cursorY;
  strokeCooldown = Math.max(0, strokeCooldown - dt);
  strokeAcc = Math.max(0, strokeAcc - 90 * dt);
  if (under && !pressing && !holdingBall && moved < 200) {
    strokeAcc += moved;
    if (strokeAcc > 240 && strokeCooldown === 0) {
      strokeAcc = 0;
      strokeCooldown = 2.5;
      dog.pet();
      report('pet');
    }
  }
}

// ------------------------------------------------------- mover su rincón

/** Mientras lo mueves: el velo que recibe el clic, y dónde estaba. */
let moving: { veil: HTMLElement; from: number; timer: number } | null = null;

function startMoving(): void {
  if (moving || hunting() || !corner.movable) return;
  const veil = Object.assign(document.createElement('div'), { className: 'move-veil' });
  stage.insertBefore(veil, stage.firstChild);
  // Si te arrepientes o te vas, no se queda atrapando clics.
  moving = { veil, from: corner.at, timer: window.setTimeout(() => stopMoving(false), 30_000) };
}

function stopMoving(keep: boolean): void {
  if (!moving) return;
  clearTimeout(moving.timer);
  moving.veil.remove();
  if (keep) bridge?.setCorner(corner.at);
  else corner.at = moving.from;
  moving = null;
  // De inmediato: que el escritorio no quede atrapando clics.
  interactive = false;
  bridge?.setInteractive(false);
}

// --------------------------------------------------------- trabaja contigo

let working = false;
/** Se lo pediste desde el menú: hace como que escribe aunque tú no lo hagas. */
let solo = false;
let keysAt = -1e9;
let burst = 0;
let nextKey = 0;

/** Teclas por segundo para sudar, y cuántas teclas seguidas son "harto". */
const FAST = 5.5;
const LONG_RUN = 300;
let fastFor = 0;
let nextSweat = 0;
let effort = 0;

function updateWork(now: number, dt: number): void {
  dog.setWorking(working && !hunting());
  const desk = mainView.desk;
  if (dog.atDesk && now - keysAt < 1500) {
    // Escribes muy rápido por un rato: le salta una gotita de sudor.
    if (desk.rate > FAST) fastFor += dt;
    else fastFor = Math.max(0, fastFor - dt * 2);
    if (fastFor > 2.5 && now > nextSweat) {
      nextSweat = now + 700 + Math.random() * 700;
      const h = dog.headOffset();
      const side = Math.random() < 0.5 ? -1 : 1;
      fx.sweat(h.x + side * 20 * scale, h.y - 6 * scale, scale, side);
    }
  } else fastFor = 0;
  // Paraste después de escribir harto: se estira o celebra contigo.
  if (effort > 0 && now - keysAt > 7000) {
    if (effort >= LONG_RUN && dog.atDesk && !solo) {
      const stretch = Math.random() < 0.5;
      dog.celebrateWork(stretch);
      if (!dnd) bubble.say(stretch ? 'Uf… ¿nos estiramos un poco? 🙆' : '¡Qué manera de avanzar! 🎉', 3500);
    }
    effort = 0;
  }
  if (!solo || !dog.atDesk || now - keysAt < 1500 || now < nextKey) return;
  // Ráfagas de teclas, con pausas para "pensar".
  if (burst <= 0) burst = 6 + Math.floor(Math.random() * 18);
  mainView.desk.press(1);
  burst--;
  nextKey = now + (burst > 0 ? 95 + Math.random() * 130 : 900 + Math.random() * 1800);
}

// --------------------------------------------------------------- ciclo

let last = performance.now();

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = (now - last) / 1000;
  // Con los perros quietos no hace falta dibujar a 60 cuadros por segundo.
  // (Las "z" del sueño flotan despacio: no justifican subir el ritmo.)
  const busy = treats.active || !!hunt || laserUntil > now || pressing || holdingBall || (ball?.moving ?? false) ||
    (fx.active && !dog.sleeping) || !!moving || corner.changing;
  const sleeping = dog.sleeping;
  // Trabajando pero sin teclear: tampoco.
  const calm = (dog.calm && !mainView.wardrobe.changing) || ((dog.atDesk || dog.inCall || dog.onPhone) && !mainView.desk.typing);
  // En movimiento, 60 como máximo: en pantallas de 120 Hz el doble no se nota y gasta el doble.
  const minStep = busy ? 1 / 60 : sleeping ? 1 / 15 : calm ? 1 / 30 : 1 / 60;
  if (elapsed < minStep - 0.004) return;
  last = now;
  const dt = Math.min(elapsed, 0.1);

  if (dragging) dog.dragTo(world.cursorX, world.cursorY, dt);
  treats.update(dt, world.floorY, scale);
  updateLaser();
  if (hunt) {
    hunt.update(dt, world.width, world.floorY, { x: world.cursorX, y: world.cursorY });
    if (!hunt.busy && !treats.hunted) hunt = null;
  }
  updateWork(now, dt);
  if (moving) corner.drag(world.cursorX, world.width, scale, mainView.species);
  corner.update(dt, world.width, world.floorY, scale, mainView.species, dog.bedIn, { bowl: treats.served, water: treats.poured }, dog.using, !!moving);
  // El globo no tapa el bebedero.
  const hung = treats.hung ?? (mainView.species === 'cuy' && corner.waterX !== null ? corner.bottleSide : null);
  bubble.keep = hung ? { side: hung, px: bottleRoom(scale) } : null;
  goVisit();
  mainView.bedLift = corner.lift;
  dog.surprises = surprises && !dnd && !working && !hunting() && !routine && !rain;
  dog.update(dt, world);
  ball?.update(dt, world.floorY, world.width);
  fx.update(dt);
  updateInteractivity(dt);

  mainView.render(now, world);

  timerPill.update(dog.x, world.floorY, dog.facing, scale);
}

window.addEventListener('resize', () => {
  measure();
  sizeCanvas();
});

/** De noche (22:00 a 6:00) está más dormilón. */
function updateNight(): void {
  const h = new Date().getHours();
  dog.night = h >= 22 || h < 6;
}
updateNight();
setInterval(updateNight, 60_000);

measure();
sizeCanvas();
dog.place(world.width * 0.72, world);

// Archivos arrastrados hacia el perro: se pone atento. (El soltado lo maneja el preload.)
window.addEventListener('dragenter', () => dog.curious());

/** Batería: el proceso principal decide cuándo avisar. */
function watchBattery(): void {
  const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener(t: string, f: () => void): void }> };
  void nav.getBattery?.().then((b) => {
    const send = (): void => bridge?.battery(b.level, b.charging);
    send();
    b.addEventListener('levelchange', send);
    b.addEventListener('chargingchange', send);
  }).catch(() => {});
}

if (bridge) {
  bridge.onEvent(handle);
  bridge.ready();
  watchBattery();
} else {
  setupDemo(handle);
  window.__pet = { dog, emit: handle, ball: () => ball, reports, hit: hitDog, video: () => mainView.video };
}

requestAnimationFrame(frame);
