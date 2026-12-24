// Display-only stream hints from the published station catalog.
// A URL extension or declared MIME/bitrate is NOT proof of an available,
// playable stream, of its negotiated codec, or of measured bandwidth.
const BY_EXTENSION = new Map([
  ['.m3u8', 'HLS'],
  ['.mp3', 'MP3'],
  ['.aac', 'AAC'],
  ['.aacp', 'AAC'],
  ['.ogg', 'Ogg'],
  ['.oga', 'Ogg'],
  ['.opus', 'Opus'],
  ['.flac', 'FLAC'],
  ['.m4a', 'M4A'],
]);
const BY_MIME = new Map([
  ['application/vnd.apple.mpegurl', 'HLS'],
  ['application/x-mpegurl', 'HLS'],
  ['audio/x-mpegurl', 'HLS'],
  ['audio/mpeg', 'MP3'],
  ['audio/mp3', 'MP3'],
  ['audio/aac', 'AAC'],
  ['audio/aacp', 'AAC'],
  ['audio/ogg', 'Ogg'],
  ['audio/opus', 'Opus'],
  ['audio/flac', 'FLAC'],
  ['audio/mp4', 'M4A'],
]);
const CODECS = new Map([
  ['mp3', 'MP3'],
  ['aac', 'AAC'],
  ['he-aac', 'HE-AAC'],
  ['he-aacv2', 'HE-AACv2'],
  ['aac+', 'HE-AAC'],
  ['flac', 'FLAC'],
  ['opus', 'Opus'],
  ['vorbis', 'Vorbis'],
]);
const PROVENANCES = new Set(['hls-manifest', 'icy-headers', 'http-content-type']);
const SAFE_FORMATS = new Set(['HLS', 'MP3', 'AAC', 'Ogg', 'OGG', 'Opus', 'OPUS', 'FLAC', 'M4A']);

function parseIsoTimestamp(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) return '';
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? trimmed : '';
}

function parseTechnicalSnapshot(technical) {
  if (!technical || typeof technical !== 'object' || Array.isArray(technical)) return null;
  const provenance = typeof technical.provenance === 'string' && PROVENANCES.has(technical.provenance)
    ? technical.provenance
    : '';
  const checkedAt = parseIsoTimestamp(technical.checkedAt);
  if (!provenance || !checkedAt) return null;

  const rawFormat = typeof technical.format === 'string' ? technical.format.trim() : '';
  const format = SAFE_FORMATS.has(rawFormat) ? rawFormat : '';
  const codec = typeof technical.codec === 'string'
    ? CODECS.get(technical.codec.trim().toLowerCase()) || ''
    : '';
  const kbps = typeof technical.bitrateKbps === 'number' ? technical.bitrateKbps : null;
  const bitrateKbps = Number.isInteger(kbps) && kbps >= 8 && kbps <= 1024 ? kbps : null;
  const sr = typeof technical.sampleRateHz === 'number' ? technical.sampleRateHz : null;
  const sampleRateHz = Number.isInteger(sr) && sr >= 8000 && sr <= 384000 ? sr : null;

  const rawVariants = Array.isArray(technical.variants) ? technical.variants : [];
  const variants = [];
  for (const item of rawVariants) {
    if (!item || typeof item !== 'object') continue;
    const vBitrate = typeof item.bitrateKbps === 'number' && Number.isInteger(item.bitrateKbps)
      && item.bitrateKbps >= 8 && item.bitrateKbps <= 1024
      ? item.bitrateKbps
      : null;
    if (vBitrate === null) continue;
    const vCodec = typeof item.codec === 'string' ? CODECS.get(item.codec.trim().toLowerCase()) || '' : '';
    variants.push({ bitrateKbps: vBitrate, codec: vCodec });
  }

  if (!format && !codec && bitrateKbps === null) return null;
  return { provenance, checkedAt, format, codec, bitrateKbps, sampleRateHz, variants };
}

function extensionFormat(url) {
  if (typeof url !== 'string') return '';
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    const path = parsed.pathname.toLowerCase();
    for (const [ext, format] of BY_EXTENSION) {
      if (path.endsWith(ext)) return format;
    }
  } catch {
    // Relative and malformed paths provide no format evidence.
  }
  return '';
}

export function stationTechnicalDetails(meta) {
  if (!meta || typeof meta !== 'object') {
    return { format: '', formatEvidence: '', codec: '', bitrateKbps: null, hasDetails: false };
  }

  const verified = parseTechnicalSnapshot(meta.technical);

  // Prefer the actual primary stream URL suffix over a generic MIME claim;
  // existing catalog entries may report audio/mpeg for AAC stream URLs.
  const inferred = extensionFormat(meta.stream);
  const declared = typeof meta.type === 'string'
    ? BY_MIME.get(meta.type.trim().toLowerCase().split(';')[0]) || ''
    : '';
  const catalogCodec = typeof meta.codec === 'string'
    ? CODECS.get(meta.codec.trim().toLowerCase()) || ''
    : '';
  // Bitrate is explicitly declared catalog metadata or verified probe output,
  // never derived from playlist filenames or unverified guesses.
  const kbps = typeof meta.bitrate === 'number' ? meta.bitrate : null;
  const catalogBitrate = Number.isInteger(kbps) && kbps >= 8 && kbps <= 1024 ? kbps : null;

  if (!verified) {
    const format = inferred || declared;
    const formatEvidence = inferred ? 'url' : declared ? 'catalog' : '';
    return {
      format, formatEvidence, codec: catalogCodec, bitrateKbps: catalogBitrate,
      hasDetails: Boolean(format || catalogCodec || catalogBitrate !== null),
    };
  }

  const format = verified.format || inferred || declared;
  const formatEvidence = verified.format ? 'verified' : (inferred ? 'url' : declared ? 'catalog' : '');
  const codec = verified.codec || catalogCodec;
  const bitrateKbps = verified.bitrateKbps !== null ? verified.bitrateKbps : catalogBitrate;

  return {
    format,
    formatEvidence,
    codec,
    bitrateKbps,
    hasDetails: Boolean(format || codec || bitrateKbps !== null),
    verifiedAt: verified.checkedAt,
    verifiedProvenance: verified.provenance,
    codecEvidence: verified.codec ? 'verified' : (catalogCodec ? 'catalog' : ''),
    bitrateEvidence: verified.bitrateKbps !== null ? 'verified' : (catalogBitrate !== null ? 'catalog' : ''),
    ...(verified.sampleRateHz !== null ? { sampleRateHz: verified.sampleRateHz } : {}),
    ...(verified.variants.length > 1 ? { variants: verified.variants } : {}),
  };
}
