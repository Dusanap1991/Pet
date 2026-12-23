/** Tipos compartidos entre el proceso principal, el preload y la ventana. */

export type PetSize = 's' | 'm' | 'l';
export type Coat = 'red' | 'blacktan' | 'chocolate' | 'cream' | 'dapple';
/** Qué mascota es. */
export type Species = 'dog' | 'cuy';
export type CuyCoat = 'tricolor' | 'canela' | 'dorado' | 'blanco' | 'negro' | 'gris';
export type Outfit = 'santa' | 'witch' | 'scarf' | null;
/** Lo que lleva en la cabeza, su teclado y su cama (se desbloquean subiendo de nivel). */
export type HeadKind = 'none' | 'bow' | 'flower' | 'cap' | 'crown';
export type KeyboardKind = 'pastel' | 'white' | 'black' | 'rgb' | 'retro';
export type BedKind = 'classic' | 'blue' | 'cloud' | 'royal';
/** Cómo descansa contigo en las pausas: con su manta, en su mini sofá o mirando el celular. */
export type RestKind = 'blanket' | 'sofa' | 'phone';
/** Sus cosas en el escritorio. */
export type CornerThing = 'bed' | 'bowl' | 'water' | 'toy';
export type DogStyle = '2d' | '3d' | 'photo';
export type DogCommand = 'sit' | 'lie' | 'spin' | 'bark' | 'stay' | 'shake' | 'yawn' | 'bow' | 'sleep' | 'look' | 'tilt';
export type Ambient = 'off' | 'rain' | 'waves' | 'brown';

/** Mensajes que el proceso principal le manda al perro. */
export type PetEvent =
  | { type: 'cursor'; x: number; y: number }
  | { type: 'away' }
  | { type: 'back'; awaySec: number }
  | { type: 'break-due'; minutes: number }
  | { type: 'focus-start'; minutes: number }
  | { type: 'focus-end'; completed: boolean; minutes: number }
  | { type: 'treat'; kind?: 'cookie' | 'bone' | 'sausage'; x?: number }
  | { type: 'meal' }
  | { type: 'command'; cmd: DogCommand; chance: number }
  | { type: 'treatRain'; seconds: number }
  | { type: 'hide' }
  /** Caza de patos (perro) o de pimentones (cuy). */
  | { type: 'hunt'; on: boolean }
  | { type: 'laser'; seconds: number }
  /** Trabaja contigo: `solo` = se lo pediste desde el menú y escribe por su cuenta. */
  | { type: 'work'; on: boolean; solo: boolean }
  /** Apretaste `n` teclas (no se sabe cuáles). */
  | { type: 'keys'; n: number }
  | { type: 'water' }
  /** Anotaste un vaso de agua (`goal`: con ese cumpliste la meta). */
  | { type: 'glass'; goal: boolean }
  /** Que tome agua ahora. */
  | { type: 'drink' }
  /** Empieza (o termina, con null) a descansar contigo. */
  | { type: 'rest'; kind: RestKind | null }
  /** Que juegue con su juguete. */
  | { type: 'toy' }
  /** Se asoma por la orilla de la pantalla, o te da un besito. */
  | { type: 'visit'; how: 'peek' | 'kiss' }
  | { type: 'reminder'; text: string }
  | { type: 'notice'; text: string }
  | {
      type: 'settings'; size: PetSize; sound: boolean; name: string; coat: Coat; outfit: Outfit; style: DogStyle; speak: boolean;
      /** Tu mascota, y de qué color si es un cuy. */
      species: Species; cuyCoat: CuyCoat;
      head: HeadKind; keyboard: KeyboardKind;
      /** Lentes al trabajar, audífonos en reuniones y gorro de dormir. */
      gear: boolean;
      /** De vez en cuando se asoma a verte o te da un besito. */
      surprises: boolean;
      /** Sus cosas: cuáles tiene, qué cama y dónde va (0 = izquierda, 1 = derecha), y si están siempre a la vista o aparecen cuando las necesita. */
      corner: { bed: BedKind; x: number; always: boolean; has: CornerThing[] };
    }
  /** Para mover su rincón arrastrándolo. */
  | { type: 'move-corner' }
  /** Empezó o terminó una reunión del calendario. */
  | { type: 'meeting'; on: boolean }
  | { type: 'eyes' }
  | { type: 'stretch' }
  | { type: 'ambient'; kind: Ambient }
  | { type: 'come'; x: number }
  | { type: 'breathe' }
  | { type: 'dnd'; on: boolean }
  | { type: 'timer'; endsAt: number | null; icon: string; label: string }
  | { type: 'mood'; joy: number; food: number }
  | { type: 'ball'; out: boolean };

/** Lo que el perro le cuenta al proceso principal (para el resumen del día y el ánimo). */
export type PetReport = 'pet' | 'treat' | 'play' | 'drank' | 'stretched' | 'treat-cookie' | 'treat-bone' | 'treat-sausage' | 'meal' | 'tired' | 'obeyed';

/** API que el preload expone en `window.pet`. */
export interface PetBridge {
  onEvent(cb: (e: PetEvent) => void): void;
  /** true = la ventana recibe clics (el cursor está sobre el perro). */
  setInteractive(on: boolean): void;
  /** Avisa que lo están arrastrando, para poder llevarlo a otra pantalla. */
  setDragging(on: boolean): void;
  /** Empezó o terminó la caza: mientras dura, Esc sirve para salir. */
  setHunting(on: boolean): void;
  /** Dejaste su rincón en otro lugar (0 a 1). */
  setCorner(x: number): void;
  /** Clic derecho sobre el perro: abre su menú. */
  showMenu(): void;
  report(kind: PetReport): void;
  battery(level: number, charging: boolean): void;
  ready(): void;
}

export const SIZE_SCALE: Record<PetSize, number> = { s: 0.9, m: 1.2, l: 1.6 };
