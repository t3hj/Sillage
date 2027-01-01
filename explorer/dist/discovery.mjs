// Discovery: notes explorer and taste profile, computed on device.
// No hand-maintained lists.
import { normalise, noteKey, matchesSearch, findProfile, familyLabel } from './engine.mjs';
import { isRealDateTime } from './journal.mjs';
import { isDemoId, isDemoRecord } from './demo-wardrobe.mjs';

const TIERS = [['top', 'topNotes', 1], ['middle', 'middleNotes', 2], ['base', 'baseNotes', 3]];
const text = value => (typeof value === 'string' ? value.trim() : '');
const list = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()) : []);
const byCountThenLabel = (a, b) => b.count - a.count || a.label.localeCompare(b.label);

// One pass building note -> profiles; spelling variants are one
// entry, labelled with its most common spelling.
let cachedIndex = null;
function noteIndex(catalogue) {
  // Identity plus length: the app merges details into the same array,
  // and a pushed profile must not stay invisible to the notes index.
  if (cachedIndex && cachedIndex.catalogue === catalogue
    && cachedIndex.length === catalogue.length) return cachedIndex.notes;
  const notes = new Map();
  const seenIds = new Set();
  for (const profile of Array.isArray(catalogue) ? catalogue : []) {
    if (!profile || typeof profile.id !== 'string' || seenIds.has(profile.id)) continue;
    seenIds.add(profile.id);
    const seenInProfile = new Set();
    for (const [tier, key] of TIERS) {
      const seenInTier = new Set();
      for (const raw of list(profile[key])) {
        const key = noteKey(raw);
        if (!key || seenInTier.has(key)) continue;
        seenInTier.add(key);
        let entry = notes.get(key);
        if (!entry) {
          entry = { key, spellings: new Map(), profiles: new Map(), tiers: { top: 0, middle: 0, base: 0, flat: 0 }, families: new Map() };
          notes.set(key, entry);
        }
        const spelling = raw.trim();
        entry.spellings.set(spelling, (entry.spellings.get(spelling) || 0) + 1);
        // Flat profiles store key notes in one tier field with no
        // position given; that slot is not a heart listing.
        if (profile.notesAreFlat) {
          if (!seenInProfile.has(key)) entry.tiers.flat += 1;
        } else entry.tiers[tier] += 1;
        if (!seenInProfile.has(key)) {
          seenInProfile.add(key);
          entry.profiles.set(profile.id, profile);
          const family = familyLabel(text(profile.family));
          if (family) entry.families.set(family, (entry.families.get(family) || 0) + 1);
        }
      }
    }
  }
  for (const entry of notes.values()) {
    entry.label = [...entry.spellings]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    entry.count = entry.profiles.size;
  }
  cachedIndex = { catalogue, length: Array.isArray(catalogue) ? catalogue.length : 0, notes };
  return notes;
}

const noteSummary = entry => ({
  note: entry.label,
  key: entry.key,
  count: entry.count,
  tiers: { ...entry.tiers },
  families: [...entry.families].map(([label, count]) => ({ label, count })).sort(byCountThenLabel).slice(0, 3),
});

// Every note in the catalogue with how many scents carry it, most common
// first. `query` narrows by the same fuzzy matching as catalogue search.
const limitCount=(limit,fallback)=>limit===Infinity?Infinity:Number.isFinite(limit)?Math.max(0,Math.trunc(limit)):fallback;

export function noteCatalogue(catalogue = [], { query = '', limit = Infinity } = {}) {
  const wanted = text(query);
  return [...noteIndex(catalogue).values()]
    // Synonyms search as their canonical note: muguet is counted
    // as Lily of the Valley, so it must find it too.
    .filter(entry => !wanted || matchesSearch(entry.label, wanted)
      || noteKey(wanted) === entry.key)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limitCount(limit, Infinity))
    .map(noteSummary);
}

// The scents containing one note, deepest tier first (flat profiles
// give no position and sort last), then brand and name.
export function scentsWithNote(catalogue = [], note = '', { limit = Infinity } = {}) {
  const entry = noteIndex(catalogue).get(noteKey(note));
  if (!entry) return [];
  const weight = { flat: 0, top: 1, middle: 2, base: 3 };
  return [...entry.profiles.values()]
    .map(profile => {
      const tiers = profile.notesAreFlat
        ? ['flat']
        : TIERS
            .filter(([, key]) => list(profile[key]).some(raw => noteKey(raw) === entry.key))
            .map(([tier]) => tier);
      const tier = tiers.reduce((deepest, t) => (weight[t] > weight[deepest] ? t : deepest), tiers[0]);
      return { profile, tier, tiers };
    })
    .sort((a, b) => weight[b.tier] - weight[a.tier]
      || text(a.profile.brand).localeCompare(text(b.profile.brand))
      || text(a.profile.name).localeCompare(text(b.profile.name))
      || a.profile.id.localeCompare(b.profile.id))
    .slice(0, limitCount(limit, Infinity));
}

// Distinctive partners for this note, from catalogue co-occurrence,
// never curated. Raw counts repeat base rates (Musk beside
// everything), so rank by lift over base rate, weighted by pairing
// count and shrunk for one-offs; counts shown stay true.
export function relatedNotes(catalogue = [], note = '', { limit = 8 } = {}) {
  const index = noteIndex(catalogue);
  const entry = index.get(noteKey(note));
  if (!entry) return [];
  const counts = new Map();
  for (const profile of entry.profiles.values()) {
    const seen = new Set();
    for (const [, key] of TIERS) {
      for (const raw of list(profile[key])) {
        const key = noteKey(raw);
        if (!key || key === entry.key || seen.has(key)) continue;
        seen.add(key);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  }
  const total = new Set((Array.isArray(catalogue) ? catalogue : [])
    .map(profile => profile?.id).filter(id => typeof id === 'string')).size || 1;
  const score = (key, count) => count * count / (count + 2)
    * Math.log((count / entry.count) / (index.get(key).count / total));
  return [...counts]
    .map(([key, count]) => ({ note: index.get(key).label, key, count, score: score(key, count) }))
    .sort((a, b) => b.score - a.score || b.count - a.count || a.note.localeCompare(b.note))
    .slice(0, limitCount(limit, 8))
    .map(({ note: label, key, count }) => ({ note: label, key, count }));
}

// Taste profile from shelf, journal and wishlist, on device only.
// Owned counts 3 adjusted by rating; wishlist 2 (3 at top priority,
// skipped when owned); each wear 1, capped at 8. Weight spreads over
// notes by depth, seasons evenly, family wholly. Demo never counts.
const WEAR_CAP = 8;
const round = value => Math.round(value * 1000) / 1000;

export function tasteProfile({ catalogue = [], collection = [], journal = null, wishlist = [], now = new Date() } = {}) {
  const profiles = Array.isArray(catalogue) ? catalogue : [];
  const ownedRecords = (Array.isArray(collection) ? collection : [])
    .filter(record => record && !isDemoRecord(record) && (!record.productType || record.productType === 'fragrance'));
  const ratings = journal?.ratings && typeof journal.ratings === 'object' && !Array.isArray(journal.ratings) ? journal.ratings : {};
  // Future-dated wears are not taste evidence yet (see insights.mjs).
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const entries = (Array.isArray(journal?.entries) ? journal.entries : [])
    .filter(entry => entry && !isDemoId(entry.recordId)
      && isRealDateTime(entry.when) && Date.parse(entry.when) < endOfToday);

  const weights = new Map(); // profile id -> {profile, weight, shelf}
  const addWeight = (profile, weight, shelf) => {
    if (!profile) return;
    const current = weights.get(profile.id) || { profile, weight: 0, shelf: false };
    current.weight += weight;
    current.shelf = current.shelf || shelf;
    weights.set(profile.id, current);
  };

  const ownedProfileIds = new Set();
  const recordProfile = new Map();
  const recordsByProfile = new Map();
  let unlinked = 0, rated = 0;
  for (const record of ownedRecords) {
    const profile = record.catalogueId ? findProfile(profiles, record.catalogueId) : null;
    if (!profile) { unlinked += 1; continue; }
    recordProfile.set(record.id, profile);
    if (!recordsByProfile.has(profile.id)) recordsByProfile.set(profile.id, { profile, records: [] });
    recordsByProfile.get(profile.id).records.push(record);
  }
  for (const { profile, records } of recordsByProfile.values()) {
    ownedProfileIds.add(profile.id);
    // A rating may sit on any bottle of the scent.
    const rating = [...records.map(record => ratings[record.id]),
      ratings[profile.id],
      ...(Array.isArray(profile.aliases) ? profile.aliases : []).map(id => ratings[id]),
      ...records.map(record => ratings[record.catalogueId])]
      .find(value => Number.isInteger(value) && value >= 1 && value <= 5) || 0;
    if (rating) rated += 1;
    const adjustment = { 5: 2, 4: 1, 3: 0, 2: -1, 1: -1.5 }[rating] || 0;
    addWeight(profile, Math.max(1, 3 + adjustment), true);
  }

  let wishlistCount = 0;
  const wishlistProfileIds = new Set();
  for (const item of Array.isArray(wishlist) ? wishlist : []) {
    if (!item || isDemoId(item.id) || !item.catalogueId) continue;
    const profile = findProfile(profiles, item.catalogueId);
    if (!profile || ownedProfileIds.has(profile.id) || wishlistProfileIds.has(profile.id)) continue;
    wishlistProfileIds.add(profile.id);
    wishlistCount += 1;
    addWeight(profile, text(item.priority).toLowerCase() === 'top' ? 3 : 2, true);
  }

  const wearsByProfile = new Map();
  for (const entry of entries) {
    const profile = recordProfile.get(entry.recordId)
      || (entry.catalogueId ? findProfile(profiles, entry.catalogueId) : null);
    if (profile) wearsByProfile.set(profile.id, (wearsByProfile.get(profile.id) || 0) + 1);
  }
  for (const [id, wears] of wearsByProfile) {
    addWeight(findProfile(profiles, id), Math.min(wears, WEAR_CAP), false);
  }

  const tally = () => new Map();
  const bump = (map, key, label, score) => {
    const current = map.get(key) || { label, score: 0, count: 0 };
    current.score += score;
    current.count += 1;
    map.set(key, current);
  };
  const noteScores = tally(), familyScores = tally(), seasonScores = tally();
  for (const { profile, weight } of weights.values()) {
    const tierWeights = new Map();
    for (const [, key, tierWeight] of TIERS) {
      for (const raw of list(profile[key])) {
        const key = noteKey(raw);
        if (!key) continue;
        const current = tierWeights.get(key);
        if (!current) tierWeights.set(key, { weight: tierWeight, label: raw.trim() });
        else current.weight = Math.max(current.weight, tierWeight);
      }
    }
    const noteTotal = [...tierWeights.values()].reduce((sum, n) => sum + n.weight, 0);
    for (const [key, { weight: tierWeight, label }] of tierWeights) {
      bump(noteScores, key, label, noteTotal ? weight * tierWeight / noteTotal : 0);
    }
    const family = familyLabel(text(profile.family));
    if (family) bump(familyScores, normalise(family), family, weight);
    const seasonLabel = value => ['Spring', 'Summer', 'Autumn', 'Winter']
      .find(season => normalise(season) === normalise(value)) || value.trim();
    const seasons = [...new Map(list(profile.seasons)
      .map(s => [normalise(s), seasonLabel(s)])).values()];
    for (const season of seasons) bump(seasonScores, normalise(season), season, weight / seasons.length);
  }

  const ranked = (map, limit) => {
    const total = [...map.values()].reduce((sum, row) => sum + row.score, 0);
    return [...map.entries()]
      .map(([key, row]) => ({ key, label: row.label, score: round(row.score), share: total ? round(row.score / total) : 0, count: row.count }))
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
      .slice(0, limit);
  };

  const shelf = [...weights.values()].filter(row => row.shelf).map(row => row.profile);
  const gaps = [];
  if (shelf.length >= 3 && profiles.length) {
    const catalogueFamilies = new Map(), catalogueSeasons = new Map();
    for (const profile of profiles) {
      const family = familyLabel(text(profile.family));
      if (family) catalogueFamilies.set(family, (catalogueFamilies.get(family) || 0) + 1);
      for (const key of new Set(list(profile.seasons).map(s => normalise(s)).filter(Boolean))) {
        const label = ['Spring', 'Summer', 'Autumn', 'Winter']
          .find(season => normalise(season) === key)
          || list(profile.seasons).find(s => normalise(s) === key).trim();
        catalogueSeasons.set(label, (catalogueSeasons.get(label) || 0) + 1);
      }
    }
    const shelfFamilies = new Set(shelf.map(p => familyLabel(text(p.family))).filter(Boolean));
    for (const [family, count] of [...catalogueFamilies].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
      if (gaps.filter(g => g.kind === 'family').length >= 3) break;
      if (count >= Math.max(10, profiles.length * 0.02) && !shelfFamilies.has(family)) {
        gaps.push({ kind: 'family', label: family, detail: `No ${family.toLowerCase()} scent on your shelf or wishlist yet`, catalogueCount: count });
      }
    }
    const seasonGaps = [...catalogueSeasons.keys()]
      .map(season => ({ season, covered: shelf.filter(p => list(p.seasons).some(s => normalise(s) === normalise(season))).length }))
      .filter(({ covered }) => covered / shelf.length < 1 / 3)
      .sort((a, b) => a.covered - b.covered || a.season.localeCompare(b.season))
      .slice(0, 2);
    for (const { season, covered } of seasonGaps) {
      gaps.push({
        kind: 'season', label: season,
        detail: covered === 0
          ? `Nothing on your shelf or wishlist is rated for ${season.toLowerCase()}`
          : `Only ${covered} of ${shelf.length} shelf or wishlist scents suit ${season.toLowerCase()}`,
        catalogueCount: catalogueSeasons.get(season),
      });
    }
  }

  return {
    hasData: weights.size > 0,
    counts: {
      owned: ownedRecords.length - unlinked, // bottles, not scents
      wishlist: wishlistCount,
      // Only wears that mapped to a profile shaped the taste.
      wears: [...wearsByProfile.values()].reduce((sum, count) => sum + count, 0),
      rated,
      profiles: weights.size,
      unlinked,
    },
    topNotes: ranked(noteScores, 8).map(({ key, label, score, share, count }) => ({ note: label, key, score, share, count })),
    topFamilies: ranked(familyScores, 5),
    topSeasons: ranked(seasonScores, Infinity),
    gaps,
  };
}
