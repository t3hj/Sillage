// One catalogue delivery path for the explorer, split for first paint.
//
// The sources stay separate in the repo (hand-written core, curated extra,
// generated Scento import) because they have different provenance, but the
// browser should not merge three files and hope they agree. This builds:
//   catalogue-all.json     every field, every entry once (contract/fallback)
//   catalogue-index.json   only the fields browsing, search, ranking and
//                          recommendations read — the file the app loads first
//   catalogue-details.json the fields only a scent's detail view reads
//                          (description, source link, year, estimate flags),
//                          fetched lazily/idly after first render
// First source wins on a duplicate id (core > extra > scento > fragrance-hunter, the old
// browser merge order), with a content version so a stale copy is visible.
// The descriptions alone were ~42% of the unified file's gzip size, so the
// split roughly halves the catalogue bytes on the critical path while the
// detail file still precaches for offline use.
// Generated: do not edit by hand; re-run `npm run catalogue:unified`.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { writeFileAtomic } from "./atomic-write.mjs";
import { join, dirname } from "node:path";
import { ESTIMATED_FIELDS, GUIDANCE_VOCAB, normalise } from "../explorer/dist/engine.mjs";
import { fileURLToPath } from "node:url";

// Fields no list, search, filter or ranking path reads. Keep this list in
// step with explorer/dist/app.js and search.mjs: year (year filter and
// newest/oldest sort) and perfumer (search text) must stay in the index
// or those controls silently see an empty field until the details file
// happens to load. Popularity stays here only because choosing the
// popularity sort explicitly loads the details first (app.js). What belongs here is
// detail-dialog-only data (description, sourceUrl, profileOrigin,
// estimated) plus catalogue fields the explorer does not display at all.
export const DETAIL_FIELDS = [
  "description",
  "source",
  "sourceUrl",
  "profileOrigin",
  "identitySourceUrl",
  "estimated",
  "yearSourceUrl",
  "perfumerSourceUrl",
  "performance",
  "gender",
  "popularity",
];

const NOTE_TIERS = ["topNotes", "middleNotes", "baseNotes"];

// Source note lists arrive with three presentation defects the profile
// then shows verbatim: the same note twice in one tier ("Mandarin,
// Mandarin"), one note split across casings ("Woody notes" / "Woody
// Notes", which also splits guide and facet counts), and flat note
// lists dumped into the middle tier with no flat flag, which render as
// a pyramid with two "Not supplied" tiers. Normalise here, in the one
// delivery path, so every refresh keeps the fix: dedupe within a tier
// (a note repeated across tiers is legitimate and stays), rewrite each
// note to its majority casing across the catalogue, and flag a
// single-tier list as flat so it is presented as key notes with no
// invented order. Source files keep their original provenance.
// Source names also arrive with listing punctuation stuck on the end
// ("Amber Musk :", "Devotion Intense, .", "Si Eau de Toilette - .",
// "Seductive Homme,") and subfamilies split across casings
// ("Fresh Woody" / "Fresh woody"), which splits facet and guide counts
// the same way note casings did. Strip only the trailing dirt — real
// punctuation in a name ("R.E.M.", "Mmmm...") stays — and rewrite
// subfamilies to majority casing. A multi-word name shouted in full
// caps ("LA ROSA POUR FEMME") is listing casing, not styling, and is
// title-cased; short forms that really are caps ("9 PM", "212 VIP",
// single-word "MYSLF") stay as they are.
// One house under two source names splits its facet row, its guide
// page and its brand filter in half (Rabanne 22 / Paco Rabanne 13,
// Kilian 10 / Kilian Paris 16, Jo Malone 5 / Jo Malone London 14,
// Maison Margiela 1 / Maison Margiela Fragrances 16). Canonicalise to
// the longest recognised form so every search token people type
// ("paco", "kilian", "jo malone", "margiela") still matches. A real
// sub-line (Lattafa Pride) is not an alias and stays separate.
const BRAND_ALIASES = {
  Rabanne: "Paco Rabanne",
  Kilian: "Kilian Paris",
  "Jo Malone": "Jo Malone London",
  "Maison Margiela": "Maison Margiela Fragrances",
};

const cleanDisplayName = (name) => {
  if (typeof name !== "string") return name;
  const cleaned = name
    .replace(/\s+/g, " ")
    .replace(/\s+:\s*$|\s*,\s*\.\s*$|\s+-\s*\.\s*$|[,;]\s*$/, "")
    .trim();
  const words = cleaned.split(" ");
  const titled = words.length >= 3 &&
      words.every((word) => /^[A-ZÀ-Þ'’-]+$/.test(word)) &&
      cleaned === cleaned.toUpperCase()
    ? words.map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(" ")
    : cleaned;
  // A trailing roman numeral title-cased by the source ("Note Di
  // Colonia Iii", "Alexandria Ii") is an edition number, not a word.
  return titled.replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)$/,
    (numeral) => numeral.toUpperCase());
};

export function normaliseNotes(fragrances) {
  // One house, one spelling. Sources split ten houses by accent,
  // spacing and punctuation alone (Hermès 10 / Hermes 10, Dolce &
  // Gabbana 15 / Dolce&Gabbana 13, Frédéric Malle 16 / Frederic
  // Malle 8…), so cards, brand sort and guide listings disagreed
  // with the merged brand facet about the house's own name. Rewrite
  // to the commonest spelling; a tie keeps the accented form, the
  // one a source bothered to typeset.
  const brandForms = new Map();
  for (const entry of fragrances) {
    const brand = BRAND_ALIASES[entry.brand] || entry.brand;
    if (typeof brand !== "string" || !brand.trim()) continue;
    const key = normalise(brand);
    if (!key) continue;
    if (!brandForms.has(key)) brandForms.set(key, new Map());
    const forms = brandForms.get(key);
    forms.set(brand, (forms.get(brand) || 0) + 1);
  }
  const accented = (form) => /[^\x00-\x7F]/.test(form) ? 1 : 0;
  const brandCanonical = new Map(
    [...brandForms].map(([key, forms]) => [
      key,
      [...forms].sort((a, b) => b[1] - a[1]
        || accented(b[0]) - accented(a[0])
        || a[0].localeCompare(b[0]))[0][0],
    ]),
  );
  const subfamilyForms = new Map();
  for (const entry of fragrances) {
    if (typeof entry.subfamily !== "string" || !entry.subfamily) continue;
    const key = entry.subfamily.toLowerCase();
    if (!subfamilyForms.has(key)) subfamilyForms.set(key, new Map());
    const forms = subfamilyForms.get(key);
    forms.set(entry.subfamily, (forms.get(entry.subfamily) || 0) + 1);
  }
  const subfamilyCanonical = new Map(
    [...subfamilyForms].map(([key, forms]) => [
      key,
      [...forms].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
    ]),
  );
  const casing = new Map();
  for (const entry of fragrances) {
    for (const tier of NOTE_TIERS) {
      for (const note of entry[tier] || []) {
        const key = note.toLowerCase();
        if (!casing.has(key)) casing.set(key, new Map());
        const forms = casing.get(key);
        forms.set(note, (forms.get(note) || 0) + 1);
      }
    }
  }
  const canonical = new Map(
    [...casing].map(([key, forms]) => [
      key,
      [...forms].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
    ]),
  );
  return fragrances.map((entry) => {
    const cleaned = {
      ...entry,
      name: cleanDisplayName(entry.name),
      ...(typeof entry.brand === "string" && brandCanonical.has(normalise(BRAND_ALIASES[entry.brand] || entry.brand))
        ? { brand: brandCanonical.get(normalise(BRAND_ALIASES[entry.brand] || entry.brand)) }
        : {}),
      ...(typeof entry.subfamily === "string" && entry.subfamily
        ? { subfamily: subfamilyCanonical.get(entry.subfamily.toLowerCase()) || entry.subfamily }
        : {}),
    };
    // A source placeholder is not a subfamily: "Not supplied" printed
    // as scent character on the card, joined the family facet as a
    // value and matched search. Missing stays missing.
    if (typeof cleaned.subfamily === "string"
      && /^(not supplied|unknown|n\/?a)$/i.test(cleaned.subfamily.trim())) {
      delete cleaned.subfamily;
    }
    if (!NOTE_TIERS.some((tier) => Array.isArray(entry[tier]))) return cleaned;
    const next = { ...cleaned };
    let filled = 0;
    for (const tier of NOTE_TIERS) {
      if (!Array.isArray(entry[tier])) continue;
      const seen = new Set();
      next[tier] = entry[tier]
        .map((note) => canonical.get(note.toLowerCase()) || note)
        .filter((note) => {
          const key = note.toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      if (next[tier].length) filled += 1;
    }
    if (filled === 1) next.notesAreFlat = true;
    else if (next.notesAreFlat === false) delete next.notesAreFlat;
    return next;
  });
}

export function buildUnifiedCatalogue(sources) {
  const seen = new Set();
  const kept = [];
  const skipped = [];
  for (const [source, entries] of sources) {
    if (!Array.isArray(entries)) throw new Error(`${source} catalogue is not a list`);
    for (const entry of entries) {
      if (!entry || typeof entry.id !== "string" || !entry.id) {
        throw new Error(`${source} catalogue has an entry without an id`);
      }
      if (seen.has(entry.id)) {
        skipped.push({ id: entry.id, source });
        continue;
      }
      seen.add(entry.id);
      kept.push(entry);
    }
  }
  const normalised = normaliseNotes(kept);
  // The same scent can arrive from two sources under ids that differ
  // only by slug punctuation (Kilian Love, Don't Be Shy as both
  // kilian-love-dont-be-shy and kilian-love-don-t-be-shy, identical
  // notes) — invisible while the sources also spelled the house
  // differently. Same canonical brand, name, concentration and note
  // set is one scent listed twice: keep the higher-priority source
  // and keep the dropped id as an alias so saved bottles and shared
  // links still resolve. Same name with different notes (a men's and
  // women's edition) is not a duplicate and stays.
  const dupeKey = (entry) => {
    const squash = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    const notes = NOTE_TIERS.flatMap((tier) => entry[tier] || [])
      .map(squash).sort().join(",");
    return [squash(entry.brand), squash(entry.name), squash(entry.concentration), notes].join("|");
  };
  const byDupeKey = new Map();
  const fragrances = [];
  for (const entry of normalised) {
    const key = dupeKey(entry);
    const keptEntry = byDupeKey.get(key);
    if (keptEntry) {
      keptEntry.aliases = [...new Set([...(keptEntry.aliases || []), entry.id])];
      skipped.push({ id: entry.id, source: "duplicate of " + keptEntry.id });
      continue;
    }
    byDupeKey.set(key, entry);
    fragrances.push(entry);
  }
  const version = createHash("sha1").update(JSON.stringify(fragrances)).digest("hex").slice(0, 12);
  return { version, count: fragrances.length, fragrances, skipped };
}

export function splitCatalogue(fragrances) {
  const detailFields = new Set(DETAIL_FIELDS);
  const index = [];
  const details = {};
  for (const entry of fragrances) {
    const slim = {};
    const detail = {};
    for (const [field, value] of Object.entries(entry)) {
      if (detailFields.has(field)) detail[field] = value;
      else slim[field] = value;
    }
    // Honesty flags ride in the index as a bitmask so estimated
    // guidance is labelled at first paint, not after the lazy
    // details file arrives. See estimatedFields in engine.mjs.
    // Guidance arrays ship as bitmasks over GUIDANCE_VOCAB; the app
    // expands them back at load (expandGuidance in engine.mjs). An
    // unknown value fails the build rather than vanishing silently.
    for (const [field, vocab] of Object.entries(GUIDANCE_VOCAB)) {
      if (!Array.isArray(slim[field])) continue;
      slim[field] = slim[field].reduce((mask, value) => {
        const at = vocab.indexOf(value);
        if (at < 0) throw new Error(`${entry.id}: unknown ${field} value "${value}"`);
        return mask | (1 << at);
      }, 0);
    }
    if (Array.isArray(entry.estimated) && entry.estimated.length) {
      slim.est = entry.estimated.reduce(
        (mask, field) => mask | (1 << ESTIMATED_FIELDS.indexOf(field)), 0);
    }
    index.push(slim);
    details[entry.id] = detail;
  }
  return { index, details };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const read = (name) => JSON.parse(readFileSync(join(root, "explorer/dist", name), "utf8"));
  const write = (name, value) =>
    writeFileAtomic(join(root, "explorer/dist", name), JSON.stringify(value) + "\n");
  const { version, count, fragrances, skipped } = buildUnifiedCatalogue([
    ["core", read("catalogue.json")],
    ["extra", read("catalogue-extra.json")],
    ["scento", read("catalogue-scento.json")],
    ["fragrance-hunter", read("catalogue-fragrance-hunter.json")],
  ]);
  const { index, details } = splitCatalogue(fragrances);
  write("catalogue-all.json", { version, count, fragrances });
  write("catalogue-index.json", { version, count, fragrances: index });
  write("catalogue-details.json", { version, count, details });
  console.log(
    `Unified catalogue ${version}: ${count} fragrances (${skipped.length} duplicate ids skipped) → catalogue-all.json, catalogue-index.json, catalogue-details.json`,
  );
}
