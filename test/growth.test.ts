import { strict as assert } from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { BEDS, Growth, HEADS, KEYBOARDS, hasPrize, levelOf, nextPrize, unlockedBetween, xpFor } from '../src/main/growth';

const DAY = 86_400_000;
const noon = new Date(2026, 5, 10, 12).getTime();

test('cada nivel cuesta más que el anterior', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(xpFor), [0, 40, 120, 240, 400]);
  assert.equal(levelOf(0), 1);
  assert.equal(levelOf(39), 1);
  assert.equal(levelOf(40), 2);
  assert.equal(levelOf(1800), 10);
});

test('sube de nivel y avisa qué desbloqueó', () => {
  const g = new Growth(undefined);
  assert.equal(g.add('focus', 1, noon), null);
  assert.deepEqual(g.add('focus', 1, noon), { level: 2, prizes: ['Moño'] });
  assert.deepEqual(unlockedBetween(2, 3), ['Cama azul', 'Teclado con luces']);
  assert.equal(nextPrize(10), null);
  assert.deepEqual(g.view(), { level: 2, into: 0, need: 80, next: { level: 3, labels: ['Cama azul', 'Teclado con luces'] } });
});

test('solo deja usar lo desbloqueado, y siempre hay algo para empezar', () => {
  assert.equal(hasPrize(HEADS, 'crown', 9), false);
  assert.equal(hasPrize(HEADS, 'crown', 10), true);
  assert.equal(hasPrize(BEDS, 'inventada', 99), false);
  for (const list of [BEDS, KEYBOARDS, HEADS]) assert.ok(list.some((p) => p.level === 1));
});

test('las caricias tienen tope diario y al otro día vuelven a sumar', () => {
  const g = new Growth(undefined);
  for (let i = 0; i < 100; i++) g.add('pets', 1, noon);
  assert.equal(g.xp, 15);
  g.add('pets', 1, noon + DAY);
  assert.equal(g.xp, 16);
  g.add('tasks', -1, noon);
  assert.equal(g.xp, 16);
});

test('parte con lo que ya hicieron juntos, una sola vez, y se guarda', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'pet-')), 'growth.json');
  const first = new Growth(file, (c) => (c === 'water' ? 10 : 0));
  assert.equal(first.xp, 80);
  first.add('tasks', 1, noon);
  first.save();
  const again = new Growth(file, () => 999);
  assert.equal(again.xp, 92);
  assert.equal(new Growth(undefined, () => 999).level, 4, 'lo de antes tiene tope');
});
