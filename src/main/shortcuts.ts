/**
 * Windows: el ícono del programa quedó grabado al instalarlo y la actualización no lo
 * toca. Lo que se ve, en realidad, es el ícono de los accesos directos: esos sí se
 * pueden cambiar. Este archivo no depende de Electron para poder probarlo.
 */
import * as path from 'node:path';

/** Dónde pueden estar los accesos directos de la app. */
export function shortcutPaths(appData: string, desktop: string, name = 'Pet'): string[] {
  return [
    path.join(desktop, `${name}.lnk`),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${name}.lnk`),
    path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar', `${name}.lnk`),
  ];
}

export interface LinkApi {
  exists(file: string): boolean;
  read(file: string): { target: string; icon?: string };
  /** Cambia solo el ícono. */
  setIcon(file: string, icon: string): boolean;
}

/** Pone `icon` en los accesos directos que apuntan a esta app. Devuelve cuántos cambió. */
export function refreshShortcutIcons(files: string[], exe: string, icon: string, api: LinkApi): number {
  let changed = 0;
  for (const file of files) {
    try {
      if (!api.exists(file)) continue;
      const link = api.read(file);
      // Solo los nuestros: otro programa podría llamarse igual.
      if (link.target.toLowerCase() !== exe.toLowerCase() || link.icon?.toLowerCase() === icon.toLowerCase()) continue;
      if (api.setIcon(file, icon)) changed++;
    } catch {
      // Un acceso directo que no se puede leer o cambiar se deja como está.
    }
  }
  return changed;
}
