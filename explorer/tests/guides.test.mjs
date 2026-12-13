import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import {
  SITE,
  THRESHOLDS,
  buildGuidePages,
  buildSitemap,
  collectGuides,
  sampleEntries,
  slugify,
} from '../../scripts/build-guides.mjs';

// Static guide pages: counted from the catalogue, never hand-written.
// These tests pin the coverage thresholds (no thin stub pages), prove the
// committed pages are exactly what the generator produces from the shipped
// catalogue, and keep every page indexable, internally linked and light.
const dist = new URL('../dist/', import.meta.url);
const read = name => readFileSync(new URL(name, dist), 'utf8');
const catalogue = JSON.parse(read('catalogue-all.json'));
const pages = buildGuidePages(catalogue);
const guides = collectGuides(catalogue.fragrances);

function walk(dir, prefix = '') {
  return readdirSync(new URL(dir, dist), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory()
      ? walk(`${dir}${entry.name}/`, `${prefix}${entry.name}/`)
      : [`${prefix}${entry.name}`],
  );
}

test('guide coverage follows the thresholds, with no thin pages', () => {
  assert.equal(catalogue.count, 2096);
  assert.equal(guides.notes.length, 87);
  assert.equal(guides.brands.length, 43);
  assert.equal(guides.families.length, 11);
  assert.deepEqual(
    guides.seasons.map(subject => subject.name),
    ['Spring', 'Summer', 'Autumn', 'Winter'],
  );
  for (const subject of guides.notes) assert.ok(subject.count >= THRESHOLDS.notes, subject.name);
  for (const subject of guides.brands) assert.ok(subject.count >= THRESHOLDS.brands, subject.name);
  for (const subject of guides.families) assert.ok(subject.count >= THRESHOLDS.families, subject.name);
  // Just below the line stays in Explore only.
  const names = kind => guides[kind].map(subject => subject.name);
  assert.ok(!names('notes').includes('Amberwood')); // 39 fragrances
  assert.ok(!names('brands').includes('Initio Parfums Prives')); // 14 listed
  for (const thin of ['Fresh', 'Chypre', 'Fougère']) assert.ok(!names('families').includes(thin), thin);
  assert.equal(slugify('Frédéric Malle'), 'frederic-malle');
  assert.equal(slugify('Bond No. 9'), 'bond-no-9');
  assert.equal(slugify('Lily of the Valley'), 'lily-of-the-valley');
});

test('committed guide pages match the generator exactly', () => {
  const onDisk = walk('guides/', 'guides/').sort();
  assert.deepEqual(onDisk, [...pages.keys()].sort());
  for (const [path, html] of pages) {
    assert.equal(read(path), html, `${path} drifted; run npm run guides`);
  }
  assert.equal(pages.size, 150); // 145 guides + 5 hubs
});

test('sitemap lists the app pages and every guide once', () => {
  const sitemap = read('sitemap.xml');
  assert.equal(sitemap, buildSitemap(pages));
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.equal(locs.length, 153);
  assert.equal(new Set(locs).size, locs.length);
  for (const path of pages.keys()) {
    assert.ok(locs.includes(SITE + path.replace(/index\.html$/, '')), path);
  }
  assert.match(read('robots.txt'), /Sitemap: https:\/\/t3hj\.github\.io\/Sillage\/sitemap\.xml/);
});

test('every guide page is indexable, described and light', () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const [path, html] of pages) {
    const canonical = SITE + path.replace(/index\.html$/, '');
    assert.match(html, /<html lang="en-GB" data-sillage-app>/, path);
    assert.match(html, /<meta name="robots" content="index,follow">/, path);
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`), path);
    assert.ok(html.includes(`<meta property="og:url" content="${canonical}">`), path);
    assert.match(html, /<meta property="og:title" content="[^"]+">/, path);
    assert.match(html, /<meta property="og:image:alt" content="[^"]+">/, path);
    assert.match(html, /<meta name="twitter:card" content="summary">/, path);
    assert.equal((html.match(/<h1>/g) || []).length, 1, path);
    assert.match(html, /How this page was made/, path);
    // No JavaScript beyond structured data, no trackers, no invented
    // ratings, prices or superlatives.
    const scripts = [...html.matchAll(/<script[^>]*>/g)].map(match => match[0]);
    assert.deepEqual(scripts, ['<script type="application/ld+json">'], path);
    assert.doesNotMatch(html, /aggregateRating|"review"|£|\bbest\b|buy now/i, path);
    for (const [, host] of html.matchAll(/https:\/\/([a-zA-Z0-9.-]+)/g)) {
      assert.ok(['t3hj.github.io', 'schema.org'].includes(host), `${path} references ${host}`);
    }
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    const description = html.match(/<meta name="description" content="([^"]+)">/)[1];
    assert.ok(!titles.has(title), `duplicate title ${title}`);
    assert.ok(!descriptions.has(description), `duplicate description on ${path}`);
    titles.add(title);
    descriptions.add(description);
    assert.ok(description.length >= 80 && description.length <= 200, `${path} description ${description.length}`);
    const gz = gzipSync(Buffer.from(html), { level: 9 }).length;
    assert.ok(gz < 10_000, `${path} is ${gz} bytes gzipped`);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.ok(Array.isArray(ld) && ld[0]['@type'] === 'WebPage' && ld[0].url === canonical, path);
  }
});

test('internal links resolve and every guide is reachable from its hub', () => {
  const resolve = (fromPath, href) => {
    const clean = href.split('#')[0];
    if (!clean) return fromPath;
    const parts = fromPath.split('/').slice(0, -1);
    for (const part of clean.split('/')) {
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    }
    let target = parts.join('/');
    if (clean.endsWith('/')) target = target ? `${target}/index.html` : 'index.html';
    return target;
  };
  for (const [path, html] of pages) {
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (href.startsWith('http')) continue;
      const target = resolve(path, href);
      assert.ok(existsSync(new URL(target, dist)), `${path} links to missing ${href} (${target})`);
    }
  }
  for (const kind of ['notes', 'brands', 'families', 'seasons']) {
    const hub = pages.get(`guides/${kind}/index.html`);
    for (const subject of guides[kind]) {
      assert.ok(hub.includes(`href="${subject.slug}.html"`), `${kind} hub misses ${subject.name}`);
    }
    assert.ok(pages.get('guides/index.html').includes(`href="${kind}/"`), `main hub misses ${kind}`);
  }
  assert.match(read('index.html'), /<a href="guides\/" id="guides-link">Fragrance guides/);
});

test('figures on the pages are the catalogue counts', () => {
  const notesOf = entry => [...entry.topNotes, ...entry.middleNotes, ...entry.baseNotes];
  const bergamot = catalogue.fragrances.filter(entry => notesOf(entry).includes('Bergamot')).length;
  const bergamotPage = pages.get('guides/notes/bergamot.html');
  assert.ok(bergamotPage.includes(`Bergamot appears in ${bergamot} of the 2,096 fragrances`));
  assert.ok(bergamotPage.includes('3rd most common note'));

  const dior = catalogue.fragrances.filter(entry => entry.brand === 'Dior');
  const diorPage = pages.get('guides/brands/dior.html');
  assert.ok(diorPage.includes(`Sillage lists ${dior.length} Dior fragrances`));
  assert.ok(diorPage.includes(`All ${dior.length} listed`));
  assert.equal((diorPage.match(/<li><b>/g) || []).length, dior.length);

  const autumn = catalogue.fragrances.filter(entry => entry.seasons?.includes('Autumn'));
  const allFour = autumn.filter(entry => entry.seasons.length === 4).length;
  const autumnPage = pages.get('guides/seasons/autumn.html');
  assert.ok(autumnPage.includes(`${autumn.length.toLocaleString('en-GB')} of the 2,096 fragrances`));
  assert.ok(autumnPage.includes('carry an autumn tag'));
  assert.ok(autumnPage.includes(`${allFour} of these are tagged for all four seasons`));
  const estimated = autumn.filter(entry => (entry.estimated || []).includes('seasons')).length;
  assert.ok(autumnPage.includes(`for ${estimated} of the ${autumn.length.toLocaleString('en-GB')} profiles here they were estimated`));

  // Large sets are labelled samples, capped for page weight.
  const musk = pages.get('guides/notes/musk.html');
  assert.match(musk, /evenly spaced A–Z sample of 72 from the 795 listed/);
  for (const [path, html] of pages) {
    const rows = (html.match(/<li><b>/g) || []).length;
    assert.ok(rows <= 72, `${path} lists ${rows} scents`);
  }
});

test('sampling is deterministic and slug collisions fail loudly', () => {
  const entries = Array.from({ length: 200 }, (_, i) => ({
    brand: `Brand ${String(i).padStart(3, '0')}`,
    name: `Scent ${i}`,
  }));
  const sample = sampleEntries(entries, 10);
  assert.equal(sample.length, 10);
  assert.equal(sample[0].name, 'Scent 0');
  assert.equal(sample[9].name, 'Scent 199');
  assert.deepEqual(sampleEntries(entries, 10), sample);
  assert.equal(sampleEntries(entries.slice(0, 5), 10).length, 5);

  const clash = Array.from({ length: 40 }, (_, i) => ({
    brand: i % 2 ? 'Café Noir' : 'Cafe Noir',
    name: `Scent ${i}`,
    family: 'Woody',
    topNotes: [],
    middleNotes: [],
    baseNotes: [],
    seasons: [],
  }));
  assert.throws(() => collectGuides(clash), /collides/);
});
