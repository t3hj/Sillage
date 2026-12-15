import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import {
  buildCatalogueHealth,
  renderCatalogueHealthMarkdown,
} from "../../scripts/catalogue-health.mjs";
import { loadCatalogue } from "../../scripts/photo-feed/coverage.mjs";

// Catalogue health: gaps, duplicates, snapshot licences and payload
// budgets computed from the shipped files, so a refresh that regresses
// any of them is visible in docs/catalogue-health.md and, for hard
// problems, fails the refresh workflow under --strict.

const entry = (overrides = {}) => ({
  id: "dior-one",
  brand: "Dior",
  name: "One",
  concentration: "Eau de Parfum",
  source: "Scento",
  sourceUrl: "https://example.test/one",
  topNotes: ["Bergamot"],
  middleNotes: ["Rose"],
  baseNotes: ["Musk"],
  seasons: ["Spring"],
  timeOfDay: ["Day"],
  vibes: ["Fresh"],
  ...overrides,
});

const photo = (overrides = {}) => ({
  url: "https://example.test/bottle.jpg",
  source: "https://example.test/product",
  credit: "Dior / Example",
  path: "assets/bottles/dior-one.jpg",
  width: 400,
  height: 500,
  sha256: "a".repeat(64),
  retrieved: "2026-12-01",
  sourceType: "open-beauty-facts",
  licence: "CC BY-SA 3.0",
  ...overrides,
});

test("health: gaps, notes and sources are counted from the entries", () => {
  const health = buildCatalogueHealth({
    catalogue: [
      entry(),
      entry({
        id: "armaf-two",
        brand: "Armaf",
        name: "Two",
        concentration: undefined,
        source: "Fragrance Hunter",
        topNotes: [],
        middleNotes: ["Oud"],
        baseNotes: [],
        estimated: ["seasons", "vibes"],
      }),
    ],
    photos: { "dior-one": photo() },
    snapshots: [
      { file: "_scento-snapshot.json", source: "Scento", license: "CC BY 4.0", snapshotDate: "29 October 2026", imported: 1451 },
    ],
    payloads: [{ name: "catalogue-index.json", bytes: 1000, gzipBytes: 200 }],
  });
  assert.equal(health.catalogueTotal, 2);
  assert.equal(health.brands, 2);
  assert.equal(health.gaps.concentration, 1);
  assert.equal(health.gaps.topNotes, 1);
  assert.equal(health.notes.one, 1);
  assert.equal(health.notes.threeToFive, 1);
  assert.equal(health.estimatedEntries, 1);
  assert.equal(health.photos.withPhoto, 1);
  assert.equal(health.photos.coveragePercent, 50);
  assert.deepEqual(health.problems, []);
  assert.deepEqual(health.warnings, []);
});

test("health: duplicates, orphans and bad snapshot licences are hard problems", () => {
  const health = buildCatalogueHealth({
    catalogue: [
      entry({ aliases: ["dior-two"] }),
      entry({ id: "dior-two", name: "One" }),
      entry({ id: "dior-three", name: "One", aliases: ["dior-two"] }),
    ],
    photos: {
      "dior-one": photo(),
      "ghost-entry": photo({ path: "assets/bottles/ghost-entry.jpg" }),
    },
    snapshots: [
      { file: "_x-snapshot.json", source: "Mystery", license: "All rights reserved", imported: 3 },
    ],
    payloads: [{ name: "catalogue-index.json", bytes: 10, gzipBytes: 999_999 }],
  });
  // Same brand + name + concentration three times, a repeated alias, an
  // alias colliding with a real id, an orphan photo sharing the pinned
  // hash, and a snapshot licence the registry never approved.
  assert.equal(health.duplicates.brandNameConcentration.length, 1);
  assert.equal(health.duplicates.aliases.length, 1);
  assert.deepEqual(health.duplicates.aliasCollisions, ["dior-two"]);
  assert.ok(health.problems.some((problem) => problem.includes("listed twice")));
  assert.ok(health.problems.some((problem) => problem.includes("orphan")));
  assert.ok(health.problems.some((problem) => problem.includes("duplicated photo")));
  assert.ok(health.problems.some((problem) => problem.includes("All rights reserved")));
  // Payload growth warns rather than failing: growth is the point, but
  // it must be a reviewed decision.
  assert.ok(health.warnings.some((warning) => warning.includes("over its")));
});

test("health: the markdown report is deterministic and dateless", () => {
  const input = {
    catalogue: [entry()],
    photos: { "dior-one": photo() },
    snapshots: [],
    payloads: [],
  };
  const first = renderCatalogueHealthMarkdown(buildCatalogueHealth(input));
  const second = renderCatalogueHealthMarkdown(
    buildCatalogueHealth({ ...input, today: "2027-01-01" }),
  );
  assert.equal(first, second);
  assert.match(first, /Catalogue entries: \*\*1\*\*/);
  assert.match(first, /Hard problems: none/);
});

test("health: the shipped catalogue has no hard problems", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const catalogue = loadCatalogue(root);
  const photos = JSON.parse(
    readFileSync(new URL("../dist/photos.json", import.meta.url), "utf8"),
  );
  const snapshots = readdirSync(new URL("../../catalogue/imported/", import.meta.url))
    .filter((file) => file.startsWith("_") && file.endsWith("-snapshot.json"))
    .sort()
    .map((file) => ({
      file,
      ...JSON.parse(
        readFileSync(new URL(`../../catalogue/imported/${file}`, import.meta.url), "utf8"),
      ),
    }));
  const payloads = ["catalogue-index.json", "catalogue-details.json", "catalogue-all.json", "photos.json"].map(
    (name) => {
      const bytes = readFileSync(new URL(`../dist/${name}`, import.meta.url));
      return { name, bytes: bytes.length, gzipBytes: gzipSync(bytes, { level: 9 }).length };
    },
  );
  const health = buildCatalogueHealth({ catalogue, photos, snapshots, payloads });
  assert.ok(health.catalogueTotal >= 2098, `total ${health.catalogueTotal}`);
  assert.ok(health.photos.withPhoto >= 118, `photos ${health.photos.withPhoto}`);
  assert.deepEqual(health.problems, []);
  assert.equal(health.snapshots.length, 3);
  for (const payload of health.payloads) {
    assert.equal(payload.overBudget, false, `${payload.name} over payload budget`);
  }
});
