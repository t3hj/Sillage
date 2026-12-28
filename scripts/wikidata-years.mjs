// Fills missing launch years from Wikidata (CC0) — enrichment only,
// never a catalogue source: Wikidata has no note pyramids, so it cannot
// add entries, and its creator fields name bottle designers and
// companies as often as perfumers, so perfumer is not taken from it.
//
//   node scripts/wikidata-years.mjs            # SPARQL query, then apply
//   node scripts/wikidata-years.mjs --src f    # or a saved SPARQL JSON reply
//   node scripts/wikidata-years.mjs --dry-run  # report only, writes nothing
//
// Existing years are corroborated, never overwritten: an item agreeing
// with the catalogue year is recorded as corroboration, and one
// disagreeing is queued as a conflict for review. Perfumer is never
// taken from Wikidata (see the registry note); a perfumer may only be
// enriched from a licensed dataset row, with perfumerSourceUrl kept
// when that source differs from the entry's own source.
//
// A year is filled only when every guard agrees:
// - the Wikidata item states a manufacturer/brand (P176) and an
//   inception year (P571), and brand + name match a catalogue entry
//   exactly after normalisation (accents/punctuation ignored, a small
//   alias map covers parent-company brand labels);
// - exactly one catalogue entry carries that brand + name, so a launch
//   year is never spread across concentrations it may not belong to;
// - every Wikidata item matching that entry states the same year
//   (duplicate items disagreeing — Shalimar 1921 vs 1925, Allure 1996
//   vs 1999 — are skipped, not guessed);
// - the entry has no year yet: existing years are never overwritten.
// The item URL is recorded as `yearSourceUrl` so the filled year keeps
// its provenance. Only the generated import files are written; the
// hand-written core and curated extra are never touched. This step is
// part of `catalogue:refresh`, after both imports and before the
// unified build, so a refresh re-applies it to fresh import files.
// Enrichment is optional next to the imports themselves: if Wikidata
// is unreachable or its reply stops looking like the query, the step
// warns and leaves the catalogue unchanged instead of failing the
// whole refresh.
import { existsSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "./atomic-write.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogueSource } from "./catalogue-sources.mjs";
import { normalise } from "./scento-map.mjs";

export const WIKIDATA_SPARQL =
  "SELECT ?item ?itemLabel ?brandLabel ?inception WHERE {" +
  " ?item wdt:P31/wdt:P279* wd:Q131746." +
  " ?item wdt:P176 ?brand." +
  " ?item wdt:P571 ?inception." +
  ' SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }';

// Wikidata brand labels that name the parent company or the full house
// name where the catalogue uses the short house name. Only unambiguous
// equivalences; the fragrance name still has to match exactly.
const BRAND_ALIASES = new Map([
  ["christiandior", "dior"],
  ["editionsdeparfumsfredericmalle", "fredericmalle"],
  ["zinodavidoffgroup", "davidoff"],
  ["yslbeauty", "yvessaintlaurent"],
]);

const brandKey = (brand) => {
  const key = normalise(brand ?? "");
  return BRAND_ALIASES.get(key) ?? key;
};

/**
 * Reduce SPARQL bindings to one record per item: label, brand label
 * and inception year. Rows without a usable label, brand or year are
 * dropped here; matching guards live in matchWikidataYears.
 */
export function wikidataYearRecords(bindings) {
  const byItem = new Map();
  for (const row of bindings ?? []) {
    const item = row?.item?.value?.replace(
      /^http:\/\/www\.wikidata\.org\//,
      "https://www.wikidata.org/",
    );
    const label = row?.itemLabel?.value?.trim();
    const brand = row?.brandLabel?.value?.trim();
    const year = /^(\d{4})-/.exec(row?.inception?.value ?? "")?.[1];
    if (!item || !label || /^Q\d+$/.test(label) || !brand || !year) continue;
    const record = byItem.get(item) ?? { item, label, brand, years: new Set() };
    record.years.add(Number(year));
    byItem.set(item, record);
  }
  return [...byItem.values()];
}

/**
 * Decide which entries gain a year. `entries` is the whole catalogue
 * (for the exactly-one-entry guard); returns { fills, corroborated,
 * conflicts, skipped } where a fill is { id, year, yearSourceUrl }.
 * Entries that already carry a year are corroborated or queued as
 * conflicts, never overwritten.
 */
export function matchWikidataYears(records, entries, { now = new Date() } = {}) {
  const byBrandName = new Map();
  for (const entry of entries) {
    const key = `${brandKey(entry.brand)}|${normalise(entry.name)}`;
    byBrandName.set(key, [...(byBrandName.get(key) ?? []), entry]);
  }
  const candidates = new Map();
  const skipped = [];
  for (const record of records) {
    const key = `${brandKey(record.brand)}|${normalise(record.label)}`;
    const hits = byBrandName.get(key) ?? [];
    if (!hits.length) continue;
    if (hits.length > 1) {
      skipped.push({ label: record.label, brand: record.brand, reason: "multiple-entries" });
      continue;
    }
    const [entry] = hits;
    const years = [...record.years].filter((y) => y >= 1800 && y <= now.getFullYear());
    if (!years.length) {
      skipped.push({ id: entry.id, reason: "implausible-year" });
      continue;
    }
    const candidate = candidates.get(entry.id) ?? { entry, years: new Set(), items: [] };
    years.forEach((y) => candidate.years.add(y));
    candidate.items.push(record.item);
    candidates.set(entry.id, candidate);
  }
  const fills = [];
  const corroborated = [];
  const conflicts = [];
  for (const { entry, years, items } of candidates.values()) {
    const sortedYears = [...years].sort((a, b) => a - b);
    const yearSourceUrl = items.sort()[0];
    if (entry.year) {
      if (sortedYears.length === 1 && sortedYears[0] === entry.year) {
        corroborated.push({ id: entry.id, year: entry.year, yearSourceUrl });
      } else {
        conflicts.push({
          id: entry.id,
          catalogueYear: entry.year,
          wikidataYears: sortedYears,
          yearSourceUrl,
          reason: "wikidata year disagrees with the catalogue; review, never auto-overwrite",
        });
      }
      continue;
    }
    if (years.size !== 1) {
      skipped.push({ id: entry.id, reason: "conflicting-years", years: sortedYears });
      continue;
    }
    fills.push({ id: entry.id, year: sortedYears[0], yearSourceUrl });
  }
  const byId = (a, b) => a.id.localeCompare(b.id);
  fills.sort(byId);
  corroborated.sort(byId);
  conflicts.sort(byId);
  return { fills, corroborated, conflicts, skipped };
}

const GENERATED_FILES = [
  "explorer/dist/catalogue-scento.json",
  "explorer/dist/catalogue-fragrance-hunter.json",
];
const ALL_FILES = [
  "explorer/dist/catalogue.json",
  "explorer/dist/catalogue-extra.json",
  ...GENERATED_FILES,
];

async function loadBindings(src, source) {
  if (src) return JSON.parse(readFileSync(src, "utf8"))?.results?.bindings;
  const url = `${source.dataUrl}?query=${encodeURIComponent(WIKIDATA_SPARQL)}&format=json`;
  const res = await fetch(url, {
    headers: {
      "user-agent": "Sillage catalogue refresh (github.com/t3hj/Sillage)",
      accept: "application/sparql-results+json",
    },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Wikidata SPARQL failed: HTTP ${res.status}`);
  return (await res.json())?.results?.bindings;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const srcFlag = process.argv.indexOf("--src");
  const src = srcFlag > -1 ? process.argv[srcFlag + 1] : null;
  const dryRun = process.argv.includes("--dry-run");
  const source = catalogueSource("wikidata");
  if (source.status !== "enrich") {
    throw new Error(`Wikidata is registered as "${source.status}", not "enrich": ${source.note}`);
  }
  try {
    const bindings = await loadBindings(src, source);
    if (!Array.isArray(bindings) || bindings.length < 50) {
      throw new Error(
        `Only ${bindings?.length ?? 0} SPARQL rows (expected 50+); shape may have changed.`,
      );
    }
    const read = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
    const catalogue = ALL_FILES.flatMap((path) => read(path));
    const records = wikidataYearRecords(bindings);
    const { fills, corroborated, conflicts, skipped } = matchWikidataYears(records, catalogue);
    if (dryRun) {
      console.log(
        `Wikidata years (dry run, nothing written): ${records.length} perfume items with brand + inception; ` +
          `${fills.length} missing years would fill (${fills.map((f) => `${f.id} ${f.year}`).join(", ") || "none"}); ` +
          `${corroborated.length} existing years corroborated; ` +
          `${conflicts.length} conflicts queued (${conflicts.map((c) => `${c.id}: catalogue ${c.catalogueYear} vs Wikidata ${c.wikidataYears.join("/")}`).join(", ") || "none"}); ` +
          `${skipped.length} skipped.`,
      );
      process.exit(0);
    }
    const fillById = new Map(fills.map((f) => [f.id, f]));
    const lines = (xs) => "[\n" + xs.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n";
    for (const path of GENERATED_FILES) {
      const entries = read(path);
      let changed = false;
      for (const entry of entries) {
        const fill = fillById.get(entry.id);
        if (fill && !entry.year) {
          entry.year = fill.year;
          entry.yearSourceUrl = fill.yearSourceUrl;
          changed = true;
        }
      }
      if (changed) writeFileAtomic(join(root, path), lines(entries));
    }
    // Snapshot records the enriched set as shipped, so re-running on an
    // already-enriched catalogue reports the same state, not zero.
    const enriched = GENERATED_FILES.flatMap((path) => read(path))
      .filter((e) => e.yearSourceUrl?.includes("wikidata.org"))
      .map((e) => ({ id: e.id, year: e.year, yearSourceUrl: e.yearSourceUrl }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const snapshotPath = join(root, "catalogue/imported/_wikidata-years-snapshot.json");
    writeFileAtomic(
      snapshotPath,
      JSON.stringify(
        {
          source: "Wikidata",
          url: source.url,
          license: source.licence,
          attribution: source.attribution,
          perfumeItemsWithBrandAndYear: records.length,
          enriched,
          corroborated,
          conflicts,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      `Wikidata years: ${records.length} perfume items with brand + inception; ` +
        `${fills.length} missing years filled (${fills.map((f) => `${f.id} ${f.year}`).join(", ") || "none"}); ` +
        `${corroborated.length} existing years corroborated; ` +
        `${conflicts.length} conflicts queued (${conflicts.map((c) => `${c.id}: catalogue ${c.catalogueYear} vs Wikidata ${c.wikidataYears.join("/")}`).join(", ") || "none"}); ` +
        `${skipped.length} skipped (${skipped.map((s) => `${s.id ?? s.label}: ${s.reason}`).join(", ") || "none"}); ` +
        `${enriched.length} enriched entries shipped.`,
    );
  } catch (error) {
    // Optional enrichment: never fail the catalogue refresh over it.
    console.warn(`Wikidata years: skipped (${error.message}); catalogue unchanged.`);
    if (!existsSync(join(root, "catalogue/imported/_wikidata-years-snapshot.json"))) {
      console.warn("Wikidata years: no previous snapshot either; years stay as imported.");
    }
  }
}
