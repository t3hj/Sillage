// Bottle-photo coverage report, generated from the shipped catalogue and
// photos.json so it can never drift from what users actually see.
//
//   node scripts/photo-feed/coverage.mjs [--root <repo>] [--write]
//     [--json] [--today YYYY-MM-DD]
//
// Without --write it prints the report. With --write it also writes
// docs/photo-coverage.md. The monthly refresh workflow regenerates it, so
// coverage, provenance gaps and the biggest missing brands stay visible
// without anyone maintaining a list by hand.
import { existsSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PROVENANCE_FIELDS = [
  "url",
  "source",
  "credit",
  "path",
  "width",
  "height",
  "sha256",
  "retrieved",
];
const LICENCE_FIELDS = ["sourceType", "licence"];
const STALE_DAYS = 365;

function loadJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

// The photo pipeline must see exactly what the app ships. The unified
// catalogue is the single delivery path, so it wins when present; the
// per-source files are the fallback for a tree where it has not been
// built yet. Every source file is listed here: a new catalogue source
// that is missing from this list would be invisible to photo matching
// and coverage (which is how the Fragrance Hunter entries were missed).
export const CATALOGUE_SOURCE_FILES = [
  "catalogue.json",
  "catalogue-extra.json",
  "catalogue-scento.json",
  "catalogue-fragrance-hunter.json",
];

export function loadCatalogue(root) {
  const explorerDir = join(root, "explorer", "dist");
  const unifiedPath = join(explorerDir, "catalogue-all.json");
  if (existsSync(unifiedPath)) {
    const unified = loadJson(unifiedPath);
    if (Array.isArray(unified?.fragrances) && unified.fragrances.length) {
      return unified.fragrances;
    }
  }
  const merged = new Map();
  for (const file of CATALOGUE_SOURCE_FILES) {
    const path = join(explorerDir, file);
    if (!existsSync(path)) continue;
    for (const entry of loadJson(path)) {
      if (!merged.has(entry.id)) merged.set(entry.id, entry);
    }
  }
  return [...merged.values()];
}

function countBy(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key)));
}

/**
 * Pure coverage model: catalogue entries + photos manifest + feed config.
 * Everything is computed; there are no per-fragrance lists to maintain.
 */
export function buildCoverage({ catalogue, photos, retailers = [], today }) {
  const ids = new Set(catalogue.map((entry) => entry.id));
  const withPhoto = catalogue.filter((entry) => photos[entry.id]?.path);
  const withoutPhoto = catalogue.filter((entry) => !photos[entry.id]?.path);
  const photoEntries = Object.entries(photos).filter(([, photo]) => photo?.path);
  const unavailable = Object.entries(photos).filter(([, photo]) => !photo?.path);

  const missingProvenance = photoEntries
    .filter(([, photo]) => PROVENANCE_FIELDS.some((field) => !photo[field]))
    .map(([id]) => id);
  const missingLicence = photoEntries
    .filter(([, photo]) => LICENCE_FIELDS.some((field) => !photo[field]))
    .map(([id]) => id);

  const byHash = new Map();
  for (const [id, photo] of photoEntries) {
    if (!photo.sha256) continue;
    byHash.set(photo.sha256, [...(byHash.get(photo.sha256) ?? []), id]);
  }
  const duplicateHashes = [...byHash.values()].filter((group) => group.length > 1);

  const stale = photoEntries
    .filter(([, photo]) => {
      if (!photo.retrieved || !today) return false;
      const ageDays = (Date.parse(today) - Date.parse(photo.retrieved)) / 86_400_000;
      return ageDays > STALE_DAYS;
    })
    .map(([id]) => id);

  const widths = photoEntries.map(([, photo]) => photo.width).filter(Boolean);
  const shortSides = photoEntries
    .map(([, photo]) => Math.min(photo.width ?? Infinity, photo.height ?? Infinity))
    .filter(Number.isFinite);

  return {
    generated: today ?? null,
    catalogueTotal: catalogue.length,
    withPhoto: withPhoto.length,
    withoutPhoto: withoutPhoto.length,
    coveragePercent: catalogue.length
      ? Math.round((withPhoto.length / catalogue.length) * 1000) / 10
      : 0,
    unavailableNotes: unavailable.length,
    orphanPhotos: photoEntries.filter(([id]) => !ids.has(id)).map(([id]) => id),
    bySourceType: countBy(
      photoEntries.map(([, photo]) => photo.sourceType ?? "legacy (pre-provenance)"),
    ),
    byLicence: countBy(photoEntries.map(([, photo]) => photo.licence ?? "not recorded")),
    byFormat: countBy(
      photoEntries.map(([, photo]) =>
        (photo.format ?? photo.path.split(".").pop()).replace(/^jpg$/, "jpeg"),
      ),
    ),
    smallestShortSide: shortSides.length ? Math.min(...shortSides) : null,
    medianWidth: widths.length ? widths.sort((a, b) => a - b)[Math.floor(widths.length / 2)] : null,
    missingProvenance,
    missingLicence,
    duplicateHashes,
    stale,
    topMissingBrands: countBy(withoutPhoto.map((entry) => entry.brand)).slice(0, 20),
    brandsFullyCovered: countBy(catalogue.map((entry) => entry.brand)).filter(
      ({ key }) => !withoutPhoto.some((entry) => entry.brand === key),
    ).length,
    retailers,
  };
}

export function renderCoverageMarkdown(coverage) {
  const lines = [
    "# Bottle photo coverage",
    "",
    `Generated by \`npm run photos:coverage\` from the shipped catalogue and \`explorer/dist/photos.json\`. Do not edit by hand.`,
    "",
    `- Catalogue entries: **${coverage.catalogueTotal}**`,
    `- With a verified bottle photo: **${coverage.withPhoto}** (${coverage.coveragePercent}%)`,
    `- On a designed monogram tile: **${coverage.withoutPhoto}**`,
    `- Entries with an explicit "photo unavailable" note: ${coverage.unavailableNotes}`,
    `- Brands with every entry photographed: ${coverage.brandsFullyCovered}`,
    `- Smallest photo short side: ${coverage.smallestShortSide ?? "n/a"}px; median width: ${coverage.medianWidth ?? "n/a"}px`,
    "",
    "## Sources and licences",
    "",
    "| Source type | Photos |",
    "| --- | ---: |",
    ...coverage.bySourceType.map(({ key, count }) => `| ${key} | ${count} |`),
    "",
    "| Licence recorded | Photos |",
    "| --- | ---: |",
    ...coverage.byLicence.map(({ key, count }) => `| ${key} | ${count} |`),
    "",
    "| Format | Photos |",
    "| --- | ---: |",
    ...coverage.byFormat.map(({ key, count }) => `| ${key} | ${count} |`),
    "",
    "## Provenance health",
    "",
    `- Photos missing core provenance (url/source/credit/path/dimensions/sha256/retrieved): ${coverage.missingProvenance.length}`,
    `- Photos missing licence provenance (legacy entries predate the field): ${coverage.missingLicence.length}`,
    `- Duplicate image hashes across entries: ${coverage.duplicateHashes.length}`,
    `- Photos not re-verified in over ${STALE_DAYS} days: ${coverage.stale.length}`,
    `- Orphan photos with no catalogue entry: ${coverage.orphanPhotos.length}`,
    "",
    "## Biggest gaps by brand",
    "",
    "| Brand | Entries without a photo |",
    "| --- | ---: |",
    ...coverage.topMissingBrands.map(({ key, count }) => `| ${key} | ${count} |`),
    "",
    "## Retailer feed status",
    "",
    "| Retailer | Status |",
    "| --- | --- |",
    ...coverage.retailers.map((retailer) => `| ${retailer.name} | ${retailer.status} |`),
    "",
    "Images are only added from sources Sillage is entitled to use: Awin",
    "datafeeds of advertisers that accepted Sillage into their programme,",
    "Open Beauty Facts contributor photos (CC BY-SA 3.0), and Wikimedia",
    "Commons files under CC0, public domain, CC BY or CC BY-SA. Everything",
    "else keeps the monogram tile. See `docs/bottle-images.md`.",
    "",
  ];
  return lines.join("\n");
}

function parseArgs(argv) {
  const args = { root: null, write: false, json: false, today: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--write") args.write = true;
    else if (argv[i] === "--json") args.json = true;
    else if (argv[i] === "--root") args.root = argv[++i];
    else if (argv[i] === "--today") args.today = argv[++i];
  }
  return args;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const catalogue = loadCatalogue(root);
  const photos = loadJson(join(root, "explorer", "dist", "photos.json"));
  const feedConfigPath = join(root, "scripts", "photo-feed", "feeds.example.json");
  const retailers = existsSync(feedConfigPath) ? (loadJson(feedConfigPath).retailers ?? []) : [];
  const today = args.today ?? new Date().toISOString().slice(0, 10);
  const coverage = buildCoverage({ catalogue, photos, retailers, today });
  if (args.write) {
    writeFileAtomic(join(root, "docs", "photo-coverage.md"), renderCoverageMarkdown(coverage));
  }
  console.log(args.json ? JSON.stringify(coverage, null, 1) : renderCoverageMarkdown(coverage));
}
