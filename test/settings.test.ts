import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, loadSettings, sanitizeSettings, saveSettings } from '../src/main/settings';

test('descarta valores inválidos y conserva los válidos', () => {
  assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings('x'), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings({ size: 'xl', breakReminders: 'si', breakEveryMin: 9999 }), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings({ size: 'l', breakReminders: false, breakEveryMin: 30, waterEveryMin: 60 }), {
    ...DEFAULT_SETTINGS,
    size: 'l',
    breakReminders: false,
    breakEveryMin: 30,
    waterEveryMin: 60,
  });
});

test('guarda y vuelve a leer; un archivo inexistente da los valores por defecto', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pet-'));
  const file = join(dir, 'nested', 'settings.json');
  assert.deepEqual(loadSettings(file), DEFAULT_SETTINGS);
  const saved = { ...DEFAULT_SETTINGS, size: 's' as const, breakEveryMin: 90, waterReminders: false };
  saveSettings(file, saved);
  assert.deepEqual(loadSettings(file), saved);
});

test('cuándo trabaja contigo: solo valores conocidos', () => {
  assert.equal(sanitizeSettings({}).workMode, 'apps');
  assert.equal(sanitizeSettings({ workMode: 'off' }).workMode, 'off');
  assert.equal(sanitizeSettings({ workMode: 'xyz' }).workMode, 'apps');
});

test('la segunda mascota ya no existe: lo guardado de antes se descarta', () => {
  const s = sanitizeSettings({ friend: true, friendName: 'Canela', friendSpecies: 'cuy' });
  assert.ok(!Object.keys(s).some((k) => k.startsWith('friend')));
});

test('la mascota puede ser perro o cuy, cada una con sus colores', () => {
  assert.equal(DEFAULT_SETTINGS.species, 'dog');
  const s = sanitizeSettings({ species: 'cuy', cuyCoat: 'negro' });
  assert.deepEqual([s.species, s.cuyCoat], ['cuy', 'negro']);
  const bad = sanitizeSettings({ species: 'gato', cuyCoat: 'verde' });
  assert.deepEqual([bad.species, bad.cuyCoat], ['dog', 'tricolor']);
});

test('sus cosas: solo acepta lo que existe y una posición dentro de la pantalla', () => {
  const ok = sanitizeSettings({ head: 'crown', keyboard: 'rgb', bed: 'cloud', corner: false, cornerX: 0.25, gear: false });
  assert.deepEqual([ok.head, ok.keyboard, ok.bed, ok.corner, ok.cornerX, ok.gear], ['crown', 'rgb', 'cloud', false, 0.25, false]);
  const bad = sanitizeSettings({ head: 'casco', keyboard: 3, bed: null, corner: 'si', cornerX: 4, gear: 1 });
  assert.deepEqual([bad.head, bad.keyboard, bad.bed, bad.corner, bad.cornerX, bad.gear], ['none', 'pastel', 'classic', true, 1, true]);
});
