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

export function buildUnifiedCatalogue(sources) {
  const seen = new Set();
  const fragrances = [];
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
      fragrances.push(entry);
    }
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
