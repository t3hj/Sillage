import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Every stylesheet shipped in explorer/dist must be loaded by a page or
// precached by the service worker. An unreferenced sheet is dead weight
// in every deploy and a stale identity waiting to be linked by mistake.

const dist = new URL('../dist/', import.meta.url);

test('every shipped stylesheet is referenced by a page or the service worker', () => {
  const sheets = readdirSync(dist).filter(name => name.endsWith('.css'));
  const pages = readdirSync(dist).filter(name => name.endsWith('.html'));
  const haystack = [
    ...pages.map(name => readFileSync(new URL(name, dist), 'utf8')),
    readFileSync(new URL('sw.js', dist), 'utf8'),
  ].join('\n');
  for (const sheet of sheets) {
    assert.ok(haystack.includes(sheet), `${sheet} is shipped but never referenced`);
  }
});

test('pipeline intermediates are not deployed', () => {
  // catalogue-fragrance-hunter.json is a catalogue-build input kept in
  // explorer/dist; no shipped page, script or service worker fetches it,
  // so the Pages build must leave it out of the artifact.
  const shipped = [
    ...readdirSync(dist)
      .filter(name => /\.(html|js|mjs)$/.test(name))
      .map(name => readFileSync(new URL(name, dist), 'utf8')),
  ].join('\n');
  assert.ok(
    !shipped.includes('catalogue-fragrance-hunter.json'),
    'a shipped file now fetches the intermediate; deploy it deliberately',
  );
  const build = readFileSync(
    new URL('../../scripts/build-explorer-pages.mjs', import.meta.url),
    'utf8',
  );
  assert.ok(
    build.includes('"catalogue-fragrance-hunter.json"'),
    'the Pages build no longer excludes the pipeline intermediate',
  );
});

test('every shipped module is reachable from a page or the service worker', () => {
  // A module nothing imports still deploys, still gets syntax-checked,
  // and still looks maintained. ugc-form.mjs shipped that way: an
  // untested duplicate of the live UGC form in ugc-upload.mjs.
  const names = readdirSync(dist).filter(name => /\.(html|js|mjs)$/.test(name));
  const source = new Map(
    names.map(name => [name, readFileSync(new URL(name, dist), 'utf8')]),
  );
  const reachable = new Set();
  const queue = names.filter(name => name.endsWith('.html') || name === 'sw.js');
  while (queue.length) {
    const name = queue.pop();
    if (reachable.has(name)) continue;
    reachable.add(name);
    for (const match of source.get(name).matchAll(
      /(?:from|import\(|src=)\s*["'](?:\.\/)?([a-z-]+\.(?:js|mjs))["']/g,
    )) {
      if (source.has(match[1])) queue.push(match[1]);
    }
  }
  for (const name of names.filter(name => name.endsWith('.mjs'))) {
    assert.ok(reachable.has(name), `${name} is shipped but nothing imports it`);
  }
});

test('no shipped copy repeats a sentence back to back', () => {
  // The collection note read "Your collection starts empty. ... Your
  // collection starts empty. Changes save..." — two drafts of the same
  // note shipped together.
  for (const name of readdirSync(dist).filter(name => /\.(html|js|mjs)$/.test(name))) {
    const source = readFileSync(new URL(name, dist), 'utf8');
    const repeated = source.match(/([A-Z][^.!?<]{15,80}[.!?])\s*(?:<br>)?\s*\1/);
    assert.equal(repeated, null, `${name} repeats: ${repeated?.[1]}`);
  }
});

test('the deploy photo guard follows photos.json, not a stale floor', () => {
  const workflow = readFileSync(
    new URL('../../.github/workflows/deploy-pages.yml', import.meta.url),
    'utf8',
  );
  assert.match(workflow, /photos\.json/, 'guard no longer derives its floor');
  assert.doesNotMatch(workflow, /-lt 110/, 'hard-coded 110 floor is back');
});

test('estimated profile fields are named exactly, not hedged', () => {
  // Longevity is estimated on 2,032 of 2,098 profiles and occasions on
  // 2,060; "may be estimated" understated that on nearly every profile.
  const app = readFileSync(new URL('app.js', dist), 'utf8');
  assert.ok(!app.includes('may be estimated'));
  assert.ok(app.includes('estimated for this profile:'));
  const details = JSON.parse(
    readFileSync(new URL('catalogue-details.json', dist), 'utf8'),
  );
  const estimatedLongevity = Object.values(details.details).filter(entry =>
    (entry.estimated || []).includes('longevity'),
  ).length;
  assert.ok(
    estimatedLongevity > 2000,
    'longevity estimate share fell; revisit the exact-labelling copy',
  );
});

test('the weekly refresh installs no browser it never uses', () => {
  // The workflow used to npx-install Playwright Chromium weekly for
  // "guide images" that no script renders; guides are static HTML.
  const workflow = readFileSync(
    new URL('../../.github/workflows/refresh-catalogue.yml', import.meta.url),
    'utf8',
  );
  assert.ok(!/playwright|puppeteer/i.test(workflow));
});

test('syntax and lint gates cover the scripts they claim to', () => {
  const deploy = readFileSync(
    new URL('../../.github/workflows/deploy-pages.yml', import.meta.url),
    'utf8',
  );
  // Photo-feed and server scripts were outside the syntax gate.
  assert.ok(deploy.includes('scripts/photo-feed/*.mjs'));
  assert.ok(deploy.includes('explorer/server/*.mjs'));
  const eslint = readFileSync(
    new URL('../../eslint.config.js', import.meta.url),
    'utf8',
  );
  // A bare "dist" ignore can match explorer/dist at any depth and
  // silently exempt the shipped explorer from lint:explorer.
  assert.ok(!eslint.includes('ignores: ["dist"'));
  assert.ok(eslint.includes('"dist/**"'));
  // Build/photo-feed scripts and the sync server get correctness rules,
  // not just the formatter and the deploy syntax check.
  assert.ok(eslint.includes('"scripts/**/*.mjs"'));
  assert.ok(eslint.includes('"explorer/server/**/*.mjs"'));
});

test('the header privacy badge follows the sync state', () => {
  // The badge read "Browser-local data" permanently, including for
  // signed-in users whose collection syncs to their account.
  const index = readFileSync(new URL('index.html', dist), 'utf8');
  const app = readFileSync(new URL('app.js', dist), 'utf8');
  assert.ok(index.includes('id="privacy-badge"'));
  assert.match(app, /privacy-badge'\)[\s\S]{0,160}authSession\?'Sync on/);
});
