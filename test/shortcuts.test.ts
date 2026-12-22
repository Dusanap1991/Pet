import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refreshShortcutIcons, shortcutPaths } from '../src/main/shortcuts';

test('cambia el ícono solo de los accesos directos de esta app, y una sola vez', () => {
  const links: Record<string, { target: string; icon?: string }> = {
    a: { target: 'C:\\Pet\\Pet.exe' },
    otro: { target: 'C:\\Otra\\Pet.exe' },
    listo: { target: 'c:\\pet\\pet.exe', icon: 'C:\\d\\n.ico' },
  };
  const api = {
    exists: (f: string) => f in links || f === 'roto',
    read: (f: string) => {
      if (f === 'roto') throw new Error('ilegible');
      return links[f];
    },
    setIcon: (f: string, i: string) => {
      links[f].icon = i;
      return true;
    },
  };
  const run = (): number => refreshShortcutIcons(['roto', 'a', 'otro', 'listo', 'falta'], 'C:\\Pet\\Pet.exe', 'C:\\d\\n.ico', api);
  assert.equal(run(), 1);
  assert.equal(links.a.icon, 'C:\\d\\n.ico');
  assert.equal(links.otro.icon, undefined);
  assert.equal(run(), 0, 'la segunda vez no hay nada que cambiar');
  assert.equal(shortcutPaths('A', 'D').length, 3);
});
