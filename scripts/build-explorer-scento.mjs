// Generates explorer/dist/catalogue-scento.json from the imported Scento set.
//
//   node --experimental-strip-types --no-warnings scripts/build-explorer-scento.mjs
//
// Reads catalogue/imported/scento.json (written by `npm run catalogue:import`),
// drops rows that duplicate a hand-written entry in catalogue/data or a curated
// entry in explorer/dist/catalogue-extra.json (see scripts/explorer-scento.mjs
// for the duplicate rule), validates the survivors with the catalogue rules,
// and writes them sorted by id. The output is generated: do not edit it by
// hand; re-run this build instead. Run it after every catalogue import — the
// monthly refresh workflow does this, so a new Scento snapshot reaches the
// live explorer instead of stopping at catalogue/imported/.

import { readFileSync } from "node:fs";
import { writeFileAtomic } from "./atomic-write.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogueFiles, validateCatalogue, DATA_DIR } from "./catalogue-lib.mjs";
import { buildExplorerScento } from "./explorer-scento.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));

const scento = readJson("catalogue/imported/scento.json");
const core = loadCatalogueFiles(DATA_DIR).map((i) => i.entry);
const extra = readJson("explorer/dist/catalogue-extra.json");

const { entries, skipped } = buildExplorerScento({ scento, core, extra });

const errors = validateCatalogue(
  entries.map((entry) => ({ file: "catalogue-scento.json", entry })),
);
if (errors.length) {
  console.error(
    `Generated Scento catalogue has ${errors.length} problem(s):\n` +
      errors.map((e) => `  - ${e}`).join("\n"),
  );
  process.exit(1);
}

const lines = (xs) => "[\n" + xs.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n";
writeFileAtomic(join(root, "explorer/dist/catalogue-scento.json"), lines(entries));

const byReason = skipped.reduce((acc, s) => {
  acc[s.reason] = (acc[s.reason] ?? 0) + 1;
  return acc;
}, {});
console.log(
  `Scento explorer catalogue: ${entries.length} entries ` +
    `(from ${scento.length} imported, ${skipped.length} skipped: ` +
    Object.entries(byReason)
      .map(([r, n]) => `${n} ${r}`)
      .join(", ") +
    `) → explorer/dist/catalogue-scento.json`,
);
