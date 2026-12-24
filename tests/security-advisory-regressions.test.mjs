import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

// GHSA-83rm-6c8r-g728, GHSA-8rc2-428q-7ww3 and GHSA-mrwp-f3q8-3g9p.
// Verify the *resolved* dependency tree, not just the manifest.
test('patched Vue I18n tree does not include unsupported/vulnerable v10 copies', async () => {
  const manifest = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  const required = ['@intlify/core', '@intlify/core-base', '@intlify/devtools-types',
    '@intlify/message-compiler', '@intlify/shared', 'vue-i18n'];
  assert.equal(manifest.overrides['@intlify/vue-i18n-extensions'], '9.0.0');
  assert.equal(lock.packages['node_modules/@intlify/vue-i18n-extensions']?.version, '9.0.0');
  for (const pkg of required) {
    assert.equal(manifest.overrides[pkg], '11.4.27');
    const installed = Object.entries(lock.packages)
      .filter(([path]) => path.endsWith('/node_modules/' + pkg) || path === 'node_modules/' + pkg);
    assert.ok(installed.length, 'Package missing: ' + pkg);
    for (const [path, entry] of installed) {
      assert.equal(entry.version, '11.4.27', 'Unpatched package: ' + path);
    }
  }
});

// GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-qxr8-q827-836c (glob),
// GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4, GHSA-3924-r96c-gp9w, GHSA-hqmv-qgp3-jx75 (minimatch),
// GHSA-6jpm-p5cq-9q44 (terser), and GHSA-w73w-hhm4-q25p (node-forge).
test('glob, minimatch, terser, and node-forge resolve to patched versions', async () => {
  const manifest = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  assert.equal(manifest.overrides.glob, '14.0.9');
  assert.equal(manifest.overrides.minimatch, '11.0.18');
  assert.equal(manifest.overrides['readdir-glob'], '4.0.0');
  assert.equal(manifest.overrides.terser, '5.51.4');
  assert.equal(manifest.overrides['node-forge'], '1.4.5');
  assert.equal(manifest.overrides.deepmerge, undefined);

  const installed = (name) => Object.entries(lock.packages)
    .filter(([path]) => path === 'node_modules/' + name || path.endsWith('/node_modules/' + name));

  for (const name of ['glob', 'minimatch', 'readdir-glob', 'terser', 'node-forge']) {
    const entries = installed(name);
    assert.ok(entries.length, 'Package missing: ' + name);
    for (const [path, entry] of entries) {
      assert.equal(entry.version, manifest.overrides[name], 'Unpatched package: ' + path);
    }
  }
});

test('redirect client must be patched to prevent cross-origin credential forwarding', async () => {
  const manifest = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  assert.equal(manifest.overrides['follow-redirects'], '1.16.2');
  const resolved = Object.entries(lock.packages).filter(([path]) =>
    path === 'node_modules/follow-redirects' || path.endsWith('/node_modules/follow-redirects'));
  assert.ok(resolved.length);
  for (const [path, entry] of resolved) {
    assert.equal(entry.version, '1.16.2', 'Unpatched package: ' + path);
  }
});

test('December security updates pin every resolved affected package', async () => {
  const manifest = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  for (const [name, version] of Object.entries({ 'cross-spawn': '7.1.2', tar: '8.1.8', ws: '8.23.2' })) {
    assert.equal(manifest.overrides[name], version);
    const entries = Object.entries(lock.packages).filter(([path]) =>
      path === 'node_modules/' + name || path.endsWith('/node_modules/' + name));
    assert.ok(entries.length, name);
    for (const [path, entry] of entries) {
      assert.equal(entry.version, version, path);
      assert.match(entry.integrity, /^sha512-/);
    }
  }
});

// GHSA-p4f5-76q4-ffq7: Vite >=8.3.0 <8.3.7 permits RCE on network-exposed dev servers.
test('Vite overrides and lockfile exclude versions vulnerable to GHSA-p4f5-76q4-ffq7', async () => {
  const manifest = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  assert.equal(manifest.overrides?.vite, '8.3.8');
  const entries = Object.entries(lock.packages).filter(([path]) =>
    path === 'node_modules/vite' || path.endsWith('/node_modules/vite'));
  assert.ok(entries.length, 'vite must be present in package-lock.json');
  for (const [path, entry] of entries) {
    assert.equal(entry.version, '8.3.8', 'Unpatched vite copy: ' + path);
    assert.match(entry.integrity, /^sha512-/);
  }
});
