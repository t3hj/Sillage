// Imports the Scento open dataset (CC BY 4.0) into catalogue/imported + catalogue/notes.
//
//   node scripts/import-scento.mjs              # downloads the latest snapshot from GitHub
//   node scripts/import-scento.mjs --src ./dir  # or read a local clone of Scento-com/perfume-dataset
//   node scripts/import-scento.mjs --dry-run    # diff and QA queue only, writes nothing
//
// Entries that duplicate a hand-written entry in catalogue/data (same id, or same
// brand + name) are skipped — the hand-written one wins. Output is deterministic,
// so re-running on an unchanged snapshot produces no diff.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "./atomic-write.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogueFiles, DATA_DIR } from "./catalogue-lib.mjs";
import { mapConcentration, mapMaterial, mapPerfume, normalise, parseCsv } from "./scento-map.mjs";
import { assertImportable } from "./catalogue-sources.mjs";
import { diffCatalogue, summariseDiff } from "./catalogue-diff.mjs";
import { nearDuplicatePairs, snapshotAlarms } from "./catalogue-freshness.mjs";

const RAW = "https://raw.githubusercontent.com/Scento-com/perfume-dataset/main";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "catalogue");
const srcFlag = process.argv.indexOf("--src");
const src = srcFlag > -1 ? process.argv[srcFlag + 1] : null;
const dryRun = process.argv.includes("--dry-run");

async function read(file) {
  if (src) return readFileSync(join(src, file), "utf8");
  const res = await fetch(`${RAW}/${file}`);
  if (!res.ok) throw new Error(`Could not download ${file}: HTTP ${res.status}`);
  return res.text();
}

const perfumeRows = (await read("perfumes.jsonl"))
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l));
const materialRows = parseCsv(await read("materials.csv"));
const readme = await read("README.md");
// Unattended refresh: stop if the dataset stops declaring the licence
// the registry approved, instead of importing under changed terms.
assertImportable("scento", /CC BY 4\.0/.test(readme) ? "CC BY 4.0" : "undeclared");
const snapshotDate = /snapshot \(([^)]+)\)/.exec(readme)?.[1] ?? "unknown";

const hand = loadCatalogueFiles(DATA_DIR).map((i) => i.entry);
const handIds = new Set(hand.map((f) => f.id));
// Same perfume under a different name; matching by name alone would be too loose.
const KNOWN_DUPLICATES = new Set(["hugo-boss-boss-bottled"]);
// Same perfume = same brand (allowing "Maison Margiela" ~ "Maison Margiela Fragrances")
// and same name, and the same concentration whenever both sides state one.
const sameBrand = (a, b) =>
  a === b || (Math.min(a.length, b.length) > 3 && (a.includes(b) || b.includes(a)));
const isHandWritten = (r) => {
  if (handIds.has(r.id) || KNOWN_DUPLICATES.has(r.id)) return true;
  const brand = normalise(r.house);
  const name = normalise(r.name);
  const conc = mapConcentration(r.concentration);
  return hand.some(
    (h) =>
      normalise(h.name) === name &&
      sameBrand(normalise(h.brand), brand) &&
      (!conc || !h.concentration || conc === h.concentration),
  );
};

const skipped = [];
const fragrances = [];
for (const row of perfumeRows) {
  if (isHandWritten(row)) skipped.push(row.id);
  else fragrances.push(mapPerfume(row));
}
fragrances.sort((a, b) => a.id.localeCompare(b.id));
const notes = materialRows.map(mapMaterial).sort((a, b) => a.name.localeCompare(b.name));

const previousPath = join(root, "imported", "scento.json");
const previous = existsSync(previousPath) ? JSON.parse(readFileSync(previousPath, "utf8")) : [];
if (previous.length && fragrances.length < previous.length * 0.8) {
  throw new Error(
    `Importable set shrank from ${previous.length} to ${fragrances.length}; ` +
      "refusing to shrink the catalogue without a human looking.",
  );
}
const diff = diffCatalogue(previous, fragrances);
const alarms = snapshotAlarms("Scento", previous.length, diff);
const addedEntries = fragrances.filter((entry) => diff.added.includes(entry.id));
const nearDuplicates = nearDuplicatePairs(addedEntries, [...hand, ...previous]);
for (const alarm of alarms) console.warn(`Snapshot alarm: ${alarm.reason}`);
if (nearDuplicates.length) {
  console.warn(
    `Near-duplicates queued for review (never auto-merged): ` +
      nearDuplicates.map((pair) => `${pair.candidate.id} ~ ${pair.existing.id}`).join(", "),
  );
}
if (dryRun) {
  console.log(
    `Scento snapshot ${snapshotDate} (dry run, nothing written): ${fragrances.length} importable, ` +
      `${skipped.length} skipped (hand-written), ${notes.length} notes — ${summariseDiff(diff)}; ` +
      `${alarms.length} snapshot alarms, ${nearDuplicates.length} near-duplicates queued.`,
  );
  process.exit(0);
}

const lines = (xs) => "[\n" + xs.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n";
mkdirSync(join(root, "imported"), { recursive: true });
mkdirSync(join(root, "notes"), { recursive: true });
writeFileAtomic(join(root, "imported", "scento.json"), lines(fragrances));
writeFileAtomic(join(root, "notes", "scento-notes.json"), lines(notes));
writeFileAtomic(
  join(root, "imported", "_scento-snapshot.json"),
  JSON.stringify(
    {
      source: "Scento Perfume Database",
      url: "https://www.scento.com/perfume-database",
      license: "CC BY 4.0",
      snapshotDate,
      imported: fragrances.length,
      skippedAsHandWritten: skipped,
      notes: notes.length,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `Scento snapshot ${snapshotDate}: ${fragrances.length} imported, ${skipped.length} skipped (hand-written), ${notes.length} notes — ${summariseDiff(diff)}`,
);
