import test from "node:test";
import assert from "node:assert/strict";
import {
  brandMatches,
  buildRowIndex,
  buildSiblingIndex,
  hasConcentrationSibling,
  comparableRowName,
  concentrationFromText,
  isExcludedRow,
  matchEntryToIndex,
  matchEntryToRows,
  normaliseEan,
  normaliseText,
  parseCsv,
  parseFeedCsv,
  sizeMlFromText,
  stripConcentration,
  sniffImageFormat,
  validateImageBytes,
} from "../../scripts/photo-feed/match-photos.mjs";

const sauvageEdp = { id: "dior-sauvage-eau-de-parfum", brand: "Dior", name: "Sauvage Eau de Parfum", concentration: "Eau de Parfum" };
const sauvageParfum = { id: "dior-sauvage-parfum", brand: "Dior", name: "Sauvage Parfum", concentration: "Parfum" };
const wulongCha = { id: "nishane-wulong-cha", brand: "Nishane", name: "Wūlóng Chá", concentration: "Extrait de Parfum" };
const reflectionMan = { id: "amouage-reflection-man", brand: "Amouage", name: "Reflection Man", concentration: null };

const row = (name, brand, imageUrl = "https://example.test/bottle.jpg", deepLink = "https://example.test/product") => ({
  name,
  brand,
  ean: "",
  imageUrl,
  deepLink,
  price: "",
});

test("normalisation strips accents and punctuation", () => {
  assert.equal(normaliseText("Wūlóng Chá"), "wulong cha");
  assert.equal(normaliseText("Terre d'Hermès"), "terre d hermes");
  assert.equal(normaliseText("  Dior   Sauvage "), "dior sauvage");
});

test("concentration is read from the feed row name", () => {
  assert.equal(concentrationFromText("Dior Sauvage Eau de Parfum 100ml"), "Eau de Parfum");
  assert.equal(concentrationFromText("Dior Sauvage Parfum 100ml"), "Parfum");
  assert.equal(concentrationFromText("Gris Charnel EDP"), "Eau de Parfum");
  assert.equal(concentrationFromText("Wulong Cha Extrait 100ml"), "Extrait de Parfum");
  assert.equal(concentrationFromText("Cool Water Eau de Toilette"), "Eau de Toilette");
  assert.equal(concentrationFromText("Sauvage Elixir"), "Elixir");
  assert.equal(concentrationFromText("Sauvage Eau Forte"), null);
});

test("concentration words strip out of names", () => {
  assert.equal(stripConcentration("Sauvage Eau de Parfum"), "sauvage");
  assert.equal(stripConcentration("Sauvage Parfum"), "sauvage");
  assert.equal(stripConcentration("Wūlóng Chá Extrait"), "wulong cha");
});

test("sizes are read in ml and fl oz", () => {
  assert.equal(sizeMlFromText("Eau de Parfum 100ml"), 100);
  assert.equal(sizeMlFromText("Eau de Parfum 50 ml"), 50);
  assert.equal(sizeMlFromText("Eau de Parfum 3.4 fl oz"), 101);
  assert.equal(sizeMlFromText("Eau de Parfum"), null);
});

test("non-bottle rows are excluded, range names are not", () => {
  for (const name of [
    "Dior Sauvage Eau de Parfum Gift Set",
    "Dior Sauvage Eau de Parfum Refill 100ml",
    "Dior Sauvage Deodorant Spray 150ml",
    "Dior Sauvage Shower Gel 200ml",
    "Dior Sauvage Eau de Parfum Tester 100ml",
    "Dior Sauvage Travel Spray 10ml",
    "Dior Sauvage Discovery Set",
    "Dior Sauvage Eau de Parfum Miniature 5ml",
  ]) {
    assert.equal(isExcludedRow(name), true, name);
  }
  assert.equal(isExcludedRow("Dior Sauvage Eau de Parfum 100ml"), false);
  assert.equal(isExcludedRow("Dior La Collection Sauvage Eau de Parfum"), false);
});

test("brand spellings match across suffixes, not across houses", () => {
  assert.equal(brandMatches("Jo Malone", "Jo Malone London"), true);
  assert.equal(brandMatches("Jo Malone London", "Jo Malone"), true);
  assert.equal(brandMatches("BDK Parfums", "BDK Parfums"), true);
  assert.equal(brandMatches("Dior", "Chanel"), false);
  assert.equal(brandMatches("", "Dior"), false);
});

test("an EDP row matches the EDP entry, never the Parfum entry", () => {
  const rows = [row("Dior Sauvage Eau de Parfum 100ml", "Dior")];
  assert.equal(matchEntryToRows(sauvageEdp, rows)?.confidence, "exact");
  assert.equal(matchEntryToRows(sauvageParfum, rows), null);
});

test("a Parfum row matches the Parfum entry only", () => {
  const rows = [row("Dior Sauvage Parfum 100ml", "Dior")];
  assert.equal(matchEntryToRows(sauvageParfum, rows)?.confidence, "exact");
  assert.equal(matchEntryToRows(sauvageEdp, rows), null);
});

test("an Extrait row matches the Extrait entry with accents stripped", () => {
  const rows = [row("Nishane Wulong Cha Extrait 100ml", "Nishane")];
  assert.equal(matchEntryToRows(wulongCha, rows)?.confidence, "exact");
});

test("an entry with no concentration matches on brand and name alone", () => {
  const rows = [row("Amouage Reflection Man 100ml", "Amouage")];
  assert.equal(matchEntryToRows(reflectionMan, rows)?.confidence, "name-only");
});

test("gift-set and tester rows never match", () => {
  const rows = [
    row("Dior Sauvage Eau de Parfum Gift Set", "Dior"),
    row("Dior Sauvage Eau de Parfum Tester 100ml", "Dior"),
  ];
  assert.equal(matchEntryToRows(sauvageEdp, rows), null);
});

test("the plain 100 ml bottle wins over the 50 ml bottle", () => {
  const rows = [
    row("Dior Sauvage Eau de Parfum 50ml", "Dior", "https://example.test/50.jpg"),
    row("Dior Sauvage Eau de Parfum 100ml", "Dior", "https://example.test/100.jpg"),
  ];
  assert.equal(matchEntryToRows(sauvageEdp, rows)?.row.imageUrl, "https://example.test/100.jpg");
});

test("two different images at equal confidence are ambiguous, never guessed", () => {
  const rows = [
    row("Dior Sauvage Eau de Parfum 100ml", "Dior", "https://example.test/one.jpg"),
    row("Dior Sauvage Eau de Parfum 100ml", "Dior", "https://example.test/two.jpg"),
  ];
  const result = matchEntryToRows(sauvageEdp, rows);
  assert.equal(result?.ambiguous, true);
});

test("a row name compares without brand, concentration or size", () => {
  assert.equal(comparableRowName(row("Dior Sauvage Eau de Parfum 100ml", "Dior")), "sauvage");
  assert.equal(comparableRowName(row("Nishane Wulong Cha Extrait 100ml", "Nishane")), "wulong cha");
  assert.equal(comparableRowName(row("BDK Gris Charnel EDP 100ml", "BDK Parfums")), "gris charnel");
});

test("a short brand in the row name still matches the full house name", () => {
  const grisCharnel = { id: "bdk-gris-charnel", brand: "BDK Parfums", name: "Gris Charnel", concentration: "Eau de Parfum" };
  const rows = [row("BDK Gris Charnel EDP 100ml", "BDK Parfums")];
  assert.equal(matchEntryToRows(grisCharnel, rows)?.confidence, "exact");
});

test("indexed matching makes the same decision as scanning every row", () => {
  const rows = [
    row("Dior Sauvage Eau de Parfum 50ml", "Dior", "https://example.test/50.jpg"),
    row("Dior Sauvage Eau de Parfum 100ml", "Dior", "https://example.test/100.jpg"),
    row("Dior Sauvage Parfum 100ml", "Dior", "https://example.test/parfum.jpg"),
    row("Jo Malone London Wood Sage & Sea Salt Cologne 100ml", "Jo Malone", "https://example.test/wood.jpg"),
    row("BDK Gris Charnel EDP 100ml", "BDK Parfums", "https://example.test/gris.jpg"),
    row("Amouage Reflection Man 100ml", "Amouage", "https://example.test/reflection.jpg"),
    row("Dior Sauvage Eau de Parfum Gift Set", "Dior", "https://example.test/set.jpg"),
    row("Nishane Wulong Cha Extrait 100ml", "Nishane", "http://example.test/insecure.jpg"),
    row("Chanel Bleu de Chanel Eau de Parfum 100ml", "Chanel", "https://example.test/bleu.jpg"),
  ];
  const entries = [
    sauvageEdp,
    sauvageParfum,
    wulongCha,
    reflectionMan,
    { id: "jo-malone-wood", brand: "Jo Malone London", name: "Wood Sage & Sea Salt", concentration: "Eau de Cologne" },
    { id: "bdk-gris", brand: "BDK Parfums", name: "Gris Charnel", concentration: "Eau de Parfum" },
    { id: "chanel-bleu", brand: "Chanel", name: "Bleu de Chanel", concentration: "Eau de Parfum" },
    { id: "z-absent", brand: "Dior", name: "Not In Feed", concentration: "Eau de Parfum" },
    { id: "no-brand", brand: "", name: "Sauvage", concentration: null },
  ];
  const index = buildRowIndex(rows);
  // Gift set and non-HTTPS rows can never match, so they are not indexed.
  assert.equal(index.rows, rows.length);
  assert.equal(index.prepared, rows.length - 2);
  for (const entry of entries) {
    assert.deepEqual(
      matchEntryToIndex(entry, index),
      matchEntryToRows(entry, rows),
      entry.id,
    );
  }
  const ambiguous = buildRowIndex([
    row("Dior Sauvage Eau de Parfum 100ml", "Dior", "https://example.test/one.jpg"),
    row("Dior Sauvage Eau de Parfum 100ml", "Dior", "https://example.test/two.jpg"),
  ]);
  assert.equal(matchEntryToIndex(sauvageEdp, ambiguous)?.ambiguous, true);
});

test("indexed matching stays fast against a large retailer feed", () => {
  const rows = [];
  for (let i = 0; i < 20000; i++) {
    rows.push(row(`Brand${i % 500} Scent ${i} Eau de Parfum 100ml`, `Brand${i % 500}`, `https://example.test/${i}.jpg`));
  }
  rows.push(row("Dior Sauvage Eau de Parfum 100ml", "Dior", "https://example.test/sauvage.jpg"));
  const index = buildRowIndex(rows);
  const started = Date.now();
  let matched = 0;
  for (let i = 0; i < 2000; i++) {
    const entry = { id: `e-${i}`, brand: `Brand${i % 500}`, name: `Scent ${i}`, concentration: "Eau de Parfum" };
    if (matchEntryToIndex(entry, index)) matched++;
  }
  assert.equal(matched, 2000);
  assert.equal(matchEntryToIndex(sauvageEdp, index)?.row.imageUrl, "https://example.test/sauvage.jpg");
  // The unindexed scan took ~31s for 200 entries against this feed size;
  // the bound is deliberately loose so slow CI does not flake.
  assert.ok(Date.now() - started < 5000, "indexed lookup should not scan the feed per entry");
});

test("CSV parsing keeps quoted commas inside a field", () => {
  const parsed = parseCsv('product_name,brand,aw_image_url\r\n"Dior, Sauvage Eau de Parfum",Dior,https://example.test/a.jpg\r\n');
  assert.equal(parsed[1][0], "Dior, Sauvage Eau de Parfum");
  assert.equal(parsed[1][2], "https://example.test/a.jpg");
});

test("an Awin-style feed maps its columns to rows", () => {
  const csv = [
    "product_name,brand,aw_product_id,aw_image_url,aw_deep_link,price",
    "Dior Sauvage Eau de Parfum 100ml,Dior,123,https://example.test/a.jpg,https://example.test/p,100.00",
    "Dior Sauvage Eau de Parfum Gift Set,Dior,124,https://example.test/b.jpg,https://example.test/q,120.00",
  ].join("\n");
  const rows = parseFeedCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].imageUrl, "https://example.test/a.jpg");
  assert.equal(rows[0].deepLink, "https://example.test/p");
  assert.equal(matchEntryToRows(sauvageEdp, rows)?.row.imageUrl, "https://example.test/a.jpg");
});

test("a feed without name and image columns yields no rows", () => {
  assert.deepEqual(parseFeedCsv("foo,bar\n1,2\n"), []);
});

// Minimal headers carrying real dimensions: PNG IHDR and JPEG SOF0.
const pngHeader = (width, height) => {
  const buffer = Buffer.alloc(33);
  buffer.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write("IHDR", 12, "ascii");
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
};
const jpegHeader = (width, height) => {
  const buffer = Buffer.alloc(32);
  buffer.set([0xff, 0xd8, 0xff, 0xc0], 0);
  buffer.writeUInt16BE(17, 4);
  buffer[6] = 8;
  buffer.writeUInt16BE(height, 7);
  buffer.writeUInt16BE(width, 9);
  return buffer;
};

test("image validation sniffs format from bytes, not the URL", () => {
  assert.equal(sniffImageFormat(pngHeader(800, 1000)), "png");
  assert.equal(sniffImageFormat(jpegHeader(800, 1000)), "jpeg");
  assert.equal(sniffImageFormat(Buffer.from("<html>not an image</html>")), null);
  assert.deepEqual(validateImageBytes(pngHeader(800, 1000)), {
    format: "png", extension: ".png", width: 800, height: 1000,
  });
});

test("image validation rejects pixels, banners and non-images", () => {
  assert.throws(() => validateImageBytes(pngHeader(1, 1)), /too small/);
  assert.throws(() => validateImageBytes(pngHeader(2000, 400)), /aspect/);
  assert.throws(() => validateImageBytes(Buffer.from("GIF89a......")), /not JPEG, PNG or WebP/);
  assert.throws(() => validateImageBytes(Buffer.alloc(0)), /empty/);
});

test("a feed row with a non-HTTPS image never matches", () => {
  const rows = [row("Dior Sauvage Eau de Parfum 100ml", "Dior", "http://example.test/a.jpg")];
  assert.equal(matchEntryToRows(sauvageEdp, rows), null);
});

import { buildCoverage, renderCoverageMarkdown } from "../../scripts/photo-feed/coverage.mjs";

test("coverage is computed from catalogue and manifest, with provenance gaps", () => {
  const catalogue = [
    { id: "a", brand: "Armaf", name: "One" },
    { id: "b", brand: "Armaf", name: "Two" },
    { id: "c", brand: "Dior", name: "Three" },
  ];
  const photos = {
    a: {
      url: "https://example.test/a.jpg", source: "https://example.test/p", credit: "Armaf / Shop",
      path: "assets/bottles/a.jpg", width: 800, height: 1000, sha256: "x".repeat(64),
      retrieved: "2026-12-01", sourceType: "awin-feed", licence: "Awin advertiser programme",
    },
    c: { status: "unavailable", note: "No verified photo." },
    ghost: { path: "assets/bottles/ghost.jpg", sha256: "x".repeat(64) },
  };
  const coverage = buildCoverage({ catalogue, photos, retailers: [], today: "2026-12-13" });
  assert.equal(coverage.catalogueTotal, 3);
  assert.equal(coverage.withPhoto, 1);
  assert.equal(coverage.coveragePercent, 33.3);
  assert.equal(coverage.unavailableNotes, 1);
  assert.deepEqual(coverage.orphanPhotos, ["ghost"]);
  assert.equal(coverage.duplicateHashes.length, 1);
  assert.deepEqual(coverage.topMissingBrands[0], { key: "Armaf", count: 1 });
  assert.match(renderCoverageMarkdown(coverage), /With a verified bottle photo: \*\*1\*\*/);
});

import {
  buildOpenSourceIndex,
  matchOpenSourceEntry,
  matchOpenSourceEntryIndexed,
  obfProductToRow,
  reviewOpenSourceCandidate,
  reviewOpenSourceCandidateIndexed,
} from "../../scripts/photo-feed/open-sources.mjs";

test("Open Beauty Facts products map to rows only with brand and HTTPS image", () => {
  const row = obfProductToRow({
    code: "6291108737194", product_name: "Lattafa Khamrah - Eau de Parfum 100ml",
    brands: "Lattafa", image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
  });
  assert.equal(row.brand, "Lattafa");
  assert.equal(row.deepLink, "https://world.openbeautyfacts.org/product/6291108737194");
  assert.equal(obfProductToRow({ code: "1", product_name: "X", image_front_url: "https://e.test/x.jpg" }), null);
  assert.equal(obfProductToRow({ code: "1", product_name: "X", brands: "Y", image_front_url: "http://e.test/x.jpg" }), null);
});

test("open-source matching requires exact concentration when the entry states one", () => {
  const khamrah = { id: "lattafa-khamrah", brand: "Lattafa", name: "Khamrah", concentration: "Eau de Parfum" };
  const exact = [row("Lattafa Khamrah Eau de Parfum 100ml", "Lattafa")];
  const nameOnly = [row("Lattafa Khamrah 100ml", "Lattafa")];
  const wrongVariant = [row("Lattafa Khamrah Qahwa Eau de Parfum 100ml", "Lattafa")];
  assert.equal(matchOpenSourceEntry(khamrah, exact)?.confidence, "exact");
  assert.equal(matchOpenSourceEntry(khamrah, nameOnly), null);
  assert.equal(matchOpenSourceEntry(khamrah, wrongVariant), null);
});

test("open-source review candidates surface unstated concentrations for visual review", () => {
  const daisy = { id: "marc-jacobs-daisy-eau-so-fresh", brand: "Marc Jacobs", name: "Daisy Eau So Fresh", concentration: "Eau de Toilette" };
  // The product title omits the concentration: not an exact match, but the
  // mandatory visual review can read it off the bottle label, so the
  // product is surfaced as a review candidate instead of discarded.
  const unstated = [row("Daisy Eau so Fresh 125 ml", "Marc Jacobs")];
  assert.equal(matchOpenSourceEntry(daisy, unstated), null);
  const candidate = reviewOpenSourceCandidate(daisy, unstated);
  assert.equal(candidate?.confidence, "reviewed");
  assert.match(candidate.reviewReason, /concentration unstated/);
  // A stated concentration that disagrees is never a candidate.
  assert.equal(
    reviewOpenSourceCandidate(daisy, [row("Daisy Eau so Fresh Eau de Parfum 125 ml", "Marc Jacobs")]),
    null,
  );
  // A different flanker is never a candidate.
  assert.equal(
    reviewOpenSourceCandidate(daisy, [row("Daisy Eau so Fresh Glow 125 ml", "Marc Jacobs")]),
    null,
  );
  // Non-bottle products stay excluded.
  assert.equal(
    reviewOpenSourceCandidate(daisy, [row("Daisy Eau so Fresh Gift Set", "Marc Jacobs")]),
    null,
  );
});

test("open-source review candidates ignore word spacing in the name alone", () => {
  const nectar = { id: "viktor-rolf-flowerbomb-nectar", brand: "Viktor&Rolf", name: "Flowerbomb Nectar", concentration: "Eau de Parfum" };
  const spaced = reviewOpenSourceCandidate(nectar, [row("Flower Bomb Nectar", "Viktor & Rolf")]);
  assert.equal(spaced?.confidence, "reviewed");
  assert.match(spaced.reviewReason, /spacing/);
  const absolu = { id: "givenchy-linterdit-absolu-intense", brand: "Givenchy", name: "LInterdit Absolu Intense", concentration: null };
  assert.equal(
    reviewOpenSourceCandidate(absolu, [row("L'Interdit Absolu Eau de Parfum Intense", "Givenchy")])?.confidence,
    "reviewed",
  );
  // Letters still have to agree: a spacing change plus a word change is out.
  assert.equal(
    reviewOpenSourceCandidate(nectar, [row("Flower Bomb Nectar Intense", "Viktor & Rolf")]),
    null,
  );
});

test("open-source review candidates ignore contributor filler and house aliases", () => {
  const brands = ["Acqua di Parma", "Afnan", "Clinique", "Hugo Boss", "Rabanne", "Yves Saint Laurent", "Lattafa", "Burberry", "Dior", "Giorgio Armani", "Versace"];
  const rowFor = (product) => obfProductToRow({ image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg", ...product }, brands);
  const cases = [
    // Collection prefix in the title, concentration after the dash.
    [{ id: "a", brand: "Acqua di Parma", name: "Mandarino Di Sicilia", concentration: "Eau de Toilette" },
     rowFor({ code: "1", product_name: "Acqua Di Parma Blu Mediterraneo Mandarino Di Sicilia - Eau de Toilette 100ml" })],
    // Retailer colour/size junk after a dash; spacing in "9am".
    [{ id: "b", brand: "Afnan", name: "9 AM Dive", concentration: "Eau de Parfum" },
     rowFor({ code: "2", product_name: "Afnan 9am Dive Eau De Parfum 100ml Unisex - Apple - One Size", brands: "Afnan" })],
    // Gender and generic words the catalogue name carries differently.
    [{ id: "c", brand: "Clinique", name: "Happy for Men", concentration: null },
     rowFor({ code: "3", product_name: "Clinique Happy For Men Cologne - Eau de Toilette 100ml" })],
    // Catalogue name repeats the house; the title drops it.
    [{ id: "d", brand: "Hugo Boss", name: "BOSS The Scent", concentration: "Eau de Toilette" },
     rowFor({ code: "4", product_name: "Hugo Boss The Scent - Eau de Toilette 200ml" })],
    // House alias in the title, catalogue house in the brand field.
    [{ id: "e", brand: "Rabanne", name: "Invictus", concentration: "Eau de Toilette" },
     rowFor({ code: "5", product_name: "Paco Rabanne Invictus Eau de Toilette", brands: "Rabanne" })],
    // House alias as the whole brand prefix.
    [{ id: "f", brand: "Yves Saint Laurent", name: "Mon Paris", concentration: "Eau de Parfum" },
     rowFor({ code: "6", product_name: "YSL Mon Paris - Eau de Parfum 90ml" })],
    // Misspelt house in the brand field.
    [{ id: "g", brand: "Lattafa", name: "Asad", concentration: null },
     rowFor({ code: "7", product_name: "Lattafa | Asad | 100 ml", brands: "Lataffa" })],
    // Brand field names somebody else; brand derived from the name
    // prefix so visual review can reject a lookalike house's bottle.
    [{ id: "h", brand: "Burberry", name: "Goddess", concentration: "Eau de Parfum" },
     rowFor({ code: "8", product_name: "Burberry Goddess", brands: "Horizon Perfumes" })],
    // Turkish generic parfüm and dotless ı in kadın.
    [{ id: "k", brand: "Versace", name: "Bright Crystal", concentration: null },
     rowFor({ code: "10", product_name: "Versace Bright Crystal EDT Kadın Parfüm 200 ml", brands: "Versace" })],
  ];
  for (const [entry, candidateRow] of cases) {
    assert.equal(candidateRow.brand, entry.brand, entry.id);
    assert.equal(reviewOpenSourceCandidate(entry, [candidateRow])?.confidence, "reviewed", entry.id);
    const index = buildOpenSourceIndex([candidateRow]);
    assert.equal(reviewOpenSourceCandidateIndexed(entry, index)?.confidence, "reviewed", `indexed ${entry.id}`);
  }
  // A gender word both sides state differently is the variant itself.
  assert.equal(
    reviewOpenSourceCandidate(
      { id: "i", brand: "Armaf", name: "Club de Nuit Intense Woman", concentration: null },
      [row("Armaf Club De Nuit Intense Man EDT", "Armaf")],
    ),
    null,
  );
  // Turkish "parfüm" is the generic word for perfume, not a Parfum
  // concentration: an EDT must not candidate for the Parfum entry.
  const sauvage = rowFor({ code: "9", product_name: "Dior Sauvage EDT Erkek Parfüm 200 ml", brands: "Dior" });
  assert.equal(
    reviewOpenSourceCandidate(
      { id: "j", brand: "Dior", name: "Sauvage", concentration: "Parfum" },
      [sauvage],
    ),
    null,
  );
});

test("indexed Open Beauty Facts matching matches the row scan", () => {
  const catalogue = loadCatalogue(new URL("../../", import.meta.url).pathname);
  const entries = catalogue.slice(0, 200);
  const rows = [
    ...entries.slice(0, 40).map((entry, i) => ({
      name: `${entry.brand} ${entry.name} ${entry.concentration ?? ""} 100ml`,
      brand: entry.brand,
      ean: String(1000 + i),
      imageUrl: `https://example.test/${entry.id}.jpg`,
      deepLink: "https://example.test/product",
      price: "",
    })),
    // Spacing-only and concentration-unstated variants are review
    // candidates, never strict matches.
    { name: "Viktor&Rolf Flower Bomb", brand: "Viktor&Rolf", ean: "1", imageUrl: "https://example.test/flower.jpg", deepLink: "", price: "" },
    { name: "Dior Sauvage", brand: "Dior", ean: "2", imageUrl: "https://example.test/sauvage.jpg", deepLink: "", price: "" },
    { name: "Dior Sauvage Eau de Toilette", brand: "Dior", ean: "3", imageUrl: "https://example.test/sauvage-edt.jpg", deepLink: "", price: "" },
    ...Array.from({ length: 300 }, (_, i) => ({
      name: `Brand${i % 80} Scent ${i} Eau de Parfum`,
      brand: `Brand${i % 80}`,
      ean: String(2000 + i),
      imageUrl: `https://example.test/noise-${i}.jpg`,
      deepLink: "",
      price: "",
    })),
  ];
  const index = buildOpenSourceIndex(rows);
  const probe = [
    ...entries,
    { id: "flowerbomb", brand: "Viktor&Rolf", name: "Flowerbomb", concentration: "Eau de Parfum" },
    sauvageEdp,
  ];
  let strict = 0;
  let review = 0;
  for (const entry of probe) {
    assert.deepEqual(
      matchOpenSourceEntryIndexed(entry, index),
      matchOpenSourceEntry(entry, rows),
      `strict ${entry.id}`,
    );
    assert.deepEqual(
      reviewOpenSourceCandidateIndexed(entry, index),
      reviewOpenSourceCandidate(entry, rows),
      `review ${entry.id}`,
    );
    if (matchOpenSourceEntryIndexed(entry, index)) strict++;
    else if (reviewOpenSourceCandidateIndexed(entry, index)) review++;
  }
  assert.ok(strict > 0 && review > 0, `strict ${strict}, review ${review}`);
});

import {
  fetchObfProductRow,
  obfReviewName,
  runOpenSources,
} from "../../scripts/photo-feed/open-sources.mjs";

test("pinned Open Beauty Facts barcode fetches outside the scanned facets", async () => {
  // Montblanc Legend 3386460032681 is filed outside the perfumes facet
  // and titled with the house two words; both used to lose it.
  assert.equal(obfReviewName("mont blanc legend edt"), "legend edt");
  const row = await fetchObfProductRow(
    "3386460032681",
    async (url) => {
      assert.match(url, /\/product\/3386460032681\.json/);
      return {
        ok: true,
        json: async () => ({
          product: {
            code: "3386460032681",
            product_name: "Mont Blanc Legend EDT Erkek Parfüm 100 ml",
            brands: "Montblanc",
            image_front_url:
              "https://images.openbeautyfacts.org/images/products/338/646/003/2681/front_en.5.400.jpg",
            images: { 1: {} },
          },
        }),
      };
    },
    ["Montblanc"],
  );
  assert.equal(row.brand, "Montblanc");
  assert.equal(row.ean, "3386460032681");
  assert.equal(await fetchObfProductRow("", async () => ({ ok: true })), null);
});

test("open-source apply refuses to run without reviewed ids", async () => {
  await assert.rejects(
    () => runOpenSources({ root: "/nonexistent", apply: true, rows: [] }),
    /visually reviewed/,
  );
});

import { readFileSync } from "node:fs";
import { loadCatalogue } from "../../scripts/photo-feed/coverage.mjs";

test("photo pipeline reads the whole shipped catalogue, every source", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const catalogue = loadCatalogue(root);
  const unified = JSON.parse(
    readFileSync(new URL("../dist/catalogue-all.json", import.meta.url), "utf8"),
  );
  assert.equal(catalogue.length, unified.count);
  assert.deepEqual(
    catalogue.map((f) => f.id).sort(),
    unified.fragrances.map((f) => f.id).sort(),
  );
  const fragranceHunter = JSON.parse(
    readFileSync(new URL("../dist/catalogue-fragrance-hunter.json", import.meta.url), "utf8"),
  );
  const ids = new Set(catalogue.map((f) => f.id));
  // A source entry that duplicates another source's scent (same house,
  // name, concentration and notes) is merged into it at build time and
  // kept as an alias, so it resolves instead of existing twice.
  const aliases = new Set(catalogue.flatMap((f) => f.aliases || []));
  for (const entry of fragranceHunter) {
    assert.ok(ids.has(entry.id) || aliases.has(entry.id),
      `photo pipeline cannot see ${entry.id}`);
  }
});

test("elixir and eau fraiche flankers never match the plain fragrance photo", () => {
  const perfectElixir = { id: "marc-jacobs-perfect-elixir", brand: "Marc Jacobs", name: "Perfect Elixir", concentration: "Eau de Parfum" };
  assert.equal(
    matchEntryToRows(perfectElixir, [row("Perfect Eau de Parfum", "Marc Jacobs")]),
    null,
  );
  const millionElixir = { id: "paco-rabanne-1-million-elixir", brand: "Paco Rabanne", name: "1 Million Elixir", concentration: null };
  assert.equal(
    matchEntryToRows(millionElixir, [row("1 Million Eau de Toilette 100 ml", "Paco Rabanne")]),
    null,
  );
  const versaceMan = { id: "versace-man", brand: "Versace", name: "Man", concentration: null };
  assert.equal(
    matchEntryToRows(versaceMan, [row("Versace Man Eau Fraiche - Eau de Toilette 50ml", "Versace")]),
    null,
  );
  // The flankers themselves still match their own bottle.
  const sauvageElixir = { id: "dior-sauvage-elixir", brand: "Dior", name: "Sauvage Elixir", concentration: "Elixir" };
  assert.equal(
    matchEntryToRows(sauvageElixir, [row("Dior Sauvage Elixir 60ml", "Dior")])?.confidence,
    "exact",
  );
  const manEauFraiche = { id: "versace-man-eau-fraiche-toilette", brand: "Versace", name: "Man Eau Fraiche", concentration: "Eau de Toilette" };
  assert.equal(
    matchEntryToRows(manEauFraiche, [row("Versace Man Eau Fraiche - Eau de Toilette 50ml", "Versace")])?.confidence,
    "exact",
  );
});

test("Open Beauty Facts brand is derived only from a catalogue house prefix", () => {
  const brands = ["Guerlain", "Marc Jacobs", "Jimmy Choo"];
  const derived = obfProductToRow(
    {
      code: "3346470143845",
      product_name: "Guerlain Aqua Allegoria Bergamote Calabria - Eau de Toilette 75 ml",
      image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
    },
    brands,
  );
  assert.equal(derived.brand, "Guerlain");
  assert.equal(derived.derivedBrand, true);
  // No house prefix, no row: the brand is never guessed from the name body.
  assert.equal(
    obfProductToRow(
      {
        code: "1",
        product_name: "Bergamote Calabria by Guerlain - Eau de Toilette",
        image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
      },
      brands,
    ),
    null,
  );
  // Longest house wins where one house name prefixes another.
  const longest = obfProductToRow(
    {
      code: "2",
      product_name: "Marc Jacobs Daisy - Eau de Toilette",
      image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
    },
    ["Marc", "Marc Jacobs"],
  );
  assert.equal(longest.brand, "Marc Jacobs");
});

test("Open Beauty Facts brand list picks the catalogue house, not the parent", () => {
  const row = obfProductToRow(
    {
      code: "3614274169652",
      product_name: "La vie est belle",
      brands: "L'Oréal, L'Oreal Luxe, Lancôme",
      image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
      categories_tags: ["en:Eau de parfum"],
    },
    ["Lancôme", "Guerlain"],
  );
  assert.equal(row.brand, "Lancôme");
  // A spaced, capitalised category tag still states the concentration.
  assert.equal(row.matchName, "La vie est belle - Eau de Parfum");
});

test("Open Beauty Facts category tags state the concentration the name omits", () => {
  const yEdt = { id: "ysl-y-eau-de-toilette", brand: "Yves Saint Laurent", name: "Y Eau de Toilette", concentration: "Eau de Toilette" };
  const yEdp = { id: "ysl-y-eau-de-parfum", brand: "Yves Saint Laurent", name: "Y", concentration: "Eau de Parfum" };
  const row = obfProductToRow({
    code: "3365440043732",
    product_name: "Y",
    brands: "Yves Saint Laurent",
    image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
    categories_tags: ["en:perfumes", "en:eau-de-toilette"],
  });
  assert.equal(matchOpenSourceEntry(yEdt, [row])?.confidence, "exact");
  assert.equal(matchOpenSourceEntry(yEdp, [row]), null);
  // A concentration in the product name itself is never overridden.
  const named = obfProductToRow({
    code: "3",
    product_name: "Y Eau de Parfum",
    brands: "Yves Saint Laurent",
    image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
    categories_tags: ["en:eau-de-toilette"],
  });
  assert.equal(named.matchName, "Y Eau de Parfum");
});

test("Open Beauty Facts uploaded images are listed as reviewable alternates", () => {
  const row = obfProductToRow({
    code: "3346130010364",
    product_name: "Hermes Twilly D'Hermes - Eau de Parfum 85 ml",
    brands: "Hermes",
    image_front_url: "https://images.openbeautyfacts.org/x/front.400.jpg",
    images: { uploaded: { 1: {}, 6: {} }, selected: { front: { en: { imgid: "1" } } } },
  });
  assert.deepEqual(
    row.alternateImages.map((image) => image.id),
    ["1", "6"],
  );
  assert.equal(
    row.alternateImages[1].url,
    "https://images.openbeautyfacts.org/images/products/334/613/001/0364/6.jpg",
  );
  assert.match(row.alternateImages[1].previewUrl, /\/6\.400\.jpg$/);
});

import {
  commonsBrandSearchQueries,
  commonsCacheKey,
  commonsCandidateFor,
  createCommonsCache,
  findCommonsCandidates,
  commonsLicenceAllowed,
  mapWithConcurrency,
  parseCommonsApplySpec,
  parseCommonsArgs,
  scanCommonsFiles,
  trimCommonsResponse,
  runCommons,
} from "../../scripts/photo-feed/commons.mjs";

test("Commons licences are limited to reusable attribution licences", () => {
  for (const licence of ["CC0", "Public domain", "CC BY 4.0", "CC BY-SA 3.0", "CC BY 2.0"]) {
    assert.equal(commonsLicenceAllowed(licence), true, licence);
  }
  for (const licence of ["CC BY-NC 4.0", "CC BY-ND 4.0", "CC BY-NC-SA 3.0", "Fair use", ""]) {
    assert.equal(commonsLicenceAllowed(licence), false, licence);
  }
});

test("Commons candidates need the name in the title and the brand to agree", () => {
  const paradoxe = { id: "prada-paradoxe", brand: "Prada", name: "Paradoxe" };
  assert.equal(
    commonsCandidateFor(paradoxe, "File:2023 Woda perfumowana Prada Paradoxe (1).jpg", [
      "Category:Prada perfumes and colognes",
    ]),
    true,
  );
  const gold = { id: "amouage-gold", brand: "Amouage", name: "Gold" };
  // A building that happens to contain the word Gold is not a candidate:
  // the brand agrees nowhere.
  assert.equal(
    commonsCandidateFor(gold, "File:Blau-Gold-Haus bei Nacht.jpg", ["Category:Blau-Gold-Haus"]),
    false,
  );
  const alive = { id: "hugo-boss-boss-alive", brand: "Hugo Boss", name: "Boss Alive" };
  assert.equal(
    commonsCandidateFor(alive, "File:A bottle of BOSS ALIVE Perfume.jpg", [
      "Category:Hugo Boss perfumes and colognes",
    ]),
    true,
  );
});

test("Commons candidates tolerate spacing, word order and house aliases", () => {
  const nectar = { id: "viktor-rolf-flowerbomb-nectar", brand: "Viktor&Rolf", name: "Flowerbomb Nectar" };
  assert.equal(
    commonsCandidateFor(nectar, "File:Viktor and Rolf Flower Bomb Nectar.jpg", []),
    true,
  );
  const daisy = { id: "marc-jacobs-daisy-eau-so-fresh", brand: "Marc Jacobs", name: "Daisy Eau So Fresh" };
  assert.equal(
    commonsCandidateFor(daisy, "File:Daisy Marc Jacobs Eau So Fresh bottle.jpg", []),
    true,
  );
  const y = { id: "ysl-y", brand: "Yves Saint Laurent", name: "Y Eau de Parfum" };
  assert.equal(commonsCandidateFor(y, "File:YSL Y Eau de Parfum.jpg", []), true);
  // A missing name word is still not a candidate, alias or not.
  assert.equal(commonsCandidateFor(daisy, "File:Marc Jacobs Daisy bottle.jpg", []), false);
  // The alias alone, without the fragrance name, is not a candidate.
  assert.equal(commonsCandidateFor(y, "File:YSL boutique Paris.jpg", []), false);
});

test("Commons candidates need fragrance context or a short product title", () => {
  const muse = { id: "ysl-muse", brand: "Yves Saint Laurent", name: "Muse" };
  // Muse inside Musée is not the fragrance name.
  assert.equal(
    commonsCandidateFor(muse, "File:Musée Yves Saint Laurent Paris.jpg", []),
    false,
  );
  const paris = { id: "ysl-paris", brand: "Yves Saint Laurent", name: "Paris" };
  assert.equal(
    commonsCandidateFor(paris, "File:1975 Yves Saint Laurent evening dress Paris.jpg", []),
    false,
  );
  const dolce = { id: "dolce-gabbana-dolce", brand: "Dolce & Gabbana", name: "Dolce" };
  assert.equal(commonsCandidateFor(dolce, "File:Dolce & Gabbana store.jpg", []), false);
  assert.equal(
    commonsCandidateFor(dolce, "File:Dolce perfume bottle.jpg", ["Category:Dolce & Gabbana perfumes"]),
    true,
  );
  const london = { id: "burberry-london", brand: "Burberry", name: "London" };
  assert.equal(commonsCandidateFor(london, "File:Burberry London.png", []), true);
  const obsession = { id: "calvin-klein-obsession", brand: "Calvin Klein", name: "Obsession" };
  assert.equal(
    commonsCandidateFor(obsession, "File:Calvinkleinobsession1.jpg", [
      "Category:Calvin Klein perfumes",
    ]),
    true,
  );
});

test("Commons brand search quotes the house and asks for perfume files", () => {
  assert.deepEqual(commonsBrandSearchQueries("Marc Jacobs"), [
    '"Marc Jacobs" perfume filetype:bitmap',
    '"Marc Jacobs" parfum filetype:bitmap',
    'intitle:"Marc Jacobs" filetype:bitmap',
    'haswbstatement:P180 "Marc Jacobs" perfume filetype:bitmap',
  ]);
  // A quote in a house name must not break out of the quoted phrase.
  assert.deepEqual(commonsBrandSearchQueries('Penhaligon"s'), [
    '"Penhaligons" perfume filetype:bitmap',
    '"Penhaligons" parfum filetype:bitmap',
    'intitle:"Penhaligons" filetype:bitmap',
    'haswbstatement:P180 "Penhaligons" perfume filetype:bitmap',
  ]);
});

test("indexed Commons candidates match the pairwise test", () => {
  const catalogue = loadCatalogue(new URL("../../", import.meta.url).pathname);
  const entries = catalogue.slice(0, 300);
  // Files derived from real entries (the plausible candidates) plus
  // noise files that share house and name words with the catalogue.
  const files = [
    ...entries.slice(0, 60).map((entry) => ({
      title: `File:${entry.brand} ${entry.name} perfume bottle.jpg`,
      categories: [`Category:${entry.brand} perfumes`],
    })),
    ...entries.slice(60, 90).map((entry) => ({
      title: `File:${entry.name.replace(/ /g, "")} by ${entry.brand}.jpg`,
      categories: [],
    })),
    ...Array.from({ length: 400 }, (_, i) => ({
      title: `File:Brand${i % 50} Scent ${i} perfume bottle.jpg`,
      categories: ["Category:Perfumes"],
    })),
    { title: "File:Calvinkleinobsession1.jpg", categories: ["Category:Calvin Klein perfumes"] },
    { title: "File:Viktor and Rolf Flower Bomb Nectar.jpg", categories: [] },
    { title: "File:Musée Yves Saint Laurent Paris.jpg", categories: [] },
  ];
  const bruteForce = [];
  for (const entry of entries) {
    for (const file of files) {
      if (commonsCandidateFor(entry, file.title, file.categories)) {
        bruteForce.push(`${entry.id}|${file.title}`);
      }
    }
  }
  const { pairs, pairsChecked } = findCommonsCandidates(entries, files);
  assert.deepEqual(
    pairs.map(({ entry, file }) => `${entry.id}|${file.title}`).sort(),
    bruteForce.sort(),
  );
  assert.ok(bruteForce.length > 0, "fixture should produce candidates");
  assert.ok(
    pairsChecked < (entries.length * files.length) / 10,
    `checked ${pairsChecked} of ${entries.length * files.length} pairs`,
  );
});

test("indexed Commons scan stays fast at catalogue scale", () => {
  const catalogue = loadCatalogue(new URL("../../", import.meta.url).pathname);
  const files = Array.from({ length: 8463 }, (_, i) => ({
    title: `File:Brand${i % 300} Scent ${i} perfume bottle.jpg`,
    categories: ["Category:Perfumes", `Category:Brand${i % 300} scent bottles`],
  }));
  const started = Date.now();
  const { pairsChecked } = findCommonsCandidates(catalogue, files);
  // The pairwise scan took ~22s for 200 entries against this file count;
  // the bound is deliberately loose so slow CI does not flake.
  assert.ok(Date.now() - started < 5000, "indexed scan should not test every pair");
  assert.ok(pairsChecked < catalogue.length * files.length / 100);
});

test("Commons scan concurrency is bounded and order-preserving", async () => {
  let inFlight = 0;
  let peak = 0;
  const results = await mapWithConcurrency([30, 10, 20, 0, 10], 2, async (ms) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, ms));
    inFlight--;
    return ms * 2;
  });
  assert.deepEqual(results, [60, 20, 40, 0, 20]);
  assert.equal(peak, 2);
});

test("Commons scan backs off and retries a rate-limited request", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) {
      return {
        ok: false,
        status: 429,
        headers: { get: () => "0" },
        json: async () => ({}),
      };
    }
    return { ok: true, status: 200, json: async () => ({ query: { pages: {}, categorymembers: [] } }) };
  };
  const files = await scanCommonsFiles(fetchImpl, []);
  assert.deepEqual(files, []);
  assert.ok(calls > 1, "the rate-limited request was retried");
});

test("Commons apply specs pin one reviewed file per entry", async () => {
  assert.deepEqual(parseCommonsApplySpec("prada-paradoxe=File:Prada Paradoxe.jpg"), {
    id: "prada-paradoxe",
    file: "File:Prada Paradoxe.jpg",
  });
  assert.throws(() => parseCommonsApplySpec("prada-paradoxe"), /--only needs/);
  await assert.rejects(
    () => runCommons({ root: "/nonexistent", apply: true }),
    /visually reviewed/,
  );
});

import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileAtomic } from "../../scripts/atomic-write.mjs";
import { runMatcher } from "../../scripts/photo-feed/match-photos.mjs";

test("atomic writes replace the file and leave no temporary behind", () => {
  const dir = mkdtempSync(join(tmpdir(), "sillage-atomic-"));
  const path = join(dir, "nested", "photos.json");
  writeFileAtomic(path, "{}\n");
  writeFileAtomic(path, "{\"a\":1}\n");
  assert.equal(readFileSync(path, "utf8"), "{\"a\":1}\n");
  assert.deepEqual(readdirSync(join(dir, "nested")), ["photos.json"]);
});

test("Commons cache keys ignore parameter order and value types", () => {
  assert.equal(
    commonsCacheKey({ action: "query", cmlimit: "500", cmtitle: "Category:Perfumes" }),
    commonsCacheKey({ cmtitle: "Category:Perfumes", cmlimit: 500, action: "query" }),
  );
  assert.notEqual(
    commonsCacheKey({ cmtitle: "Category:Perfumes" }),
    commonsCacheKey({ cmtitle: "Category:Colognes" }),
  );
});

test("Commons cache keeps only the response fields the scan reads", () => {
  const trimmed = trimCommonsResponse({
    batchcomplete: "",
    continue: { cmcontinue: "page|123" },
    query: {
      categorymembers: [{ pageid: 1, ns: 14, title: "Category:Dior perfumes" }],
      pages: {
        42: {
          pageid: 42,
          title: "File:Dior Sauvage perfume.jpg",
          categories: [{ ns: 14, title: "Category:Dior perfumes" }],
          imageinfo: [
            {
              width: 800,
              height: 1000,
              url: "https://upload.wikimedia.org/sauvage.jpg",
              thumburl: "https://upload.wikimedia.org/thumb/sauvage.jpg",
              descriptionurl: "https://commons.wikimedia.org/wiki/File:Dior_Sauvage_perfume.jpg",
              extmetadata: {
                LicenseShortName: { value: "CC BY 4.0", source: "commons-desc-page" },
                Artist: { value: "A Photographer" },
                Credit: { value: "Own work, with a long history attached" },
              },
            },
          ],
        },
      },
    },
  });
  assert.deepEqual(trimmed.continue, { cmcontinue: "page|123" });
  assert.deepEqual(trimmed.query.categorymembers, [{ title: "Category:Dior perfumes" }]);
  const page = trimmed.query.pages["42"];
  assert.deepEqual(page.categories, [{ title: "Category:Dior perfumes" }]);
  assert.deepEqual(Object.keys(page.imageinfo[0].extmetadata).sort(), [
    "Artist",
    "LicenseShortName",
  ]);
  assert.equal(page.imageinfo[0].extmetadata.LicenseShortName.value, "CC BY 4.0");
});

test("Commons cache hits, misses and persists across instances", () => {
  const dir = mkdtempSync(join(tmpdir(), "sillage-commons-cache-"));
  const path = join(dir, ".commons-cache.json");
  const params = { action: "query", list: "categorymembers", cmtitle: "Category:Perfumes" };
  const data = { query: { categorymembers: [{ title: "Category:Dior perfumes" }] } };
  const cache = createCommonsCache({ path });
  assert.equal(cache.get(params), undefined);
  cache.set(params, data);
  assert.deepEqual(cache.get(params), data);
  assert.deepEqual(cache.stats, { hits: 1, misses: 1, stored: 1, flushes: 0 });
  assert.equal(cache.flush(), true);
  assert.deepEqual(readdirSync(dir), [".commons-cache.json"]);

  const reopened = createCommonsCache({ path });
  assert.deepEqual(reopened.get(params), data);
  assert.equal(reopened.size, 1);
  const saved = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(saved.version, 1);
  assert.ok(Date.parse(Object.values(saved.entries)[0].fetchedAt) > 0);
});

test("Commons cache entries expire after the TTL", () => {
  const dir = mkdtempSync(join(tmpdir(), "sillage-commons-cache-"));
  const path = join(dir, ".commons-cache.json");
  let now = Date.parse("2026-12-28T00:00:00Z");
  const params = { action: "query", generator: "search", gsrsearch: '"Dior" perfume' };
  const cache = createCommonsCache({ path, ttlDays: 7, now: () => now });
  cache.set(params, { query: { pages: {} } });
  cache.flush();

  now += 6 * 24 * 60 * 60 * 1000;
  assert.deepEqual(createCommonsCache({ path, ttlDays: 7, now: () => now }).get(params), {
    query: { pages: {} },
  });
  // A shorter TTL makes the same entry stale.
  assert.equal(createCommonsCache({ path, ttlDays: 3, now: () => now }).get(params), undefined);

  now += 2 * 24 * 60 * 60 * 1000;
  const expired = createCommonsCache({ path, ttlDays: 7, now: () => now });
  assert.equal(expired.get(params), undefined);
  assert.equal(expired.size, 0);
  assert.throws(() => createCommonsCache({ path, ttlDays: -1 }), /non-negative/);
});

test("a corrupt Commons cache is ignored, then overwritten cleanly", () => {
  const dir = mkdtempSync(join(tmpdir(), "sillage-commons-cache-"));
  const path = join(dir, ".commons-cache.json");
  const warnings = [];
  for (const corrupt of ["not json{", "{\"entries\": []}", "\"a string\""]) {
    writeFileSync(path, corrupt);
    const cache = createCommonsCache({ path, onWarn: (warning) => warnings.push(warning) });
    assert.equal(cache.get({ action: "query" }), undefined);
    assert.equal(cache.size, 0);
  }
  assert.equal(warnings.length, 3);
  const cache = createCommonsCache({ path });
  cache.set({ action: "query" }, { query: { pages: {} } });
  cache.flush();
  assert.deepEqual(createCommonsCache({ path }).get({ action: "query" }), {
    query: { pages: {} },
  });
});

test("Commons cache honours no-cache and refresh modes", () => {
  const dir = mkdtempSync(join(tmpdir(), "sillage-commons-cache-"));
  const path = join(dir, ".commons-cache.json");
  const params = { action: "query", titles: "File:Dior Sauvage perfume.jpg" };

  const disabled = createCommonsCache({ path, enabled: false });
  disabled.set(params, { query: { pages: {} } });
  assert.equal(disabled.get(params), undefined);
  assert.equal(disabled.flush(), false);
  assert.deepEqual(readdirSync(dir), []);

  const cache = createCommonsCache({ path });
  cache.set(params, { query: { pages: { 1: { title: "File:Old.jpg" } } } });
  cache.flush();
  const refreshed = createCommonsCache({ path, refresh: true });
  assert.equal(refreshed.get(params), undefined, "refresh ignores what is on disk");
  refreshed.set(params, { query: { pages: { 2: { title: "File:New.jpg" } } } });
  refreshed.flush();
  assert.deepEqual(createCommonsCache({ path }).get(params), {
    query: { pages: { 2: { title: "File:New.jpg" } } },
  });
});

test("Commons command line parses cache flags and rejects bad ones", () => {
  assert.deepEqual(parseCommonsArgs([]), {
    root: null,
    apply: false,
    only: [],
    reject: [],
    rejectOnly: false,
    cacheTtlDays: 7,
    noCache: false,
    refreshCache: false,
  });
  const args = parseCommonsArgs([
    "--root", "/repo",
    "--reject", "a-one|File:A.jpg|wrong variant",
    "--reject-only",
    "--cache-ttl-days", "14",
  ]);
  assert.equal(args.root, "/repo");
  assert.deepEqual(args.reject, ["a-one|File:A.jpg|wrong variant"]);
  assert.equal(args.rejectOnly, true);
  assert.equal(args.cacheTtlDays, 14);
  assert.equal(parseCommonsArgs(["--no-cache"]).noCache, true);
  assert.equal(parseCommonsArgs(["--refresh-cache"]).refreshCache, true);
  assert.throws(() => parseCommonsArgs(["--cache-ttl-days", "soon"]), /non-negative/);
  assert.throws(() => parseCommonsArgs(["--cache-ttl-days", "-2"]), /non-negative/);
  assert.throws(() => parseCommonsArgs(["--cache-ttl-days"]), /needs a value/);
  assert.throws(
    () => parseCommonsArgs(["--no-cache", "--refresh-cache"]),
    /cannot be combined/,
  );
  assert.throws(() => parseCommonsArgs(["--apply-everything"]), /Unknown argument/);
});

// A Commons API stand-in: empty category trees, one licensed file per
// category listing and per brand search.
function commonsScanFetch(counter) {
  const page = (title) => ({
    title,
    categories: [{ title: "Category:Dior perfumes" }],
    imageinfo: [
      {
        width: 800,
        height: 1000,
        url: "https://upload.wikimedia.org/sauvage.jpg",
        thumburl: "https://upload.wikimedia.org/thumb/sauvage.jpg",
        descriptionurl: "https://commons.wikimedia.org/wiki/File:Dior_Sauvage.jpg",
        extmetadata: {
          LicenseShortName: { value: "CC BY 4.0" },
          Artist: { value: "A Photographer" },
          Credit: { value: "drop me before caching" },
        },
      },
    ],
  });
  return async (url) => {
    counter.calls++;
    counter.inFlight = (counter.inFlight ?? 0) + 1;
    counter.peak = Math.max(counter.peak ?? 0, counter.inFlight);
    await new Promise((resolve) => setTimeout(resolve, 1));
    counter.inFlight--;
    const params = new URL(url).searchParams;
    assert.equal(params.get("maxlag"), "5");
    let data;
    if (params.get("list") === "categorymembers") {
      data = { query: { categorymembers: [] } };
    } else if (params.get("generator") === "categorymembers") {
      data = { query: { pages: { 1: page("File:Dior Sauvage perfume.jpg") } } };
    } else {
      data = { query: { pages: { 2: page("File:Dior Sauvage bottle.jpg") } } };
    }
    return { ok: true, status: 200, json: async () => data };
  };
}

test("a cached Commons scan resumes without refetching", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sillage-commons-cache-"));
  const path = join(dir, ".commons-cache.json");
  const counter = { calls: 0 };
  const progress = [];
  const first = await scanCommonsFiles(commonsScanFetch(counter), ["Dior"], {
    cache: createCommonsCache({ path }),
    onProgress: (line) => progress.push(line),
  });
  assert.deepEqual(
    first.map((file) => file.title).sort(),
    ["File:Dior Sauvage bottle.jpg", "File:Dior Sauvage perfume.jpg"],
  );
  // Six roots, six category listings, four brand searches.
  assert.equal(counter.calls, 16);
  assert.ok(counter.peak <= 4, `peak in flight ${counter.peak}`);
  assert.ok(progress.some((line) => line.startsWith("Commons root Category:Perfumes:")));
  assert.ok(
    progress.some((line) => line.includes("Commons brand 1/1 Dior: 4 files (0 cached, 4 fetched)")),
    progress.join("\n"),
  );
  assert.ok(!readFileSync(path, "utf8").includes("drop me before caching"));

  counter.calls = 0;
  progress.length = 0;
  const second = await scanCommonsFiles(commonsScanFetch(counter), ["Dior"], {
    cache: createCommonsCache({ path }),
    onProgress: (line) => progress.push(line),
  });
  assert.equal(counter.calls, 0, "every response came from cache");
  assert.deepEqual(
    second.map((file) => file.title).sort(),
    first.map((file) => file.title).sort(),
  );
  assert.ok(
    progress.some((line) => line.includes("Commons brand 1/1 Dior: 4 files (4 cached, 0 fetched)")),
    progress.join("\n"),
  );

  counter.calls = 0;
  await scanCommonsFiles(commonsScanFetch(counter), ["Dior"], {
    cache: createCommonsCache({ path, refresh: true }),
  });
  assert.equal(counter.calls, 16, "refresh refetches everything");
});

test("Commons brand searches follow pagination past the first page", async () => {
  let searchCalls = 0;
  const page = (title) => ({
    title,
    categories: [{ title: "Category:Dior perfumes" }],
    imageinfo: [{
      width: 800, height: 1000,
      url: "https://upload.wikimedia.org/x.jpg",
      thumburl: "https://upload.wikimedia.org/thumb/x.jpg",
      descriptionurl: "https://commons.wikimedia.org/wiki/File:X.jpg",
      extmetadata: {
        LicenseShortName: { value: "CC BY 4.0" },
        Artist: { value: "A Photographer" },
      },
    }],
  });
  const fetchImpl = async (url) => {
    const params = new URL(url).searchParams;
    let data = { query: { pages: {}, categorymembers: [] } };
    if (params.get("generator") === "search") {
      searchCalls++;
      data = params.get("gsroffset")
        ? { query: { pages: { 2: page("File:Dior Sauvage bottle page two.jpg") } } }
        : {
            continue: { gsroffset: 100 },
            query: { pages: { 1: page("File:Dior Sauvage bottle page one.jpg") } },
          };
    }
    return { ok: true, status: 200, json: async () => data };
  };
  const files = await scanCommonsFiles(fetchImpl, ["Dior"]);
  assert.deepEqual(
    files.map((file) => file.title).sort(),
    ["File:Dior Sauvage bottle page one.jpg", "File:Dior Sauvage bottle page two.jpg"],
  );
  assert.equal(searchCalls, 8, "four queries, two pages each");
});

test("Commons scan retries a maxlag refusal instead of reading it as empty", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => "0" },
        json: async () => ({ error: { code: "maxlag", info: "Waiting for a replica" } }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ query: { pages: {}, categorymembers: [] } }),
    };
  };
  assert.deepEqual(await scanCommonsFiles(fetchImpl, []), []);
  assert.ok(calls > 6, "the refused request was retried");
});

test("a Commons search that stays busy is skipped, warned about and not cached", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sillage-commons-cache-"));
  const path = join(dir, ".commons-cache.json");
  let searchCalls = 0;
  const fetchImpl = async (url) => {
    const params = new URL(url).searchParams;
    if (params.get("generator") === "search") {
      searchCalls++;
      return {
        ok: true,
        status: 200,
        headers: { get: () => "0" },
        json: async () => ({
          error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy" },
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ query: { pages: {}, categorymembers: [] } }),
    };
  };
  const warnings = [];
  const cache = createCommonsCache({ path });
  const files = await scanCommonsFiles(fetchImpl, ["Dior"], {
    cache,
    onWarn: (warning) => warnings.push(warning),
  });
  assert.deepEqual(files, []);
  assert.equal(warnings.length, 4, "one warning per skipped brand search");
  assert.match(warnings[0], /too busy, skipping/);
  // Six roots and six category listings cached; the busy searches are not.
  assert.equal(cache.size, 12);

  searchCalls = 0;
  await scanCommonsFiles(fetchImpl, ["Dior"], {
    cache: createCommonsCache({ path }),
    onWarn: () => {},
  });
  assert.equal(searchCalls, 8, "busy searches are retried next run, two attempts each");
});

// A throwaway repo root: unified catalogue, empty manifest, one feed.
function matcherFixture() {
  const root = mkdtempSync(join(tmpdir(), "sillage-matcher-"));
  mkdirSync(join(root, "explorer", "dist"), { recursive: true });
  mkdirSync(join(root, "scripts", "photo-feed", "feeds"), { recursive: true });
  const catalogue = [
    { id: "a-one", brand: "Dior", name: "One", concentration: "Eau de Parfum" },
    { id: "b-two", brand: "Dior", name: "Two", concentration: "Eau de Parfum" },
    { id: "c-three", brand: "Dior", name: "Three", concentration: "Eau de Parfum" },
    { id: "z-absent", brand: "Dior", name: "Absent", concentration: "Eau de Parfum" },
  ];
  writeFileSync(
    join(root, "explorer", "dist", "catalogue-all.json"),
    JSON.stringify({ version: "test", count: catalogue.length, fragrances: catalogue }),
  );
  writeFileSync(join(root, "explorer", "dist", "photos.json"), "{}\n");
  const feed = [
    "product_name,brand,aw_image_url,aw_deep_link",
    ...["One", "Two", "Three"].map(
      (name) =>
        `Dior ${name} Eau de Parfum 100ml,Dior,https://example.test/${name.toLowerCase()}.png,https://example.test/${name.toLowerCase()}`,
    ),
  ].join("\n") + "\n";
  writeFileSync(join(root, "scripts", "photo-feed", "feeds", "retailer.csv"), feed);
  // Distinct bytes per image so the duplicate-packshot guard stays quiet.
  const downloadImage = async (url) => {
    const buffer = pngHeader(400, 500);
    buffer[32] = [...url].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 251;
    return buffer;
  };
  return { root, downloadImage };
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

test("matcher batches with --limit and resumes from state", async () => {
  const { root, downloadImage } = matcherFixture();
  const options = { root, downloadImage, today: "2026-12-15" };

  const first = await runMatcher({ ...options, limit: 2 });
  assert.equal(first.checked, 2);
  assert.equal(first.matched, 2);
  assert.equal(first.deferred, 2);
  assert.equal(Object.keys(readJson(join(root, "explorer", "dist", "photos.json"))).length, 2);

  // The next run does not re-check or re-download the first batch: the
  // photographed entries are skipped and only the remainder is checked.
  const second = await runMatcher({ ...options, limit: 2 });
  assert.equal(second.checked, 2);
  assert.equal(second.matched, 1);
  assert.equal(second.unmatched, 1);
  assert.equal(second.deferred, 0);
  assert.equal(second.withPhoto, 3);

  // A third run on the same feed checks nothing: matched entries have a
  // photo and the unmatched entry is recorded against this feed hash.
  const third = await runMatcher(options);
  assert.equal(third.checked, 0);
  assert.equal(third.skippedAlreadyPhoto, 3);
  assert.equal(third.skippedUnchanged, 1);
  assert.equal(third.downloads, 0);

  const photos = readJson(join(root, "explorer", "dist", "photos.json"));
  assert.match(photos["a-one"].sha256, /^[0-9a-f]{64}$/);
  assert.equal(photos["a-one"].sourceType, "awin-feed");
  assert.ok(photos["a-one"].licence.includes("Awin"));
});

test("matcher checkpoints matched photos before the run ends", async () => {
  const { root } = matcherFixture();
  let seenAtThirdDownload = null;
  const downloadImage = async (url) => {
    if (url.includes("three")) {
      // By the third download, the first two matches must already be on
      // disk: a crash here would keep them instead of losing the run.
      seenAtThirdDownload = Object.keys(
        readJson(join(root, "explorer", "dist", "photos.json")),
      ).sort();
    }
    const buffer = pngHeader(400, 500);
    buffer[32] = [...url].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 251;
    return buffer;
  };
  const report = await runMatcher({
    root,
    downloadImage,
    today: "2026-12-15",
    checkpointEvery: 1,
  });
  assert.equal(report.matched, 3);
  assert.ok(report.checkpoints >= 3);
  assert.deepEqual(seenAtThirdDownload, ["a-one", "b-two"]);
  const state = readJson(join(root, "scripts", "photo-feed", "state.json"));
  assert.equal(state.entries["z-absent"].status, "unmatched");
  assert.equal(state.feeds.retailer.rows, 3);
});

test("matcher rejects a non-positive batch limit", async () => {
  const { root, downloadImage } = matcherFixture();
  await assert.rejects(
    () => runMatcher({ root, downloadImage, limit: 0 }),
    /limit must be a positive integer/,
  );
});

test("a concentration sibling makes a name-only match unsafe to auto-apply", () => {
  const catalogue = [
    sauvageEdp,
    sauvageParfum,
    reflectionMan,
    { id: "amouage-reflection-woman", brand: "Amouage", name: "Reflection Woman", concentration: "Eau de Parfum" },
  ];
  const index = buildSiblingIndex(catalogue);
  // Sauvage exists at two concentrations: an unstated row could be either.
  assert.equal(hasConcentrationSibling(sauvageEdp, index), true);
  assert.equal(hasConcentrationSibling(sauvageParfum, index), true);
  // Reflection Man has no same-name sibling at another concentration.
  assert.equal(hasConcentrationSibling(reflectionMan, index), false);
});

test("matcher records name-only sibling matches for review, never as photos", async () => {
  const root = mkdtempSync(join(tmpdir(), "sillage-review-"));
  mkdirSync(join(root, "explorer", "dist"), { recursive: true });
  mkdirSync(join(root, "scripts", "photo-feed", "feeds"), { recursive: true });
  const catalogue = [sauvageEdp, sauvageParfum, reflectionMan];
  writeFileSync(
    join(root, "explorer", "dist", "catalogue-all.json"),
    JSON.stringify({ version: "test", count: catalogue.length, fragrances: catalogue }),
  );
  writeFileSync(join(root, "explorer", "dist", "photos.json"), "{}\n");
  writeFileSync(
    join(root, "scripts", "photo-feed", "feeds", "retailer.csv"),
    [
      "product_name,brand,aw_image_url,aw_deep_link",
      // No concentration stated, and Sauvage has EDP + Parfum siblings.
      "Dior Sauvage 100ml,Dior,https://example.test/sauvage.png,https://example.test/sauvage",
      // No concentration stated, but no sibling: safe to auto-apply.
      "Amouage Reflection Man 100ml,Amouage,https://example.test/reflection.png,https://example.test/reflection",
    ].join("\n") + "\n",
  );
  const downloadImage = async (url) => {
    const buffer = pngHeader(400, 500);
    buffer[32] = [...url].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 251;
    return buffer;
  };
  const report = await runMatcher({ root, downloadImage, today: "2026-12-18" });
  assert.equal(report.matched, 1);
  assert.deepEqual(report.matchedIds, ["amouage-reflection-man"]);
  assert.equal(report.review, 2);
  assert.deepEqual(report.reviewIds.sort(), ["dior-sauvage-eau-de-parfum", "dior-sauvage-parfum"]);
  const photos = readJson(join(root, "explorer", "dist", "photos.json"));
  assert.deepEqual(Object.keys(photos), ["amouage-reflection-man"]);
  const state = readJson(join(root, "scripts", "photo-feed", "state.json"));
  assert.equal(state.entries["dior-sauvage-eau-de-parfum"].status, "review");
  // Preview is equally honest: the sibling matches are not would-be photos.
  const preview = await runMatcher({
    root,
    downloadImage,
    today: "2026-12-18",
    preview: true,
    feed: join(root, "scripts", "photo-feed", "feeds", "retailer.csv"),
    outDir: join(root, "preview"),
  });
  assert.equal(preview.review, 2);
  assert.deepEqual(
    Object.keys(readJson(join(root, "preview", "preview-photos.json"))),
    [],
  );
});

test("only GTIN-shaped feed EANs are recorded", () => {
  assert.equal(normaliseEan("3348901419470"), "3348901419470");
  assert.equal(normaliseEan("3348 9014-19470"), "3348901419470");
  assert.equal(normaliseEan("123"), null);
  assert.equal(normaliseEan("not-a-barcode"), null);
  assert.equal(normaliseEan(""), null);
  assert.equal(normaliseEan(undefined), null);
});

test("per-feed brand exclusions and EAN provenance are enforced", async () => {
  const root = mkdtempSync(join(tmpdir(), "sillage-excluded-"));
  mkdirSync(join(root, "explorer", "dist"), { recursive: true });
  mkdirSync(join(root, "scripts", "photo-feed", "feeds"), { recursive: true });
  const catalogue = [
    sauvageEdp,
    { id: "amouage-reflection-man", brand: "Amouage", name: "Reflection Man", concentration: "Eau de Parfum" },
  ];
  writeFileSync(
    join(root, "explorer", "dist", "catalogue-all.json"),
    JSON.stringify({ version: "test", count: catalogue.length, fragrances: catalogue }),
  );
  writeFileSync(join(root, "explorer", "dist", "photos.json"), "{}\n");
  // Programme terms that forbid promoting a brand are config, enforced
  // before matching: the Dior row can never become a photo from here.
  writeFileSync(
    join(root, "scripts", "photo-feed", "feeds.example.json"),
    JSON.stringify({
      retailers: [
        { slug: "boots", name: "Boots.com", excludeBrands: ["Dior", "Chanel", "Jo Malone"] },
      ],
    }),
  );
  writeFileSync(
    join(root, "scripts", "photo-feed", "feeds", "boots.csv"),
    [
      "product_name,brand,ean,aw_image_url,aw_deep_link",
      "Dior Sauvage Eau de Parfum 100ml,Dior,3348901419470,https://example.test/sauvage.png,https://example.test/sauvage",
      "Amouage Reflection Man Eau de Parfum 100ml,Amouage,701666410095,https://example.test/reflection.png,https://example.test/reflection",
    ].join("\n") + "\n",
  );
  const downloadImage = async (url) => {
    const buffer = pngHeader(400, 500);
    buffer[32] = [...url].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 251;
    return buffer;
  };
  const report = await runMatcher({ root, downloadImage, today: "2026-12-18" });
  assert.equal(report.excludedBrandRows, 1);
  assert.deepEqual(report.matchedIds, ["amouage-reflection-man"]);
  const photos = readJson(join(root, "explorer", "dist", "photos.json"));
  assert.equal(photos["amouage-reflection-man"].ean, "701666410095");
  assert.equal(photos["amouage-reflection-man"].credit, "Amouage / Boots.com");
  assert.equal(photos["dior-sauvage-eau-de-parfum"], undefined);
});

import { parseFeedXml } from "../../scripts/photo-feed/xml-feed.mjs";

test("Heureka-style XML feeds map to matcher rows", () => {
  const rows = parseFeedXml(`<?xml version="1.0" encoding="UTF-8"?>
<SHOP>
  <SHOPITEM>
    <PRODUCTNAME>Nishane Wulong Cha Extrait de Parfum 100 ml</PRODUCTNAME>
    <MANUFACTURER>Nishane</MANUFACTURER>
    <EAN>8681000000000</EAN>
    <IMGURL>https://example.test/wulong.jpg</IMGURL>
    <URL>https://example.test/wulong?a=1&amp;b=2</URL>
    <PRICE_VAT>280.00</PRICE_VAT>
  </SHOPITEM>
  <SHOPITEM>
    <PRODUCTNAME><![CDATA[BDK Gris Charnel Eau de Parfum 100 ml]]></PRODUCTNAME>
    <MANUFACTURER>BDK Parfums</MANUFACTURER>
    <IMGURL>https://example.test/gris.jpg</IMGURL>
    <URL>https://example.test/gris</URL>
  </SHOPITEM>
</SHOP>`);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].brand, "Nishane");
  assert.equal(rows[0].ean, "8681000000000");
  assert.equal(rows[0].deepLink, "https://example.test/wulong?a=1&b=2");
  assert.equal(matchEntryToRows(wulongCha, rows)?.confidence, "exact");
});

test("Google Merchant RSS feeds map to matcher rows", () => {
  const rows = parseFeedXml(`<rss><channel><item>
    <title>Dior Sauvage Eau de Parfum 100ml</title>
    <g:brand>Dior</g:brand>
    <g:gtin>3348901419470</g:gtin>
    <g:image_link>https://example.test/sauvage.jpg</g:image_link>
    <link>https://example.test/sauvage</link>
    <g:price>100.00 GBP</g:price>
  </item></channel></rss>`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].brand, "Dior");
  assert.equal(rows[0].imageUrl, "https://example.test/sauvage.jpg");
  assert.deepEqual(parseFeedXml("<html>not a feed</html>"), []);
});

test("an XML feed without captured programme terms is refused, then accepted once captured", async () => {
  const root = mkdtempSync(join(tmpdir(), "sillage-xml-"));
  mkdirSync(join(root, "explorer", "dist"), { recursive: true });
  mkdirSync(join(root, "scripts", "photo-feed", "feeds"), { recursive: true });
  writeFileSync(
    join(root, "explorer", "dist", "catalogue-all.json"),
    JSON.stringify({ version: "test", count: 1, fragrances: [wulongCha] }),
  );
  writeFileSync(join(root, "explorer", "dist", "photos.json"), "{}\n");
  writeFileSync(
    join(root, "scripts", "photo-feed", "feeds", "notino.xml"),
    `<SHOP><SHOPITEM><PRODUCTNAME>Nishane Wulong Cha Extrait de Parfum 100 ml</PRODUCTNAME><MANUFACTURER>Nishane</MANUFACTURER><EAN>8681000000000</EAN><IMGURL>https://example.test/wulong.png</IMGURL><URL>https://example.test/wulong</URL></SHOPITEM></SHOP>`,
  );
  const configPath = join(root, "scripts", "photo-feed", "feeds.example.json");
  const retailer = {
    slug: "notino", name: "Notino", sourceType: "vivnetworks-feed",
    requiresLicenceTerms: true,
  };
  writeFileSync(configPath, JSON.stringify({ retailers: [retailer] }));
  const downloadImage = async () => pngHeader(400, 500);
  const refused = await runMatcher({ root, downloadImage, today: "2026-12-18" });
  assert.equal(refused.matched, 0);
  assert.equal(refused.skippedFeeds.length, 1);
  assert.match(refused.skippedFeeds[0].reason, /licence/);
  assert.deepEqual(readJson(join(root, "explorer", "dist", "photos.json")), {});

  retailer.licence = "VIVnetworks Notino programme: product image from the accepted publisher XML feed";
  retailer.licenceUrl = "https://example.test/programme-terms";
  writeFileSync(configPath, JSON.stringify({ retailers: [retailer] }));
  const accepted = await runMatcher({ root, downloadImage, today: "2026-12-18" });
  assert.equal(accepted.matched, 1);
  const photo = readJson(join(root, "explorer", "dist", "photos.json"))["nishane-wulong-cha"];
  assert.equal(photo.sourceType, "vivnetworks-feed");
  assert.equal(photo.credit, "Nishane / Notino");
  assert.equal(photo.ean, "8681000000000");
  assert.equal(photo.licenceUrl, "https://example.test/programme-terms");
});

import {
  findOpenverseCandidates,
  openverseCandidateFor,
  openverseCredentialsFromEnv,
  openverseLicenceAllowed,
  parseOpenverseArgs,
  runOpenverse,
} from "../../scripts/photo-feed/openverse.mjs";
import { buildQaQueue, qaCandidateKey } from "../../scripts/photo-feed/qa-queue.mjs";

test("Openverse licences are limited to CC0, CC BY and CC BY-SA", () => {
  for (const licence of ["cc0", "by", "by-sa", "BY-SA"]) {
    assert.equal(openverseLicenceAllowed(licence), true, licence);
  }
  for (const licence of ["by-nc", "by-nd", "by-nc-sa", "by-nc-nd", "", null]) {
    assert.equal(openverseLicenceAllowed(licence), false, String(licence));
  }
});

test("Openverse candidates need exact brand and name, no wrong concentration", () => {
  const entry = { id: "dior-sauvage-edt", brand: "Dior", name: "Sauvage", concentration: "Eau de Toilette" };
  const item = (overrides) => ({
    id: "1", title: "Dior Sauvage Eau de Toilette perfume bottle",
    creator: "A Photographer", license: "by-sa", license_version: "4.0",
    license_url: "https://creativecommons.org/licenses/by-sa/4.0/",
    url: "https://example.test/sauvage.jpg",
    foreign_landing_url: "https://example.test/photo/1",
    provider: "flickr", tags: [{ name: "perfume" }],
    ...overrides,
  });
  assert.ok(openverseCandidateFor(entry, item({})));
  // Non-commercial licence, gift set, wrong concentration and a
  // generic title are never candidates.
  assert.equal(openverseCandidateFor(entry, item({ license: "by-nc-sa" })), null);
  assert.equal(openverseCandidateFor(entry, item({ title: "Dior Sauvage Eau de Toilette gift set" })), null);
  assert.equal(openverseCandidateFor(entry, item({ title: "Dior Sauvage Eau de Parfum perfume bottle" })), null);
  assert.equal(openverseCandidateFor(entry, item({ title: "Perfume Bottles" })), null);
  assert.equal(openverseCandidateFor(entry, item({ title: "Chanel Sauvage perfume" })), null);
  // An unstated concentration surfaces for visual review, labelled.
  const unstated = openverseCandidateFor(entry, item({ title: "Dior Sauvage perfume bottle" }));
  assert.match(unstated.reviewReason, /concentration unstated/);
  // One image matching two entries is ambiguous, never guessed.
  const pairs = findOpenverseCandidates(
    [entry, { ...entry, id: "dior-sauvage-2" }],
    [item({})],
  );
  assert.equal(pairs.length, 2);
  assert.ok(pairs.every((pair) => pair.ambiguous));
});

test("Openverse scan stops at a 429 and reports the retry-after", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return {
      ok: false, status: 429,
      headers: { get: () => "3600" },
      json: async () => ({}),
    };
  };
  const report = await runOpenverse({
    catalogue: [{ id: "a", brand: "Armaf", name: "One", concentration: null }],
    photos: {},
    fetchImpl,
    delayMs: 0,
    noCache: true,
    env: {},
  });
  assert.equal(calls, 1, "the scan stops instead of retrying into a longer block");
  assert.equal(report.blocked.brand, "Armaf");
  assert.equal(report.blocked.retryAfterSeconds, 3600);
  assert.deepEqual(report.candidates, []);
  assert.throws(() => parseOpenverseArgs(["--limit-brands", "0"]), /positive/);
  assert.throws(() => parseOpenverseArgs(["--bogus"]), /Unknown argument/);
});

test("Openverse credentials resolve from the environment only", () => {
  assert.deepEqual(openverseCredentialsFromEnv({}), { mode: "anonymous" });
  assert.deepEqual(openverseCredentialsFromEnv({ OPENVERSE_CLIENT_ID: "  " }), { mode: "anonymous" });
  assert.equal(
    openverseCredentialsFromEnv({ OPENVERSE_CLIENT_ID: "id", OPENVERSE_CLIENT_SECRET: "secret" }).mode,
    "client-credentials",
  );
  // A ready-made token wins over the client pair.
  assert.equal(
    openverseCredentialsFromEnv({
      OPENVERSE_ACCESS_TOKEN: "token",
      OPENVERSE_CLIENT_ID: "id",
      OPENVERSE_CLIENT_SECRET: "secret",
    }).mode,
    "access-token",
  );
  // Half a pair fails loudly, naming the missing variable, never a value.
  assert.throws(
    () => openverseCredentialsFromEnv({ OPENVERSE_CLIENT_SECRET: "do-not-print-me" }),
    (error) => /OPENVERSE_CLIENT_ID is missing/.test(error.message) && !error.message.includes("do-not-print-me"),
  );
  assert.throws(
    () => openverseCredentialsFromEnv({ OPENVERSE_CLIENT_ID: "id" }),
    /OPENVERSE_CLIENT_SECRET is missing/,
  );
});

test("Openverse client credentials exchange once and authorise searches", async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("/auth_tokens/token/")) {
      return { ok: true, status: 200, headers: { get: () => null },
        json: async () => ({ access_token: "fake-bearer-token", expires_in: 36000 }) };
    }
    return { ok: true, status: 200, headers: { get: () => null },
      json: async () => ({ results: [] }) };
  };
  const catalogue = [
    { id: "a", brand: "Armaf", name: "One", concentration: null },
    { id: "b", brand: "Afnan", name: "Two", concentration: null },
  ];
  const report = await runOpenverse({
    catalogue, photos: {}, fetchImpl, delayMs: 0, noCache: true,
    env: { OPENVERSE_CLIENT_ID: "fake-id", OPENVERSE_CLIENT_SECRET: "fake-secret" },
  });
  assert.equal(report.auth, "client-credentials");
  assert.deepEqual(report.brandsSearched.sort(), ["Afnan", "Armaf"]);
  const tokenCalls = calls.filter((call) => call.url.includes("/auth_tokens/token/"));
  assert.equal(tokenCalls.length, 1, "one token exchange serves every brand");
  assert.equal(tokenCalls[0].init.method, "POST");
  const body = new URLSearchParams(tokenCalls[0].init.body);
  assert.equal(body.get("grant_type"), "client_credentials");
  assert.equal(body.get("client_id"), "fake-id");
  const searches = calls.filter((call) => call.url.includes("/v1/images/"));
  assert.equal(searches.length, 2);
  assert.ok(searches.every((call) => call.init.headers.Authorization === "Bearer fake-bearer-token"));
  // Neither the secret nor the token reaches the report (or the QA queue).
  const serialised = JSON.stringify(report);
  assert.ok(!serialised.includes("fake-secret") && !serialised.includes("fake-bearer-token"));

  // A ready-made token skips the exchange; anonymous sends no header.
  for (const [env, auth, header] of [
    [{ OPENVERSE_ACCESS_TOKEN: "ready-token" }, "access-token", "Bearer ready-token"],
    [{}, "anonymous", undefined],
  ]) {
    calls.length = 0;
    const next = await runOpenverse({
      catalogue: [catalogue[0]], photos: {}, fetchImpl, delayMs: 0, noCache: true, env,
    });
    assert.equal(next.auth, auth);
    assert.equal(calls.filter((call) => call.url.includes("/auth_tokens/")).length, 0);
    assert.equal(calls[0].init.headers.Authorization, header);
  }
});

test("Openverse authentication failure stops the scan without leaking", async () => {
  let searches = 0;
  const fetchImpl = async (url) => {
    if (String(url).includes("/auth_tokens/token/")) {
      return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({}) };
    }
    searches++;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [] }) };
  };
  const report = await runOpenverse({
    catalogue: [{ id: "a", brand: "Armaf", name: "One", concentration: null }],
    photos: {}, fetchImpl, delayMs: 0, noCache: true,
    env: { OPENVERSE_CLIENT_ID: "fake-id", OPENVERSE_CLIENT_SECRET: "fake-secret" },
  });
  assert.equal(searches, 0, "no anonymous fallback after a failed exchange");
  assert.equal(report.blocked.reason, "authentication-failed");
  assert.match(report.blocked.detail, /HTTP 401/);
  assert.ok(!JSON.stringify(report).includes("fake-secret"));
});

import {
  europeanaCandidateFor,
  europeanaLicence,
  findEuropeanaCandidates,
  parseEuropeanaArgs,
  runEuropeana,
} from "../../scripts/photo-feed/europeana.mjs";

test("Europeana rights are limited to CC0, Public Domain Mark, CC BY and CC BY-SA", () => {
  const allowed = [
    ["http://creativecommons.org/publicdomain/zero/1.0/", "CC0 1.0"],
    ["https://creativecommons.org/publicdomain/mark/1.0/", "Public Domain Mark 1.0"],
    ["http://creativecommons.org/licenses/by/4.0/", "CC BY 4.0"],
    ["https://creativecommons.org/licenses/by-sa/3.0/deed.en", "CC BY-SA 3.0"],
  ];
  for (const [uri, label] of allowed) {
    assert.equal(europeanaLicence({ rights: [uri] }).licence, label, uri);
  }
  const refused = [
    "https://creativecommons.org/licenses/by-nc/4.0/",
    "https://creativecommons.org/licenses/by-nd/4.0/",
    "https://creativecommons.org/licenses/by-nc-sa/4.0/",
    "https://creativecommons.org/licenses/by-nc-nd/4.0/",
    "http://rightsstatements.org/vocab/InC/1.0/",
    "http://rightsstatements.org/vocab/NoC-NC/1.0/",
    "https://example.test/some-licence",
    "",
  ];
  for (const uri of refused) {
    assert.equal(europeanaLicence({ rights: [uri] }), null, uri);
  }
  assert.equal(europeanaLicence({ rights: [] }), null);
  assert.equal(europeanaLicence({}), null);
  // One allowed statement beside an in-copyright one is still refused.
  assert.equal(
    europeanaLicence({
      rights: [
        "https://creativecommons.org/licenses/by/4.0/",
        "http://rightsstatements.org/vocab/InC/1.0/",
      ],
    }),
    null,
  );
});

test("Europeana candidates need exact brand and name, no wrong concentration", () => {
  const entry = { id: "guerlain-shalimar-edp", brand: "Guerlain", name: "Shalimar", concentration: "Eau de Parfum" };
  const item = (overrides) => ({
    id: "/123/abc",
    dcTitle: ["Guerlain Shalimar Eau de Parfum perfume bottle"],
    dcCreator: ["A Museum"],
    dataProvider: ["Example Museum"],
    edmPreview: ["https://example.test/shalimar.jpg"],
    edmIsShownAt: ["https://example.test/item/abc"],
    rights: ["https://creativecommons.org/licenses/by-sa/4.0/"],
    ...overrides,
  });
  const candidate = europeanaCandidateFor(entry, item({}));
  assert.equal(candidate.licence, "CC BY-SA 4.0");
  assert.equal(europeanaCandidateFor(entry, item({ rights: ["https://creativecommons.org/licenses/by-nc/4.0/"] })), null);
  assert.equal(europeanaCandidateFor(entry, item({ dcTitle: ["Guerlain Shalimar Eau de Toilette perfume"] })), null);
  assert.equal(europeanaCandidateFor(entry, item({ dcTitle: ["Guerlain Shalimar Eau de Parfum gift set"] })), null);
  assert.equal(europeanaCandidateFor(entry, item({ dcTitle: ["Perfume Bottles"] })), null);
  assert.equal(europeanaCandidateFor(entry, item({ edmPreview: ["http://example.test/shalimar.jpg"] })), null);
  const unstated = europeanaCandidateFor(entry, item({ dcTitle: ["Guerlain Shalimar perfume bottle"] }));
  assert.match(unstated.reviewReason, /concentration unstated/);
  const pairs = findEuropeanaCandidates([entry, { ...entry, id: "guerlain-shalimar-2" }], [item({})]);
  assert.equal(pairs.length, 2);
  assert.ok(pairs.every((pair) => pair.ambiguous));
  // Candidate finder only: there is no apply route to switch on.
  assert.throws(() => parseEuropeanaArgs(["--apply"]), /Unknown argument/);
});

test("Europeana scan needs a key, sends it as a header, and stops at a 429", async () => {
  const catalogue = [{ id: "guerlain-shalimar-edp", brand: "Guerlain", name: "Shalimar", concentration: "Eau de Parfum" }];
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error("must not be called"); };
  const skipped = await runEuropeana({ catalogue, photos: {}, fetchImpl, env: {}, noCache: true });
  assert.equal(skipped.skipped, "no-api-key");
  assert.equal(calls, 0, "no key, no request");
  assert.deepEqual(skipped.candidates, []);

  const seen = [];
  const item = {
    id: "/123/abc", dcTitle: ["Guerlain Shalimar Eau de Parfum perfume bottle"],
    dcCreator: ["A Museum"], dataProvider: ["Example Museum"],
    edmPreview: ["https://example.test/shalimar.jpg"],
    edmIsShownAt: ["https://example.test/item/abc"],
    rights: ["http://creativecommons.org/publicdomain/zero/1.0/"],
  };
  const okFetch = async (url, init) => {
    seen.push({ url: String(url), init });
    return { ok: true, status: 200, headers: { get: () => null },
      json: async () => ({ items: [item] }) };
  };
  const report = await runEuropeana({
    catalogue, photos: {}, fetchImpl: okFetch, delayMs: 0, noCache: true,
    env: { EUROPEANA_API_KEY: "fake-europeana-key" },
  });
  assert.equal(report.candidates.length, 1);
  assert.equal(report.candidates[0].sourceType, "europeana");
  assert.equal(report.candidates[0].licence, "CC0 1.0");
  assert.equal(report.candidates[0].europeanaId, "/123/abc");
  assert.equal(seen[0].init.headers["X-Api-Key"], "fake-europeana-key");
  assert.ok(!seen[0].url.includes("fake-europeana-key"), "the key never travels in the URL");
  assert.match(seen[0].url, /reusability=open/);
  assert.ok(!JSON.stringify(report).includes("fake-europeana-key"));
  // The QA queue keys Europeana candidates by their Europeana id.
  assert.match(qaCandidateKey(report.candidates[0]), /europeana\|guerlain-shalimar-edp\|\/123\/abc/);

  let limited = 0;
  const limitedFetch = async () => {
    limited++;
    return { ok: false, status: 429, headers: { get: () => "600" }, json: async () => ({}) };
  };
  const blocked = await runEuropeana({
    catalogue, photos: {}, fetchImpl: limitedFetch, delayMs: 0, noCache: true,
    env: { EUROPEANA_API_KEY: "fake-europeana-key" },
  });
  assert.equal(limited, 1, "the scan stops instead of retrying into a longer block");
  assert.equal(blocked.blocked.reason, "rate-limited");
  assert.equal(blocked.blocked.retryAfterSeconds, 600);
});

test("QA queue preserves reviewed verdicts across regenerations", () => {
  const catalogue = [{ id: "a-one", brand: "Dior", name: "One", concentration: "Eau de Parfum" }];
  const candidate = {
    id: "a-one", sourceType: "open-beauty-facts", title: "Dior One",
    licence: "CC BY-SA 3.0 (Open Beauty Facts contributors)",
    author: "Open Beauty Facts contributors",
    sourceUrl: "https://world.openbeautyfacts.org/product/123",
    imageUrl: "https://images.openbeautyfacts.org/123/1.jpg",
    barcode: "123", imageId: "1",
  };
  const first = buildQaQueue({
    date: "2026-12-28",
    catalogue,
    sources: [{ source: "open-beauty-facts", status: "scanned", candidates: [candidate] }],
  });
  assert.equal(first.counts["pending-visual-review"], 1);
  const reviewed = {
    ...first,
    candidates: first.candidates.map((entry) => ({
      ...entry, status: "rejected", reason: "box only", reviewed: "2026-12-28",
    })),
  };
  const second = buildQaQueue({
    date: "2027-01-04",
    catalogue,
    previous: reviewed,
    sources: [{ source: "open-beauty-facts", status: "scanned", candidates: [candidate] }],
  });
  assert.equal(second.counts.rejected, 1);
  assert.equal(second.counts["pending-visual-review"], 0);
  assert.equal(second.candidates[0].reason, "box only");
  assert.equal(second.candidates[0].key, qaCandidateKey(candidate));
  assert.equal(second.candidates[0].brand, "Dior");
});
