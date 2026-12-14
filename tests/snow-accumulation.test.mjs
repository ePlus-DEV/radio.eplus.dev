import test from 'node:test';
import assert from 'node:assert/strict';
import { createSnowSimulation, snowParticleCount, SNOW_MAX_DEPTH } from '../utils/snow-accumulation.mjs';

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
  assert.ok(Math.max(...snow.pile) < prior);
});

test('moving the same player preserves snow; changing surface or hiding clears it', () => {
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
  assert.ok(snow.pile.every(v => v === 0));
  snow.setSurface(null);
  assert.equal(snow.pile.length, 0);
});
