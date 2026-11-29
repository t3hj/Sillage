import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findProfile } from '../dist/engine.mjs';
import {
  gapLabels,
  priorityLabels,
  validWishlistItem,
  normaliseWishlist,
  sortWishlist,
  wishlistTotal,
  wishlistForProfile,
  createWishlistId,
  wishlistItemFromProfile,
  wishlistMatchesProfile,
} from '../dist/wishlist.mjs';

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const seed = load('../dist/wishlist.json');
const core = load('../dist/catalogue.json');
const extra = load('../dist/catalogue-extra.json');
const scento = load('../dist/catalogue-scento.json');
const catalogue = [...core, ...extra, ...scento];

const item = (overrides = {}) => ({
  id: 'wish-test',
  catalogueId: 'test-profile',
  brand: 'Test House',
  name: 'Test Scent',
  concentration: 'Eau de Parfum',
  retailer: 'Test Retailer',
  retailerUrl: 'https://example.com/test',
  size: '100ml',
  price: 100,
  priceObserved: '2026-11-29',
  priceNote: '',
  gap: '',
  priority: 'normal',
  targetPrice: null,
  note: '',
  ...overrides,
});

test('validWishlistItem accepts a full item and a minimal catalogue-free one', () => {
  assert.equal(validWishlistItem(item()), true);
  assert.equal(validWishlistItem(item({ catalogueId: null, retailer: '', retailerUrl: '', size: '', price: null, priceObserved: '' })), true);
});

test('validWishlistItem rejects bad ids, gaps, priorities, urls and prices', () => {
  assert.equal(validWishlistItem(item({ id: '' })), false);
  assert.equal(validWishlistItem(item({ id: '__proto__' })), false);
  assert.equal(validWishlistItem(item({ id: 'x'.repeat(121) })), false);
  assert.equal(validWishlistItem(item({ name: '   ' })), false);
  assert.equal(validWishlistItem(item({ gap: 'woody' })), false);
  assert.equal(validWishlistItem(item({ priority: 'urgent' })), false);
  assert.equal(validWishlistItem(item({ retailerUrl: 'http://example.com/test' })), false);
  assert.equal(validWishlistItem(item({ retailerUrl: 'not a url' })), false);
  assert.equal(validWishlistItem(item({ price: -1 })), false);
  assert.equal(validWishlistItem(item({ price: Number.NaN })), false);
  assert.equal(validWishlistItem(item({ targetPrice: -5 })), false);
  assert.equal(validWishlistItem(item({ catalogueId: 42 })), false);
  assert.equal(validWishlistItem(item({ priceObserved: '2026-11-29T00:00:00Z' })), false);
  assert.equal(validWishlistItem(null), false);
  assert.equal(validWishlistItem([]), false);
});

test('normaliseWishlist drops invalid items, dedupes by id and caps at 500', () => {
  const valid = [item({ id: 'a' }), item({ id: 'b' })];
  assert.deepEqual(normaliseWishlist([...valid, item({ id: 'a', name: 'Second' }), item({ id: 'bad', price: -1 })]).map(i => i.id), ['a', 'b']);
  assert.deepEqual(normaliseWishlist(null), []);
  assert.equal(normaliseWishlist(Array.from({ length: 600 }, (_, i) => item({ id: `w-${i}` }))).length, 500);
});

test('sortWishlist puts top priority first, then name A–Z', () => {
  const sorted = sortWishlist([
    item({ id: 'c', name: 'Zebra', priority: 'normal' }),
    item({ id: 'a', name: 'Apple', priority: 'top' }),
    item({ id: 'b', name: 'Mango', priority: 'top' }),
  ]).map(i => i.id);
  assert.deepEqual(sorted, ['a', 'b', 'c']);
});

test('wishlistTotal sums observed prices and ignores unset ones', () => {
  assert.equal(wishlistTotal([item({ price: 100 }), item({ price: null }), item({ price: 50.5 })]), 150.5);
  assert.equal(wishlistTotal([]), 0);
});

test('wishlistForProfile finds an item by catalogue id', () => {
  const items = [item({ id: 'a', catalogueId: 'one' }), item({ id: 'b', catalogueId: 'two' })];
  assert.equal(wishlistForProfile(items, 'two').id, 'b');
  assert.equal(wishlistForProfile(items, 'three'), null);
});

test('createWishlistId prefixes catalogue ids and falls back to a local id', () => {
  assert.equal(createWishlistId('some-profile'), 'wish-some-profile');
  assert.equal(createWishlistId(null, () => 'local-fixed'), 'local-fixed');
});

test('wishlistItemFromProfile builds a valid editable item with no price yet', () => {
  const profile = findProfile(catalogue, 'tf-tobacco-vanille');
  const made = wishlistItemFromProfile(profile);
  assert.equal(made.id, 'wish-tf-tobacco-vanille');
  assert.equal(made.name, 'Tobacco Vanille');
  assert.equal(made.price, null);
  assert.equal(made.targetPrice, null);
  assert.equal(made.priority, 'normal');
  assert.equal(validWishlistItem(made), true);
});

test('wishlistItemFromProfile stays valid for a profile with no concentration recorded', () => {
  const profile = findProfile(catalogue, 'afnan-9pm');
  assert.equal(profile.concentration, undefined);
  const made = wishlistItemFromProfile(profile);
  assert.equal(made.concentration, '');
  assert.equal(validWishlistItem(made), true);
});

test('wishlistMatchesProfile is accent-insensitive and catches edition differences', () => {
  const wulong = findProfile(catalogue, 'nishane-wulong-cha');
  assert.equal(wulong.name, 'Wūlóng Chá');
  assert.equal(wishlistMatchesProfile(item({ name: 'Wulong Cha', brand: 'Nishane', concentration: 'Extrait de Parfum' }), wulong), true);
  assert.equal(wishlistMatchesProfile(item({ name: 'Wulong Cha', brand: 'Nishane', concentration: 'Eau de Parfum' }), wulong), false);
  const angels = findProfile(catalogue, 'kilian-angels-share');
  assert.equal(wishlistMatchesProfile(item({ name: "Angels' Share On The Rocks", brand: 'Kilian', concentration: 'Eau de Parfum' }), angels), false);
  const reflection = findProfile(catalogue, 'amouage-reflection-man');
  assert.equal(reflection.concentration, undefined);
  assert.equal(wishlistMatchesProfile(item({ name: 'Reflection Man', brand: 'Amouage', concentration: 'Eau de Parfum' }), reflection), true);
});

test('seed: 13 eye-on fragrances, every one valid, with prices from the 29 Nov price watch', () => {
  assert.equal(seed.version, 1);
  assert.equal(seed.items.length, 13);
  assert.equal(new Set(seed.items.map(i => i.id)).size, 13);
  assert.equal(new Set(seed.items.map(i => i.catalogueId)).size, 13);
  for (const entry of seed.items) {
    assert.equal(validWishlistItem(entry), true, `${entry.id}: valid`);
    assert.equal(typeof entry.price, 'number', `${entry.id}: price set`);
    assert(entry.price > 0, `${entry.id}: price positive`);
    assert.match(entry.retailerUrl, /^https:\/\//, `${entry.id}: retailer url`);
    assert.equal(entry.priceObserved, '2026-11-29', `${entry.id}: observed date`);
    assert.equal(entry.targetPrice, null, `${entry.id}: no target price given yet`);
    assert(entry.gap === '' || gapLabels[entry.gap], `${entry.id}: gap is a known tag or unset`);
    assert(priorityLabels[entry.priority], `${entry.id}: priority is known`);
  }
  assert.equal(Number(wishlistTotal(seed.items).toFixed(2)), 3007.57);
});

test('seed: every item resolves to a catalogue profile', () => {
  for (const entry of seed.items) {
    assert(findProfile(catalogue, entry.catalogueId), `${entry.id}: ${entry.catalogueId} resolves`);
  }
});

test('seed: the three hand-written profiles exist in the curated catalogue', () => {
  for (const id of ['bdk-gris-charnel', 'essential-parfums-bois-imperial', 'guerlain-herbes-troublantes']) {
    const profile = extra.find(f => f.id === id);
    assert(profile, `${id} is hand-written in catalogue-extra.json`);
    assert(profile.topNotes.length + profile.middleNotes.length + profile.baseNotes.length > 0, `${id}: notes`);
  }
});

test('seed: four top-priority items match the next-buy order', () => {
  const top = sortWishlist(seed.items).filter(i => i.priority === 'top').map(i => i.name);
  assert.deepEqual(top, ['Angels\' Share On The Rocks', 'Bois Impérial', 'Gris Charnel', 'Wulong Cha']);
});

test('seed: the three closest-profile cases are the only ones that differ from their profile', () => {
  const differing = [];
  for (const entry of seed.items) {
    const profile = findProfile(catalogue, entry.catalogueId);
    if (!wishlistMatchesProfile(entry, profile)) differing.push(entry.name);
  }
  assert.deepEqual(differing, ['Bal d\'Afrique Absolu', 'Blue Talisman', 'Angels\' Share On The Rocks']);
});
