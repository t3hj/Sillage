import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import {
  ACCORD_MIN_SHARE,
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
const { accordBars } = await import('../dist/accords.mjs');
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
  const names = kind => guides[kind].map(subject => subject.name);
  assert.equal(catalogue.count, 2096);
  const totalGuides = Object.values(guides).reduce((sum, subjects) => sum + subjects.length, 0);
  assert.equal(totalGuides, 257);
  assert.ok(totalGuides > 242, 'guide count stays past the 242-page wave-3 set');
  assert.equal(guides.notes.length, 102);
  assert.equal(guides.brands.length, 56); // spelling variants merged, e.g. Hermes/Hermès
  assert.equal(guides.families.length, 14);
  assert.equal(guides.subfamilies.length, 11);
  assert.deepEqual(
    guides.seasons.map(subject => subject.name),
    ['Spring', 'Summer', 'Autumn', 'Winter'],
  );
  assert.equal(guides.accords.length, 11);
  assert.equal(guides.occasions.length, 7);
  assert.equal(guides.vibes.length, 10);
  assert.equal(guides.concentrations.length, 6);
  for (const subject of guides.accords) assert.ok(subject.count >= THRESHOLDS.accords, subject.name);
  for (const subject of guides.concentrations) {
    assert.ok(subject.count >= THRESHOLDS.concentrations, subject.name);
  }
  // Near-universal occasion tags would duplicate the catalogue.
  for (const universal of ['Evening', 'Casual', 'Date', 'Date Night']) {
    assert.ok(!names('occasions').includes(universal), universal);
  }
  assert.ok(!names('accords').includes('Aquatic & marine')); // prominent in 15
  for (const subject of guides.vibes) {
    assert.ok(subject.count >= THRESHOLDS.vibes, subject.name);
    assert.ok(subject.count <= catalogue.count * (2 / 3), subject.name);
  }
  assert.ok(!names('vibes').includes('Professional')); // 9 tagged
  assert.ok(!names('vibes').includes('Relaxed')); // 8 tagged
  assert.ok(!names('concentrations').includes('Parfum Intense')); // 1 listed
  assert.equal(guides.pairings.length, 24);
  assert.equal(guides.comparisons.length, 12);
  // Every season pairing is compared.
  for (const slug of ['spring-vs-summer', 'spring-vs-winter', 'summer-vs-autumn', 'autumn-vs-winter']) {
    assert.ok(guides.comparisons.some(subject => subject.slug === slug), slug);
  }
  for (const subject of guides.pairings) assert.ok(subject.count >= THRESHOLDS.pairings, subject.name);
  for (const subject of guides.notes) assert.ok(subject.count >= THRESHOLDS.notes, subject.name);
  for (const subject of guides.brands) assert.ok(subject.count >= THRESHOLDS.brands, subject.name);
  for (const subject of guides.families) assert.ok(subject.count >= THRESHOLDS.families, subject.name);
  for (const subject of guides.subfamilies) {
    assert.ok(subject.count >= THRESHOLDS.subfamilies, subject.name);
  }
  assert.ok(!names('subfamilies').includes('Aquatic')); // 6 recorded, below the line
  // Just below the line stays in Explore only.
  assert.ok(!names('notes').includes('Aldehydes')); // 29 fragrances
  assert.ok(!names('brands').includes('Chanel')); // 11 listed
  // Every family clears the line, so the taxonomy is complete.
  for (const family of ['Fresh', 'Chypre', 'Fougère']) assert.ok(names('families').includes(family), family);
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
  assert.equal(pages.size, 269); // 257 guides + 12 hubs
});

test('sitemap lists the app pages and every guide once', () => {
  const sitemap = read('sitemap.xml');
  assert.equal(sitemap, buildSitemap(pages));
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.equal(locs.length, 272);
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
    assert.doesNotMatch(html, /aggregateRating|"review"|£|\bbest\b|buy now|\bdupe\b|\bclone\b/i, path);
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
  for (const kind of ['notes', 'brands', 'families', 'subfamilies', 'accords', 'seasons', 'occasions', 'vibes', 'concentrations', 'pairings', 'comparisons']) {
    const hub = pages.get(`guides/${kind}/index.html`);
    for (const subject of guides[kind]) {
      assert.ok(hub.includes(`href="${subject.slug}.html"`), `${kind} hub misses ${subject.name}`);
    }
    assert.ok(pages.get('guides/index.html').includes(`href="${kind}/"`), `main hub misses ${kind}`);
  }
  assert.match(read('index.html'), /<a href="guides\/" id="guides-link">Fragrance guides/);
  // Cross-kind and neighbour linking: a note guide reaches its top
  // subfamily and vibe guides, and every guide chains to a neighbour
  // in its own kind as well as back to its hub.
  const bergamot = pages.get('guides/notes/bergamot.html');
  assert.ok(bergamot.includes('href="../subfamilies/floral.html"'));
  assert.ok(bergamot.includes('href="../vibes/citrus.html"'));
  for (const kind of Object.keys(guides)) {
    if (kind === 'comparisons') continue;
    const [first, second] = guides[kind];
    const secondPage = pages.get(`guides/${kind}/${second.slug}.html`);
    assert.ok(secondPage.includes(`href="${first.slug}.html"`), `${kind} neighbour link missing`);
  }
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

  const woody = catalogue.fragrances.filter(entry =>
    accordBars(entry, { limit: 12 }).some(bar => bar.label === 'Woody' && bar.share >= ACCORD_MIN_SHARE),
  ).length;
  const woodyPage = pages.get('guides/accords/woody.html');
  assert.ok(woodyPage.includes(`In ${woody.toLocaleString('en-GB')} of the 2,096 fragrances`));
  assert.match(woodyPage, /computed accord profile/);
  assert.match(woodyPage, /not an official accord breakdown/);

  const floralSub = catalogue.fragrances.filter(entry => entry.subfamily === 'Floral');
  const floralSubPage = pages.get('guides/subfamilies/floral.html');
  assert.ok(floralSubPage.includes(`${floralSub.length} fragrances (15.5% of the catalogue) carry Floral as their subfamily`));
  assert.match(floralSubPage, /cross-cuts rather than repeats/);
  assert.ok(floralSubPage.includes('Primary families, against the whole catalogue'));

  const gym = catalogue.fragrances.filter(entry => entry.occasions?.includes('Gym'));
  const gymEstimated = gym.filter(entry => (entry.estimated || []).includes('occasions')).length;
  const gymPage = pages.get('guides/occasions/gym.html');
  assert.ok(gymPage.includes(`${gym.length} of the 2,096 fragrances`));
  assert.ok(gymPage.includes(`estimated for ${gymEstimated} of these ${gym.length} profiles`));

  const dark = catalogue.fragrances.filter(entry => entry.vibes?.includes('Dark'));
  const darkEstimated = dark.filter(entry => (entry.estimated || []).includes('vibes')).length;
  const darkPage = pages.get('guides/vibes/dark.html');
  assert.ok(darkPage.includes(`${dark.length} of the 2,096 fragrances`));
  assert.ok(darkPage.includes(`for ${darkEstimated} of these ${dark.length} profiles the tags were estimated`));
  assert.match(darkPage, /not a measured character/);

  const elixir = catalogue.fragrances.filter(entry => entry.concentration === 'Elixir');
  const elixirPage = pages.get('guides/concentrations/elixir.html');
  assert.ok(elixirPage.includes(`${elixir.length} fragrances in the catalogue are listed as Elixir`));
  assert.match(elixirPage, /leave the field unspecified rather than guessed/);

  const bergamotMusk = catalogue.fragrances.filter(entry => {
    const notes = notesOf(entry);
    return notes.includes('Bergamot') && notes.includes('Musk');
  }).length;
  const pairingPage = pages.get('guides/pairings/bergamot-and-musk.html');
  assert.ok(pairingPage.includes(`${bergamotMusk} fragrances (16.8% of the catalogue) list both bergamot and musk`));

  const summer = catalogue.fragrances.filter(entry => entry.seasons?.includes('Summer'));
  const winter = catalogue.fragrances.filter(entry => entry.seasons?.includes('Winter'));
  const bothSeasons = summer.filter(entry => entry.seasons.includes('Winter')).length;
  const seasonComparison = pages.get('guides/comparisons/summer-vs-winter.html');
  assert.ok(seasonComparison.includes(`${summer.length.toLocaleString('en-GB')} fragrances tagged summer`));
  assert.ok(seasonComparison.includes(`${winter.length.toLocaleString('en-GB')} tagged winter`));
  assert.ok(seasonComparison.includes(`with ${bothSeasons} carrying both tags`));
  const spring = catalogue.fragrances.filter(entry => entry.seasons?.includes('Spring'));
  const springSummer = spring.filter(entry => entry.seasons.includes('Summer')).length;
  const springSummerPage = pages.get('guides/comparisons/spring-vs-summer.html');
  assert.ok(springSummerPage.includes(`with ${springSummer.toLocaleString('en-GB')} carrying both tags`));
  const concentrationComparison = pages.get('guides/comparisons/eau-de-parfum-vs-eau-de-toilette.html');
  assert.match(concentrationComparison, /No scent sits in both sets/);
  assert.match(concentrationComparison, /makes no claim that any scent smells like another/);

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

  const clash = Array.from({ length: 80 }, (_, i) => ({
    brand: 'Brand',
    name: `Scent ${i}`,
    family: 'Woody',
    topNotes: [i % 2 ? 'Café Noir' : 'Cafe Noir'],
    middleNotes: [],
    baseNotes: [],
    seasons: [],
  }));
  assert.throws(() => collectGuides(clash), /collides/);
  // Brand spellings that slugify alike are one house, counted together.
  const merged = collectGuides(
    Array.from({ length: 28 }, (_, i) => ({
      brand: i < 15 ? 'Dolce & Gabbana' : 'Dolce&Gabbana',
      name: `Scent ${i}`,
      family: 'Woody',
      topNotes: [],
      middleNotes: [],
      baseNotes: [],
      seasons: [],
    })),
  ).brands;
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, 'Dolce & Gabbana');
  assert.deepEqual(merged[0].aliases, ['Dolce&Gabbana']);
  assert.equal(merged[0].count, 28);
});
