/** Pure viewport-space snow simulation; no DOM or playback dependencies. */
export const SNOW_MAX_DEPTH = 9;
export const SNOW_BIN_WIDTH = 6;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const snowParticleCount = width => width < 768 ? 18 : 44;

export function createSnowSimulation(random = Math.random) {
  let width = 0, height = 0, surface = null, pile = [], particles = [];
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
    const bins = next ? Math.max(1, Math.ceil((next.right - next.left) / SNOW_BIN_WIDTH)) : 0;
    if (!next || !surface || surface.kind !== next.kind || pile.length !== bins) {
      pile = Array(bins).fill(0);
    }
    surface = next;
  }
  function step(seconds) {
    const dt = clamp(seconds, 0, .1);
    for (let i = 0; i < pile.length; i++) pile[i] = Math.max(0, pile[i] - .075 * dt);
    for (const flake of particles) {
      const previousY = flake.y;
      flake.phase += dt * 1.3;
      flake.x += Math.sin(flake.phase) * 12 * dt;
      flake.y += flake.speed * dt;
      if (flake.x < -4) flake.x = width + 4;
      if (flake.x > width + 4) flake.x = -4;
      if (surface && flake.x >= surface.left && flake.x < surface.right) {
        const bin = clamp(Math.floor((flake.x - surface.left) / SNOW_BIN_WIDTH), 0, pile.length - 1);
        const edge = surface.top - pile[bin];
        if (previousY + flake.radius <= edge && flake.y + flake.radius >= edge) {
          for (let offset = -3; offset <= 3; offset++) {
            const i = bin + offset;
            if (i >= 0 && i < pile.length) pile[i] = Math.min(SNOW_MAX_DEPTH, pile[i] + (2.6 - Math.abs(offset) * .65));
          }
          Object.assign(flake, spawn());
        }
      }
      if (flake.y > height + 8) Object.assign(flake, spawn());
    }
  }
  return { resize, setSurface, step, get particles() { return particles; }, get pile() { return pile; }, get surface() { return surface; } };
}
