// Safe HTTP header and HLS manifest metadata probe for public radio streams.
// Measures only publisher-declared container/codec/bitrate/sample-rate metadata
// without storing private tokens, cookies, query strings, or guessing missing fields.

const CODEC_MAP = [
  [/^mp4a\.40\.29(?:$|,)/i, 'HE-AACv2'],
  [/^mp4a\.40\.5(?:$|,)/i, 'HE-AAC'],
  [/^mp4a\.40\.2(?:$|,)/i, 'AAC'],
  [/^mp4a\.40\.34(?:$|,)/i, 'MP3'],
  [/\bopus\b/i, 'Opus'],
  [/\bvorbis\b/i, 'Vorbis'],
  [/\bflac\b/i, 'FLAC'],
  [/\bhe-?aacv?2\b/i, 'HE-AACv2'],
  [/\bhe-?aac\b/i, 'HE-AAC'],
  [/\baac\b/i, 'AAC'],
  [/\bmp3\b/i, 'MP3'],
];

const SAFE_PROBE_HOSTS = new Set(['https:', 'http:']);

function isPrivateOrUnsafeUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (!SAFE_PROBE_HOSTS.has(parsed.protocol)) return true;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost'
      || host === '0.0.0.0'
      || host.endsWith('.local')
      || host.endsWith('.internal')
      || /^127\./.test(host)
      || /^10\./.test(host)
      || /^192\.168\./.test(host)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      || /^\[?(?:::1|fe80:|fc|fd)/i.test(host)
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function normalizeHlsCodecToken(rawCodec) {
  const value = String(rawCodec || '').trim();
  if (!value) return '';
  for (const part of value.split(',').map(s => s.trim()).filter(Boolean)) {
    for (const [pattern, normalized] of CODEC_MAP) {
      if (pattern.test(part)) return normalized;
    }
  }
  return '';
}

function validBitrateKbps(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n);
  return rounded >= 8 && rounded <= 2000 ? rounded : null;
}

function validSampleRateHz(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n);
  return rounded >= 8000 && rounded <= 384000 ? rounded : null;
}

/**
 * Parse `#EXT-X-STREAM-INF` / `#EXTINF` from a fetched HLS playlist response.
 *
 * @param {string} playlistText
 * @returns {{ format: string, codec: string, bitrateKbps: number | null, variants: Array<{ bitrateKbps: number, codec: string }> } | null}
 */
export function parseHlsManifestMetadata(playlistText) {
  const text = String(playlistText || '');
  if (!/^\s*#EXTM3U\b/m.test(text)) return null;

  const variants = [];
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;
    const attrs = line.slice('#EXT-X-STREAM-INF:'.length);
    const avgBw = attrs.match(/(?:^|,)\s*AVERAGE-BANDWIDTH=(\d+)/i)?.[1];
    const bw = attrs.match(/(?:^|,)\s*BANDWIDTH=(\d+)/i)?.[1];
    const kbps = validBitrateKbps(Number(avgBw || bw) / 1000);
    const rawCodecs = attrs.match(/(?:^|,)\s*CODECS="([^"]+)"/i)?.[1] || '';
    const codec = normalizeHlsCodecToken(rawCodecs);
    if (kbps !== null) {
      variants.push({ bitrateKbps: kbps, codec });
    }
  }

  // Deduplicate exact bitrate tiers sorted ascending so UI / Data Saver never fabricate tiers.
  const deduped = [];
  const seen = new Set();
  for (const item of variants.sort((a, b) => a.bitrateKbps - b.bitrateKbps)) {
    const key = `${item.bitrateKbps}:${item.codec}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  if (deduped.length > 0) {
    const codecs = [...new Set(deduped.map(v => v.codec).filter(Boolean))];
    return {
      format: 'HLS',
      codec: codecs.length === 1 ? codecs[0] : (codecs[0] || ''),
      bitrateKbps: deduped[deduped.length - 1].bitrateKbps,
      variants: deduped,
    };
  }

  // Valid media playlist (chunks) confirms HLS container without inventing bitrate/codec.
  if (/^\s*#(EXT-X-TARGETDURATION|EXTINF|EXT-X-MEDIA-SEQUENCE)\b/m.test(text)) {
    return {
      format: 'HLS',
      codec: '',
      bitrateKbps: null,
      variants: [],
    };
  }

  return null;
}

/**
 * Parse Icecast / Shoutcast / HTTP content headers from an active stream response.
 *
 * @param {Headers | Record<string, string>} rawHeaders
 */
export function parseStreamResponseHeaders(rawHeaders) {
  const get = name => {
    if (!rawHeaders) return '';
    if (typeof rawHeaders.get === 'function') return String(rawHeaders.get(name) || '');
    const key = Object.keys(rawHeaders).find(k => k.toLowerCase() === name.toLowerCase());
    return key ? String(rawHeaders[key] || '') : '';
  };

  const contentType = get('content-type').toLowerCase();
  const mime = contentType.split(';')[0].trim();
  const codecsParam = mime.startsWith('audio/') ? contentType.match(/codecs\s*=\s*"?([^";]+)"?/i)?.[1] || '' : '';

  // Icecast and SHOUTcast may repeat declarations or disagree. Keep only
  // unambiguous whole numbers, including comma-joined repeated HTTP fields.
  const info = [get('icy-audio-info'), get('ice-audio-info')]
    .flatMap(value => value.split(/[;,]/))
    .map(field => field.trim().split(/\s*=\s*/));
  function measurement(key, headers, validate) {
    const values = headers.flatMap(name => get(name).split(','))
      .concat(info.filter(([name]) => key.test(name)).map(parts => parts.length === 2 ? parts[1] : 'invalid'))
      .map(value => value.trim()).filter(Boolean);
    if (!values.length || values.some(value => !/^\d+$/.test(value))) return null;
    const numbers = new Set(values.map(Number));
    return numbers.size === 1 ? validate(values[0]) : null;
  }
  const bitrateKbps = measurement(/^(?:ice-)?bitrate$/i, ['icy-br', 'x-audiocast-bitrate'], validBitrateKbps);
  const sampleRateHz = measurement(/^(?:ice-)?samplerate$/i, ['icy-sr'], validSampleRateHz);

  let format = '';
  let codec = normalizeHlsCodecToken(codecsParam);

  if (mime === 'application/vnd.apple.mpegurl' || mime === 'application/x-mpegurl') {
    format = 'HLS';
  } else if (mime === 'audio/mpeg' || mime === 'audio/mp3') {
    format = 'MP3';
    if (!codec) codec = 'MP3';
  } else if (mime === 'audio/aacp') {
    format = 'AAC';
    if (!codec) codec = 'HE-AAC';
  } else if (mime === 'audio/aac') {
    format = 'AAC';
    if (!codec) codec = 'AAC';
  } else if (mime === 'audio/mp4' && /AAC/.test(codec)) {
    format = 'AAC';
  } else if (mime === 'audio/opus') {
    format = 'OPUS';
    if (!codec) codec = 'Opus';
  } else if (mime === 'audio/ogg' || mime === 'application/ogg') {
    format = 'OGG';
  } else if (mime === 'audio/flac') {
    format = 'FLAC';
    if (!codec) codec = 'FLAC';
  }

  if (mime === 'text/html' || mime === 'application/json') {
    return { format: '', codec: '', bitrateKbps: null, sampleRateHz: null, provenance: '', isHlsMime: false };
  }
  const hasIcyMetadata = Boolean(bitrateKbps !== null || sampleRateHz !== null);
  const provenance = hasIcyMetadata
    ? 'icy-headers'
    : (format ? 'http-content-type' : '');

  return {
    format,
    codec,
    bitrateKbps,
    sampleRateHz,
    provenance,
    isHlsMime: format === 'HLS',
  };
}

async function readBoundedText(body, maxBytes = 32768) {
  if (!body || typeof body.getReader !== 'function') return '';
  const reader = body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try { await reader.cancel(); } catch { /* ignore stream cancel errors */ }
  }
  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = offset + chunk.byteLength > merged.byteLength
      ? chunk.subarray(0, merged.byteLength - offset)
      : chunk;
    merged.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= merged.byteLength) break;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * Probe a single public stream URL cleanly, stopping immediately after headers
 * (for continuous audio streams) or up to 32 KB (for HLS manifests).
 *
 * @param {string} url
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch, now?: () => string }} [options]
 */
export async function probeStreamUrl(
  url,
  { timeoutMs = 6000, fetchImpl = globalThis.fetch, now = () => new Date().toISOString() } = {},
) {
  if (typeof fetchImpl !== 'function' || isPrivateOrUnsafeUrl(url)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: '*/*',
        'Icy-MetaData': '1',
      },
    });
    if (!response.ok) {
      controller.abort();
      return null;
    }

    const headerMeta = parseStreamResponseHeaders(response.headers);
    const maybePlaylistUrl = /\.m3u8(?:$|[?#])/i.test(String(url));
    const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
    const shouldInspectPlaylist =
      headerMeta.isHlsMime
      || maybePlaylistUrl
      || contentType.includes('text/plain');

    if (shouldInspectPlaylist) {
      const text = await readBoundedText(response.body);
      const hlsMeta = parseHlsManifestMetadata(text);
      if (hlsMeta) {
        return {
          format: hlsMeta.format,
          ...(hlsMeta.codec ? { codec: hlsMeta.codec } : {}),
          ...(hlsMeta.bitrateKbps !== null ? { bitrateKbps: hlsMeta.bitrateKbps } : {}),
          ...(hlsMeta.variants.length > 1 ? { variants: hlsMeta.variants } : {}),
          provenance: 'hls-manifest',
          checkedAt: now(),
        };
      }
      if (!headerMeta.format) return null;
    } else {
      controller.abort();
      try { await response.body?.cancel?.(); } catch { /* ignore */ }
    }

    if (!headerMeta.format && headerMeta.bitrateKbps === null && !headerMeta.codec) {
      return null;
    }

    return {
      ...(headerMeta.format ? { format: headerMeta.format } : {}),
      ...(headerMeta.codec ? { codec: headerMeta.codec } : {}),
      ...(headerMeta.bitrateKbps !== null ? { bitrateKbps: headerMeta.bitrateKbps } : {}),
      ...(headerMeta.sampleRateHz !== null ? { sampleRateHz: headerMeta.sampleRateHz } : {}),
      provenance: headerMeta.provenance,
      checkedAt: now(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
