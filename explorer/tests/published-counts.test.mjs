import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Numbers quoted in the README must match the shipped data. The photo
// count is entries with an actual photo path: photos.json also carries
// explicit "unavailable" notes, which are not photos and must not be
// counted as coverage.

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const json = path => JSON.parse(read(path));

test('README catalogue, brand, guide and photo counts match shipped data', () => {
  const readme = read('../../README.md');
  const catalogue = json('../dist/catalogue-all.json');
  const photos = json('../dist/photos.json');
  // Guides only: the 19 section hubs (index.html files) are not guides,
  // and the guides index itself quotes the guide count without them.
  const guideCount = readdirSync(new URL('../dist/guides', import.meta.url), {
    recursive: true,
  }).filter(
    name =>
      String(name).endsWith('.html') &&
      !String(name).endsWith('index.html') &&
      // Alias redirect stubs (Cedar -> Cedarwood) are not guides.
      !read(`../dist/guides/${name}`).includes('http-equiv="refresh"'),
  ).length;

  const entries = catalogue.fragrances.length;
  const brands = new Set(catalogue.fragrances.map(item => item.brand).filter(Boolean)).size;
  const photographed = Object.values(photos).filter(entry => entry.path).length;

  assert.match(readme, new RegExp(`${entries.toLocaleString('en-GB')}-fragrance catalogue`));
  assert.match(readme, new RegExp(`${brands} brands`));
  assert.match(readme, new RegExp(`${guideCount} guides`));
  assert.match(readme, new RegExp(`${photographed} verified bottle photos`));
  // The licence split is quoted too: most photos are credited
  // retailer/brand images with no recorded licence, and the README
  // must not let "verified" imply otherwise.
  const licensed = Object.values(photos).filter(
    entry => entry.path && entry.licence,
  ).length;
  assert.match(readme, new RegExp(`${licensed} with a\\s+recorded licence`));
});
