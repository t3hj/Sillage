import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  emptySearchFilters, normaliseSearchFilters, activeFilterCount, facetOptions,
  matchesFilters, searchCatalogue, sortProfiles, closestNoteMatches, strengthRank,
} from '../dist/search.mjs';

const catalogue = JSON.parse(
  readFileSync(new URL('../dist/catalogue-all.json', import.meta.url))).fragrances;

const profile = (over = {}) => ({
  id: 'a', name: 'Alpha', brand: 'Brand One', concentration: 'Eau de Parfum',
  family: 'Woody', subfamily: 'Aromatic', topNotes: ['Bergamot'], middleNotes: ['Iris'],
  baseNotes: ['Vetiver'], seasons: ['Winter'], occasions: ['Work'], weather: ['Cold'],
  timeOfDay: ['Day'], vibes: ['Elegant'], longevity: 'Strong', sillage: 'Moderate',
  intensity: 'Strong', year: 2020, popularity: 10, ...over,
});
const alpha = profile();
const beta = profile({
  id: 'b', name: 'Beta', brand: 'Brand Two', concentration: 'Eau de Toilette',
  family: 'Citrus', subfamily: '', topNotes: ['Lemon'], middleNotes: ['Neroli'],
  baseNotes: ['Musk'], seasons: ['Summer'], occasions: ['Casual'], weather: ['Hot'],
  timeOfDay: ['Morning'], vibes: ['Fresh'], longevity: 'Light', sillage: 'Light',
  intensity: 'Moderate', year: 1999, popularity: 99,
});
const gamma = profile({
  id: 'c', name: 'Gamma', brand: 'Brand One', family: 'Floral', subfamily: 'Woody',
  topNotes: ['Bergamot'], middleNotes: ['Rose'], baseNotes: ['Musk'],
  seasons: ['Winter', 'Spring'], longevity: 'Not rated', sillage: 'Very Strong',
  year: undefined, popularity: undefined,
});
const pool = [alpha, beta, gamma];
const ids = rows => rows.map(f => f.id);

test('empty filters match everything and normalise repairs bad input', () => {
  assert.deepEqual(ids(searchCatalogue(pool, emptySearchFilters())), ['a', 'b', 'c']);
  const cleaned = normaliseSearchFilters({
    notes: [' Bergamot ', 'bergamot', 42, ''], noteMode: 'every', shelf: 'mine',
    verdict: 'adore', sort: 'random', minLongevity: 'Huge', yearFrom: 2025, yearTo: 2010,
    weather: 'Cold', occasion: 'Work',
  });
  assert.deepEqual(cleaned.notes, ['Bergamot']);
  assert.equal(cleaned.noteMode, 'any');
  assert.equal(cleaned.shelf, 'all');
  assert.equal(cleaned.verdict, '');
  assert.equal(cleaned.sort, 'curated');
  assert.equal(cleaned.minLongevity, '');
  assert.deepEqual([cleaned.yearFrom, cleaned.yearTo], [2010, 2025]);
  assert.deepEqual(cleaned.weather, ['Cold']);
  assert.deepEqual(cleaned.occasions, ['Work']);
  assert.deepEqual(normaliseSearchFilters(null), emptySearchFilters());
});

test('facets are OR within and AND across, counted from the catalogue', () => {
  assert.deepEqual(ids(searchCatalogue(pool, { brands: ['Brand One', 'Brand Two'] })), ['a', 'b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { brands: ['Brand One'], seasons: ['Summer'] })), []);
  assert.deepEqual(ids(searchCatalogue(pool, { brands: ['brand one'], seasons: ['Winter'] })), ['a', 'c']);
  // Family matches subfamily too: gamma is Floral with a Woody subfamily.
  assert.deepEqual(ids(searchCatalogue(pool, { families: ['Woody'] })), ['a', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { concentrations: ['Eau de Toilette'] })), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { vibes: ['Fresh'], timeOfDay: ['Morning'] })), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { weather: ['Cold'], occasions: ['Work'] })), ['a', 'c']);

  const facets = facetOptions(catalogue);
  assert.equal(facets.brands.reduce((sum, row) => sum + row.count, 0), catalogue.length);
  assert.equal(facets.families[0].value, 'Floral');
  assert.deepEqual(facets.seasons.map(row => row.value), ['Spring', 'Summer', 'Autumn', 'Winter']);
  assert.ok(facets.occasions.every(row => row.value !== 'Date')); // merged into Date Night
  assert.ok(facets.brands.every((row, i, rows) => i === 0 || rows[i - 1].value.localeCompare(row.value) <= 0));
});

test('notes match any or all, and excluded notes remove a scent', () => {
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot', 'Lemon'] })), ['a', 'b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot', 'Vetiver'], noteMode: 'all' })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot'], excludeNotes: ['Musk'] })), ['a']);
  // Synonyms share a canonical key: Ambrox finds Ambroxan.
  const ambroxan = profile({ id: 'd', baseNotes: ['Ambroxan'] });
  assert.equal(matchesFilters(ambroxan, { notes: ['Ambrox'] }), true);
});

test('minimum strength and year ranges exclude unknown values', () => {
  assert.equal(strengthRank('Not rated'), 0);
  assert.deepEqual(ids(searchCatalogue(pool, { minLongevity: 'Strong' })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { minSillage: 'Strong' })), ['c']);
  assert.deepEqual(ids(searchCatalogue(pool, { yearFrom: 2010 })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { yearTo: 2010 })), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { yearFrom: 1990, yearTo: 2025 })), ['a', 'b']);
});

test('shelf and verdict filters use the personal context', () => {
  const context = {
    ownedIds: new Set(['a']), wishlistIds: ['b'], saved: ['c'],
    verdicts: { a: { verdict: 'love', note: '' }, b: { verdict: 'dislike', note: '' } },
  };
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'owned' }, context)), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'not-owned' }, context)), ['b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'wishlist' }, context)), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'saved' }, context)), ['c']);
  assert.deepEqual(ids(searchCatalogue(pool, { category: 'saved' }, context)), ['c']);
  assert.deepEqual(ids(searchCatalogue(pool, { verdict: 'love' }, context)), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { verdict: 'any' }, context)), ['a', 'b']);
  assert.deepEqual(ids(searchCatalogue(pool, { verdict: 'none' }, context)), ['c']);
});

test('sorts are deterministic with sensible fallbacks', () => {
  assert.deepEqual(ids(sortProfiles(pool, 'name')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'brand')), ['a', 'c', 'b']);
  assert.deepEqual(ids(sortProfiles(pool, 'popularity')), ['b', 'a', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'newest')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'oldest')), ['b', 'a', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'longevity')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'sillage')), ['c', 'a', 'b']);
  assert.deepEqual(ids(sortProfiles(pool, 'curated', ['c', 'a'])), ['c', 'a', 'b']);
  assert.deepEqual(ids(searchCatalogue(pool, { sort: 'popularity' })), ['b', 'a', 'c']);
});

test('active filter count covers refine filters only', () => {
  assert.equal(activeFilterCount(emptySearchFilters()), 0);
  assert.equal(activeFilterCount({
    query: 'oud', category: 'woody', notes: ['Bergamot'], brands: ['Dior'],
    shelf: 'owned', verdict: 'love', minLongevity: 'Strong',
  }), 5);
});

test('closest note matches rank by coverage, then depth, and explain misses', () => {
  const deep = profile({ id: 'deep', name: 'Deep', topNotes: [], middleNotes: [], baseNotes: ['Bergamot', 'Vetiver'] });
  const shallow = profile({ id: 'shallow', name: 'Shallow', topNotes: ['Bergamot', 'Vetiver'], middleNotes: [], baseNotes: [] });
  const partial = profile({ id: 'partial', name: 'Partial', topNotes: [], middleNotes: [], baseNotes: ['Bergamot', 'Iris', 'Musk'] });
  const none = profile({ id: 'none', name: 'None', topNotes: ['Lemon'], middleNotes: [], baseNotes: [] });
  const found = closestNoteMatches([shallow, partial, none, deep],
    ['Bergamot', 'Vetiver', 'Oud'], { limit: 3 });
  assert.deepEqual(found.map(row => row.profile.id), ['deep', 'shallow', 'partial']);
  assert.deepEqual(found[0].matched, ['Bergamot', 'Vetiver']);
  assert.deepEqual(found[0].missing, ['Oud']);
  assert.equal(found[0].matchedCount, 2);
  assert.equal(found[0].total, 3);
  assert.ok(found[0].score > found[1].score);
  assert.deepEqual(closestNoteMatches(pool, []), []);
  assert.deepEqual(closestNoteMatches(pool, ['Bergamot'], { excludeIds: ['a', 'c'] }), []);
  // Real catalogue: every result genuinely carries its matched notes.
  const real = closestNoteMatches(catalogue, ['Bergamot', 'Vetiver', 'Oud', 'Iris'], { limit: 6 });
  assert.equal(real.length, 6);
  assert.ok(real.every(row => row.matchedCount >= 3));
  assert.deepEqual(closestNoteMatches(catalogue, ['Bergamot', 'Vetiver', 'Oud', 'Iris'], { limit: 6 })
    .map(row => row.profile.id), real.map(row => row.profile.id));
});

test('advanced search over the real catalogue stays consistent', () => {
  const winterStrong = searchCatalogue(catalogue, { seasons: ['Winter'], minLongevity: 'Strong' });
  assert.ok(winterStrong.length > 100);
  assert.ok(winterStrong.every(f => f.seasons.includes('Winter')
    && strengthRank(f.longevity) >= strengthRank('Strong')));
  const dior = searchCatalogue(catalogue, { brands: ['Dior'], query: 'sauvage' });
  assert.ok(dior.length > 0 && dior.every(f => f.brand === 'Dior'));
});
