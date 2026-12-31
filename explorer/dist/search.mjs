// Explore search engine: OR within a facet, AND across facets. Accords
// match on main accords (a fifth or more of the computed profile).
import { normalise, noteKey, matchesSearch, notesOf, occasionsOf, categories } from './engine.mjs';
import { accordIds, accordLabels, mainAccords } from './accords.mjs';
import { verdictLabels } from './verdicts.mjs';

export const strengthLevels = ['Light', 'Moderate', 'Strong', 'Very Strong'];
export const strengthRank = value => strengthLevels.indexOf(value) + 1;

export const sortOptions = [['curated', 'The Sillage edit'], ['popularity', 'Most popular'],
  ['accord', 'Accord strength'], ['name', 'Name A–Z'], ['brand', 'Brand A–Z'],
  ['newest', 'Newest first'], ['oldest', 'Oldest first'], ['longevity', 'Longevity'],
  ['sillage', 'Trail / sillage']];
const sortIds = new Set(sortOptions.map(([id]) => id));
const shelfIds = new Set(['all', 'owned', 'wishlist', 'saved', 'not-owned']);

const listFields = ['notes', 'excludeNotes', 'accords', 'excludeAccords', 'brands',
  'families', 'concentrations', 'seasons', 'occasions', 'weather', 'timeOfDay', 'vibes'];
export const noteTiers = [['top', 'Opening'], ['middle', 'Heart'], ['base', 'Dry-down']];
const tierField = { top: 'topNotes', middle: 'middleNotes', base: 'baseNotes' };

export function emptySearchFilters() {
  const filters = { query: '', noteMode: 'any', noteTier: '', minLongevity: '',
    minSillage: '', minIntensity: '', yearFrom: '', yearTo: '', shelf: 'all',
    verdict: '', category: 'all', sort: 'curated' };
  for (const field of listFields) filters[field] = [];
  return filters;
}

const cleanList = value => {
  const seen = new Map();
  for (const item of Array.isArray(value) ? value : []) {
    if (typeof item !== 'string' || !item.trim() || item.length > 120) continue;
    const key = normalise(item);
    if (key && !seen.has(key)) seen.set(key, item.trim());
  }
  return [...seen.values()].slice(0, 50);
};
const cleanYear = value => (Number.isInteger(Number(value))
  && Number(value) >= 1900 && Number(value) <= 2100 ? Number(value) : '');
const cleanStrength = value => (strengthLevels.includes(value) ? value : '');

const accordByName = new Map(accordIds.flatMap(id =>
  [[normalise(id), id], [normalise(accordLabels[id]), id]]));
const cleanAccords = value => [...new Set(cleanList(
  Array.isArray(value) ? value : value ? [value] : [])
  .map(name => accordByName.get(normalise(name))).filter(Boolean))];

export function normaliseSearchFilters(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const filters = emptySearchFilters();
  filters.query = typeof source.query === 'string' ? source.query.slice(0, 200) : '';
  for (const field of listFields) filters[field] = cleanList(source[field]);
  if (typeof source.weather === 'string' && source.weather) filters.weather = cleanList([source.weather]);
  if (typeof source.occasion === 'string' && source.occasion) filters.occasions = cleanList([source.occasion]);
  filters.noteMode = source.noteMode === 'all' ? 'all' : 'any';
  filters.noteTier = tierField[source.noteTier] ? source.noteTier : '';
  filters.accords = cleanAccords(source.accords ?? source.accord);
  filters.excludeAccords = cleanAccords(source.excludeAccords ?? source.excludeAccord);
  for (const field of ['minLongevity', 'minSillage', 'minIntensity']) {
    filters[field] = cleanStrength(source[field]);
  }
  for (const field of ['yearFrom', 'yearTo']) filters[field] = cleanYear(source[field]);
  if (filters.yearFrom && filters.yearTo && filters.yearFrom > filters.yearTo) {
    [filters.yearFrom, filters.yearTo] = [filters.yearTo, filters.yearFrom];
  }
  filters.shelf = shelfIds.has(source.shelf) ? source.shelf : 'all';
  filters.verdict = source.verdict === 'any' || source.verdict === 'none'
    || Object.hasOwn(verdictLabels, source.verdict || '') ? source.verdict : '';
  filters.category = typeof source.category === 'string' && source.category ? source.category : 'all';
  filters.sort = sortIds.has(source.sort) ? source.sort : 'curated';
  return filters;
}

export function activeFilterCount(input) {
  const f = normaliseSearchFilters(input);
  return listFields.reduce((sum, field) => sum + f[field].length, 0)
    + ['minLongevity', 'minSillage', 'minIntensity', 'yearFrom', 'yearTo', 'verdict', 'noteTier']
      .filter(field => f[field]).length + (f.shelf !== 'all' ? 1 : 0);
}

const SEASON_ORDER = ['Spring', 'Summer', 'Autumn', 'Winter'];
const WEATHER_ORDER = ['Cold', 'Cool', 'Mild', 'Warm', 'Hot', 'Rainy', 'Humid', 'Dry'];
const TIME_ORDER = ['Morning', 'Day', 'Evening', 'Night'];

export function facetOptions(catalogue = []) {
  const profiles = Array.isArray(catalogue) ? catalogue : [];
  const tally = valuesOf => {
    const counts = new Map();
    for (const profile of profiles) {
      for (const value of new Set(valuesOf(profile).filter(v => typeof v === 'string' && v.trim()))) {
        const label = value.trim();
        counts.set(label, (counts.get(label) || 0) + 1);
      }
    }
    return [...counts].map(([value, count]) => ({ value, count }));
  };
  const byCount = rows => rows.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  const byOrder = (rows, order) => rows.sort((a, b) =>
    (order.indexOf(a.value) + 1 || 99) - (order.indexOf(b.value) + 1 || 99)
    || a.value.localeCompare(b.value));
  return {
    brands: tally(f => [f.brand]).sort((a, b) => a.value.localeCompare(b.value)),
    families: byCount(tally(f => [f.family])),
    concentrations: byCount(tally(f => [f.concentration])),
    seasons: byOrder(tally(f => f.seasons || []), SEASON_ORDER),
    occasions: byCount(tally(f => occasionsOf({ occasions: f.occasions || [] }))),
    weather: byOrder(tally(f => f.weather || []), WEATHER_ORDER),
    timeOfDay: byOrder(tally(f => f.timeOfDay || []), TIME_ORDER),
    vibes: byCount(tally(f => f.vibes || [])),
    accords: byCount(tally(f => mainAccords(f).map(row => row.label))),
  };
}

const anyOf = (values, selected) => !selected.length
  || selected.some(value => (values || []).map(normalise).includes(normalise(value)));
const idMatches = (profile, ids) => {
  if (!ids) return false;
  const set = ids instanceof Set ? ids : new Set(ids);
  return set.has(profile.id) || (profile.aliases || []).some(alias => set.has(alias));
};

export function matchesFilters(profile, input, context = {}) {
  return matchesNormalised(profile, normaliseSearchFilters(input), context);
}

function matchesNormalised(profile, f, context = {}) {
  if (!profile || typeof profile.id !== 'string') return false;
  const main = (f.query || f.accords.length || f.excludeAccords.length)
    ? mainAccords(profile) : [];
  if (f.query) {
    const text = [profile.name, profile.brand, profile.concentration, profile.family,
      profile.subfamily, profile.perfumer, ...(profile.vibes || []), ...notesOf(profile),
      ...main.map(row => row.label)].join(' ');
    if (!matchesSearch(text, f.query)) return false;
  }
  if (f.accords.length && !f.accords.some(id => main.some(row => row.accord === id))) return false;
  if (f.excludeAccords.some(id => main.some(row => row.accord === id))) return false;

  const noteKeys = new Set(notesOf(profile).map(noteKey));
  if (f.notes.length) {
    const inTier = f.noteTier
      ? new Set((profile.notesAreFlat ? [] : profile[tierField[f.noteTier]] || []).map(noteKey))
      : noteKeys;
    const wanted = f.notes.map(noteKey);
    const hit = f.noteMode === 'all'
      ? wanted.every(key => inTier.has(key))
      : wanted.some(key => inTier.has(key));
    if (!hit) return false;
  }
  if (f.excludeNotes.some(note => noteKeys.has(noteKey(note)))) return false;

  if (!anyOf([profile.brand], f.brands)) return false;
  if (!anyOf([profile.family, profile.subfamily], f.families)) return false;
  if (!anyOf([profile.concentration], f.concentrations)) return false;
  if (!anyOf(profile.seasons, f.seasons)) return false;
  if (!anyOf(occasionsOf({ occasions: profile.occasions || [] }), f.occasions)) return false;
  if (!anyOf(profile.weather, f.weather)) return false;
  if (!anyOf(profile.timeOfDay, f.timeOfDay)) return false;
  if (!anyOf(profile.vibes, f.vibes)) return false;

  for (const [min, field] of [['minLongevity', 'longevity'], ['minSillage', 'sillage'],
    ['minIntensity', 'intensity']]) {
    if (f[min] && strengthRank(profile[field]) < strengthRank(f[min])) return false;
  }

  if (f.yearFrom || f.yearTo) {
    if (!Number.isInteger(profile.year)) return false;
    if (f.yearFrom && profile.year < f.yearFrom) return false;
    if (f.yearTo && profile.year > f.yearTo) return false;
  }

  const shelfIdsFor = { owned: 'ownedIds', 'not-owned': 'ownedIds',
    wishlist: 'wishlistIds', saved: 'saved' }[f.shelf];
  if (shelfIdsFor && idMatches(profile, context[shelfIdsFor]) === (f.shelf === 'not-owned')) return false;

  if (f.verdict) {
    const entry = context.verdicts?.[profile.id]
      || (profile.aliases || []).map(alias => context.verdicts?.[alias]).find(Boolean);
    if (f.verdict === 'any' && !entry) return false;
    if (f.verdict === 'none' && entry) return false;
    if (f.verdict !== 'any' && f.verdict !== 'none' && entry?.verdict !== f.verdict) return false;
  }

  if (f.category === 'saved') return idMatches(profile, context.saved);
  return (categories[f.category] || categories.all)(profile);
}

const byName = (a, b) => String(a.name).localeCompare(String(b.name))
  || String(a.brand).localeCompare(String(b.brand)) || a.id.localeCompare(b.id);
const popularityOf = profile => (Number.isFinite(profile.popularity) ? profile.popularity : 0);

export function sortProfiles(profiles, sort = 'curated', curated = [], accords = []) {
  const rows = [...profiles];
  const byPopularity = (a, b) => popularityOf(b) - popularityOf(a) || byName(a, b);
  if (sort === 'accord') {
    const share = new Map(rows.map(profile => [profile.id,
      mainAccords(profile).filter(row => accords.includes(row.accord))
        .reduce((sum, row) => sum + row.share, 0)]));
    rows.sort((a, b) => share.get(b.id) - share.get(a.id) || byPopularity(a, b));
  } else if (sort === 'longevity' || sort === 'sillage') {
    rows.sort((a, b) => strengthRank(b[sort]) - strengthRank(a[sort]) || byPopularity(a, b));
  } else {
    rows.sort({
      name: byName, popularity: byPopularity,
      brand: (a, b) => String(a.brand).localeCompare(String(b.brand)) || byName(a, b),
      newest: (a, b) => (b.year || 0) - (a.year || 0) || byName(a, b),
      oldest: (a, b) => (a.year || Infinity) - (b.year || Infinity) || byName(a, b),
    }[sort] || ((a, b) => (curated.indexOf(a.id) + 1 || curated.length + 1)
      - (curated.indexOf(b.id) + 1 || curated.length + 1)));
  }
  return rows;
}

export function searchCatalogue(catalogue = [], input = {}, context = {}) {
  const filters = normaliseSearchFilters(input);
  const profiles = (Array.isArray(catalogue) ? catalogue : [])
    .filter(profile => matchesNormalised(profile, filters, context));
  return sortProfiles(profiles, filters.sort, context.curated || [], filters.accords);
}

export function matchExplanation(profile, input) {
  const f = normaliseSearchFilters(input);
  if (!profile || (!f.notes.length && !f.accords.length)) return '';
  const parts = mainAccords(profile).filter(row => f.accords.includes(row.accord))
    .map(row => `${row.label} ${Math.round(row.share * 100)}% of accord profile`
      + (row.notes.length ? ` (${row.notes.slice(0, 3).join(', ')})` : ''));
  for (const note of f.notes) {
    const key = noteKey(note);
    const tiers = noteTiers.map(([tier]) => tier)
      .filter(tier => (profile[tierField[tier]] || []).some(n => noteKey(n) === key));
    if (!tiers.length) continue;
    if (profile.notesAreFlat) parts.push(`${note} listed (position not given)`);
    else {
      const tier = f.noteTier && tiers.includes(f.noteTier) ? f.noteTier : tiers[tiers.length - 1];
      parts.push(`${note} in the ${noteTiers.find(([t]) => t === tier)[1].toLowerCase()}`);
    }
  }
  return parts.join(' · ');
}

export function closestNoteMatches(pool = [], notes = [], { limit = 6, excludeIds = [] } = {}) {
  const wanted = [...new Map(cleanList(notes).map(note => [noteKey(note), note]))]
    .filter(([key]) => key);
  if (!wanted.length || !Array.isArray(pool)) return [];
  const excluded = new Set(excludeIds);
  const results = [];
  for (const profile of pool) {
    if (!profile || typeof profile.id !== 'string' || excluded.has(profile.id)) continue;
    const depth = new Map();
    noteTiers.forEach(([tier], index) => {
      for (const note of profile[tierField[tier]] || []) {
        const key = noteKey(note);
        if (key && index + 1 > (depth.get(key) || 0)) depth.set(key, index + 1);
      }
    });
    const matched = wanted.filter(([key]) => depth.has(key));
    if (!matched.length) continue;
    const missing = wanted.filter(([key]) => !depth.has(key)).map(([, label]) => label);
    const depthScore = matched.reduce((sum, [key]) => sum + depth.get(key), 0);
    results.push({
      profile,
      matched: matched.map(([, label]) => label),
      missing,
      matchedCount: matched.length,
      total: wanted.length,
      coverage: matched.length / wanted.length,
      score: depthScore / (3 * wanted.length),
    });
  }
  results.sort((a, b) => b.matchedCount - a.matchedCount
    || b.score - a.score
    || popularityOf(b.profile) - popularityOf(a.profile)
    || byName(a.profile, b.profile));
  return results.slice(0, limit);
}

// Zero-result recovery. The typo tolerance in matchesSearch covers one
// edit; a heard-it-once name ("sovage", "aventis") or a two-edit slip
// still dead-ends. Suggest corrected queries drawn only from words the
// catalogue itself contains (names, brands, notes), ranked by edit
// distance then how many scents carry the word. A suggestion is only
// returned if it actually finds scents, so the button never leads to
// another empty page.
function editDistance(a, b, cap = 2) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > cap) return cap + 1;
    prev = row;
  }
  return prev[b.length];
}

export function searchSuggestions(catalogue = [], query = '', { limit = 3 } = {}) {
  const profiles = Array.isArray(catalogue) ? catalogue : [];
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (!profiles.length || !words.length) return [];
  const vocab = new Map();
  for (const profile of profiles) {
    const text = [profile.name, profile.brand, profile.family,
      ...notesOf(profile)].join(' ');
    for (const word of new Set(normalise(text).split(/\s+/).filter(w => w.length >= 3))) {
      vocab.set(word, (vocab.get(word) || 0) + 1);
    }
  }
  const suggestions = [];
  const seen = new Set();
  words.forEach((word, index) => {
    if (word.length < 4 || vocab.has(word)) return;
    const cap = word.length >= 6 ? 2 : 1;
    const candidates = [];
    for (const [candidate, count] of vocab) {
      if (Math.abs(candidate.length - word.length) > cap) continue;
      const distance = editDistance(word, candidate, cap);
      if (distance <= cap) candidates.push({ candidate, count, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance
      || b.count - a.count || a.candidate.localeCompare(b.candidate));
    for (const { candidate } of candidates.slice(0, limit)) {
      const corrected = words.map((w, i) => (i === index ? candidate : w)).join(' ');
      if (seen.has(corrected)) continue;
      seen.add(corrected);
      if (searchCatalogue(profiles, { query: corrected }).length) {
        suggestions.push({ query: corrected, from: word, to: candidate });
      }
    }
  });
  return suggestions.slice(0, limit);
}
