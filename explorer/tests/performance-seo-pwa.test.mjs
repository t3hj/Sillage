import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { cacheKind } from '../dist/offline-policy.mjs';
import { DETAIL_FIELDS, splitCatalogue } from '../../scripts/build-unified-catalogue.mjs';
import { slimPhotos } from '../../scripts/build-photos-index.mjs';

// Performance / SEO / PWA budgets, measured locally from the shipped files
// (gzip level 9, the same compression GitHub Pages serves). Before the
// catalogue split the critical path was ~291 KB gzipped at 1,515 entries;
// at 2,097 entries and 134 photos the slim index keeps it inside budget despite 38% more scents.
const dist = new URL('../dist/', import.meta.url);
const read = name => readFileSync(new URL(name, dist), 'utf8');
const gz = name => gzipSync(readFileSync(new URL(name, dist)), { level: 9 }).length;
const json = name => JSON.parse(read(name));

test('catalogue split reconstructs the unified catalogue exactly', async () => {
  const all = json('catalogue-all.json');
  const index = json('catalogue-index.json');
  const details = json('catalogue-details.json');
  assert.equal(index.version, all.version);
  assert.equal(details.version, all.version);
  assert.equal(index.count, all.count);
  assert.equal(index.fragrances.length, all.count);
  for (const entry of index.fragrances) {
    for (const field of DETAIL_FIELDS) assert.ok(!(field in entry), `${entry.id} leaks ${field} into the index`);
  }
  // Guidance arrays ship as bitmasks; expanding them must restore the
  // same values (in vocabulary order, so sets compare equal), and
  // every other field reconstructs exactly.
  const { expandGuidance, GUIDANCE_VOCAB } = await import('../dist/engine.mjs');
  const rebuilt = index.fragrances.map(({ est, ...entry }) =>
    ({ ...expandGuidance(structuredClone(entry)), ...details.details[entry.id] }));
  assert.equal(rebuilt.length, all.fragrances.length);
  rebuilt.forEach((entry, at) => {
    const source = { ...all.fragrances[at] };
    for (const field of Object.keys(GUIDANCE_VOCAB)) {
      assert.deepEqual([...entry[field]].sort(), [...source[field]].sort(),
        `${entry.id} ${field}`);
      delete entry[field]; delete source[field];
    }
    assert.deepEqual(entry, source, entry.id);
  });
  // Estimated-field flags ride in the index as a bitmask so guidance is
  // labelled at first paint; it must decode to the details list exactly.
  const { estimatedFields } = await import('../dist/engine.mjs');
  for (const entry of index.fragrances) {
    assert.deepEqual([...estimatedFields(entry)].sort(),
      [...(details.details[entry.id].estimated || [])].sort(), entry.id);
  }
  // The generator and the committed files agree.
  assert.deepEqual(splitCatalogue(all.fragrances).index, index.fragrances);
  // Fields the year filter, newest/popularity sorts and perfumer search
  // read must ship in the index, not only in the lazily loaded details.
  for (const field of ['year', 'perfumer']) {
    assert.ok(index.fragrances.some(entry => entry[field]), `${field} missing from the index`);
  }
  assert.match(read('app.js'), /Launch year is known for/);
  // Popularity rank lives in the details file. The popularity sort reads
  // it directly and accord/longevity/trail use it as a tie-break, so all
  // four must load details or their order shifts when the idle load lands.
  assert.match(read('app.js'),
    /rankSorts=\['popularity','accord','longevity','sillage'\][\s\S]{0,120}loadCatalogueDetails/);
  // Journal insights are not first-paint weight.
  assert.doesNotMatch(read('app.js'), /from '\.\/insights\.mjs'/);
  // Device location is only needed after an explicit tap (or a remembered
  // device location), so it loads behind a dynamic import too; the
  // initial payload had 11 bytes of headroom before this moved.
  assert.doesNotMatch(read('app.js'), /from '\.\/location\.mjs'/);
  assert.match(read('app.js'), /import\('\.\/location\.mjs'\)/);
  // Price history/alerts are wishlist-only and the feed is dormant, so
  // price.mjs loads with that view, not on first paint.
  assert.doesNotMatch(read('app.js'), /from '\.\/price\.mjs'/);
  assert.match(read('app.js'), /import\('\.\/price\.mjs'\)/);
  // The first-run checklist only shows on the collection view.
  assert.doesNotMatch(read('app.js'), /from '\.\/first-run\.mjs'/);
  assert.match(read('app.js'), /import\('\.\/first-run\.mjs'\)/);
  // Account sync is optional, so its code is too: signed-out visits
  // must not download the sync stack. It loads for a stored session, a
  // sign-in return, or when Data & backup is opened.
  assert.doesNotMatch(read('app.js'), /from '\.\/sync\.mjs'/);
  assert.doesNotMatch(read('app.js'), /from '\.\/supabase-sync\.mjs'/);
  assert.match(read('app.js'), /import\('\.\/sync\.mjs'\)/);
  assert.match(read('app.js'), /import\('\.\/supabase-sync\.mjs'\)/);
  assert.match(read('app.js'), /if\(syncPlausible\(\)\)loadSyncTools\(\)/);
  // Votes and photo submissions need only the backend address and
  // publishable key. Importing those constants from supabase-sync.mjs
  // dragged the whole sync stack into every profile view, signed out
  // included; they live in backend.mjs now.
  assert.doesNotMatch(read('votes.mjs'), /from '\.\/supabase-sync\.mjs'/);
  assert.doesNotMatch(read('ugc-upload.mjs'), /from '\.\/supabase-sync\.mjs'/);
  assert.match(read('votes.mjs'), /from '\.\/backend\.mjs'/);
  assert.match(read('sw.js'), /'backend\.mjs'/);
});

test('critical-path bytes stay inside budget', () => {
  assert.ok(gz('catalogue-index.json') < 125_000, `catalogue index ${gz('catalogue-index.json')} gz`);
  const app = read('app.js');
  // Transitive closure, not just app.js's direct imports: wishlist.mjs
  // once imported price.mjs for history cleaning, so the "lazy" price
  // tools shipped on first paint while this test counted 263,933 gz
  // against a true 267,306. Anything a first-paint module imports is
  // first-paint weight, whoever names it.
  const imports = new Set([...app.matchAll(/from '\.\/([^']+)'/g)].map(match => match[1]));
  const queue = [...imports];
  while (queue.length) {
    for (const match of read(queue.pop()).matchAll(/from '\.\/([^']+)'/g)) {
      if (!imports.has(match[1])) { imports.add(match[1]); queue.push(match[1]); }
    }
  }
  assert.ok(!imports.has('price.mjs'), 'price tools must stay behind the dynamic import');
  assert.ok(!imports.has('sync.mjs') && !imports.has('supabase-sync.mjs'),
    'account sync must stay behind the dynamic import');
  // The shell files the browser fetches on a first visit count too:
  // the manifest and favicon are linked from index.html, and the
  // service worker script (with its policy import) registers on load.
  // Round 31 found them uncounted — the claimed 264,349 gz was really
  // 268,417, over budget. Lazy-loading the sync stack paid for the
  // honest count: 263,065 gz, 1,935 bytes of headroom.
  const initial = ['index.html', 'style.css', 'theme.css', 'design.css', 'notes.css', 'app.js', ...imports,
    'catalogue-index.json', 'collection.json', 'wearing.json', 'wishlist.json', 'photos-index.json',
    'manifest.webmanifest', 'icon.svg', 'sw.js', 'offline-policy.mjs'];
  const total = initial.reduce((sum, name) => sum + gz(name), 0);
  // Budget history: 268k, raised to 274k on 31 Dec 2026 for the notes
  // journey visual system and first-paint estimated-field flags, then
  // tightened to 264k the same night once photo provenance (checksums,
  // source URLs, barcodes) moved out of the first-paint download into
  // the slim photos-index.json. The full photos.json manifest still
  // ships as the attribution/checksum record, just not up front.
  assert.ok(total < 265_000, `initial payload ${total} gz over ${initial.length} files`);
  // Guidance bitmasks freed ~9.4k gz on 31 Dec (round 15). Round 25
  // spent 1k of it deliberately — subfamily head-word filing, photo
  // index failure honesty, flat tier segments — taking the budget to
  // 265k rather than deleting documentation to fit 264k. Round 26
  // moved wishlist-only price tools behind a dynamic import and
  // tightened the budget back to 264k (measured 262,863 gz). Round 29
  // found that measurement false: wishlist.mjs still imported
  // price.mjs statically, so the true payload was 267,306 gz. History
  // cleaning moved into wishlist.mjs, dead exports came out, and the
  // honest transitive total is ~264.2k — inside a 265k budget that
  // now counts everything the browser actually downloads.
  // The committed slim index is exactly the derivation of the manifest,
  // and the app never fetches the full manifest at first paint.
  assert.deepEqual(json('photos-index.json'), slimPhotos(json('photos.json')));
  assert.doesNotMatch(read('app.js'), /'\.\/photos\.json'/);
  assert.match(read('app.js'), /'\.\/photos-index\.json'/);
});

test('app loads the slim index first, seeds in parallel, details lazily', () => {
  const app = read('app.js');
  assert.ok(app.indexOf('catalogue-index.json') < app.indexOf('catalogue-all.json'));
  assert.match(app, /seedsPromise=Promise\.all/);
  // Every seed parse is guarded: one corrupt seed file cannot kill the app.
  for (const seed of ['wearingResponse', 'collectionResponse', 'wishlistResponse', 'photoResponse']) {
    assert.match(app, new RegExp(`try \\{if\\(${seed}\\?\\.ok\\)`), `${seed} parse is not guarded`);
  }
  assert.match(app, /loadCatalogueDetails/);
  assert.match(app, /saveData/);
  const html = read('index.html');
  assert.match(html, /<link rel="preload" href="catalogue-index\.json" as="fetch" type="application\/json" crossorigin>/);
});

test('service worker precaches the whole offline app and revalidates data', () => {
  const sw = read('sw.js');
  const files = [...sw.match(/const files=\[(.*?)\];/s)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  for (const required of ['index.html', 'privacy.html', 'data-notice.html', 'for-brands.html', 'submit-brand.html', '404.html',
    'catalogue-index.json', 'catalogue-details.json', 'manifest.webmanifest']) {
    assert.ok(files.includes(required), `precache misses ${required}`);
  }
  assert.ok(!files.includes('catalogue-all.json'), 'full catalogue stays a fallback, not precache weight');
  for (const file of files) assert.ok(existsSync(new URL(file, dist)), `precached ${file} does not exist`);
  // The precache is first-visit bytes even though it is not first
  // paint, so it carries a budget of its own: 511,141 gz on
  // 1 January 2027 over 55 files, icons and details included.
  const precacheGz = files.reduce((sum, file) => sum + gz(file), 0);
  assert.ok(precacheGz < 520_000, `precache ${precacheGz} gz over ${files.length} files`);
  assert.match(sw, /Promise\.all\(files\.map/);
  const scope = 'https://sillage.test/Sillage/';
  const kind = path => cacheKind({ url: scope + path, method: 'GET', mode: 'cors' }, scope);
  assert.equal(kind('catalogue-index.json'), 'data');
  assert.equal(kind('catalogue-details.json'), 'data');
  assert.equal(kind('wishlist.json'), 'data');
  assert.equal(kind('photos.json'), 'data');
  assert.equal(kind('photos-index.json'), 'data');
  assert.equal(kind('app.js'), 'asset');
  assert.equal(kind('assets/bottles/example.jpg'), 'image');
});

test('structured data is valid and makes no invented claims', () => {
  const html = read('index.html');
  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const data = JSON.parse(block);
  assert.equal(data['@type'], 'WebApplication');
  assert.equal(data.url, 'https://t3hj.github.io/Sillage/');
  assert.equal(data.offers.price, '0');
  assert.ok(!('aggregateRating' in data) && !('review' in data));
  assert.match(html, /property="og:image:width" content="1200"/);
  assert.match(html, /property="og:image:height" content="630"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /property="og:image:alt"/);
  assert.match(html, /name="twitter:image:alt"/);
  for (const page of ['privacy.html', 'data-notice.html', 'for-brands.html']) {
    assert.match(read(page), /property="og:title"/, page);
    assert.match(read(page), /name="theme-color"/, page);
    assert.match(read(page), /property="og:image:width" content="1200"/, page);
    assert.match(read(page), /property="og:image:alt"/, page);
    assert.match(read(page), /name="twitter:image" content="https:\/\/t3hj\.github\.io\/Sillage\/og-card\.png"/, page);
    assert.match(read(page), /name="twitter:image:alt"/, page);
  }
  const notFound = read('404.html');
  assert.match(notFound, /name="robots" content="noindex,follow"/);
  assert.match(notFound, /href="\/Sillage\/#collection"/);
});

test('search listings name what the app does, without stuffing', () => {
  const html = read('index.html');
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  const description = html.match(/<meta name="description" content="([^"]+)">/)[1];
  assert.match(title, /Perfume Collection Organizer/);
  assert.match(title, /Scent of the Day Tracker/);
  for (const term of [/cologne tracker/i, /scent of the day \(SOTD\)/i, /fragrance wardrobe/i,
    /wishlist/i, /decants/i, /free/i]) {
    assert.match(description, term);
  }
  assert.ok(description.length <= 220, `description ${description.length} chars reads stuffed`);
  assert.match(html, /property="og:title" content="Sillage — Perfume Collection Organizer/);
  assert.match(html, /name="twitter:description" content="Your fragrance wardrobe, not a forum/);
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.match(data.keywords, /decant tracker/);
  assert.ok(data.featureList.some(feature => /SOTD/.test(feature)));
  assert.ok(data.featureList.some(feature => /decants and samples/.test(feature)));
  const manifest = json('manifest.webmanifest');
  assert.match(manifest.description, /scent of the day tracker/i);
  assert.ok(manifest.shortcuts.some(shortcut => shortcut.url.endsWith('#wishlist')));
});

test('manifest is installable with working shortcuts', () => {
  const manifest = json('manifest.webmanifest');
  assert.equal(manifest.lang, 'en-GB');
  assert.ok(manifest.categories.includes('lifestyle'));
  const views = ['collection', 'wishlist', 'explore', 'recommend', 'journal', 'compare'];
  assert.ok(manifest.shortcuts.length >= 3);
  for (const shortcut of manifest.shortcuts) {
    const view = shortcut.url.split('#')[1];
    assert.ok(views.includes(view), `shortcut ${shortcut.name} points at unknown view ${view}`);
    for (const icon of shortcut.icons) assert.ok(existsSync(new URL(icon.src, dist)), icon.src);
  }
  const html = read('index.html');
  assert.match(html, /name="mobile-web-app-capable" content="yes"/);
  assert.match(html, /rel="apple-touch-icon"/);
  // Every shipped page, not just the app shell, carries the touch icon
  // so a home-screen save from privacy/brands/404 keeps the brand mark.
  for (const page of ['privacy.html', 'data-notice.html', 'for-brands.html', '404.html']) {
    assert.match(read(page), /rel="apple-touch-icon"/, page);
  }
});

test('accessibility basics stay pinned', () => {
  const html = read('index.html');
  assert.match(html, /data-view="collection" class="nav active" aria-current="page"/);
  assert.match(html, /class="skip" href="#main"/);
  assert.match(html, /<html lang="en-GB"/);
  const app = read('app.js');
  assert.match(app, /class="bottle-mono" aria-hidden="true"/);
  assert.match(app, /removeAttribute\('aria-current'\)/);
  assert.match(read('theme.css'), /@media \(pointer: coarse\)/);
});
