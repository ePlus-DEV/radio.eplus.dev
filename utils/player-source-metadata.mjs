// Pure helpers for resolving human-readable playback source labels,
// stream format tags, hosts, HLS detection and recovery diagnostics.

/**
 * Determine whether a resolved or candidate source entry is an HLS playlist.
 *
 * @param {{ src?: string, type?: string } | null | undefined} source
 * @returns {boolean}
 */
export function isHlsSource(source) {
  const src = String(source?.src || '');
  const type = String(source?.type || '').toLowerCase();
  return (
    /\.m3u8(?:$|[?#])/i.test(src)
    || type.includes('mpegurl')
    || type.includes('m3u8')
  );
}

/**
 * Format a concise source label for the source picker and diagnostics panel.
 *
 * @param {{ label?: string, source?: string } | null | undefined} source
 * @param {number} index
 * @param {(key: string, params?: Record<string, unknown>) => string} t
 * @returns {string}
 */
export function formatSourceName(source, index, t) {
  if (source?.label?.trim()) return source.label.trim();

  const sourceKey = String(source?.source || '').trim().toLowerCase();
  if (sourceKey === 'primary' || index === 0) return t('player.primary_source');
  if (sourceKey.includes('alternative')) return t('player.alternative_source');
  if (sourceKey) {
    return sourceKey
      .split(/[-_]/g)
      .filter(Boolean)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  return t('player.source_number', { number: index + 1 });
}

/**
 * Identify a short transport/container label without leaking stream tokens.
 *
 * @param {{ src?: string, type?: string } | null | undefined} source
 * @param {(key: string) => string} t
 * @returns {string}
 */
export function formatSourceFormat(source, t) {
  const type = String(source?.type || '').toLowerCase();
  const src = String(source?.src || '').toLowerCase();

  if (type.includes('mpegurl') || /\.m3u8(?:$|[?#])/i.test(src)) return 'HLS';
  if (type.includes('aac') || /\.aac(?:$|[?#])/i.test(src)) return 'AAC';
  if (type.includes('ogg') || /\.ogg(?:$|[?#])/i.test(src)) return 'OGG';
  if (type.includes('opus') || /\.opus(?:$|[?#])/i.test(src)) return 'OPUS';
  if (type.includes('mpeg') || /\.mp3(?:$|[?#])/i.test(src)) return 'MP3';
  if (/\.pls(?:$|[?#])/i.test(src)) return 'PLS';
  if (/\.m3u(?:$|[?#])/i.test(src)) return 'M3U';

  return t('player.stream_format');
}

/**
 * Extract the public hostname of a stream URL (falling back to proxy/direct label).
 *
 * @param {{ src?: string, proxied?: boolean } | null | undefined} source
 * @param {(key: string) => string} t
 * @returns {string}
 */
export function formatSourceHost(source, t) {
  try {
    return new URL(String(source?.src || '')).hostname.replace(/^www\./, '');
  } catch {
    return source?.proxied ? t('player.proxy') : t('player.direct');
  }
}

/**
 * Build transient local playback recovery diagnostics without storing raw stream URLs.
 *
 * @param {object} params
 * @param {Array<Record<string, unknown>>} params.sourceList
 * @param {number} params.activeSourceIndex
 * @param {number} params.attemptCount
 * @param {number} params.maxAttempts
 * @param {string} params.failureReason
 * @param {number | null} params.lastPlayedAt
 * @param {string} params.locale
 * @param {(key: string, params?: Record<string, unknown>) => string} params.t
 */
export function buildRecoveryDiagnostics({
  sourceList,
  activeSourceIndex,
  attemptCount,
  maxAttempts,
  failureReason,
  lastPlayedAt,
  locale,
  t,
}) {
  const list = Array.isArray(sourceList) ? sourceList : [];
  const active = list[activeSourceIndex];
  return {
    sourceIndex: list.length ? activeSourceIndex + 1 : 0,
    sourceCount: list.length,
    sourceLabel: active ? formatSourceName(active, activeSourceIndex, t) : '',
    retryAttempt: Math.min(attemptCount, maxAttempts),
    maxAttempts,
    failureReason,
    lastPlayedAt: lastPlayedAt
      ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(lastPlayedAt)
      : '',
  };
}
