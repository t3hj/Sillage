import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tileFor } from '../dist/engine.mjs';

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const catalogue = [
  ...load('../dist/catalogue.json'),
  ...load('../dist/catalogue-extra.json'),
  ...load('../dist/catalogue-scento.json'),
];
const photos = load('../dist/photos.json');

const profile = (overrides = {}) => ({
  id: 'test-scent',
  brand: 'Test House',
  name: 'Test Scent',
  family: 'Woody',
  topNotes: ['Bergamot'],
  middleNotes: ['Lavender'],
  baseNotes: ['Cedar'],
  ...overrides,
});

// WCAG relative luminance / contrast for the hsl() strings tileFor returns.
const luminance = (hsl) => {
  const [, h, s, l] = hsl.match(/^hsl\((\d+) (\d+)% (\d+)%\)$/).map(Number);
  const sat = s / 100;
  const light = l / 100;
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    const value = light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('tile: deterministic for the same profile', () => {
  assert.deepEqual(tileFor(profile()), tileFor(profile()));
  assert.deepEqual(tileFor(catalogue[0]), tileFor({ ...catalogue[0] }));
});

test('tile: family sets the base colour', () => {
  const citrus = tileFor(profile({ family: 'Citrus', topNotes: [], middleNotes: [], baseNotes: [] }));
  const floral = tileFor(profile({ family: 'Floral', topNotes: [], middleNotes: [], baseNotes: [] }));
  const aquatic = tileFor(profile({ family: 'Aquatic', topNotes: [], middleNotes: [], baseNotes: [] }));
  assert.ok(citrus.hue >= 40 && citrus.hue <= 60, `citrus hue ${citrus.hue}`);
  assert.ok(floral.hue >= 324 && floral.hue <= 344, `floral hue ${floral.hue}`);
  assert.ok(aquatic.hue >= 186 && aquatic.hue <= 206, `aquatic hue ${aquatic.hue}`);
});

test('tile: dominant notes pull the family colour', () => {
  const plain = tileFor(profile({ topNotes: [], middleNotes: [], baseNotes: [] }));
  const citrusLed = tileFor(profile({ topNotes: ['Bergamot', 'Lemon'], middleNotes: [], baseNotes: [] }));
  const floralLed = tileFor(profile({ topNotes: ['Rose', 'Jasmine'], middleNotes: [], baseNotes: [] }));
  assert.ok(citrusLed.hue > plain.hue, 'citrus notes warm a woody tile toward yellow');
  assert.ok(floralLed.hue < plain.hue, 'floral notes pull a woody tile toward rose');
  assert.equal(citrusLed.note, 'Bergamot');
});

test('tile: missing family or notes still produce a tile (manual entries)', () => {
  for (const f of [{}, null, undefined, { brand: 'X', name: 'Y' }, profile({ family: 'Unknown', topNotes: undefined })]) {
    const tile = tileFor(f);
    assert.match(tile.background, /^hsl\(\d+ \d+% \d+%\)$/);
    assert.match(tile.ink, /^hsl\(\d+ \d+% \d+%\)$/);
    assert.ok(contrast(tile.ink, tile.background) >= 4.5);
  }
});

test('tile: every catalogue entry gets AA ink on its tile, photo or not', () => {
  let worst = { ratio: Infinity, id: null };
  for (const f of catalogue) {
    const tile = tileFor(f);
    const ratio = contrast(tile.ink, tile.background);
    if (ratio < worst.ratio) worst = { ratio, id: f.id };
    assert.ok(ratio >= 4.5, `${f.id}: ink contrast ${ratio.toFixed(2)} < 4.5`);
    // The accent is decorative (ring/gradient), held to the 3:1
    // non-text boundary level rather than body-text AA.
    assert.ok(contrast(tile.accent, tile.background) >= 3, `${f.id}: accent contrast below 3`);
  }
  assert.ok(worst.ratio >= 4.5, `worst tile ${worst.id} at ${worst.ratio.toFixed(2)}`);
});

test('tile: photo-less entries are the majority and vary deliberately', () => {
  const photoLess = catalogue.filter((f) => !photos[f.id]?.path);
  assert.ok(photoLess.length > catalogue.length / 2, 'most tiles have no verified photo');
  const hues = new Set(photoLess.map((f) => tileFor(f).hue));
  assert.ok(hues.size >= 60, `photo-less tiles span ${hues.size} hues, expected a varied system`);
  const backgrounds = new Set(photoLess.map((f) => tileFor(f).background));
  assert.ok(backgrounds.size >= 60, 'photo-less backgrounds are not one flat block');
});

test('tile: photo-less tiles sit deep in the theme, not pastel', () => {
  // The tile is the product look for most of the catalogue, so it stays
  // near-black like the rest of Sillage: dark tint, cream ink.
  for (const f of catalogue) {
    const tile = tileFor(f);
    const bgLightness = Number(tile.background.match(/(\d+)%\)$/)[1]);
    const inkLightness = Number(tile.ink.match(/(\d+)%\)$/)[1]);
    assert.ok(bgLightness <= 20, `${f.id}: tile background ${bgLightness}% is pastel`);
    assert.ok(inkLightness >= 80, `${f.id}: tile ink ${inkLightness}% is not cream`);
  }
});

test('tile: compound notes pull one hue, by their longest stem', () => {
  const hue = note => tileFor(profile({ topNotes: [note], middleNotes: [], baseNotes: [] })).hue;
  const plain = tileFor(profile({ topNotes: [], middleNotes: [], baseNotes: [] })).hue;
  // Teak is wood, not tea; rosemary a herb, not a rose.
  assert.ok(Math.abs(hue('Teak Wood') - plain) <= 6, `teak hue ${hue('Teak Wood')}`);
  assert.ok(hue('Rosemary') < plain, 'rosemary pulls toward the aromatic group');
  assert.equal(tileFor(profile({ family: 'Oriental' })).family, 'Amber');
  // Same displayed family, same tile: the raw label once split
  // Amber tiles across two hues (16 and 27) and two card tints.
  assert.deepEqual(tileFor(profile({ family: 'Oriental' })),
    tileFor(profile({ family: 'Amber' })));
});
