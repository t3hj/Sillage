// Discovery: notes explorer and taste profile, computed on device from
// the catalogue and the wearer's records. No hand-maintained lists.
import { normalise, noteKey, matchesSearch, findProfile, familyLabel } from './engine.mjs';
import { isRealDateTime } from './journal.mjs';
import { isDemoId, isDemoRecord } from './demo-wardrobe.mjs';

const TIERS = [['top', 'topNotes', 1], ['middle', 'middleNotes', 2], ['base', 'baseNotes', 3]];
const text = value => (typeof value === 'string' ? value.trim() : '');
const list = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()) : []);
const byCountThenLabel = (a, b) => b.count - a.count || a.label.localeCompare(b.label);

// One pass over the catalogue building note -> profiles. Notes match case-
// and accent-insensitively (the same normalise() search and similarity use),
// so spelling variants of one note ("Woody Notes" / "Woody notes") are a
// single entry, labelled with its most common spelling in the catalogue.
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
    .filter(entry => !wanted || matchesSearch(entry.label, wanted))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limitCount(limit, Infinity))
    .map(noteSummary);
}

// The scents containing one note. `tier` is where the note sits most deeply
// in that scent's pyramid (base over heart over opening). Flat profiles
// give no position, so their tier is 'flat' and they sort last rather
// than borrowing the heart. Deepest first, then brand and name, so the
// order is stable whatever order the catalogue arrives in.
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

// Notes that most often appear alongside this one — the next step of a
// browse, worked out from co-occurrence in the catalogue, never curated.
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
  return [...counts]
    .map(([key, count]) => ({ note: index.get(key).label, key, count }))
    .sort((a, b) => b.count - a.count || a.note.localeCompare(b.note))
    .slice(0, limitCount(limit, 8));
}

// Taste profile: what your shelf, journal and wishlist say you reach for.
// Computed on device from records that already exist — nothing extra is
// stored, and the profile itself is never added to a backup or sync payload.
//
// Weighting, deliberately simple enough to explain in the UI:
//   - an owned bottle counts 3, adjusted by your rating (5 stars +2,
//     4 stars +1, 2 stars -1, 1 star -1.5, never below 1);
//   - a wishlist scent counts 2, or 3 at top priority (skipped when the
//     bottle is already owned — the owned weight already speaks for it);
//   - each logged wear counts 1 for that bottle, capped at 8 wears so one
//     daily driver cannot drown out the rest of the shelf.
// Each scent spreads its weight across its notes by pyramid depth (base
// notes most), across its seasons evenly, and wholly to its family, so a
// note-heavy profile does not outweigh a spare one. Demo wardrobe records,
// demo journal entries and demo ratings never count: the demo shelf is not
// your taste. Gaps are families and seasons your shelf (owned + wishlist)
// barely covers, judged against what the catalogue actually offers.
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
          ? `Nothing on your shelf is rated for ${season.toLowerCase()}`
          : `Only ${covered} of ${shelf.length} shelf scents suit ${season.toLowerCase()}`,
        catalogueCount: catalogueSeasons.get(season),
      });
    }
  }

  return {
    hasData: weights.size > 0,
    counts: {
      owned: ownedProfileIds.size,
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
