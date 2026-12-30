import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { createHlsSession, listenForNativeHlsReady } from '../utils/hls-session.mjs';

class FakeHls {
  static Events = { MEDIA_ATTACHED: 'attached', MANIFEST_PARSED: 'ready', ERROR: 'error', FRAG_PARSING_METADATA: 'id3' };
  static ErrorTypes = { NETWORK_ERROR: 'network', MEDIA_ERROR: 'media' };
  events = new Map();
  calls = [];
  on(event, listener) { this.events.set(event, listener); }
  emit(event, data) { this.events.get(event)?.(event, data); }
  attachMedia(media) { this.calls.push(media); this.emit('attached'); }
  loadSource(url) { this.calls.push(url); }
  startLoad() { this.calls.push('retry'); }
  recoverMediaError() { this.calls.push('repair'); }
  destroy() { this.calls.push('destroy'); this.emit('ready'); }
}

function setup(overrides = {}) {
  const events = [];
  const session = createHlsSession(FakeHls, {
    isCurrent: () => true,
    onReady: () => events.push('ready'),
    onMetadata: data => events.push(data),
    onFailure: () => true,
    onRecover: () => events.push('watchdog'),
    onFallback: unsupported => events.push(unsupported ? 'unsupported' : 'fallback'),
    ...overrides,
  });
  session.attach('one media element', 'primary');
  return { session, events, engine: session.engine };
}

test('attach loads one source and waits for manifest before notifying the player', () => {
  const { engine, events } = setup();
  assert.deepEqual(engine.calls, ['one media element', 'primary']);
  assert.deepEqual(events, []);
  engine.emit('ready');
  engine.emit('id3', 'track');
  assert.deepEqual(events, ['ready', 'track']);
});

test('one network and one media recovery per session, then delegate to bounded fallback', () => {
  const { engine, events } = setup();
  engine.emit('error', { fatal: false, type: 'network' });
  for (const type of ['network', 'network', 'media', 'media']) engine.emit('error', { fatal: true, type });
  assert.deepEqual(engine.calls.slice(2), ['retry', 'repair']);
  assert.deepEqual(events, ['watchdog', 'fallback', 'watchdog', 'unsupported']);
  const next = setup();
  next.engine.emit('error', { fatal: true, type: 'network' });
  assert.equal(next.engine.calls.at(-1), 'retry');
});

test('offline or disabled recovery does not start a new request', () => {
  const { engine, events } = setup({ onFailure: () => false, onMetadata: undefined });
  engine.emit('error', { fatal: true, type: 'network' });
  assert.equal(engine.events.has('id3'), false);
  assert.equal(engine.calls.length, 2);
  assert.deepEqual(events, []);
});

test('replaced and disposed sessions ignore late events including synchronous teardown', () => {
  let current = true;
  const { session, engine, events } = setup({ isCurrent: () => current });
  function lateEvents() {
    engine.emit('attached');
    engine.emit('ready');
    engine.emit('id3', 'stale');
    engine.emit('error', { fatal: true, type: 'network' });
  }
  current = false;
  lateEvents();
  current = true;
  session.destroy();
  session.destroy();
  lateEvents();
  assert.deepEqual(engine.calls, ['one media element', 'primary', 'destroy']);
  assert.deepEqual(events, []);
});

test('native source switches remove pending listeners even if metadata never arrives', () => {
  const media = new EventTarget();
  let plays = 0;
  for (let i = 0; i < 100; i++) {
    const detach = listenForNativeHlsReady(media, () => plays++);
    detach();
  }
  assert.equal(getEventListeners(media, 'loadedmetadata').length, 0);
  listenForNativeHlsReady(media, () => plays++);
  media.dispatchEvent(new Event('loadedmetadata'));
  media.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(plays, 1);
});
