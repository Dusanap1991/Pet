import { strict as assert } from 'node:assert';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { WorkTracker, isWorkApp, parseLine, watchWork } from '../src/main/work';

test('reconoce los programas de oficina en Windows y Mac, y nada más', () => {
  for (const a of ['WINWORD', 'EXCEL', 'Microsoft Word', 'Microsoft Excel', 'Pages', 'soffice.bin']) assert.ok(isWorkApp(a), a);
  for (const a of ['chrome', 'Google Chrome', 'Code', 'Spotify', 'explorer', 'Finder', '']) assert.ok(!isWorkApp(a), a);
});

test('se pone a trabajar al escribir en Word, y no en otro programa', () => {
  const w = new WorkTracker();
  w.setApp('chrome', 0);
  for (let i = 0; i < 20; i++) assert.equal(w.keys(1, i * 100, 'apps'), false);
  w.setApp('WINWORD', 3000);
  assert.equal(w.keys(1, 3100, 'apps'), false);
  assert.equal(w.keys(1, 3200, 'apps'), false);
  assert.equal(w.keys(1, 3300, 'apps'), true);
});

test('una tecla suelta cada tanto no cuenta como trabajar', () => {
  const w = new WorkTracker();
  w.setApp('EXCEL', 0);
  for (let i = 0; i < 6; i++) assert.equal(w.keys(1, i * 4000, 'apps'), false);
});

test('guarda el teclado al dejar de escribir, al irse o al cambiar de programa', () => {
  const start = (): WorkTracker => {
    const w = new WorkTracker();
    w.setApp('EXCEL', 0);
    w.keys(3, 1000, 'apps');
    assert.ok(w.working);
    return w;
  };
  let w = start();
  assert.equal(w.tick(50_000, 'apps', false), true);
  assert.equal(w.tick(61_000, 'apps', false), false);
  assert.equal(start().tick(2000, 'apps', true), false);
  assert.equal(start().tick(2000, 'off', false), false);
  w = start();
  w.setApp('chrome', 5000);
  assert.equal(w.tick(9000, 'apps', false), true);
  w.setApp('EXCEL', 10_000);
  assert.equal(w.tick(12_000, 'apps', false), true);
  w.setApp('chrome', 13_000);
  w.setApp('Spotify', 18_000);
  assert.equal(w.tick(19_500, 'apps', false), false);
});

test('con "siempre que escriba" sirve cualquier programa; con "no", ninguno', () => {
  const w = new WorkTracker();
  w.setApp('chrome', 0);
  assert.equal(w.keys(10, 100, 'any'), true);
  assert.equal(new WorkTracker().keys(50, 100, 'off'), false);
});

test('entiende las líneas del contador', () => {
  assert.deepEqual(parseLine('PET-A:WINWORD\r'), { app: 'WINWORD' });
  assert.deepEqual(parseLine('PET-K:3'), { keys: 3 });
  assert.equal(parseLine('PET-K:-1'), null);
  assert.equal(parseLine('otra cosa'), null);
});

// En un Windows o un Mac de verdad: que el contador parta y cuente.
// (Solo en GitHub: abre un editor y simula teclas, molestaría en tu equipo.)
const real = !!process.env.CI && (process.platform === 'win32' || process.platform === 'darwin');
test('el contador funciona en este equipo', { skip: !real, timeout: 90_000 }, async (t) => {
  let app: string | null = null;
  let keys = 0;
  const stop = watchWork((a) => { app = a; seen.add(a); }, (n) => (keys += n));
  // Un documento abierto en el editor del sistema, como si estuvieras escribiendo.
  const doc = path.join(tmpdir(), 'pet-prueba.txt');
  writeFileSync(doc, 'hola');
  let editor: ChildProcess | null = null;
  if (process.platform === 'win32') editor = spawn('notepad.exe', [doc], { stdio: 'ignore' });
  else execFile('/usr/bin/open', ['-a', 'TextEdit', doc], (e) => e && t.diagnostic(`no se pudo abrir TextEdit: ${e.message}`));
  const seen = new Set<string>();
  const press = (): void => {
    if (process.platform === 'win32') execFile('powershell.exe', ['-NoProfile', '-Command', "Add-Type -AssemblyName System.Windows.Forms; 1..5 | % { [System.Windows.Forms.SendKeys]::SendWait('{F15}'); Start-Sleep -Milliseconds 200 }"], () => {});
    else execFile('/usr/bin/osascript', ['-e', 'tell application "System Events"\nrepeat 5 times\nkey code 113\ndelay 0.2\nend repeat\nend tell'], (e) => e && t.diagnostic(`no se pudo simular teclas: ${e.message}`));
  };
  try {
    const until = Date.now() + 60_000;
    for (let i = 0; Date.now() < until && !([...seen].some(isWorkApp) && keys >= 3); i++) {
      if (i % 8 === 3) press();
      await new Promise((r) => setTimeout(r, 1000));
    }
  } finally {
    stop();
    // Solo el que abrió esta prueba.
    editor?.kill();
  }
  t.diagnostic(`programas: ${[...seen].join(', ')}; teclas: ${keys}`);
  assert.ok([...seen].some(isWorkApp), `programas vistos: ${[...seen].join(', ')}`);
  assert.ok(keys >= 3, `teclas contadas: ${keys} (programa: ${app})`);
});
