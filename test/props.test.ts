import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { BEDS, KEYBOARDS } from '../src/main/growth';

const DIR = 'assets/props';
const sizes = JSON.parse(readFileSync(`${DIR}/medidas.json`, 'utf8')) as Record<string, { x: number; y: number; u: number; w: number; h: number }>;

test('cada accesorio tiene su imagen y sus medidas', () => {
  const needed = [
    ...BEDS.map((b) => b.id).flatMap((b) => [`cama-${b}`, `cama-${b}-borde`]),
    ...KEYBOARDS.map((k) => k.id).flatMap((k) => [`teclado-${k}`, `teclado-${k}-abajo`]),
    ...['dormir', 'navidad', 'bruja', 'gorra', 'corona'].flatMap((h) => [`${h}-lado`, `${h}-frente`]),
    ...['dog', 'cuy'].flatMap((s) => [`audifonos-${s}`, `juguete-${s}`, `comida-${s}`]),
    ...['dog', 'cuy'].flatMap((s) => [`manta-${s}`, `celular-${s}`]),
    'agua', 'bebedero', 'cama-sofa', 'cama-sofa-borde',
    'pato', 'pato-vuela', 'pluma', 'hoja', 'corazon', 'gota', 'miga', 'pimenton-amarillo', 'pimenton-verde',
    ...['rojo', 'amarillo', 'verde'].map((c) => `pimenton-${c}-vuela`),
    'teclado-luz', 'mono', 'flor', 'lentes', 'plato', 'plato-frente', 'pelota',
    'galleta', 'hueso', 'salchicha', 'zanahoria', 'lechuga', 'pimenton',
  ];
  for (const name of needed) {
    assert.ok(existsSync(`${DIR}/${name}.webp`), `falta ${name}.webp`);
    assert.ok(sizes[name]?.w > 0 && sizes[name].h > 0 && sizes[name].u > 0, `faltan las medidas de ${name}`);
  }
  const files = readdirSync(DIR).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5));
  assert.deepEqual(files.sort(), needed.sort());
});

test('lo que va apilado calza: mismo tamaño', () => {
  const same = (a: string, b: string): void => assert.deepEqual([sizes[a].w, sizes[a].h], [sizes[b].w, sizes[b].h], `${a} / ${b}`);
  for (const b of BEDS.map((b) => b.id)) same(`cama-${b}`, `cama-${b}-borde`);
  for (const k of KEYBOARDS.map((k) => k.id)) same(`teclado-${k}`, `teclado-${k}-abajo`);
  same('cama-sofa', 'cama-sofa-borde');
  same('teclado-rgb', 'teclado-luz');
  for (const f of ['plato-frente', 'comida-dog', 'comida-cuy']) same('plato', f);
});
