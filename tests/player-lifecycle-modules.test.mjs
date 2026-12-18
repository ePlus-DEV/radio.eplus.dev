import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildRecoveryDiagnostics,
  formatSourceFormat,
  formatSourceHost,
  formatSourceName,
  isHlsSource,
} from '../utils/player-source-metadata.mjs';
import { createConnectClock } from '../utils/player-timers.mjs';
import {
  PLAYER_GLOBAL_LISTENER_KEYS,
  bindPlayerGlobalListeners,
} from '../utils/player-global-listeners.mjs';

function createFakeEventTarget() {
  const listeners = new Map();
  const added = [];
  const removed = [];
  return {
    listeners,
    added,
    removed,
    addEventListener(type, fn) {
      added.push(type);
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      removed.push(type);
      listeners.get(type)?.delete(fn);
    },
    emit(type, payload = {}) {
      for (const fn of listeners.get(type) || []) fn(payload);
    },
  };
}

const tMock = (key, params) => `${key}${params ? ':' + JSON.stringify(params) : ''}`;

test('player-source-metadata formats names, streams, hosts, and safe diagnostics', () => {
  assert.equal(isHlsSource({ src: 'https://cdn.example/stream.m3u8?token=abc', type: '' }), true);
  assert.equal(isHlsSource({ src: 'https://cdn.example/live', type: 'application/vnd.apple.mpegurl' }), true);
  assert.equal(isHlsSource({ src: 'https://cdn.example/live.mp3', type: 'audio/mpeg' }), false);

  assert.equal(formatSourceName({ label: ' VOV HQ ', source: 'primary' }, 0, tMock), 'VOV HQ');
  assert.equal(formatSourceName({ source: 'primary' }, 0, tMock), 'player.primary_source');
  assert.equal(formatSourceName({ source: 'alternative' }, 1, tMock), 'player.alternative_source');
  assert.equal(formatSourceName({ source: 'backup-aac' }, 2, tMock), 'Backup Aac');
  assert.equal(formatSourceName({}, 2, tMock), 'player.source_number:{"number":3}');

  assert.equal(formatSourceFormat({ src: 'https://a.test/live.m3u8?x=1', type: '' }, tMock), 'HLS');
  assert.equal(formatSourceFormat({ src: 'https://a.test/live', type: 'audio/aac' }, tMock), 'AAC');
  assert.equal(formatSourceFormat({ src: 'https://a.test/live.mp3', type: '' }, tMock), 'MP3');
  assert.equal(formatSourceFormat({ src: 'https://a.test/live.opus', type: '' }, tMock), 'OPUS');
  assert.equal(formatSourceFormat({ src: 'https://a.test/stream', type: '' }, tMock), 'player.stream_format');

  assert.equal(formatSourceHost({ src: 'https://www.radio.example.com/live.mp3' }, tMock), 'radio.example.com');
  assert.equal(formatSourceHost({ src: 'not-a-url', proxied: true }, tMock), 'player.proxy');
  assert.equal(formatSourceHost({ src: 'not-a-url', proxied: false }, tMock), 'player.direct');

  const diag = buildRecoveryDiagnostics({
    sourceList: [{ label: 'Main Feed', src: 'https://secret.example/live.m3u8?accessKey=123', type: 'application/vnd.apple.mpegurl' }],
    activeSourceIndex: 0,
    attemptCount: 9,
    maxAttempts: 6,
    failureReason: 'timeout',
    lastPlayedAt: null,
    locale: 'en-US',
    t: tMock,
  });
  assert.deepEqual(diag, {
    sourceIndex: 1,
    sourceCount: 1,
    sourceLabel: 'Main Feed',
    retryAttempt: 6,
    maxAttempts: 6,
    failureReason: 'timeout',
    lastPlayedAt: '',
  });
  assert.doesNotMatch(JSON.stringify(diag), /accessKey|secret\.example/);
});

test('createConnectClock prevents duplicate timers and cancels pending slow callbacks on clear', () => {
  const scheduled = [];
  const cleared = [];
  let timerId = 0;
  let startedValue = null;
  let slowCalls = 0;
  let clearCalls = 0;
  let waiting = true;

  const clock = createConnectClock({
    slowAfterMs: 20_000,
    now: () => 123456,
    setTimeoutFn: (fn, ms) => {
      const id = ++timerId;
      scheduled.push({ id, fn, ms });
      return id;
    },
    clearTimeoutFn: id => cleared.push(id),
    onStart: ts => { startedValue = ts; },
    onSlow: () => { slowCalls += 1; },
    onClear: () => {
      startedValue = null;
      clearCalls += 1;
    },
    isWaiting: () => waiting,
  });

  assert.equal(clock.start(), true);
  assert.equal(startedValue, 123456);
  assert.equal(clock.start(), false, 'second start while active must not schedule duplicate timer');
  assert.equal(scheduled.length, 1);

  waiting = false;
  scheduled[0].fn();
  assert.equal(slowCalls, 0, 'must not mark slow when player is no longer waiting');

  clock.clear();
  assert.equal(clearCalls, 1);
  assert.equal(clock.isActive(), false);

  assert.equal(clock.start(), true);
  assert.equal(scheduled.length, 2);
  waiting = true;
  clock.clear();
  assert.ok(cleared.includes(scheduled[1].id));
  scheduled[1].fn();
  assert.equal(slowCalls, 0, 'cleared clock callback must ignore stale timer tick');

  assert.throws(() => createConnectClock({}), /callbacks must be functions/);
});

test('bindPlayerGlobalListeners attaches all targets atomically and detaches idempotently', () => {
  const win = createFakeEventTarget();
  const doc = createFakeEventTarget();
  const counts = Object.fromEntries(PLAYER_GLOBAL_LISTENER_KEYS.map(key => [key, 0]));
  const handlers = Object.fromEntries(
    PLAYER_GLOBAL_LISTENER_KEYS.map(key => [key, () => { counts[key] += 1; }]),
  );

  const detach = bindPlayerGlobalListeners(win, doc, handlers);
  assert.equal(win.added.length, 7);
  assert.equal(doc.added.length, 1);

  win.emit('pagehide');
  win.emit('pageshow');
  win.emit('radio:listening-duration-reset');
  win.emit('resize');
  win.emit('online');
  win.emit('offline');
  doc.emit('visibilitychange');

  assert.equal(counts.stopListeningDuration, 1);
  assert.equal(counts.restoreListeningAfterPageShow, 1);
  assert.equal(counts.resetListeningTracking, 1);
  assert.equal(counts.checkSleepDeadline, 2);
  assert.equal(counts.updateViewport, 1);
  assert.equal(counts.updateOnlineStatus, 2);

  detach();
  assert.equal(win.removed.length, 7);
  assert.equal(doc.removed.length, 1);

  detach();
  assert.equal(win.removed.length, 7, 'second teardown must be idempotent');
  assert.equal(doc.removed.length, 1);

  win.emit('pagehide');
  doc.emit('visibilitychange');
  assert.equal(counts.stopListeningDuration, 1, 'no handler runs after teardown');
  assert.equal(counts.checkSleepDeadline, 2);

  assert.throws(() => bindPlayerGlobalListeners(null, doc, handlers), TypeError);
  assert.throws(
    () => bindPlayerGlobalListeners(createFakeEventTarget(), createFakeEventTarget(), {}),
    /Missing global player handler/,
  );
});

test('Player.vue delegates source metadata, connect clock, and global listeners cleanly', async () => {
  const player = await readFile(new URL('../components/player/Player.vue', import.meta.url), 'utf8');
  assert.match(player, /from "~\/utils\/player-source-metadata\.mjs"/);
  assert.match(player, /from "~\/utils\/player-timers\.mjs"/);
  assert.match(player, /from "~\/utils\/player-global-listeners\.mjs"/);
  assert.match(player, /unbindGlobalListeners\(\)/);
  assert.doesNotMatch(player, /window\.addEventListener\(/);
  assert.doesNotMatch(player, /window\.removeEventListener\(/);
  assert.doesNotMatch(player, /document\.addEventListener\(/);
  assert.doesNotMatch(player, /document\.removeEventListener\(/);
});
