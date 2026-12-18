#!/usr/bin/env node
// Probes live broadcaster stream headers / HLS manifests across selected catalogs
// and records verified technical metadata (format, codec, bitrate, sampleRateHz,
// provenance, checkedAt) without writing private URLs or guessing unknown fields.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { probeStreamUrl } from '../utils/stream-metadata-probe.mjs';

const args = process.argv.slice(2);
const targets = [];
let concurrency = 8;
let limitPerCatalog = Number.POSITIVE_INFINITY;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--country' && args[i + 1]) {
    targets.push(args[++i]);
  } else if (args[i] === '--limit' && args[i + 1]) {
    limitPerCatalog = Number(args[++i]) || Number.POSITIVE_INFINITY;
  } else if (args[i] === '--concurrency' && args[i + 1]) {
    concurrency = Math.max(1, Math.min(20, Number(args[++i]) || 8));
  }
}

if (!targets.length) {
  targets.push(
    'asia/viet-nam',
    'europe/united-kingdom',
    'europe/belgium',
    'asia/singapore',
  );
}

async function runQueue(items, worker) {
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
}

for (const target of targets) {
  const filePath = join(process.cwd(), 'public', 'radio', `${target}.json`);
  const catalog = JSON.parse(await readFile(filePath, 'utf8'));
  const entries = Object.entries(catalog).slice(0, limitPerCatalog);
  let verifiedCount = 0;
  let variantStations = 0;

  await runQueue(entries, async ([id, station]) => {
    if (!station || typeof station !== 'object') return;
    const primaryUrl = typeof station.stream === 'string' ? station.stream : '';
    const primary = primaryUrl ? await probeStreamUrl(primaryUrl) : null;

    let anyUpdated = false;
    if (Array.isArray(station.streams) && station.streams.length) {
      for (const alt of station.streams) {
        if (!alt || typeof alt.url !== 'string') continue;
        const probed = await probeStreamUrl(alt.url);
        if (probed) {
          alt.technical = probed;
          anyUpdated = true;
        }
      }
    }

    if (primary) {
      station.technical = primary;
      verifiedCount++;
      anyUpdated = true;
      if (Array.isArray(primary.variants) && primary.variants.length > 1) {
        variantStations++;
      }
    } else if (anyUpdated) {
      // Fallback stream had verifiable metadata while primary didn't; count variant only if multiple bitrates verified.
      const distinct = new Set();
      for (const alt of station.streams || []) {
        if (alt.technical?.bitrateKbps) distinct.add(alt.technical.bitrateKbps);
      }
      if (distinct.size > 1) variantStations++;
    }
  });

  await writeFile(filePath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  console.log(`${target}: probed ${entries.length} stations -> ${verifiedCount} primary verified (${variantStations} multi-bitrate HLS/stream variants)`);
}
