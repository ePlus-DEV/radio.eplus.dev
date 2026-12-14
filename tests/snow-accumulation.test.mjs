import test from 'node:test';
import assert from 'node:assert/strict';
import { createSnowSimulation, snowParticleCount, SNOW_MAX_DEPTH, snowSeasonKey, parseSnowSnapshot } from '../utils/snow-accumulation.mjs';

test('particle count adapts to viewport', () => {
  const snow = createSnowSimulation(() => .5);
  snow.resize(1280, 800);
  assert.equal(snow.particles.length, 44);
  snow.resize(375, 740);
  assert.equal(snow.particles.length, 18);
  assert.equal(snowParticleCount(767), 18);
  assert.equal(snowParticleCount(768), 44);
});

test('snow collides only inside the visible player and caps accumulation', () => {
  const snow = createSnowSimulation(() => .5);
  snow.resize(300, 200);
  snow.setSurface({ kind: 'mini', left: 100, right: 200, top: 120 });
  for (const f of snow.particles) Object.assign(f, { x: 150, y: 115, radius: 1, speed: 80 });
  snow.step(.1);
  assert.ok(snow.pile.some(v => v > 0));
  assert.ok(snow.pile.every(v => v <= SNOW_MAX_DEPTH));
  assert.ok(snow.particles.some(f => f.y < 0));
  const prior = Math.max(...snow.pile);
  for (const f of snow.particles) Object.assign(f, { x: 10, y: 115, radius: 1, speed: 80 });
  snow.step(.1);
  assert.ok(snow.particles.every(f => f.y > 120));
  assert.equal(Math.max(...snow.pile), prior);
});

test('moving, resizing, changing player mode or hiding preserves snow', () => {
  const snow = createSnowSimulation(() => .5);
  snow.resize(300, 200);
  snow.setSurface({ kind: 'dock', left: 0, right: 300, top: 120 });
  for (const f of snow.particles) Object.assign(f, { x: 150, y: 115, radius: 1, speed: 80 });
  snow.step(.1);
  const before = [...snow.pile];
  assert.ok(before.some(v => v > 0));
  snow.setSurface({ kind: 'dock', left: 0, right: 300, top: 130 });
  assert.deepEqual(snow.pile, before);
  snow.setSurface({ kind: 'mini', left: 100, right: 200, top: 100 });
  assert.equal(Math.max(...snow.pile), Math.max(...before));
  const mini = [...snow.pile];
  snow.setSurface(null);
  assert.deepEqual(snow.pile, mini);
  snow.setSurface({ kind: 'dock', left: 0, right: 300, top: 120 });
  assert.equal(Math.max(...snow.pile), Math.max(...before));
});

test('snow does not melt when no particles hit the player', () => {
  const snow = createSnowSimulation(() => .5);
  snow.resize(800, 600);
  snow.restorePile([1, 5, 9]);
  const before = [...snow.pile];
  for (let i = 0; i < 1000; i++) snow.step(.1);
  assert.deepEqual(snow.pile, before);
});

test('saved snow is validated and only restored for the same winter', () => {
  assert.equal(snowSeasonKey(new Date(2026, 11, 14)), '2026');
  assert.equal(snowSeasonKey(new Date(2027, 1, 28)), '2026');
  assert.equal(snowSeasonKey(new Date(2027, 2, 1)), null);
  assert.deepEqual(parseSnowSnapshot('{"season":"2026","pile":[1,5,12,-1]}', '2026'), [1,5,9,0]);
  for (const raw of ['invalid', '{"season":"2025","pile":[9]}', '{"season":"2026","pile":["9"]}']) {
    assert.deepEqual(parseSnowSnapshot(raw, '2026'), []);
  }
  const snow = createSnowSimulation(() => .5);
  snow.restorePile(parseSnowSnapshot('{"season":"2026","pile":[1,5,9]}', '2026'));
  snow.resize(1200, 800);
  snow.setSurface({ kind: 'dock', left: 0, right: 1200, top: 700 });
  assert.equal(Math.max(...snow.pile), 9);
});
