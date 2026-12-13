// Advanced catalogue search: one pure filter/sort engine behind the
// Explore screen. The basic search (text, note chips, weather, occasion,
// family category) and the advanced filters (brand, concentration,
// season, time of day, vibes, minimum strength, year, shelf, verdict,
// excluded notes) all run through here, so the counts, the results and
// the closest-note fallback can never disagree about what matched.
//
// Semantics, kept deliberately explainable:
//   - within one facet, selections are OR (Woody or Amber);
//   - across facets, filters are AND (Woody AND winter AND strong);
//   - included notes match any selected note, or all of them when
//     noteMode is 'all'; excluded notes remove a scent outright;
//   - minimum strength uses the catalogue's qualitative scale
//     (Light < Moderate < Strong < Very Strong); "Not rated" never
//     passes a minimum, because unknown is not strong;
//   - facet options are counted from the catalogue itself, so a
//     refresh updates the filter lists with no hand-maintained values.
import { normalise, noteKey, matchesSearch, notesOf, occasionsOf, categories } from './engine.mjs';
import { verdictLabels } from './verdicts.mjs';

export const strengthLevels = ['Light', 'Moderate', 'Strong', 'Very Strong'];
export const strengthRank = value => strengthLevels.indexOf(value) + 1; // 0 = not rated / unknown

export const sortOptions = [
  ['curated', 'The Sillage edit'],
  ['popularity', 'Most popular'],
  ['name', 'Name A–Z'],
  ['brand', 'Brand A–Z'],
  ['newest', 'Newest first'],
  ['oldest', 'Oldest first'],
  ['longevity', 'Longevity'],
  ['sillage', 'Trail / sillage'],
];
const sortIds = new Set(sortOptions.map(([id]) => id));
const shelfIds = new Set(['all', 'owned', 'wishlist', 'saved', 'not-owned']);

const listFields = ['notes', 'excludeNotes', 'brands', 'families', 'concentrations',
  'seasons', 'occasions', 'weather', 'timeOfDay', 'vibes'];

export function emptySearchFilters() {
  return {
    query: '', notes: [], noteMode: 'any', excludeNotes: [],
    brands: [], families: [], concentrations: [], seasons: [], occasions: [],
    weather: [], timeOfDay: [], vibes: [],
    minLongevity: '', minSillage: '', minIntensity: '',
    yearFrom: '', yearTo: '', shelf: 'all', verdict: '',
    category: 'all', sort: 'curated',
  };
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
const cleanYear = value => {
  const year = Number(value);
  return Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : '';
};
const cleanStrength = value => (strengthLevels.includes(value) ? value : '');

// Coerce anything (UI state, a restored preference, a test fixture) into
// a filter object searchCatalogue can trust. Unknown values fall back to
// "no filter" rather than matching nothing.
export function normaliseSearchFilters(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const filters = emptySearchFilters();
  filters.query = typeof source.query === 'string' ? source.query.slice(0, 200) : '';
  for (const field of listFields) filters[field] = cleanList(source[field]);
  // The original Explore state carries single weather/occasion strings.
  if (typeof source.weather === 'string' && source.weather) filters.weather = cleanList([source.weather]);
  if (typeof source.occasion === 'string' && source.occasion) filters.occasions = cleanList([source.occasion]);
  filters.noteMode = source.noteMode === 'all' ? 'all' : 'any';
  filters.minLongevity = cleanStrength(source.minLongevity);
  filters.minSillage = cleanStrength(source.minSillage);
  filters.minIntensity = cleanStrength(source.minIntensity);
  filters.yearFrom = cleanYear(source.yearFrom);
  filters.yearTo = cleanYear(source.yearTo);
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

// How many refine filters are active (text query and family category are
// visible elsewhere in the UI, so they are not counted here).
export function activeFilterCount(input) {
  const f = normaliseSearchFilters(input);
  let count = 0;
  for (const field of listFields) count += f[field].length;
  for (const field of ['minLongevity', 'minSillage', 'minIntensity', 'yearFrom', 'yearTo', 'verdict']) {
    if (f[field]) count += 1;
  }
  if (f.shelf !== 'all') count += 1;
  return count;
}

const SEASON_ORDER = ['Spring', 'Summer', 'Autumn', 'Winter'];
const WEATHER_ORDER = ['Cold', 'Cool', 'Mild', 'Warm', 'Hot', 'Rainy', 'Humid', 'Dry'];
const TIME_ORDER = ['Morning', 'Day', 'Evening', 'Night'];

// Filter options counted from the catalogue: every value a filter can
// pick, with how many scents carry it. Brands sort A–Z (you look a brand
// up by name); the rest sort by count, with seasons/weather/time in
// their natural order.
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
    (order.indexOf(a.value) < 0 ? order.length : order.indexOf(a.value))
    - (order.indexOf(b.value) < 0 ? order.length : order.indexOf(b.value))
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
  };
}

const anyOf = (profileValues, selected) => {
  if (!selected.length) return true;
  const have = new Set((profileValues || []).map(normalise));
  return selected.some(value => have.has(normalise(value)));
};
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
  if (f.query) {
    const text = [profile.name, profile.brand, profile.concentration, profile.family,
      profile.subfamily, profile.perfumer, ...(profile.vibes || []), ...notesOf(profile)].join(' ');
    if (!matchesSearch(text, f.query)) return false;
  }

  const noteKeys = new Set(notesOf(profile).map(noteKey));
  if (f.notes.length) {
    const wanted = f.notes.map(noteKey);
    const hit = f.noteMode === 'all'
      ? wanted.every(key => noteKeys.has(key))
      : wanted.some(key => noteKeys.has(key));
    if (!hit) return false;
  }
  if (f.excludeNotes.some(note => noteKeys.has(noteKey(note)))) return false;

  if (f.brands.length && !f.brands.some(brand => normalise(brand) === normalise(profile.brand))) return false;
  // Family matches the family or the subfamily, so "Woody" finds both
  // woody families and woody subfamilies of other families.
  if (f.families.length && !anyOf([profile.family, profile.subfamily], f.families)) return false;
  if (f.concentrations.length
    && !f.concentrations.some(c => normalise(c) === normalise(profile.concentration))) return false;
  if (!anyOf(profile.seasons, f.seasons)) return false;
  if (!anyOf(occasionsOf({ occasions: profile.occasions || [] }), f.occasions)) return false;
  if (!anyOf(profile.weather, f.weather)) return false;
  if (!anyOf(profile.timeOfDay, f.timeOfDay)) return false;
  if (!anyOf(profile.vibes, f.vibes)) return false;

  if (f.minLongevity && strengthRank(profile.longevity) < strengthRank(f.minLongevity)) return false;
  if (f.minSillage && strengthRank(profile.sillage) < strengthRank(f.minSillage)) return false;
  if (f.minIntensity && strengthRank(profile.intensity) < strengthRank(f.minIntensity)) return false;

  if (f.yearFrom || f.yearTo) {
    if (!Number.isInteger(profile.year)) return false;
    if (f.yearFrom && profile.year < f.yearFrom) return false;
    if (f.yearTo && profile.year > f.yearTo) return false;
  }

  if (f.shelf === 'owned' && !idMatches(profile, context.ownedIds)) return false;
  if (f.shelf === 'not-owned' && idMatches(profile, context.ownedIds)) return false;
  if (f.shelf === 'wishlist' && !idMatches(profile, context.wishlistIds)) return false;
  if (f.shelf === 'saved' && !idMatches(profile, context.saved)) return false;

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

export function sortProfiles(profiles, sort = 'curated', curated = []) {
  const rows = [...profiles];
  const curatedIndex = id => {
    const index = curated.indexOf(id);
    return index < 0 ? curated.length : index;
  };
  switch (sort) {
    case 'name': rows.sort(byName); break;
    case 'brand':
      rows.sort((a, b) => String(a.brand).localeCompare(String(b.brand)) || byName(a, b));
      break;
    case 'popularity':
      rows.sort((a, b) => popularityOf(b) - popularityOf(a) || byName(a, b));
      break;
    case 'newest':
      rows.sort((a, b) => (b.year || 0) - (a.year || 0) || byName(a, b));
      break;
    case 'oldest':
      rows.sort((a, b) => (a.year || Infinity) - (b.year || Infinity) || byName(a, b));
      break;
    case 'longevity':
      rows.sort((a, b) => strengthRank(b.longevity) - strengthRank(a.longevity)
        || popularityOf(b) - popularityOf(a) || byName(a, b));
      break;
    case 'sillage':
      rows.sort((a, b) => strengthRank(b.sillage) - strengthRank(a.sillage)
        || popularityOf(b) - popularityOf(a) || byName(a, b));
      break;
    default: // curated: the hand-picked edit first, catalogue order after
      rows.sort((a, b) => curatedIndex(a.id) - curatedIndex(b.id));
  }
  return rows;
}

export function searchCatalogue(catalogue = [], input = {}, context = {}) {
  const filters = normaliseSearchFilters(input);
  const profiles = (Array.isArray(catalogue) ? catalogue : [])
    .filter(profile => matchesNormalised(profile, filters, context));
  return sortProfiles(profiles, filters.sort, context.curated || []);
}

// Closest note matches: when asking for several notes together leaves
// few or no exact matches, rank the pool by how many of the wanted
// notes each scent actually carries. Coverage comes first (3 of 4 beats
// 2 of 4 however deep those two sit), then pyramid depth of the matched
// notes (a shared base note counts more than a shared opening note,
// the same weighting similarity uses), then popularity. Each result
// names the matched and missing notes, so the near-miss explains
// itself. Pass a pre-filtered pool to respect the other active filters,
// and excludeIds for scents already shown as exact matches.
const TIER_WEIGHT = [['topNotes', 1], ['middleNotes', 2], ['baseNotes', 3]];
export function closestNoteMatches(pool = [], notes = [], { limit = 6, excludeIds = [] } = {}) {
  const wanted = [...new Map(
    (Array.isArray(notes) ? notes : [])
      .filter(note => typeof note === 'string' && note.trim())
      .map(note => [noteKey(note), note.trim()]),
  )].filter(([key]) => key);
  if (!wanted.length || !Array.isArray(pool)) return [];
  const excluded = new Set(excludeIds);
  const results = [];
  for (const profile of pool) {
    if (!profile || typeof profile.id !== 'string' || excluded.has(profile.id)) continue;
    const depth = new Map();
    for (const [field, weight] of TIER_WEIGHT) {
      for (const note of profile[field] || []) {
        const key = noteKey(note);
        if (key && weight > (depth.get(key) || 0)) depth.set(key, weight);
      }
    }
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
