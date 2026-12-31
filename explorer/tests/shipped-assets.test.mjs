import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Every stylesheet shipped in explorer/dist must be loaded by a page or
// precached by the service worker. An unreferenced sheet is dead weight
// in every deploy and a stale identity waiting to be linked by mistake.

const dist = new URL('../dist/', import.meta.url);

test('every shipped stylesheet is referenced by a page or the service worker', () => {
  const sheets = readdirSync(dist).filter(name => name.endsWith('.css'));
  const pages = readdirSync(dist).filter(name => name.endsWith('.html'));
  const haystack = [
    ...pages.map(name => readFileSync(new URL(name, dist), 'utf8')),
    readFileSync(new URL('sw.js', dist), 'utf8'),
  ].join('\n');
  for (const sheet of sheets) {
    assert.ok(haystack.includes(sheet), `${sheet} is shipped but never referenced`);
  }
});

test('pipeline intermediates are not deployed', () => {
  // catalogue-fragrance-hunter.json is a catalogue-build input kept in
  // explorer/dist; no shipped page, script or service worker fetches it,
  // so the Pages build must leave it out of the artifact.
  const shipped = [
    ...readdirSync(dist)
      .filter(name => /\.(html|js|mjs)$/.test(name))
      .map(name => readFileSync(new URL(name, dist), 'utf8')),
  ].join('\n');
  assert.ok(
    !shipped.includes('catalogue-fragrance-hunter.json'),
    'a shipped file now fetches the intermediate; deploy it deliberately',
  );
  const build = readFileSync(
    new URL('../../scripts/build-explorer-pages.mjs', import.meta.url),
    'utf8',
  );
  assert.ok(
    build.includes('"catalogue-fragrance-hunter.json"'),
    'the Pages build no longer excludes the pipeline intermediate',
  );
});
