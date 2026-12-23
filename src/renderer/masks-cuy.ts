/** Siluetas y transiciones del cuy (las generan scripts/clips/cuy_build.py y transitions.py). */
import quieto from '../../assets/cuy/quieto.mask.json';
import caminar from '../../assets/cuy/caminar.mask.json';
import correr from '../../assets/cuy/correr.mask.json';
import sentarse from '../../assets/cuy/sentarse.mask.json';
import sentado from '../../assets/cuy/sentado.mask.json';
import levantarse from '../../assets/cuy/levantarse.mask.json';
import echado from '../../assets/cuy/echado.mask.json';
import dormir from '../../assets/cuy/dormir.mask.json';
import olfatear from '../../assets/cuy/olfatear.mask.json';
import comer from '../../assets/cuy/comer.mask.json';
import feliz from '../../assets/cuy/feliz.mask.json';
import ladrar from '../../assets/cuy/ladrar.mask.json';
import colgando from '../../assets/cuy/colgando.mask.json';
import frente from '../../assets/cuy/frente.mask.json';
import bostezar from '../../assets/cuy/bostezar.mask.json';
import estirarse from '../../assets/cuy/estirarse.mask.json';
import sacudirse from '../../assets/cuy/sacudirse.mask.json';
import echarse from '../../assets/cuy/echarse.mask.json';
import pararse from '../../assets/cuy/pararse.mask.json';
import arrancar from '../../assets/cuy/arrancar.mask.json';
import frenar from '../../assets/cuy/frenar.mask.json';
import girar from '../../assets/cuy/girar.mask.json';
import mirar from '../../assets/cuy/mirar.mask.json';
import mirarSentado from '../../assets/cuy/mirarSentado.mask.json';
import mirarEchado from '../../assets/cuy/mirarEchado.mask.json';
import ladear from '../../assets/cuy/ladear.mask.json';
import atrapar from '../../assets/cuy/atrapar.mask.json';
import transitions from '../../assets/cuy/transitions.json';
import hats from '../../assets/cuy/gorro.json';
import type { HatTable, MaskTable, Transitions } from './masks';

export const MASKS: MaskTable = {
  quieto, caminar, correr, sentarse, sentado, levantarse, echado, dormir, olfatear, comer, feliz, ladrar,
  colgando, frente, bostezar, estirarse, sacudirse, echarse, pararse,
  arrancar, frenar, girar, mirar, mirarSentado, mirarEchado, ladear, atrapar,
};

export const TRANSITIONS: Transitions = transitions;

export const HATS: HatTable = hats;
