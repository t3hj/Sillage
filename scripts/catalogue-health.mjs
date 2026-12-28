// Catalogue health report, generated from the shipped catalogue, the
// photo manifest, the source snapshot records and the shipped payload
// sizes, so coverage and gaps are visible without reading test baselines.
//
//   node scripts/catalogue-health.mjs [--root <repo>] [--write]
//     [--json] [--strict]
//
// Without --write it prints the report. With --write it also writes
// docs/catalogue-health.md (the weekly refresh does this). The markdown
// is a pure function of the shipped data — no generated date, no ages —
// so an unchanged catalogue produces no diff and no empty pull request.
// --strict exits non-zero on hard problems (duplicate ids or aliases,
// orphan or duplicated photos, missing core photo provenance, an entry
// sourced from an off-limits database, a source
// snapshot declaring an unexpected licence); the refresh workflow runs
// it so a bad import fails there instead of reaching a pull request.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { writeFileAtomic } from "./atomic-write.mjs";
import { buildCoverage, loadCatalogue } from "./photo-feed/coverage.mjs";

// Optional fields whose absence is a known, tracked gap rather than a
// schema error. The contract test ratchets most of these; this report
// shows the current numbers and where they sit.
export const GAP_FIELDS = [
  "concentration",
  "year",
  "subfamily",
  "perfumer",
  "gender",
  "popularity",
  "sourceUrl",
];
const EMPTY_LIST_FIELDS = ["topNotes", "middleNotes", "baseNotes", "seasons", "timeOfDay", "vibes"];

// Gzip budgets for the shipped catalogue payloads (level 9, what GitHub
// Pages serves). The index is the first-paint file, so it gets the
// tightest headroom over its current size; details load lazily and the
// unified file is the contract/fallback copy. Crossing a budget is a
// warning to review, not a failure: catalogue growth is the point, but
// it should never silently double the first paint.
export const PAYLOAD_BUDGETS = {
  "catalogue-index.json": 150_000,
  "catalogue-details.json": 150_000,
  "catalogue-all.json": 300_000,
  "photos.json": 40_000,
};

const EXPECTED_SNAPSHOT_LICENCES = ["CC BY 4.0", "CC0"];

function normalise(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function countBy(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key)));
}

function duplicateGroups(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), item.id]);
  }
  return [...groups.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([key, ids]) => ({ key, ids: ids.sort() }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * Pure health model. `snapshots` are the parsed catalogue/imported
 * _*-snapshot.json records with a `file` name; `payloads` are
 * { name, bytes, gzipBytes } for the shipped JSON files.
 */
export function buildCatalogueHealth({ catalogue, photos, snapshots = [], payloads = [], today }) {
  const coverage = buildCoverage({ catalogue, photos, today });
  const ids = new Set(catalogue.map((entry) => entry.id));
  const aliases = catalogue.flatMap((entry) =>
    (entry.aliases ?? []).map((alias) => ({ id: entry.id, alias })),
  );

  const gaps = {};
  for (const field of GAP_FIELDS) {
    gaps[field] = catalogue.filter((entry) => !entry[field]).length;
  }
  for (const field of EMPTY_LIST_FIELDS) {
    gaps[field] = catalogue.filter((entry) => !entry[field]?.length).length;
  }

  const noteCounts = catalogue.map(
    (entry) =>
      (entry.topNotes?.length ?? 0) +
      (entry.middleNotes?.length ?? 0) +
      (entry.baseNotes?.length ?? 0),
  );
  const years = catalogue.map((entry) => entry.year).filter(Number.isInteger);

  const duplicates = {
    ids: duplicateGroups(catalogue, (entry) => entry.id),
    aliases: duplicateGroups(aliases, (entry) => entry.alias),
    aliasCollisions: [
      ...new Set(aliases.filter(({ alias }) => ids.has(alias)).map(({ alias }) => alias)),
    ].sort(),
    // Same house, same name, same stated concentration twice is the same
    // perfume listed twice; different concentrations are real variants.
    brandNameConcentration: duplicateGroups(catalogue, (entry) =>
      [normalise(entry.brand), normalise(entry.name), normalise(entry.concentration)].join("|"),
    ),
  };

  const snapshotHealth = snapshots.map((snapshot) => ({
    file: snapshot.file,
    source: snapshot.source ?? null,
    licence: snapshot.license ?? snapshot.licence ?? null,
    snapshotDate: snapshot.snapshotDate ?? null,
    imported: snapshot.imported ?? snapshot.enriched?.length ?? null,
    canonicalRows: snapshot.canonicalRows ?? null,
  }));

  const payloadHealth = payloads.map((payload) => ({
    ...payload,
    budget: PAYLOAD_BUDGETS[payload.name] ?? null,
    overBudget:
      PAYLOAD_BUDGETS[payload.name] !== undefined &&
      payload.gzipBytes > PAYLOAD_BUDGETS[payload.name],
  }));

  const prohibitedSource = catalogue.filter(
    (entry) =>
      /fragrantica|parfumo/i.test(entry.source ?? "") ||
      /fragrantica|parfumo/i.test(entry.sourceUrl ?? ""),
  );
  const problems = [];
  if (prohibitedSource.length) {
    problems.push(
      `${prohibitedSource.length} entr${prohibitedSource.length === 1 ? "y" : "ies"} sourced from an off-limits database (${prohibitedSource.map((entry) => entry.id).join(", ")})`,
    );
  }
  if (duplicates.ids.length) problems.push(`${duplicates.ids.length} duplicate catalogue id(s)`);
  if (duplicates.aliases.length) problems.push(`${duplicates.aliases.length} duplicate alias(es)`);
  if (duplicates.aliasCollisions.length) {
    problems.push(`${duplicates.aliasCollisions.length} alias(es) colliding with a catalogue id`);
  }
  if (duplicates.brandNameConcentration.length) {
    problems.push(
      `${duplicates.brandNameConcentration.length} perfume(s) listed twice (brand + name + concentration)`,
    );
  }
  if (coverage.orphanPhotos.length) {
    problems.push(`${coverage.orphanPhotos.length} orphan photo(s) with no catalogue entry`);
  }
  if (coverage.duplicateHashes.length) {
    problems.push(`${coverage.duplicateHashes.length} duplicated photo image(s) across entries`);
  }
  if (coverage.missingProvenance.length) {
    problems.push(`${coverage.missingProvenance.length} photo(s) missing core provenance`);
  }
  for (const snapshot of snapshotHealth) {
    if (!EXPECTED_SNAPSHOT_LICENCES.includes(snapshot.licence)) {
      problems.push(
        `snapshot ${snapshot.file} declares licence ${JSON.stringify(snapshot.licence)}, expected one of ${EXPECTED_SNAPSHOT_LICENCES.join(", ")}`,
      );
    }
  }

  const warnings = [];
  for (const payload of payloadHealth) {
    if (payload.overBudget) {
      warnings.push(
        `${payload.name} is ${payload.gzipBytes} bytes gzipped, over its ${payload.budget} budget`,
      );
    }
  }
  if (coverage.missingLicence.length) {
    warnings.push(
      `${coverage.missingLicence.length} legacy photo(s) predate licence provenance fields`,
    );
  }

  return {
    catalogueTotal: catalogue.length,
    brands: new Set(catalogue.map((entry) => entry.brand)).size,
    bySource: countBy(catalogue.map((entry) => entry.source ?? "(none)")),
    byConcentration: countBy(catalogue.map((entry) => entry.concentration ?? "(not stated)")),
    gaps,
    notes: {
      none: noteCounts.filter((count) => count === 0).length,
      one: noteCounts.filter((count) => count === 1).length,
      two: noteCounts.filter((count) => count === 2).length,
      threeToFive: noteCounts.filter((count) => count >= 3 && count <= 5).length,
      sixPlus: noteCounts.filter((count) => count >= 6).length,
    },
    estimatedEntries: catalogue.filter((entry) => entry.estimated?.length).length,
    estimatedFields: countBy(catalogue.flatMap((entry) => entry.estimated ?? [])),
    years: years.length
      ? { known: years.length, earliest: Math.min(...years), latest: Math.max(...years) }
      : { known: 0, earliest: null, latest: null },
    duplicates,
    photos: {
      withPhoto: coverage.withPhoto,
      withoutPhoto: coverage.withoutPhoto,
      coveragePercent: coverage.coveragePercent,
      missingProvenance: coverage.missingProvenance.length,
      missingLicence: coverage.missingLicence.length,
      duplicateHashes: coverage.duplicateHashes.length,
      orphanPhotos: coverage.orphanPhotos.length,
      topMissingBrands: coverage.topMissingBrands.slice(0, 10),
    },
    snapshots: snapshotHealth,
    payloads: payloadHealth,
    problems,
    warnings,
  };
}

const table = (headers, rows) => [
  `| ${headers.join(" | ")} |`,
  `| ${headers.map((_, i) => (i === 0 ? "---" : "---:")).join(" | ")} |`,
  ...rows,
];

export function renderCatalogueHealthMarkdown(health) {
  const lines = [
    "# Catalogue health",
    "",
    "Generated by `npm run catalogue:health` from the shipped catalogue,",
    "`explorer/dist/photos.json`, the source snapshot records in",
    "`catalogue/imported/` and the shipped payload sizes. Do not edit by hand.",
    "Photo detail lives in [photo-coverage.md](photo-coverage.md); how the",
    "catalogue grows is in [catalogue-pipeline.md](catalogue-pipeline.md).",
    "",
    `- Catalogue entries: **${health.catalogueTotal}** across ${health.brands} brands`,
    `- With a verified bottle photo: **${health.photos.withPhoto}** (${health.photos.coveragePercent}%); on a monogram tile: ${health.photos.withoutPhoto}`,
    `- Entries with estimated fields: ${health.estimatedEntries}`,
    `- Launch year known: ${health.years.known} (${health.years.earliest ?? "n/a"}–${health.years.latest ?? "n/a"})`,
    `- Hard problems: ${health.problems.length ? health.problems.join("; ") : "none"}`,
    `- Warnings: ${health.warnings.length ? health.warnings.join("; ") : "none"}`,
    "",
    "## Entries by source",
    "",
    ...table(
      ["Source", "Entries"],
      health.bySource.map(({ key, count }) => `| ${key} | ${count} |`),
    ),
    "",
    "## Source snapshots",
    "",
    ...table(
      ["Snapshot", "Licence", "Snapshot date", "Imported"],
      health.snapshots.map(
        (snapshot) =>
          `| ${snapshot.source ?? snapshot.file} | ${snapshot.licence ?? "not recorded"} | ${snapshot.snapshotDate ?? "not recorded"} | ${snapshot.imported ?? "n/a"} |`,
      ),
    ),
    "",
    "## Known gaps",
    "",
    "Entries missing each optional field. These may only shrink without a",
    "reviewed baseline change (see the catalogue contract test); unknown",
    "values stay empty rather than being guessed.",
    "",
    ...table(
      ["Field", "Missing"],
      Object.entries(health.gaps).map(([field, count]) => `| ${field} | ${count} |`),
    ),
    "",
    "## Notes per entry",
    "",
    ...table(
      ["Notes", "Entries"],
      [
        `| 0 | ${health.notes.none} |`,
        `| 1 | ${health.notes.one} |`,
        `| 2 | ${health.notes.two} |`,
        `| 3–5 | ${health.notes.threeToFive} |`,
        `| 6+ | ${health.notes.sixPlus} |`,
      ],
    ),
    "",
    "## Concentrations",
    "",
    ...table(
      ["Concentration", "Entries"],
      health.byConcentration.map(({ key, count }) => `| ${key} | ${count} |`),
    ),
    "",
    "## Duplicates and photo provenance",
    "",
    `- Duplicate ids: ${health.duplicates.ids.length}`,
    `- Duplicate aliases: ${health.duplicates.aliases.length}; aliases colliding with an id: ${health.duplicates.aliasCollisions.length}`,
    `- Same brand + name + concentration listed twice: ${health.duplicates.brandNameConcentration.length}`,
    `- Photos missing core provenance: ${health.photos.missingProvenance}`,
    `- Photos missing licence provenance (legacy): ${health.photos.missingLicence}`,
    `- Duplicate photo hashes: ${health.photos.duplicateHashes}; orphan photos: ${health.photos.orphanPhotos}`,
    "",
    "## Biggest photo gaps by brand",
    "",
    ...table(
      ["Brand", "Entries without a photo"],
      health.photos.topMissingBrands.map(({ key, count }) => `| ${key} | ${count} |`),
    ),
    "",
    "## Shipped payloads",
    "",
    ...table(
      ["File", "Bytes", "Gzip bytes", "Gzip budget"],
      health.payloads.map(
        (payload) =>
          `| ${payload.name} | ${payload.bytes} | ${payload.gzipBytes} | ${payload.budget ?? "n/a"}${payload.overBudget ? " (over)" : ""} |`,
      ),
    ),
    "",
  ];
  return lines.join("\n");
}

function parseArgs(argv) {
  const args = { root: null, write: false, json: false, strict: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--write") args.write = true;
    else if (argv[i] === "--json") args.json = true;
    else if (argv[i] === "--strict") args.strict = true;
    else if (argv[i] === "--root") args.root = argv[++i];
  }
  return args;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..");
  const catalogue = loadCatalogue(root);
  const photos = JSON.parse(readFileSync(join(root, "explorer", "dist", "photos.json"), "utf8"));
  const importedDir = join(root, "catalogue", "imported");
  const snapshots = existsSync(importedDir)
    ? readdirSync(importedDir)
        .filter((file) => file.startsWith("_") && file.endsWith("-snapshot.json"))
        .sort()
        .map((file) => ({
          file,
          ...JSON.parse(readFileSync(join(importedDir, file), "utf8")),
        }))
    : [];
  const payloads = Object.keys(PAYLOAD_BUDGETS)
    .map((name) => {
      const path = join(root, "explorer", "dist", name);
      if (!existsSync(path)) return null;
      const bytes = readFileSync(path);
      return { name, bytes: bytes.length, gzipBytes: gzipSync(bytes, { level: 9 }).length };
    })
    .filter(Boolean);
  const health = buildCatalogueHealth({
    catalogue,
    photos,
    snapshots,
    payloads,
    today: new Date().toISOString().slice(0, 10),
  });
  if (args.write) {
    writeFileAtomic(
      join(root, "docs", "catalogue-health.md"),
      renderCatalogueHealthMarkdown(health),
    );
  }
  console.log(args.json ? JSON.stringify(health, null, 1) : renderCatalogueHealthMarkdown(health));
  if (args.strict && health.problems.length) {
    console.error(`Catalogue health: ${health.problems.join("; ")}`);
    process.exit(1);
  }
}
