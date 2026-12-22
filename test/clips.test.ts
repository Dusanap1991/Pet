import assert from 'node:assert/strict';
import { test } from 'node:test';
import manifest from '../assets/dog/manifest.json';
import { MASKS, TRANSITIONS } from '../src/renderer/masks';

const clips = manifest.clips as Record<string, { frames: number; loop: boolean }>;

test('cada video tiene su silueta, con un dato por cuadro', () => {
  for (const [name, clip] of Object.entries(clips)) {
    const m = MASKS[name as keyof typeof MASKS];
    assert.ok(m, `falta la silueta de ${name}`);
    assert.equal(m.frames.length, clip.frames, name);
    assert.equal(m.head.length, clip.frames, name);
    if (m.ground) assert.equal(m.ground.length, clip.frames, name);
  }
});

test('la tabla de transiciones está al día con los videos', () => {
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

test('desde cualquier cuadro de caminar se puede frenar, y termina detenido', () => {
  assert.equal(TRANSITIONS.stops.length, clips.caminar.frames);
  for (const options of TRANSITIONS.stops) assert.ok(options.length > 0 && options.every((f) => f < clips.frenar.frames));
  assert.equal(MASKS.frenar.ground?.at(-1), 0);
});
