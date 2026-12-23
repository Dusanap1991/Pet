/**
 * Siluetas de cada video (las genera scripts/clips/process.py). Se compilan en
 * un archivo aparte que dogvideo.ts carga cuando hace falta.
 */
import quieto from '../../assets/dog/quieto.mask.json';
import caminar from '../../assets/dog/caminar.mask.json';
import correr from '../../assets/dog/correr.mask.json';
import sentarse from '../../assets/dog/sentarse.mask.json';
import sentado from '../../assets/dog/sentado.mask.json';
import levantarse from '../../assets/dog/levantarse.mask.json';
import echado from '../../assets/dog/echado.mask.json';
import dormir from '../../assets/dog/dormir.mask.json';
import olfatear from '../../assets/dog/olfatear.mask.json';
import comer from '../../assets/dog/comer.mask.json';
import feliz from '../../assets/dog/feliz.mask.json';
import ladrar from '../../assets/dog/ladrar.mask.json';
import colgando from '../../assets/dog/colgando.mask.json';
import frente from '../../assets/dog/frente.mask.json';
import bostezar from '../../assets/dog/bostezar.mask.json';
import estirarse from '../../assets/dog/estirarse.mask.json';
import sacudirse from '../../assets/dog/sacudirse.mask.json';
import echarse from '../../assets/dog/echarse.mask.json';
import pararse from '../../assets/dog/pararse.mask.json';
import arrancar from '../../assets/dog/arrancar.mask.json';
import frenar from '../../assets/dog/frenar.mask.json';
import girar from '../../assets/dog/girar.mask.json';
import mirar from '../../assets/dog/mirar.mask.json';
import mirarSentado from '../../assets/dog/mirarSentado.mask.json';
import mirarEchado from '../../assets/dog/mirarEchado.mask.json';
import ladear from '../../assets/dog/ladear.mask.json';
import atrapar from '../../assets/dog/atrapar.mask.json';
import transitions from '../../assets/dog/transitions.json';
import hats from '../../assets/dog/gorro.json';
import type manifest from '../../assets/dog/manifest.json';

/** Silueta real del perro en cada cuadro (celdas de `cell` px) y dónde están su cabeza y su nariz. */
export interface Mask {
  cell: number;
  cols: number;
  rows: number;
  frames: string[];
  head: number[][];
  nose: number[][];
  /** Patas apoyadas en cada cuadro: [centro x, ancho]. */
  feet?: number[][][];
  /** Ancho del cuerpo cerca del suelo: [x0, x1]. */
  span?: number[][];
  /** Velocidad del suelo en cada cuadro (px/s), en los videos en que camina. */
  ground?: number[];
}

export type MaskTable = Record<keyof typeof manifest.clips, Mask>;

export const MASKS: MaskTable = {
  quieto, caminar, correr, sentarse, sentado, levantarse, echado, dormir, olfatear, comer, feliz, ladrar,
  colgando, frente, bostezar, estirarse, sacudirse, echarse, pararse,
  arrancar, frenar, girar, mirar, mirarSentado, mirarEchado, ladear, atrapar,
};

/** Cómo encadenar los videos (ver scripts/clips/transitions.py). */
export interface Transitions {
  /** Hay un dato cada tantos cuadros. */
  step: number;
  enter: Record<string, { f: number[]; d: string }>;
  stops: number[][];
  /** Punta del hocico en los videos con la cabeza abajo. */
  mouth: Record<string, number[][]>;
  /** Lo alto de la cabeza, en los videos en que la baja. */
  crown: Record<string, number[][]>;
  /** A qué pose representativa se parece cada cuadro. */
  near: Record<string, number[]>;
  /** Mallas de cada cambio: desde cuál (en flows.bin) y a qué cuadro lleva cada pose. */
  flows: Record<string, { at: number; to: number[] }>;
  /** Puntos de la malla y cuántos px vale cada paso. */
  grid: number[];
  unit: number;
}
export const TRANSITIONS: Transitions = transitions;

/** El gorro en cada cuadro: [x, y, milésimas de radián, tamaño %, lado que se ve %] (ver scripts/clips/gorro.py). */
export type HatTable = Record<keyof typeof manifest.clips, number[][]>;
export const HATS: HatTable = hats;
