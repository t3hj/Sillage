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
