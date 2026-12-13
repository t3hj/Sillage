import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShareCard, drawShareCard, shareCardFileName, shareCardSize, shareCardText } from '../dist/share-card.mjs';

const profile = (over = {}) => ({
  id: 'a', name: 'Alpha', brand: 'Brand', family: 'Woody', subfamily: '',
  topNotes: [], middleNotes: [], baseNotes: [], seasons: [], vibes: [], ...over,
});
const record = (catalogueId, over = {}) => ({
  id: `rec-${catalogueId}`, catalogueId, name: catalogueId, brand: 'Brand', productType: 'fragrance', ...over,
});
const wear = (recordId, catalogueId, over = {}) => ({
  id: `wear-${recordId}-${Math.random()}`, recordId, catalogueId, name: catalogueId, brand: 'Brand',
  when: '2026-12-01T09:00:00.000Z', occasion: 'Work', weather: 'Cool', note: 'private journal note', ...over,
});

const catalogue = [
  profile({ id: 'woody', name: 'Woody One', family: 'Woody', seasons: ['Winter'], baseNotes: ['Cedar'] }),
  profile({ id: 'citrus', name: 'Citrus One', family: 'Citrus', seasons: ['Summer'], topNotes: ['Bergamot'] }),
];
const input = () => ({
  catalogue,
  collection: [record('woody'), record('citrus')],
  journal: {
    ratings: { 'rec-woody': 5 },
    entries: [wear('rec-woody', 'woody'), wear('rec-woody', 'woody', { when: '2026-12-02T09:00:00.000Z' }), wear('rec-citrus', 'citrus')],
  },
  wishlist: [],
});

test('share card is deterministic and summarises collection, journal and taste', () => {
  const card = buildShareCard(input());
  assert.deepEqual(buildShareCard(input()), card);
  assert.equal(card.hasData, true);
  assert.deepEqual(card.stats.map(stat => stat.value), ['2', '3', '2']);
  assert.equal(card.topNotes[0].label, 'Cedar');
  assert.equal(card.topFamilies[0].label, 'Woody');
  assert.deepEqual(card.topWorn[0], { label: 'woody', detail: 'Brand · 2 wears' });
  assert.match(shareCardText(card), /What my shelf says — Sillage/);
  assert.match(shareCardText(card), /2 bottles owned · 3 wears logged/);
});

test('demo wardrobe bottles, wears and ratings never reach the share card', () => {
  const withDemo = input();
  withDemo.collection.push(record('citrus', { id: 'demo-citrus', demo: true, name: 'Demo Bottle' }));
  withDemo.journal.entries.push(wear('demo-citrus', 'citrus', { name: 'Demo Bottle' }));
  withDemo.journal.ratings['demo-citrus'] = 5;
  assert.deepEqual(buildShareCard(withDemo), buildShareCard(input()));
});

test('share card carries no identifiers, dates, places or journal notes', () => {
  const serialised = JSON.stringify(buildShareCard(input()));
  for (const forbidden of ['rec-woody', 'wear-', '2026-12', 'private journal note', 'Work', '@']) {
    assert(!serialised.includes(forbidden), `share card leaked ${forbidden}`);
  }
});

test('an empty shelf produces an honest empty card, not invented stats', () => {
  const card = buildShareCard({});
  assert.equal(card.hasData, false);
  assert.deepEqual(card.topNotes, []);
  assert.deepEqual(card.topWorn, []);
  assert.match(shareCardText(card), /still growing/);
  assert.equal(buildShareCard({ collection: [record('woody', { id: 'demo-woody', demo: true })] }).hasData, false);
});

test('drawing the card paints the model onto a 1080x1350 canvas', () => {
  const texts = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', font: '', lineWidth: 0, textBaseline: '',
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText: text => ({ width: text.length * 10 }),
    fillText: text => texts.push(text),
  };
  const size = drawShareCard(ctx, buildShareCard(input()));
  assert.deepEqual(size, shareCardSize);
  assert.deepEqual(shareCardSize, { width: 1080, height: 1350 });
  assert(texts.includes('SILLAGE'));
  assert(texts.includes('What my shelf says'));
  assert(texts.includes('Cedar'));
  assert(texts.some(text => text.includes('Made on my device')));
  assert.equal(shareCardFileName, 'sillage-taste-card.png');
});
