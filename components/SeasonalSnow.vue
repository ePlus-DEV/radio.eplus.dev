<template>
  <div class="seasonal-snow-layer" aria-hidden="true">
    <canvas ref="snowCanvas" class="seasonal-snow" data-testid="seasonal-snow" />
    <canvas ref="pileCanvas" class="seasonal-snow-pile" data-testid="seasonal-snow-pile" />
  </div>
</template>

<script setup lang="ts">
import { useListenerPreferencesStore } from '~/stores/listenerPreferences';
import { createSnowSimulation, SNOW_BIN_WIDTH, SNOW_MAX_DEPTH, SNOW_STORAGE_KEY, snowSeasonKey, parseSnowSnapshot } from '~/utils/snow-accumulation.mjs';

const snowCanvas = ref<HTMLCanvasElement | null>(null);
const pileCanvas = ref<HTMLCanvasElement | null>(null);
let frame = 0;
let observer: ResizeObserver | undefined;
let observed: HTMLElement | null = null;
let dirty = true;
let lastFrame = 0;
let lastMeasure = -Infinity;
let width = 0, height = 0, ratio = 1;
let snowColor = '#e6f3ff', pileColor = '#e6f3ff', pileShade = '#a9c0df';
const stripHeight = Math.max(SNOW_MAX_DEPTH + 3, 38);
const simulation = createSnowSimulation();
const preferences = useListenerPreferencesStore();
watch(() => preferences.snowPlow, enabled => { simulation.setPlowEnabled(enabled); dirty = true; }, { immediate: true });
watch(() => [preferences.snowWind, preferences.snowSpeed, preferences.snowTemperature] as const,
  ([snowWind, snowSpeed, snowTemperature]) => {
    simulation.setWeather({ snowWind, snowSpeed, snowTemperature });
    dirty = true;
  }, { immediate: true });
let season: string | null = null;
let lastSaved = '';
let lastSaveTime = 0;

function savePile() {
  if (!season || !simulation.pile.length) return;
  const raw = JSON.stringify({ season, pile: simulation.pile.map(v => Math.round(v * 100) / 100) });
  if (raw === lastSaved) return;
  try { localStorage.setItem(SNOW_STORAGE_KEY, raw); lastSaved = raw; }
  catch { /* Storage restrictions must never affect the player. */ }
}

function onVisibilityChange() {
  if (document.hidden) {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    savePile();
  } else if (!frame) {
    dirty = true;
    frame = requestAnimationFrame(render);
  }
}

function sizeCanvas(canvas: HTMLCanvasElement, w: number, h: number) {
  const pixelWidth = Math.max(1, Math.round(w * ratio));
  const pixelHeight = Math.max(1, Math.round(h * ratio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  canvas.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function measure() {
  const canvas = snowCanvas.value;
  const strip = pileCanvas.value;
  if (!canvas || !strip) return;
  width = window.innerWidth;
  height = window.innerHeight;
  ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  simulation.resize(width, height);
  sizeCanvas(canvas, width, height);
  const theme = getComputedStyle(document.documentElement);
  snowColor = theme.getPropertyValue('--radio-snow-color').trim() || snowColor;
  pileColor = theme.getPropertyValue('--radio-snow-pile-color').trim() || pileColor;
  pileShade = theme.getPropertyValue('--radio-snow-pile-shade').trim() || pileShade;
  // The SSR placeholder is not a real collision surface. v-show and Mini Player
  // can change without a viewport resize, so also recheck at a low frequency.
  const target = Array.from(document.querySelectorAll<HTMLElement>(
    '.radio-player-mini, .radio-player-dock:not([aria-hidden="true"])',
  )).find(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden') || null;
  if (target !== observed) {
    if (observed) observer?.unobserve(observed);
    observed = target;
    if (observed) observer?.observe(observed);
  }
  if (!target) {
    simulation.setSurface(null);
    strip.style.display = 'none';
    canvas.dataset.snowTarget = 'none';
  } else {
    const rect = target.getBoundingClientRect();
    const mini = target.classList.contains('radio-player-mini');
    const inset = mini || rect.width < width - 2 ? 14 : 0;
    const left = Math.max(0, rect.left + inset);
    const right = Math.min(width, rect.right - inset);
    const top = rect.top;
    if (right <= left || top < stripHeight || top >= height) {
      simulation.setSurface(null);
      strip.style.display = 'none';
      canvas.dataset.snowTarget = 'none';
    } else {
      simulation.setSurface({ kind: mini ? 'mini' : 'dock', left, right, top });
      sizeCanvas(strip, right - left, stripHeight);
      strip.style.left = left + 'px';
      strip.style.top = (top - stripHeight) + 'px';
      strip.style.display = 'block';
      canvas.dataset.snowTarget = mini ? 'mini' : 'dock';
    }
  }
  canvas.dataset.particleCount = String(simulation.particles.length);
  const weather = simulation.weather;
  canvas.dataset.snowWind = String(weather.snowWind);
  canvas.dataset.snowSpeed = String(weather.snowSpeed);
  canvas.dataset.snowTemperature = String(weather.snowTemperature);
}

// Tiny original vector truck, drawn in the same clipped player-edge canvas.
function drawSnowPlow(ctx: CanvasRenderingContext2D, x: number, direction: number, distance: number) {
  ctx.save();
  ctx.translate(x, stripHeight - 1);
  ctx.scale(direction, 1);
  // Snow powder pushed by the blade; bounded, purely decorative particles.
  for (let i = 0; i < 7; i++) {
    const phase = (distance * .07 + i / 7) % 1;
    ctx.globalAlpha = .8 * (1 - phase);
    ctx.fillStyle = pileColor;
    ctx.beginPath();
    ctx.arc(2 + phase * 12, -3 - Math.sin(phase * Math.PI) * (5 + i % 3 * 2), 1.1 + i % 2 * .4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Wheels and hubs.
  for (const center of [-42, -16]) {
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.arc(center, -5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath(); ctx.arc(center, -5, 2, 0, Math.PI * 2); ctx.fill();
  }
  // Chassis, rear equipment, cab, windshield and amber beacon.
  ctx.fillStyle = '#475569'; ctx.fillRect(-49, -12, 39, 5);
  ctx.fillStyle = '#f59e0b'; ctx.fillRect(-49, -23, 21, 11);
  ctx.fillStyle = '#d97706'; ctx.fillRect(-47, -21, 17, 3);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath(); ctx.moveTo(-28, -12); ctx.lineTo(-28, -28);
  ctx.lineTo(-18, -28); ctx.lineTo(-10, -19); ctx.lineTo(-10, -12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.beginPath(); ctx.moveTo(-25, -25); ctx.lineTo(-19, -25); ctx.lineTo(-14, -19); ctx.lineTo(-25, -19); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff7c2'; ctx.fillRect(-12, -16, 3, 3);
  ctx.fillStyle = Math.floor(distance / 18) % 2 ? '#fde68a' : '#f59e0b';
  ctx.fillRect(-24, -31, 6, 3);
  // Angled blade with a steel edge, aligned to the cleared portion of the bank.
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-11, -10); ctx.lineTo(-5, -6); ctx.stroke();
  ctx.fillStyle = '#f97316';
  ctx.beginPath(); ctx.moveTo(-8, -13); ctx.quadraticCurveTo(-9, -4, 0, -1);
  ctx.lineTo(-1, -4); ctx.lineTo(-3, -13); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(0, -1); ctx.stroke();
  ctx.restore();
}

function render(now: number) {
  frame = requestAnimationFrame(render);
  if (document.hidden) { cancelAnimationFrame(frame); frame = 0; lastFrame = 0; return; }
  // Cap at ~30 FPS, with bounded simulation deltas after a slow frame.
  if (lastFrame && now - lastFrame < 32) return;
  const dt = lastFrame ? (now - lastFrame) / 1000 : 0;
  lastFrame = now;
  const canvas = snowCanvas.value;
  const strip = pileCanvas.value;
  if (!canvas || !strip) return;
  const measured = dirty || now - lastMeasure >= 250;
  if (measured) { measure(); dirty = false; lastMeasure = now; }
  simulation.step(dt);
  const ctx = canvas.getContext('2d');
  const snow = strip.getContext('2d');
  if (!ctx || !snow) return;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = snowColor;
  for (const f of simulation.particles) {
    ctx.globalAlpha = f.alpha;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const surface = simulation.surface;
  const pile = simulation.pile;
  if (surface) {
    const w = surface.right - surface.left;
    snow.clearRect(0, 0, w, stripHeight);
    const gradient = snow.createLinearGradient(0, 0, 0, stripHeight);
    gradient.addColorStop(0, pileColor);
    gradient.addColorStop(1, pileShade);
    snow.fillStyle = gradient;
    snow.beginPath();
    snow.moveTo(0, stripHeight);
    // Smooth adjacent bins into rounded snow drifts rather than a polygonal edge.
    const points = pile.map((depth, i) => ({
      x: Math.min(w, (i + .5) * SNOW_BIN_WIDTH),
      y: stripHeight - depth,
    }));
    if (points.length) {
      snow.lineTo(0, points[0].y);
      snow.lineTo(points[0].x, points[0].y);
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i], b = points[i + 1];
        snow.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      const last = points[points.length - 1];
      snow.quadraticCurveTo(last.x, last.y, w, last.y);
    }
    snow.lineTo(w, stripHeight);
    snow.closePath();
    snow.fill();
    const plow = simulation.plow;
    if (plow) drawSnowPlow(snow, plow.x, plow.direction, plow.distance);
  }
  if (measured) {
    canvas.dataset.snowPlow = simulation.plow ? 'active' : 'idle';
    canvas.dataset.snowDepth = Math.max(0, ...pile).toFixed(1);
    canvas.dataset.snowRelief = (pile.length ? Math.max(...pile) - Math.min(...pile) : 0).toFixed(1);
  }
  if (now - lastSaveTime >= 2000) { savePile(); lastSaveTime = now; }
}

const invalidate = () => { dirty = true; };
onMounted(() => {
  season = snowSeasonKey();
  try { simulation.restorePile(parseSnowSnapshot(localStorage.getItem(SNOW_STORAGE_KEY), season)); }
  catch { /* Private browsing can block storage. */ }
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', savePile);
  observer = new ResizeObserver(invalidate);
  observer.observe(document.documentElement);
  window.addEventListener('resize', invalidate);
  if (!document.hidden) frame = requestAnimationFrame(render);
});
onBeforeUnmount(() => {
  savePile();
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('pagehide', savePile);
  cancelAnimationFrame(frame);
  observer?.disconnect();
  window.removeEventListener('resize', invalidate);
});
</script>

<style scoped>
.seasonal-snow-layer,
.seasonal-snow,
.seasonal-snow-pile {
  pointer-events: none;
  user-select: none;
}
.seasonal-snow {
  position: fixed;
  inset: 0;
  z-index: 5;
}
.seasonal-snow-pile {
  position: fixed;
  z-index: 59;
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .seasonal-snow-layer { display: none; }
}
</style>
