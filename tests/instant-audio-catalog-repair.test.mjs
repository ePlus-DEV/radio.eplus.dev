import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stationCatalogIdentity } from '../utils/station-catalog-identity.mjs';

const ROOT = process.cwd();
const STATION_ID_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const EPHEMERAL_TOKEN_RE = /[?&](?:zt|token|tvf|skey)=/i;
const HTML_ENDPOINT_RE = /\.html?(\?|$)|^https?:\/\/(?:tunein\.com|zeno\.fm\/radio\/|mini\.imbc\.com)/i;

test('all country radio catalogs follow valid station schema, local artwork paths, and non-token streams', async () => {
  const radioRoot = join(ROOT, 'public/radio');
  const world = JSON.parse(await readFile(join(radioRoot, 'world.json'), 'utf8'));
  const worldTs = await readFile(join(ROOT, 'data/world.ts'), 'utf8');

  let totalStations = 0;
  for (const area of await readdir(radioRoot)) {
    const areaDir = join(radioRoot, area);
    if (area === 'artwork' || !statSync(areaDir).isDirectory()) continue;
    for (const file of (await readdir(areaDir)).filter((name) => name.endsWith('.json'))) {
      const country = file.replace(/\.json$/, '');
      const catalog = JSON.parse(await readFile(join(areaDir, file), 'utf8'));
      const seenIdentities = new Set();

      for (const [id, station] of Object.entries(catalog)) {
        totalStations++;
        const label = `${area}/${country}/${id}`;
        assert.match(id, STATION_ID_RE, `${label}: invalid station slug ID`);
        assert.equal(typeof station.title, 'string', `${label}: title must be string`);
        assert.ok(station.title.trim().length > 0, `${label}: title must be non-empty`);
        assert.equal(typeof station.stream, 'string', `${label}: stream must be string (never null)`);

        if (station.stream) {
          assert.match(station.stream, /^https?:\/\//i, `${label}: stream must use HTTP(S)`);
          assert.doesNotMatch(station.stream, EPHEMERAL_TOKEN_RE, `${label}: primary stream must not embed ephemeral token`);
          if (station.stream.startsWith('http://')) {
            assert.equal(station.cros, true, `${label}: plain HTTP primary stream must enable cros: true`);
          }
        }

        if (station.features?.startsWith('/')) {
          const assetPath = join(ROOT, 'public', station.features.slice(1));
          assert.equal(existsSync(assetPath), true, `${label}: missing local artwork ${station.features}`);
        }

        // Guard against adding duplicate canonical identities in newly synced InstantAudio records
        if (station.source === 'instant-audio') {
          assert.doesNotMatch(station.stream, HTML_ENDPOINT_RE, `${label}: synced stream must not be an HTML page`);
          const ident = stationCatalogIdentity({ title: station.title, url: station.url || '' });
          if (ident) {
            assert.equal(seenIdentities.has(ident), false, `${label}: duplicate instant-audio catalog identity`);
            seenIdentities.add(ident);
          }
        }
      }

      if (world[area]?.[country] && world[area][country].station > 0) {
        assert.equal(
          world[area][country].station,
          Object.keys(catalog).length,
          `${area}/${country}: world.json count mismatch`,
        );
      }
    }
  }

  assert.ok(totalStations >= 4500, `Expected synced catalog >= 4500 stations, found ${totalStations}`);
  assert.match(worldTs, /"united-kingdom":\s*\{[^}]*"station": 138/);
});

test('repaired Congo, Indonesia, Korea, Vietnam, Australia, and Hungary regressions stay fixed', async () => {
  const readCatalog = async (rel) => JSON.parse(await readFile(join(ROOT, 'public/radio', rel), 'utf8'));

  const congo = await readCatalog('africa/congo.json');
  assert.equal(Object.keys(congo).length >= 19, true);
  for (const [id, station] of Object.entries(congo)) {
    assert.doesNotMatch(String(station.features), /congo-the-democratic-republic-of-the/);
    if (station.features?.startsWith('/img/africa/congo/')) {
      assert.equal(existsSync(join(ROOT, 'public', station.features.slice(1))), true, `congo/${id} artwork missing`);
    }
  }

  const indonesia = await readCatalog('asia/indonesia.json');
  assert.equal(indonesia['swaragama-jogja'].cros, true);

  const korea = await readCatalog('asia/korea.json');
  assert.equal(korea['ebs-ladio-bangsong'].title, 'EBS 라디오 FM');
  assert.match(korea['ebs-ladio-bangsong'].stream, /ebsonair\.ebs\.co\.kr/);
  assert.match(korea['arirang-radio'].stream, /arirang_3ch/);
  assert.doesNotMatch(korea['mbc-pyojunfm-ladio'].stream, /\.html/i);
  assert.doesNotMatch(korea['mbc-fm4u-deudgi'].stream, /\.html/i);
  assert.equal(korea['arirang-radio-duplicate'], undefined);
  assert.equal(korea['alilang-ladio-deudgi'], undefined);

  const vietnam = await readCatalog('asia/viet-nam.json');
  assert.equal(vietnam['radio-dong-thap'], undefined, 'must repair dong-thap instead of duplicating');
  assert.match(vietnam['dong-thap'].stream, /618b88f69e53b\.streamlock\.net\/THDTR/);
  assert.equal(
    vietnam.vov1.streams.some((s) => s.url === 'https://audio-lss.vov.vn/live/vov1.m3u8'),
    true,
  );
  assert.equal(
    vietnam.vov2.streams.some((s) => s.url === 'https://audio-lss.vov.vn/live/vov2.m3u8'),
    true,
  );

  const australia = await readCatalog('oceania/australia.json');
  assert.doesNotMatch(australia.metro.stream, /index\.html/i);

  const hungary = await readCatalog('europe/hungary.json');
  assert.doesNotMatch(hungary['inforadio-instant-audio'].stream, /index\.html/i);
});
