// Wishlist: the eye-on list. The seed is empty by design; edits live in
// localStorage and items can be added, edited or removed freely.
import { normalise, findProfile } from './engine.mjs';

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
const webUrl = value => {
  if (value === '') return true;
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
};
// A real calendar date or nothing: 31 February must not survive import.
const observedDate = value => {
  if (value === '') return true;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
};

// Feed sightings are cleaned here, not price.mjs: the wishlist
// normalises on first paint, and importing the lazy price tools for
// this pulled them into the initial download. price.mjs imports back.
export const PRICE_HISTORY_CAP=120; // ~4 months of daily sightings
export function validPriceObservation(obs){
  return plain(obs)&&text(obs.retailer,120)&&webUrl(obs.url)
    &&(obs.sizeMl===null||(Number.isFinite(obs.sizeMl)&&obs.sizeMl>0&&obs.sizeMl<=2000))
    // A price rounding to £0.00 is not a sighting: storing it prints
    // "Feed price £0.00", then fails validation on the next pass.
    &&Number.isFinite(obs.price)&&Math.round(obs.price*100)>0&&obs.price<=100000
    &&obs.currency==='GBP'&&typeof obs.observedAt==='string'&&obs.observedAt!==''
    &&observedDate(obs.observedAt)&&obs.source==='feed';
}
// Canonical form: trimmed retailer, price in pence, size only when stated.
export function normalisePriceObservation(obs){
  return validPriceObservation(obs)?{retailer:obs.retailer.trim(),url:obs.url,
    sizeMl:obs.sizeMl,price:Math.round(obs.price*100)/100,currency:'GBP',
    observedAt:obs.observedAt,source:'feed'}:null;
}
const sameSighting=(a,b)=>a.retailer.toLowerCase()===b.retailer.toLowerCase()
  &&a.sizeMl===b.sizeMl&&a.price===b.price&&a.observedAt===b.observedAt;
// Chronological, deduplicated, capped; invalid entries drop, never guess.
export function normalisePriceHistory(value){
  if(!Array.isArray(value))return [];
  const out=[];
  for(const raw of value){const obs=normalisePriceObservation(raw);
    if(obs&&!out.some(e=>sameSighting(e,obs)))out.push(obs);}
  out.sort((a,b)=>a.observedAt.localeCompare(b.observedAt));
  return out.slice(-PRICE_HISTORY_CAP);
}

export function validWishlistItem(item) {
  if (!plain(item)) return false;
  if (!text(item.id, 120) || ['__proto__', 'constructor', 'prototype'].includes(item.id)) return false;
  if (item.catalogueId !== null && !text(item.catalogueId, 120)) return false;
  if (!text(item.brand, 120) || !text(item.name, 120)) return false;
  if (!optionalText(item.concentration, 80)) return false;
  if (!optionalText(item.retailer, 120) || !webUrl(item.retailerUrl)) return false;
  if (!optionalText(item.size, 80)) return false;
  if (!money(item.price) || !money(item.targetPrice)) return false;
  if (typeof item.priceObserved !== 'string' || !observedDate(item.priceObserved)) return false;
  if (!optionalText(item.priceNote, 300)) return false;
  if (item.gap !== '' && !Object.hasOwn(gapLabels, item.gap)) return false;
  if (!Object.hasOwn(priorityLabels, item.priority)) return false;
  if (!optionalText(item.note, 2000)) return false;
  // Feed price history (Sprint 5): optional so older items and backups stay
  // valid; when present it must be an array — entries are cleaned on
  // normalise, and only feed sightings survive that cleaning.
  if (item.priceHistory !== undefined && !Array.isArray(item.priceHistory)) return false;
  return true;
}

// Whitelisted like records: stray fields from an imported file stay
// behind instead of riding backups and sync to every device. A £0
// price is a placeholder, not a price, so it reads as unrecorded.
const itemFields = ['id', 'catalogueId', 'brand', 'name', 'concentration', 'retailer',
  'retailerUrl', 'size', 'price', 'priceObserved', 'priceNote', 'gap', 'priority',
  'targetPrice', 'note'];
export function normaliseWishlist(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value
    .filter(item => validWishlistItem(item) && !seen.has(item.id) && seen.add(item.id))
    .slice(0, 500)
    .map(item => ({
      ...Object.fromEntries(itemFields.filter(f => item[f] !== undefined).map(f => [f, item[f]])),
      price: item.price || null,
      targetPrice: item.targetPrice || null,
      priceHistory: normalisePriceHistory(item.priceHistory),
    }));
}

const list = value => (Array.isArray(value) ? value : []).filter(item => item && typeof item === 'object');

export function sortWishlist(items) {
  return list(items).sort((a, b) => (a.priority === 'top' ? 0 : 1) - (b.priority === 'top' ? 0 : 1)
    || String(a.name || '').localeCompare(String(b.name || '')));
}

export function wishlistTotal(items) {
  // Only a real recorded price counts: a negative or NaN figure is not
  // money off the total, it is no price at all.
  return list(items).reduce((sum, item) => sum
    + (Number.isFinite(item.price) && item.price >= 0 ? item.price : 0), 0);
}

// Filed under a scent's old id is still its entry; current id wins.
export function wishlistForProfile(items, catalogueId, aliases = []) {
  const rows = list(items);
  for (const id of [catalogueId, ...(Array.isArray(aliases) ? aliases : [])]) {
    const hit = rows.find(item => item.catalogueId === id);
    if (hit) return hit;
  }
  return null;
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
    // Profiles with no concentration recorded (800 catalogue entries lack one)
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
// A profile with no concentration recorded (800 catalogue entries lack one)
// cannot be told apart by edition, so it counts as the same scent.
export function wishlistMatchesProfile(item, profile) {
  if (!item || !profile) return false;
  const concentrationMatches = !item.concentration || !profile.concentration || normalise(item.concentration) === normalise(profile.concentration);
  return normalise(item.name) === normalise(profile.name) && normalise(item.brand) === normalise(profile.brand) && concentrationMatches;
}

// One scent, one watch: an entry filed under the scent's old id, or
// typed in by hand before it was linked, is the same wishlist entry
// as its catalogue twin. A different stated concentration is a
// different edition and stays a separate watch.
export function duplicateWishlistItem(items, saved, catalogue = []) {
  if (!saved || typeof saved !== 'object') return null;
  const canon = id => (id ? findProfile(catalogue, id)?.id || id : null);
  const savedId = canon(saved.catalogueId);
  return list(items).find(other => {
    if (other.id === saved.id) return false;
    if (savedId && canon(other.catalogueId) === savedId) return true;
    const concentrationMatches = !other.concentration || !saved.concentration
      || normalise(other.concentration) === normalise(saved.concentration);
    return concentrationMatches
      && normalise(other.brand) === normalise(saved.brand)
      && normalise(other.name) === normalise(saved.name);
  }) || null;
}
