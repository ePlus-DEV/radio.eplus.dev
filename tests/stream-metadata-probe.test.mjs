import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeHlsCodecToken,
  parseHlsManifestMetadata,
  parseStreamResponseHeaders,
  probeStreamUrl,
} from '../utils/stream-metadata-probe.mjs';

test('normalizeHlsCodecToken maps RFC 6381 audio codecs cleanly', () => {
  assert.equal(normalizeHlsCodecToken('mp4a.40.2'), 'AAC');
  assert.equal(normalizeHlsCodecToken('mp4a.40.5'), 'HE-AAC');
  assert.equal(normalizeHlsCodecToken('mp4a.40.29'), 'HE-AACv2');
  assert.equal(normalizeHlsCodecToken('mp4a.40.34'), 'MP3');
  assert.equal(normalizeHlsCodecToken('avc1.4d401f,mp4a.40.2'), 'AAC');
  assert.equal(normalizeHlsCodecToken('opus'), 'Opus');
  assert.equal(normalizeHlsCodecToken('unknown-codec'), '');
});

test('parseHlsManifestMetadata extracts sorted variants without inventing missing media-playlist bitrates', () => {
  const master = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=128000,CODECS="mp4a.40.2"',
    'high.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.2"',
    'low.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.2"',
    'dup.m3u8',
  ].join('\n');

  assert.deepEqual(parseHlsManifestMetadata(master), {
    format: 'HLS',
    codec: 'AAC',
    bitrateKbps: 128,
    variants: [
      { bitrateKbps: 64, codec: 'AAC' },
      { bitrateKbps: 128, codec: 'AAC' },
    ],
  });

  const media = ['#EXTM3U', '#EXT-X-TARGETDURATION:6', '#EXTINF:6.0,', 'seg1.ts'].join('\n');
  assert.deepEqual(parseHlsManifestMetadata(media), {
    format: 'HLS',
    codec: '',
    bitrateKbps: null,
    variants: [],
  });

  assert.equal(parseHlsManifestMetadata('<html>404</html>'), null);
});

test('parseStreamResponseHeaders distinguishes verified icy-headers from bare content-type', () => {
  assert.deepEqual(
    parseStreamResponseHeaders(new Headers({
      'content-type': 'audio/aacp',
      'icy-br': '64',
      'icy-sr': '44100',
    })),
    {
      format: 'AAC',
      codec: 'HE-AAC',
      bitrateKbps: 64,
      sampleRateHz: 44100,
      provenance: 'icy-headers',
      isHlsMime: false,
    },
  );

  assert.deepEqual(
    parseStreamResponseHeaders(new Headers({
      'content-type': 'audio/mpeg',
    })),
    {
      format: 'MP3',
      codec: 'MP3',
      bitrateKbps: null,
      sampleRateHz: null,
      provenance: 'http-content-type',
      isHlsMime: false,
    },
  );

  assert.deepEqual(
    parseStreamResponseHeaders(new Headers({
      'content-type': 'audio/ogg',
      'icy-audio-info': 'ice-bitrate=160;ice-samplerate=48000',
    })),
    {
      format: 'OGG',
      codec: '',
      bitrateKbps: 160,
      sampleRateHz: 48000,
      provenance: 'icy-headers',
      isHlsMime: false,
    },
  );
});

test('probeStreamUrl blocks private hosts, handles failed HTTP status, and parses bounded live responses', async () => {
  let called = 0;
  const neverCalledFetch = async () => {
    called += 1;
    return new Response('');
  };
  assert.equal(await probeStreamUrl('http://127.0.0.1:8000/live.mp3', { fetchImpl: neverCalledFetch }), null);
  assert.equal(await probeStreamUrl('https://localhost/live.m3u8', { fetchImpl: neverCalledFetch }), null);
  assert.equal(called, 0);

  assert.equal(
    await probeStreamUrl('https://radio.example.com/down.mp3', {
      fetchImpl: async () => new Response('down', { status: 404 }),
    }),
    null,
  );

  const hlsResult = await probeStreamUrl('https://radio.example.com/master.m3u8', {
    now: () => '2026-12-18T00:00:00.000Z',
    fetchImpl: async () => new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.5"\n64.m3u8', {
      status: 200,
      headers: { 'content-type': 'application/vnd.apple.mpegurl' },
    }),
  });
  assert.deepEqual(hlsResult, {
    format: 'HLS',
    codec: 'HE-AAC',
    bitrateKbps: 64,
    provenance: 'hls-manifest',
    checkedAt: '2026-12-18T00:00:00.000Z',
  });
});

test('Icecast measurements must agree across repeated fields and aliases', () => {
  const headers = new Headers({
    'content-type': 'audio/aac',
    'ice-audio-info': 'channels=2;samplerate=44100;bitrate=192',
    'icy-br': '192, 192',
  });
  const verified = parseStreamResponseHeaders(headers);
  assert.equal(verified.bitrateKbps, 192);
  assert.equal(verified.sampleRateHz, 44100);
  headers.set('icy-audio-info', 'bitrate=191');
  const conflict = parseStreamResponseHeaders(headers);
  assert.equal(conflict.bitrateKbps, null);
  assert.equal(conflict.sampleRateHz, 44100);
  headers.set('icy-sr', '48000');
  assert.equal(parseStreamResponseHeaders(headers).provenance, 'http-content-type');
  for (const invalid of ['64, 128', '64.3', '128kbps', '0x80', '1e2']) {
    assert.equal(parseStreamResponseHeaders({ 'icy-br': invalid }).bitrateKbps, null);
  }
  assert.equal(parseStreamResponseHeaders({ 'ice-audio-info': 'bitrate=64junk' }).bitrateKbps, null);
});

test('MP4 container alone does not verify AAC', () => {
  assert.equal(parseStreamResponseHeaders({ 'content-type': 'audio/mp4' }).codec, '');
  assert.equal(parseStreamResponseHeaders({ 'content-type': 'audio/mp4; codecs="mp4a.40.2"' }).codec, 'AAC');
});

test('successful HTTP error pages cannot supply stream verification', async () => {
  for (const mime of ['text/html', 'application/json']) {
    const result = await probeStreamUrl('https://radio.example.com/live', {
      fetchImpl: async () => new Response('offline', {
        headers: { 'content-type': mime + '; codecs="mp4a.40.2"', 'icy-br': '128' },
      }),
    });
    assert.equal(result, null);
  }
});
