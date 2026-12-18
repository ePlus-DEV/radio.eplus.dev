import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseLibraryStationPath } from '../utils/library-card-playback.mjs';
import { addCollectionStation } from '../utils/personal-collections.mjs';
import { randomStationCandidates, pickRandomStation } from '../utils/surprise-radio.mjs';

const ROOT = process.cwd();
const read = (relativePath) => readFile(join(ROOT, relativePath), 'utf8');

test('FavoritesImport loads and retries the station search index on demand', async () => {
  const source = await read('components/panel/FavoritesImport.vue');
  assert.match(source, /const\s*\{\s*index,\s*loading,\s*error,\s*load\s*\}\s*=\s*useStationSearchIndex\(\)/);
  assert.match(source, /onMounted\(\(\)\s*=>\s*\{\s*void load\(\);\s*\}\)/);
  assert.match(source, /@click="void load\(\)"/);
  assert.match(source, /!loading\.value && \(error\.value \|\| !index\.value\.length\)\) void load\(\)/);
});

test('dot-containing station slugs work in library playback, collections, and surprise radio while rejecting traversal', async () => {
  assert.deepEqual(parseLibraryStationPath('/asia/viet-nam/voh-fm-99.9-mhz'), {
    area: 'asia',
    country: 'viet-nam',
    id: 'voh-fm-99.9-mhz',
  });
  for (const invalid of ['/asia/viet-nam/.', '/asia/viet-nam/..', '/asia/viet-nam/a..b', '/asia/viet-nam/.voh', '/asia/viet-nam/voh.']) {
    assert.equal(parseLibraryStationPath(invalid), null, invalid);
  }

  const updated = addCollectionStation(
    { id: 'vn', name: 'VN', stations: [] },
    { url: '/asia/viet-nam/voh-fm-99.9-mhz', title: 'VOH FM 99.9 MHz', image: '/img/asia/viet-nam/voh-fm-99.9-mhz.png' },
  );
  assert.equal(updated.stations.length, 1);

  const candidates = randomStationCandidates([
    { url: '/asia/viet-nam/voh-fm-99.9-mhz', station_name: 'VOH FM 99.9 MHz', station_country: 'Viet Nam' },
    { url: '/asia/viet-nam/..', station_name: 'Invalid Traversal', station_country: 'Viet Nam' },
    { url: '/asia/viet-nam/foo..bar', station_name: 'Invalid Double Dot', station_country: 'Viet Nam' },
  ]);
  assert.deepEqual(candidates.map(item => item.url), ['/asia/viet-nam/voh-fm-99.9-mhz']);
  assert.equal(pickRandomStation(candidates)?.url, '/asia/viet-nam/voh-fm-99.9-mhz');

  const surprise = await read('components/panel/SurpriseRadio.vue');
  assert.match(surprise, /\/\^\[a-z0-9\]\+\(\?:\[\.-\]\[a-z0-9\]\+\)\*\$\/\.test\(id\)/);
});

test('ListeningLibrary plays Global Radio stations through authorized provider resolver instead of missing country JSON', async () => {
  const source = await read('components/panel/ListeningLibrary.vue');
  assert.match(source, /if \(station\.url\.startsWith\('\/global-radio\/apple-music\/'\)\)/);
  assert.match(source, /useAuthorizedGlobalRadioPlayback/);
  assert.match(source, /\/catalog\/providers\/apple-music\.json/);
});

test('FeaturedStations renders loading spinner when a station is pending authorization', async () => {
  const source = await read('components/panel/FeaturedStations.vue');
  assert.match(source, /:name="isConnecting\(station\) \|\| station\.id === pendingStationId \? 'i-lucide-loader-circle'/);
  assert.match(source, /:class="isConnecting\(station\) \|\| station\.id === pendingStationId \? 'animate-spin'/);
});

test('Search Box protects inline pointer clicks against premature WebKit focusout hiding', async () => {
  const source = await read('components/search/Box.vue');
  assert.match(source, /@pointerdown="onPointerDownInside"/);
  assert.match(source, /if \(pointerDownInside\) return;/);
  assert.match(source, /onDocumentPointerDown/);
});

test('error.vue statistics navigation clears Nuxt error state and area index uses full areaKey and localized count label', async () => {
  const [errorPage, areaPage] = await Promise.all([
    read('error.vue'),
    read('pages/[area]/index.vue'),
  ]);
  assert.match(errorPage, /clearError\(\{ redirect: "\/statistics" \}\)/);
  assert.match(areaPage, /:chooseTheArea="areaKey"/);
  assert.match(areaPage, /t\('site_pages\.statistics\.metrics\.countries'\)/);
});

test('Player cleans up old HLS instance before playlist resolution and never spins indefinitely offline', async () => {
  const player = await read('components/player/Player.vue');
  const apply = player.split('const applySource = async (')[1].split('try {')[0];
  assert.match(apply, /destroyHls\(\);/, 'applySource must destroy previous HLS instance before awaiting playlist resolution');
  assert.match(apply, /waiting\.value = autoplay && !userPaused\.value && online\.value;/);

  const onPlay = player.split('const onPlay = async (): Promise<void> => {')[1].split('const onPause')[0];
  assert.match(onPlay, /if \(!online\.value\)\s*\{\s*waiting\.value = false;/);

  const scheduleReconnect = player.split('const scheduleReconnect = (): void => {')[1].split('const onPlay')[0];
  assert.match(scheduleReconnect, /if \(!online\.value\)\s*\{\s*waiting\.value = false;/);

  const fallbackProbe = player.split('const startFallbackProbe = (): void => {')[1].split('const configureNativeSource')[0];
  assert.match(fallbackProbe, /if \(!online\.value\)\s*\{\s*waiting\.value = false;\s*return;\s*\}/);

  const tryPlay = player.split('const tryPlay = async (): Promise<void> => {')[1].split('const startFallbackProbe')[0];
  assert.match(tryPlay, /if \(!online\.value\)\s*\{\s*waiting\.value = false;\s*return;\s*\}/);

  const volumeInput = player.split('const onVolumeInput = (event: Event): void => {')[1].split('const updateOnlineStatus')[0];
  assert.match(volumeInput, /if \(!Number\.isFinite\(nextVolume\)\) return;/);
});
