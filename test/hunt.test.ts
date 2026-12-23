import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOTAL, WAVES, points, shotsFor, speedFor, stayFor, verdict } from '../src/shared/hunt';

test('la caza: 10 blancos, siempre con tiros de sobra', () => {
  assert.equal(TOTAL, 10);
  for (const n of WAVES) assert.ok(shotsFor(n) > n);
});

test('la caza: cada ronda es un poco más difícil', () => {
  for (let i = 1; i < WAVES.length; i++) {
    assert.ok(stayFor(i) < stayFor(i - 1));
    assert.ok(speedFor(i, 1.2, 1500) > speedFor(i - 1, 1.2, 1500));
  }
  assert.ok(stayFor(WAVES.length - 1) > 4);
});

test('la caza: más puntos por rápido y por aciertos seguidos', () => {
  assert.equal(points(7, 7, 1), 100);
  assert.equal(points(0, 7, 1), 200);
  assert.equal(points(7, 7, 3), 200);
  assert.equal(points(7, 7, 50), 300);
  assert.equal(points(99, 7, 0), 100);
});

test('la caza: comentario final según los aciertos', () => {
  assert.equal(verdict(10), '¡Perfecto!');
  assert.notEqual(verdict(0), verdict(5));
});
