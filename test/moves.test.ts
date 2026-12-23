import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { findMove, movesFor, nextRest } from '../src/main/moves';
import { COMMANDS } from '../src/main/training';

const expert = { species: 'dog', trainingPoints: 100, showBed: true, showToy: true } as const;
const all = (o: Parameters<typeof movesFor>[0]) => movesFor(o).flatMap((g) => g.moves);

test('la galería muestra todas las órdenes, sin repetir, con su video en las dos mascotas', () => {
  for (const species of ['dog', 'cuy'] as const) {
    const moves = all({ ...expert, species });
    assert.equal(new Set(moves.map((m) => m.id)).size, moves.length);
    for (const { cmd } of COMMANDS) assert.ok(moves.some((m) => m.id === `cmd:${cmd}`), cmd);
    for (const m of moves) {
      assert.ok(existsSync(`assets/${species}/${m.clip}.webm`), `${species}: falta ${m.clip}`);
      assert.ok(m.icon && m.label && !m.locked, m.id);
    }
  }
});

test('lo que no ha aprendido va con candado y no se puede pedir', () => {
  const pup = { species: 'dog', trainingPoints: 0, showBed: true, showToy: true } as const;
  const sleep = all(pup).find((m) => m.id === 'cmd:sleep');
  assert.equal(sleep?.label, 'Hazte el dormido');
  assert.match(sleep?.locked ?? '', /nivel Experto/);
  assert.equal(findMove('cmd:sleep', pup), null);
  assert.equal(findMove('cmd:sleep', expert)?.clip, 'dormir');
  assert.equal(findMove('cmd:sit', pup)?.label, 'Siéntate');
});

test('no acepta ids raros', () => {
  for (const id of [undefined, null, 3, '', 'cmd:', 'cmd:volar', '__proto__', {}]) assert.equal(findMove(id, expert), null);
});

test('lo que le quitaste no se puede pedir', () => {
  assert.ok(findMove('rest:sofa', expert));
  assert.equal(findMove('rest:sofa', { ...expert, showBed: false }), null);
  assert.ok(findMove('toy', expert));
  assert.equal(findMove('toy', { ...expert, showToy: false }), null);
});

test('las pausas van cambiando', () => {
  assert.equal(nextRest(null, true), 'blanket');
  assert.equal(nextRest('blanket', true), 'sofa');
  assert.equal(nextRest('sofa', true), 'phone');
  assert.equal(nextRest('phone', true), 'blanket');
  assert.equal(nextRest('blanket', false), 'phone');
});
