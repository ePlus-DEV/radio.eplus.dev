import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createPlaybackStation } from '../utils/playback-station.mjs';
import { rankPlaybackSourcesByQuality, extractVerifiedBitrates } from '../utils/station-quality.mjs';

const readJson = path => JSON.parse(
  readFileSync(new URL('../' + path, import.meta.url), 'utf8'),
);

const world = readJson('public/radio/world.json');
const catalog = readJson('public/radio/north-america/united-states.json');

test('United States is a North America country with flag, data and timezone', () => {
  const entry = world.north_america['united-states'];
  assert.ok(entry, 'united-states must exist in world metadata');
  assert.equal(entry.name, 'world.north_america.united_states');
  assert.equal(entry.flag, '/img/north-america/flags/united-states.png');
  assert.equal(entry.data, '/assets/radio/north-america/united-states.json');
  assert.equal(entry.timezone, 'America/New_York');
  assert.ok(existsSync(new URL('../public' + entry.flag, import.meta.url)));
});

test('all seven locales name the United States', () => {
  for (const name of ['en-US', 'vi-VN', 'fr-FR', 'ja-JP', 'ru-RU', 'zh-CN', 'zh-TW']) {
    const lang = readJson('lang/' + name + '.json');
    assert.ok(
      typeof lang.world.north_america.united_states === 'string'
        && lang.world.north_america.united_states.trim(),
      name,
    );
  }
});

test('United States catalog seeds verified stations including La Pegadera Digital', () => {
  assert.equal(Object.keys(catalog).length, 19);
  for (const slug of ['npr-24-hour', 'kexp', 'kcrw-89-9-fm', 'jazz24', 'wqxr', 'la-pegadera-digital']) {
    assert.ok(catalog[slug], slug + ' must be listed');
  }
  const pegadera = catalog['la-pegadera-digital'];
  assert.equal(pegadera.title, 'La Pegadera Digital');
  assert.equal(pegadera.type, 'audio/aac');
  assert.equal(pegadera.stream, 'https://s4.radio.co/s1d29c8a13/low');
  assert.equal(pegadera.language, 'Spanish');
});

test('every United States station has an HTTPS stream and local PNG artwork', () => {
  for (const [slug, entry] of Object.entries(catalog)) {
    assert.match(entry.stream, /^https:\/\//, slug);
    assert.equal(entry.cros, false, slug);
    assert.match(entry.features, /^\/img\/north-america\/united-states\/.+\.png$/, slug);
    const logo = readFileSync(new URL('../public' + entry.features, import.meta.url));
    assert.deepEqual([...logo.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], slug);
    assert.ok(logo.length > 512, slug + ' artwork should not be an empty placeholder');
  }
});

test('Botflix Radioo keeps both direct AAC streams when switching quality', () => {
  const id = 'botflix-radioo';
  const meta = catalog[id];
  assert.equal(meta.title, 'Botflix Radioo');
  assert.equal(meta.url, 'https://botflixradioo.com/');
  const { sources } = createPlaybackStation({
    area: 'north-america', country: 'united-states', id, meta,
  });
  assert.deepEqual(extractVerifiedBitrates(sources), [64, 192]);
  assert.ok(sources.every(s => s.type === 'audio/aac' && !s.proxied));
  const primary = 'https://streamer.radio.co/s9a23f1380/listen';
  const low = 'https://streamer.radio.co/s9a23f1380/low';
  const order = mode => rankPlaybackSourcesByQuality(sources, mode).map(s => s.src);
  assert.deepEqual(order('auto'), [primary, low]);
  assert.deepEqual(order('data-saver'), [low, primary]);
  assert.deepEqual(order('highest'), [primary, low]);
});

test('Botflix Radioo uses its own local artwork instead of the ePlus app icon', () => {
  const station = catalog['botflix-radioo'];
  assert.match(station.artwork_source_url, /^https:\/\/images\.radio\.co\/station_logos\/s9a23f1380\./);
  const logo = readFileSync(new URL('../public' + station.features, import.meta.url));
  const appIcon = readFileSync(new URL('../public/brand/android-chrome-192x192.png', import.meta.url));
  assert.ok(!logo.equals(appIcon), 'Do not restore the generic app icon for Botflix Radioo');
});

test('US station logos are distinct and never fall back to app or WordPress icons', () => {
  const seen = new Set();
  const appIcon = readFileSync(new URL('../public/brand/android-chrome-192x192.png', import.meta.url));
  for (const [slug, station] of Object.entries(catalog)) {
    const logo = readFileSync(new URL('../public' + station.features, import.meta.url));
    assert.ok(!logo.equals(appIcon), slug);
    const key = createHash('sha256').update(logo).digest('hex');
    // The previous WXPN file was the generic WordPress icon.
    assert.notEqual(key, '342df98db67a9804afae7f1f8e74c9019ac3bc05b38b363d457fda5ae8348324', slug);
    assert.ok(!seen.has(key), slug + ' duplicates another station logo');
    seen.add(key);
  }
  assert.equal(new URL(catalog['wxpn-88-5-fm'].artwork_source_url).hostname, 'xpn.org');
});
