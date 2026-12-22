import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Snooze } from '../src/main/snooze';
import { COMMANDS, commandMenu, levelUp } from '../src/main/training';
import { AUTO_RESTART_AWAY_MS, canAutoRestart } from '../src/main/updater';

test('posponer: ofrece el último recordatorio por media hora y una sola vez', () => {
  const s = new Snooze();
  assert.equal(s.current(0), null);
  s.rang(['Llamar a Ana', 'Pagar la luz'], 1000);
  assert.equal(s.current(2000), 'Llamar a Ana · Pagar la luz');
  assert.deepEqual(s.take(15, 2000), { text: 'Llamar a Ana · Pagar la luz', at: 2000 + 15 * 60_000 });
  assert.equal(s.take(15, 2000), null, 'ya se pospuso');
  s.rang(['Otra'], 0);
  assert.equal(s.current(31 * 60_000), null, 'pasó mucho rato');
});

test('trucos: se desbloquean al subir de nivel y se celebra', () => {
  const known = (p: number): number => commandMenu(p).filter((c) => c.known).length;
  assert.equal(known(0), 6);
  assert.equal(known(30), COMMANDS.length);
  assert.match(commandMenu(0).find((c) => c.cmd === 'bow')!.label, /🔒 Reverencia \(nivel Obediente\)/);
  assert.match(commandMenu(0, 'cuy').find((c) => c.cmd === 'bark')!.label, /chilla/);
  assert.equal(levelUp(3, 4), null);
  assert.match(levelUp(7, 8)!, /Aprendiendo[\s\S]*Sacúdete/);
  assert.equal(levelUp(30, 31), null);
});

test('se reinicia solo para actualizar únicamente si nadie lo nota', () => {
  const ok = { ready: true, awayMs: AUTO_RESTART_AWAY_MS, focusing: false, windowsOpen: false, hidden: false, dnd: false, waiting: false, ballOut: false };
  assert.equal(canAutoRestart(ok), true);
  assert.equal(canAutoRestart({ ...ok, awayMs: ok.awayMs - 1 }), false);
  for (const k of ['focusing', 'windowsOpen', 'hidden', 'dnd', 'waiting', 'ballOut'] as const) assert.equal(canAutoRestart({ ...ok, [k]: true }), false, k);
  assert.equal(canAutoRestart({ ...ok, ready: false }), false);
});
