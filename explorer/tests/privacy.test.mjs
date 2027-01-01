import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Privacy sign-off: these tests pin the promises privacy.html makes, so a
// future change cannot quietly add a tracker, a font service, an indexing
// directive or a new external endpoint without failing here first.
const dist = new URL('../dist/', import.meta.url);
const read = name => readFileSync(new URL(name, dist), 'utf8');
const codeFiles = readdirSync(dist)
  .filter(name => /\.(html|js|mjs|css|webmanifest)$/.test(name))
  .sort();
const htmlPages = codeFiles.filter(name => name.endsWith('.html'));
// The 404 page is the one deliberate exception: reachable, never indexed.
const indexablePages = htmlPages.filter(name => name !== '404.html');

test('every page is indexable with a canonical URL and strict referrer policy', () => {
  assert.deepEqual(htmlPages, ['404.html', 'data-notice.html', 'for-brands.html', 'index.html', 'privacy.html', 'submit-brand.html']);
  assert.match(read('404.html'), /<meta name="robots" content="noindex,follow">/);
  for (const page of indexablePages) {
    const html = read(page);
    assert.match(html, /<meta name="robots" content="index,follow">/, page);
    assert.doesNotMatch(html, /noindex|nofollow/, page);
    assert.match(html, /<link rel="canonical" href="https:\/\/t3hj\.github\.io\/Sillage\//, page);
    assert.match(html, /<meta name="description" content="[^"]+">/, page);
    assert.match(html, /<meta name="referrer" content="strict-origin-when-cross-origin">/, page);
  }
});

test('robots.txt allows crawling and the sitemap lists every page', () => {
  const robots = read('robots.txt');
  assert.match(robots, /User-agent: \*/);
  assert.match(robots, /Allow: \//);
  assert.doesNotMatch(robots, /Disallow:/);
  assert.match(robots, /Sitemap: https:\/\/t3hj\.github\.io\/Sillage\/sitemap\.xml/);
  const sitemap = read('sitemap.xml');
  for (const loc of [
    'https://t3hj.github.io/Sillage/',
    'https://t3hj.github.io/Sillage/privacy.html',
    'https://t3hj.github.io/Sillage/data-notice.html',
    'https://t3hj.github.io/Sillage/for-brands.html',
    'https://t3hj.github.io/Sillage/submit-brand.html',
  ]) {
    assert.ok(sitemap.includes(`<loc>${loc}</loc>`), loc);
  }
});

test('no analytics, advertising or tracking code ships in the explorer', () => {
  const trackers = /google-analytics|googletagmanager|gtag\(|plausible\.io|mixpanel|segment\.com|hotjar|fullstory|clarity\.ms|doubleclick|facebook\.net|connect\.facebook|sentry\.io|amplitude|heap\.io|matomo|umami/i;
  for (const file of codeFiles) {
    assert.doesNotMatch(read(file), trackers, file);
  }
});

test('external hosts in code are exactly the reviewed allowlist', () => {
  // Catalogue and photo source links live in data files and open only when
  // tapped; code itself may reference only these hosts:
  //   weather + geocoding (Open-Meteo), area naming (BigDataCloud),
  //   the sync backend and its client library (Supabase, jsDelivr — both
  //   loaded only for a session or sign-in), the site's own origin for
  //   sign-in redirects, and credit links (GitHub, Scento, Fragrance
  //   Hunter, Wikidata, licences).
  const allowed = new Set([
    'api.open-meteo.com',
    'geocoding-api.open-meteo.com',
    'open-meteo.com',
    'api.bigdatacloud.net',
    'www.bigdatacloud.com',
    'cdn.jsdelivr.net',
    't3hj.github.io',
    'github.com',
    'www.scento.com',
    'fragrancehunter.ai',
    'www.wikidata.org',
    'creativecommons.org',
    // JSON-LD @context identifier in index.html; never fetched.
    'schema.org',
  ]);
  const found = new Set();
  for (const file of codeFiles) {
    // The generated bottle-photo credits on the data notice link each
    // photo's source and licence page; those hosts come from the photo
    // manifest and open only when tapped, like the profile credit
    // links. They are checked against the manifest below instead of
    // joining the code allowlist.
    const code = read(file).replace(
      /<!-- photo-credits:start -->[\s\S]*?<!-- photo-credits:end -->/, '');
    for (const [, host] of code.matchAll(/https:\/\/([a-zA-Z0-9.-]+)/g)) {
      found.add(host.endsWith('.supabase.co') ? '*.supabase.co' : host);
    }
  }
  assert.deepEqual([...found].sort(), [...allowed, '*.supabase.co'].sort());
  const photos = JSON.parse(read('photos.json'));
  const manifestHosts = new Set(Object.values(photos).flatMap(photo =>
    [photo.source, photo.licenceUrl].filter(Boolean)
      .map(url => new URL(url).host)));
  const notice = read('data-notice.html');
  const credits = notice.slice(notice.indexOf('<!-- photo-credits:start -->'),
    notice.indexOf('<!-- photo-credits:end -->'));
  assert.ok(credits.length > 0, 'photo credits section present');
  for (const [, host] of credits.matchAll(/https:\/\/([a-zA-Z0-9.-]+)/g)) {
    assert.ok(manifestHosts.has(host), `credits host ${host} is not in the photo manifest`);
  }
});

test('pages load no external scripts, styles or fonts', () => {
  for (const page of htmlPages) {
    const html = read(page);
    // Canonical links are metadata, not a load; everything else stays local.
    const loads = html.replace(/<link rel="canonical"[^>]*>/g, '');
    assert.doesNotMatch(loads, /<(script|link|img)[^>]+(src|href)="https?:\/\//, page);
  }
  for (const file of codeFiles.filter(name => name.endsWith('.css'))) {
    assert.doesNotMatch(read(file), /@import|url\(\s*['"]?https?:\/\//, file);
  }
});

test('outbound links opened in a new tab cannot reach back into the app', () => {
  for (const file of codeFiles) {
    for (const [tag] of read(file).matchAll(/target="_blank"[^>]*>/g)) {
      assert.match(tag, /rel="noopener noreferrer"/, `${file}: ${tag}`);
    }
  }
});

test('privacy page describes the actual behaviour', () => {
  const privacy = read('privacy.html');
  for (const promise of [
    /works without an account/i,
    /stay in your browser by default/i,
    /sign in, with an email link or Google/i,
    /download a backup of your collection, journal, wishlist/i,
    /community votes live on your account rather than in the file/i,
    /device coordinates are never written into it/i,
    /weather and location settings are never synced/i,
    /a town you choose is included only in a backup file you download/i,
    /delete the synced copy/i,
    /Open-Meteo/,
    /BigDataCloud/,
    /share cards — taste profile, scent of the day and wrapped — are drawn on your device/i,
    /scent-of-the-day card carries the scent, occasion and weather of that wear, and no date/i,
    /no ads, no third-party trackers/i,
    /never sold or shared/i,
    /Signed out, Sillage does not load its sync client library/i,
    /pinned version/i,
    /jsDelivr/i,
    /one vote per account per question/i,
    /only once at least five people have voted/i,
    /deletes any community votes you cast/i,
    /Bottle photo submissions are separate and optional/i,
    /CC BY 4\.0 licence with a chosen credit name/i,
    /strip location metadata before upload/i,
    /nothing is published automatically/i,
    /unpublished bottle photo submissions/i,
    /for-brands form<\/a> sends nothing/i,
    /Contact emails from it are never published/i,
  ]) {
    assert.match(privacy, promise);
  }
});

test('the share card and taste profile make no network requests', () => {
  for (const file of ['share-card.mjs', 'discovery.mjs', 'insights.mjs']) {
    assert.doesNotMatch(read(file), /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/, file);
  }
});

test('the sync client library is pinned to an exact version', () => {
  const sync = read('supabase-sync.mjs');
  assert.match(sync, /cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@\d+\.\d+\.\d+\/\+esm/);
  assert.doesNotMatch(sync, /supabase-js@2\/\+esm/, 'a floating major would drift unreviewed');
});
