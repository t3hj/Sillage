// Explore search engine: OR within a facet, AND across facets. Accords
// match on main accords (a fifth or more of the computed profile).
import { normalise, noteKey, matchesSearchWords, notesOf, occasionsOf, categories, familyLabel } from './engine.mjs';
import { accordIds, accordLabels, accordShareLabel, mainAccords } from './accords.mjs';
import { verdictLabels, validVerdictEntry } from './verdicts.mjs';

export const strengthLevels = ['Light', 'Moderate', 'Strong', 'Very Strong'];
export const strengthRank = value => strengthLevels.indexOf(value) + 1;

// Labels say what the order rests on: accord shares are computed,
// longevity/trail are estimated for ~97% of profiles, and a launch
// year is known for 122 of 2,097, so newest/oldest rank that minority
// and leave the rest after it rather than guessing their age.
export const sortOptions = [['curated', 'The Sillage edit'], ['popularity', 'Most popular (source-ranked first)'],
  ['accord', 'Accord strength (computed)'], ['name', 'Name A–Z'], ['brand', 'Brand A–Z'],
  ['newest', 'Newest first (year known for few)'], ['oldest', 'Oldest first (year known for few)'],
  ['longevity', 'Longevity (mostly estimated)'], ['sillage', 'Trail / sillage (mostly estimated)']];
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
  filters.families = [...new Set(filters.families.map(familyLabel))];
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

// Facet counts promise what choosing that value delivers under the
// other active filters, not catalogue-wide totals: with "dior" typed,
// Brand still offered "Afnan (54)" and choosing it dead-ended at zero.
// Each field is tallied over the profiles that pass every filter
// except that field itself (one fail-set pass, not nine searches),
// and values the other filters exclude stay listed at zero rather
// than vanishing from the select. No filters = catalogue totals.
const FACET_FIELDS = ['brands', 'families', 'concentrations', 'seasons',
  'occasions', 'weather', 'timeOfDay', 'vibes', 'accords'];

export function facetOptions(catalogue = [], input = {}, context = {}) {
  const profiles = (Array.isArray(catalogue) ? catalogue : [])
    .filter(profile => profile && typeof profile.id === 'string');
  const filters = normaliseSearchFilters(input);
  const active = filters.query || activeFilterCount(filters)
    || filters.category !== 'all';
  const pools = Object.fromEntries(FACET_FIELDS.map(field => [field, []]));
  if (!active) {
    for (const field of FACET_FIELDS) pools[field] = profiles;
  } else {
    for (const profile of profiles) {
      const failed = failedComponents(profile, filters, context);
      for (const field of FACET_FIELDS) {
        if (failed.size === 0 || (failed.size === 1 && failed.has(field))) {
          pools[field].push(profile);
        }
      }
    }
  }
  const tally = (pool, valuesOf) => {
    const counts = new Map();
    // Slim-index guidance is a bitmask number, not a list: read as empty.
    const values = profile => {
      const list = valuesOf(profile);
      return Array.isArray(list) ? list.filter(v => typeof v === 'string' && v.trim()) : [];
    };
    for (const profile of pool === profiles ? [] : profiles) {
      for (const value of new Set(values(profile))) {
        if (!counts.has(value.trim())) counts.set(value.trim(), 0);
      }
    }
    for (const profile of pool) {
      for (const value of new Set(values(profile))) {
        counts.set(value.trim(), (counts.get(value.trim()) || 0) + 1);
      }
    }
    return [...counts].map(([value, count]) => ({ value, count }));
  };
  const byCount = rows => rows.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  const byOrder = (rows, order) => rows.sort((a, b) =>
    (order.indexOf(a.value) + 1 || 99) - (order.indexOf(b.value) + 1 || 99)
    || a.value.localeCompare(b.value));
  // Brand/family counts must promise what the filter delivers: brand
  // matching is accent/spacing-insensitive (Dolce & Gabbana /
  // Dolce&Gabbana is one house) and family matches subfamily too, so
  // exact-string counts understated Floral by 323. Merge by normalise(),
  // label with the catalogue's commonest spelling (stable while other
  // filters narrow the pool), count each profile once.
  const tallyMerged = (pool, valuesOf) => {
    const rows = new Map();
    const rowFor = key => {
      if (!rows.has(key)) rows.set(key, { count: 0, spellings: new Map() });
      return rows.get(key);
    };
    for (const profile of profiles) {
      const seen = new Set();
      for (const value of valuesOf(profile)) {
        if (typeof value !== 'string' || !value.trim()) continue;
        const key = normalise(value.trim());
        if (!key) continue;
        const row = rowFor(key);
        row.spellings.set(value.trim(), (row.spellings.get(value.trim()) || 0) + 1);
        if (pool === profiles && !seen.has(key)) { seen.add(key); row.count += 1; }
      }
    }
    if (pool !== profiles) for (const profile of pool) {
      const seen = new Set();
      for (const value of valuesOf(profile)) {
        if (typeof value !== 'string' || !value.trim()) continue;
        const key = normalise(value.trim());
        if (!key || seen.has(key)) continue;
        seen.add(key);
        rowFor(key).count += 1;
      }
    }
    return [...rows.values()].map(row => ({
      value: [...row.spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
      count: row.count,
    }));
  };
  const familyKeys = new Set(profiles.map(f => normalise(familyLabel(f.family))).filter(Boolean));
  const familyRows = tallyMerged(pools.families, f => [familyLabel(f.family), familyLabel(f.subfamily)])
    .filter(row => familyKeys.has(normalise(row.value)));
  return {
    brands: tallyMerged(pools.brands, f => [f.brand]).sort((a, b) => a.value.localeCompare(b.value)),
    families: byCount(familyRows),
    concentrations: byCount(tally(pools.concentrations, f => [f.concentration])),
    seasons: byOrder(tally(pools.seasons, f => f.seasons || []), SEASON_ORDER),
    occasions: byCount(tally(pools.occasions, f => occasionsOf({ occasions: f.occasions || [] }))),
    weather: byOrder(tally(pools.weather, f => f.weather || []), WEATHER_ORDER),
    timeOfDay: byOrder(tally(pools.timeOfDay, f => f.timeOfDay || []), TIME_ORDER),
    vibes: byCount(tally(pools.vibes, f => f.vibes || [])),
    accords: byCount(tally(pools.accords, f => mainAccords(f).map(row => row.label))),
  };
}

const idMatches = (profile, ids) => {
  if (!ids) return false;
  const set = ids instanceof Set ? ids : new Set(ids);
  return set.has(profile.id) || (profile.aliases || []).some(alias => set.has(alias));
};


// Per-profile search data cached under a fingerprint of its inputs:
// rebuilding it per keystroke cost ~110-175ms with facets.
const profileCache = new WeakMap();
function profileData(profile) {
  const list = value => (Array.isArray(value) ? value : []);
  // JSON fingerprint: a comma join collided ["Vanilla,Musk"] with two notes.
  const key = JSON.stringify([profile.name, profile.brand, profile.id,
    profile.concentration, profile.family, profile.subfamily,
    profile.perfumer, profile.year,
    ...['vibes','seasons','occasions','weather','timeOfDay','topNotes',
      'middleNotes','baseNotes'].map(field => list(profile[field])),
    profile.notesAreFlat ? 1 : 0]);
  let hit = profileCache.get(profile);
  if (hit?.key === key) return hit;
  const main = mainAccords(profile);
  const abbrev = { 'Eau de Toilette': 'edt', 'Eau de Parfum': 'edp',
    'Eau de Cologne': 'edc', 'Extrait de Parfum': 'extrait' }[profile.concentration] || '';
  // Facet fields are searchable text too ("winter", "2015").
  const text = [profile.name, profile.brand, profile.id, profile.concentration, abbrev, profile.family,
    profile.subfamily, profile.perfumer, profile.year, ...list(profile.vibes),
    ...list(profile.seasons), ...occasionsOf(profile), ...list(profile.weather),
    ...list(profile.timeOfDay), ...notesOf(profile),
    ...main.map(row => row.label)].join(' ');
  const tokens = normalise(text).split(/\s+/).filter(Boolean);
  const normSet = values => new Set(list(values).map(normalise));
  const tokensOf = value => normalise(value).split(' ').filter(Boolean);
  hit = {
    key, main, tokens, compact: tokens.join(''),
    noteKeys: new Set(notesOf(profile).map(noteKey)),
    tierKeys: Object.fromEntries(noteTiers.map(([tier]) => [tier,
      new Set((profile.notesAreFlat ? [] : list(profile[tierField[tier]])).map(noteKey))])),
    brand: normalise(profile.brand),
    families: [normalise(familyLabel(profile.family)),
      normalise(familyLabel(profile.subfamily))],
    concentration: normalise(profile.concentration),
    seasons: normSet(profile.seasons),
    occasions: new Set(occasionsOf(profile).map(normalise)),
    weather: normSet(profile.weather),
    timeOfDay: normSet(profile.timeOfDay),
    vibes: normSet(profile.vibes),
    nameTokens: tokensOf(profile.name), brandTokens: tokensOf(profile.brand),
    noteTokens: new Set(notesOf(profile).flatMap(tokensOf)),
    accordTokens: new Set(main.flatMap(row => tokensOf(row.label))),
  };
  profileCache.set(profile, hit);
  return hit;
}
const preparedCache = new WeakMap();
function preparedFilters(f) {
  let hit = preparedCache.get(f);
  if (hit) return hit;
  hit = { queryWords: normalise(f.query).split(/\s+/).filter(Boolean),
    notes: f.notes.map(noteKey), excludeNotes: f.excludeNotes.map(noteKey),
    accords: new Set(f.accords), excludeAccords: new Set(f.excludeAccords) };
  for (const field of ['brands','families','concentrations','seasons',
    'occasions','weather','timeOfDay','vibes']) {
    hit[field] = new Set(f[field].map(normalise));
  }
  preparedCache.set(f, hit);
  return hit;
}
const anySelected = (values, selected) => !selected.size
  || [...selected].some(value => values.has(value));

function matchesNormalised(profile, f, context = {}) {
  return failedComponents(profile, f, context).size === 0;
}

// Which filter components a profile fails, by name. Search needs only
// "none", but facet counts need "nothing except this field", and
// re-running the whole match per facet field is nine searches.
function failedComponents(profile, f, context = {}) {
  const failed = new Set();
  if (!profile || typeof profile.id !== 'string') return new Set(['profile']);
  const data = profileData(profile);
  const wanted = preparedFilters(f);
  if (f.query && !matchesSearchWords(data.tokens, data.compact, wanted.queryWords)) {
    failed.add('query');
  }
  if (wanted.accords.size
    && !data.main.some(row => wanted.accords.has(row.accord))) failed.add('accords');
  if (data.main.some(row => wanted.excludeAccords.has(row.accord))) {
    failed.add('excludeAccords');
  }
  if (wanted.notes.length) {
    const inTier = f.noteTier ? data.tierKeys[f.noteTier] : data.noteKeys;
    const hit = f.noteMode === 'all'
      ? wanted.notes.every(key => inTier.has(key))
      : wanted.notes.some(key => inTier.has(key));
    if (!hit) failed.add('notes');
  }
  if (wanted.excludeNotes.some(key => data.noteKeys.has(key))) failed.add('excludeNotes');

  if (wanted.brands.size && !wanted.brands.has(data.brand)) failed.add('brands');
  if (wanted.families.size
    && !data.families.some(value => wanted.families.has(value))) failed.add('families');
  if (wanted.concentrations.size
    && !wanted.concentrations.has(data.concentration)) failed.add('concentrations');
  if (!anySelected(data.seasons, wanted.seasons)) failed.add('seasons');
  if (!anySelected(data.occasions, wanted.occasions)) failed.add('occasions');
  if (!anySelected(data.weather, wanted.weather)) failed.add('weather');
  if (!anySelected(data.timeOfDay, wanted.timeOfDay)) failed.add('timeOfDay');
  if (!anySelected(data.vibes, wanted.vibes)) failed.add('vibes');

  for (const [min, field] of [['minLongevity', 'longevity'], ['minSillage', 'sillage'],
    ['minIntensity', 'intensity']]) {
    if (f[min] && strengthRank(profile[field]) < strengthRank(f[min])) failed.add(min);
  }

  if (f.yearFrom || f.yearTo) {
    if (!Number.isInteger(profile.year)
      || (f.yearFrom && profile.year < f.yearFrom)
      || (f.yearTo && profile.year > f.yearTo)) failed.add('year');
  }

  const shelfIdsFor = { owned: 'ownedIds', 'not-owned': 'ownedIds',
    wishlist: 'wishlistIds', saved: 'saved' }[f.shelf];
  if (shelfIdsFor && idMatches(profile, context[shelfIdsFor]) === (f.shelf === 'not-owned')) failed.add('shelf');

  if (f.verdict) {
    const entry = [profile.id, ...(profile.aliases || [])]
      .map(id => context.verdicts?.[id]).find(validVerdictEntry);
    if ((f.verdict === 'any' && !entry)
      || (f.verdict === 'none' && entry)
      || (f.verdict !== 'any' && f.verdict !== 'none' && entry?.verdict !== f.verdict)) {
      failed.add('verdict');
    }
  }

  const inCategory = f.category === 'saved'
    ? idMatches(profile, context.saved)
    : (categories[f.category] || categories.all)(profile);
  if (!inCategory) failed.add('category');
  return failed;
}

const byName = (a, b) => String(a.name).localeCompare(String(b.name))
  || String(a.brand).localeCompare(String(b.brand)) || a.id.localeCompare(b.id);
// `popularity` is the source's popularity RANK (scento-map.mjs copies
// popularity_rank verbatim): 3 is near the top, 1196 near the bottom, and
// only 593 of 2,097 profiles carry one. Sorting it descending put the
// least popular ranked scent first under a "Most popular" label, so rank
// ascending and leave unranked profiles after every ranked one.
const popularityRank = profile => (Number.isFinite(profile.popularity) && profile.popularity > 0
  ? profile.popularity : Infinity);
const byPopularityRank = (a, b) => popularityRank(a) - popularityRank(b);

const curatedOrder = curated => {
  const order = Array.isArray(curated) ? curated : [];
  const rank = new Map(order.map((id, index) => [id, index]));
  return (a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length);
};

export function sortProfiles(profiles, sort = 'curated', curated = [], accords = []) {
  const rows = [...profiles];
  const byPopularity = (a, b) => byPopularityRank(a, b) || byName(a, b);
  if (sort === 'accord') {
    // With no accord selected the label must still mean accord strength:
    // rank by the dominant accord's share, not silently by popularity.
    const share = new Map(rows.map(profile => [profile, accords.length
      ? profileData(profile).main.filter(row => accords.includes(row.accord))
        .reduce((sum, row) => sum + row.share, 0)
      : Math.max(0, ...profileData(profile).main.map(row => row.share))]));
    rows.sort((a, b) => share.get(b) - share.get(a) || byPopularity(a, b));
  } else if (sort === 'longevity' || sort === 'sillage') {
    rows.sort((a, b) => strengthRank(b[sort]) - strengthRank(a[sort]) || byPopularity(a, b));
  } else {
    rows.sort({
      name: byName, popularity: byPopularity,
      brand: (a, b) => String(a.brand).localeCompare(String(b.brand)) || byName(a, b),
      // Non-numeric year is unknown, never NaN in the comparator.
      newest: (a, b) => (Number.isFinite(b.year) ? b.year : 0)
        - (Number.isFinite(a.year) ? a.year : 0) || byName(a, b),
      oldest: (a, b) => (Number.isFinite(a.year) ? a.year : Infinity)
        - (Number.isFinite(b.year) ? b.year : Infinity) || byName(a, b),
    }[sort] || curatedOrder(curated));
  }
  return rows;
}

// Query relevance for the default sort. Curated order alone buried the
// scent actually named: "herod" put three Burberry Hero flankers (a
// one-edit fuzzy match) above Parfums de Marly Herod, "green irish"
// left Green Irish Tweed below note matches, and "n°5" opened with
// Baccarat Rouge 540. Exact name and brand tokens outrank prefixes,
// which outrank main-accord tokens, which outrank note tokens, which
// outrank fuzzy/guidance matches ("spicy" once opened on vibe-only
// matches while 146 main-spicy scents sat below them);
// curated order only breaks ties. An explicitly chosen sort still wins.
function relevanceScore(profile, queryTokens, phrase) {
  const { nameTokens, brandTokens, noteTokens, accordTokens } = profileData(profile);
  let score = 0;
  const name = nameTokens.join(' ');
  // Joined spellings count too: "9pm" is the exact name 9 PM, not a
  // prefix of 9 PM Night Out.
  const compactQuery = queryTokens.join('');
  const compactName = nameTokens.join('');
  const brandName = `${brandTokens.join(' ')} ${name}`;
  // Exact brand-and-name is exact too: "dior sauvage" once tied with
  // Sauvage Elixir (both merely contained the phrase) and lost the
  // popularity tie-break, so the scent actually named ranked second
  // under its own flanker. Same for 64 other brand-and-name searches.
  if (name === phrase || compactName === compactQuery || brandName === phrase) score += 1000;
  else if (name.startsWith(`${phrase} `) || compactName.startsWith(compactQuery)
    || brandName.startsWith(`${phrase} `)) score += 500;
  else if (brandName.includes(phrase)) score += 300;
  for (const token of queryTokens) {
    if (nameTokens.includes(token)) score += 120;
    else if (token.length >= 3 && nameTokens.some(t => t.startsWith(token))) score += 70;
    else if (brandTokens.includes(token)) score += 60;
    else if (token.length >= 3 && brandTokens.some(t => t.startsWith(token))) score += 35;
    else {
      if (accordTokens.has(token)) score += 40;
      else if (noteTokens.has(token)) score += 15;
      else if (token.length >= 3 && [...noteTokens].some(t => t.startsWith(token))) score += 8;
      else score += 1;
    }
  }
  // Every query token in the name of a shorter name is the more
  // specific answer ("oud wood" is Oud Wood, not a 6-word flanker).
  if (queryTokens.every(token => nameTokens.includes(token))) {
    score += Math.max(0, 40 - nameTokens.length * 5);
  }
  return score;
}

export function searchCatalogue(catalogue = [], input = {}, context = {}) {
  if (!context || typeof context !== 'object') context = {};
  const filters = normaliseSearchFilters(input);
  const profiles = (Array.isArray(catalogue) ? catalogue : [])
    .filter(profile => matchesNormalised(profile, filters, context));
  const queryTokens = normalise(filters.query).split(' ').filter(Boolean);
  if (filters.sort === 'curated' && queryTokens.length) {
    const phrase = queryTokens.join(' ');
    const curated = curatedOrder(context.curated || []);
    const scores = new Map(profiles.map(profile =>
      [profile, relevanceScore(profile, queryTokens, phrase)]));
    return profiles.sort((a, b) => scores.get(b) - scores.get(a)
      || curated(a, b) || byPopularityRank(a, b) || byName(a, b));
  }
  return sortProfiles(profiles, filters.sort, context.curated || [], filters.accords);
}

export function matchExplanation(profile, input) {
  const f = normaliseSearchFilters(input);
  if (!profile || (!f.notes.length && !f.accords.length)) return '';
  const parts = mainAccords(profile).filter(row => f.accords.includes(row.accord))
    .map(row => `${row.label} ${accordShareLabel(row.share)} of computed accord profile`
      + (row.notes.length ? ` (${row.notes.slice(0, 3).join(', ')})` : ''));
  for (const note of f.notes) {
    const key = noteKey(note);
    const tiers = noteTiers.map(([tier]) => tier)
      .filter(tier => (Array.isArray(profile[tierField[tier]]) ? profile[tierField[tier]] : [])
        .some(n => noteKey(n) === key));
    if (!tiers.length) continue;
    if (profile.notesAreFlat) parts.push(`${note} listed (position not given)`);
    else {
      const tier = f.noteTier && tiers.includes(f.noteTier) ? f.noteTier : tiers[tiers.length - 1];
      parts.push(`${note} in the ${noteTiers.find(([t]) => t === tier)[1].toLowerCase()}`);
    }
  }
  return parts.join(' · ');
}

export function closestNoteMatches(pool = [], notes = [], { limit = 6, excludeIds = [], noteTier = '' } = {}) {
  const wanted = [...new Map(cleanList(notes).map(note => [noteKey(note), note]))]
    .filter(([key]) => key);
  if (!wanted.length || !Array.isArray(pool)) return [];
  const excluded = new Set(excludeIds);
  const results = [];
  for (const profile of pool) {
    if (!profile || typeof profile.id !== 'string' || excluded.has(profile.id)) continue;
    const depth = new Map();
    noteTiers.forEach(([tier], index) => {
      // A tier-restricted search must not be "rescued" by matches in
      // another tier (or by flat profiles, whose position is unknown).
      if (noteTier && (tier !== noteTier || profile.notesAreFlat)) return;
      for (const note of Array.isArray(profile[tierField[tier]]) ? profile[tierField[tier]] : []) {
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
    || byPopularityRank(a.profile, b.profile)
    || byName(a.profile, b.profile));
  return results.slice(0, Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 6);
}

