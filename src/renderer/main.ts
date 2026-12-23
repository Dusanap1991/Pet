import { SIZE_SCALE, type Coat, type CuyCoat, type DogStyle, type Species, type PetBridge, type PetEvent, type PetReport, type PetSize } from '../shared/types';
import { Ball } from './ball';
import type { DogVideo } from './dogvideo';
import { DogView } from './dogview';
import { FRIEND_SIZE, Friend } from './friend';
import { Hunt, preyArt } from './hunt';
import { TimerPill } from './timer';
import { DEMO_TASKBAR, setupDemo } from './demo';
import { type Dog, type DogHooks, type World } from './dog/dog';
import { bark, setAmbient, setVoice } from './sound';
import { STR } from './strings';
import { FOOD_NAME, Treats, type TreatKind } from './treats';

declare global {
  interface Window {
    pet?: PetBridge;
    /** Solo en la vista previa: acceso para pruebas. */
    __pet?: {
      dog: Dog; emit: (e: PetEvent) => void; ball: () => Ball | null; reports: PetReport[]; hit: (x: number, y: number) => boolean;
      video: () => DogVideo | null; friend: () => Friend | null;
    };
  }
}

const bridge = window.pet;
const demo = !bridge;
const stage = document.getElementById('stage') as HTMLDivElement;
const canvas = document.getElementById('dog') as HTMLCanvasElement;

/** ¿El punto cae sobre alguno de los perros? */
function hitDog(x: number, y: number): boolean {
  return !!viewAt(x, y);
}

/** El perro bajo el punto: primero el tuyo (está adelante), después el amigo. */
function viewAt(x: number, y: number): DogView | null {
  if (mainView.hit(x, y)) return mainView;
  if (friend && !friend.leaving && friend.view.hit(x, y)) return friend.view;
  return null;
}

let style: DogStyle = '2d';
const look: { coat: Coat; outfit: 'santa' | 'witch' | 'scarf' | null } = { coat: 'red', outfit: null };

const timerPill = new TimerPill(stage);
const treats = new Treats(stage);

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

/** Lo que un perro puede hacer con lo que hay en pantalla (premios, láser, pelota). */
function hooksFor(isFriend: boolean): (v: DogView) => DogHooks {
  return (v) => ({
    say: (text, ms) => v.bubble.say(text, ms),
    nearestTreat: (x, by) => treats.nearest(x, by),
    eatTreat: (t) => {
      const kind = treats.kindOf(t);
      const fromRain = treats.isRain(t);
      const prey = treats.isPrey(t);
      treats.remove(t);
      if (prey) {
        const s = v.dog.scale;
        if (treats.species === 'dog') hunt?.release(t.x, world.floorY - 60 * s);
        const h = v.dog.headOffset();
        v.fx.heart(h.x, h.y - 22 * s, s);
      }
      else if (fromRain && rain) {
        rain.score++;
        pop(t.x, world.floorY - 70 * v.dog.scale, `+${rain.score}`);
      }
      else if (!fromRain) onAte(kind, isFriend ? v : null);
    },
    // Esconder premios y la pelota son juegos con tu perro; el amigo lo acompaña.
    hiddenTreat: () => (isFriend ? null : treats.hiddenOne()),
    revealTreat: (t) => treats.reveal(t),
    laser: () => (laserUntil > performance.now() && world.cursorKnown ? { x: laserX } : null),
    ball: () => (isFriend ? null : ball),
    carryBall: (x, y) => ball?.carry(x, y),
    dropBall: (vx) => ball?.drop(vx),
    played: () => (isFriend ? undefined : onFetched()),
  });
}

const mainView = new DogView(stage, canvas, scale, hooksFor(false));
const dog = mainView.dog;
const fx = mainView.fx;
const bubble = mainView.bubble;

/** El segundo perro (si lo trajiste). */
let friend: Friend | null = null;

function setFriend(want: { name: string; coat: Coat; species: Species; cuyCoat: CuyCoat } | null): void {
  if (want && (!friend || friend.leaving)) {
    friend?.view.destroy();
    friend = new Friend(stage, scale, want.name, hooksFor(true));
    friend.view.setLook(want.coat, look.outfit);
    friend.view.setSpecies(want.species, want.cuyCoat);
    void friend.view.setStyle(style);
    friend.view.size();
    friend.dog.night = dog.night;
    friend.arrive(world, dog, performance.now());
  } else if (want && friend) {
    friend.name = want.name;
    friend.view.setLook(want.coat, look.outfit);
    friend.view.setSpecies(want.species, want.cuyCoat);
    void friend.view.setStyle(style);
  } else if (!want && friend && !friend.leaving) {
    friend.leave(performance.now());
  }
}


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
  friend?.view.size();
}

function setSize(size: PetSize): void {
  scale = SIZE_SCALE[size] ?? SIZE_SCALE.m;
  mainView.setScale(scale);
  friend?.view.setScale(scale * FRIEND_SIZE);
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
      friend?.dog.onAway();
      break;
    case 'back':
      dog.onBack(e.awaySec, STR.welcomeBack);
      friend?.dog.onBack(e.awaySec, '¡Volviste! 🐾');
      break;
    case 'break-due':
      remind(STR.breakDue(e.minutes));
      breakAskedAt = performance.now();
      break;
    case 'focus-start':
      dog.focusStart(STR.focusStart(e.minutes));
      friend?.dog.setFocus(true);
      break;
    case 'focus-end':
      dog.focusEnd(e.completed ? STR.focusEnd(e.minutes) : null);
      friend?.dog.setFocus(false);
      break;
    case 'treat': {
      const kind = e.kind ?? TREAT_KINDS[Math.floor(Math.random() * TREAT_KINDS.length)];
      dropTreat(kind, e.x);
      if (!e.kind) dog.remind(`Sorpresa: ¡${FOOD_NAME[mainView.species][kind]}!`, 2200);
      break;
    }
    case 'meal':
      treats.serve(farSpot(), scale);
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
        // El amigo a veces lo imita.
        const cmd = e.cmd;
        if (Math.random() < 0.6) window.setTimeout(() => friend && !friend.leaving && friend.dog.free && friend.dog.command(cmd, 0.8), 600);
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
    case 'treatRain':
      startTreatRain(e.seconds);
      break;
    case 'water': {
      remind(STR.water[Math.floor(Math.random() * STR.water.length)], 8000);
      waterAskedAt = performance.now();
      const head = dog.headOffset();
      for (let i = 0; i < 4; i++) fx.drop(head.x, head.y - 30 * scale, scale, i * 0.18);
      break;
    }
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
      style = e.style;
      mainView.setSpecies(e.species, e.cuyCoat);
      treats.species = e.species;
      setVoice(e.species);
      void mainView.setStyle(e.style);
      if (friend && !friend.leaving) void friend.view.setStyle(e.style);
      setFriend(e.friend ?? null);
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
      friend?.dog.setMood(e.joy, e.food);
      break;
    case 'ball':
      if (e.out && !ball) {
        // Cae desde arriba, lejos del perro, para que corra a buscarla.
        const x = dog.x < world.width / 2 ? world.width * 0.75 : world.width * 0.25;
        ball = new Ball(stage, x, 40, scale);
        ball.vx = (Math.random() - 0.5) * 300;
      } else if (!e.out && ball) {
        ball.remove();
        ball = null;
      }
      break;
  }
}

/** Se comió algo: cada cosa llena distinto; la salchicha es su favorita. */
function onAte(kind: TreatKind | 'meal', by: DogView | null = null): void {
  if (kind === 'meal') {
    report('meal');
    if (by) by.bubble.say('¡Qué rico! 😋', 3000);
    else dog.remind('¡Qué rico! Quedé lleno 😋', 4000);
    return;
  }
  report(`treat-${kind}` as PetReport);
  if (kind === 'sausage') {
    const v = by ?? mainView;
    const [food, fav] = mainView.species === 'cuy' ? ['¡Pimentón! 🫑', '¡Pimentón! ¡Mi favorito! 🫑'] : ['¡Salchicha! 🌭', '¡Salchicha! ¡Mi favorita! 🌭'];
    if (by) by.bubble.say(food, 2500);
    else dog.remind(fav, 3500);
    const h = v.dog.headOffset();
    for (let i = 0; i < 3; i++) v.fx.heart(h.x, h.y - 22 * v.dog.scale, v.dog.scale);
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
  const we = friend && !friend.leaving;
  const caught = we ? `Atrapamos ${score} premio${score === 1 ? '' : 's'}` : `Atrapé ${score} premio${score === 1 ? '' : 's'}`;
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
    scale,
    sound: soundOn && !dnd,
    say: (text, ms) => bubble.say(text, ms),
    landed: (x, k) => treats.spawnPrey(x, world.floorY, scale, k, preyArt(species, k)),
    over: (r) => {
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
/** El perro que agarraste o al que le hiciste clic. */
let pressed: DogView = mainView;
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
    pressed.dog.grab(pressX, pressY);
    bridge?.setDragging(true);
  }
});

window.addEventListener('pointerdown', (e) => {
  setCursor(e.clientX, e.clientY);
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
  const view = viewAt(e.clientX, e.clientY);
  if (!view) return;
  if (e.button === 2) {
    bridge?.showMenu();
    return;
  }
  if (e.button !== 0) return;
  pressed = view;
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
    pressed.dog.release();
    bridge?.setDragging(false);
  } else if (pressed !== mainView) {
    // El amigo solo se deja querer: los avisos y rutinas son cosa de tu perro.
    pressed.bubble.dismiss();
    pressed.dog.pet();
    report('pet');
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
  const under = world.cursorKnown && !hunting() ? viewAt(world.cursorX, world.cursorY) : null;
  const overBall = world.cursorKnown && !!ball && ball.hitTest(world.cursorX, world.cursorY);
  const over = !!under || overBall;
  dog.hovering = under === mainView && !pressing;
  if (friend) friend.dog.hovering = under === friend.view && !pressing;
  const want = hunting() || pressing || holdingBall || over;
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
      under.dog.pet();
      report('pet');
    }
  }
}

// --------------------------------------------------------------- ciclo

let last = performance.now();

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = (now - last) / 1000;
  // Con los perros quietos no hace falta dibujar a 60 cuadros por segundo.
  // (Las "z" del sueño flotan despacio: no justifican subir el ritmo.)
  const f = friend?.dog;
  const busy = treats.active || !!hunt || laserUntil > now || pressing || holdingBall || (ball?.moving ?? false) ||
    (fx.active && !dog.sleeping) || (!!friend && friend.view.fx.active && !f!.sleeping);
  const sleeping = dog.sleeping && (!f || f.sleeping);
  const calm = dog.calm && (!f || f.calm);
  // En movimiento, 60 como máximo: en pantallas de 120 Hz el doble no se nota y gasta el doble.
  const minStep = busy ? 1 / 60 : sleeping ? 1 / 15 : calm ? 1 / 30 : 1 / 60;
  if (elapsed < minStep - 0.004) return;
  last = now;
  const dt = Math.min(elapsed, 0.1);

  if (dragging) pressed.dog.dragTo(world.cursorX, world.cursorY, dt);
  treats.update(dt, world.floorY);
  updateLaser();
  if (hunt) {
    hunt.update(dt, world.width, world.floorY, { x: world.cursorX, y: world.cursorY });
    if (!hunt.busy && !treats.hunted) hunt = null;
  }
  dog.update(dt, world);
  if (friend) {
    friend.dog.update(dt, world);
    friend.update(dt, world, dog, now);
    friend.view.fx.update(dt);
    if (friend.done) {
      if (pressed === friend.view) endPressReset();
      friend.view.destroy();
      friend = null;
    }
  }
  ball?.update(dt, world.floorY, world.width);
  fx.update(dt);
  updateInteractivity(dt);

  // El amigo se dibuja primero: queda detrás de tu perro.
  friend?.view.render(now, world);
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
  if (friend) friend.dog.night = dog.night;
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
  window.__pet = { dog, emit: handle, ball: () => ball, reports, hit: hitDog, video: () => mainView.video, friend: () => friend };
}

requestAnimationFrame(frame);
