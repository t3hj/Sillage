// Builds the explorer's Scento catalogue from the imported dataset.
//
// Pure functions only, so they are unit-tested (see explorer/tests/
// scento-catalogue.test.mjs). The CLI that reads files and writes the output
// lives in scripts/build-explorer-scento.mjs.
//
// A row duplicates a hand-written or curated entry when it has the same id,
// or the same brand + name with the same concentration whenever both sides
// state one. Brand matching allows "Maison Margiela" ~ "Maison Margiela
// Fragrances", as in scripts/import-scento.mjs. Genuine variants stay
// distinct: an EDT and an EDP of one scent are different entries, as are a
// 2015 EDP and a 2022 Parfum under one name. Rows that duplicate each other
// inside the Scento set keep the first (lowest id); the rest are skipped.

export const normalise = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

export const sameBrand = (a, b) =>
  a === b || (Math.min(a.length, b.length) > 3 && (a.includes(b) || b.includes(a)));

/** Same perfume by the import script's rule: same brand + name, and the same concentration whenever both sides state one. */
export function samePerfume(a, b) {
  const concA = (a.concentration || "").trim();
  const concB = (b.concentration || "").trim();
  return (
    normalise(a.name) === normalise(b.name) &&
    sameBrand(normalise(a.brand), normalise(b.brand)) &&
    (!concA || !concB || concA === concB)
  );
}

const byId = (entries) => new Map(entries.map((e) => [e.id, e]));

/**
 * Filter Scento rows down to the explorer file.
 * `scento` is the generated catalogue/imported/scento.json array (already
 * deduplicated against the hand-written core by the import script, re-checked
 * here so a later core edit still wins). `core` is catalogue/data/core.json,
 * `extra` is explorer/dist/catalogue-extra.json (curated entries win).
 * Returns { entries, skipped } where skipped lists { id, reason, duplicateOf }.
 */
export function buildExplorerScento({ scento, core, extra }) {
  const coreIds = byId(core);
  const extraIds = byId(extra);
  const kept = [];
  const keptByKey = new Map();
  const skipped = [];
  const looseKey = (e) =>
    `${normalise(e.brand)}|${normalise(e.name)}|${normalise(e.concentration || "")}`;
  for (const row of [...scento].sort((a, b) => a.id.localeCompare(b.id))) {
    if (coreIds.has(row.id)) {
      skipped.push({ id: row.id, reason: "core-id", duplicateOf: row.id });
      continue;
    }
    if (extraIds.has(row.id)) {
      skipped.push({ id: row.id, reason: "extra-id", duplicateOf: row.id });
      continue;
    }
    const coreMatch = core.find((h) => samePerfume(row, h));
    if (coreMatch) {
      skipped.push({ id: row.id, reason: "core-match", duplicateOf: coreMatch.id });
      continue;
    }
    const extraMatch = extra.find((x) => samePerfume(row, x));
    if (extraMatch) {
      skipped.push({ id: row.id, reason: "extra-match", duplicateOf: extraMatch.id });
      continue;
    }
    const key = looseKey(row);
    if (keptByKey.has(key)) {
      skipped.push({ id: row.id, reason: "internal-duplicate", duplicateOf: keptByKey.get(key) });
      continue;
    }
    keptByKey.set(key, row.id);
    kept.push(row);
  }
  return { entries: kept, skipped };
}
