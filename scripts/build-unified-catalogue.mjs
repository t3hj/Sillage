// One catalogue delivery path for the explorer.
//
// The sources stay separate in the repo (hand-written core, curated extra,
// generated Scento import) because they have different provenance, but the
// browser should not merge three files and hope they agree. This builds the
// single explorer/dist/catalogue-all.json the app loads first: every entry
// once, first source wins on a duplicate id (core > extra > scento, the old
// browser merge order), with a content version so a stale copy is visible.
// Generated: do not edit by hand; re-run `npm run catalogue:unified`.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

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
      if (seen.has(entry.id)) { skipped.push({ id: entry.id, source }); continue; }
      seen.add(entry.id);
      fragrances.push(entry);
    }
  }
  const version = createHash("sha1").update(JSON.stringify(fragrances)).digest("hex").slice(0, 12);
  return { version, count: fragrances.length, fragrances, skipped };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const read = (name) => JSON.parse(readFileSync(join(root, "explorer/dist", name), "utf8"));
  const { version, count, fragrances, skipped } = buildUnifiedCatalogue([
    ["core", read("catalogue.json")],
    ["extra", read("catalogue-extra.json")],
    ["scento", read("catalogue-scento.json")],
  ]);
  writeFileSync(
    join(root, "explorer/dist/catalogue-all.json"),
    JSON.stringify({ version, count, fragrances }) + "\n",
  );
  console.log(`Unified catalogue ${version}: ${count} fragrances (${skipped.length} duplicate ids skipped) → explorer/dist/catalogue-all.json`);
}
