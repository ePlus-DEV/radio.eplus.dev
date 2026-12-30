// Helpers for verified stream quality selection and Data Saver mode.
// Only stations backed by real, timestamped probe bitrates or multi-bitrate
// HLS manifests expose quality choices; single/unverified streams stay unchanged.

export const STREAM_QUALITY_MODES = Object.freeze(['auto', 'data-saver', 'highest']);

const QUALITY_SET = new Set(STREAM_QUALITY_MODES);
const VERIFIED_PROVENANCES = new Set(['hls-manifest', 'icy-headers', 'http-content-type']);

export function normalizeStreamQuality(value) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return QUALITY_SET.has(normalized) ? normalized : 'auto';
}

function isValidIsoTimestamp(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed) && Number.isFinite(Date.parse(trimmed));
}

function validBitrateKbps(raw) {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 8 && raw <= 1024 ? raw : null;
}

/**
 * Extract verified bitrate, codec, and HLS variant tiers from a catalog `technical` record.
 * Returns null if provenance or timestamp is missing or invalid.
 *
 * @param {Record<string, unknown> | null | undefined} technical
 */
export function extractVerifiedSourceMetadata(technical) {
  if (!technical || typeof technical !== 'object' || Array.isArray(technical)) return null;
  if (typeof technical.provenance !== 'string' || !VERIFIED_PROVENANCES.has(technical.provenance)) return null;
  if (!isValidIsoTimestamp(technical.checkedAt)) return null;

  const bitrateKbps = validBitrateKbps(technical.bitrateKbps);
  const codec = typeof technical.codec === 'string' && technical.codec.trim().length <= 24
    ? technical.codec.trim()
    : '';

  const variants = [];
  if (Array.isArray(technical.variants)) {
    const seen = new Set();
    for (const item of technical.variants) {
      if (!item || typeof item !== 'object') continue;
      const kbps = validBitrateKbps(item.bitrateKbps);
      if (kbps === null || seen.has(kbps)) continue;
      seen.add(kbps);
      const vCodec = typeof item.codec === 'string' && item.codec.trim().length <= 24
        ? item.codec.trim()
        : '';
      variants.push(vCodec ? { bitrateKbps: kbps, codec: vCodec } : { bitrateKbps: kbps });
    }
    variants.sort((a, b) => a.bitrateKbps - b.bitrateKbps);
  }

  if (bitrateKbps === null && !codec && variants.length === 0) return null;
  return {
    ...(bitrateKbps !== null ? { bitrateKbps } : {}),
    ...(codec ? { codec } : {}),
    ...(variants.length > 1 ? { variants } : {}),
  };
}

/**
 * Collect distinct positive verified bitrates across static station sources and live HLS levels.
 *
 * @param {Array<Record<string, unknown>>} sources
 * @param {Array<{ bitrate?: number }>} [hlsLevels]
 * @returns {number[]}
 */
export function extractVerifiedBitrates(sources, hlsLevels = []) {
  const bitrates = new Set();
  for (const source of Array.isArray(sources) ? sources : []) {
    const kbps = validBitrateKbps(source?.bitrateKbps);
    if (kbps !== null) bitrates.add(kbps);
    for (const variant of Array.isArray(source?.variants) ? source.variants : []) {
      const vKbps = validBitrateKbps(variant?.bitrateKbps);
      if (vKbps !== null) bitrates.add(vKbps);
    }
  }
  for (const level of Array.isArray(hlsLevels) ? hlsLevels : []) {
    const rawBps = Number(level?.bitrate);
    if (Number.isFinite(rawBps) && rawBps > 0) {
      const kbps = Math.round(rawBps / 1000);
      if (kbps >= 8 && kbps <= 1024) bitrates.add(kbps);
    }
  }
  return [...bitrates].sort((a, b) => a - b);
}

/**
 * True only when multiple verified bitrates exist so single-source stations never
 * render misleading quality switches.
 */
export function hasVerifiedQualityOptions(sources, hlsLevels = []) {
  return extractVerifiedBitrates(sources, hlsLevels).length > 1;
}

/**
 * Reorder playback sources ONLY when the mode is `'data-saver'` or `'highest'` AND
 * two or more distinct source-level verified bitrates actually differ. Unverified fallback
 * sources remain preserved in original order after verified tiers.
 *
 * @param {Array<Record<string, unknown>>} sources
 * @param {string} mode
 */
export function rankPlaybackSourcesByQuality(sources, mode) {
  const list = Array.isArray(sources) ? [...sources] : [];
  const qualityMode = normalizeStreamQuality(mode);
  if (qualityMode === 'auto' || list.length <= 1) return list;

  const distinct = new Set(
    list.map(item => validBitrateKbps(item?.bitrateKbps)).filter(v => v !== null),
  );
  if (distinct.size <= 1) return list;

  const withIndex = list.map((item, idx) => ({
    item,
    idx,
    bitrate: validBitrateKbps(item?.bitrateKbps),
  }));

  withIndex.sort((a, b) => {
    if (a.bitrate === null && b.bitrate === null) return a.idx - b.idx;
    if (a.bitrate === null) return 1;
    if (b.bitrate === null) return -1;
    if (a.bitrate !== b.bitrate) {
      return qualityMode === 'data-saver' ? a.bitrate - b.bitrate : b.bitrate - a.bitrate;
    }
    return a.idx - b.idx;
  });

  return withIndex.map(entry => entry.item);
}

/**
 * Compute hls.js adaptive level parameters for verified multi-level manifests.
 *
 * @param {Array<{ bitrate?: number }>} levels
 * @param {string} mode
 */
export function selectHlsAdaptivePlan(levels, mode) {
  const qualityMode = normalizeStreamQuality(mode);
  const valid = (Array.isArray(levels) ? levels : [])
    .map((level, index) => {
      const bps = Number(level?.bitrate);
      const kbps = Number.isFinite(bps) && bps > 0 ? Math.round(bps / 1000) : null;
      return kbps !== null && kbps >= 8 && kbps <= 1024 ? { index, bps, kbps } : null;
    })
    .filter(Boolean);

  const distinctKbps = new Set(valid.map(v => v.kbps));
  if (valid.length <= 1 || distinctKbps.size <= 1) {
    return {
      multiLevel: false,
      autoLevelCapping: -1,
      nextLevel: -1,
      selectedBitrateKbps: null,
    };
  }

  let lowest = valid[0];
  let highest = valid[0];
  for (const item of valid) {
    if (item.bps < lowest.bps) lowest = item;
    if (item.bps > highest.bps) highest = item;
  }

  if (qualityMode === 'data-saver') {
    return {
      multiLevel: true,
      autoLevelCapping: lowest.index,
      nextLevel: lowest.index,
      selectedBitrateKbps: lowest.kbps,
    };
  }

  if (qualityMode === 'highest') {
    return {
      multiLevel: true,
      autoLevelCapping: -1,
      nextLevel: highest.index,
      selectedBitrateKbps: highest.kbps,
    };
  }

  return {
    multiLevel: true,
    autoLevelCapping: -1,
    nextLevel: -1,
    selectedBitrateKbps: null,
  };
}

// nextLevel reports the buffered fragment, while manualLevel tracks the user's override.
export function applyHlsQuality(hls, mode) {
  if (!hls) return;
  const plan = selectHlsAdaptivePlan(hls.levels, mode);
  if (!plan.multiLevel) return;
  if (hls.autoLevelCapping !== plan.autoLevelCapping) hls.autoLevelCapping = plan.autoLevelCapping;
  if (hls.manualLevel !== plan.nextLevel) hls.nextLevel = plan.nextLevel;
}
