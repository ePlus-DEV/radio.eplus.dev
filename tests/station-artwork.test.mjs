import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { classifyStationArtwork } from '../scripts/sync-instant-audio.mjs';

const root = new URL('../public/', import.meta.url);
const digest = data => createHash('sha256').update(data).digest('hex');

test('station initials remain eligible for replacement by station artwork', () => {
  const result = classifyStationArtwork('/img/europe/ireland/sample-monogram.svg');
  assert.equal(result.status, 'fallback');
  assert.equal(result.needs_reprocess, true);
  assert.equal(classifyStationArtwork('/img/europe/ireland/rte-gold.png').status, 'local');
});

test('catalog artwork excludes known generic logos and hotlink error images', () => {
  const placeholders = new Set([
    'ef43d7bb8f7c418e8cdee61b46849228392c888fdb3c78288afbd892c2b973e8', // Instant Audio
    '1cca498904b87c8b14e4100203f31d6bd9b9cac47da3b99ec80f6042c91b47f9', // hotlink error
    digest(readFileSync(new URL('brand/android-chrome-192x192.png', root))),
  ]);
  const directory = new URL('radio/', root);
  for (const path of readdirSync(directory, { recursive: true })) {
    if (!/^[^/]+\/[^/]+\.json$/.test(path)) continue;
    const catalog = JSON.parse(readFileSync(new URL(path, directory), 'utf8'));
    for (const [id, station] of Object.entries(catalog)) {
      const key = path + '/' + id;
      assert.notEqual(station.features, 'https://s3.eplus.dev/i/station-on-air.png', key);
      if (!station.features?.startsWith('/img/')) continue;
      const data = readFileSync(new URL(station.features.slice(1), root));
      assert.ok(!placeholders.has(digest(data)), key);
      if (station.features.endsWith('-monogram.svg')) {
        const svg = data.toString();
        const embedded = svg.match(/xlink:href="data:image\/png;base64,([A-Za-z0-9+/=]+)"/);
        const result = classifyStationArtwork(station.features);
        if (embedded) {
          const png = Buffer.from(embedded[1], 'base64');
          assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', key);
          assert.ok(!placeholders.has(digest(png)), key);
          assert.match(svg, /<metadata id="artwork_source_url">https:\/\//, key);
          assert.equal(result.status, 'local', key);
          assert.equal(result.needs_reprocess, false, key);
          continue;
        }
        assert.equal(result.needs_reprocess, true, key);
        assert.match(svg, /<text [^>]+>[\p{L}\d+]{1,4}<\/text>/u, key);
        assert.ok(!station.artwork_source_url, key);
      }
    }
  }
});
