// Imports the Fragrance Hunter notes dataset (CC BY 4.0) — the second
// catalogue source, alongside Scento.
//
//   node --experimental-strip-types scripts/import-fragrance-hunter.mjs
//   node --experimental-strip-types scripts/import-fragrance-hunter.mjs --src ./dataset.json
//   node --experimental-strip-types scripts/import-fragrance-hunter.mjs --dry-run
//     diff and QA queue only, writes nothing
//
// The dataset is a dated snapshot at a stable URL; later versions carry
// their own date. The import is defensive because it runs unattended on
// a schedule: it aborts (writing nothing) if the declared licence no
// longer matches the source registry, if the payload stops looking like
// the dataset it claims to be, if the importable set shrinks sharply
// against the previous snapshot, or if any mapped entry fails catalogue
// validation. Entries the catalogue already carries — hand-written core,
// curated extra or Scento — always win; see fragrance-hunter-map.mjs.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "./atomic-write.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { validateCatalogue } from "./catalogue-lib.mjs";
import { assertImportable } from "./catalogue-sources.mjs";
import { diffCatalogue, summariseDiff } from "./catalogue-diff.mjs";
import { buildFragranceHunter } from "./fragrance-hunter-map.mjs";
import { nearDuplicatePairs, snapshotAlarms } from "./catalogue-freshness.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcFlag = process.argv.indexOf("--src");
const src = srcFlag > -1 ? process.argv[srcFlag + 1] : null;
const dryRun = process.argv.includes("--dry-run");

const source = assertImportable("fragrance-hunter");

async function loadDataset() {
  if (src) return JSON.parse(readFileSync(src, "utf8"));
  const res = await fetch(source.dataUrl, {
    headers: { "user-agent": "Sillage catalogue refresh (github.com/t3hj/Sillage)" },
  });
  if (!res.ok) throw new Error(`Could not download dataset: HTTP ${res.status}`);
  return res.json();
}

const dataset = await loadDataset();
assertImportable("fragrance-hunter", dataset.license ?? dataset.licenseName);

const rows = dataset.rows;
if (!Array.isArray(rows)) throw new Error("Dataset has no rows array; refusing to import.");
const canonical = rows.filter((r) => r.canonicalRow);
if (canonical.length < 500) {
  throw new Error(
    `Only ${canonical.length} canonical rows (expected 500+); ` +
      "the dataset shape may have changed. Refusing to import.",
  );
}
const snapshotDate = dataset.snapshotGeneratedAt ?? dataset.temporalCoverage ?? "unknown";
const noteLabels = new Map((dataset.notesIndex ?? []).map((n) => [n.noteSlug, n.displayName]));

const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const existing = [
  ...readJson("explorer/dist/catalogue.json"),
  ...readJson("explorer/dist/catalogue-extra.json"),
  ...readJson("explorer/dist/catalogue-scento.json"),
];

const { entries, skipped } = buildFragranceHunter({ rows, existing, noteLabels });

const errors = validateCatalogue(
  entries.map((entry) => ({ file: "fragrance-hunter.json", entry })),
);
if (errors.length) {
  throw new Error(
    `Mapped entries failed validation:\n${errors
      .slice(0, 20)
      .map((e) => `  - ${e}`)
      .join("\n")}`,
  );
}

const importedPath = join(root, "catalogue/imported/fragrance-hunter.json");
const previous = existsSync(importedPath) ? JSON.parse(readFileSync(importedPath, "utf8")) : [];
if (previous.length && entries.length < previous.length * 0.8) {
  throw new Error(
    `Importable set shrank from ${previous.length} to ${entries.length}; ` +
      "refusing to shrink the catalogue without a human looking.",
  );
}
const diff = diffCatalogue(previous, entries);
const alarms = snapshotAlarms("Fragrance Hunter", previous.length, diff);
const addedEntries = entries.filter((entry) => diff.added.includes(entry.id));
const nearDuplicates = nearDuplicatePairs(addedEntries, [...existing, ...previous]);
for (const alarm of alarms) console.warn(`Snapshot alarm: ${alarm.reason}`);
if (nearDuplicates.length) {
  console.warn(
    `Near-duplicates queued for review (never auto-merged): ` +
      nearDuplicates.map((pair) => `${pair.candidate.id} ~ ${pair.existing.id}`).join(", "),
  );
}
if (dryRun) {
  console.log(
    `Fragrance Hunter snapshot ${snapshotDate} (dry run, nothing written): ${entries.length} importable ` +
      `(${canonical.length} canonical rows, ${skipped.length} skipped) — ${summariseDiff(diff)}; ` +
      `${alarms.length} snapshot alarms, ${nearDuplicates.length} near-duplicates queued.`,
  );
  process.exit(0);
}

const lines = (xs) => "[\n" + xs.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n";
mkdirSync(join(root, "catalogue/imported"), { recursive: true });
writeFileAtomic(importedPath, lines(entries));
writeFileAtomic(join(root, "explorer/dist/catalogue-fragrance-hunter.json"), lines(entries));
writeFileAtomic(
  join(root, "catalogue/imported/_fragrance-hunter-snapshot.json"),
  JSON.stringify(
    {
      source: "Fragrance Hunter notes dataset",
      url: source.url,
      license: source.licence,
      attribution: dataset.attribution ?? source.attribution,
      snapshotDate,
      canonicalRows: canonical.length,
      imported: entries.length,
      skipped: skipped.reduce((acc, s) => {
        acc[s.reason] = (acc[s.reason] ?? 0) + 1;
        return acc;
      }, {}),
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `Fragrance Hunter snapshot ${snapshotDate}: ${entries.length} imported ` +
    `(${canonical.length} canonical rows, ${skipped.length} skipped) — ${summariseDiff(diff)}`,
);
