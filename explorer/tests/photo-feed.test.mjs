import test from "node:test";
import assert from "node:assert/strict";
import {
  brandMatches,
  comparableRowName,
  concentrationFromText,
  isExcludedRow,
  matchEntryToRows,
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

import { matchOpenSourceEntry, obfProductToRow, reviewOpenSourceCandidate } from "../../scripts/photo-feed/open-sources.mjs";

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

import { runOpenSources } from "../../scripts/photo-feed/open-sources.mjs";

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
  for (const entry of fragranceHunter) {
    assert.ok(ids.has(entry.id), `photo pipeline cannot see ${entry.id}`);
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
  commonsCandidateFor,
  commonsLicenceAllowed,
  mapWithConcurrency,
  parseCommonsApplySpec,
  scanCommonsFiles,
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
  ]);
  // A quote in a house name must not break out of the quoted phrase.
  assert.deepEqual(commonsBrandSearchQueries('Penhaligon"s'), [
    '"Penhaligons" perfume filetype:bitmap',
    '"Penhaligons" parfum filetype:bitmap',
    'intitle:"Penhaligons" filetype:bitmap',
  ]);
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
