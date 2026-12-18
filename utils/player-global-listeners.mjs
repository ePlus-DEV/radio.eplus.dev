// Single-owner manager for global window and document event subscriptions
// attached while the global Player is mounted. Validates all handlers before
// subscribing and returns an idempotent teardown closure.

export const PLAYER_GLOBAL_LISTENER_KEYS = Object.freeze([
  'stopListeningDuration',
  'restoreListeningAfterPageShow',
  'resetListeningTracking',
  'checkSleepDeadline',
  'updateViewport',
  'updateOnlineStatus',
]);

/**
 * Subscribe global window and document listeners needed by the audio session.
 *
 * @param {EventTarget} windowTarget
 * @param {EventTarget} documentTarget
 * @param {Record<string, EventListener>} handlers
 * @returns {() => void} Idempotent cleanup callback removing exact subscriptions.
 */
export function bindPlayerGlobalListeners(windowTarget, documentTarget, handlers) {
  for (const target of [windowTarget, documentTarget]) {
    if (
      !target
      || typeof target.addEventListener !== 'function'
      || typeof target.removeEventListener !== 'function'
    ) {
      throw new TypeError('Window and document targets with event methods are required');
    }
  }

  for (const key of PLAYER_GLOBAL_LISTENER_KEYS) {
    if (typeof handlers?.[key] !== 'function') {
      throw new TypeError(`Missing global player handler: ${key}`);
    }
  }

  const subscriptions = [
    [windowTarget, 'pagehide', handlers.stopListeningDuration],
    [windowTarget, 'pageshow', handlers.restoreListeningAfterPageShow],
    [windowTarget, 'radio:listening-duration-reset', handlers.resetListeningTracking],
    [documentTarget, 'visibilitychange', handlers.checkSleepDeadline],
    [windowTarget, 'pageshow', handlers.checkSleepDeadline],
    [windowTarget, 'resize', handlers.updateViewport],
    [windowTarget, 'online', handlers.updateOnlineStatus],
    [windowTarget, 'offline', handlers.updateOnlineStatus],
  ];

  for (const [target, eventName, listener] of subscriptions) {
    target.addEventListener(eventName, listener);
  }

  let detached = false;
  return () => {
    if (detached) return;
    detached = true;
    for (const [target, eventName, listener] of subscriptions) {
      target.removeEventListener(eventName, listener);
    }
  };
}
