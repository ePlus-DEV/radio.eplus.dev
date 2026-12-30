import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPlaybackStation } from '../utils/playback-station.mjs';
import {
  STREAM_QUALITY_MODES,
  normalizeStreamQuality,
  extractVerifiedSourceMetadata,
  extractVerifiedBitrates,
  hasVerifiedQualityOptions,
  rankPlaybackSourcesByQuality,
  selectHlsAdaptivePlan,
  applyHlsQuality,
} from '../utils/station-quality.mjs';
import {
  DEFAULT_LISTENER_PREFERENCES,
  parseListenerPreferences,
} from '../utils/listener-preferences.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('single-source and unverified multi-source stations never expose fake quality options', () => {
  assert.deepEqual(STREAM_QUALITY_MODES, ['auto', 'data-saver', 'highest']);
  assert.equal(normalizeStreamQuality('data-saver'), 'data-saver');
  assert.equal(normalizeStreamQuality('HIGHEST'), 'highest');
  assert.equal(normalizeStreamQuality('ultra-hd'), 'auto');

  const unverifiedStation = createPlaybackStation({
    area: 'asia',
    country: 'viet-nam',
    id: 'vov-example',
    meta: {
      title: 'VOV',
      stream: 'https://a.test/primary.m3u8',
      streams: [{ url: 'https://b.test/backup.mp3', source: 'alternative' }],
    },
  });
  assert.equal(hasVerifiedQualityOptions(unverifiedStation.sources), false);
  assert.deepEqual(extractVerifiedBitrates(unverifiedStation.sources), []);

  // Even if equal bitrates are verified on primary + backup, there is only 1 tier.
  const sameBitrate = [
    { src: 'https://a.test/1.mp3', bitrateKbps: 128 },
    { src: 'https://b.test/2.mp3', bitrateKbps: 128 },
  ];
  assert.equal(hasVerifiedQualityOptions(sameBitrate), false);

  // Unverified `technical` records without valid timestamp or provenance are ignored.
  assert.equal(extractVerifiedSourceMetadata({ bitrateKbps: 64, provenance: 'guessed', checkedAt: '2026-12-18T00:00:00Z' }), null);
  assert.equal(extractVerifiedSourceMetadata({ bitrateKbps: 64, provenance: 'icy-headers', checkedAt: 'invalid' }), null);
});

test('verified multi-bitrate sources rank cleanly while preserving all fallbacks', () => {
  const station = createPlaybackStation({
    area: 'europe',
    country: 'united-kingdom',
    id: 'classic-fm',
    meta: {
      title: 'Classic FM',
      stream: 'https://a.test/48.aac',
      technical: { format: 'AAC', codec: 'AAC', bitrateKbps: 48, provenance: 'icy-headers', checkedAt: '2026-12-18T07:00:00Z' },
      streams: [
        {
          url: 'https://b.test/128.mp3',
          source: 'alternative',
          technical: { format: 'MP3', codec: 'MP3', bitrateKbps: 128, provenance: 'icy-headers', checkedAt: '2026-12-18T07:00:00Z' },
        },
        { url: 'https://c.test/unprobed.aac', source: 'alternative' },
      ],
    },
  });

  assert.equal(hasVerifiedQualityOptions(station.sources), true);
  assert.deepEqual(extractVerifiedBitrates(station.sources), [48, 128]);

  const autoOrder = rankPlaybackSourcesByQuality(station.sources, 'auto').map(s => s.src);
  assert.deepEqual(autoOrder, ['https://a.test/48.aac', 'https://b.test/128.mp3', 'https://c.test/unprobed.aac']);

  const saverOrder = rankPlaybackSourcesByQuality(station.sources, 'data-saver').map(s => s.src);
  assert.deepEqual(saverOrder, ['https://a.test/48.aac', 'https://b.test/128.mp3', 'https://c.test/unprobed.aac']);

  const highestOrder = rankPlaybackSourcesByQuality(station.sources, 'highest').map(s => s.src);
  assert.deepEqual(highestOrder, ['https://b.test/128.mp3', 'https://a.test/48.aac', 'https://c.test/unprobed.aac']);
});

test('selectHlsAdaptivePlan caps to lowest level in data-saver and uncapped in auto/highest', () => {
  const levels = [{ bitrate: 128000 }, { bitrate: 64000 }];

  assert.deepEqual(selectHlsAdaptivePlan(levels, 'data-saver'), {
    multiLevel: true,
    autoLevelCapping: 1,
    nextLevel: 1,
    selectedBitrateKbps: 64,
  });

  assert.deepEqual(selectHlsAdaptivePlan(levels, 'highest'), {
    multiLevel: true,
    autoLevelCapping: -1,
    nextLevel: 0,
    selectedBitrateKbps: 128,
  });

  assert.deepEqual(selectHlsAdaptivePlan(levels, 'auto'), {
    multiLevel: true,
    autoLevelCapping: -1,
    nextLevel: -1,
    selectedBitrateKbps: null,
  });

  assert.equal(selectHlsAdaptivePlan([{ bitrate: 128000 }], 'data-saver').multiLevel, false);
});

test('listener preferences persist valid streamQuality and reject untrusted values', () => {
  assert.equal(DEFAULT_LISTENER_PREFERENCES.streamQuality, 'auto');
  assert.equal(parseListenerPreferences({ streamQuality: 'data-saver' }).streamQuality, 'data-saver');
  assert.equal(parseListenerPreferences({ streamQuality: 'highest' }).streamQuality, 'highest');
  assert.equal(parseListenerPreferences({ streamQuality: '<script>' }).streamQuality, 'auto');
});

test('Settings, Player, NowPlaying, and all 7 locales integrate stream quality cleanly', async () => {
  const [settings, player, nowPlaying] = await Promise.all([
    read('pages/settings.vue'),
    read('components/player/Player.vue'),
    read('components/player/NowPlaying.vue'),
  ]);
  assert.match(settings, /preferences\.setStreamQuality/);
  assert.match(player, /hasVerifiedQualityOptions/);
  assert.match(player, /rankPlaybackSourcesByQuality/);
  assert.match(player, /watch\(\(\) => preferences.streamQuality, mode => applyHlsQuality/);
  assert.match(player, /v-if="hasQualityControl"/);
  assert.match(nowPlaying, /v-if="qualityItems\?\.length"/);

  for (const locale of ['en-US', 'vi-VN', 'fr-FR', 'ja-JP', 'ru-RU', 'zh-CN', 'zh-TW']) {
    const lang = JSON.parse(await read('lang/' + locale + '.json'));
    for (const key of [
      'stream_quality',
      'stream_quality_hint',
      'quality_auto',
      'quality_data_saver',
      'quality_highest',
      'quality_short_auto',
      'quality_short_saver',
      'quality_short_highest',
      'quality_measured_note',
    ]) {
      assert.ok(typeof lang.listener_settings?.[key] === 'string' && lang.listener_settings[key].trim(), `${locale}: ${key}`);
    }
  }
});

test('live HLS changes quality on one instance and restores adaptive mode even with no buffered next level', () => {
  const changes = [];
  const hls = {
    levels: [{ bitrate: 64000 }, { bitrate: 192000 }],
    manualLevel: -1,
    autoLevelCapping: -1,
    get nextLevel() { return -1; },
    set nextLevel(level) { this.manualLevel = level; changes.push(level); },
  };
  applyHlsQuality(hls, 'data-saver');
  assert.equal(hls.autoLevelCapping, 0);
  applyHlsQuality(hls, 'highest');
  assert.equal(hls.autoLevelCapping, -1);
  applyHlsQuality(hls, 'auto');
  applyHlsQuality(hls, 'auto');
  hls.levels.pop();
  applyHlsQuality(hls, 'data-saver');
  applyHlsQuality(null, 'highest');
  assert.deepEqual(changes, [0, 1, -1]);
});
