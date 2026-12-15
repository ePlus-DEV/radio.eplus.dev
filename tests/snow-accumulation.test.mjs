import test from 'node:test';
import assert from 'node:assert/strict';
import { createSnowSimulation, snowParticleCount, SNOW_MAX_DEPTH, snowSeasonKey, parseSnowSnapshot, snowDepthLimit, SNOW_PLOW_INITIAL_DELAY, SNOW_PLOW_COOLDOWN } from '../utils/snow-accumulation.mjs';

const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const relief = values => Math.max(...values) - Math.min(...values);
const dock = (right = 1200) => ({ kind: 'dock', left: 0, right, top: 700 });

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
  assert.ok(snow.pile.every((v, i) => v <= snowDepthLimit(i, snow.pile.length)));
  assert.ok(snow.particles.some(f => f.y < 0));
  const prior = Math.max(...snow.pile);
  for (const f of snow.particles) Object.assign(f, { x: 10, y: 115, radius: 1, speed: 80 });
  snow.step(.1);
  assert.ok(snow.particles.every(f => f.y > 120));
  assert.ok(Math.max(...snow.pile) < prior);
});

test('fully saturated legacy banks retain clear crests and valleys on desktop and mobile', () => {
  for (const width of [240, 375, 1280, 1920]) {
    const snow = createSnowSimulation(() => .5);
    snow.resize(width, 800);
    snow.restorePile(Array(200).fill(SNOW_MAX_DEPTH));
    snow.setSurface(dock(width));
    assert.ok(relief(snow.pile) >= 3, 'saturated relief at ' + width);
    assert.ok(Math.max(...snow.pile) <= SNOW_MAX_DEPTH);
    assert.ok(Math.min(...snow.pile) >= 3);
  }
});

test('active snow melts gradually and unevenly, while a hidden surface retains its bank', () => {
  const snow = createSnowSimulation(() => .5);
  snow.resize(1200, 800);
  snow.setSurface(dock());
  snow.restorePile(Array(200).fill(3));
  const before = [...snow.pile];
  for (let i = 0; i < 600; i++) {
    for (const f of snow.particles) Object.assign(f, { y: -100, speed: 0 });
    snow.step(.1);
  }
  assert.ok(mean(snow.pile) < mean(before) - 1);
  assert.ok(mean(snow.pile) > 0);
  assert.ok(relief(snow.pile) > .5);
  const current = [...snow.pile];
  snow.setSurface(null);
  for (let i = 0; i < 1000; i++) snow.step(.1);
  assert.deepEqual(snow.pile, current);
  snow.setSurface(dock());
  assert.deepEqual(snow.pile, current);
});

test('moving and resizing the player retain accumulated snow without inflating its mass', () => {
  const snow = createSnowSimulation(() => .5);
  snow.resize(1200, 800);
  snow.setSurface(dock());
  snow.restorePile(Array.from({ length: 200 }, (_, i) => 2 + Math.sin(i / 12)));
  const before = [...snow.pile];
  snow.setSurface({ ...dock(), top: 690 });
  assert.deepEqual(snow.pile, before);
  for (let i = 0; i < 10; i++) {
    snow.setSurface({ kind: 'mini', left: 100, right: 340, top: 500 });
    snow.setSurface(dock());
  }
  assert.ok(mean(snow.pile) > 1.8);
  assert.ok(mean(snow.pile) <= mean(before) + .02);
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
  snow.setSurface(dock());
  assert.ok(Math.max(...snow.pile) > 5);
  assert.ok(relief(snow.pile) > 3);
});

test('long continuous snowfall never levels the bank into a uniform strip', () => {
  let seed = 492;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const snow = createSnowSimulation(random);
  snow.setPlowEnabled(false); // Isolate natural drift and melting from mechanical clearing.
  snow.resize(1280, 800);
  snow.setSurface(dock(1280));
  for (let i = 0; i < 18000; i++) snow.step(1 / 30);
  assert.ok(mean(snow.pile) > 1);
  assert.ok(relief(snow.pile) >= 3);
  assert.ok(snow.pile.every((v, i) => v >= 0 && v <= snowDepthLimit(i, snow.pile.length)));
});

test('wind and fall speed change the current particles without resetting the bank', () => {
  const snow = createSnowSimulation(() => .5);
  snow.resize(1200, 800);
  snow.setSurface(dock());
  snow.restorePile(Array(200).fill(2));
  const bank = [...snow.pile];
  const flake = snow.particles[0];
  const move = (wind, speed) => {
    Object.assign(flake, { x: 600, y: 100, speed: 60, phase: 0 });
    snow.setWeather({ snowWind: wind, snowSpeed: speed, snowTemperature: 0 });
    snow.step(.1);
    return [flake.x - 600, flake.y - 100];
  };
  const left = move(-60, 1), right = move(60, 1), fast = move(0, 2), slow = move(0, .5);
  assert.ok(left[0] < 0 && right[0] > 0);
  assert.ok(fast[1] > slow[1] * 3.9);
  assert.deepEqual(snow.pile, bank);
});

test('temperature controls melting without clearing the existing snow', () => {
  const measure = temperature => {
    const snow = createSnowSimulation(() => .5);
    snow.resize(1200, 800);
    snow.setSurface(dock());
    snow.restorePile(Array(200).fill(3));
    snow.setWeather({ snowTemperature: temperature });
    for (let i = 0; i < 100; i++) {
      for (const f of snow.particles) Object.assign(f, { y: -100, speed: 0 });
      snow.step(.1);
    }
    return mean(snow.pile);
  };
  assert.equal(measure(-10), 3);
  assert.equal(measure(0), 3);
  assert.ok(measure(2) < 3);
  assert.ok(measure(15) < measure(2));
});

function filledPlowBank(width = 1200, depth = 9) {
  const snow = createSnowSimulation(() => .5);
  snow.resize(width, 800);
  snow.setSurface(dock(width));
  snow.restorePile(Array(200).fill(depth));
  snow.setWeather({ snowTemperature: 0 });
  for (const f of snow.particles) Object.assign(f, { y: -100, speed: 0 });
  return snow;
}
function advanceSnow(snow, seconds) {
  for (let i = 0; i < Math.round(seconds * 10); i++) snow.step(.1);
}

test('snowplow waits for deep snow and clears progressively without resetting the entire bank', () => {
  const thin = filledPlowBank(1200, 2);
  advanceSnow(thin, SNOW_PLOW_INITIAL_DELAY + 5);
  assert.equal(thin.plow, null);
  const snow = filledPlowBank();
  const original = [...snow.pile];
  advanceSnow(snow, SNOW_PLOW_INITIAL_DELAY - 1);
  assert.equal(snow.plow, null);
  assert.deepEqual(snow.pile, original);
  advanceSnow(snow, 3);
  assert.ok(snow.plow && snow.plow.direction === 1);
  assert.ok(snow.pile.slice(0, 15).every(v => v <= .6));
  assert.deepEqual(snow.pile.slice(-30), original.slice(-30));
  advanceSnow(snow, 13);
  assert.equal(snow.plow, null);
  assert.ok(snow.pile.every(v => v <= .6));
  snow.restorePile(Array(200).fill(9));
  advanceSnow(snow, SNOW_PLOW_COOLDOWN - 6);
  assert.equal(snow.plow, null);
  advanceSnow(snow, 7);
  assert.ok(snow.plow && snow.plow.direction === -1);
  assert.ok(snow.pile.slice(-10).every(v => v <= .6));
  assert.ok(snow.pile[0] > 1);
});

test('snowplow pauses on a hidden surface and resumes, or stops when disabled or resized', () => {
  const snow = filledPlowBank(375);
  advanceSnow(snow, SNOW_PLOW_INITIAL_DELAY + 1);
  assert.ok(snow.plow);
  const position = snow.plow.x;
  const before = [...snow.pile];
  snow.setSurface(null);
  advanceSnow(snow, 10);
  assert.equal(snow.plow, null);
  assert.deepEqual(snow.pile, before);
  snow.setSurface(dock(375));
  assert.equal(snow.plow.x, position);
  snow.setSurface({ kind: 'mini', left: 20, right: 260, top: 500 });
  assert.equal(snow.plow, null);
  assert.ok(snow.pile.some(v => v > 1));
  snow.setPlowEnabled(false);
  const preserved = [...snow.pile];
  advanceSnow(snow, 120);
  assert.equal(snow.plow, null);
  assert.deepEqual(snow.pile, preserved);
});

test('snow can accumulate again after a plow pass', () => {
  const snow = filledPlowBank();
  advanceSnow(snow, SNOW_PLOW_INITIAL_DELAY + 14);
  assert.equal(snow.plow, null);
  const before = mean(snow.pile);
  Object.assign(snow.particles[0], { x: 600, y: 693, radius: 2, speed: 80 });
  snow.step(.1);
  assert.ok(mean(snow.pile) > before);
});
