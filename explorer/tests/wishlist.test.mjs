import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findProfile } from '../dist/engine.mjs';
import {
  validWishlistItem,
  normaliseWishlist,
  sortWishlist,
  wishlistTotal,
  wishlistForProfile,
  createWishlistId,
  wishlistItemFromProfile,
  wishlistMatchesProfile,
  duplicateWishlistItem,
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
  // Filed under the scent's old id, it is still on the wishlist; a
  // current-id entry wins over the stale one.
  assert.equal(wishlistForProfile(items, 'renamed', ['one']).id, 'a');
  assert.equal(wishlistForProfile(items, 'two', ['one']).id, 'b');
  assert.equal(wishlistForProfile(items, 'renamed', 'one'), null);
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

test('seed: empty for new users — no one else starts with my eye-on list', () => {
  assert.equal(seed.version, 1);
  assert.deepEqual(seed.items, []);
  assert.equal(wishlistTotal(seed.items), 0);
});

test('seed: an empty seed still normalises to an empty wishlist', () => {
  assert.deepEqual(normaliseWishlist(seed.items), []);
});

test('catalogue: the three hand-written profiles exist in the curated catalogue', () => {
  for (const id of ['bdk-gris-charnel', 'essential-parfums-bois-imperial', 'guerlain-herbes-troublantes']) {
    const profile = extra.find(f => f.id === id);
    assert(profile, `${id} is hand-written in catalogue-extra.json`);
    assert(profile.topNotes.length + profile.middleNotes.length + profile.baseNotes.length > 0, `${id}: notes`);
  }
});

test('validWishlistItem rejects prototype keys, impossible dates and bare https', () => {
  assert.equal(validWishlistItem(item({ gap: '__proto__' })), false);
  assert.equal(validWishlistItem(item({ priority: 'constructor' })), false);
  assert.equal(validWishlistItem(item({ priceObserved: '2026-02-31' })), false);
  assert.equal(validWishlistItem(item({ priceObserved: '2024-02-29' })), true);
  assert.equal(validWishlistItem(item({ retailerUrl: 'https://' })), false);
  assert.equal(validWishlistItem(item({ retailerUrl: 'https://user:pass@shop.example/x' })), false);
  assert.equal(validWishlistItem(item({ retailerUrl: 'https://shop.example/x' })), true);
});

test('wishlist total label says how many items carry a price',()=>{
  // £100 across 1 of 3 priced must not read as the whole list's cost,
  // and an unpriced list must not show "£0.00 at observed prices".
  const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  assert.match(app,/across \$\{priced\} of \$\{items\.length\} priced/);
  assert.match(app,/No prices<\/b> recorded yet/);
});

test('wishlist helpers stand on junk records instead of throwing', () => {
  assert.deepEqual(sortWishlist([null, 'x', { priority: 'top', name: 'B' }, { name: 'A' }])
    .map(item => item.name), ['B', 'A']);
  assert.deepEqual(sortWishlist(null), []);
  // A negative or NaN price is no price, not money off the total.
  assert.equal(wishlistTotal([{ price: 50 }, { price: -10 }, { price: NaN }, null, {}]), 50);
  assert.equal(wishlistTotal(undefined), 0);
  assert.equal(wishlistForProfile([null, { catalogueId: 'x' }], 'x').catalogueId, 'x');
  assert.equal(wishlistMatchesProfile(null, { name: 'A', brand: 'B' }), false);
});

test('a wishlist duplicate is caught across old ids and manual entries', () => {
  const catalogue = [{ id: 'new-id', name: 'Sauvage', brand: 'Dior',
    concentration: 'Eau de Toilette', aliases: ['old-id'] }];
  const existing = [
    { id: 'w1', catalogueId: 'old-id', brand: 'Dior', name: 'Sauvage', concentration: '' },
    { id: 'w2', catalogueId: null, brand: 'Chanel', name: 'N°5', concentration: 'Eau de Parfum' },
  ];
  // Filed under the old id, saved under the current one: one scent.
  assert.equal(duplicateWishlistItem(existing,
    { id: 'w3', catalogueId: 'new-id', brand: 'Dior', name: 'Sauvage', concentration: 'Eau de Toilette' },
    catalogue)?.id, 'w1');
  // A manual entry and its catalogue twin are one scent too.
  assert.equal(duplicateWishlistItem(existing,
    { id: 'w4', catalogueId: 'chanel-no5', brand: 'Chanel', name: 'N°5', concentration: 'Eau de Parfum' },
    catalogue)?.id, 'w2');
  // A different edition is a different watch.
  assert.equal(duplicateWishlistItem(existing,
    { id: 'w5', catalogueId: null, brand: 'Chanel', name: 'N°5', concentration: 'Parfum' },
    catalogue), null);
  // Editing an entry never duplicates itself.
  assert.equal(duplicateWishlistItem(existing, { ...existing[0] }, catalogue), null);
});
