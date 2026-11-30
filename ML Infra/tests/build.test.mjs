import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import vm from 'node:vm';
import { build, dist } from '../scripts/build.mjs';

test('Build contains only app assets and works at a GitHub Pages subpath', async () => {
  await build();
  const files = await readdir(dist);
  assert.ok(files.includes('catalog.json'));
  assert.ok(!files.includes('README.md'));
  assert.ok(!files.includes('references.md'));
  const html = await readFile(dist + '/index.html', 'utf8');
  assert.ok(!/(?:href|src)="\/[^/]/.test(html));
  const manifest = JSON.parse(await readFile(dist + '/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  const icon = await readFile(dist + '/assets/icon-192.png');
  assert.equal(icon.readUInt32BE(16), 192);
  assert.equal(icon.readUInt32BE(20), 192);
});

test('Service worker caches only this app and never deletes sibling app caches', async () => {
  // The preceding build emits the worker; Node runs tests within this file serially.
  const script = await readFile(dist + '/sw.js', 'utf8');
  const handlers = {};
  const deleted = [];
  const lookedUp = [];
  const cachedIndex = { ok: true, source: 'offline-index' };
  const scope = 'https://example.github.io/Education/';
  const cacheKeys = ['education-ml-infra:' + scope + ':old', 'unrelated-cache', 'education-ml-infra:https://example.github.io/other/:old'];
  const context = {
    URL, Set, Promise,
    self: { registration: { scope }, clients: { claim: async () => {} }, addEventListener: (name, handler) => { handlers[name] = handler; } },
    caches: { keys: async () => cacheKeys, delete: async key => { deleted.push(key); }, open: async () => ({ addAll: async () => {}, match: async key => { lookedUp.push(key); return cachedIndex; } }) },
    fetch: async () => ({ ok: true }),
  };
  vm.runInNewContext(script, context);
  let done;
  handlers.activate({ waitUntil: promise => { done = promise; } });
  await done;
  assert.deepEqual(deleted, [cacheKeys[0]]);
  for (const url of ['https://www.youtube.com/iframe_api', 'https://example.github.io/other/private.json', scope + 'not-a-build-asset']) {
    let intercepted = false;
    handlers.fetch({ request: { method: 'GET', url }, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false);
  }
  let intercepted = false;
  handlers.fetch({ request: { method: 'GET', url: scope + 'catalog.json' }, respondWith: () => { intercepted = true; } });
  assert.equal(intercepted, true);
  let navigation;
  handlers.fetch({ request: { method: 'GET', url: scope }, respondWith: promise => { navigation = promise; } });
  assert.equal(await navigation, cachedIndex);
  assert.ok(lookedUp.includes(scope + 'index.html'));
});
