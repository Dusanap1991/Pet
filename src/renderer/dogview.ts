/**
 * Un perro en pantalla: su comportamiento (Dog) y cómo se ve (dibujo, 3D o
 * video), con sus efectos (corazones, "z", migas) y su globo de texto. Así puede
 * haber más de un perro: el tuyo y su amigo.
 */
import type { Coat, DogStyle, Outfit } from '../shared/types';
import { Bubble } from './bubble';
import { Dog, type DogHooks, type World } from './dog/dog';
import type { Dog3D } from './dog3d/dog3d';
import { DogVideo } from './dogvideo';
import { Fx } from './fx';

// Caja del lienzo en unidades del perro; el origen es su punto de apoyo en el suelo.
const BOX_W = 330;
const BOX_H = 300;
const ORIGIN_X = 160;
const ORIGIN_Y = 210;

/**
 * El video es de un perro colorado: para otros pelajes se le cambia el color.
 * No queda perfecto, pero se distinguen bien los dos perros.
 */
const VIDEO_FILTER: Record<Coat, string> = {
  red: '',
  chocolate: 'brightness(0.62) saturate(0.85) hue-rotate(-6deg)',
  blacktan: 'brightness(0.42) contrast(1.25) saturate(0.6)',
  cream: 'brightness(1.32) saturate(0.5) sepia(0.2)',
  dapple: 'saturate(0.3) brightness(0.92) contrast(1.1)',
};

export class DogView {
  readonly dog: Dog;
  readonly fx = new Fx();
  readonly bubble: Bubble;
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  video: DogVideo | null = null;
  private photo = false;
  private dog3d: Dog3D | null = null;
  private canvas3d: HTMLCanvasElement | null = null;
  private want3d = false;
  private loading3d = false;
  private look: { coat: Coat; outfit: Outfit } = { coat: 'red', outfit: null };
  private scale: number;
  private dpr = 1;
  private gone = false;

  /**
   * `canvas`: el lienzo de este perro (si no se da, se crea uno detrás de todo,
   * para que el amigo quede por detrás de tu perro).
   */
  constructor(private readonly stage: HTMLElement, canvas: HTMLCanvasElement | null, scale: number, hooks: (view: DogView) => DogHooks) {
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'dog-canvas';
      stage.insertBefore(canvas, stage.firstChild);
    }
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.bubble = new Bubble(stage);
    this.scale = scale;
    this.dog = new Dog(scale, this.fx, hooks(this));
  }

  get isPhoto(): boolean {
    return this.photo;
  }

  /** ¿El punto cae sobre el perro? En el estilo realista se usa la silueta del video. */
  hit(x: number, y: number): boolean {
    if (this.gone) return false;
    return this.photo && this.video ? this.video.hitTest(x, y) : this.dog.hitTest(x, y);
  }

  setScale(scale: number): void {
    this.scale = scale;
    this.dog.setScale(scale);
    this.size();
  }

  size(): void {
    this.dpr = window.devicePixelRatio || 1;
    const w = BOX_W * this.scale;
    const h = BOX_H * this.scale;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    if (this.dog3d && this.canvas3d) {
      this.canvas3d.style.width = `${w}px`;
      this.canvas3d.style.height = `${h}px`;
      this.dog3d.resize({ w: BOX_W, h: BOX_H, originX: ORIGIN_X, originY: ORIGIN_Y }, this.scale, this.dpr);
    }
  }

  setLook(coat: Coat, outfit: Outfit): void {
    this.look = { coat, outfit };
    this.dog.setLook(coat, outfit);
    this.dog3d?.setLook(coat, outfit);
    this.video?.setFilter(VIDEO_FILTER[coat] ?? '');
  }

  async setStyle(style: DogStyle): Promise<void> {
    if (this.gone) return;
    const dog = this.dog;
    this.photo = style === 'photo';
    dog.photo = this.photo;
    if (this.photo && !this.video) {
      this.video = new DogVideo(this.stage, this.canvas, '../assets/dog/');
      this.video.setFilter(VIDEO_FILTER[this.look.coat] ?? '');
      dog.photoSpeeds = DogVideo.groundSpeeds();
      dog.photoGround = () => (this.photo && this.video ? this.video.groundNow() : null);
      dog.photoStop = () => (this.photo && this.video ? this.video.stopState() : 'no');
      dog.photoBusy = () => this.photo && !!this.video && this.video.busy(dog.facing);
      dog.photoHang = () => this.video?.hangHeight() ?? null;
    }
    this.video?.setVisible(this.photo);
    this.want3d = style === '3d';
    dog.style3d = this.want3d && !!this.dog3d;
    if (!this.want3d) {
      if (this.canvas3d) this.canvas3d.style.display = 'none';
      return;
    }
    if (this.dog3d) {
      this.canvas3d!.style.display = '';
      dog.style3d = true;
      return;
    }
    if (this.loading3d) return;
    this.loading3d = true;
    try {
      const { Dog3D } = await import('./dog3d/dog3d');
      if (this.gone) return;
      const c = document.createElement('canvas');
      c.className = 'dog3d';
      this.stage.insertBefore(c, this.canvas);
      this.canvas3d = c;
      this.dog3d = new Dog3D(c);
      this.dog3d.setLook(this.look.coat, this.look.outfit);
      this.size();
      dog.style3d = this.want3d;
      if (!this.want3d) c.style.display = 'none';
    } catch (err) {
      // Sin WebGL (o si algo falla): se queda el dibujo 2D.
      console.error('No se pudo iniciar el 3D:', err);
      this.canvas3d?.remove();
      this.canvas3d = null;
      this.dog3d = null;
      dog.style3d = false;
    } finally {
      this.loading3d = false;
    }
  }

  /** Dibuja el cuadro: ubica el lienzo, el video o el 3D, los efectos y el globo. */
  render(now: number, world: World): void {
    const { dog, ctx, scale } = this;
    const boxTransform = `translate(${dog.x - ORIGIN_X * scale}px, ${dog.y - ORIGIN_Y * scale}px)`;
    this.canvas.style.transform = boxTransform;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, BOX_W * scale, BOX_H * scale);
    ctx.translate(ORIGIN_X * scale, ORIGIN_Y * scale);
    if (this.photo && this.video) {
      this.video.update(dog.videoView(), dog.x, dog.y, scale);
      this.drawVideoShadow(this.video, world);
      const lm = this.video.landmarks();
      if (lm) {
        // Globos y corazones sobre la cabeza real; la pelota y las migas, en la boca real.
        dog.headHint = { x: lm.head.x - dog.x, y: lm.head.y - dog.y + 14 * scale };
        dog.mouthHint = { x: lm.nose.x - dog.x - 6 * scale * dog.facing, y: lm.nose.y - dog.y + 7 * scale };
      }
    } else if (this.dog3d && dog.style3d && this.canvas3d) {
      this.canvas3d.style.transform = boxTransform;
      this.dog3d.render(dog.view3d());
    } else {
      dog.draw(ctx);
    }
    this.fx.draw(ctx);
    const head = dog.headOffset();
    this.bubble.update(now, dog.x + head.x, dog.y + head.y - 22 * scale, world.width);
  }

  /** Sombra del perro realista: una suave bajo el cuerpo y una más oscura bajo cada pata apoyada. */
  private drawVideoShadow(v: DogVideo, world: World): void {
    const { ctx, dog, scale } = this;
    const sh = v.shadow();
    if (!sh) return;
    const lift = Math.max(0, world.floorY - dog.y);
    const air = Math.min(1, lift / (110 * scale));
    if (air >= 1) return;
    const fade = 1 - air;
    const gy = world.floorY - dog.y - 1 * scale;
    const soft = (cx: number, rx: number, ry: number, alpha: number): void => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(30,22,16,${alpha})`);
      g.addColorStop(0.55, `rgba(30,22,16,${alpha * 0.55})`);
      g.addColorStop(1, 'rgba(30,22,16,0)');
      ctx.save();
      ctx.translate(cx - dog.x, gy);
      ctx.scale(rx, ry);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    const width = Math.max(20 * scale, sh.x1 - sh.x0);
    soft((sh.x0 + sh.x1) / 2, (width / 2) * (1 - 0.25 * air), 5.5 * scale * (1 - 0.3 * air), 0.3 * fade);
    for (const f of sh.feet) soft(f.x, Math.max(6 * scale, f.w * 0.9), 2.6 * scale, 0.42 * fade);
  }

  /** Lo saca de la pantalla (cuando se va el amigo). */
  destroy(): void {
    this.gone = true;
    this.video?.destroy();
    this.video = null;
    this.dog3d?.dispose();
    this.dog3d = null;
    this.canvas3d?.remove();
    this.canvas3d = null;
    this.canvas.remove();
    this.bubble.destroy();
  }
}
