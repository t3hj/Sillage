import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Bottle-photo provenance ratchet. "Verified" means the bottle identity
// was checked; it does not by itself mean the image rights are cleared.
// 79 legacy photos predate licence provenance: they are credited and
// checksum-pinned, but no licence is recorded for them. That number may
// only shrink as licensed replacements land. Every photo added through
// a current route must carry its entitlement on the manifest entry, so
// the unlicensed pool can never quietly grow again.

const photos = JSON.parse(
  readFileSync(new URL('../dist/photos.json', import.meta.url), 'utf8'),
);
const entries = Object.entries(photos).filter(([, entry]) => entry.path);
const LEGACY_UNLICENSED_CEILING = 79;

test('every shipped bottle photo is credited, sourced and checksum-pinned', () => {
  const paths = new Set();
  const checksums = new Set();
  for (const [id, entry] of entries) {
    assert.ok(entry.credit, `${id}: credit`);
    assert.match(entry.url, /^https:\/\//, `${id}: image url`);
    assert.match(entry.source, /^https:\/\//, `${id}: source page`);
    assert.match(entry.sha256, /^[0-9a-f]{64}$/, `${id}: sha256`);
    assert.match(entry.retrieved, /^\d{4}-\d{2}-\d{2}$/, `${id}: retrieved`);
    assert.ok(
      Math.max(entry.width, entry.height) >= 360 &&
        Math.min(entry.width, entry.height) >= 230,
      `${id}: dimensions ${entry.width}x${entry.height}`,
    );
    assert.ok(!paths.has(entry.path), `${id}: duplicate path`);
    assert.ok(!checksums.has(entry.sha256), `${id}: same image bytes as another entry`);
    paths.add(entry.path);
    checksums.add(entry.sha256);
  }
});

test('unlicensed legacy photos only ever shrink', () => {
  const unlicensed = entries.filter(([, entry]) => !entry.licence);
  assert.ok(
    unlicensed.length <= LEGACY_UNLICENSED_CEILING,
    `${unlicensed.length} photos have no licence recorded; ceiling is ` +
      `${LEGACY_UNLICENSED_CEILING}. New photos need a recorded licence, ` +
      'and when a legacy photo is replaced, lower the ceiling.',
  );
  for (const [id, entry] of unlicensed) {
    assert.equal(
      entry.sourceType,
      undefined,
      `${id}: a current-route photo must record its licence, not join the legacy pool`,
    );
  }
});

test('licensed photos record a reusable licence and its terms', () => {
  for (const [id, entry] of entries.filter(([, e]) => e.licence)) {
    assert.ok(entry.sourceType, `${id}: sourceType`);
    assert.doesNotMatch(
      entry.licence,
      /\b(NC|ND)\b|non-?commercial|no ?derivatives|fair use/i,
      `${id}: licence ${entry.licence} is not reusable here`,
    );
    if (!/public domain|cc0/i.test(entry.licence)) {
      assert.match(entry.licenceUrl ?? '', /^https:\/\//, `${id}: licenceUrl`);
    }
  }
});

test('the detail view always credits the bottle photo', () => {
  // The data notice promises photos are credited in each profile. The
  // credit used to sit inside a sourceUrl/profileOrigin conditional that
  // the 38 hand-written core profiles never satisfy, so 37 photographed
  // core scents showed no credit at all.
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('${photoCredit(f)}'), 'photo credit is rendered');
  assert.doesNotMatch(
    app,
    /f\.sourceUrl\|\|f\.profileOrigin\?`/,
    'the source and credit line must not be gated on sourceUrl/profileOrigin',
  );
  const details = JSON.parse(
    readFileSync(new URL('../dist/catalogue-details.json', import.meta.url), 'utf8'),
  ).details;
  const corePhotographed = entries.filter(
    ([id]) => !details[id]?.sourceUrl && !details[id]?.profileOrigin,
  );
  assert.ok(
    corePhotographed.length > 0,
    'fixture check: photographed core profiles exist and need the credit',
  );
});

test('a failed bottle photo does not leave a product-photo claim over the monogram', () => {
  // The image error handler swaps in the monogram tile, but the credit
  // line under it still read "Product photo: … Bottle size and
  // packaging may vary" over a tile saying the photo is unavailable.
  // The credit itself stays (it is still owed); the claim that a photo
  // is on show goes.
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /closest\('\.detail-art-wrap'\)\?\.querySelector\('\.photo-credit'\)/);
  assert.match(app, /could not be loaded just now, so the tile above is a designed monogram/);
  assert.match(app, /replace\(\/\^Product photo\/,'Photo credit'\)/);
});

test('the credit line model never invents a credit, licence or link', async () => {
  const { photoCreditModel } = await import('../dist/engine.mjs');
  // Every shipped photo: credit present, licence exactly as recorded,
  // legacy flagged exactly where no licence is recorded.
  for (const [id, entry] of entries) {
    const model = photoCreditModel(entry);
    assert.equal(model.hasPhoto, true, id);
    assert.equal(model.credit, entry.credit, id);
    assert.equal(model.licence, entry.licence ?? '', id);
    assert.equal(model.legacy, !entry.licence, id);
    assert.match(model.source, /^https:\/\//, id);
    if (entry.licenceUrl) assert.equal(model.licenceUrl, entry.licenceUrl, id);
  }
  assert.deepEqual(photoCreditModel(undefined), {
    hasPhoto: false,
    note: 'A verified photo is not available for this catalogue variant. The tile above is a designed monogram, not a stand-in bottle.',
  });
  assert.equal(photoCreditModel(photos['zara-vibrant-leather']).hasPhoto, false);
  // Missing fields stay missing; non-https addresses never become links.
  const bare = photoCreditModel({ path: 'assets/bottles/x.jpg', source: 'javascript:alert(1)' });
  assert.deepEqual(bare, {
    hasPhoto: true, credit: '', licence: '', licenceUrl: '', source: '', legacy: true,
  });
});

test('the data notice lists every bottle photo credit in one place', () => {
  const notice = readFileSync(new URL('../dist/data-notice.html', import.meta.url), 'utf8');
  const catalogue = JSON.parse(
    readFileSync(new URL('../dist/catalogue-all.json', import.meta.url), 'utf8'),
  ).fragrances;
  const byId = new Map(catalogue.map(entry => [entry.id, entry]));
  const esc = value => String(value).replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const licensed = entries.filter(([, entry]) => entry.licence).length;
  assert.ok(notice.includes(
    `${entries.length} catalogue entries carry a verified bottle photo: ` +
    `${licensed} with a recorded licence and ${entries.length - licensed} legacy photos`,
  ), 'credits summary counts match the manifest');
  for (const [id, entry] of entries) {
    const title = `${byId.get(id).brand} ${byId.get(id).name}`;
    assert.ok(notice.includes(`<b>${esc(title)}</b>`), `${id}: listed by name`);
    assert.ok(notice.includes(esc(entry.credit)), `${id}: credit listed`);
    if (entry.licence) assert.ok(notice.includes(esc(entry.licence)), `${id}: licence listed`);
    assert.ok(notice.includes(`href="${esc(entry.source)}"`), `${id}: source linked`);
  }
  const legacyRows = notice.match(/licence not recorded \(legacy photo\)/g) ?? [];
  assert.equal(legacyRows.length, entries.length - licensed);
});

test('the explore footer counts photos without overstating the licence', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  // Both counts print with thousands separators like every guide, and
  // "verified" alone must not imply rights are cleared for the legacy
  // pool: the footer says credited, licence recorded where known.
  assert.match(app, /toLocaleString\('en-GB'\)\} of \$\{catalogue\.length\.toLocaleString\('en-GB'\)\} scents carry a credited bottle photo/);
  assert.match(app, /licence recorded where known/);
  assert.doesNotMatch(app, /scents have a verified bottle photo; the rest/);
});
