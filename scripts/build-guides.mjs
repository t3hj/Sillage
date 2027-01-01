// Static fragrance guides, counted from the catalogue.
//
// Sillage is a single-page app, so search engines and link previews only
// ever see one URL. These guides give the catalogue crawlable pages — one
// per well-covered note, brand, family, subfamily, accord, season,
// occasion, vibe and concentration — without inventing
// editorial copy: every figure on a page is counted from
// explorer/dist/catalogue-all.json at build time, and the methodology box
// on each page says so. Counts describe what the catalogue sources cover,
// never sales, popularity or quality, and season tags are labelled as
// wearing guidance (estimated where the source did not carry them).
//
// Pages are generated into explorer/dist/guides/ and tracked, like the
// catalogue files themselves, so the shipped site is exactly what the
// tests read. Re-run after a catalogue refresh: `npm run guides`.
// The guide test fails if the committed pages drift from this generator.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { accordForNote, accordLabels, accordMotifSvg, mainAccords } from "../explorer/dist/accords.mjs";
import { familyLabel, noteKey, tileFor, monogramFor } from "../explorer/dist/engine.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SITE = "https://t3hj.github.io/Sillage/";

// Minimum catalogue coverage for a guide. Below these counts a page would
// be a stub with breakdown tables too small to mean anything, so thinner
// notes and brands stay in the app's Explore view only. The family line
// sits at five so the whole family taxonomy is covered — Fresh, Chypre
// and Fougère are small but complete, with every listed scent named.
// At the current 2,097-fragrance catalogue these give 560 guides: 129
// notes, 94 brands (spelling variants such as Dolce & Gabbana /
// Dolce&Gabbana counted as one house), all 13 families (Oriental counted with Amber, as the app
// reads it), 10 subfamilies,
// 11 accords, the four seasons, 7 occasions, 10 vibes, 6 concentrations,
// 63 note pairings, 58 comparisons, 12 performance ratings (longevity,
// sillage and intensity), 5 wearing conditions, 8 seasonal family
// guides, 58 note-position guides, 30 family-for-occasion guides, 33
// family-vibe guides and 9 occasion-season guides, plus 19 hub pages.
// The note, brand and pairing lines sit where a page still names every
// listed scent (or a labelled sample) with breakdowns that mean
// something: an 18-scent note, a 5-scent house (the same line the
// family taxonomy already uses, with every listed scent named) and a
// 100-scent pairing all clear that bar, and the performance line at 15
// keeps every recorded rating level that discriminates, Light sillage
// included.
export const THRESHOLDS = {
  notes: 18,
  brands: 5,
  families: 5,
  subfamilies: 20,
  accords: 40,
  concentrations: 5,
  pairings: 100,
  vibes: 40,
  performance: 15,
  conditions: 40,
  seasonal: 50,
  positions: 40,
  familyVibes: 50,
  occasionSeasons: 50,
  familyOccasions: 50,
};
// An accord guide covers scents where that accord is a main accord in
// the app's sense: at least a fifth of the computed accord profile and
// backed by a listed note (mainAccords in accords.mjs).
export const ACCORD_MIN_SHARE = 0.2;
// Occasion tags are estimated wearing guidance and some are near-universal
// (Evening and Casual tag over 90% of the catalogue), which would make
// duplicate pages. Only occasions tagged on at most two-thirds of the
// catalogue — where the tag actually discriminates — get a guide.
export const OCCASION_MAX_SHARE = 2 / 3;
// Vibe tags follow the same rule as occasions: a tag covering most of
// the catalogue would duplicate it, and thinner tags stay in Explore.
export const VIBE_MAX_SHARE = 2 / 3;
// Longevity and sillage ratings are estimated for most profiles, so
// performance guides name the recorded rating and its estimated share
// rather than claiming measured wear. "Not rated" gets no guide, and a
// rating covering most of the catalogue would duplicate it.
export const PERFORMANCE_MAX_SHARE = 2 / 3;
export const PERFORMANCE_FIELDS = ["longevity", "sillage", "intensity"];
// Weather and time-of-day tags follow the occasion rule: estimated
// wearing guidance, published only where the tag discriminates. Cool
// and Mild weather and Morning, Day and Evening tag almost everything,
// so they get no guide; Hot, Rainy and Night do.
export const CONDITION_MAX_SHARE = 2 / 3;
// Seasonal family guides (woody for winter, citrus for winter) are only
// published where the season tag genuinely narrows the family: at least
// a fifth and at most three-quarters of the family's scents carry it.
// Above that band the page would duplicate the family guide (almost
// every citrus scent is tagged for summer); below it the set is a
// leftover rather than a seasonal reading of the family.
export const SEASONAL_MIN_SHARE = 0.2;
export const SEASONAL_MAX_SHARE = 0.75;
// Note-position guides (patchouli in the base, vanilla in the heart) are only
// published where the tier genuinely narrows the note guide: at least 50
// fragrances list the note in that tier, and that tier holds at most
// four-fifths of the note's scents, so at least a fifth of the note guide
// sits outside the page rather than the page duplicating it.
export const POSITION_MAX_SHARE = 0.8;
// Family-for-occasion guides (woody for work, aromatic for the gym) follow
// the seasonal rule: at least 50 fragrances in the overlap and the occasion
// tag covering between a fifth and three-quarters of the family, using only
// the occasion tags that already discriminate enough for their own guide.
export const FAMILY_OCCASION_MIN_SHARE = 0.2;
export const FAMILY_OCCASION_MAX_SHARE = 0.75;
// Family-vibe guides (sweet floral, fresh citrus) and occasion-season
// guides (work in winter, formal in summer) follow the same overlap
// rule, read against the family and the occasion respectively, and only
// use vibe and occasion tags that already discriminate enough for their
// own guide. Near-universal season tags still narrow an occasion set
// where the share lands in the band; where almost every work scent is
// tagged for summer there is no page, because it would duplicate the
// occasion guide.
export const FAMILY_VIBE_MIN_SHARE = 0.2;
export const FAMILY_VIBE_MAX_SHARE = 0.75;
export const OCCASION_SEASON_MIN_SHARE = 0.2;
export const OCCASION_SEASON_MAX_SHARE = 0.75;
export const NOTE_TIERS = [
  ["top", "topNotes"],
  ["heart", "middleNotes"],
  ["base", "baseNotes"],
];
// Side-by-side comparisons, chosen where readers actually weigh the two
// against each other. Every figure is counted from the catalogue; the
// pages compare composition, never smell-alike or substitute claims.
export const COMPARISONS = [
  ["concentrations", "Eau de Parfum", "Eau de Toilette"],
  ["concentrations", "Extrait de Parfum", "Eau de Parfum"],
  ["concentrations", "Eau de Toilette", "Eau de Cologne"],
  // Every season pairing, so no season comparison is missing.
  ["seasons", "Spring", "Summer"],
  ["seasons", "Spring", "Autumn"],
  ["seasons", "Spring", "Winter"],
  ["seasons", "Summer", "Autumn"],
  ["seasons", "Summer", "Winter"],
  ["seasons", "Autumn", "Winter"],
  ["concentrations", "Parfum", "Eau de Parfum"],
  ["families", "Floral", "Woody"],
  ["families", "Citrus", "Gourmand"],
  ["families", "Woody", "Citrus"],
  ["families", "Floral", "Gourmand"],
  ["occasions", "Work", "Night Out"],
  ["occasions", "Gym", "Formal"],
  ["vibes", "Fresh", "Sweet"],
  ["vibes", "Dark", "Playful"],
  ["families", "Woody", "Gourmand"],
  ["families", "Aromatic", "Citrus"],
  ["families", "Fruity", "Floral"],
  ["vibes", "Citrus", "Woody"],
  ["vibes", "Spicy", "Fresh"],
  ["vibes", "Sweet", "Dark"],
  ["vibes", "Elegant", "Playful"],
  ["occasions", "Work", "Gym"],
  ["occasions", "Formal", "Night Out"],
  ["occasions", "Home", "Night Out"],
  ["concentrations", "Elixir", "Eau de Parfum"],
  // Accord, condition, performance, note and subfamily pairings, read the
  // same counted way. Side labels carry the kind where the bare name would
  // collide with a family or vibe comparison slug.
  ["accords", "Woody", "Citrus"],
  ["accords", "Floral", "Sweet & gourmand"],
  ["conditions", "Hot weather", "Cold weather"],
  ["conditions", "Rainy weather", "Hot weather"],
  ["conditions", "Warm weather", "Cold weather"],
  ["performance", "Strong longevity", "Moderate longevity"],
  ["performance", "Strong sillage", "Moderate sillage"],
  ["performance", "Very Strong longevity", "Strong longevity"],
  ["notes", "Bergamot", "Lemon"],
  ["notes", "Rose", "Jasmine"],
  ["notes", "Vanilla", "Tonka Bean"],
  ["notes", "Oud", "Sandalwood"],
  ["subfamilies", "Floral", "Woody"],
  ["occasions", "Work", "Formal"],
  ["occasions", "Gym", "Outdoor"],
  ["vibes", "Dark", "Fresh"],
  ["vibes", "Sweet", "Spicy"],
  ["families", "Aromatic", "Woody"],
  ["families", "Amber", "Woody"],
  ["vibes", "Clean", "Fresh"],
  ["vibes", "Dark", "Elegant"],
  ["occasions", "University", "Work"],
  ["occasions", "Home", "Work"],
  ["notes", "Musk", "Amber"],
  ["notes", "Cedarwood", "Sandalwood"],
  ["accords", "Floral", "Woody"],
  ["conditions", "Night", "Hot weather"],
  ["performance", "Strong sillage", "Light sillage"],
  ["performance", "Strong intensity", "Moderate intensity"],
];
export const SEASONS = ["Spring", "Summer", "Autumn", "Winter"];
// Fragrances listed per guide. Larger sets show an evenly spaced A–Z
// sample (labelled as such) so no page ships hundreds of rows; the full
// set is one search away in the app.
export const SAMPLE_LIMIT = 72;

const KIND_LABEL = {
  notes: "Notes",
  brands: "Brands",
  families: "Families",
  subfamilies: "Subfamilies",
  accords: "Accords",
  seasons: "Seasons",
  occasions: "Occasions",
  vibes: "Vibes",
  concentrations: "Concentrations",
  pairings: "Note pairings",
  comparisons: "Comparisons",
  performance: "Performance",
  conditions: "Conditions",
  seasonal: "Seasonal",
  positions: "Note positions",
  "family-occasions": "Family occasions",
  "family-vibes": "Family vibes",
  "occasion-seasons": "Occasion seasons",
};
const KIND_SINGULAR = {
  notes: "note",
  brands: "brand",
  families: "family",
  subfamilies: "subfamily",
  accords: "accord",
  seasons: "season",
  occasions: "occasion",
  vibes: "vibe",
  concentrations: "concentration",
  pairings: "pairing",
  comparisons: "comparison",
  performance: "performance",
  conditions: "condition",
  seasonal: "seasonal",
  positions: "note position",
  "family-occasions": "family occasion",
  "family-vibes": "family vibe",
  "occasion-seasons": "occasion season",
};

export function slugify(value) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
const fmt = (value) => value.toLocaleString("en-GB");
const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const pctText = (part, whole) => `${pct(part, whole).toFixed(1).replace(/\.0$/, "")}%`;
// "a outdoor" and "(1 scents)" shipped on real pages: the article and
// the plural follow the counted word, not a fixed template.
const articleFor = (word) => (/^[aeiou]/i.test(word) ? "an" : "a");
const scents = (n) => `${fmt(n)} ${n === 1 ? "scent" : "scents"}`;
// A tied top row is not "most often" anything — three brand pages
// crowned one of five families holding a single scent each.
const familyLead = (families) => {
  const top = families[0];
  const tied = families.filter((row) => row.count === top.count);
  if (tied.length === 1) return `most often ${top.name} (${scents(top.count)})`;
  if (tied.length === families.length)
    return `no family ahead of the others (${scents(top.count)} each)`;
  const names = tied.map((row) => row.name);
  const list = names.length > 2
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : names.join(" and ");
  return `with ${list} joint most common (${scents(top.count)} each)`;
};
// The same tie rule for every other crowned row in a lead: 99 guide
// sets tie on their most common note, 44 on their top brand and 29 on
// their largest family, and alphabetical order is not a winner.
const tiedTop = (rows) => rows.filter((row) => row.count === rows[0].count);
const nameList = (rows) => {
  const names = rows.map((row) => row.name);
  return names.length > 2
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : names.join(" and ");
};
const largestFamilyClause = (families) => {
  const tied = tiedTop(families);
  return tied.length === 1
    ? `${tied[0].name} is the largest family (${scents(tied[0].count)})`
    : `${nameList(tied)} are joint largest families (${scents(tied[0].count)} each)`;
};
const mostCommonNoteClause = (notes, count = (n) => fmt(n)) => {
  const tied = tiedTop(notes);
  return tied.length === 1
    ? `${tied[0].name} is the most common note (${count(tied[0].count)})`
    : `${nameList(tied)} are joint most common notes (${count(tied[0].count)} each)`;
};
const topBrandClause = (brands) => {
  const tied = tiedTop(brands);
  return tied.length === 1
    ? `${tied[0].name} contributes the most listed scents (${fmt(tied[0].count)})`
    : `${nameList(tied)} jointly contribute the most listed scents (${fmt(tied[0].count)} each)`;
};
const ordinal = (n) => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
  return `${fmt(n)}${suffix}`;
};
// One canonical label per note in the app taxonomy: Cedar and
// Cedarwood (Ambrox/Ambroxan, Litchi/Lychee, Tiare/Tiaré) are one
// note, so guides must not split them into rival pages with rival
// counts while the app merges them.
let canonicalNotes = new Map();
let noteAliasSpellings = new Map();
function setCanonicalNotes(fragrances) {
  const spellings = new Map();
  for (const entry of fragrances) {
    for (const tier of ["topNotes", "middleNotes", "baseNotes"]) {
      for (const raw of entry[tier] || []) {
        const key = noteKey(raw);
        if (!key) continue;
        if (!spellings.has(key)) spellings.set(key, new Map());
        const forms = spellings.get(key);
        const label = String(raw).trim();
        forms.set(label, (forms.get(label) || 0) + 1);
      }
    }
  }
  canonicalNotes = new Map(
    [...spellings].map(([key, forms]) => [
      key,
      [...forms].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en-GB"))[0][0],
    ]),
  );
  noteAliasSpellings = new Map(
    [...spellings].map(([key, forms]) => [
      key,
      [...forms.keys()].filter((label) => label !== canonicalNotes.get(key)),
    ]),
  );
}
const canonicalNote = (raw) => canonicalNotes.get(noteKey(raw)) || String(raw).trim();
const notesOf = (entry) => {
  const seen = new Map();
  for (const tier of ["topNotes", "middleNotes", "baseNotes"]) {
    for (const raw of entry[tier] || []) {
      const key = noteKey(raw);
      if (key && !seen.has(key)) seen.set(key, canonicalNote(raw));
    }
  }
  return [...seen.values()];
};
// Flat profiles list key notes with no position given and store them
// in one tier field. That storage slot is not a pyramid position, so
// no tier claim, position guide or sample label may count them there:
// 191 such profiles once made Bergamot a "heart note" 31 times over
// on the strength of 9 positioned listings.
const tierHasNote = (entry, field, name) =>
  !entry.notesAreFlat &&
  (entry[field] || []).some((raw) => noteKey(raw) === noteKey(name));
// Prominent accord labels per entry, computed once: every guide page
// asks for them, and recomputing the profile per page dominated the
// build as the guide count grew. This is the app's own mainAccords —
// a fifth or more of the profile, backed by a listed note — so a
// guide's headline count is the count its app filter returns. Family
// and vibe weight alone once promoted profiles here that the app
// filter then refused to show.
const accordCache = new WeakMap();
const prominentAccords = (entry) => {
  if (!accordCache.has(entry)) {
    accordCache.set(entry, mainAccords(entry).map((bar) => bar.label));
  }
  return accordCache.get(entry);
};
const byCountThenName = (a, b) => b.count - a.count || a.name.localeCompare(b.name, "en-GB");

function countBy(entries, valuesOf) {
  const counts = new Map();
  for (const entry of entries) {
    for (const value of new Set(valuesOf(entry))) {
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    }
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort(byCountThenName);
}

const distinct = (entries, valuesOf) => new Set(entries.flatMap(valuesOf)).size;

// The app reads "Date" as "Date Night" (occasionsOf in engine.mjs):
// sources split one occasion across two spellings, and counting them
// apart gave guides an also-tagged table with both rows and a
// comparison page weighing the tag against itself. Guides count the
// merged occasion, once per scent.
const occasionsOfEntry = (entry) => [
  ...new Set((entry.occasions || []).map((o) => (o === "Date" ? "Date Night" : o))),
];

// The app reads "Oriental" as "Amber" (familyLabel in engine.mjs):
// sources split one family across two names, and counting them apart
// gave guides rival Amber and Oriental pages (80 and 154) while the
// app's Amber filter returns the merged set. Guides count the merged
// family and subfamily, once per scent, as the app displays them.
const familyOf = (entry) => familyLabel(entry.family);
const subfamilyOf = (entry) => familyLabel(entry.subfamily);

// Group the catalogue into guide subjects. Rank is competition ranking
// (1 + how many subjects are strictly larger), so tied counts share a rank
// and "the 3rd most common note" stays true.
export function collectGuides(fragrances) {
  setCanonicalNotes(fragrances);
  const group = (valuesOf, minimum, { mergeSlugAliases = false } = {}) => {
    const buckets = new Map();
    for (const entry of fragrances) {
      for (const value of new Set(valuesOf(entry))) {
        if (!value) continue;
        // Brand sources disagree on spacing ("Dolce & Gabbana" /
        // "Dolce&Gabbana"); those are one house, so brand buckets merge
        // spellings that slugify alike and keep the variants as aliases.
        const key = mergeSlugAliases ? slugify(value) : value;
        if (!buckets.has(key)) buckets.set(key, { entries: [], spellings: new Map() });
        const bucket = buckets.get(key);
        bucket.entries.push(entry);
        bucket.spellings.set(value, (bucket.spellings.get(value) || 0) + 1);
      }
    }
    const subjects = [...buckets.values()]
      .map(({ entries, spellings }) => {
        const ranked = [...spellings].sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en-GB"),
        );
        const name = ranked[0][0];
        return {
          name,
          aliases: ranked.slice(1).map(([spelling]) => spelling),
          slug: slugify(name),
          entries,
          count: entries.length,
        };
      })
      .filter((subject) => subject.count >= minimum)
      .sort(byCountThenName);
    const seenSlugs = new Map();
    for (const subject of subjects) {
      if (!subject.slug) throw new Error(`Guide subject "${subject.name}" has no usable slug`);
      if (seenSlugs.has(subject.slug)) {
        throw new Error(
          `Guide slug "${subject.slug}" collides: "${seenSlugs.get(subject.slug)}" and "${subject.name}"`,
        );
      }
      seenSlugs.set(subject.slug, subject.name);
      subject.rank = 1 + subjects.filter((other) => other.count > subject.count).length;
    }
    return subjects;
  };
  const seasons = group((entry) => entry.seasons || [], 1)
    .filter((subject) => SEASONS.includes(subject.name))
    .sort((a, b) => SEASONS.indexOf(a.name) - SEASONS.indexOf(b.name));
  const occasions = group(occasionsOfEntry, 1).filter(
    (subject) => subject.count <= fragrances.length * OCCASION_MAX_SHARE,
  );
  for (const subject of occasions) {
    subject.rank = 1 + occasions.filter((other) => other.count > subject.count).length;
  }
  const vibes = group((entry) => entry.vibes || [], THRESHOLDS.vibes).filter(
    (subject) => subject.count <= fragrances.length * VIBE_MAX_SHARE,
  );
  for (const subject of vibes) {
    subject.rank = 1 + vibes.filter((other) => other.count > subject.count).length;
  }
  const pairBuckets = new Map();
  for (const entry of fragrances) {
    const notes = [...notesOf(entry)].sort((a, b) => a.localeCompare(b, "en-GB"));
    for (let i = 0; i < notes.length; i += 1) {
      for (let j = i + 1; j < notes.length; j += 1) {
        const key = `${notes[i]}\u0000${notes[j]}`;
        if (!pairBuckets.has(key))
          pairBuckets.set(key, { pair: [notes[i], notes[j]], entries: [] });
        pairBuckets.get(key).entries.push(entry);
      }
    }
  }
  const pairings = [...pairBuckets.values()]
    .filter((bucket) => bucket.entries.length >= THRESHOLDS.pairings)
    .map((bucket) => ({
      name: `${bucket.pair[0]} & ${bucket.pair[1]}`,
      pair: bucket.pair,
      slug: `${slugify(bucket.pair[0])}-and-${slugify(bucket.pair[1])}`,
      entries: bucket.entries,
      count: bucket.entries.length,
    }))
    .sort(byCountThenName);
  for (const subject of pairings) {
    subject.rank = 1 + pairings.filter((other) => other.count > subject.count).length;
  }
  const sideEntries = (kind, name) =>
    fragrances.filter((entry) =>
      kind === "concentrations"
        ? entry.concentration === name
        : kind === "seasons"
          ? (entry.seasons || []).includes(name)
          : kind === "families"
            ? familyOf(entry) === name
            : kind === "vibes"
              ? (entry.vibes || []).includes(name)
              : kind === "accords"
                ? prominentAccords(entry).includes(name)
                : kind === "conditions"
                  ? name.endsWith(" weather")
                    ? (entry.weather || []).includes(name.slice(0, -" weather".length))
                    : (entry.timeOfDay || []).includes(name)
                  : kind === "performance"
                    ? PERFORMANCE_FIELDS.some((field) => `${entry[field]} ${field}` === name)
                    : kind === "notes"
                      ? notesOf(entry).includes(name)
                      : kind === "subfamilies"
                        ? subfamilyOf(entry) === name
                        : occasionsOfEntry(entry).includes(name),
    );
  // Family and vibe sides carry their kind: "Citrus vs Woody" the
  // vibes (910/846) and "Woody vs Citrus" the families (281/451) were
  // indistinguishable by title. Slugs keep their published form.
  const sideLabel = (kind, name) =>
    kind === "accords"
      ? `${name} accord`
      : kind === "subfamilies"
        ? `${name} subfamily`
        : kind === "families"
          ? `${name} family`
          : kind === "vibes"
            ? `${name} vibe`
            : name;
  const comparisons = COMPARISONS.map(([kind, a, b]) => {
    const sides = [a, b].map((name) => ({
      kind,
      name,
      label: sideLabel(kind, name),
      entries: sideEntries(kind, name),
    }));
    const union = [
      ...new Map(sides.flatMap((side) => side.entries).map((entry) => [entry.id, entry])).values(),
    ];
    return {
      name: `${sides[0].label} vs ${sides[1].label}`,
      slug: `${slugify(kind === "accords" || kind === "subfamilies" ? sides[0].label : a)}-vs-${slugify(kind === "accords" || kind === "subfamilies" ? sides[1].label : b)}`,
      sides,
      entries: union,
      count: union.length,
    };
  }).sort(byCountThenName);
  for (const subject of comparisons) {
    subject.rank = 1 + comparisons.filter((other) => other.count > subject.count).length;
  }
  const performance = PERFORMANCE_FIELDS.flatMap((field) =>
    group((entry) => [entry[field]], THRESHOLDS.performance)
      .filter(
        (subject) =>
          subject.name !== "Not rated" &&
          subject.count <= fragrances.length * PERFORMANCE_MAX_SHARE,
      )
      .map((subject) => ({
        ...subject,
        level: subject.name,
        field,
        name: `${subject.name} ${field}`,
        slug: slugify(`${subject.name} ${field}`),
      })),
  ).sort(byCountThenName);
  for (const subject of performance) {
    subject.rank = 1 + performance.filter((other) => other.count > subject.count).length;
  }
  const conditions = [
    ...group((entry) => entry.weather || [], THRESHOLDS.conditions).map((subject) => ({
      ...subject,
      field: "weather",
      tag: subject.name,
      name: `${subject.name} weather`,
      slug: slugify(`${subject.name} weather`),
    })),
    ...group((entry) => entry.timeOfDay || [], THRESHOLDS.conditions).map((subject) => ({
      ...subject,
      field: "timeOfDay",
      tag: subject.name,
    })),
  ]
    .filter((subject) => subject.count <= fragrances.length * CONDITION_MAX_SHARE)
    .sort(byCountThenName);
  for (const subject of conditions) {
    subject.rank = 1 + conditions.filter((other) => other.count > subject.count).length;
  }
  const families = group((entry) => [familyOf(entry)], THRESHOLDS.families);
  const seasonal = families
    .flatMap((family) =>
      SEASONS.map((season) => {
        const entries = family.entries.filter((entry) => (entry.seasons || []).includes(season));
        return {
          name: `${family.name} for ${season}`,
          family: family.name,
          season,
          familyCount: family.count,
          seasonCount: seasons.find((subject) => subject.name === season)?.count || 0,
          slug: `${slugify(family.name)}-for-${slugify(season)}`,
          entries,
          count: entries.length,
        };
      }),
    )
    .filter(
      (subject) =>
        subject.count >= THRESHOLDS.seasonal &&
        subject.count / subject.familyCount >= SEASONAL_MIN_SHARE &&
        subject.count / subject.familyCount <= SEASONAL_MAX_SHARE,
    )
    .sort(byCountThenName);
  for (const subject of seasonal) {
    subject.rank = 1 + seasonal.filter((other) => other.count > subject.count).length;
  }
  const familyOccasions = families
    .flatMap((family) =>
      occasions.map((occasion) => {
        const entries = family.entries.filter((entry) =>
          occasionsOfEntry(entry).includes(occasion.name),
        );
        return {
          name: `${family.name} for ${occasion.name}`,
          family: family.name,
          occasion: occasion.name,
          familyCount: family.count,
          occasionCount: occasion.count,
          slug: `${slugify(family.name)}-for-${slugify(occasion.name)}`,
          entries,
          count: entries.length,
        };
      }),
    )
    .filter(
      (subject) =>
        subject.count >= THRESHOLDS.familyOccasions &&
        subject.count / subject.familyCount >= FAMILY_OCCASION_MIN_SHARE &&
        subject.count / subject.familyCount <= FAMILY_OCCASION_MAX_SHARE,
    )
    .sort(byCountThenName);
  for (const subject of familyOccasions) {
    subject.rank = 1 + familyOccasions.filter((other) => other.count > subject.count).length;
  }
  const familyVibes = families
    .flatMap((family) =>
      vibes.map((vibe) => {
        const entries = family.entries.filter((entry) => (entry.vibes || []).includes(vibe.name));
        return {
          name: `${vibe.name} ${family.name}`,
          family: family.name,
          vibe: vibe.name,
          familyCount: family.count,
          vibeCount: vibe.count,
          slug: `${slugify(vibe.name)}-${slugify(family.name)}`,
          entries,
          count: entries.length,
        };
      }),
    )
    .filter(
      (subject) =>
        subject.count >= THRESHOLDS.familyVibes &&
        subject.count / subject.familyCount >= FAMILY_VIBE_MIN_SHARE &&
        subject.count / subject.familyCount <= FAMILY_VIBE_MAX_SHARE,
    )
    .sort(byCountThenName);
  for (const subject of familyVibes) {
    subject.rank = 1 + familyVibes.filter((other) => other.count > subject.count).length;
  }
  const occasionSeasons = occasions
    .flatMap((occasion) =>
      SEASONS.map((season) => {
        const entries = occasion.entries.filter((entry) => (entry.seasons || []).includes(season));
        return {
          name: `${occasion.name} in ${season}`,
          occasion: occasion.name,
          season,
          occasionCount: occasion.count,
          seasonCount: seasons.find((subject) => subject.name === season)?.count || 0,
          slug: `${slugify(occasion.name)}-in-${slugify(season)}`,
          entries,
          count: entries.length,
        };
      }),
    )
    .filter(
      (subject) =>
        subject.count >= THRESHOLDS.occasionSeasons &&
        subject.count / subject.occasionCount >= OCCASION_SEASON_MIN_SHARE &&
        subject.count / subject.occasionCount <= OCCASION_SEASON_MAX_SHARE,
    )
    .sort(byCountThenName);
  for (const subject of occasionSeasons) {
    subject.rank = 1 + occasionSeasons.filter((other) => other.count > subject.count).length;
  }
  const notes = group(notesOf, THRESHOLDS.notes);
  const positions = notes
    .flatMap((note) =>
      NOTE_TIERS.map(([tier, field]) => {
        const entries = note.entries.filter((entry) => tierHasNote(entry, field, note.name));
        return {
          name: `${note.name} ${tier} note`,
          note: note.name,
          tier,
          noteCount: note.count,
          slug: `${slugify(note.name)}-${tier}-note`,
          entries,
          count: entries.length,
        };
      }),
    )
    .filter(
      (subject) =>
        subject.count >= THRESHOLDS.positions &&
        subject.count / subject.noteCount <= POSITION_MAX_SHARE,
    )
    .sort(byCountThenName);
  for (const subject of positions) {
    subject.rank = 1 + positions.filter((other) => other.count > subject.count).length;
  }
  return {
    notes,
    brands: group((entry) => [entry.brand], THRESHOLDS.brands, { mergeSlugAliases: true }),
    families,
    // Subfamily is the secondary character recorded alongside the primary
    // family, and the two cross-cut: most Floral-subfamily scents sit in
    // other families. Only the recurring values clear the line; the long
    // tail of one-off descriptions stays in Explore.
    subfamilies: group((entry) => [subfamilyOf(entry)], THRESHOLDS.subfamilies),
    accords: group(prominentAccords, THRESHOLDS.accords),
    seasons,
    occasions,
    vibes,
    concentrations: group((entry) => [entry.concentration], THRESHOLDS.concentrations),
    pairings,
    comparisons,
    performance,
    conditions,
    seasonal,
    positions,
    "family-occasions": familyOccasions,
    "family-vibes": familyVibes,
    "occasion-seasons": occasionSeasons,
  };
}

// A–Z by brand, then name; evenly spaced picks across that order so a
// sample covers the whole alphabet instead of only the first brands.
export function sampleEntries(entries, limit = SAMPLE_LIMIT) {
  const sorted = [...entries].sort(
    (a, b) =>
      a.brand.localeCompare(b.brand, "en-GB") ||
      a.name.localeCompare(b.name, "en-GB") ||
      String(a.concentration || "").localeCompare(String(b.concentration || ""), "en-GB"),
  );
  if (sorted.length <= limit) return sorted;
  const picked = [];
  const used = new Set();
  for (let i = 0; i < limit; i += 1) {
    const index = Math.round((i * (sorted.length - 1)) / (limit - 1));
    if (!used.has(index)) {
      used.add(index);
      picked.push(sorted[index]);
    }
  }
  return picked;
}

const guidePath = (kind, slug) => `guides/${kind}/${slug}.html`;
const hubPath = (kind) => (kind ? `guides/${kind}/index.html` : "guides/index.html");
const canonicalOf = (path) => SITE + path.replace(/index\.html$/, "");

// Relative link between two shipped paths, so pages work from any mount
// point (GitHub Pages project path, local server, file preview).
function href(fromPath, toPath) {
  const fromDir = fromPath.split("/").slice(0, -1);
  const toParts = toPath.split("/");
  let shared = 0;
  while (
    shared < fromDir.length &&
    shared < toParts.length - 1 &&
    fromDir[shared] === toParts[shared]
  )
    shared += 1;
  const ups = fromDir.length - shared;
  const rest = toParts
    .slice(shared)
    .join("/")
    .replace(/index\.html$/, "");
  return "../".repeat(ups) + rest || "./";
}

const CSS = `:root{color-scheme:dark;--bg:#0a0f0c;--paper:#121a15;--ink:#f3ecd9;--muted:#b3bda6;--line:#2c3a30;--gold:#d9b45c;--forest:#1d5c3d}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 95% 0,#1d5c3d22,transparent 42rem),var(--bg);color:var(--ink);font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:#d8e2c4;text-underline-offset:3px}a:hover{color:var(--gold)}a:focus-visible{outline:2px solid var(--gold);outline-offset:3px}
.wrap{max-width:960px;margin:auto;padding:28px 20px 56px}
.brand{font:26px Georgia,"Times New Roman",serif;color:var(--ink);text-decoration:none}.brand small{display:block;font:8px/1.6 -apple-system,sans-serif;letter-spacing:2px;color:var(--muted)}
.crumbs{font-size:12px;color:var(--muted);margin:22px 0 8px}.crumbs a{color:var(--muted)}
.eyebrow{font-size:10px;font-weight:600;letter-spacing:2.1px;color:var(--gold);margin:0 0 10px}
h1{font:44px/1.08 Georgia,"Times New Roman",serif;font-weight:400;letter-spacing:-.5px;margin:0 0 14px}
h2{font:27px/1.15 Georgia,"Times New Roman",serif;font-weight:400;margin:38px 0 12px}
.lead{font-size:16px;color:#e6dfca;max-width:44rem;margin:0 0 8px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:24px 0 4px}
.stat{background:var(--paper);border:1px solid var(--line);border-radius:4px;padding:14px 16px}
.stat b{display:block;font:26px/1.1 Georgia,serif;font-weight:400}.stat span{font-size:11px;color:var(--muted);letter-spacing:.4px}
table{border-collapse:collapse;width:100%;margin:6px 0 4px}
th,td{text-align:left;padding:8px 10px 8px 0;border-bottom:1px solid var(--line);font-size:13.5px;vertical-align:top}
th{font-size:11px;letter-spacing:1px;text-transform:uppercase;color:var(--muted);font-weight:600}
td.num,th.num{text-align:right;padding-right:0;white-space:nowrap}
.bar{display:block;height:4px;background:var(--line);border-radius:2px;margin-top:5px;min-width:60px}
.bar i{display:block;height:100%;background:var(--gold);border-radius:2px}
.note{font-size:12.5px;color:var(--muted)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 40px}
.scents{list-style:none;margin:10px 0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:0 40px}
.scents li{padding:9px 0;border-bottom:1px solid var(--line);font-size:13.5px}
.scents b{font-weight:600}.scents span{display:block;color:var(--muted);font-size:12px}
.scents a{color:var(--ink);text-decoration:underline;text-decoration-color:var(--line)}
.scents a:hover{color:var(--gold);text-decoration-color:var(--gold)}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;padding:0;list-style:none}
.chips a{display:inline-block;border:1px solid var(--line);background:var(--paper);border-radius:999px;padding:6px 13px;font-size:12.5px;text-decoration:none;color:var(--ink)}
.chips a:hover{border-color:var(--gold);color:var(--gold)}
.cta{display:inline-block;background:var(--forest);color:#fff;text-decoration:none;padding:12px 20px;border-radius:3px;font-size:13px;margin:14px 0 4px}
.cta:hover{background:#256f4a;color:#fff}
.method{background:var(--paper);border:1px solid var(--line);border-radius:4px;padding:18px 20px;margin-top:40px}
.method h2{margin-top:0;font-size:21px}.method p{font-size:13px;color:var(--muted);margin:0 0 8px}
footer{border-top:1px solid var(--line);margin-top:44px;padding-top:18px;font-size:12px;color:var(--muted);display:flex;gap:22px;flex-wrap:wrap}
footer a{color:var(--muted)}
@media(max-width:640px){h1{font-size:34px}.cols,.scents{grid-template-columns:1fr}}
.hero{position:relative;overflow:hidden;border:1px solid var(--line);border-radius:14px;padding:26px 28px;margin:20px 0 24px;background:linear-gradient(120deg,hsl(var(--hero-hue,140) 34% 16%),var(--paper) 68%)}
.hero-art{position:absolute;right:-30px;top:50%;transform:translateY(-50%);width:340px;height:220px;opacity:.55;pointer-events:none}
.hero-art path,.hero-art ellipse{fill:none;stroke:#d9b45c99;stroke-width:.8}
.hero-row{position:relative;display:flex;gap:22px;align-items:center}
.hero-initial{font:84px/1 Georgia,"Times New Roman",serif;color:#f3ecd9;text-shadow:0 2px 24px #0008}
.hero-motif{flex:none;width:92px;height:92px;box-sizing:border-box;padding:17px;border:1px solid color-mix(in srgb,var(--hero-accent,#d9b45c) 45%,transparent);border-radius:50%;background:#0a0f0c80;color:var(--hero-accent,#d9b45c)}
.hero-motif *{fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.hero-copy{min-width:0}
.hero-copy b{display:block;font:600 11px/1.5 -apple-system,sans-serif;letter-spacing:2px;text-transform:uppercase;color:var(--gold)}
.hero-copy span{display:block;color:#e6dfca;font-size:14px;line-height:1.65;max-width:34rem;margin-top:6px}
.tierbar{display:flex;height:12px;border-radius:999px;overflow:hidden;border:1px solid var(--line);margin:16px 0 8px;position:relative}
.tierbar i{display:block;height:100%}
.tierbar .tb-top{background:#e8c95a}.tierbar .tb-heart{background:#7fb069}.tierbar .tb-base{background:#a97c50}.tierbar .tb-flat{background:repeating-linear-gradient(45deg,#8a7f72 0 4px,#5c554c 4px 8px)}
.tierbar-legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11px;color:var(--muted);position:relative}
.tierbar-legend b{color:var(--ink)}
.scents li{display:flex;gap:12px;align-items:flex-start}
.mono{flex:none;width:38px;height:38px;border-radius:10px;display:grid;place-items:center;font:20px Georgia,serif;background:radial-gradient(circle at 50% 38%,transparent 0 34%,color-mix(in srgb,var(--mono-accent) 18%,transparent) 35% 36%,transparent 37%),var(--mono-bg);color:var(--mono-ink);border:1px solid var(--line)}
.scent-copy{min-width:0}
@media(max-width:640px){.hero{padding:20px}.hero-initial{font-size:64px}.hero-motif{width:68px;height:68px;padding:12px}}
.skip{position:fixed;top:-60px;left:20px;z-index:99;background:var(--ink);color:var(--bg);padding:12px 16px}.skip:focus{top:10px}
@media(forced-colors:active){.hero,.stat,.method,.chips a,.mono{border:1px solid CanvasText}.bar i,.tierbar i{background:Highlight}.hero-art{display:none}}
@media print{:root{color-scheme:light;--bg:#fff;--paper:#fff;--ink:#14201a;--muted:#33413a;--line:#b9c4bb;--gold:#7a5c14}body{background:#fff}a,.scents a{color:#14201a}.lead,.hero-copy span{color:#33413a}.hero{background:#fff}.hero-initial{color:#14201a;text-shadow:none}.hero-art,.cta,.skip{display:none}.bar i{background:#7a5c14}.wrap{padding:0}}`;

// Hero visual: type, colour, counted bars and — on note and accord
// guides — the drawn motif for the computed accord family (the same
// symbol the app chips carry, never a picture of the ingredient).
// Guides carry no ingredient photography and no stand-in bottle
// imagery; the monogram
// tiles in the scent list are the same designed tiles the app shows
// where no verified bottle photo exists.
const TIER_CLASS = { Opening: "tb-top", Heart: "tb-heart", "Dry-down": "tb-base", "Position not given": "tb-flat" };
function heroVisual({ initial, hue, label, caption, tiers, motif }) {
  const total = tiers ? tiers.reduce((sum, [, count]) => sum + count, 0) : 0;
  const bar = total
    ? `<div class="tierbar" role="img" aria-label="${esc(tiers.map(([name, count]) => `${name} ${fmt(count)}`).join(", "))}">${tiers
        .map(
          ([name, count]) =>
            `<i class="${TIER_CLASS[name] || "tb-flat"}" style="width:${pct(count, total)}%"></i>`,
        )
        .join("")}</div><p class="tierbar-legend">${tiers
        .map(([name, count]) => `<span><b>${esc(name)}</b> ${fmt(count)}</span>`)
        .join("")}<span>counted from listed pyramids</span></p>`
    : "";
  const accent = accordColours[motif] || "#d9b45c";
  return `<div class="hero" style="--hero-hue:${hue};--hero-accent:${accent}"><svg class="hero-art" viewBox="0 0 340 220" aria-hidden="true"><ellipse cx="210" cy="110" rx="130" ry="66" transform="rotate(-24 210 110)"/><ellipse cx="210" cy="110" rx="96" ry="47" transform="rotate(-24 210 110)"/><ellipse cx="210" cy="110" rx="62" ry="29" transform="rotate(-24 210 110)"/><path d="M20 196C90 128 170 70 318 18M110 150q-16-36 8-60 18 34-8 60M178 116q18-34 48-30-14 30-48 30"/></svg><div class="hero-row">${motif ? accordMotifSvg(motif, "hero-motif") : `<span class="hero-initial" aria-hidden="true">${esc(initial)}</span>`}<span class="hero-copy"><b>${esc(label)}</b><span>${esc(caption)}</span></span></div>${bar}</div>`;
}
// A note or accord hero is washed in its family hue; hashing the name
// gave a rose guide a teal wash and a citrus guide a purple one.
// Mirrors notes.css accord colours; a contrast test pins the mirror.
const accordColours = {citrus:'#e8c95a',green:'#7fb069',floral:'#d98cb3',fruity:'#e08a5a',woody:'#a97c50',spicy:'#c65d3b',sweet:'#d9a05b',amber:'#c98a2d',musky:'#b8b2c9',smoky:'#8a7f72',aquatic:'#5aa7c7',aromatic:'#8fae94'};
const ACCORD_HUES = { citrus: 48, green: 95, floral: 330, fruity: 24, woody: 28,
  spicy: 14, sweet: 42, amber: 32, musky: 260, smoky: 30, aquatic: 200, aromatic: 130 };
const heroHue = (text) => {
  let hash = 0;
  for (const ch of String(text)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return 90 + (hash % 160);
};

function pageShell({ path, title, description, heading, eyebrow, crumbs, body, itemList, visual }) {
  const canonical = canonicalOf(path);
  const root = href(path, "index.html");
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: title,
      description,
      url: canonical,
      isPartOf: { "@type": "WebSite", name: "Sillage", url: SITE },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.label,
        item: canonicalOf(crumb.path),
      })),
    },
    ...(itemList
      ? [
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: heading,
            numberOfItems: itemList.length,
            itemListElement: itemList.map((name, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name,
            })),
          },
        ]
      : []),
  ];
  return `<!doctype html>
<html lang="en-GB" data-sillage-app>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${canonical}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sillage">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE}og-card.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Sillage: your fragrance wardrobe, not a forum — gold scent-drop on near-black green">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}og-card.png">
<meta name="twitter:image:alt" content="Sillage: your fragrance wardrobe, not a forum — gold scent-drop on near-black green">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<meta name="theme-color" content="#0a0f0c">
<title>${esc(title)}</title>
<link rel="icon" href="${href(path, "icon.svg")}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${href(path, "app-icon-192.png")}">
<link rel="manifest" href="${href(path, "manifest.webmanifest")}">
<style>${CSS}</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="wrap">
<header><a class="brand" href="${root}">Sillage<small>THE FRAGRANCE EXPLORER</small></a></header>
<nav class="crumbs" aria-label="Breadcrumb">${crumbs
    .map((crumb, index) =>
      index === crumbs.length - 1
        ? `<span aria-current="page">${esc(crumb.label)}</span>`
        : `<a href="${href(path, crumb.path)}">${esc(crumb.label)}</a>`,
    )
    .join(" / ")}</nav>
<main id="main">
<p class="eyebrow">${esc(eyebrow)}</p>
<h1>${esc(heading)}</h1>
${heroVisual(
  visual || {
    initial: (heading.match(/[A-Za-z]/) || ["S"])[0].toUpperCase(),
    hue: heroHue(heading),
    label: eyebrow.replace("SILLAGE GUIDES / ", "").replace("SILLAGE GUIDES", "Fragrance guides"),
    caption:
      "Counted from the Sillage catalogue itself — type, colour and bars only, with no ingredient imagery and no stand-in bottles.",
  },
)}
${body}
</main>
<footer><span>Sillage — a little discovery, a lasting impression.</span><a href="${root}">Open the app</a><a href="${href(path, hubPath())}">Fragrance guides</a><a href="${href(path, "data-notice.html")}">Data credits</a><a href="${href(path, "privacy.html")}">Privacy</a></footer>
</div>
</body>
</html>
`;
}

function statCards(cards) {
  return `<div class="stats">${cards
    .map(
      ([value, label]) => `<div class="stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`,
    )
    .join("")}</div>`;
}

// One breakdown table. Rows may link to their own guide; the bar shows the
// row's share of this guide's fragrances. `overall` adds the catalogue-wide
// share so over- and under-representation is visible at a glance.
function breakdown({ title, rows, total, overall, limit = 12, linkFor, note }) {
  const shown = rows.slice(0, limit);
  const body = shown
    .map((row) => {
      const target = linkFor ? linkFor(row.name) : null;
      const label = target ? `<a href="${target}">${esc(row.name)}</a>` : esc(row.name);
      const overallCell = overall
        ? `<td class="num">${pctText(overall.get(row.name) || 0, overall.total)}</td>`
        : "";
      return `<tr><td>${label}<span class="bar" aria-hidden="true"><i style="width:${pct(row.count, total)}%"></i></span></td><td class="num">${fmt(row.count)}</td><td class="num">${pctText(row.count, total)}</td>${overallCell}</tr>`;
    })
    .join("");
  const truncated =
    rows.length > shown.length
      ? `<p class="note">Top ${shown.length} of ${fmt(rows.length)} shown.</p>`
      : "";
  return `<section><h2>${esc(title)}</h2><table><thead><tr><th scope="col">Name</th><th scope="col" class="num">Scents</th><th scope="col" class="num">Share here</th>${
    overall ? '<th scope="col" class="num">Share overall</th>' : ""
  }</tr></thead><tbody>${body}</tbody></table>${truncated}${note ? `<p class="note">${note}</p>` : ""}</section>`;
}

function overallCounts(fragrances, valuesOf) {
  const map = new Map(countBy(fragrances, valuesOf).map((row) => [row.name, row.count]));
  map.total = fragrances.length;
  return map;
}

function relatedChips(path, links) {
  const seen = new Set();
  const unique = links
    .filter((link) => link && !seen.has(link.path) && seen.add(link.path))
    .slice(0, 30);
  if (!unique.length) return "";
  return `<section><h2>Keep exploring</h2><ul class="chips">${unique
    .map((link) => `<li><a href="${href(path, link.path)}">${esc(link.label)}</a></li>`)
    .join("")}</ul></section>`;
}

function scentList({ path, subject, kind }) {
  const sample = sampleEntries(subject.entries);
  const sampled = sample.length < subject.count;
  const detail = (entry) => {
    const parts = [];
    if (kind !== "brands") parts.push(entry.brand);
    if (kind === "notes") {
      const tiers = [
        ["Top", "topNotes"],
        ["Heart", "middleNotes"],
        ["Base", "baseNotes"],
      ]
        .filter(([, field]) => tierHasNote(entry, field, subject.name))
        .map(([tier]) => tier);
      if (tiers.length) parts.push(`${subject.name} in the ${tiers.join(" and ").toLowerCase()}`);
      else if (entry.notesAreFlat) parts.push(`${subject.name} listed, position not given`);
    }
    if (kind === "pairings") {
      const tiersOf = (note) =>
        [
          ["top", "topNotes"],
          ["heart", "middleNotes"],
          ["base", "baseNotes"],
        ]
          .filter(([, field]) => tierHasNote(entry, field, note))
          .map(([tier]) => tier)
          .join("/");
      parts.push(
        subject.pair
          .map((note) => `${note} (${tiersOf(note) || "position not given"})`)
          .join(" + "),
      );
    }
    if (
      kind !== "families" &&
      kind !== "seasonal" &&
      kind !== "family-occasions" &&
      kind !== "family-vibes"
    )
      parts.push(familyOf(entry));
    if (kind === "families" && subfamilyOf(entry) && subfamilyOf(entry) !== familyOf(entry))
      parts.push(subfamilyOf(entry));
    if (kind === "performance") {
      for (const other of PERFORMANCE_FIELDS.filter((field) => field !== subject.field)) {
        if (entry[other] && entry[other] !== "Not rated")
          parts.push(`${other} rated ${entry[other].toLowerCase()}`);
      }
    }
    if (entry.concentration && kind !== "concentrations") parts.push(entry.concentration);
    if (entry.seasons?.length) parts.push(entry.seasons.join(", "));
    return parts.filter(Boolean).join(" · ");
  };
  const intro = sampled
    ? `An evenly spaced A–Z sample of ${sample.length} from the ${fmt(subject.count)} listed. Select a scent to open its profile, or search “${esc(subject.name)}” in Explore for the full set, with note pyramids and filters.`
    : `All ${fmt(subject.count)} listed, A–Z by ${kind === "brands" ? "name" : "brand"}. Select a scent to open its profile, or open Explore to compare scents and save the ones you want to try.`;
  return {
    names: sample.map((entry) => `${entry.brand} ${entry.name}`),
    html: `<section><h2>${sampled ? "A sample of the scents" : "The scents"}</h2><p class="note">${intro}</p><ul class="scents">${sample
      .map((entry) => {
        const tile = tileFor(entry);
        return `<li><span class="mono" aria-hidden="true" style="--mono-bg:${tile.background};--mono-ink:${tile.ink};--mono-accent:${tile.accent}">${esc(monogramFor(entry))}</span><span class="scent-copy"><a href="${href(path, "index.html")}#scent=${esc(entry.id)}"><b>${esc(entry.name)}</b></a><span>${esc(detail(entry))}</span></span></li>`;
      })
      .join(
        "",
      )}</ul><a class="cta" href="${href(path, "index.html")}#explore">Explore the full catalogue ↗</a></section>`,
  };
}

function methodBox({ path, total, version, subject, extra = "" }) {
  const estimatedSeasons = subject
    ? subject.entries.filter((entry) => (entry.estimated || []).includes("seasons")).length
    : null;
  const seasonLine =
    estimatedSeasons === null
      ? "Season tags are wearing guidance, estimated from notes and family where a source did not carry them."
      : `Season tags are wearing guidance; for ${fmt(estimatedSeasons)} of the ${fmt(subject.count)} profiles here they were estimated from the notes and family where the source did not carry them.`;
  const estimatedAny = subject
    ? subject.entries.filter((entry) => (entry.estimated || []).length).length
    : null;
  const estimatedLine =
    estimatedAny === null
      ? " Wearing guidance (weather, occasion and strength tags) is estimated for most profiles and labelled as such in the app."
      : ` Wearing guidance is estimated for ${fmt(estimatedAny)} of the ${fmt(subject.count)} profiles here; each profile names its estimated fields in the app.`;
  const photoLine =
    subject && Number.isInteger(subject._photoCount)
      ? ` ${fmt(subject._photoCount)} of the ${fmt(subject.count)} scents here carry a credited bottle photo in the app (licence recorded where known); the rest show a designed monogram tile, never a stand-in bottle. This page uses type, colour and counted bars only — no ingredient imagery.`
      : " This page uses type, colour and counted bars only — no ingredient imagery and no stand-in bottles.";
  return `<section class="method"><h2>How this page was made</h2><p>Every figure here is counted from the ${fmt(total)}-fragrance Sillage catalogue (version ${esc(version)}) when the site is built — nothing is hand-written per scent. Counts describe what the catalogue sources cover, not sales, popularity or quality, so a brand with more listed scents is not a bigger or better house.</p><p>${seasonLine}${estimatedLine}${photoLine}${extra} Unknown fields are left unspecified rather than guessed. Sources and licences are credited in the <a href="${href(path, "data-notice.html")}">data notice</a>.</p></section>`;
}

export function buildGuidePages(catalogue, guides = collectGuides(catalogue.fragrances), photos = {}) {
  const fragrances = catalogue.fragrances;
  setCanonicalNotes(fragrances);
  const total = fragrances.length;
  const lookup = {};
  for (const kind of Object.keys(guides)) {
    lookup[kind] = new Map(guides[kind].map((subject) => [subject.name, subject]));
    for (const subject of guides[kind]) {
      for (const alias of subject.aliases || []) lookup[kind].set(alias, subject);
    }
  }
  const linkTo = (fromPath, kind, name) => {
    const subject = lookup[kind].get(name);
    return subject ? href(fromPath, guidePath(kind, subject.slug)) : null;
  };
  const chip = (kind, name, label) => {
    const subject = lookup[kind].get(name);
    return subject
      ? {
          path: guidePath(kind, subject.slug),
          label:
            label || `${name} ${kind === "seasons" ? "fragrances" : KIND_SINGULAR[kind]} guide`,
        }
      : null;
  };
  const overallNotes = overallCounts(fragrances, notesOf);
  const overallFamilies = overallCounts(fragrances, (entry) => [familyOf(entry)]);
  const pages = new Map();
  const addPage = (path, html) => {
    if (pages.has(path)) throw new Error(`Duplicate guide page ${path}`);
    pages.set(path, html);
  };

  const subjectPage = (kind, subject) => {
    const path = guidePath(kind, subject.slug);
    const entries = subject.entries;
    subject._photoCount = entries.filter((entry) => photos[entry.id]?.path).length;
    const families = countBy(entries, (entry) => [familyOf(entry)]);
    const brands = countBy(entries, (entry) => [entry.brand]);
    const notes = countBy(entries, notesOf).filter(
      (row) =>
        !(kind === "notes" && row.name === subject.name) &&
        !(kind === "positions" && row.name === subject.note) &&
        !(kind === "pairings" && subject.pair.includes(row.name)),
    );
    const seasons = countBy(entries, (entry) => entry.seasons || []).sort(
      (a, b) => SEASONS.indexOf(a.name) - SEASONS.indexOf(b.name),
    );
    const concentrations = countBy(entries, (entry) => [entry.concentration || "Not listed"]);
    const brandCount = distinct(entries, (entry) => [entry.brand]);
    const familyCount = distinct(entries, (entry) => [familyOf(entry)]);
    const noteCount = distinct(entries, notesOf);
    const share = pctText(subject.count, total);

    let lead;
    let cards;
    let sections = "";
    if (kind === "notes") {
      const tiers = [
        [
          "Top notes",
          entries.filter((entry) => tierHasNote(entry, "topNotes", subject.name)).length,
        ],
        [
          "Heart notes",
          entries.filter((entry) => tierHasNote(entry, "middleNotes", subject.name)).length,
        ],
        [
          "Base notes",
          entries.filter((entry) => tierHasNote(entry, "baseNotes", subject.name)).length,
        ],
        [
          "Position not given",
          entries.filter((entry) => entry.notesAreFlat).length,
        ],
      ].map(([name, count]) => ({ name, count }));
      const mainTiers = tiedTop([...tiers].sort(byCountThenName));
      const tierWords = mainTiers.map((tier) => tier.name.replace(" notes", "").toLowerCase());
      const tierPhrase =
        tierWords.length === 1
          ? `in the ${tierWords[0]} — ${fmt(mainTiers[0].count)} of those scents list it there`
          : `in the ${tierWords.join(" and ")} — ${fmt(mainTiers[0].count)} of those scents list it in each`;
      const flatCount = entries.filter((entry) => entry.notesAreFlat).length;
      const flatLine = flatCount
        ? ` ${fmt(flatCount)} of those scents list it with no position given, so they sit in none of the pyramid counts.`
        : "";
      // Merged spellings are disclosed on the guide, as brand guides
      // disclose merged house spellings: 528 Cedarwood scents include
      // the ones whose pyramids say Cedar, and the headline alone
      // read as 528 literal Cedarwood listings.
      const noteAliases = noteAliasSpellings.get(noteKey(subject.name)) || [];
      const aliasLine = noteAliases.length
        ? ` Sources also list it as ${noteAliases.map((spelling) => `“${spelling}”`).join(" and ")}; both spellings are counted together here.`
        : "";
      lead = `${subject.name} appears in ${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) in the Sillage catalogue, making it the ${ordinal(subject.rank)} most common note recorded.${aliasLine} It sits most often ${tierPhrase} — and ${largestFamilyClause(families)} among them.${flatLine}`;
      cards = [
        [fmt(subject.count), "fragrances list this note"],
        [share, "of the catalogue"],
        [ordinal(subject.rank), "most common note"],
        [fmt(brandCount), "brands use it"],
        [fmt(familyCount), "scent families"],
      ];
      sections += `<div class="cols">${breakdown({
        title: "Where it sits in the pyramid",
        rows: tiers,
        total: subject.count,
        note: "A scent can list the same note in more than one tier, so the shares can add up to more than 100%. Scents that list the note with no position given are in none of these counts.",
      })}${breakdown({
        title: "Families it appears in",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      })}</div>`;
      sections += breakdown({
        title: `Notes it is paired with most`,
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
        note: `“Share overall” is how common the paired note is across the whole catalogue, so a higher share here means the pairing is characteristic of ${esc(subject.name)} scents rather than just common everywhere.`,
      });
    } else if (kind === "brands") {
      const listed = entries.filter((entry) => entry.concentration).length;
      const aliasLine = subject.aliases?.length
        ? ` The catalogue sources spell the house ${[subject.name, ...subject.aliases].map((spelling) => `“${spelling}”`).join(" and ")}; both spellings are counted together here.`
        : "";
      lead = `Sillage lists ${fmt(subject.count)} ${subject.name} fragrances — ${share} of the catalogue.${aliasLine} That count reflects what the catalogue sources cover, not the size of the house's range. The listed scents span ${fmt(familyCount)} ${familyCount === 1 ? "family" : "families"}, ${familyLead(families)}, and between them they use ${fmt(noteCount)} different notes; ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), "fragrances listed"],
        [share, "of the catalogue"],
        [fmt(familyCount), "scent families"],
        [fmt(noteCount), "different notes used"],
        [pctText(listed, subject.count), "with a concentration listed"],
      ];
      sections += `<div class="cols">${breakdown({
        title: "Families",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      })}${breakdown({
        title: "Concentrations",
        rows: concentrations,
        total: subject.count,
        linkFor: (name) => linkTo(path, "concentrations", name),
      })}</div>`;
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
    } else if (kind === "families") {
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) are classified as ${subject.name}, the ${ordinal(subject.rank)} largest family Sillage records. They come from ${fmt(brandCount)} brands — ${topBrandClause(brands)} — and between them they use ${fmt(noteCount)} different notes; ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), "fragrances in this family"],
        [share, "of the catalogue"],
        [ordinal(subject.rank), "largest family"],
        [fmt(brandCount), "brands represented"],
        [fmt(noteCount), "different notes used"],
      ];
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += `<div class="cols">${breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      })}${breakdown({
        title: "Concentrations",
        rows: concentrations,
        total: subject.count,
        linkFor: (name) => linkTo(path, "concentrations", name),
      })}</div>`;
    } else if (kind === "accords") {
      lead = `In ${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}), ${subject.name.toLowerCase()} makes up at least a fifth of the computed accord profile — the summary Sillage works out from the listed notes, family and vibes, with dry-down notes weighing most. It is a computed reading of the profile, not an official accord breakdown from the house. ${largestFamilyClause(families)}, and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), "fragrances with this accord prominent"],
        [share, "of the catalogue"],
        [ordinal(subject.rank), "most prominent accord"],
        [fmt(brandCount), "brands represented"],
        [fmt(familyCount), "scent families"],
      ];
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      });
    } else if (kind === "occasions") {
      const estimated = entries.filter((entry) =>
        (entry.estimated || []).includes("occasions"),
      ).length;
      const seasonEstimated = entries.filter((entry) =>
        (entry.estimated || []).includes("seasons"),
      ).length;
      const alsoTagged = countBy(entries, occasionsOfEntry).filter(
        (row) => row.name !== subject.name,
      );
      lead = `${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) carry ${articleFor(subject.name.toLowerCase())} ${subject.name.toLowerCase()} occasion tag. Occasion tags are wearing guidance, estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles where the source did not carry them, and they overlap — most scents carry several — so treat this as a starting point for ${subject.name.toLowerCase()} wearing, not a shortlist. Within it, ${largestFamilyClause(families)} and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), `fragrances tagged ${subject.name.toLowerCase()}`],
        [share, "of the catalogue"],
        [fmt(brandCount), "brands represented"],
        [fmt(familyCount), "scent families"],
        [pctText(estimated, subject.count), "with the tag estimated"],
      ];
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
        note: `Where “share here” runs ahead of “share overall”, that family is over-represented among ${esc(subject.name.toLowerCase())}-tagged scents.`,
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Also tagged for",
        rows: alsoTagged,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "occasions", name),
        note: "Near-universal tags such as Evening and Casual have no guide of their own, so they appear here unlinked.",
      });
    } else if (kind === "concentrations") {
      const listedTotal = fragrances.filter((entry) => entry.concentration).length;
      lead = `${fmt(subject.count)} fragrances in the catalogue are listed as ${subject.name} — ${share} of the whole catalogue and ${pctText(subject.count, listedTotal)} of the ${fmt(listedTotal)} whose concentration is listed at all. The rest leave the field unspecified rather than guessed, so this page describes the listed set, not every ${subject.name} scent Sillage holds. They span ${fmt(familyCount)} ${familyCount === 1 ? "family" : "families"}, ${familyLead(families)}, and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), `fragrances listed as ${subject.name}`],
        [share, "of the catalogue"],
        [pctText(subject.count, listedTotal), "of concentration-listed scents"],
        [fmt(brandCount), "brands represented"],
        [fmt(familyCount), "scent families"],
      ];
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      });
    } else if (kind === "pairings") {
      const [noteA, noteB] = subject.pair;
      const countA = fragrances.filter((entry) => notesOf(entry).includes(canonicalNote(noteA))).length;
      const countB = fragrances.filter((entry) => notesOf(entry).includes(canonicalNote(noteB))).length;
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) list both ${noteA.toLowerCase()} and ${noteB.toLowerCase()}. That is ${pctText(subject.count, countA)} of the ${fmt(countA)} scents that list ${noteA.toLowerCase()}, and ${pctText(subject.count, countB)} of the ${fmt(countB)} that list ${noteB.toLowerCase()} — so the pairing is ${subject.count / Math.min(countA, countB) >= 0.4 ? "a recurring combination in the catalogue, not a coincidence of two common notes" : "worth reading against how common each note is on its own"}. ${largestFamilyClause(families)}, and ${mostCommonNoteClause(notes)} alongside both.`;
      cards = [
        [fmt(subject.count), "fragrances list both notes"],
        [share, "of the catalogue"],
        [pctText(subject.count, countA), `of ${noteA} scents also list ${noteB}`],
        [pctText(subject.count, countB), `of ${noteB} scents also list ${noteA}`],
        [fmt(brandCount), "brands represented"],
      ];
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      });
      sections += breakdown({
        title: "Listed alongside both most often",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
        note: "“Share overall” shows how common the third note is catalogue-wide, so a higher share here means it genuinely clusters with this pairing.",
      });
      sections += breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      });
    } else if (kind === "vibes") {
      const estimated = entries.filter((entry) => (entry.estimated || []).includes("vibes")).length;
      const alsoTagged = countBy(entries, (entry) => entry.vibes || []).filter(
        (row) => row.name !== subject.name,
      );
      lead = `${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) carry ${articleFor(subject.name.toLowerCase())} ${subject.name.toLowerCase()} vibe tag, the ${ordinal(subject.rank)} most listed vibe guide. Vibe tags overlap — most scents carry several — and for ${fmt(estimated)} of these ${fmt(subject.count)} profiles the tags were estimated where the source did not carry them, so treat this as a way into the catalogue rather than a measured character. Within it, ${largestFamilyClause(families)} and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), `fragrances tagged ${subject.name.toLowerCase()}`],
        [share, "of the catalogue"],
        [ordinal(subject.rank), "most listed vibe guide"],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the tags estimated"],
      ];
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
        note: `Where “share here” runs ahead of “share overall”, that family is over-represented among ${esc(subject.name.toLowerCase())}-tagged scents.`,
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Also tagged",
        rows: alsoTagged,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "vibes", name),
        note: "Vibe tags below the coverage line, such as Professional and Relaxed, appear here unlinked.",
      });
    } else if (kind === "subfamilies") {
      const listedTotal = fragrances.filter((entry) => entry.subfamily).length;
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) carry ${subject.name} as their subfamily — the secondary character recorded alongside the primary family, which it cross-cuts rather than repeats. It is the ${ordinal(subject.rank)} most listed subfamily among the ${fmt(listedTotal)} profiles that record one; the other ${fmt(total - listedTotal)} leave the field unspecified rather than guessed. These scents fall into ${fmt(familyCount)} ${familyCount === 1 ? "family" : "families"}, ${familyLead(families)}, and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), "fragrances with this subfamily"],
        [share, "of the catalogue"],
        [pctText(subject.count, listedTotal), "of subfamily-listed scents"],
        [ordinal(subject.rank), "most listed subfamily"],
        [fmt(brandCount), "brands represented"],
      ];
      sections += breakdown({
        title: "Primary families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
        note: "The subfamily cross-cuts the family taxonomy, so the largest family here is rarely the one with the same name.",
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      });
    } else if (kind === "performance") {
      const estimated = entries.filter((entry) =>
        (entry.estimated || []).includes(subject.field),
      ).length;
      const otherFields = PERFORMANCE_FIELDS.filter((field) => field !== subject.field);
      lead = `${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) are rated ${subject.level.toLowerCase()} for ${subject.field} in the Sillage catalogue. That rating is estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles where the source did not carry one, so this page groups scents by their recorded rating — it is not a measured wear test and makes no claim about how any scent performs on skin. Within the group, ${largestFamilyClause(families)} and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [
          fmt(subject.count),
          `fragrances rated ${subject.level.toLowerCase()} for ${subject.field}`,
        ],
        [share, "of the catalogue"],
        [ordinal(subject.rank), "most listed performance rating"],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the rating estimated"],
      ];
      for (const otherField of otherFields) {
        sections += breakdown({
          title: `How their ${otherField} is rated`,
          rows: countBy(entries, (entry) => [
            entry[otherField] === "Not rated" ? "Not rated" : `${entry[otherField]} ${otherField}`,
          ]),
          total: subject.count,
          linkFor: (name) => linkTo(path, "performance", name),
          note: "Longevity, sillage and intensity are rated separately, and all three are estimated for most profiles.",
        });
      }
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      });
    } else if (kind === "conditions") {
      const estimated = entries.filter((entry) =>
        (entry.estimated || []).includes(subject.field),
      ).length;
      const alsoTagged = countBy(entries, (entry) => [
        ...(entry.weather || []).map((tag) => `${tag} weather`),
        ...(entry.timeOfDay || []),
      ]).filter((row) => row.name !== subject.name);
      const guidance = subject.field === "weather" ? "weather" : "time-of-day";
      lead = `${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) carry ${articleFor(subject.name.toLowerCase())} ${subject.name.toLowerCase()} tag. ${guidance[0].toUpperCase() + guidance.slice(1)} tags are wearing guidance, estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles where the source did not carry them, and they overlap — most scents carry several — so treat this as a starting point rather than a shortlist. Within it, ${largestFamilyClause(families)} and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), `fragrances tagged ${subject.name.toLowerCase()}`],
        [share, "of the catalogue"],
        [ordinal(subject.rank), "most listed condition guide"],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the tag estimated"],
      ];
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
        note: `Where “share here” runs ahead of “share overall”, that family is over-represented among ${esc(subject.name.toLowerCase())}-tagged scents.`,
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Also tagged for",
        rows: alsoTagged,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "conditions", name),
        note: "Near-universal tags such as Cool weather and Evening have no guide of their own, so they appear here unlinked.",
      });
    } else if (kind === "family-occasions") {
      const estimated = entries.filter((entry) =>
        (entry.estimated || []).includes("occasions"),
      ).length;
      const seasonEstimated = entries.filter((entry) =>
        (entry.estimated || []).includes("seasons"),
      ).length;
      const alsoTagged = countBy(entries, occasionsOfEntry).filter(
        (row) => row.name !== subject.occasion,
      );
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) are classified as ${subject.family} and carry ${articleFor(subject.occasion.toLowerCase())} ${subject.occasion.toLowerCase()} occasion tag — ${pctText(subject.count, subject.familyCount)} of the ${fmt(subject.familyCount)} ${subject.family} fragrances Sillage lists, and ${pctText(subject.count, subject.occasionCount)} of the ${fmt(subject.occasionCount)} tagged for ${subject.occasion.toLowerCase()}. Occasion tags are wearing guidance, estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles, and they overlap, so this is the ${subject.occasion.toLowerCase()}-tagged reading of the family rather than a shortlist. ${mostCommonNoteClause(notes, scents)} and ${topBrandClause(brands)}.`;
      cards = [
        [
          fmt(subject.count),
          `${subject.family} fragrances tagged ${subject.occasion.toLowerCase()}`,
        ],
        [share, "of the catalogue"],
        [pctText(subject.count, subject.familyCount), `of ${subject.family} fragrances`],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the occasion tag estimated"],
      ];
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += `<div class="cols">${breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      })}${breakdown({
        title: "Also tagged for",
        rows: alsoTagged,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "occasions", name),
        note: "Near-universal tags such as Evening and Casual have no guide of their own, so they appear here unlinked.",
      })}</div>`;
    } else if (kind === "family-vibes") {
      const estimated = entries.filter((entry) => (entry.estimated || []).includes("vibes")).length;
      const alsoTagged = countBy(entries, (entry) => entry.vibes || []).filter(
        (row) => row.name !== subject.vibe,
      );
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) are classified as ${subject.family} and carry ${articleFor(subject.vibe.toLowerCase())} ${subject.vibe.toLowerCase()} vibe tag \u2014 ${pctText(subject.count, subject.familyCount)} of the ${fmt(subject.familyCount)} ${subject.family} fragrances Sillage lists, and ${pctText(subject.count, subject.vibeCount)} of the ${fmt(subject.vibeCount)} tagged ${subject.vibe.toLowerCase()}. Vibe tags overlap and were estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles, so this is the ${subject.vibe.toLowerCase()}-tagged reading of the family rather than a measured character. ${mostCommonNoteClause(notes, scents)} and ${topBrandClause(brands)}.`;
      cards = [
        [fmt(subject.count), `${subject.family} fragrances tagged ${subject.vibe.toLowerCase()}`],
        [share, "of the catalogue"],
        [pctText(subject.count, subject.familyCount), `of ${subject.family} fragrances`],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the vibe tag estimated"],
      ];
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += `<div class="cols">${breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      })}${breakdown({
        title: "Also tagged",
        rows: alsoTagged,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "vibes", name),
        note: "Vibe tags below the coverage line, such as Professional and Relaxed, appear here unlinked.",
      })}</div>`;
    } else if (kind === "occasion-seasons") {
      const estimated = entries.filter((entry) =>
        (entry.estimated || []).includes("occasions"),
      ).length;
      const seasonEstimated = entries.filter((entry) =>
        (entry.estimated || []).includes("seasons"),
      ).length;
      const alsoTagged = countBy(entries, occasionsOfEntry).filter(
        (row) => row.name !== subject.occasion,
      );
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) carry both ${articleFor(subject.occasion.toLowerCase())} ${subject.occasion.toLowerCase()} occasion tag and ${articleFor(subject.season.toLowerCase())} ${subject.season.toLowerCase()} season tag \u2014 ${pctText(subject.count, subject.occasionCount)} of the ${fmt(subject.occasionCount)} tagged for ${subject.occasion.toLowerCase()}, and ${pctText(subject.count, subject.seasonCount)} of the ${fmt(subject.seasonCount)} tagged for ${subject.season.toLowerCase()}. Both tags are wearing guidance and overlap; the occasion tag was estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles and the season tag for ${fmt(seasonEstimated)}, so this is a starting point for ${subject.occasion.toLowerCase()} wearing in ${subject.season.toLowerCase()} rather than a shortlist. ${largestFamilyClause(families)} and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [
          fmt(subject.count),
          `fragrances tagged ${subject.occasion.toLowerCase()} and ${subject.season.toLowerCase()}`,
        ],
        [share, "of the catalogue"],
        [
          pctText(subject.count, subject.occasionCount),
          `of ${subject.occasion.toLowerCase()}-tagged fragrances`,
        ],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the occasion tag estimated"],
      ];
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += `<div class="cols">${breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      })}${breakdown({
        title: "Also tagged for",
        rows: alsoTagged,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "occasions", name),
        note: "Near-universal tags such as Evening and Casual have no guide of their own, so they appear here unlinked.",
      })}</div>`;
    } else if (kind === "positions") {
      const alsoIn = NOTE_TIERS.filter(([tier]) => tier !== subject.tier).map(([tier, field]) => ({
        name: `Also listed in the ${tier}`,
        count: entries.filter((entry) => tierHasNote(entry, field, subject.note)).length,
      }));
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) list ${subject.note.toLowerCase()} in the ${subject.tier} of the pyramid — ${pctText(subject.count, subject.noteCount)} of the ${fmt(subject.noteCount)} scents that list ${subject.note.toLowerCase()} anywhere. The position is read from the listed pyramid, so this page is the ${subject.tier}-note reading of the note rather than every scent that contains it. ${largestFamilyClause(families)}, and ${mostCommonNoteClause(notes)} alongside ${subject.note.toLowerCase()} here.`;
      cards = [
        [
          fmt(subject.count),
          `fragrances list ${subject.note.toLowerCase()} in the ${subject.tier}`,
        ],
        [share, "of the catalogue"],
        [pctText(subject.count, subject.noteCount), `of ${subject.note} scents`],
        [fmt(brandCount), "brands represented"],
        [fmt(familyCount), "scent families"],
      ];
      sections += `<div class="cols">${breakdown({
        title: "Also listed in another tier",
        rows: alsoIn,
        total: subject.count,
        note: "A scent can list the same note in more than one tier, so these counts overlap this page rather than sitting outside it.",
      })}${breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
      })}</div>`;
      sections += breakdown({
        title: `Notes listed alongside ${subject.note.toLowerCase()} most`,
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      });
    } else if (kind === "seasonal") {
      const estimated = entries.filter((entry) =>
        (entry.estimated || []).includes("seasons"),
      ).length;
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) are classified as ${subject.family} and carry ${articleFor(subject.season.toLowerCase())} ${subject.season.toLowerCase()} tag — ${pctText(subject.count, subject.familyCount)} of the ${fmt(subject.familyCount)} ${subject.family} fragrances Sillage lists, and ${pctText(subject.count, subject.seasonCount)} of the ${fmt(subject.seasonCount)} tagged for ${subject.season.toLowerCase()}. Season tags are wearing guidance, estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles, and they overlap, so this is the ${subject.season.toLowerCase()}-tagged reading of the family rather than a shortlist. ${mostCommonNoteClause(notes, scents)} and ${topBrandClause(brands)}.`;
      cards = [
        [fmt(subject.count), `${subject.family} fragrances tagged ${subject.season.toLowerCase()}`],
        [share, "of the catalogue"],
        [pctText(subject.count, subject.familyCount), `of ${subject.family} fragrances`],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the season tag estimated"],
      ];
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
      sections += `<div class="cols">${breakdown({
        title: "Brands with the most listed scents",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      })}${breakdown({
        title: "Concentrations",
        rows: concentrations,
        total: subject.count,
        linkFor: (name) => linkTo(path, "concentrations", name),
      })}</div>`;
    } else {
      const tagCounts = [1, 2, 3, 4]
        .map((n) => ({
          name: `Tagged for ${n} season${n === 1 ? "" : "s"}`,
          count: entries.filter((entry) => (entry.seasons || []).length === n).length,
        }))
        .filter((row) => row.count > 0);
      const allFour = entries.filter((entry) => (entry.seasons || []).length === 4).length;
      const onlyThis = entries.filter((entry) => (entry.seasons || []).length === 1).length;
      const article = /^[aeiou]/i.test(subject.name) ? "an" : "a";
      const overlap =
        onlyThis === 0
          ? `no scent here is tagged for ${subject.name.toLowerCase()} alone, and ${fmt(allFour)} of these are tagged for all four seasons`
          : `only ${fmt(onlyThis)} are tagged for ${subject.name.toLowerCase()} alone, while ${fmt(allFour)} are tagged for all four seasons`;
      const estimated = entries.filter((entry) =>
        (entry.estimated || []).includes("seasons"),
      ).length;
      lead = `${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) carry ${article} ${subject.name.toLowerCase()} tag. Season tags are wearing guidance, estimated for ${fmt(estimated)} of these ${fmt(subject.count)} profiles where the source did not carry them, and they overlap by design: ${overlap}, so treat this page as a starting point for ${subject.name.toLowerCase()} wearing rather than a shortlist. Within it, ${largestFamilyClause(families)} and ${mostCommonNoteClause(notes)}.`;
      cards = [
        [fmt(subject.count), `fragrances tagged ${subject.name.toLowerCase()}`],
        [share, "of the catalogue"],
        [fmt(brandCount), "brands represented"],
        [pctText(estimated, subject.count), "with the season tag estimated"],
        [fmt(allFour), "also tagged for every other season"],
      ];
      sections += `<div class="cols">${breakdown({
        title: "How the season tags overlap",
        rows: tagCounts,
        total: subject.count,
        note: "The overlap is the wearing guidance working as intended, not a data error.",
      })}${breakdown({
        title: "Also tagged for",
        rows: seasons.filter((row) => row.name !== subject.name),
        total: subject.count,
        linkFor: (name) => linkTo(path, "seasons", name),
      })}</div>`;
      sections += breakdown({
        title: "Families, against the whole catalogue",
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: (name) => linkTo(path, "families", name),
        note: `Where “share here” runs ahead of “share overall”, that family is over-represented among ${esc(subject.name.toLowerCase())}-tagged scents.`,
      });
      sections += breakdown({
        title: "Notes used most",
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: (name) => linkTo(path, "notes", name),
      });
    }

    if (kind !== "seasons") {
      sections += breakdown({
        title: "Season tags",
        rows: seasons,
        total: subject.count,
        linkFor: (name) => linkTo(path, "seasons", name),
        note: "Season tags overlap — most profiles carry two or three — and are wearing guidance, not a rule.",
      });
    }
    if (kind === "notes") {
      sections += breakdown({
        title: "Brands that use it most",
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: (name) => linkTo(path, "brands", name),
      });
    }

    const list = scentList({ path, subject, kind });
    const topAccord = countBy(entries, prominentAccords)[0];
    const topOccasion = countBy(entries, occasionsOfEntry).find((row) =>
      lookup.occasions.has(row.name),
    );
    const topSubfamily = countBy(entries, (entry) => [subfamilyOf(entry)]).find((row) =>
      lookup.subfamilies.has(row.name),
    );
    const topVibe = countBy(entries, (entry) => entry.vibes || []).find((row) =>
      lookup.vibes.has(row.name),
    );
    const topPerformance = countBy(entries, (entry) =>
      PERFORMANCE_FIELDS.map((field) => `${entry[field]} ${field}`),
    ).find((row) => lookup.performance.has(row.name));
    const topCondition = countBy(entries, (entry) => [
      ...(entry.weather || []).map((tag) => `${tag} weather`),
      ...(entry.timeOfDay || []),
    ]).find((row) => lookup.conditions.has(row.name));
    // Neighbours in this kind's own order, so guides chain to each other
    // as well as back to their hub.
    const siblings = guides[kind];
    const position = siblings.indexOf(subject);
    const neighbours = [siblings[position - 1], siblings[position + 1]]
      .filter(Boolean)
      .map((sibling) => ({
        path: guidePath(kind, sibling.slug),
        label: `${sibling.name} ${KIND_SINGULAR[kind]} guide`,
      }));
    const related = [
      ...(kind === "pairings" ? subject.pair.map((note) => chip("notes", note)) : []),
      ...(kind === "positions" ? [chip("notes", subject.note)] : []),
      ...(kind === "notes"
        ? guides.positions
            .filter((position) => position.note === subject.name)
            .map((position) => ({
              path: guidePath("positions", position.slug),
              label: `${position.name} guide`,
            }))
        : []),
      ...(kind === "notes"
        ? guides.pairings
            .filter((pairing) => pairing.pair.includes(subject.name))
            .slice(0, 3)
            .map((pairing) => ({
              path: guidePath("pairings", pairing.slug),
              label: `${pairing.name} pairing guide`,
            }))
        : []),
      ...(kind === "seasonal"
        ? [chip("families", subject.family), chip("seasons", subject.season)]
        : []),
      ...(kind === "family-occasions"
        ? [chip("families", subject.family), chip("occasions", subject.occasion)]
        : []),
      ...(kind === "family-vibes"
        ? [chip("families", subject.family), chip("vibes", subject.vibe)]
        : []),
      ...(kind === "occasion-seasons"
        ? [chip("occasions", subject.occasion), chip("seasons", subject.season)]
        : []),
      ...guides["family-vibes"]
        .filter(
          (other) =>
            (kind === "families" && other.family === subject.name) ||
            (kind === "vibes" && other.vibe === subject.name),
        )
        .slice(0, 4)
        .map((other) => ({
          path: guidePath("family-vibes", other.slug),
          label: `${other.name} guide`,
        })),
      ...guides["occasion-seasons"]
        .filter(
          (other) =>
            (kind === "occasions" && other.occasion === subject.name) ||
            (kind === "seasons" && other.season === subject.name),
        )
        .slice(0, 4)
        .map((other) => ({
          path: guidePath("occasion-seasons", other.slug),
          label: `${other.name} guide`,
        })),
      ...guides["family-occasions"]
        .filter(
          (other) =>
            (kind === "families" && other.family === subject.name) ||
            (kind === "occasions" && other.occasion === subject.name),
        )
        .slice(0, 4)
        .map((other) => ({
          path: guidePath("family-occasions", other.slug),
          label: `${other.name} guide`,
        })),
      ...guides.seasonal
        .filter(
          (other) =>
            (kind === "families" && other.family === subject.name) ||
            (kind === "seasons" && other.season === subject.name),
        )
        .slice(0, 4)
        .map((other) => ({
          path: guidePath("seasonal", other.slug),
          label: `${other.name} guide`,
        })),
      ...notes.slice(0, kind === "pairings" ? 3 : 4).map((row) => chip("notes", row.name)),
      ...families.slice(0, 2).map((row) => chip("families", row.name)),
      ...brands.slice(0, 2).map((row) => chip("brands", row.name)),
      ...seasons.slice(0, 1).map((row) => chip("seasons", row.name)),
      topAccord ? chip("accords", topAccord.name) : null,
      topOccasion ? chip("occasions", topOccasion.name) : null,
      concentrations[0] ? chip("concentrations", concentrations[0].name) : null,
      topSubfamily ? chip("subfamilies", topSubfamily.name) : null,
      topVibe ? chip("vibes", topVibe.name) : null,
      topPerformance ? chip("performance", topPerformance.name) : null,
      topCondition ? chip("conditions", topCondition.name) : null,
      ...guides.comparisons
        .filter((comparison) =>
          comparison.sides.some((side) => side.kind === kind && side.name === subject.name),
        )
        .slice(0, 3)
        .map((comparison) => ({
          path: guidePath("comparisons", comparison.slug),
          label: comparison.name,
        })),
      ...neighbours,
      { path: hubPath(kind), label: `All ${KIND_SINGULAR[kind]} guides` },
    ].filter((link) => link && link.path !== path);

    const heading =
      kind === "family-vibes"
        ? `${subject.vibe} ${subject.family.toLowerCase()} fragrances`
        : kind === "occasion-seasons"
          ? `${subject.occasion} fragrances for ${subject.season.toLowerCase()}`
          : kind === "family-occasions"
            ? `${subject.family} fragrances for ${subject.occasion.toLowerCase()}`
            : kind === "seasonal"
              ? `${subject.family} fragrances for ${subject.season.toLowerCase()}`
              : kind === "subfamilies"
                ? `${subject.name} subfamily fragrances`
                : kind === "vibes"
                  ? `${subject.name} vibe fragrances`
                  : `${subject.name} fragrances`;
    const title =
      kind === "family-vibes"
        ? `${subject.vibe} ${subject.family.toLowerCase()} fragrances (${fmt(subject.count)} tagged) | Sillage`
        : kind === "occasion-seasons"
          ? `${subject.occasion} fragrances for ${subject.season.toLowerCase()} (${fmt(subject.count)} tagged) | Sillage`
          : kind === "family-occasions"
            ? `${subject.family} fragrances for ${subject.occasion.toLowerCase()} (${fmt(subject.count)} tagged) | Sillage`
            : kind === "positions"
              ? `${subject.name} fragrances (${fmt(subject.count)} list it in the ${subject.tier}) | Sillage`
              : kind === "seasonal"
                ? `${subject.family} fragrances for ${subject.season.toLowerCase()} (${fmt(subject.count)} tagged) | Sillage`
                : kind === "vibes"
                  ? `${subject.name} vibe fragrances (${fmt(subject.count)} tagged) | Sillage`
                  : kind === "seasons" || kind === "occasions"
                    ? `${subject.name} fragrances (${fmt(subject.count)} tagged) | Sillage`
                    : kind === "pairings"
                      ? `${subject.name} fragrances (${fmt(subject.count)} list both notes) | Sillage`
                      : kind === "subfamilies"
                        ? `${subject.name} subfamily fragrances (${fmt(subject.count)} in the catalogue) | Sillage`
                        : kind === "conditions"
                          ? `${subject.name} fragrances (${fmt(subject.count)} tagged) | Sillage`
                          : kind === "performance"
                            ? `${subject.name} fragrances (${fmt(subject.count)} rated) | Sillage`
                            : kind === "accords"
                              ? `${subject.name} accord fragrances (${fmt(subject.count)} in the catalogue) | Sillage`
                              : `${subject.name} fragrances (${fmt(subject.count)} in the catalogue) | Sillage`;
    const description =
      kind === "family-vibes"
        ? `${fmt(subject.count)} ${subject.family} fragrances carry ${articleFor(subject.vibe.toLowerCase())} ${subject.vibe.toLowerCase()} vibe tag in Sillage (${share}). Most-used notes and brands, counted directly with the estimated-tag share shown.`
        : kind === "occasion-seasons"
          ? `${fmt(subject.count)} fragrances carry ${subject.occasion.toLowerCase()} and ${subject.season.toLowerCase()} tags in Sillage (${share}). Families, most-used notes and brands, counted directly.`
          : kind === "family-occasions"
            ? `${fmt(subject.count)} ${subject.family} fragrances carry ${articleFor(subject.occasion.toLowerCase())} ${subject.occasion.toLowerCase()} occasion tag in Sillage (${share}). Most-used notes and brands, counted directly with the estimated-tag share shown.`
            : kind === "positions"
              ? `${fmt(subject.count)} fragrances list ${subject.note.toLowerCase()} in the ${subject.tier} in the Sillage catalogue (${share}). Families, paired notes and brands for that pyramid position, counted directly.`
              : kind === "seasonal"
                ? `${fmt(subject.count)} ${subject.family} fragrances carry ${articleFor(subject.season.toLowerCase())} ${subject.season.toLowerCase()} tag in Sillage (${share}). Most-used notes, brands and concentrations, counted directly with the tag overlap shown.`
                : kind === "notes"
                  ? `${fmt(subject.count)} fragrances list ${subject.name} in the Sillage catalogue (${share}). Where it sits in the pyramid, the notes it pairs with, and the brands and families that use it most.`
                  : kind === "brands"
                    ? `The ${fmt(subject.count)} ${subject.name} fragrances in the Sillage catalogue: families, concentrations, most-used notes and season tags, counted from the catalogue itself.`
                    : kind === "families"
                      ? `${fmt(subject.count)} ${subject.name} fragrances in the Sillage catalogue (${share}): most-used notes, brands with the most listed scents, concentrations and season tags.`
                      : kind === "subfamilies"
                        ? `${fmt(subject.count)} fragrances carry ${subject.name} as their subfamily in the Sillage catalogue (${share}). The primary families it cross-cuts, most-used notes and brands, counted directly.`
                        : kind === "accords"
                          ? `${fmt(subject.count)} fragrances have a prominent ${subject.name.toLowerCase()} accord in their computed Sillage profile (${share}). Families, most-used notes and brands, counted from the catalogue.`
                          : kind === "conditions"
                            ? `${fmt(subject.count)} fragrances carry ${articleFor(subject.name.toLowerCase())} ${subject.name.toLowerCase()} tag in Sillage (${share}). Estimated wearing guidance, with families and notes counted directly.`
                            : kind === "performance"
                              ? `${fmt(subject.count)} fragrances are rated ${subject.level.toLowerCase()} for ${subject.field} in Sillage (${share}), estimated for most profiles. Families, notes and brands counted directly.`
                              : kind === "vibes"
                                ? `${fmt(subject.count)} fragrances carry ${articleFor(subject.name.toLowerCase())} ${subject.name.toLowerCase()} vibe tag in Sillage (${share}). How the tags overlap, and the families and notes that run ahead of the catalogue average.`
                                : kind === "occasions"
                                  ? `${fmt(subject.count)} fragrances carry ${articleFor(subject.name.toLowerCase())} ${subject.name.toLowerCase()} occasion tag in Sillage (${share}). Estimated wearing guidance, with the families and notes that run ahead of average.`
                                  : kind === "pairings"
                                    ? `${fmt(subject.count)} fragrances list both ${subject.pair[0].toLowerCase()} and ${subject.pair[1].toLowerCase()} in the Sillage catalogue (${share}). Families, third notes and brands, counted directly.`
                                    : kind === "concentrations"
                                      ? `${fmt(subject.count)} fragrances are listed as ${subject.name} in the Sillage catalogue (${share}). Families, most-used notes, brands and season tags for the listed set, counted directly.`
                                      : `${fmt(subject.count)} fragrances carry ${/^[aeiou]/i.test(subject.name) ? "an" : "a"} ${subject.name.toLowerCase()} tag in Sillage. How the tags overlap, and the families and notes that run ahead of the catalogue average.`;

    addPage(
      path,
      pageShell({
        path,
        title,
        description,
        heading,
        visual:
          kind === "notes" || kind === "positions"
            ? {
                initial: (subject.name.match(/[A-Za-z]/) || ["S"])[0].toUpperCase(),
                hue: ACCORD_HUES[accordForNote(kind === "notes" ? subject.name : subject.note)] ?? heroHue(subject.name),
                label: kind === "notes" ? "Note guide" : "Note position guide",
                caption: `${subject.name} counted from listed note pyramids across ${fmt(subject.count)} fragrances. The drawn motif groups the note by its computed accord family, not by what the ingredient looks like — no ingredient photography.`,
                motif: accordForNote(kind === "notes" ? subject.name : subject.note) || "none",
                tiers: [
                  ["Opening", fragrances.filter((entry) => tierHasNote(entry, "topNotes", kind === "notes" ? subject.name : subject.note)).length],
                  ["Heart", fragrances.filter((entry) => tierHasNote(entry, "middleNotes", kind === "notes" ? subject.name : subject.note)).length],
                  ["Dry-down", fragrances.filter((entry) => tierHasNote(entry, "baseNotes", kind === "notes" ? subject.name : subject.note)).length],
                  ["Position not given", fragrances.filter((entry) => entry.notesAreFlat && ["topNotes", "middleNotes", "baseNotes"].some((field) => (entry[field] || []).some((raw) => noteKey(raw) === noteKey(kind === "notes" ? subject.name : subject.note)))).length],
                ],
              }
            : kind === "accords"
              ? {
                  initial: (subject.name.match(/[A-Za-z]/) || ["S"])[0].toUpperCase(),
                  hue: ACCORD_HUES[Object.keys(accordLabels).find((id) => accordLabels[id] === subject.name)] ?? heroHue(subject.name),
                  label: "Accord guide",
                  caption: `${subject.name} counted from computed accord profiles across ${fmt(subject.count)} fragrances. The drawn motif is the symbol for this accord family in the app — a computed grouping, not an official breakdown.`,
                  motif: Object.keys(accordLabels).find((id) => accordLabels[id] === subject.name) || "none",
                }
              : undefined,
        eyebrow: `SILLAGE GUIDES / ${KIND_LABEL[kind].toUpperCase()}`,
        crumbs: [
          { label: "Sillage", path: "index.html" },
          { label: "Guides", path: hubPath() },
          { label: KIND_LABEL[kind], path: hubPath(kind) },
          { label: subject.name, path },
        ],
        body: `<p class="lead">${esc(lead)}</p>${statCards(cards)}${sections}${list.html}${relatedChips(path, related)}${methodBox(
          {
            path,
            total,
            version: catalogue.version,
            subject,
            extra:
              kind === "family-vibes"
                ? " Family-vibe guides are only published where the vibe tag covers between a fifth and three-quarters of the family, so the page narrows the family guide rather than duplicating it, and vibe tags are estimated for some profiles."
                : kind === "occasion-seasons"
                  ? " Occasion-season guides are only published where the season tag covers between a fifth and three-quarters of the occasion set, so the page narrows the occasion guide rather than duplicating it, and both tags are estimated wearing guidance for most profiles."
                  : kind === "family-occasions"
                    ? " Family-for-occasion guides are only published where the occasion tag covers between a fifth and three-quarters of the family, so the page narrows the family guide rather than duplicating it, and the tags are estimated wearing guidance for most profiles."
                    : kind === "positions"
                      ? " Note positions are read from the listed pyramid and only published where the tier holds at most four-fifths of the note's scents, so the page narrows the note guide rather than duplicating it. Scents that list the note with no position given count in the note guide, never here."
                      : kind === "seasonal"
                        ? " Seasonal guides are only published where the season tag covers between a fifth and three-quarters of the family, so the page narrows the family guide rather than duplicating it."
                        : kind === "accords"
                          ? " Accord shares are computed from the listed notes, family and vibes — a summary of each profile, not an official breakdown from the house."
                          : kind === "conditions"
                            ? " Weather and time-of-day tags are estimated wearing guidance for most profiles, so the counts show how the guidance is distributed, not measured suitability."
                            : kind === "performance"
                              ? " Longevity, sillage and intensity ratings are estimated for most profiles, so this page groups scents by recorded rating and never presents it as measured wear."
                              : kind === "vibes"
                                ? " Vibe tags are estimated for some profiles, so the counts show how the tagging is distributed, not a measured character for any scent."
                                : kind === "occasions"
                                  ? " Occasion tags are estimated wearing guidance for most profiles, so the counts show how the guidance is distributed, not measured suitability."
                                  : kind === "subfamilies"
                                    ? " Subfamilies are counted only where a source records one; profiles without a subfamily are excluded rather than inferred from the family or notes."
                                    : kind === "concentrations"
                                      ? " Concentrations are counted only where a source lists one; unlisted scents are excluded rather than inferred from the name."
                                      : "",
          },
        )}`,
        itemList: list.names,
      }),
    );
  };

  const comparisonPage = (subject) => {
    const path = guidePath("comparisons", subject.slug);
    const [sideA, sideB] = subject.sides;
    const idsA = new Set(sideA.entries.map((entry) => entry.id));
    const overlap = sideB.entries.filter((entry) => idsA.has(entry.id));
    const sideStats = (side) => {
      const families = countBy(side.entries, (entry) => [familyOf(entry)]);
      const notes = countBy(side.entries, notesOf);
      const seasons = countBy(side.entries, (entry) => entry.seasons || []).sort(
        (a, b) => SEASONS.indexOf(a.name) - SEASONS.indexOf(b.name),
      );
      return {
        side,
        count: side.entries.length,
        share: pctText(side.entries.length, total),
        brands: distinct(side.entries, (entry) => [entry.brand]),
        families,
        notes,
        seasons,
        concentrations: countBy(side.entries, (entry) => [entry.concentration || "Not listed"]),
      };
    };
    const stats = [sideStats(sideA), sideStats(sideB)];
    const row = (label, valueOf) =>
      `<tr><th scope="row">${esc(label)}</th>${stats.map((stat) => `<td>${esc(valueOf(stat))}</td>`).join("")}</tr>`;
    const topText = (rows) => (rows[0] ? `${rows[0].name} (${fmt(rows[0].count)})` : "—");
    const disjoint = overlap.length === 0;
    const sidePhrase = (side) =>
      side.kind === "notes"
        ? `list ${side.name.toLowerCase()}`
        : side.kind === "accords"
          ? `have a prominent ${side.name.toLowerCase()} accord`
          : side.kind === "families"
            ? `sit in the ${side.name} family`
            : side.kind === "vibes"
              ? `carry the ${side.name.toLowerCase()} vibe`
              : `are tagged ${side.name.toLowerCase()}`;
    const bothPhrase =
      sideA.kind === "notes"
        ? "listing both notes"
        : sideA.kind === "accords"
          ? "with both accords prominent"
          : "carrying both tags";
    const lead = disjoint
      ? `Sillage lists ${fmt(stats[0].count)} ${sideA.label} fragrances (${stats[0].share} of the catalogue) and ${fmt(stats[1].count)} ${sideB.label} fragrances (${stats[1].share}). No scent sits in both sets — each profile carries one value here — so this page compares how the two sets are composed: their families, notes, brands and season tags, counted from the catalogue. It makes no claim that any scent smells like another.`
      : `Sillage lists ${fmt(stats[0].count)} fragrances that ${sidePhrase(sideA)} (${stats[0].share} of the catalogue) and ${fmt(stats[1].count)} that ${sidePhrase(sideB)} (${stats[1].share}), with ${fmt(overlap.length)} ${bothPhrase}. The sets overlap by design, so this page compares how each is composed — families, notes, brands and season tags, counted from the catalogue — rather than declaring a winner.`;
    const cards = [
      [fmt(stats[0].count), `${sideA.label} fragrances`],
      [fmt(stats[1].count), `${sideB.label} fragrances`],
      [fmt(overlap.length), "in both sets"],
      [fmt(stats[0].brands), `brands on the ${sideA.label} side`],
      [fmt(stats[1].brands), `brands on the ${sideB.label} side`],
    ];
    let sections = `<section><h2>Side by side</h2><table><thead><tr><th scope="col"></th><th scope="col">${esc(sideA.label)}</th><th scope="col">${esc(sideB.label)}</th></tr></thead><tbody>${[
      row("Fragrances listed", (stat) => fmt(stat.count)),
      row("Share of catalogue", (stat) => stat.share),
      row("Brands represented", (stat) => fmt(stat.brands)),
      row("Largest family", (stat) => topText(stat.families)),
      row("Most common note", (stat) => topText(stat.notes)),
      row("Season tags", (stat) =>
        stat.seasons
          .map((season) => `${season.name} ${pctText(season.count, stat.count)}`)
          .join(" · "),
      ),
      ...(sideA.kind === "concentrations"
        ? []
        : [row("Most listed concentration", (stat) => topText(stat.concentrations))]),
    ].join("")}</tbody></table></section>`;
    sections += `<div class="cols">${stats
      .map((stat) =>
        breakdown({
          title: `${stat.side.label}: families`,
          rows: stat.families,
          total: stat.count,
          overall: overallFamilies,
          limit: 8,
          linkFor: (name) => linkTo(path, "families", name),
        }),
      )
      .join("")}</div>`;
    sections += `<div class="cols">${stats
      .map((stat) =>
        breakdown({
          title: `${stat.side.label}: notes used most`,
          rows: stat.notes,
          total: stat.count,
          overall: overallNotes,
          limit: 8,
          linkFor: (name) => linkTo(path, "notes", name),
        }),
      )
      .join("")}</div>`;
    const overlapSample = sampleEntries(overlap, 24);
    if (overlap.length) {
      sections += `<section><h2>In both sets</h2><p class="note">${
        overlapSample.length < overlap.length
          ? `An evenly spaced A–Z sample of ${overlapSample.length} from the ${fmt(overlap.length)} fragrances in both sets.`
          : `All ${fmt(overlap.length)} fragrances in both sets, A–Z by brand.`
      }</p><ul class="scents">${overlapSample
        .map(
          (entry) =>
            `<li><span class="mono" aria-hidden="true" style="--mono-bg:${tileFor(entry).background};--mono-ink:${tileFor(entry).ink};--mono-accent:${tileFor(entry).accent}">${esc(monogramFor(entry))}</span><span class="scent-copy"><a href="${href(path, "index.html")}#scent=${esc(entry.id)}"><b>${esc(entry.name)}</b></a><span>${esc([entry.brand, familyOf(entry), entry.concentration].filter(Boolean).join(" · "))}</span></span></li>`,
        )
        .join("")}</ul></section>`;
    }
    // Disjoint comparisons (family, concentration, performance and the
    // like) have no overlap to list, which used to leave 22 pages with
    // statistics and not one scent to open. Sample each side instead.
    const sideSamples = disjoint
      ? stats.map((stat) => sampleEntries(stat.side.entries, 12))
      : [];
    if (disjoint) {
      sections += stats
        .map((stat, index) => {
          const sample = sideSamples[index];
          return `<section><h2>${esc(stat.side.label)}: a sample</h2><p class="note">${
            sample.length < stat.count
              ? `An evenly spaced A–Z sample of ${sample.length} from the ${fmt(stat.count)} ${esc(stat.side.label)} fragrances listed.`
              : `All ${fmt(stat.count)} ${esc(stat.side.label)} fragrances listed, A–Z by brand.`
          } Select a scent to open its profile.</p><ul class="scents">${sample
            .map(
              (entry) =>
                `<li><span class="mono" aria-hidden="true" style="--mono-bg:${tileFor(entry).background};--mono-ink:${tileFor(entry).ink};--mono-accent:${tileFor(entry).accent}">${esc(monogramFor(entry))}</span><span class="scent-copy"><a href="${href(path, "index.html")}#scent=${esc(entry.id)}"><b>${esc(entry.name)}</b></a><span>${esc([entry.brand, familyOf(entry), entry.concentration].filter(Boolean).join(" · "))}</span></span></li>`,
            )
            .join("")}</ul></section>`;
        })
        .join("");
    }
    const related = [
      chip(sideA.kind, sideA.name),
      chip(sideB.kind, sideB.name),
      // Comparisons sharing a side first, so the cross-links stay on
      // topic instead of always pointing at the largest season pairings.
      ...guides.comparisons
        .filter((other) => other.slug !== subject.slug)
        .sort((a, b) => {
          const shared = (other) =>
            other.sides.some((side) =>
              subject.sides.some((own) => own.kind === side.kind && own.name === side.name),
            )
              ? 0
              : 1;
          return shared(a) - shared(b);
        })
        .slice(0, 6)
        .map((other) => ({ path: guidePath("comparisons", other.slug), label: other.name })),
      { path: hubPath("comparisons"), label: "All comparisons" },
    ].filter((link) => link && link.path !== path);
    addPage(
      path,
      pageShell({
        path,
        title: `${subject.name}: a catalogue comparison | Sillage`,
        description: `${fmt(stats[0].count)} ${sideA.label} fragrances against ${fmt(stats[1].count)} ${sideB.label} in the Sillage catalogue — families, notes, brands and overlap, counted directly with no substitute claims.`,
        heading: subject.name,
        eyebrow: "SILLAGE GUIDES / COMPARISONS",
        crumbs: [
          { label: "Sillage", path: "index.html" },
          { label: "Guides", path: hubPath() },
          { label: "Comparisons", path: hubPath("comparisons") },
          { label: subject.name, path },
        ],
        body: `<p class="lead">${esc(lead)}</p>${statCards(cards)}${sections}<a class="cta" href="${href(path, "index.html")}#explore">Explore the full catalogue ↗</a>${relatedChips(path, related)}${methodBox(
          {
            path,
            total,
            version: catalogue.version,
            extra:
              sideA.kind === "accords"
                ? " Accord shares are computed from the listed notes, family and vibes — a summary of each profile, not an official breakdown from the house."
                : sideA.kind === "conditions"
                  ? " Weather and time-of-day tags are estimated wearing guidance for most profiles, so the overlap shows how the guidance is distributed, not measured suitability."
                  : sideA.kind === "performance"
                    ? " Longevity, sillage and intensity ratings are estimated for most profiles, so each side groups scents by recorded rating and never presents it as measured wear."
                    : sideA.kind === "notes"
                      ? " A scent counts on a side wherever the note sits in its listed pyramid; the note guides show the tier breakdown."
                      : sideA.kind === "subfamilies"
                        ? " Subfamilies are counted only where a source records one; profiles without a subfamily sit in neither set."
                        : sideA.kind === "occasions"
                          ? " Occasion tags are estimated wearing guidance for most profiles, so the overlap shows how the guidance is distributed, not measured suitability."
                          : sideA.kind === "vibes"
                            ? " Vibe tags are estimated for some profiles, so the overlap shows how the tagging is distributed, not a measured character for any scent."
                            : sideA.kind === "concentrations"
                              ? " Concentrations are counted only where a source lists one; unlisted scents sit in neither set."
                              : "",
          },
        )}`,
        itemList: [...overlapSample, ...sideSamples.flat()].map(
          (entry) => `${entry.brand} ${entry.name}`,
        ),
      }),
    );
  };

  for (const kind of Object.keys(guides)) {
    for (const subject of guides[kind]) {
      if (kind === "comparisons") comparisonPage(subject);
      else subjectPage(kind, subject);
    }
  }

  // Alias spellings that once had their own guide (Cedar, before the
  // taxonomy merge) keep a redirect stub so external links land on
  // the merged page instead of a 404. Stubs are noindex and stay out
  // of the sitemap.
  for (const subject of guides.notes) {
    for (const alias of noteAliasSpellings.get(noteKey(subject.name)) || []) {
      const aliasEntries = fragrances.filter((entry) =>
        ["topNotes", "middleNotes", "baseNotes"].some((field) =>
          (entry[field] || []).some((raw) => String(raw).trim() === alias),
        ),
      ).length;
      const aliasSlug = slugify(alias);
      if (aliasEntries < THRESHOLDS.notes || aliasSlug === subject.slug) continue;
      const path = guidePath("notes", aliasSlug);
      if (pages.has(path)) continue;
      const target = href(path, guidePath("notes", subject.slug));
      addPage(
        path,
        `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${canonicalOf(guidePath("notes", subject.slug))}">
<meta http-equiv="refresh" content="0; url=${target}">
<title>${esc(alias)} note guide | Sillage</title>
</head>
<body>
<p>${esc(alias)} is counted with ${esc(subject.name)} in Sillage. <a href="${target}">Open the ${esc(subject.name)} note guide</a>.</p>
</body>
</html>
`,
      );
    }
  }

  // Position guides retired when flat profiles stopped counting as
  // heart notes (Bergamot heart fell 40 to 9 positioned listings)
  // keep a redirect stub to the note guide instead of a 404.
  for (const [note, tier] of [
    ["Bergamot", "heart"],
    ["Labdanum", "heart"],
    ["Peach", "heart"],
    ["Pink Pepper", "heart"],
    ["Tonka Bean", "heart"],
  ]) {
    const subject = lookup.notes.get(note);
    const path = guidePath("positions", `${slugify(note)}-${tier}-note`);
    if (!subject || pages.has(path)) continue;
    const target = href(path, guidePath("notes", subject.slug));
    addPage(
      path,
      `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${canonicalOf(guidePath("notes", subject.slug))}">
<meta http-equiv="refresh" content="0; url=${target}">
<title>${esc(note)} ${tier} note guide | Sillage</title>
</head>
<body>
<p>Too few scents list ${esc(note.toLowerCase())} in the ${tier} with a position given for its own guide, so it is counted in the ${esc(note)} note guide. <a href="${target}">Open the ${esc(note)} note guide</a>.</p>
</body>
</html>
`,
    );
  }

  // Brand guides retired when split house names merged in the unified
  // catalogue (Rabanne into Paco Rabanne, Kilian into Kilian Paris,
  // Jo Malone into Jo Malone London) keep a redirect stub instead of
  // a 404 for any external link to the old page.
  for (const [alias, canonical] of [
    ["Rabanne", "Paco Rabanne"],
    ["Kilian", "Kilian Paris"],
    ["Jo Malone", "Jo Malone London"],
  ]) {
    const subject = lookup.brands.get(canonical);
    const path = guidePath("brands", slugify(alias));
    if (!subject || pages.has(path)) continue;
    const target = href(path, guidePath("brands", subject.slug));
    addPage(
      path,
      `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${canonicalOf(guidePath("brands", subject.slug))}">
<meta http-equiv="refresh" content="0; url=${target}">
<title>${esc(alias)} fragrances | Sillage</title>
</head>
<body>
<p>${esc(alias)} is counted with ${esc(canonical)} in Sillage — one house under two source names. <a href="${target}">Open the ${esc(canonical)} brand guide</a>.</p>
</body>
</html>
`,
    );
  }

  // Oriental guides retired when the family merged into Amber, as
  // the app already read it, keep a redirect stub instead of a 404.
  // Cross guides land on their Amber equivalent where one is
  // published, and on the Amber family guide where the merged set
  // no longer clears that guide's line.
  for (const [kind, slug, targetKind, targetSlug, label] of [
    ["families", "oriental", "families", "amber", "Oriental fragrances"],
    ["subfamilies", "oriental", "subfamilies", "amber", "Oriental subfamily fragrances"],
    ["seasonal", "oriental-for-winter", "seasonal", "amber-for-winter", "Oriental for Winter"],
    ["seasonal", "oriental-for-summer", "seasonal", "amber-for-summer", "Oriental for Summer"],
    ["family-occasions", "oriental-for-home", "family-occasions", "amber-for-home", "Oriental for Home"],
    ["family-occasions", "oriental-for-outdoor", "family-occasions", "amber-for-outdoor", "Oriental for Outdoor"],
    ["family-occasions", "oriental-for-university", "family-occasions", "amber-for-university", "Oriental for University"],
    ["family-occasions", "oriental-for-work", "family-occasions", "amber-for-work", "Oriental for Work"],
    ["family-vibes", "woody-oriental", "family-vibes", "woody-amber", "Woody Oriental"],
    ["comparisons", "oriental-vs-woody", "comparisons", "amber-vs-woody", "Oriental family vs Woody family"],
  ]) {
    const path = guidePath(kind, slug);
    if (pages.has(path)) continue;
    const targetPath = pages.has(guidePath(targetKind, targetSlug))
      ? guidePath(targetKind, targetSlug)
      : guidePath("families", "amber");
    if (!pages.has(targetPath)) continue;
    const target = href(path, targetPath);
    addPage(
      path,
      `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${canonicalOf(targetPath)}">
<meta http-equiv="refresh" content="0; url=${target}">
<title>${esc(label)} | Sillage</title>
</head>
<body>
<p>Oriental is counted with Amber in Sillage, as the app displays it. <a href="${target}">Open the Amber guide</a>.</p>
</body>
</html>
`,
    );
  }

  // Hub pages: every guide in a kind, counted, so the whole set is
  // reachable by internal links alone.
  const hubIntro = {
    notes: `Notes listed by at least ${THRESHOLDS.notes} fragrances get a guide. Each one counts where the note sits in the pyramid, what it is paired with, and which brands and families use it most.`,
    brands: `Brands with at least ${THRESHOLDS.brands} listed fragrances get a guide. Counts describe catalogue coverage, not the size of a house's range.`,
    families: `Families with at least ${THRESHOLDS.families} listed fragrances get a guide; thinner families stay in Explore rather than becoming stub pages.`,
    subfamilies: `Subfamilies recorded for at least ${THRESHOLDS.subfamilies} fragrances get a guide. The subfamily is the secondary character alongside the primary family and cross-cuts it, so these pages show which families each subfamily actually sits in. One-off subfamily descriptions stay in Explore.`,
    seasons:
      "Season tags overlap — every profile carries at least two — so these guides explain the overlap and show which families and notes run ahead of the catalogue average.",
    accords: `An accord guide covers scents where that accord makes up at least a fifth of the computed accord profile, and only accords prominent in at least ${THRESHOLDS.accords} fragrances get one. The profile is worked out from the listed notes, family and vibes — a summary, not an official breakdown.`,
    occasions:
      "Occasion tags are estimated wearing guidance and overlap heavily. Near-universal tags (Evening, Casual and Date Night — the merged Date/Date Night occasion — each cover most of the catalogue) get no guide, because the page would duplicate the catalogue; the seven tags that actually discriminate do.",
    vibes: `Vibe tags listed for at least ${THRESHOLDS.vibes} fragrances and at most two-thirds of the catalogue get a guide, so a tag that covers nearly everything does not duplicate it. Tags overlap and are estimated for some profiles; each page shows that share.`,
    concentrations: `Concentrations with at least ${THRESHOLDS.concentrations} listed fragrances get a guide. Many profiles leave the field unspecified, so these pages describe the listed set only.`,
    pairings: `Note pairings listed together by at least ${THRESHOLDS.pairings} fragrances get a guide. Each one reads the pairing against how common the two notes are on their own, so two frequent notes meeting by chance does not look like a signature combination.`,
    performance: `Longevity, sillage and intensity ratings listed for at least ${THRESHOLDS.performance} fragrances and at most two-thirds of the catalogue get a guide; "not rated" does not. The ratings are estimated for most profiles, so each page carries that share and groups scents by recorded rating rather than claiming measured wear.`,
    conditions: `Weather and time-of-day tags listed for at least ${THRESHOLDS.conditions} fragrances and at most two-thirds of the catalogue get a guide, so near-universal tags (Cool and Mild weather, Morning, Day and Evening) do not duplicate it. The tags are estimated wearing guidance; each page carries that share.`,
    seasonal: `Family-and-season guides are only published where at least ${THRESHOLDS.seasonal} fragrances sit in the overlap and the season tag covers between a fifth and three-quarters of the family, so the page genuinely narrows the family guide. Where almost every scent in a family carries the tag, there is no seasonal page — it would duplicate the family.`,
    "family-occasions": `Family-for-occasion guides are only published where at least ${THRESHOLDS.familyOccasions} fragrances sit in the overlap and the occasion tag covers between a fifth and three-quarters of the family, so the page genuinely narrows the family guide. Only occasion tags that discriminate enough for their own guide take part, and the tags are estimated wearing guidance; each page carries that share.`,
    "family-vibes": `Family-vibe guides are only published where at least ${THRESHOLDS.familyVibes} fragrances sit in the overlap and the vibe tag covers between a fifth and three-quarters of the family, so the page genuinely narrows the family guide. Only vibe tags that discriminate enough for their own guide take part; each page carries the estimated-tag share.`,
    "occasion-seasons": `Occasion-season guides are only published where at least ${THRESHOLDS.occasionSeasons} fragrances sit in the overlap and the season tag covers between a fifth and three-quarters of the occasion set, so the page genuinely narrows the occasion guide. Only occasion tags that discriminate enough for their own guide take part, and both tags are estimated wearing guidance; each page carries that share.`,
    positions: `Note-position guides cover a note in one tier of the pyramid — patchouli in the base, vanilla in the heart — where at least ${THRESHOLDS.positions} fragrances list it there and that tier holds at most four-fifths of the note's scents, so the page narrows the note guide instead of duplicating it.`,
    comparisons:
      "Side-by-side comparisons counted from the catalogue: how each set is composed, where they overlap, and how their families and notes differ. No page here claims one scent smells like another or can stand in for it.",
  };
  for (const kind of Object.keys(guides)) {
    const path = hubPath(kind);
    const subjects = guides[kind];
    const rows = subjects.map((subject) => {
      const entries = subject.entries;
      if (kind === "comparisons") {
        const [sideA, sideB] = subject.sides;
        const idsA = new Set(sideA.entries.map((entry) => entry.id));
        const overlap = sideB.entries.filter((entry) => idsA.has(entry.id)).length;
        return `<tr><td><a href="${href(path, guidePath(kind, subject.slug))}">${esc(subject.name)}</a></td><td class="num">${fmt(sideA.entries.length)} vs ${fmt(sideB.entries.length)}</td><td class="num">${pctText(subject.count, total)}</td><td>${fmt(overlap)} in both sets</td></tr>`;
      }
      const highlight =
        kind === "notes"
          ? countBy(entries, (entry) => [familyOf(entry)])[0]
          : countBy(entries, notesOf).filter(
              (row) => !(subject.pair || []).includes(row.name) && row.name !== subject.note,
            )[0];
      return `<tr><td><a href="${href(path, guidePath(kind, subject.slug))}">${esc(subject.name)}</a></td><td class="num">${fmt(subject.count)}</td><td class="num">${pctText(subject.count, total)}</td><td>${esc(highlight.name)} (${fmt(highlight.count)})</td></tr>`;
    });
    const title = `Fragrance ${KIND_SINGULAR[kind]} guides | Sillage`;
    const description = `${subjects.length} ${KIND_SINGULAR[kind]} guides counted from the ${fmt(total)}-fragrance Sillage catalogue, each with breakdowns computed from the catalogue itself.`;
    addPage(
      path,
      pageShell({
        path,
        title,
        description,
        heading: `${KIND_SINGULAR[kind][0].toUpperCase() + KIND_SINGULAR[kind].slice(1)} guides`,
        eyebrow: "SILLAGE GUIDES",
        crumbs: [
          { label: "Sillage", path: "index.html" },
          { label: "Guides", path: hubPath() },
          { label: KIND_LABEL[kind], path },
        ],
        body: `<p class="lead">${esc(hubIntro[kind])}</p>${statCards([
          [fmt(subjects.length), `${kind} with a guide`],
          [fmt(total), "fragrances in the catalogue"],
        ])}<table><thead><tr><th scope="col">${esc(KIND_SINGULAR[kind][0].toUpperCase() + KIND_SINGULAR[kind].slice(1))}</th><th scope="col" class="num">Scents</th><th scope="col" class="num">Share</th><th scope="col">${kind === "notes" ? "Largest family" : kind === "comparisons" ? "Overlap" : "Most common note"}</th></tr></thead><tbody>${rows.join("")}</tbody></table>${relatedChips(
          path,
          Object.keys(guides)
            .filter((other) => other !== kind)
            .map((other) => ({ path: hubPath(other), label: `${KIND_SINGULAR[other][0].toUpperCase() + KIND_SINGULAR[other].slice(1)} guides` })),
        )}${methodBox({ path, total, version: catalogue.version })}`,
      }),
    );
  }

  const path = hubPath();
  const totalGuides = Object.values(guides).reduce((sum, subjects) => sum + subjects.length, 0);
  const topList = (kind) =>
    `<section><h2>Most listed ${kind}</h2><ul class="chips">${guides[kind]
      .slice(0, 10)
      .map(
        (subject) =>
          `<li><a href="${href(path, guidePath(kind, subject.slug))}">${esc(subject.name)}${kind === "comparisons" ? "" : ` · ${fmt(subject.count)}`}</a></li>`,
      )
      .join(
        "",
      )}</ul><p class="note"><a href="${href(path, hubPath(kind))}">All ${fmt(guides[kind].length)} ${KIND_SINGULAR[kind]} guides ↗</a></p></section>`;
  addPage(
    path,
    pageShell({
      path,
      title: "Fragrance guides: notes, brands, families, seasonal and performance | Sillage",
      description: `${fmt(totalGuides)} guides counted from the ${fmt(total)}-fragrance Sillage catalogue — notes, brands, families, accords, seasons, seasonal families, note positions, vibes and performance, computed directly.`,
      heading: "Fragrance guides",
      eyebrow: "SILLAGE GUIDES",
      crumbs: [
        { label: "Sillage", path: "index.html" },
        { label: "Guides", path },
      ],
      body: `<p class="lead">Sillage's catalogue holds ${fmt(total)} fragrances. These ${fmt(totalGuides)} guides open it up by note, brand, family, subfamily, accord, season, occasion, vibe, concentration, performance rating, wearing condition, note pairing, seasonal family, note position, family occasion, family vibe, occasion season and side-by-side comparison — every figure counted from the catalogue itself, with no invented reviews, ratings or prices.</p>${statCards(
        Object.keys(guides).map((kind) => [
          fmt(guides[kind].length),
          `${KIND_SINGULAR[kind]} guides`,
        ]),
      )}<p class="note">A guide is only published where the catalogue has enough coverage to say something real: notes in at least ${THRESHOLDS.notes} fragrances, brands with at least ${THRESHOLDS.brands} listed scents, families with at least ${THRESHOLDS.families}, subfamilies recorded for at least ${THRESHOLDS.subfamilies}, accords prominent in at least ${THRESHOLDS.accords}, concentrations listed for at least ${THRESHOLDS.concentrations}, occasion and vibe tags that cover at most two-thirds of the catalogue so the page is not a duplicate of it (vibes also need at least ${THRESHOLDS.vibes} tagged fragrances), performance ratings and wearing conditions listed for at least ${THRESHOLDS.performance} fragrances and at most two-thirds of the catalogue, note pairings listed together by at least ${THRESHOLDS.pairings} fragrances, seasonal family overlaps of at least ${THRESHOLDS.seasonal} fragrances where the season tag covers between a fifth and three-quarters of the family, family-for-occasion overlaps of at least ${THRESHOLDS.familyOccasions} fragrances where the occasion tag covers between a fifth and three-quarters of the family, family-vibe overlaps of at least ${THRESHOLDS.familyVibes} fragrances where the vibe tag covers between a fifth and three-quarters of the family, occasion-season overlaps of at least ${THRESHOLDS.occasionSeasons} fragrances where the season tag covers between a fifth and three-quarters of the occasion set, and note positions listed for at least ${THRESHOLDS.positions} fragrances where the tier holds at most four-fifths of the note's scents. Everything else is still searchable in the app.</p>${Object.keys(
        guides,
      )
        .map((kind) => topList(kind))
        .join(
          "",
        )}<a class="cta" href="${href(path, "index.html")}#explore">Explore the full catalogue ↗</a>${methodBox({ path, total, version: catalogue.version })}`,
    }),
  );

  const titles = new Set();
  for (const [pagePath, html] of pages) {
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    if (titles.has(title)) throw new Error(`Duplicate guide title "${title}" (${pagePath})`);
    titles.add(title);
  }
  return pages;
}

export function buildSitemap(pages) {
  // Priority is structural only: the app first, then the guides hub,
  // kind hubs and individual guides. No lastmod is emitted, because
  // the catalogue carries a version hash rather than a change date and
  // an invented date would be worse than none.
  const entries = [
    { url: SITE, priority: "1.0" },
    { url: `${SITE}privacy.html`, priority: "0.3" },
    { url: `${SITE}data-notice.html`, priority: "0.3" },
    { url: `${SITE}for-brands.html`, priority: "0.3" },
    { url: `${SITE}submit-brand.html`, priority: "0.3" },
    ...[...pages.entries()]
      .filter(([, html]) => !html.includes('http-equiv="refresh"'))
      .map(([path]) => path)
      .sort()
      .map((path) => ({
      url: canonicalOf(path),
      priority: path === hubPath() ? "0.9" : path.endsWith("/index.html") ? "0.8" : "0.6",
    })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map((entry) => `  <url><loc>${entry.url}</loc><priority>${entry.priority}</priority></url>`)
    .join("\n")}\n</urlset>\n`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const catalogue = JSON.parse(
    readFileSync(join(root, "explorer/dist/catalogue-all.json"), "utf8"),
  );
  if (!Array.isArray(catalogue.fragrances) || catalogue.fragrances.length < 500) {
    throw new Error(
      "Catalogue looks too small to generate guides from; refusing to overwrite the shipped pages.",
    );
  }
  const guides = collectGuides(catalogue.fragrances);
  const photos = JSON.parse(
    readFileSync(join(root, "explorer/dist/photos.json"), "utf8"),
  );
  const pages = buildGuidePages(catalogue, guides, photos);
  const guidesDir = join(root, "explorer/dist/guides");
  rmSync(guidesDir, { recursive: true, force: true });
  for (const [path, html] of pages) {
    const target = join(root, "explorer/dist", path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html);
  }
  writeFileSync(join(root, "explorer/dist/sitemap.xml"), buildSitemap(pages));
  console.log(
    `Guides: ${pages.size} pages (${Object.entries(guides)
      .map(([kind, subjects]) => `${subjects.length} ${kind}`)
      .join(", ")}, plus hubs) ` +
      `from ${fmt(catalogue.fragrances.length)} fragrances → explorer/dist/guides/, sitemap.xml regenerated`,
  );
}
