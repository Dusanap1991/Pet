import type { Coat } from './types';

/** Filtro con que el video del perro colorado toma cada pelaje. */
export const VIDEO_FILTER: Record<Coat, string> = {
  red: '',
  chocolate: 'brightness(0.62) saturate(0.85) hue-rotate(-6deg)',
  blacktan: 'brightness(0.42) contrast(1.25) saturate(0.6)',
  cream: 'brightness(1.32) saturate(0.5) sepia(0.2)',
  dapple: 'saturate(0.3) brightness(0.92) contrast(1.1)',
};
