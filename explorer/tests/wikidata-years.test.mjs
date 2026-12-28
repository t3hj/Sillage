import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchWikidataYears,
  wikidataYearRecords,
} from '../../scripts/wikidata-years.mjs';
import { assertImportable, catalogueSource } from '../../scripts/catalogue-sources.mjs';

// Wikidata year enrichment: CC0, enrichment only. A missing launch year
// is filled only on an exact brand + name match to exactly one entry,
// with every matching item agreeing on the year; existing years and
// ambiguous or conflicting matches are left alone.

const binding = (item, label, brand, inception) => ({
  item: { value: `http://www.wikidata.org/entity/${item}` },
  itemLabel: { value: label },
  brandLabel: { value: brand },
  inception: { value: inception },
});
const entry = (overrides = {}) => ({
  id: 'guerlain-shalimar',
  brand: 'Guerlain',
  name: 'Shalimar',
  ...overrides,
});
const now = new Date('2026-12-14');

test('wikidata years: exact brand + name fills a missing year with provenance', () => {
  const records = wikidataYearRecords([
    binding('Q1', 'Ambre Sultan', 'Serge Lutens', '1993-01-01T00:00:00Z'),
  ]);
  const { fills } = matchWikidataYears(
    records,
    [entry({ id: 'serge-lutens-ambre-sultan', brand: 'Serge Lutens', name: 'Ambre Sultan' })],
    { now },
  );
  assert.deepEqual(fills, [
    {
      id: 'serge-lutens-ambre-sultan',
      year: 1993,
      yearSourceUrl: 'https://www.wikidata.org/entity/Q1',
    },
  ]);
});

test('wikidata years: conflicting duplicate items are skipped, not guessed', () => {
  const records = wikidataYearRecords([
    binding('Q1', 'Shalimar', 'Guerlain', '1921-01-01T00:00:00Z'),
    binding('Q2', 'Shalimar', 'Guerlain', '1925-01-01T00:00:00Z'),
  ]);
  const { fills, skipped } = matchWikidataYears(records, [entry()], { now });
  assert.deepEqual(fills, []);
  assert.equal(skipped[0].reason, 'conflicting-years');
});

test('wikidata years: existing years are never overwritten', () => {
  const records = wikidataYearRecords([
    binding('Q1', 'Shalimar', 'Guerlain', '1925-01-01T00:00:00Z'),
  ]);
  const { fills } = matchWikidataYears(records, [entry({ year: 1925 })], { now });
  assert.deepEqual(fills, []);
});

test('wikidata years: a year is not spread across concentrations', () => {
  const records = wikidataYearRecords([
    binding('Q1', 'Terre d\u2019Hermès', 'Hermès', '2006-01-01T00:00:00Z'),
  ]);
  const { fills, skipped } = matchWikidataYears(
    records,
    [
      entry({ id: 'hermes-terre-dhermes', brand: 'Hermès', name: "Terre d'Hermès" }),
      entry({ id: 'hermes-terre-dhermes-parfum', brand: 'Hermès', name: "Terre d'Hermès" }),
    ],
    { now },
  );
  assert.deepEqual(fills, []);
  assert.equal(skipped[0].reason, 'multiple-entries');
});

test('wikidata years: parent-company brand labels match through the alias map', () => {
  const records = wikidataYearRecords([
    binding('Q1', 'Eau Sauvage', 'Christian Dior', '1966-01-01T00:00:00Z'),
  ]);
  const { fills } = matchWikidataYears(
    records,
    [entry({ id: 'dior-eau-sauvage', brand: 'Dior', name: 'Eau Sauvage' })],
    { now },
  );
  assert.equal(fills[0]?.year, 1966);
});

test('wikidata years: name-only and future-dated items do not fill', () => {
  const records = wikidataYearRecords([
    // No brand statement reaches the records at all without a brandLabel,
    // and a name alone is never enough.
    binding('Q1', 'Miss Dior', 'Some Other House', '1947-01-01T00:00:00Z'),
    binding('Q2', 'Future Memories', 'Byredo', '2027-01-01T00:00:00Z'),
  ]);
  const { fills } = matchWikidataYears(
    records,
    [
      entry({ id: 'dior-miss-dior', brand: 'Dior', name: 'Miss Dior' }),
      entry({ id: 'byredo-future-memories', brand: 'Byredo', name: 'Future Memories' }),
    ],
    { now },
  );
  assert.deepEqual(fills, []);
});

test('wikidata years: registered as enrich-only, never importable', () => {
  assert.equal(catalogueSource('wikidata').status, 'enrich');
  assert.equal(catalogueSource('wikidata').licence, 'CC0');
  assert.throws(() => assertImportable('wikidata'), /not "import"/);
});

test('wikidata years: an agreeing item corroborates an existing year', () => {
  const records = wikidataYearRecords([
    binding('Q1', 'Shalimar', 'Guerlain', '1925-01-01T00:00:00Z'),
  ]);
  const { fills, corroborated, conflicts } = matchWikidataYears(
    records,
    [entry({ year: 1925 })],
    { now },
  );
  assert.deepEqual(fills, []);
  assert.deepEqual(corroborated, [
    { id: 'guerlain-shalimar', year: 1925, yearSourceUrl: 'https://www.wikidata.org/entity/Q1' },
  ]);
  assert.deepEqual(conflicts, []);
});

test('wikidata years: a disagreeing item queues a conflict, never overwrites', () => {
  const records = wikidataYearRecords([
    binding('Q1', 'Shalimar', 'Guerlain', '1921-01-01T00:00:00Z'),
  ]);
  const { fills, corroborated, conflicts } = matchWikidataYears(
    records,
    [entry({ year: 1925 })],
    { now },
  );
  assert.deepEqual(fills, []);
  assert.deepEqual(corroborated, []);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].catalogueYear, 1925);
  assert.deepEqual(conflicts[0].wikidataYears, [1921]);
});
