/** Todo lo que sabe hacer, para pedírselo desde la galería de movimientos. */
import type { DogCommand, RestKind, Species } from '../shared/types';
import { commandMenu } from './training';

export type MoveId =
  | `cmd:${DogCommand}`
  | `rest:${RestKind}`
  | 'toy' | 'peek' | 'kiss' | 'come' | 'work' | 'drink' | 'meal' | 'hide' | 'ball' | 'laser' | 'hunt' | 'rain';

/** Con qué objeto se ve en la tarjeta. */
export type MoveProp = 'water' | 'meal' | 'blanket' | 'sofa' | 'phone' | 'keyboard' | 'ball' | 'toy';

export interface Move {
  id: MoveId;
  icon: string;
  label: string;
  /** Video que se ve en la tarjeta. */
  clip: string;
  prop?: MoveProp;
  /** Se ve asomado desde abajo, o bien cerca. */
  view?: 'peek' | 'close';
  /** Por qué todavía no se puede. */
  locked?: string;
}

export interface MoveGroup {
  title: string;
  moves: Move[];
}

export interface MovesOptions {
  species: Species;
  trainingPoints: number;
  /** Lo que tiene: sin cama no hay sofá, y sin juguete no juega con él. */
  showBed: boolean;
  showToy: boolean;
}

const COMMAND_CLIP: Record<DogCommand, string> = {
  sit: 'sentarse', lie: 'echarse', stay: 'quieto', look: 'frente', spin: 'girar', bark: 'ladrar',
  shake: 'sacudirse', tilt: 'ladear', yawn: 'bostezar', bow: 'estirarse', sleep: 'dormir',
};

/** "🪑 Siéntate" → ["🪑", "Siéntate"]. */
function split(label: string): [string, string] {
  const at = label.indexOf(' ');
  return [label.slice(0, at), label.slice(at + 1)];
}

export function movesFor({ species, trainingPoints, showBed, showToy }: MovesOptions): MoveGroup[] {
  const cuy = species === 'cuy';
  return [
    {
      title: 'Contigo',
      moves: [
        { id: 'kiss', icon: '💋', label: 'Dame un besito', clip: 'frente', view: 'close' },
        { id: 'peek', icon: '👀', label: 'Asómate a verme', clip: 'frente', view: 'peek' },
        { id: 'come', icon: '🐾', label: 'Ven aquí', clip: 'correr' },
        { id: 'drink', icon: '💧', label: 'Toma agua', clip: 'comer', prop: 'water' },
        { id: 'work', icon: '⌨️', label: 'Ponte a trabajar', clip: 'frente', prop: 'keyboard' },
      ],
    },
    {
      title: 'Descansar (5 min)',
      moves: [
        { id: 'rest:blanket', icon: '🛏️', label: 'Con su manta', clip: 'dormir', prop: 'blanket' },
        { id: 'rest:sofa', icon: '🛋️', label: 'En su sofá', clip: 'echado', prop: 'sofa', ...(showBed ? {} : { locked: 'Le quitaste la cama' }) },
        { id: 'rest:phone', icon: '📱', label: 'Con el celular', clip: 'frente', prop: 'phone' },
      ],
    },
    {
      title: 'Órdenes',
      moves: commandMenu(trainingPoints, species).map(({ cmd, label, known }) => {
        const [icon, text] = split(label);
        const lock = known ? null : /^(.*) \((nivel .*)\)$/.exec(text);
        return {
          id: `cmd:${cmd}` as const,
          icon,
          label: lock ? lock[1] : text,
          clip: COMMAND_CLIP[cmd],
          ...(known ? {} : { locked: `Falta: ${lock?.[2] ?? 'entrenar'}` }),
        };
      }),
    },
    {
      title: 'Jugar y comer',
      moves: [
        { id: 'ball', icon: '🎾', label: 'Pelota', clip: 'atrapar', prop: 'ball' },
        { id: 'toy', icon: cuy ? '🧶' : '🦴', label: 'Su juguete', clip: 'feliz', prop: 'toy', ...(showToy ? {} : { locked: 'Se lo quitaste' }) },
        { id: 'laser', icon: '🔴', label: 'Puntero láser', clip: 'arrancar' },
        { id: 'hunt', icon: cuy ? '🫑' : '🦆', label: cuy ? 'Caza de pimentones' : 'Caza de patos', clip: 'mirar' },
        { id: 'rain', icon: '🌧️', label: 'Lluvia de premios', clip: 'feliz' },
        { id: 'hide', icon: '👃', label: 'Buscar un premio', clip: 'olfatear' },
        { id: 'meal', icon: '🍽️', label: 'Servir comida', clip: 'comer', prop: 'meal' },
      ],
    },
  ];
}

/** El movimiento con ese id, si existe y ya lo sabe hacer. */
export function findMove(id: unknown, options: MovesOptions): Move | null {
  const move = movesFor(options).flatMap((g) => g.moves).find((m) => m.id === id);
  return move && !move.locked ? move : null;
}

const ORDER: RestKind[] = ['blanket', 'sofa', 'phone'];

/** Cómo descansa la próxima vez: va cambiando. Sin cama no hay sofá. */
export function nextRest(last: RestKind | null, showBed: boolean): RestKind {
  const next = ORDER[(ORDER.indexOf(last as RestKind) + 1) % ORDER.length];
  return next === 'sofa' && !showBed ? 'phone' : next;
}
