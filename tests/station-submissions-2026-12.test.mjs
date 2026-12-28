import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readJson = path => JSON.parse(
  readFileSync(new URL('../' + path, import.meta.url), 'utf8'),
);

const cuba = readJson('public/radio/north-america/cuba.json');
const madagascar = readJson('public/radio/africa/madagascar.json');

test('Romance106 and NeonRadio XL are listed in Cuba with their direct MP3 streams', () => {
  assert.deepEqual(
    [cuba.romance106.title, cuba.romance106.type, cuba.romance106.cros, cuba.romance106.stream],
    ['Romance106', 'audio/mpeg', false, 'https://s13.myradiostream.com:41400/listen.mp3'],
  );
  assert.deepEqual(
    [cuba['neonradio-xl'].title, cuba['neonradio-xl'].type, cuba['neonradio-xl'].cros, cuba['neonradio-xl'].stream],
    ['NeonRadio XL', 'audio/mpeg', false, 'https://s12.myradiostream.com:16754/listen.mp3'],
  );
});

test('Radio SOAFY 103 FM is listed in Madagascar with its RadioKing stream', () => {
  const entry = madagascar['radio-soafy-103-fm'];
  assert.equal(entry.title, 'Radio SOAFY 103 FM');
  assert.equal(entry.signal, '103.0 FM');
  assert.equal(entry.type, 'audio/mpeg');
  assert.equal(entry.cros, false);
  assert.equal(entry.stream, 'https://play.radioking.io/radio-soafy');
  assert.equal(entry.url, 'https://radiosoafy.mg/');
});

test('submitted station artwork is available locally as PNG', () => {
  for (const path of [
    'public/img/north-america/cuba/romance106.png',
    'public/img/north-america/cuba/neonradio-xl.png',
    'public/img/africa/madagascar/radio-soafy-103-fm.png',
  ]) {
    const logo = readFileSync(new URL('../' + path, import.meta.url));
    assert.deepEqual([...logo.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], path);
    assert.ok(logo.length > 1024, path + ' should not be an empty placeholder');
  }
});
