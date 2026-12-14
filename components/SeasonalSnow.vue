<template>
  <div class="seasonal-snow" aria-hidden="true" data-testid="seasonal-snow">
    <span v-for="(flake, index) in flakes" :key="index" class="seasonal-flake" :style="flake" />
  </div>
</template>

<script setup lang="ts">
// A fixed, deterministic field avoids random changes on route updates.
const flakes = Array.from({ length: 44 }, (_, i) => {
  const duration = 14 + (i * 7 % 15);
  return {
    '--snow-x': ((i * 37 + 5) % 100) + '%',
    '--snow-size': (2 + i % 4) + 'px',
    '--snow-duration': duration + 's',
    '--snow-delay': -(i * 11 % duration) + 's',
    '--snow-drift': ((i * 23 % 71) - 35) + 'px',
    '--snow-alpha': (0.22 + (i % 5) * 0.09).toFixed(2),
  };
});
</script>

<style scoped>
.seasonal-snow {
  position: fixed;
  inset: 0;
  z-index: 5;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
}
.seasonal-flake {
  position: absolute;
  top: -8px;
  left: var(--snow-x);
  width: var(--snow-size);
  height: var(--snow-size);
  border-radius: 50%;
  background: var(--radio-snow-color);
  opacity: var(--snow-alpha);
  animation: seasonal-fall var(--snow-duration) var(--snow-delay) linear infinite;
}
@keyframes seasonal-fall {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(var(--snow-drift), calc(100vh + 16px), 0); }
}
@media (max-width: 767px) {
  .seasonal-flake:nth-child(n + 19) { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .seasonal-snow { display: none; }
}
</style>
