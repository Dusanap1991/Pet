/**
 * La mascota en pantalla (siempre una sola): su comportamiento (Dog) y cómo se ve (dibujo, 3D o
 * video), con sus efectos (corazones, "z", migas) y su globo de texto.
 */
import type { Coat, CuyCoat, DogStyle, HeadKind, Outfit, Species } from '../shared/types';
import { Bubble } from './bubble';
import { Dog, type DogHooks, type World } from './dog/dog';
import type { Dog3D } from './dog3d/dog3d';
import { Desk, drawnDesk, type DeskPlan } from './desk';
import { DogVideo } from './dogvideo';
import { Cuy } from './cuy/cuy';
import { Fx } from './fx';
import { Wardrobe, type FrontHead, type HatKind, type SideHead } from './gear';
import { VIDEO_FILTER } from '../shared/coats';
import { Fade, drawBlanket, drawPhone, drawPhoneGlow, drawPhonePaws } from './cozy';

// Caja del lienzo en unidades del perro; el origen es su punto de apoyo en el suelo.
const BOX_W = 330;
const BOX_H = 350;
const ORIGIN_X = 160;
const ORIGIN_Y = 222;

/** Color de las patitas dibujadas sobre el teclado: [pelo, contorno]. */
const DRAWN_PAW: Record<Coat, [string, string]> = {
  red: ['#b8693a', '#4a2614'],
  chocolate: ['#7b4a30', '#33190e'],
  blacktan: ['#c07a3e', '#1c1614'],
  cream: ['#ecd6ae', '#7a5a35'],
  dapple: ['#a9a4a3', '#3a3536'],
};
const CUY_PAW: [string, string] = ['#f3c4bd', '#a86f68'];

/** Cabezas dibujadas: el perro 2D y el cuy (en sus unidades). */
const DOG_FRONT: FrontHead = { gap: 19, top: -15, hat: 28, half: 22, earY: -2 };
const DOG_SIDE: SideHead = { eye: [6, 11], ear: [-7, 14], hat: 28 };
const CUY_FRONT: FrontHead = { gap: 22.8, top: -12, hat: 24, half: 18, earY: -4 };
const CUY_SIDE: SideHead = { eye: [5.1, 10.4], ear: [-9.5, 6], hat: 21 };
/** De frente en el video y en 3D, como parte de la distancia entre los ojos. */
const HEAD_RATIO = {
  dog: { top: -0.55, half: 0.96, earY: 0.05 },
  cuy: { top: -0.9, half: 0.86, earY: -0.32 },
  '3d': { top: -0.9, half: 0.88, earY: 0.1 },
} as const;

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
  /** Lo que eligió ponerse, y si usa lentes, audífonos y gorro de dormir. */
  private gear: { head: HeadKind; on: boolean } = { head: 'none', on: true };
  readonly wardrobe = new Wardrobe();
  /** Los disfraces de temporada que ya trae cada dibujo: se le sacan si lleva otra cosa. */
  private native: Outfit | undefined;
  private scale: number;
  private dpr = 1;
  private kind: Species = 'dog';
  private cuyCoat: CuyCoat = 'tricolor';
  /** El cuy dibujado (los pelajes que no tienen fotos, o con otro estilo). */
  private cuy: Cuy | null = null;
  private readonly videos: Partial<Record<Species, DogVideo>> = {};
  /** De qué pelaje son los videos del cuy que están cargados. */
  private cuyVideo: CuyCoat | null = null;
  private drawnAt = 0;
  /** Su manta y su celular, para las pausas. */
  private readonly blanket = new Fade(0.55, 0.22);
  private readonly phone = new Fade(0.4, 0.22);
  /** Cuánto sube al acostarse en lo que hay en su rincón (unidades). */
  bedLift = 13;
  /** Su teclado, para cuando trabaja contigo. */
  readonly desk = new Desk();
  /** Dónde va el gorro del perro realista (suavizado: que no tiemble con cada cuadro). */
  private hat: { x: number; y: number; a: number } | null = null;
  /** Los ojos en el último cuadro de frente. */
  private face: { x: number; y: number }[] | null = null;

  constructor(private readonly stage: HTMLElement, canvas: HTMLCanvasElement, scale: number, hooks: (view: DogView) => DogHooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.bubble = new Bubble(stage);
    this.scale = scale;
    this.dog = new Dog(scale, this.fx, hooks(this));
  }

  get species(): Species {
    return this.kind;
  }

  /** Cambia de mascota. Después hay que volver a poner el estilo (`setStyle`). */
  setSpecies(species: Species, coat: CuyCoat): void {
    this.kind = species;
    this.cuyCoat = coat;
    this.dog.reach = species === 'cuy' ? 68 : 86;
    this.dog.peekDip = species === 'cuy' ? 24 : 46;
    this.dog.kissZoom = species === 'cuy' ? 2.15 : 1.65;
  }

  /** Pone o saca el cuy dibujado. */
  private setDrawnCuy(on: boolean): void {
    const dog = this.dog;
    if (on) {
      this.cuy ??= new Cuy();
      this.cuy.setCoat(this.cuyCoat);
      this.cuy.wear = (ctx, front) => (front ? this.wardrobe.front(ctx, CUY_FRONT) : this.wardrobe.side(ctx, CUY_SIDE));
    } else if (this.cuy) {
      this.cuy = null;
      dog.headHint = null;
      dog.mouthHint = null;
    }
    dog.other = on;
  }

  get isPhoto(): boolean {
    return this.photo;
  }

  /** ¿Se ve realista? (el cuy blanco y el estilo 2D van dibujados, con sus cosas) */
  get real(): boolean {
    return this.wardrobe.real;
  }

  /** ¿El punto cae sobre el perro? En el estilo realista se usa la silueta del video. */
  hit(x: number, y: number): boolean {
    const { sink, lean, zoom } = this.dog.stage;
    if (sink > 0.5 || Math.abs(lean) > 0.01 || zoom > 1.01) {
      // Asomado o cerca de la pantalla: se busca el punto como si estuviera en su lugar.
      const dx = x - this.dog.x, dy = y - this.dog.y - sink * this.scale;
      const c = Math.cos(-lean) / zoom, s = Math.sin(-lean) / zoom;
      x = this.dog.x + dx * c - dy * s;
      y = this.dog.y + dx * s + dy * c;
    }
    if (this.cuy) return this.cuy.hit(x - this.dog.x, y - this.dog.y);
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
    this.native = undefined;
    this.videos.dog?.setFilter(VIDEO_FILTER[coat] ?? '');
  }

  setGear(head: HeadKind, on: boolean): void {
    this.gear = { head, on };
  }

  /** Qué se pone ahora: audífonos en una reunión, gorro de dormir de noche, su adorno o el disfraz de temporada. */
  private dress(dt: number): void {
    const { dog, look, gear } = this;
    const resting = dog.sleeping || (dog.bedIn > 0.5 && dog.stateName === 'lie');
    const cap = gear.on && dog.night && resting;
    const own: HatKind = cap ? 'nightcap' : gear.head !== 'none' ? gear.head : null;
    const phones = gear.on && dog.inCall;
    const drawnDog = !this.photo && !this.cuy;
    // El perro 2D y el 3D traen su propio gorro de temporada, con su estilo.
    const native: Outfit = look.outfit === 'scarf' || (drawnDog && !own && !phones) ? look.outfit : null;
    if (native !== this.native) {
      this.native = native;
      dog.setLook(look.coat, native);
      this.dog3d?.setLook(look.coat, native);
    }
    this.wardrobe.update(dt, { hat: own ?? (drawnDog || look.outfit === 'scarf' ? null : look.outfit), glasses: gear.on && dog.atDesk, phones });
  }

  async setStyle(wanted: DogStyle): Promise<void> {
    // El cuy blanco (y los otros estilos) van dibujados: no hay fotos.
    const drawn = this.kind === 'cuy' && (wanted !== 'photo' || this.cuyCoat === 'blanco');
    const style = drawn ? '2d' : wanted;
    this.setDrawnCuy(drawn);
    const dog = this.dog;
    this.photo = style === 'photo';
    // De frente se ve la cara al medio; el cuy dibujado se asoma con el hocico por delante.
    dog.peekIn = this.kind !== 'cuy' ? 0 : this.photo ? 16 : -14;
    this.wardrobe.real = this.desk.real = style !== '2d';
    dog.photo = this.photo;
    dog.wear = this.photo || style === '3d' ? null : (ctx, front) => (front ? this.wardrobe.front(ctx, DOG_FRONT) : this.wardrobe.side(ctx, DOG_SIDE));
    if (this.photo) {
      if (this.kind === 'cuy' && this.cuyVideo !== this.cuyCoat) {
        // Otro pelaje: se sueltan los videos del anterior.
        const old = this.videos.cuy;
        if (old && this.video === old) this.video = null;
        old?.destroy();
        this.cuyVideo = this.cuyCoat;
        this.videos.cuy = new DogVideo('cuy', this.cuyCoat === 'tricolor' ? '' : `${this.cuyCoat}/`);
      }
      const video = (this.videos[this.kind] ??= new DogVideo(this.kind));
      if (this.kind === 'dog') video.setFilter(VIDEO_FILTER[this.look.coat] ?? '');
      if (this.video !== video) this.video?.setVisible(false);
      this.video = video;
      dog.photoSpeeds = video.groundSpeeds();
      dog.photoGround = () => (this.photo && this.video ? this.video.groundNow() : null);
      dog.photoStop = () => (this.photo && this.video ? this.video.stopState() : 'no');
      dog.photoBusy = () => this.photo && !!this.video && this.video.busy(dog.facing);
      dog.photoFront = () => !this.video || this.video.facesFront;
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
      const c = document.createElement('canvas');
      c.className = 'dog3d';
      this.stage.insertBefore(c, this.canvas);
      this.canvas3d = c;
      this.dog3d = new Dog3D(c);
      this.native = undefined;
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
    const live = this.photo && this.video ? this.video : null;
    const plan = live ? live.deskPlan : drawnDesk(this.cuy ? 26 * dog.facing : 0);
    const deskScale = live ? live.deskScale(scale) : scale;
    const step = Math.min(0.05, this.drawnAt ? (now - this.drawnAt) / 1000 : 0.016);
    this.dress(step);
    this.desk.update(step, dog.atDesk && (!live || live.atFront), plan);
    // Con el teclado delante, la mascota queda un poco más arriba (más atrás).
    const rise = dog.dragging ? 0 : (plan.back + plan.depth + plan.thick) * deskScale * this.desk.show;
    // Y en su cama, sobre el cojín.
    const y = dog.y - rise - this.bedLift * scale * dog.bedIn;
    const { sink, lean, zoom } = dog.stage;
    const away = sink > 1 || zoom > 1.01 || Math.abs(lean) > 0.01;
    this.blanket.update(step, dog.covered && (!live || live.settled));
    this.phone.update(step, dog.onPhone && (!live || live.atFront));
    if (live) {
      live.update(dog.videoView(), dog.x, y, scale);
      // Sin un cuadro nuevo listo se deja lo que había: el perro nunca desaparece.
      if (!live.drawable) return;
    }
    const boxTransform = `translate(${dog.x - ORIGIN_X * scale}px, ${y + (sink - ORIGIN_Y) * scale}px)`;
    this.canvas.style.transform = boxTransform;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, BOX_W * scale, BOX_H * scale);
    ctx.translate(ORIGIN_X * scale, ORIGIN_Y * scale);
    ctx.rotate(lean);
    ctx.scale(zoom, zoom);
    if (this.cuy) {
      this.cuy.update(Math.min(0.1, this.drawnAt ? (now - this.drawnAt) / 1000 : 0.016), dog.petView());
      this.cuy.draw(ctx);
      dog.headHint = this.cuy.head();
      dog.mouthHint = this.cuy.mouth();
    } else if (live) {
      if (this.desk.show < 0.5 && !away) this.drawVideoShadow(live, world);
      live.draw(ctx, dog.x, y, this.desk);
      const lm = live.landmarks();
      const eyes = live.eyes();
      if (lm) {
        const f = dog.facing;
        // La inclinación sale de la línea entre lo alto de la cabeza y la nariz.
        const a = Math.max(-0.5, Math.min(0.9, Math.atan2(lm.nose.y - lm.head.y, Math.abs(lm.nose.x - lm.head.x) + 1) - 0.62));
        const tilt = eyes ? Math.atan2(eyes[1].y - eyes[0].y, eyes[1].x - eyes[0].x) : Math.abs(lm.nose.x - lm.head.x) < 12 * scale ? 0 : a * Math.sign(lm.nose.x - lm.head.x || f);
        const at = { x: eyes ? (eyes[0].x + eyes[1].x) / 2 - dog.x : lm.head.x - dog.x, y: lm.head.y - y, a: tilt };
        // En el aire se mueve rápido: el gorro lo sigue de cerca.
        const follow = dog.dragging || dog.stateName === 'fall' ? 0.8 : 0.3;
        const near = this.hat && Math.hypot(at.x - this.hat.x, at.y - this.hat.y) < 26 * scale;
        this.hat = near ? { x: this.hat!.x + (at.x - this.hat!.x) * follow, y: this.hat!.y + (at.y - this.hat!.y) * follow, a: this.hat!.a + (at.a - this.hat!.a) * 0.2 } : at;
        ctx.save();
        ctx.translate(this.hat.x, this.hat.y + 3.2 * scale);
        ctx.rotate(this.hat.a);
        ctx.scale(!eyes && lm.nose.x < lm.head.x ? -1 : 1, 1);
        this.wardrobe.hat(ctx, 25 * scale, 3.4 * scale, !!eyes);
        ctx.restore();
        if (eyes) this.face = eyes.map((e) => ({ x: e.x - dog.x, y: e.y - y - this.desk.bob * deskScale }));
        else if (!this.wardrobe.changing) this.face = null;
        if (this.face) this.drawFace(this.face, HEAD_RATIO[this.kind]);
      }
      if (lm) {
        // Globos y corazones sobre la cabeza real; la pelota y las migas, en la boca real.
        dog.headHint = { x: lm.head.x - dog.x, y: lm.head.y - y + 14 * scale };
        dog.mouthHint = { x: lm.nose.x - dog.x - 6 * scale * dog.facing, y: lm.nose.y - y + 7 * scale };
      }
    } else if (this.dog3d && dog.style3d && this.canvas3d) {
      this.canvas3d.style.transformOrigin = `${ORIGIN_X * scale}px ${ORIGIN_Y * scale}px`;
      this.canvas3d.style.transform = `${boxTransform} rotate(${lean}rad) scale(${zoom})`;
      this.dog3d.render(dog.view3d());
      const h = this.dog3d.headPoints();
      const px = ([x, yy]: [number, number]): { x: number; y: number } => ({ x: x * scale, y: yy * scale });
      const face = h.eyes.map(px).sort((a, b) => a.x - b.x);
      if (Math.abs(face[1].x - face[0].x) > 9 * scale) this.drawFace(face, HEAD_RATIO['3d']);
      const top = px(h.top);
      ctx.save();
      ctx.translate(top.x, top.y);
      ctx.scale(dog.facing, 1);
      this.wardrobe.hat(ctx, 27 * scale, 2 * scale);
      ctx.restore();
    } else {
      dog.draw(ctx);
    }
    this.drawCozy(now / 1000, plan, deskScale, live);
    if (this.desk.show > 0) this.drawDesk(plan, deskScale, live);
    this.drawnAt = now;
    this.fx.draw(ctx);
    const head = dog.headOffset();
    const hx = head.x * zoom, hy = (head.y - 22 * scale) * zoom;
    this.bubble.update(now, dog.x + hx * Math.cos(lean) - hy * Math.sin(lean), y + sink * scale + hx * Math.sin(lean) + hy * Math.cos(lean), world.width);
  }

  /** La manta sobre el lomo y el celular entre las patas. */
  private drawCozy(t: number, plan: DeskPlan, deskScale: number, live: DogVideo | null): void {
    const { ctx, dog, scale, kind } = this;
    if (this.blanket.at > 0) {
      ctx.save();
      ctx.scale(live ? live.heading : dog.facing, 1);
      drawBlanket(ctx, kind, scale, this.blanket.at, t, this.real);
      ctx.restore();
    }
    const show = this.phone.at;
    if (show <= 0) return;
    const x = live ? undefined : plan.cx;
    drawPhoneGlow(ctx, kind, scale, show, t);
    drawPhone(ctx, kind, scale, show, t, this.real, x);
    if (live) {
      // Las patas, por delante: lo sujetan.
      ctx.save();
      ctx.scale(deskScale, deskScale);
      live.drawPaws(ctx, this.desk, true);
      ctx.restore();
    } else {
      const [fur, line] = this.cuy ? CUY_PAW : DRAWN_PAW[this.look.coat];
      drawPhonePaws(ctx, kind, scale, show, plan.cx, fur, line);
    }
  }

  /** Lentes y audífonos sobre los ojos de verdad. */
  private drawFace(eyes: { x: number; y: number }[], r: { top: number; half: number; earY: number }): void {
    const { ctx } = this;
    const [a, b] = eyes;
    const gap = Math.hypot(b.x - a.x, b.y - a.y);
    ctx.save();
    ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    this.wardrobe.front(ctx, { gap, top: r.top * gap, half: r.half * gap, earY: r.earY * gap, hat: 0 }, false);
    ctx.restore();
  }

  /** El teclado tapa los pies; las patas delanteras van encima, sobre las teclas. */
  private drawDesk(plan: DeskPlan, k: number, live: DogVideo | null): void {
    const { ctx, desk } = this;
    ctx.save();
    ctx.scale(k, k);
    desk.draw(ctx, plan);
    if (live) {
      desk.drawPawShadows(ctx, plan);
      live.drawPaws(ctx, desk);
    } else {
      const [fur, line] = this.cuy ? CUY_PAW : DRAWN_PAW[this.look.coat];
      desk.drawPaws(ctx, plan, fur, line);
    }
    ctx.restore();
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
}
