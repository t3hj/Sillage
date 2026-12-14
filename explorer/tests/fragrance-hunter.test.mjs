import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFragranceHunter,
  cleanName,
  mapFragranceHunterRow,
} from '../../scripts/fragrance-hunter-map.mjs';

// Fragrance Hunter import: listing titles are cleaned, thin rows are
// rejected, derived fields are flagged estimated, and anything the
// catalogue already carries (under either brand spelling) wins.

const row = (overrides = {}) => ({
  productId: 'prd_1',
  brand: 'Lattafa',
  name: 'Khamrah',
  canonicalRow: true,
  fragranceGender: 'unisex',
  noteListConcentration: 'line',
  sourceName: 'Lattafa',
  sourceUrl: 'https://lattafa.com/khamrah',
  sourceType: 'house-official',
  notes: {
    top: [{ slug: 'cinnamon', family: 'spicy' }],
    heart: [{ slug: 'praline', family: 'sweet' }],
    base: [{ slug: 'vanilla', family: 'sweet' }, { slug: 'tonka', family: 'sweet' }],
    unplaced: [],
  },
  accords: ['sweet', 'spicy', 'amber'],
  ...overrides,
});

test('fragrance hunter: listing titles clean down to the fragrance name', () => {
  assert.equal(cleanName('Afnan', 'Afnan 9 PM Rebel Cologne for Men by Afnan'), '9 PM Rebel');
  assert.equal(
    cleanName('Al Haramain', 'Al Haramain Amber Oud Aqua Dubai Cologne for Men by Al Haramain'),
    'Amber Oud Aqua Dubai',
  );
  assert.equal(cleanName('Al Haramain', 'Black Oud Perfume for Unisex - Pure Perfume'), 'Black Oud');
  assert.equal(cleanName('Mugler', 'Alien EAU DE PARFUM REFILL BOTTLE for WOMEN'), 'Alien');
  assert.equal(cleanName('Kenzo', 'Flower Eau de Lumiere Perfume - 3.3 oz.'), 'Flower Eau de Lumiere');
  assert.equal(cleanName('Lattafa', 'Khamrah'), 'Khamrah');
  assert.equal(cleanName('Dior', 'Hypnotic Poison Perfume for Women by Christian Dior'), 'Hypnotic Poison');
  assert.equal(cleanName('Creed', 'Original Santal Perfume for Unisex by Creed Eau de Parfum Splash'), 'Original Santal');
  assert.equal(cleanName('Dolce & Gabbana', 'K Cologne for Men - Eau de Parfum Intense'), 'K');
  assert.equal(cleanName('Yves Saint Laurent', "YSL la Nuit de L'Homme for Men by YSL"), "la Nuit de L'Homme");
  assert.equal(cleanName('Amouage', 'Gold EAU DE PARFUM SPRAY ON CARD for MEN'), 'Gold');
  assert.equal(
    cleanName('Calvin Klein', 'Eternity EAU DE PARFUM INTENSE SPRAY ON CARD for WOMEN'),
    'Eternity Eau de Parfum Intense',
  );
  assert.equal(cleanName('Hermes', '24 Faubourg Perfume for Women - Parfum De Luxe Purse'), '24 Faubourg');
  // Formats that are not the fragrance itself still reject the row.
  assert.equal(cleanName('Lattafa', 'Khamrah Gift Set'), null);
  assert.equal(cleanName('Lattafa', 'Khamrah Shower Gel'), null);
  // A trailing Cologne can be part of the name; a trailing Perfume in a
  // listing title is format, except where it is the name itself.
  assert.equal(cleanName('Creed', 'Aventus Cologne'), 'Aventus Cologne');
  assert.equal(cleanName('Juliette Has a Gun', 'Not a Perfume'), 'Not a Perfume');
  assert.equal(cleanName('Maison Margiela', 'Replica By the Fireplace'), 'Replica By the Fireplace');
});

test('fragrance hunter: a row maps with derived fields flagged estimated', () => {
  const { entry, rejected } = mapFragranceHunterRow(row());
  assert.equal(rejected, undefined);
  assert.equal(entry.id, 'lattafa-khamrah');
  assert.equal(entry.family, 'Gourmand');
  assert.equal(entry.subfamily, 'Oriental');
  assert.deepEqual(entry.topNotes, ['Cinnamon']);
  assert.equal(entry.concentration, undefined, 'line concentration stays empty');
  assert.equal(entry.gender, undefined, 'retail gender label is not imported');
  assert.equal(entry.year, undefined);
  assert.equal(entry.source, 'Fragrance Hunter');
  assert.match(entry.sourceUrl, /^https:\/\//);
  for (const field of ['description', 'seasons', 'occasions', 'weather', 'timeOfDay', 'vibes']) {
    assert.ok(entry.estimated.includes(field), `${field} flagged estimated`);
    assert.ok(entry[field]?.length, `${field} populated`);
  }
});

test('fragrance hunter: thin or unsourced rows are rejected, not guessed', () => {
  assert.equal(mapFragranceHunterRow(row({ accords: [] })).rejected, 'no-accords');
  assert.equal(mapFragranceHunterRow(row({ sourceUrl: 'http://example.com' })).rejected, 'no-source-url');
  const thin = row();
  thin.notes = { top: [{ slug: 'musk', family: 'musky' }], heart: [], base: [], unplaced: [] };
  assert.equal(mapFragranceHunterRow(thin).rejected, 'too-few-notes');
});

test('fragrance hunter: flat note lists sit in the heart tier', () => {
  const flat = row();
  flat.notes = {
    top: [], heart: [], base: [],
    unplaced: [
      { slug: 'bergamot', family: 'citrus' },
      { slug: 'jasmine', family: 'floral' },
      { slug: 'musk', family: 'musky' },
    ],
  };
  const { entry } = mapFragranceHunterRow(flat);
  assert.deepEqual(entry.middleNotes, ['Bergamot', 'Jasmine', 'Musk']);
  assert.deepEqual(entry.topNotes, []);
});

test('fragrance hunter: existing catalogue and internal duplicates win', () => {
  const existing = [
    { id: 'lattafa-khamrah', name: 'Khamrah', brand: 'Lattafa' },
    { id: 'rabanne-1-million', name: '1 Million', brand: 'Rabanne', concentration: 'Eau de Toilette' },
  ];
  const rows = [
    row(),
    row({ productId: 'prd_2', brand: 'Paco Rabanne', name: '1 Million', sourceUrl: 'https://example.com/1m' }),
    row({ productId: 'prd_3', name: 'Asad', sourceUrl: 'https://example.com/asad' }),
    // Same cleaned name as prd_3 under a listing title: internal duplicate.
    row({ productId: 'prd_4', name: 'Lattafa Asad Cologne for Men by Lattafa', sourceUrl: 'https://example.com/asad-2', sourceType: 'other' }),
    row({ productId: 'prd_5', name: 'Non Canonical', canonicalRow: false }),
  ];
  const { entries, skipped } = buildFragranceHunter({ rows, existing });
  assert.deepEqual(entries.map((e) => e.id), ['lattafa-asad']);
  const reasons = Object.fromEntries(skipped.map((s) => [s.id, s.reason]));
  assert.equal(reasons['lattafa-khamrah'], 'existing-id');
  assert.equal(reasons['paco-rabanne-1-million'], 'existing-match');
  assert.equal(skipped.filter((s) => s.reason === 'internal-duplicate').length, 1);
});

import { readFileSync } from 'node:fs';
import { similarProfiles } from '../dist/engine.mjs';

test('fragrance hunter: shipped entries get computed similars in the full catalogue', () => {
  const load = (p) => JSON.parse(readFileSync(new URL(`../dist/${p}`, import.meta.url), 'utf8'));
  const catalogue = load('catalogue-all.json').fragrances;
  const imported = load('catalogue-fragrance-hunter.json');
  assert.ok(imported.length >= 500);
  for (const entry of imported) {
    assert.ok(similarProfiles(entry, catalogue).length > 0, `${entry.id} has no similars`);
  }
});

test('fragrance hunter: headline-note listings import, single notes do not', () => {
  const headline = row({ brand: 'Chanel', name: 'Chance', accords: ['floral', 'powdery'] });
  headline.notes = {
    top: [{ slug: 'pink-pepper', family: 'spicy' }],
    heart: [{ slug: 'jasmine', family: 'floral' }],
    base: [], unplaced: [],
  };
  const { entry, rejected } = mapFragranceHunterRow(headline);
  assert.equal(rejected, undefined);
  assert.equal(entry.id, 'chanel-chance');
  assert.deepEqual(entry.topNotes, ['Pink Pepper']);
});

test('fragrance hunter: listing suffixes and house prefixes clean or dedupe', () => {
  assert.equal(
    cleanName('Hermes', "Eau d Orange Verte Perfume for Unisex - Eau de Toilette (Concentre)"),
    "Eau d Orange Verte",
  );
  assert.equal(cleanName('Hermes', "Terre DHermes Cologne for Men - Pure"), 'Terre DHermes');
  assert.equal(
    cleanName('Dolce & Gabbana', 'Q EAU DE PARFUM SPRAY & EAU DE PARFUM for WOMEN'),
    'Q',
  );
  assert.equal(
    cleanName('Dolce & Gabbana', 'Dolce and Gabbana Q Intense Perfume for Women - Eau de Parfum Intense'),
    'Q Intense',
  );
  // A house-prefixed name in the existing catalogue is the same perfume.
  const existing = [
    { id: 'lacoste-lacoste-essential-toilette', name: 'Lacoste Essential', brand: 'Lacoste', concentration: 'Eau de Toilette' },
    { id: 'dolce-gabbana-light-blue-toilette', name: 'Light Blue', brand: 'Dolce&Gabbana', concentration: 'Eau de Toilette' },
  ];
  const rows = [
    row({ productId: 'prd_a', brand: 'Lacoste', name: 'Essential', sourceUrl: 'https://example.com/essential' }),
    row({ productId: 'prd_b', brand: 'Dolce & Gabbana', name: 'D & G Light Blue', sourceUrl: 'https://example.com/light-blue' }),
    row({ productId: 'prd_c', brand: 'Lacoste', name: 'L.12.12 Blanc', sourceUrl: 'https://example.com/blanc' }),
  ];
  const { entries, skipped } = buildFragranceHunter({ rows, existing });
  assert.deepEqual(entries.map((e) => e.id), ['lacoste-l-12-12-blanc']);
  assert.equal(skipped.filter((s) => s.reason === 'existing-match').length, 2);
});
