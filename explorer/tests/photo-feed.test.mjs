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
