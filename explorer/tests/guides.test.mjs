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
const { accordBars, mainAccords } = await import('../dist/accords.mjs');
const pages = buildGuidePages(catalogue, collectGuides(catalogue.fragrances), JSON.parse(read('photos.json')));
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
  assert.equal(catalogue.count, 2097);
  const totalGuides = Object.values(guides).reduce((sum, subjects) => sum + subjects.length, 0);
  assert.equal(totalGuides, 560);
  assert.ok(totalGuides > 465, 'guide count stays past the 465-guide wave-7 set');
  assert.equal(guides.notes.length, 129); // Cedar merged into Cedarwood
  assert.equal(guides.brands.length, 94); // split house names merged, e.g. Rabanne/Paco Rabanne
  assert.equal(guides.families.length, 13); // Oriental merged into Amber, as the app reads it
  assert.equal(guides.families.find(s => s.name === 'Amber').count, 234);
  assert.ok(!names('families').includes('Oriental'));
  assert.equal(guides.subfamilies.length, 10);
  assert.equal(guides.subfamilies.find(s => s.name === 'Amber').count, 272);
  assert.ok(!names('subfamilies').includes('Oriental'));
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
  for (const universal of ['Evening', 'Casual', 'Date Night']) {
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
  assert.equal(guides.pairings.length, 63);
  assert.equal(guides.performance.length, 12);
  for (const subject of guides.performance) {
    assert.ok(subject.count >= THRESHOLDS.performance, subject.name);
    assert.ok(subject.count <= catalogue.count * (2 / 3), subject.name);
  }
  assert.ok(!names('performance').some(name => name.startsWith('Not rated')));
  assert.ok(names('performance').includes('Light sillage')); // 17 rated
  assert.ok(names('performance').includes('Strong intensity'));
  assert.ok(names('performance').includes('Light intensity')); // 22 rated
  assert.ok(names('performance').includes('Very Strong longevity'));
  assert.deepEqual(
    guides.conditions.map(subject => subject.name).sort(),
    ['Cold weather', 'Hot weather', 'Night', 'Rainy weather', 'Warm weather'],
  );
  for (const subject of guides.conditions) {
    assert.ok(subject.count >= THRESHOLDS.conditions, subject.name);
    assert.ok(subject.count <= catalogue.count * (2 / 3), subject.name);
  }
  assert.ok(!names('conditions').includes('Cool weather')); // near-universal
  assert.ok(!names('conditions').includes('Evening')); // near-universal
  assert.equal(guides.positions.length, 58);
  for (const subject of guides.positions) {
    assert.ok(subject.count >= THRESHOLDS.positions, subject.name);
    assert.ok(subject.count / subject.noteCount <= 0.8, subject.name);
  }
  assert.ok(names('positions').includes('Patchouli base note'));
  assert.ok(names('positions').includes('Vanilla heart note'));
  // A tier holding nearly every scent with the note duplicates the note guide.
  assert.ok(!names('positions').includes('Bergamot top note'));
  // Flat profiles give no position: Bergamot heart was 31 flat listings
  // over 9 positioned ones, so that guide is retired to a stub, and no
  // position guide contains a flat profile.
  assert.ok(!names('positions').includes('Bergamot heart note'));
  for (const subject of guides.positions) {
    assert.ok(subject.entries.every(entry => !entry.notesAreFlat), subject.name);
  }
  assert.equal(guides.positions.find(s => s.name === 'Vanilla heart note').count, 84);
  assert.equal(guides['family-occasions'].length, 30);
  for (const subject of guides['family-occasions']) {
    assert.ok(subject.count >= THRESHOLDS.familyOccasions, subject.name);
    const share = subject.count / subject.familyCount;
    assert.ok(share >= 0.2 && share <= 0.75, `${subject.name} ${share}`);
  }
  assert.ok(names('family-occasions').includes('Woody for Work'));
  assert.ok(names('family-occasions').includes('Aromatic for Gym'));
  // Near-universal occasion tags never take part.
  assert.ok(!names('family-occasions').some(name => /Evening|Casual|Date/.test(name)));
  assert.equal(guides['family-vibes'].length, 33);
  for (const subject of guides['family-vibes']) {
    assert.ok(subject.count >= THRESHOLDS.familyVibes, subject.name);
    const share = subject.count / subject.familyCount;
    assert.ok(share >= 0.2 && share <= 0.75, `${subject.name} ${share}`);
  }
  assert.ok(names('family-vibes').includes('Sweet Floral'));
  assert.ok(names('family-vibes').includes('Fresh Citrus'));
  // Just under a fifth of the family, so no page.
  assert.ok(!names('family-vibes').includes('Sweet Woody'));
  assert.equal(guides['occasion-seasons'].length, 9);
  for (const subject of guides['occasion-seasons']) {
    assert.ok(subject.count >= THRESHOLDS.occasionSeasons, subject.name);
    const share = subject.count / subject.occasionCount;
    assert.ok(share >= 0.2 && share <= 0.75, `${subject.name} ${share}`);
  }
  assert.ok(names('occasion-seasons').includes('Work in Winter'));
  assert.ok(names('occasion-seasons').includes('Formal in Summer'));
  // Almost every work and gym scent is tagged for summer, so those
  // pages would duplicate the occasion guides.
  assert.ok(!names('occasion-seasons').includes('Work in Summer'));
  assert.ok(!names('occasion-seasons').some(name => name.startsWith('Gym')));
  assert.ok(!names('occasion-seasons').some(name => /Evening|Casual|Date/.test(name)));
  assert.equal(guides.comparisons.length, 58);
  // No comparison weighs a tag against its own merged spelling: the app
  // reads Date as Date Night and Oriental as Amber, so those pages
  // compared a set with itself under two names.
  for (const slug of ['date-vs-date-night', 'oriental-vs-amber']) {
    assert.ok(!guides.comparisons.some(subject => subject.slug === slug), slug);
  }
  // Family and vibe sides are labelled, so the vibe pair and the family
  // pair with the same words cannot be mistaken for each other.
  assert.equal(guides.comparisons.find(subject => subject.slug === 'citrus-vs-woody').name,
    'Citrus vibe vs Woody vibe');
  assert.equal(guides.comparisons.find(subject => subject.slug === 'woody-vs-citrus').name,
    'Woody family vs Citrus family');
  assert.equal(guides.seasonal.length, 8); // Amber for Winter is 189 of 234, past the three-quarter band
  for (const subject of guides.seasonal) {
    assert.ok(subject.count >= THRESHOLDS.seasonal, subject.name);
    const share = subject.count / subject.familyCount;
    assert.ok(share >= 0.2 && share <= 0.75, `${subject.name} ${share}`);
  }
  // Near-universal season tags duplicate the family, so no page.
  assert.ok(!names('seasonal').includes('Citrus for Summer'));
  assert.ok(!names('seasonal').includes('Gourmand for Autumn'));
  assert.ok(names('seasonal').includes('Woody for Winter'));
  // Every season pairing is compared.
  for (const slug of ['spring-vs-summer', 'spring-vs-winter', 'summer-vs-autumn', 'autumn-vs-winter', 'fresh-vs-sweet', 'work-vs-night-out', 'parfum-vs-eau-de-parfum', 'woody-vs-gourmand', 'citrus-vs-woody', 'work-vs-gym', 'elixir-vs-eau-de-parfum', 'woody-accord-vs-citrus-accord', 'hot-weather-vs-cold-weather', 'strong-longevity-vs-moderate-longevity', 'bergamot-vs-lemon', 'rose-vs-jasmine', 'floral-subfamily-vs-woody-subfamily', 'gym-vs-outdoor', 'dark-vs-fresh', 'clean-vs-fresh', 'university-vs-work', 'musk-vs-amber', 'night-vs-hot-weather', 'strong-sillage-vs-light-sillage']) {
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
  assert.ok(names('notes').includes('Cumin')); // 19 fragrances
  assert.ok(!names('notes').includes('Water Lily')); // 17 fragrances, below the line
  assert.ok(names('brands').includes('Cartier')); // 5 listed, every scent named
  assert.ok(!names('brands').includes('Caron')); // 4 listed, below the line
  // Every family clears the line, so the taxonomy is complete.
  for (const family of ['Fresh', 'Chypre', 'Fougère']) assert.ok(names('families').includes(family), family);
  assert.equal(slugify('Frédéric Malle'), 'frederic-malle');
  assert.equal(slugify('Bond No. 9'), 'bond-no-9');
  assert.equal(slugify('Lily of the Valley'), 'lily-of-the-valley');
});

test('guide copy gets its articles, plurals and ties right', () => {
  for (const [path, html] of pages) {
    assert.doesNotMatch(html, /\bcarry a [aeiou]/, path);
    assert.doesNotMatch(html, /\bboth a [aeiou]/, path);
    assert.doesNotMatch(html, /\(1 scents\)/, path);
  }
  // Five families, one scent each: no family is "most often" anything.
  assert.match(pages.get('guides/brands/atelier-des-ors.html'),
    /no family ahead of the others \(1 scent each\)/);
  assert.match(pages.get('guides/occasions/outdoor.html'), /carry an outdoor occasion tag/);
  assert.match(pages.get('guides/occasion-seasons/outdoor-in-winter.html'),
    /carry both an outdoor occasion tag and a winter season tag/);
  // Tied rows are named jointly, never crowned by alphabetical order:
  // Honey ties on tier and family, and one family guide ties five ways
  // on brands at a single scent each.
  assert.match(pages.get('guides/notes/honey.html'),
    /in the base and heart — 19 of those scents list it in each/);
  assert.match(pages.get('guides/notes/honey.html'),
    /Floral and Gourmand are joint largest families \(14 scents each\)/);
  // Incense was the tie example until Oriental merged into Amber
  // and Amber (38) took the lead outright; Galbanum still ties.
  assert.match(pages.get('guides/notes/galbanum.html'),
    /Citrus and Floral are joint largest families \(9 scents each\)/);
});

test('retired position guides redirect to the note guide', () => {
  const stub = pages.get('guides/positions/bergamot-heart-note.html');
  assert.match(stub, /noindex,follow/);
  assert.match(stub, /url=\.\.\/notes\/bergamot\.html/);
  assert.match(pages.get('guides/notes/bergamot.html'), /32 of those scents list it with no position given/);
});

test('committed guide pages match the generator exactly', () => {
  const onDisk = walk('guides/', 'guides/').sort();
  assert.deepEqual(onDisk, [...pages.keys()].sort());
  for (const [path, html] of pages) {
    assert.equal(read(path), html, `${path} drifted; run npm run guides`);
  }
  assert.equal(pages.size, 599); // 560 guides + 19 hubs + 20 redirect stubs (2 note alias, 5 retired positions, 3 merged brands, 10 retired Oriental)
});

test('sitemap lists the app pages and every guide once', () => {
  const sitemap = read('sitemap.xml');
  assert.equal(sitemap, buildSitemap(pages));
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.equal(locs.length, 584); // 579 guides/hubs + app, privacy, data notice, for-brands, submit-brand; redirect stubs excluded
  assert.equal(new Set(locs).size, locs.length);
  for (const [path, html] of pages) {
    if (html.includes('http-equiv="refresh"')) {
      assert.ok(!locs.includes(SITE + path), `redirect stub ${path} stays out of the sitemap`);
      continue;
    }
    assert.ok(locs.includes(SITE + path.replace(/index\.html$/, '')), path);
  }
  assert.match(read('robots.txt'), /Sitemap: https:\/\/t3hj\.github\.io\/Sillage\/sitemap\.xml/);
  assert.ok(sitemap.includes(`<loc>${SITE}guides/</loc><priority>0.9</priority>`));
  assert.ok(sitemap.includes(`<loc>${SITE}guides/notes/</loc><priority>0.8</priority>`));
  assert.ok(sitemap.includes(`<loc>${SITE}guides/notes/bergamot.html</loc><priority>0.6</priority>`));
  assert.doesNotMatch(sitemap, /lastmod/);
});

test('every guide page is indexable, described and light', () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const [path, html] of pages) {
    if (html.includes('http-equiv="refresh"')) {
      assert.match(html, /<meta name="robots" content="noindex,follow">/, path);
      continue;
    }
    const canonical = SITE + path.replace(/index\.html$/, '');
    assert.match(html, /<html lang="en-GB" data-sillage-app>/, path);
    assert.match(html, /<meta name="robots" content="index,follow">/, path);
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`), path);
    assert.ok(html.includes(`<meta property="og:url" content="${canonical}">`), path);
    assert.match(html, /<meta property="og:title" content="[^"]+">/, path);
    assert.match(html, /<meta property="og:image:alt" content="[^"]+">/, path);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/, path);
    assert.ok(html.includes('<meta property="og:image" content="https://t3hj.github.io/Sillage/og-card.png">'), path);
    assert.match(html, /<meta property="og:image:width" content="1200">/, path);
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
    // Cap raised 10k -> 11.5k on 31 Dec 2026: guides gained a hero
    // visual, monogram scent rows and estimated/photo honesty counts.
    // Still no JavaScript, no images; median page is ~9k gzipped.
    assert.ok(gz < 11_500, `${path} is ${gz} bytes gzipped`);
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
  for (const kind of ['notes', 'brands', 'families', 'subfamilies', 'accords', 'seasons', 'occasions', 'vibes', 'concentrations', 'pairings', 'comparisons', 'performance', 'conditions', 'seasonal', 'positions', 'family-occasions', 'family-vibes', 'occasion-seasons']) {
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
  // Subject guides link to the comparisons they take part in, and the
  // static app pages link back to the guides hub.
  assert.ok(pages.get('guides/families/woody.html').includes('href="../comparisons/woody-vs-citrus.html"'));
  assert.ok(pages.get('guides/vibes/fresh.html').includes('href="../comparisons/fresh-vs-sweet.html"'));
  assert.ok(pages.get('guides/seasons/summer.html').includes('href="../comparisons/summer-vs-winter.html"'));
  assert.ok(pages.get('guides/families/woody.html').includes('href="../seasonal/woody-for-winter.html"'));
  assert.ok(pages.get('guides/seasons/winter.html').includes('href="../seasonal/woody-for-winter.html"'));
  assert.ok(pages.get('guides/seasonal/woody-for-winter.html').includes('href="../families/woody.html"'));
  assert.ok(pages.get('guides/notes/bergamot.html').includes('href="../pairings/bergamot-and-musk.html"'));
  assert.ok(
    pages.get('guides/comparisons/woody-vs-gourmand.html').includes('href="floral-vs-woody.html"'),
    'comparison cross-links share a side',
  );
  // No comparison is a dead end: disjoint sides (family, concentration,
  // performance) sample each side, overlapping sides list the overlap.
  for (const subject of guides.comparisons) {
    const page = pages.get(`guides/comparisons/${subject.slug}.html`);
    assert.ok(page.includes('#scent='), `${subject.slug} links to no scent profile`);
  }
  assert.ok(pages.get('guides/families/woody.html').includes('href="../family-occasions/woody-for-work.html"'));
  assert.ok(pages.get('guides/occasions/work.html').includes('href="../family-occasions/woody-for-work.html"'));
  assert.ok(pages.get('guides/family-occasions/woody-for-work.html').includes('href="../occasions/work.html"'));
  assert.ok(pages.get('guides/families/floral.html').includes('href="../family-vibes/sweet-floral.html"'));
  assert.ok(pages.get('guides/vibes/sweet.html').includes('href="../family-vibes/sweet-floral.html"'));
  assert.ok(pages.get('guides/family-vibes/sweet-floral.html').includes('href="../families/floral.html"'));
  assert.ok(pages.get('guides/occasions/work.html').includes('href="../occasion-seasons/work-in-winter.html"'));
  assert.ok(pages.get('guides/seasons/winter.html').includes('href="../occasion-seasons/work-in-winter.html"'));
  assert.ok(pages.get('guides/occasion-seasons/work-in-winter.html').includes('href="../occasions/work.html"'));
  assert.ok(pages.get('guides/notes/vanilla.html').includes('href="../positions/vanilla-heart-note.html"'));
  assert.ok(pages.get('guides/positions/vanilla-heart-note.html').includes('href="../notes/vanilla.html"'));
  assert.ok(pages.get('guides/notes/bergamot.html').includes('href="../performance/'));
  assert.ok(pages.get('guides/notes/bergamot.html').includes('href="../conditions/'));
  for (const page of ['privacy.html', 'data-notice.html']) {
    assert.ok(read(page).includes('<a class="button outline" href="guides/">Fragrance guides'), page);
  }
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
  assert.ok(bergamotPage.includes(`Bergamot appears in ${bergamot} of the ${catalogue.count.toLocaleString('en-GB')} fragrances`));
  assert.ok(bergamotPage.includes('3rd most common note'));

  const dior = catalogue.fragrances.filter(entry => entry.brand === 'Dior');
  const diorPage = pages.get('guides/brands/dior.html');
  assert.ok(diorPage.includes(`Sillage lists ${dior.length} Dior fragrances`));
  assert.ok(diorPage.includes(`All ${dior.length} listed`));
  assert.equal((diorPage.match(/#scent=/g) || []).length, dior.length);
  for (const entry of dior) assert.ok(diorPage.includes(`#scent=${entry.id}"`), `${entry.id} opens from the guide`);

  const autumn = catalogue.fragrances.filter(entry => entry.seasons?.includes('Autumn'));
  const allFour = autumn.filter(entry => entry.seasons.length === 4).length;
  const autumnPage = pages.get('guides/seasons/autumn.html');
  assert.ok(autumnPage.includes(`${autumn.length.toLocaleString('en-GB')} of the ${catalogue.count.toLocaleString('en-GB')} fragrances`));
  assert.ok(autumnPage.includes('carry an autumn tag'));
  assert.ok(autumnPage.includes(`${allFour} of these are tagged for all four seasons`));
  const estimated = autumn.filter(entry => (entry.estimated || []).includes('seasons')).length;
  assert.ok(autumnPage.includes(`for ${estimated} of the ${autumn.length.toLocaleString('en-GB')} profiles here they were estimated`));
  // The estimated share leads the page, as on every other guidance
  // guide, not only in the methodology box at the foot.
  assert.ok(autumnPage.includes(`Season tags are wearing guidance, estimated for ${estimated} of these ${autumn.length.toLocaleString('en-GB')} profiles`));
  assert.ok(autumnPage.includes('with the season tag estimated'));
  // Cream on near-black must not print as cream on white, and bars
  // must survive forced colours.
  assert.match(autumnPage, /@media print/);
  assert.match(autumnPage, /forced-colors:active/);
  // Tier segments merged into one Highlight block in forced
  // colours, and bars/monograms printed empty or cream on white:
  // backgrounds drop in print without print-color-adjust.
  assert.match(autumnPage, /\.tierbar i:not\(:last-child\)\{border-inline-end:2px solid Canvas\}/);
  assert.match(autumnPage, /\.bar i,\.tierbar i\{print-color-adjust:exact/);
  assert.match(autumnPage, /\.mono\{background:#fff;color:#14201a\}/);

  // The guide headline is the app filter's count: main accords only,
  // note-backed, not family/vibe weight alone.
  const woody = catalogue.fragrances.filter(entry =>
    mainAccords(entry).some(bar => bar.label === 'Woody'),
  ).length;
  const woodyPage = pages.get('guides/accords/woody.html');
  assert.ok(woodyPage.includes(`In ${woody.toLocaleString('en-GB')} of the ${catalogue.count.toLocaleString('en-GB')} fragrances`));
  assert.match(woodyPage, /computed accord profile/);
  assert.match(woodyPage, /not an official accord breakdown/);

  const floralSub = catalogue.fragrances.filter(entry => entry.subfamily === 'Floral');
  const floralSubPage = pages.get('guides/subfamilies/floral.html');
  assert.ok(floralSubPage.includes(`${floralSub.length} fragrances (${(100 * floralSub.length / catalogue.count).toFixed(1)}% of the catalogue) carry Floral as their subfamily`));
  assert.match(floralSubPage, /cross-cuts rather than repeats/);
  assert.ok(floralSubPage.includes('Primary families, against the whole catalogue'));

  const gym = catalogue.fragrances.filter(entry => entry.occasions?.includes('Gym'));
  const gymEstimated = gym.filter(entry => (entry.estimated || []).includes('occasions')).length;
  const gymPage = pages.get('guides/occasions/gym.html');
  assert.ok(gymPage.includes(`${gym.length} of the ${catalogue.count.toLocaleString('en-GB')} fragrances`));
  assert.ok(gymPage.includes(`estimated for ${gymEstimated} of these ${gym.length} profiles`));

  const dark = catalogue.fragrances.filter(entry => entry.vibes?.includes('Dark'));
  const darkEstimated = dark.filter(entry => (entry.estimated || []).includes('vibes')).length;
  const darkPage = pages.get('guides/vibes/dark.html');
  assert.ok(darkPage.includes(`${dark.length} of the ${catalogue.count.toLocaleString('en-GB')} fragrances`));
  assert.ok(darkPage.includes(`for ${darkEstimated} of these ${dark.length} profiles the tags were estimated`));
  assert.match(darkPage, /not a measured character/);

  const veryStrong = catalogue.fragrances.filter(entry => entry.longevity === 'Very Strong');
  const veryStrongEstimated = veryStrong.filter(entry => (entry.estimated || []).includes('longevity')).length;
  const veryStrongPage = pages.get('guides/performance/very-strong-longevity.html');
  assert.ok(veryStrongPage.includes(`${veryStrong.length} of the ${catalogue.count.toLocaleString('en-GB')} fragrances`));
  assert.ok(veryStrongPage.includes(`estimated for ${veryStrongEstimated} of these ${veryStrong.length} profiles`));
  assert.match(veryStrongPage, /not a measured wear test/);
  assert.ok(veryStrongPage.includes('href="../notes/patchouli.html"') || veryStrongPage.includes('Patchouli'));

  const hot = catalogue.fragrances.filter(entry => entry.weather?.includes('Hot'));
  const hotEstimated = hot.filter(entry => (entry.estimated || []).includes('weather')).length;
  const hotPage = pages.get('guides/conditions/hot-weather.html');
  assert.ok(hotPage.includes(`${hot.length} of the ${catalogue.count.toLocaleString('en-GB')} fragrances`));
  assert.ok(hotPage.includes(`estimated for ${hotEstimated} of these ${hot.length} profiles`));
  assert.match(hotPage, /starting point rather than a shortlist/);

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

  const patchouliBase = catalogue.fragrances.filter(entry => entry.baseNotes?.includes('Patchouli'));
  const patchouliBasePage = pages.get('guides/positions/patchouli-base-note.html');
  assert.ok(patchouliBasePage.includes(`${patchouliBase.length} fragrances (23.4% of the catalogue) list patchouli in the base`));
  assert.match(patchouliBasePage, /narrows the note guide rather than duplicating it/);

  const woodyWork = catalogue.fragrances.filter(
    entry => entry.family === 'Woody' && entry.occasions?.includes('Work'),
  );
  const woodyWorkEstimated = woodyWork.filter(entry => (entry.estimated || []).includes('occasions')).length;
  const woodyWorkPage = pages.get('guides/family-occasions/woody-for-work.html');
  assert.ok(woodyWorkPage.includes(`${woodyWork.length} fragrances (7.4% of the catalogue) are classified as Woody and carry a work occasion tag`));
  assert.ok(woodyWorkPage.includes(`estimated for ${woodyWorkEstimated} of these ${woodyWork.length} profiles`));
  assert.match(woodyWorkPage, /narrows the family guide rather than duplicating it/);

  const sweetFloral = catalogue.fragrances.filter(
    entry => entry.family === 'Floral' && entry.vibes?.includes('Sweet'),
  );
  const sweetFloralPage = pages.get('guides/family-vibes/sweet-floral.html');
  assert.ok(sweetFloralPage.includes(`${sweetFloral.length} fragrances (15.5% of the catalogue) are classified as Floral and carry a sweet vibe tag`));
  assert.match(sweetFloralPage, /rather than a measured character/);

  const workWinter = catalogue.fragrances.filter(
    entry => entry.occasions?.includes('Work') && entry.seasons?.includes('Winter'),
  );
  const workWinterEstimated = workWinter.filter(entry => (entry.estimated || []).includes('occasions')).length;
  const workWinterPage = pages.get('guides/occasion-seasons/work-in-winter.html');
  assert.ok(workWinterPage.includes(`${workWinter.length} fragrances (29.9% of the catalogue) carry both a work occasion tag and a winter season tag`));
  assert.ok(workWinterPage.includes(`estimated for ${workWinterEstimated} of these ${workWinter.length} profiles`));
  assert.match(workWinterPage, /rather than a shortlist/);

  const woodyWinter = catalogue.fragrances.filter(
    entry => entry.family === 'Woody' && entry.seasons?.includes('Winter'),
  );
  const woodyWinterPage = pages.get('guides/seasonal/woody-for-winter.html');
  assert.ok(woodyWinterPage.includes(`${woodyWinter.length} fragrances (6.5% of the catalogue) are classified as Woody and carry a winter tag`));
  assert.match(woodyWinterPage, /narrows the family guide rather than duplicating it/);

  const summer = catalogue.fragrances.filter(entry => entry.seasons?.includes('Summer'));
  const winter = catalogue.fragrances.filter(entry => entry.seasons?.includes('Winter'));
  const bothSeasons = summer.filter(entry => entry.seasons.includes('Winter')).length;
  const seasonComparison = pages.get('guides/comparisons/summer-vs-winter.html');
  assert.ok(seasonComparison.includes(`${summer.length.toLocaleString('en-GB')} fragrances that are tagged summer`));
  assert.ok(seasonComparison.includes(`${winter.length.toLocaleString('en-GB')} that are tagged winter`));
  assert.ok(seasonComparison.includes(`with ${bothSeasons} carrying both tags`));
  const spring = catalogue.fragrances.filter(entry => entry.seasons?.includes('Spring'));
  const springSummer = spring.filter(entry => entry.seasons.includes('Summer')).length;
  const springSummerPage = pages.get('guides/comparisons/spring-vs-summer.html');
  assert.ok(springSummerPage.includes(`with ${springSummer.toLocaleString('en-GB')} carrying both tags`));
  const fresh = catalogue.fragrances.filter(entry => entry.vibes?.includes('Fresh'));
  const bothVibes = fresh.filter(entry => entry.vibes.includes('Sweet')).length;
  const vibeComparison = pages.get('guides/comparisons/fresh-vs-sweet.html');
  assert.ok(vibeComparison.includes(`${fresh.length} fragrances that carry the fresh vibe`));
  assert.ok(vibeComparison.includes(`with ${bothVibes} carrying both tags`));
  assert.match(vibeComparison, /not a measured character/);
  const bergamotScents = catalogue.fragrances.filter(entry => notesOf(entry).includes('Bergamot'));
  const lemon = catalogue.fragrances.filter(entry => notesOf(entry).includes('Lemon'));
  const bothNotes = bergamotScents.filter(entry => notesOf(entry).includes('Lemon')).length;
  const noteComparison = pages.get('guides/comparisons/bergamot-vs-lemon.html');
  assert.ok(noteComparison.includes(`${bergamotScents.length} fragrances that list bergamot`));
  assert.ok(noteComparison.includes(`${lemon.length} that list lemon`));
  assert.ok(noteComparison.includes(`with ${bothNotes} listing both notes`));
  assert.match(noteComparison, /href="\.\.\/\.\.\/#scent=/);
  const hotWeather = catalogue.fragrances.filter(entry => entry.weather?.includes('Hot'));
  const coldWeather = catalogue.fragrances.filter(entry => entry.weather?.includes('Cold'));
  const conditionComparison = pages.get('guides/comparisons/hot-weather-vs-cold-weather.html');
  assert.ok(conditionComparison.includes(`${hotWeather.length} fragrances that are tagged hot weather`));
  assert.ok(conditionComparison.includes(`${coldWeather.length.toLocaleString('en-GB')} that are tagged cold weather`));
  assert.match(conditionComparison, /estimated wearing guidance/);
  const performanceComparison = pages.get('guides/comparisons/strong-longevity-vs-moderate-longevity.html');
  assert.match(performanceComparison, /No scent sits in both sets/);
  assert.match(performanceComparison, /never presents it as measured wear/);
  const accordComparison = pages.get('guides/comparisons/woody-accord-vs-citrus-accord.html');
  assert.match(accordComparison, /prominent woody accord/);
  assert.match(accordComparison, /not an official breakdown/);

  const concentrationComparison = pages.get('guides/comparisons/eau-de-parfum-vs-eau-de-toilette.html');
  assert.match(concentrationComparison, /No scent sits in both sets/);
  assert.match(concentrationComparison, /makes no claim that any scent smells like another/);

  // Large sets are labelled samples, capped for page weight.
  const musk = pages.get('guides/notes/musk.html');
  const muskCount = catalogue.fragrances.filter(entry => notesOf(entry).includes('Musk')).length;
  assert.ok(musk.includes(`evenly spaced A–Z sample of 72 from the ${muskCount} listed`));
  const catalogueIds = new Set(catalogue.fragrances.map(entry => entry.id));
  let scentLinks = 0;
  for (const [path, html] of pages) {
    const links = [...html.matchAll(/href="[^"]*#scent=([a-z0-9-]+)"/g)].map(match => match[1]);
    scentLinks += links.length;
    assert.ok(links.length <= 72, `${path} lists ${links.length} scents`);
    for (const id of links) assert.ok(catalogueIds.has(id), `${path} links unknown scent ${id}`);
  }
  assert.ok(scentLinks > 5000, `guide scent names open profiles (${scentLinks} links)`);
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
    topNotes: [i % 2 ? 'Salt & Pepper' : 'Salt and Pepper'],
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

test('guide pages carry the app manifest, touch icon and a skip link', () => {
  const hub = readFileSync(new URL('../dist/guides/index.html', import.meta.url), 'utf8');
  assert.match(hub, /rel="manifest" href="\.\.\/manifest\.webmanifest"/);
  assert.match(hub, /rel="apple-touch-icon" href="\.\.\/app-icon-192\.png"/);
  assert.match(hub, /class="skip" href="#main"/);
  assert.match(hub, /<main id="main">/);
  const note = readFileSync(new URL('../dist/guides/notes/bergamot.html', import.meta.url), 'utf8');
  assert.match(note, /rel="manifest" href="\.\.\/\.\.\/manifest\.webmanifest"/);
});

test('guides carry a type-and-colour hero, monograms and honesty counts', () => {
  const cedarwood = pages.get('guides/notes/cedarwood.html');
  assert.match(cedarwood, /class="hero"/);
  assert.match(cedarwood, /class="tierbar"/);
  assert.match(cedarwood, /528 fragrances list Cedarwood|528 of the 2,097/);
  // 371 of those list Cedarwood and the rest list Cedar: the merged
  // count must say so on the guide itself, as brand guides already
  // do for merged house spellings, not only on the Cedar stub.
  assert.match(cedarwood, /also list it as “Cedar”[^<]*counted together/);
  assert.match(pages.get('guides/notes/ambroxan.html'),
    /also list it as “Ambrox”[^<]*counted together/);
  assert.match(cedarwood, /carry a credited bottle photo in the app/);
  assert.match(cedarwood, /Wearing guidance is estimated for/);
  assert.match(cedarwood, /class="mono"/);
  assert.doesNotMatch(cedarwood, /<img/);
  // Note and accord heroes carry the drawn accord motif emblem, with
  // the caption saying it groups by family, not appearance.
  assert.match(cedarwood, /<svg class="hero-motif" viewBox="0 0 24 24" aria-hidden="true"/);
  assert.match(cedarwood, /drawn motif groups the note by its computed accord family, not by what the ingredient looks like/);
  assert.match(pages.get('guides/accords/woody.html'), /<svg class="hero-motif"/);
  assert.doesNotMatch(pages.get('guides/brands/dior.html') || '', /<svg class="hero-motif"/);
  const stub = pages.get('guides/notes/cedar.html');
  assert.match(stub, /http-equiv="refresh" content="0; url=cedarwood\.html"/);
  for (const [path, html] of pages) {
    if (html.includes('http-equiv="refresh"')) continue;
    assert.match(html, /class="hero"/, path);
    assert.doesNotMatch(html, /<img/, path);
  }
});

test('note guide heroes count flat listings and wash in the accord colour', () => {
  const bergamot = readFileSync(new URL('../dist/guides/notes/bergamot.html', import.meta.url), 'utf8');
  assert.match(bergamot, /Position not given/);
  assert.match(bergamot, /tb-flat/);
  assert.match(bergamot, /--hero-accent:#e8c95a/); // citrus, not a name hash
});

test('a brand guide lists its scents A–Z by name, and says so', () => {
  const page = readFileSync(new URL('../dist/guides/brands/acqua-di-parma.html', import.meta.url), 'utf8');
  assert.match(page, /listed, A–Z by name\./);
  assert.doesNotMatch(page, /A–Z by brand/);
});

test('guide hubs use the singular attributive and credit photos honestly', () => {
  const all = [...pages.values()].join('\n');
  // "All 129 notes guides" and "Fragrance notes guides" shipped on
  // every hub; the singular map already existed for the stat cards.
  assert.doesNotMatch(all, /All [\d,]+ (notes|brands|families|subfamilies|accords|seasons|occasions|vibes|concentrations|pairings|comparisons|conditions|positions|family-occasions|family-vibes|occasion-seasons) guides/);
  assert.doesNotMatch(all, /<title>Fragrance (notes|brands|families) guides/);
  assert.match(pages.get('guides/index.html'), /All 129 note guides/);
  // 79 of the 134 photos have no recorded licence: a guide page
  // must not call them verified without the caveat the app carries.
  assert.doesNotMatch(all, /have a verified bottle photo/);
  assert.match(all, /carry a credited bottle photo in the app \(licence recorded where known\)/);
});
