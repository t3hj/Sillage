import test from 'node:test';
import assert from 'node:assert/strict';
import {
  demoWardrobeLabel, demoWardrobeSize, generateDemoProfiles, demoRecords,
  normaliseDemoState, activateDemoState, clearedDemoState, pruneDemoState,
  isDemoRecord, withoutDemoRecords, withoutDemoChanges, withoutDemoJournal,
} from '../dist/demo-wardrobe.mjs';
import { eligibleOwnedProfiles, validRecord } from '../dist/collection.mjs';
import { emptyChanges, normaliseChanges, makeBackup, parseBackup, makeSyncPayload } from '../dist/storage.mjs';
import { emptyJournal } from '../dist/journal.mjs';
import { read } from './fixtures.mjs';
import { applyWearingGuidance } from '../dist/engine.mjs';

const profile = (id, family, seasons, extra = {}) => ({
  id, name: 'Scent ' + id, brand: 'Brand ' + id, concentration: 'Eau de Parfum',
  family, seasons, weather: ['Mild', 'Cool'], occasions: ['Work', 'Casual'],
  timeOfDay: ['Day'], topNotes: ['Bergamot'], middleNotes: ['Iris'], baseNotes: ['Cedar'],
  ...extra,
});
const synthetic = [
  profile('a-citrus', 'Citrus', ['Spring', 'Summer']),
  profile('b-woody', 'Woody', ['Autumn', 'Winter']),
  profile('c-floral', 'Floral', ['Spring']),
  profile('d-amber', 'Amber', ['Winter']),
  profile('e-aquatic', 'Aquatic', ['Summer']),
  profile('f-gourmand', 'Gourmand', ['Autumn']),
  profile('g-leather', 'Leather', ['Winter']),
  profile('h-musk', 'Musk', ['Spring', 'Autumn']),
  profile('i-fruity', 'Fruity', ['Summer']),
  profile('j-chypre', 'Chypre', ['Autumn']),
  profile('k-aromatic', 'Aromatic', ['Spring']),
  profile('l-oriental', 'Oriental', ['Winter']),
  profile('m-woody-two', 'Woody', ['Autumn']),
  profile('incomplete', 'Woody', ['Autumn'], { concentration: '' }),
];

const shippedCatalogue = () => {
  const merged = [];
  const ids = new Set();
  for (const name of ['catalogue.json', 'catalogue-extra.json', 'catalogue-scento.json']) {
    for (const entry of read(name)) if (!ids.has(entry.id)) { merged.push(entry); ids.add(entry.id); }
  }
  return applyWearingGuidance(merged, read('wearing.json'));
};

test('demo generation is deterministic, order-independent and diverse', () => {
  const first = generateDemoProfiles(synthetic).map(p => p.id);
  const shuffled = generateDemoProfiles([...synthetic].reverse()).map(p => p.id);
  assert.deepEqual(first, shuffled);
  assert.equal(first.length, demoWardrobeSize);
  assert(!first.includes('incomplete'));
  const chosen = generateDemoProfiles(synthetic);
  assert(new Set(chosen.map(p => p.family)).size >= 10);
  assert.deepEqual([...new Set(chosen.flatMap(p => p.seasons))].sort(), ['Autumn', 'Spring', 'Summer', 'Winter']);
  assert.equal(generateDemoProfiles(synthetic, { size: 4 }).length, 4);
  const excluded = generateDemoProfiles(synthetic, { excludeIds: new Set(first.slice(0, 3)) });
  assert(!excluded.some(p => first.slice(0, 3).includes(p.id)));
});

test('the shipped catalogue generates a full, pick-ready demo shelf and the seed stays empty', () => {
  const catalogue = shippedCatalogue();
  const photos = read('photos.json');
  const photoIds = new Set(Object.entries(photos).filter(([, photo]) => photo?.path).map(([id]) => id));
  const demo = generateDemoProfiles(catalogue, { photoIds });
  assert.equal(demo.length, 12);
  assert(new Set(demo.map(p => p.family)).size >= 10, 'families: ' + demo.map(p => p.family).join(', '));
  assert(new Set(demo.map(p => p.brand)).size >= 10);
  assert.deepEqual([...new Set(demo.flatMap(p => p.seasons))].sort(), ['Autumn', 'Spring', 'Summer', 'Winter']);
  const records = demoRecords(catalogue, demo.map(p => p.id));
  assert(records.every(validRecord));
  assert(records.every(record => isDemoRecord(record) && record.note === demoWardrobeLabel));
  assert.equal(eligibleOwnedProfiles(records, catalogue).length, 12);
  assert.deepEqual(read('collection.json').records, []);
});

test('demo state activates, clears permanently and prunes converted bottles', () => {
  const state = activateDemoState(synthetic);
  assert.equal(state.status, 'active');
  assert.equal(state.catalogueIds.length, 12);
  assert.deepEqual(normaliseDemoState(state), state);
  assert.equal(normaliseDemoState({ status: 'active', catalogueIds: [] }), null);
  assert.equal(normaliseDemoState({ status: 'active', catalogueIds: ['a-citrus', 'a-citrus', 7] }).catalogueIds.length, 1);
  assert.equal(normaliseDemoState('nonsense'), null);
  const cleared = clearedDemoState();
  assert.deepEqual(normaliseDemoState(cleared), cleared);
  const oneConverted = pruneDemoState(state, new Set([state.catalogueIds[0]]));
  assert.equal(oneConverted.catalogueIds.length, 11);
  assert(!oneConverted.catalogueIds.includes(state.catalogueIds[0]));
  assert.deepEqual(pruneDemoState(state, new Set(state.catalogueIds)), cleared);
  assert.deepEqual(pruneDemoState(cleared, new Set()), cleared);
});

test('demo records resolve only against complete catalogue entries', () => {
  const records = demoRecords(synthetic, ['a-citrus', 'missing-id', 'incomplete', 'a-citrus']);
  assert.deepEqual(records.map(record => record.catalogueId), ['a-citrus']);
  assert.equal(records[0].id, 'demo-a-citrus');
});

test('demo bottles never reach sync payloads or backup exports', () => {
  const demo = demoRecords(synthetic, ['a-citrus', 'b-woody']);
  const real = { id: 'local-real', name: 'Mine', brand: 'Brand mine', concentration: 'Eau de Parfum', catalogueId: 'c-floral', productType: 'fragrance', variantStatus: 'confirmed', note: '' };
  const journal = {
    ...emptyJournal(),
    ratings: { 'local-real': 5, 'demo-a-citrus': 4 },
    entries: [
      { id: 'wear-real', recordId: 'local-real', catalogueId: 'c-floral', name: 'Mine', brand: 'Brand mine', when: '2026-12-13T09:00:00.000Z', occasion: 'Work', weather: 'Cool', note: '' },
      { id: 'wear-demo', recordId: 'demo-a-citrus', catalogueId: 'a-citrus', name: 'Scent a-citrus', brand: 'Brand a-citrus', when: '2026-12-13T09:00:00.000Z', occasion: 'Work', weather: 'Cool', note: '' },
    ],
  };
  const payload = makeSyncPayload([real, ...demo], [], journal, []);
  assert.deepEqual(payload.records.map(record => record.id), ['local-real']);
  assert.deepEqual(Object.keys(payload.journal.ratings), ['local-real']);
  assert.deepEqual(payload.journal.entries.map(entry => entry.id), ['wear-real']);
  assert(!JSON.stringify(payload).includes('demo-'));

  const changes = emptyChanges();
  changes.added = [real, ...demo];
  changes.edits = { 'demo-a-citrus': demo[0] };
  changes.removed = ['demo-b-woody'];
  assert.deepEqual(normaliseChanges(changes).added.map(record => record.id), ['local-real']);
  const backup = makeBackup(changes, [], { weatherMode: 'manual', weather: 'Cool', occasion: 'Work', note: '' }, new Date(), journal, []);
  assert(!JSON.stringify(backup).includes('demo-'));
  const restored = parseBackup(JSON.stringify(backup));
  assert.deepEqual(restored.collection.added.map(record => record.id), ['local-real']);
});

test('stripping helpers leave real data untouched', () => {
  const real = { id: 'local-real', name: 'Mine', brand: 'Brand mine', concentration: 'Eau de Parfum', catalogueId: null, productType: 'fragrance', variantStatus: 'confirmed', note: '' };
  assert.deepEqual(withoutDemoRecords([real]), [real]);
  const changes = { edits: { 'local-real': real }, bases: {}, removed: ['seed-1'], added: [real] };
  assert.deepEqual(withoutDemoChanges(changes), changes);
  const journal = { ...emptyJournal(), ratings: { 'local-real': 3 } };
  assert.deepEqual(withoutDemoJournal(journal), journal);
});

test('demo coverage counts merged spellings once, not as diversity', () => {
  // Oriental displays as Amber and Date reads as Date Night in the app,
  // so neither spelling earns fresh-coverage credit over the other.
  const familyPool = [
    profile('a-amber', 'Amber', ['Winter']),
    profile('b-oriental', 'Oriental', ['Winter']),
    profile('c-woody', 'Woody', ['Winter']),
  ];
  assert.deepEqual(generateDemoProfiles(familyPool, { size: 2 }).map(p => p.id),
    ['a-amber', 'c-woody']);
  const occasionPool = [
    profile('a-date-night', 'Amber', ['Winter'], { occasions: ['Date Night'] }),
    profile('b-date', 'Amber', ['Winter'], { occasions: ['Date'] }),
    profile('c-gym', 'Amber', ['Winter'], { occasions: ['Gym'] }),
  ];
  assert.deepEqual(generateDemoProfiles(occasionPool, { size: 2 }).map(p => p.id),
    ['a-date-night', 'c-gym']);
});

test('the app prunes a demo twin owned under the scent old id', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /ownedCatalogueIds=\(\)=>new Set\(ownedRecords\(\)\.map\(r=>findProfile\(catalogue,r\.catalogueId\)\?\.id\)/);
  assert.match(app, /pruneDemoState\(demoState,ownedCatalogueIds\(\)\)/);
});
