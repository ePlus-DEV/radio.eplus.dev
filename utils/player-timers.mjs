// Scoped timer helpers for the single global Player instance.
// Ensures connect clocks and grouped cleanup are idempotent across pause,
// station switches, failures and unmount lifecycle boundaries.

import { CONNECTING_SLOW_AFTER_MS } from './playback-recovery-policy.mjs';

/**
 * Create an idempotent connect-clock controller that detects slow initial
 * buffering without leaking duplicate slow-connect timers.
 *
 * @param {object} options
 * @param {(startedAt: number) => void} options.onStart
 * @param {() => void} options.onSlow
 * @param {() => void} options.onClear
 * @param {() => boolean} options.isWaiting
 * @param {number} [options.slowAfterMs]
 * @param {() => number} [options.now]
 * @param {(fn: () => void, ms: number) => unknown} [options.setTimeoutFn]
 * @param {(id: unknown) => void} [options.clearTimeoutFn]
 */
export function createConnectClock({
  onStart,
  onSlow,
  onClear,
  isWaiting,
  slowAfterMs = CONNECTING_SLOW_AFTER_MS,
  now = () => Date.now(),
  setTimeoutFn = (...args) => globalThis.setTimeout(...args),
  clearTimeoutFn = id => globalThis.clearTimeout(id),
}) {
  if (
    typeof onStart !== 'function'
    || typeof onSlow !== 'function'
    || typeof onClear !== 'function'
    || typeof isWaiting !== 'function'
  ) {
    throw new TypeError('Connect clock callbacks must be functions');
  }

  let active = false;
  let slowTimer = null;

  const clearTimer = () => {
    if (slowTimer !== null) {
      clearTimeoutFn(slowTimer);
      slowTimer = null;
    }
  };

  const start = () => {
    if (active) return false;
    active = true;
    const startedAt = now();
    onStart(startedAt);
    clearTimer();
    slowTimer = setTimeoutFn(() => {
      slowTimer = null;
      if (active && isWaiting()) {
        onSlow();
      }
    }, slowAfterMs);
    return true;
  };

  const clear = () => {
    active = false;
    clearTimer();
    onClear();
  };

  return {
    start,
    clear,
    isActive: () => active,
  };
}
