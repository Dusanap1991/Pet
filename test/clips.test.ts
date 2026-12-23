import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import cuyManifest from '../assets/cuy/manifest.json';
import dogManifest from '../assets/dog/manifest.json';
import { CUY_COATS } from '../src/main/settings';
import * as dogTables from '../src/renderer/masks';
import * as cuyTables from '../src/renderer/masks-cuy';

const PETS = [
  { pet: 'perro', dir: 'dog', manifest: dogManifest, tables: dogTables },
  { pet: 'cuy', dir: 'cuy', manifest: cuyManifest, tables: cuyTables },
];

test('el cuy tiene los mismos videos que el perro', () => {
  assert.deepEqual(Object.keys(cuyManifest.clips).sort(), Object.keys(dogManifest.clips).sort());
});

test('cada pelaje realista del cuy tiene todos los videos del tricolor', () => {
  // El blanco va dibujado y el tricolor es la carpeta principal.
  for (const [coat] of CUY_COATS) {
    if (coat === 'blanco' || coat === 'tricolor') continue;
    const files = readdirSync(`assets/cuy/${coat}`).sort();
    assert.deepEqual(files, Object.values(cuyManifest.clips).map((c) => c.file).sort(), coat);
  }
});

for (const { pet, dir, manifest, tables } of PETS) {
  const { MASKS, TRANSITIONS } = tables;
  const clips = manifest.clips as Record<string, { frames: number; loop: boolean }>;

  test(`${pet}: cada video tiene su silueta, con un dato por cuadro`, () => {
    for (const [name, clip] of Object.entries(clips)) {
      const m = MASKS[name as keyof typeof MASKS];
      assert.ok(m, `falta la silueta de ${name}`);
      assert.equal(m.frames.length, clip.frames, name);
      assert.equal(m.head.length, clip.frames, name);
      if (m.ground) assert.equal(m.ground.length, clip.frames, name);
    }
  });

  test(`${pet}: la tabla de transiciones está al día con los videos`, () => {
    for (const a of Object.keys(clips)) {
      for (const b of Object.keys(clips)) {
        if (a === b) continue;
        const link = TRANSITIONS.enter[`${a}>${b}`];
        assert.ok(link, `falta ${a}>${b}: corre scripts/clips/transitions.py`);
        assert.equal(link.f.length, Math.ceil(clips[a].frames / TRANSITIONS.step), `${a}>${b}`);
        assert.equal(link.d.length, link.f.length);
        assert.ok(link.f.every((f) => f >= 0 && f < clips[b].frames), `${a}>${b} fuera de rango`);
      }
    }
  });

  test(`${pet}: desde cualquier cuadro de caminar se puede frenar, y termina detenido`, () => {
    assert.equal(TRANSITIONS.stops.length, clips.caminar.frames);
    for (const options of TRANSITIONS.stops) assert.ok(options.length > 0 && options.every((f) => f < clips.frenar.frames));
    assert.equal(MASKS.frenar.ground?.at(-1), 0);
  });

  test(`${pet}: las mallas de movimiento calzan con su índice`, () => {
    const size = TRANSITIONS.grid[0] * TRANSITIONS.grid[1] * 4;
    const data = gunzipSync(readFileSync(`assets/${dir}/flows.bin`));
    let total = 0;
    for (const [key, entry] of Object.entries(TRANSITIONS.flows)) {
      const [from, to] = key.split('>').map((n) => n.replace('~', '').split('@')[0]);
      assert.ok(clips[from] && clips[to], key);
      assert.ok(entry.to.every((f) => f >= 0 && f < clips[to].frames), `${key} fuera de rango`);
      // Cada cuadro del que sale tiene una pose representativa con malla.
      if (!key.startsWith('girar@')) assert.ok(TRANSITIONS.near[from].every((k) => k < entry.to.length), key);
      total += entry.to.length;
    }
    assert.equal(data.length, total * size);
    for (const [name, near] of Object.entries(TRANSITIONS.near)) assert.equal(near.length, clips[name].frames, name);
  });
}

test('el gorro tiene su lugar en cada cuadro de cada video', () => {
  for (const pet of ['dog', 'cuy']) {
    const { clips } = JSON.parse(readFileSync(`assets/${pet}/manifest.json`, 'utf8')) as { clips: Record<string, { frames: number; width: number; height: number }> };
    const hats = JSON.parse(readFileSync(`assets/${pet}/gorro.json`, 'utf8')) as Record<string, number[][]>;
    assert.deepEqual(Object.keys(hats).sort(), Object.keys(clips).sort());
    for (const [name, clip] of Object.entries(clips)) {
      assert.equal(hats[name].length, clip.frames, `${pet}/${name}: corre scripts/clips/gorro.py`);
      for (const [x, y, , size] of hats[name]) assert.ok(x > 0 && x < clip.width && y > -40 && y < clip.height && size > 40 && size < 220, `${pet}/${name}: ${x}, ${y}, ${size}`);
    }
  }
});
