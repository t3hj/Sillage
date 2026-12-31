// Generated demo wardrobe: twelve bottles picked from the catalogue so
// first visits have something to explore. Own storage key, never synced
// or exported, and labelled as not your bottles wherever it appears.

export const demoWardrobeKey = 'sillage-demo-wardrobe-v1';
export const demoWardrobeSize = 12;
export const demoWardrobeLabel = 'Demo wardrobe — not your bottles';

const list = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item) : []);
const notesOfProfile = profile => [...list(profile.topNotes), ...list(profile.middleNotes), ...list(profile.baseNotes)];
// Coverage is counted the way the app displays it: Oriental profiles
// show as Amber and Date reads as Date Night, so a shelf holding both
// spellings has not covered two families or two occasions.
const familyOf = profile => (profile.family === 'Oriental' ? 'Amber' : profile.family);
const occasionsOf = profile => [...new Set(list(profile.occasions).map(o => (o === 'Date' ? 'Date Night' : o)))];

export const isDemoId = id => typeof id === 'string' && id.startsWith('demo-');
export const isDemoRecord = record => !!record && (record.demo === true || isDemoId(record.id));

function eligible(profile) {
  return !!profile
    && typeof profile.id === 'string' && profile.id.length > 0 && profile.id.length <= 100
    && typeof profile.name === 'string' && profile.name.trim().length > 0
    && typeof profile.brand === 'string' && profile.brand.trim().length > 0
    && typeof profile.concentration === 'string' && profile.concentration.trim().length > 0
    && typeof profile.family === 'string' && profile.family.trim().length > 0
    && notesOfProfile(profile).length > 0
    && list(profile.seasons).length > 0
    && list(profile.weather).length > 0
    && list(profile.occasions).length > 0;
}

// Greedy coverage pick: each next bottle is the one that adds the most new
// family, season, weather and occasion coverage, with a penalty for repeating
// a brand and a small bonus for a verified bottle photo. Ties break on the
// catalogue id, so the same catalogue always yields the same shelf, in any
// input order, and new catalogue entries join the pool with no manual step.
export function generateDemoProfiles(catalogue = [], { size = demoWardrobeSize, photoIds = new Set(), excludeIds = new Set() } = {}) {
  const wanted = Math.max(0, Math.min(24, Number.isInteger(size) ? size : demoWardrobeSize));
  const excluded = new Set(excludeIds);
  const pool = (Array.isArray(catalogue) ? catalogue : [])
    .filter(profile => eligible(profile) && !excluded.has(profile.id)
      && !list(profile.aliases).some(alias => excluded.has(alias)))
    .sort((a, b) => a.id.localeCompare(b.id));
  const chosen = [];
  const covered = { family: new Set(), seasons: new Set(), weather: new Set(), occasions: new Set(), timeOfDay: new Set(), subfamily: new Set(), notes: new Set() };
  const brands = new Map();
  const fresh = (values, seen, weight) => [...new Set(values)].filter(value => !seen.has(value)).length * weight;
  while (chosen.length < wanted) {
    let best = null, bestScore = -Infinity;
    for (const profile of pool) {
      if (chosen.includes(profile)) continue;
      const notes = notesOfProfile(profile);
      const score = fresh([familyOf(profile)], covered.family, 40)
        + fresh(list(profile.seasons), covered.seasons, 18)
        + fresh(list(profile.weather), covered.weather, 8)
        + fresh(occasionsOf(profile), covered.occasions, 6)
        + fresh(list(profile.timeOfDay), covered.timeOfDay, 3)
        + fresh(list([profile.subfamily]), covered.subfamily, 4)
        + Math.min(6, fresh(notes, covered.notes, 0.6))
        + (photoIds.has(profile.id) ? 6 : 0)
        + list(profile.seasons).length * 1.5
        + list(profile.weather).length
        + occasionsOf(profile).length * 0.8
        + Math.min(12, notes.length) * 0.3
        - (brands.get(profile.brand) || 0) * 25;
      if (score > bestScore) { best = profile; bestScore = score; }
    }
    if (!best) break;
    chosen.push(best);
    covered.family.add(familyOf(best));
    for (const field of ['seasons', 'weather', 'timeOfDay']) {
      for (const value of list(best[field])) covered[field].add(value);
    }
    for (const value of occasionsOf(best)) covered.occasions.add(value);
    if (best.subfamily) covered.subfamily.add(best.subfamily);
    for (const note of notesOfProfile(best)) covered.notes.add(note);
    brands.set(best.brand, (brands.get(best.brand) || 0) + 1);
  }
  return chosen;
}

export function demoRecordFor(profile) {
  return {
    id: 'demo-' + profile.id,
    name: profile.name,
    brand: profile.brand,
    concentration: profile.concentration,
    catalogueId: profile.id,
    productType: 'fragrance',
    variantStatus: 'confirmed',
    note: demoWardrobeLabel,
    demo: true,
  };
}

// Resolve stored catalogue ids back to records. Ids the catalogue no longer
// carries (or that are no longer complete enough for picks) simply drop out,
// so a catalogue refresh can never leave a broken demo bottle behind.
export function demoRecords(catalogue = [], catalogueIds = []) {
  const byId = new Map((Array.isArray(catalogue) ? catalogue : []).map(profile => [profile.id, profile]));
  const seen = new Set();
  return list(catalogueIds).flatMap(id => {
    const profile = byId.get(id);
    if (!profile || seen.has(id) || !eligible(profile)) return [];
    seen.add(id);
    return [demoRecordFor(profile)];
  });
}

export function normaliseDemoState(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.status === 'cleared') return { version: 1, status: 'cleared', catalogueIds: [] };
  if (value.status !== 'active') return null;
  const catalogueIds = [...new Set(list(value.catalogueIds).filter(id => id.length <= 120))].slice(0, 24);
  return catalogueIds.length ? { version: 1, status: 'active', catalogueIds } : null;
}

export function activateDemoState(catalogue = [], options = {}) {
  const catalogueIds = generateDemoProfiles(catalogue, options).map(profile => profile.id);
  return catalogueIds.length
    ? { version: 1, status: 'active', catalogueIds }
    : { version: 1, status: 'cleared', catalogueIds: [] };
}

export const clearedDemoState = () => ({ version: 1, status: 'cleared', catalogueIds: [] });

// Once a bottle becomes a real collection entry (added by hand, from Explore
// or through paste-a-list), its demo twin leaves the shelf. When the last one
// goes, the demo is cleared rather than re-offered.
export function pruneDemoState(state, realCatalogueIds = new Set()) {
  const current = normaliseDemoState(state);
  if (!current || current.status !== 'active') return current;
  const catalogueIds = current.catalogueIds.filter(id => !realCatalogueIds.has(id));
  return catalogueIds.length
    ? { version: 1, status: 'active', catalogueIds }
    : clearedDemoState();
}

// Defence in depth for sync and export payloads: even if a demo record ever
// found its way into collection changes or the journal, it is stripped before
// anything leaves the device.
export const withoutDemoRecords = records => (Array.isArray(records) ? records.filter(record => !isDemoRecord(record)) : []);

export function withoutDemoChanges(changes = {}) {
  const keepEntries = entries => Object.fromEntries(
    Object.entries(entries && typeof entries === 'object' ? entries : {})
      .filter(([id, record]) => !isDemoId(id) && !isDemoRecord(record)),
  );
  return {
    edits: keepEntries(changes.edits),
    bases: keepEntries(changes.bases),
    removed: list(changes.removed).filter(id => !isDemoId(id)),
    added: withoutDemoRecords(changes.added),
  };
}

export function withoutDemoJournal(journal) {
  if (!journal || typeof journal !== 'object') return journal;
  return {
    ...journal,
    ratings: Object.fromEntries(Object.entries(journal.ratings || {}).filter(([id]) => !isDemoId(id))),
    entries: (Array.isArray(journal.entries) ? journal.entries : []).filter(entry => !isDemoId(entry?.recordId)),
  };
}
