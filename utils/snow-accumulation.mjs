/** Pure viewport-space snow simulation; no DOM or playback dependencies. */
import { DEFAULT_SNOW_WEATHER, normalizeSnowWeather, snowMeltMultiplier } from './snow-weather.mjs';
export const SNOW_MAX_DEPTH = 9;
export const SNOW_BIN_WIDTH = 6;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const snowParticleCount = width => width < 768 ? 18 : 44;
export const SNOW_STORAGE_KEY = 'radio:winter-snow:v1';
const MAX_SAVED_BINS = 2048;
export const SNOW_PLOW_THRESHOLD = 3.8;
export const SNOW_PLOW_INITIAL_DELAY = 20;
export const SNOW_PLOW_COOLDOWN = 90;
export const SNOW_PLOW_LENGTH = 76; // Projected 3D model must fully exit the strip.

// A stable, multi-scale drift profile: even a fully saturated bank has
// rounded crests and valleys. Coordinates are normalized across the player.
export function snowDepthLimit(index, bins) {
  const x = (index + .5) / Math.max(1, bins);
  return clamp(6.15 + 1.85 * Math.sin(x * Math.PI * 2 * 5 + .65)
    + .85 * Math.sin(x * Math.PI * 2 * 11 + 1.7)
    + .35 * Math.sin(x * Math.PI * 2 * 19 + .2), 3.2, SNOW_MAX_DEPTH);
}

// Exposed patches melt at different rates (roughly 2–5 px/min of active time).
function meltRate(index, bins) {
  const x = (index + .5) / Math.max(1, bins);
  return .035 + .045 * (.5 + .5 * Math.sin(x * Math.PI * 2 * 7 + 2.1));
}

// December belongs to the same winter as the following January and February.
export function snowSeasonKey(date = new Date()) {
  const month = date.getMonth();
  return month === 11 ? String(date.getFullYear()) : month < 2 ? String(date.getFullYear() - 1) : null;
}

export function parseSnowSnapshot(raw, season) {
  if (!season) return [];
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (value?.season !== season || !Array.isArray(value.pile) || value.pile.length > MAX_SAVED_BINS) return [];
    if (!value.pile.every(v => typeof v === 'number' && Number.isFinite(v))) return [];
    return value.pile.map(v => clamp(v, 0, SNOW_MAX_DEPTH));
  } catch { return []; }
}

// Resample the bank on resize. Average overlapping bins when shrinking,
// interpolate when expanding, so repeated resizing cannot inflate the snow.
function resizePile(pile, bins) {
  if (!pile.length) return Array(bins).fill(0);
  if (pile.length === bins) return pile;
  return Array.from({ length: bins }, (_, i) => {
    if (bins >= pile.length) {
      const x = clamp((i + .5) * pile.length / bins - .5, 0, pile.length - 1);
      const left = Math.floor(x);
      return pile[left] + (pile[Math.min(left + 1, pile.length - 1)] - pile[left]) * (x - left);
    }
    const start = i * pile.length / bins;
    const end = (i + 1) * pile.length / bins;
    let sum = 0;
    for (let j = Math.floor(start); j < Math.ceil(end) && j < pile.length; j++) {
      sum += pile[j] * Math.max(0, Math.min(end, j + 1) - Math.max(start, j));
    }
    return sum / (end - start);
  });
}

export function createSnowSimulation(random = Math.random) {
  let width = 0, height = 0, surface = null, pile = [], particles = [];
  let limits = [], meltRates = [];
  let weather = { ...DEFAULT_SNOW_WEATHER };
  let windSlope = 0, meltMultiplier = 1;
  let plowEnabled = true, plow = null, plowCooldown = SNOW_PLOW_INITIAL_DELAY, nextDirection = 1;
  function setPlowEnabled(enabled) {
    plowEnabled = Boolean(enabled);
    if (!plowEnabled) {
      plow = null;
      plowCooldown = SNOW_PLOW_INITIAL_DELAY;
    }
  }
  function stepPlow(dt) {
    if (!plowEnabled || !surface || !pile.length || dt <= 0) return;
    const span = surface.right - surface.left;
    if (span < 60) return;
    if (!plow) {
      plowCooldown = Math.max(0, plowCooldown - dt);
      if (plowCooldown > 1e-8) return;
      const average = pile.reduce((sum, depth) => sum + depth, 0) / pile.length;
      if (average < SNOW_PLOW_THRESHOLD) return;
      plow = { distance: 0, direction: nextDirection, span, kind: surface.kind, cleared: 0 };
      nextDirection *= -1;
    }
    // Clear only the new bins swept by the front blade, never the whole bank.
    // The truck travels off the far edge before it disappears.
    const velocity = clamp(span / 10, 65, 135);
    plow.distance = Math.min(span + SNOW_PLOW_LENGTH, plow.distance + velocity * dt);
    const swept = Math.min(pile.length, Math.floor(plow.distance / span * pile.length));
    for (let n = plow.cleared; n < swept; n++) {
      const i = plow.direction === 1 ? n : pile.length - 1 - n;
      pile[i] = Math.min(pile[i], .25 + .35 * (.5 + .5 * Math.sin(i * .73)));
    }
    plow.cleared = swept;
    if (plow.distance >= span + SNOW_PLOW_LENGTH) {
      plow = null;
      plowCooldown = SNOW_PLOW_COOLDOWN;
    }
  }
  function setWeather(patch) {
    weather = normalizeSnowWeather({ ...weather, ...patch });
    windSlope = Math.tan(weather.snowWind * Math.PI / 180);
    meltMultiplier = snowMeltMultiplier(weather.snowTemperature);
  }
  function fitPile(bins) {
    if (limits.length !== bins) {
      limits = Array.from({ length: bins }, (_, i) => snowDepthLimit(i, bins));
      meltRates = Array.from({ length: bins }, (_, i) => meltRate(i, bins));
    }
    pile = resizePile(pile, bins).map((v, i) => Math.min(v, limits[i]));
  }
  const spawn = (initial = false) => ({
    x: random() * width, y: initial ? random() * height : -8,
    radius: 1 + random() * 1.6, speed: 42 + random() * 50,
    phase: random() * Math.PI * 2, alpha: .30 + random() * .48,
  });
  function resize(nextWidth, nextHeight) {
    if (width === nextWidth && height === nextHeight) return;
    width = nextWidth; height = nextHeight;
    particles = Array.from({ length: snowParticleCount(width) }, () => spawn(true));
  }
  function setSurface(next) {
    // A hidden dock or fullscreen player is not a reason to erase its snow.
    if (next) {
      const bins = Math.min(MAX_SAVED_BINS, Math.max(1, Math.ceil((next.right - next.left) / SNOW_BIN_WIDTH)));
      if (pile.length !== bins || limits.length !== bins) fitPile(bins);
    }
    // Preserve a paused vehicle if the same player returns, but cancel a
    // pass on a different geometry; the cleared snow is never restored.
    if (next && plow && (plow.kind !== next.kind || Math.abs(plow.span - (next.right - next.left)) > .5)) {
      plow = null;
      plowCooldown = SNOW_PLOW_INITIAL_DELAY;
    }
    surface = next;
  }
  function restorePile(values) {
    pile = values.slice(0, MAX_SAVED_BINS).map(v => clamp(v, 0, SNOW_MAX_DEPTH));
    if (surface) fitPile(Math.min(MAX_SAVED_BINS, Math.max(1, Math.ceil((surface.right - surface.left) / SNOW_BIN_WIDTH))));
  }
  function step(seconds) {
    const dt = clamp(seconds, 0, .1);
    // Only active visible-player time melts snow; hidden tabs are paused by the component.
    if (surface) for (let i = 0; i < pile.length; i++) {
      pile[i] = Math.max(0, pile[i] - meltRates[i] * meltMultiplier * dt);
    }
    for (const flake of particles) {
      const previousY = flake.y;
      flake.phase += dt * 1.3;
      const fallVelocity = flake.speed * weather.snowSpeed;
      flake.x += (Math.sin(flake.phase) * 12 + fallVelocity * windSlope) * dt;
      flake.y += fallVelocity * dt;
      if (flake.x < -4) flake.x = width + 4;
      if (flake.x > width + 4) flake.x = -4;
      if (surface && flake.x >= surface.left && flake.x < surface.right) {
        const bin = clamp(Math.floor((flake.x - surface.left) / SNOW_BIN_WIDTH), 0, pile.length - 1);
        const edge = surface.top - pile[bin];
        if (previousY + flake.radius <= surface.top && flake.y + flake.radius >= edge) {
          for (let offset = -3; offset <= 3; offset++) {
            const i = bin + offset;
            if (i >= 0 && i < pile.length) pile[i] = Math.min(limits[i], pile[i] + (2.6 - Math.abs(offset) * .65));
          }
          Object.assign(flake, spawn());
        }
      }
      if (flake.y > height + 8) Object.assign(flake, spawn());
    }
    stepPlow(dt);
  }
  return { resize, setSurface, restorePile, setWeather, setPlowEnabled, step,
    get plow() { return plow && surface ? { x: plow.direction === 1 ? plow.distance : plow.span - plow.distance, direction: plow.direction, distance: plow.distance } : null; }, get weather() { return { ...weather }; }, get particles() { return particles; }, get pile() { return pile; }, get surface() { return surface; } };
}
