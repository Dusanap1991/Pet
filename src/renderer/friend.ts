/**
 * El amigo: un segundo perro que vive con el tuyo. Tiene su propia rutina (pasea,
 * se sienta, duerme, corre a los premios) y además hace cosas con tu perro: lo va
 * a saludar, lo invita a jugar y lo persigue, corre a su lado cuando sale detrás
 * de la pelota y se echa junto a él cuando descansa.
 */
import type { Dog, DogHooks, World } from './dog/dog';
import { DogView } from './dogview';

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** Un poco más chico que tu perro, para distinguirlos de un vistazo. */
export const FRIEND_SIZE = 0.88;

type Plan =
  | { kind: 'visit'; x: number; until: number }
  | { kind: 'nap'; x: number; until: number }
  | { kind: 'flee'; at: number; until: number }
  | { kind: 'leave'; at: number };

export class Friend {
  readonly view: DogView;
  private socialT = rand(4, 7);
  private plan: Plan | null = null;
  /** Corre detrás de tu perro mientras este juega. */
  private following = false;
  private followT = 0;

  constructor(stage: HTMLElement, scale: number, public name: string, hooks: (view: DogView) => DogHooks) {
    this.view = new DogView(stage, null, scale * FRIEND_SIZE, hooks);
  }

  get dog(): Dog {
    return this.view.dog;
  }

  get leaving(): boolean {
    return this.plan?.kind === 'leave';
  }

  /** Llega desde un costado de la pantalla y va a saludar a tu perro. */
  arrive(world: World, main: Dog, now: number): void {
    const fromLeft = main.x > world.width / 2;
    this.dog.place(fromLeft ? 80 : world.width - 80, world);
    this.visit(main, world, now);
    this.view.bubble.say(`¡Hola! Soy ${this.name} 🐾`, 3500);
  }

  /** Se despide y se va (el que lo creó lo saca de la pantalla cuando `done` es true). */
  leave(now: number): void {
    this.view.bubble.say('¡Chao! 👋', 1500);
    this.plan = { kind: 'leave', at: now + 1500 };
  }

  get done(): boolean {
    return this.plan?.kind === 'leave' && performance.now() >= this.plan.at;
  }

  private visit(main: Dog, world: World, now: number): void {
    const s = this.dog.scale;
    const side = this.dog.x >= main.x ? 1 : -1;
    const x = Math.max(90 * s, Math.min(world.width - 90 * s, main.x + side * 150 * s));
    this.dog.walkTo(x);
    this.plan = { kind: 'visit', x, until: now + 15_000 };
  }

  update(dt: number, world: World, main: Dog, now: number): void {
    const f = this.dog;
    if (this.plan?.kind === 'leave') return;

    // Si levantas a uno, el otro se queda mirando.
    if (main.dragging) f.watch(main.x);
    if (f.dragging) main.watch(f.x);

    // Tu perro sale corriendo (pelota, "ven aquí", el cursor): el amigo va a su lado.
    if (main.playing && main.stateName !== 'bow' && (f.free || this.following)) {
      this.followT -= dt;
      if (this.followT <= 0) {
        this.followT = 0.9;
        this.following = true;
        this.plan = null;
        f.comeTo(main.x - main.facing * 120 * f.scale, main.x);
      }
    } else if (this.following && !main.playing) {
      this.following = false;
    }

    const plan = this.plan;
    if (plan && 'until' in plan && now > plan.until) this.plan = null;
    if (plan?.kind === 'visit' && f.stateName === 'idle' && Math.abs(f.x - plan.x) < 45 * f.scale) {
      // Llegó: se saludan.
      this.plan = null;
      f.greet(main.x);
      if (main.free) main.greet(f.x);
    } else if (plan?.kind === 'nap' && f.stateName === 'idle' && Math.abs(f.x - plan.x) < 45 * f.scale) {
      this.plan = null;
      f.rest(rand(25, 50));
    } else if (plan?.kind === 'flee' && now >= plan.at) {
      // Tras la reverencia del amigo, tu perro sale arrancando y el amigo lo persigue.
      this.plan = null;
      if (main.free) {
        const far = main.x < world.width / 2 ? world.width * rand(0.72, 0.88) : world.width * rand(0.12, 0.28);
        main.comeTo(far, f.x);
      }
    }

    // Cada tanto, hace algo con tu perro.
    this.socialT -= dt;
    if (this.socialT > 0 || this.plan || this.following || !f.free) return;
    this.socialT = rand(12, 26);
    const r = Math.random();
    if (main.resting) {
      if (r < 0.6) {
        // Se echa al lado.
        const side = f.x >= main.x ? 1 : -1;
        const x = Math.max(90 * f.scale, Math.min(world.width - 90 * f.scale, main.x + side * 170 * f.scale));
        f.walkTo(x);
        this.plan = { kind: 'nap', x, until: now + 15_000 };
      }
      return;
    }
    if (!main.free) return;
    if (r < 0.4) this.visit(main, world, now);
    else if (r < 0.7) {
      f.playChase(() => main.x, rand(4, 6));
      this.plan = { kind: 'flee', at: now + 850, until: now + 3000 };
    }
  }
}
