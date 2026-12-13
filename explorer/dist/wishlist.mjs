// Wishlist: the eye-on list. The seed (wishlist.json) is empty by design:
// new users start with a blank wishlist and add what they are watching.
// Edits live in localStorage under storageKeys.wishlist, following the
// collection's pattern. The seed is a starting point, not a hard-coded list:
// items can be added, edited or removed.
import { normalise } from './engine.mjs';
import { normalisePriceHistory } from './price.mjs';

export const gapOptions = [
  ['tea', 'Tea'],
  ['green-botanical', 'Green & botanical'],
  ['dark-vetiver', 'Dark vetiver'],
  ['chocolate-gourmand', 'Chocolate gourmand'],
  ['sparkling-ginger', 'Sparkling ginger'],
  ['rain-incense', 'Rain & incense'],
  ['boozy', 'Distinctive boozy'],
];
export const gapLabels = Object.fromEntries(gapOptions);
export const priorityOptions = [['top', 'Top priority'], ['normal', 'Watching']];
export const priorityLabels = Object.fromEntries(priorityOptions);

const plain = value => !!value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const optionalText = (value, max) => value === '' || (typeof value === 'string' && value.length <= max);
const money = value => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100000);
const webUrl = value => value === '' || (typeof value === 'string' && value.length <= 500 && /^https:\/\//.test(value));

export function validWishlistItem(item) {
  if (!plain(item)) return false;
  if (!text(item.id, 120) || ['__proto__', 'constructor', 'prototype'].includes(item.id)) return false;
  if (item.catalogueId !== null && !text(item.catalogueId, 120)) return false;
  if (!text(item.brand, 120) || !text(item.name, 120)) return false;
  if (!optionalText(item.concentration, 80)) return false;
  if (!optionalText(item.retailer, 120) || !webUrl(item.retailerUrl)) return false;
  if (!optionalText(item.size, 80)) return false;
  if (!money(item.price) || !money(item.targetPrice)) return false;
  if (typeof item.priceObserved !== 'string' || item.priceObserved.length > 10) return false;
  if (!optionalText(item.priceNote, 300)) return false;
  if (item.gap !== '' && !gapLabels[item.gap]) return false;
  if (!priorityLabels[item.priority]) return false;
  if (!optionalText(item.note, 2000)) return false;
  // Feed price history (Sprint 5): optional so older items and backups stay
  // valid; when present it must be an array — entries are cleaned on
  // normalise, and only feed sightings survive that cleaning.
  if (item.priceHistory !== undefined && !Array.isArray(item.priceHistory)) return false;
  return true;
}

export function normaliseWishlist(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value
    .filter(item => validWishlistItem(item) && !seen.has(item.id) && seen.add(item.id))
    .slice(0, 500)
    .map(item => ({ ...item, priceHistory: normalisePriceHistory(item.priceHistory) }));
}

export function sortWishlist(items) {
  return [...items].sort((a, b) => (a.priority === 'top' ? 0 : 1) - (b.priority === 'top' ? 0 : 1) || a.name.localeCompare(b.name));
}

export function wishlistTotal(items) {
  return items.reduce((sum, item) => sum + (typeof item.price === 'number' ? item.price : 0), 0);
}

export function wishlistForProfile(items, catalogueId) {
  return items.find(item => item.catalogueId === catalogueId) || null;
}

export function createWishlistId(catalogueId, makeId = () => `local-${crypto.randomUUID()}`) {
  return catalogueId ? `wish-${catalogueId}` : makeId();
}

export function wishlistItemFromProfile(profile, makeId) {
  return {
    id: createWishlistId(profile.id, makeId),
    catalogueId: profile.id,
    brand: profile.brand,
    name: profile.name,
    // Profiles with no concentration recorded (245 Scento entries lack one)
    // must still build a valid item — an undefined concentration fails
    // validWishlistItem and the add is silently dropped.
    concentration: profile.concentration || '',
    retailer: '',
    retailerUrl: '',
    size: '',
    price: null,
    priceObserved: '',
    priceNote: '',
    gap: '',
    priority: 'normal',
    targetPrice: null,
    note: '',
    priceHistory: [],
  };
}

// Is this wishlist entry the profile itself, or a different edition of it?
// Names compare accent-insensitively, so "Wulong Cha" matches "Wūlóng Chá".
// A profile with no concentration recorded (245 Scento entries lack one)
// cannot be told apart by edition, so it counts as the same scent.
export function wishlistMatchesProfile(item, profile) {
  if (!profile) return false;
  const concentrationMatches = !item.concentration || !profile.concentration || normalise(item.concentration) === normalise(profile.concentration);
  return normalise(item.name) === normalise(profile.name) && normalise(item.brand) === normalise(profile.brand) && concentrationMatches;
}
