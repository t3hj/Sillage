import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOGUE_SOURCES,
  assertImportable,
  catalogueSource,
} from '../../scripts/catalogue-sources.mjs';
import { diffCatalogue, summariseDiff } from '../../scripts/catalogue-diff.mjs';

// The catalogue pipeline gate: only registered free sources may be
// imported, a licence change at the source stops the refresh, and a
// refresh diff names the new fragrances it brings in.

test('pipeline: every importable source is free-licensed with attribution', () => {
  const importable = CATALOGUE_SOURCES.filter((s) => s.status === 'import');
  assert.ok(importable.length >= 2, 'at least two independent import sources');
  for (const source of importable) {
    assert.match(source.licence, /^CC (BY 4\.0|0)$/, `${source.id} licence`);
    assert.ok(source.attribution?.trim(), `${source.id} attribution`);
    assert.match(source.dataUrl, /^https:\/\//, `${source.id} dataUrl`);
  }
});

test('pipeline: off-limits and share-alike sources cannot be imported', () => {
  for (const id of ['parfumo', 'fragrantica', 'fragdb', 'open-beauty-facts', 'wikidata', 'scento-fragrance-index', 'wikimedia-commons', 'kaggle-fragrantica-mirror', 'parfumdb', 'openverse', 'brand-feed']) {
    assert.throws(() => assertImportable(id), /not "import"/, id);
  }
  assert.throws(() => catalogueSource('some-random-scrape'), /Unknown catalogue source/);
});

test('pipeline: a licence change at the source aborts the import', () => {
  assert.equal(assertImportable('fragrance-hunter', 'https://creativecommons.org/licenses/by/4.0/').id, 'fragrance-hunter');
  assert.equal(assertImportable('scento', 'CC BY 4.0').id, 'scento');
  assert.throws(() => assertImportable('fragrance-hunter', 'CC BY-NC 4.0'), /Refusing to import/);
  assert.throws(() => assertImportable('scento', 'All rights reserved'), /Refusing to import/);
});

test('pipeline: diff names added, removed, changed and new releases', () => {
  const previous = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ];
  const next = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B, reformulated' },
    { id: 'd', name: 'D', year: 2026 },
    { id: 'e', name: 'E', year: 1998 },
  ];
  const diff = diffCatalogue(previous, next, { now: new Date('2026-12-13') });
  assert.deepEqual(diff.added, ['d', 'e']);
  assert.deepEqual(diff.removed, ['c']);
  assert.deepEqual(diff.changed, ['b']);
  assert.deepEqual(diff.newReleases, ['d']);
  assert.match(summariseDiff(diff), /^2 new, 1 removed, 1 updated \(new releases: d\)$/);
  assert.match(
    summariseDiff(diffCatalogue(previous, previous)),
    /^0 new, 0 removed, 0 updated$/,
  );
});
