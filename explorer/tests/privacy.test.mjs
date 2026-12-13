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

test('every page stays noindex,nofollow with a strict referrer policy', () => {
  assert.deepEqual(htmlPages, ['data-notice.html', 'index.html', 'privacy.html']);
  for (const page of htmlPages) {
    const html = read(page);
    assert.match(html, /<meta name="robots" content="noindex,nofollow">/, page);
    assert.match(html, /<meta name="referrer" content="strict-origin-when-cross-origin">/, page);
    assert.doesNotMatch(html, /content="index|content="all"/, page);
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
  //   sign-in redirects, and credit links (GitHub, Scento, licences).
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
    'creativecommons.org',
  ]);
  const found = new Set();
  for (const file of codeFiles) {
    for (const [, host] of read(file).matchAll(/https:\/\/([a-zA-Z0-9.-]+)/g)) {
      found.add(host.endsWith('.supabase.co') ? '*.supabase.co' : host);
    }
  }
  assert.deepEqual([...found].sort(), [...allowed, '*.supabase.co'].sort());
});

test('pages load no external scripts, styles or fonts', () => {
  for (const page of htmlPages) {
    const html = read(page);
    assert.doesNotMatch(html, /<(script|link|img)[^>]+(src|href)="https?:\/\//, page);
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
    /download a complete backup/i,
    /delete the synced copy/i,
    /Open-Meteo/,
    /BigDataCloud/,
    /share cards are drawn on your device/i,
    /no ads, no third-party trackers/i,
    /never sold or shared/i,
    /Signed out, Sillage does not contact its sync backend/i,
  ]) {
    assert.match(privacy, promise);
  }
});

test('the share card and taste profile make no network requests', () => {
  for (const file of ['share-card.mjs', 'discovery.mjs', 'insights.mjs']) {
    assert.doesNotMatch(read(file), /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/, file);
  }
});
