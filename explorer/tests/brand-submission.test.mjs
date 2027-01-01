import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brandPermissionFieldsHtml, brandResultHtml } from '../dist/brand-form.mjs';
import {
  brandPermissions,
  requiredBrandPermissions,
  validateBrandSubmission,
  buildBrandPacket,
  brandPacketSummary,
} from '../dist/brand-submission.mjs';

// Inbound press assets: permission is explicit, catalogue and social
// use are separate grants, and a packet is born pending-review. These
// tests pin that a house cannot grant by omission and Sillage cannot
// widen a grant after the fact.
const good = (overrides = {}) => ({
  house: 'Example House',
  contactName: 'Press Officer',
  contactRole: 'Communications',
  contactEmail: 'press@example-house.test',
  fragranceName: 'Example No. 1',
  concentration: 'Eau de Parfum',
  catalogueId: 'example-house-example-no-1',
  assetUrl: 'https://example-house.test/press/example-no-1.jpg',
  assetAttached: false,
  assetDescription: 'Bottle packshot on white',
  credit: 'Example House',
  creditUrl: 'https://example-house.test/fragrance/example-no-1',
  removalEmail: '',
  note: '',
  authority: true,
  exactVariant: true,
  realAsset: true,
  catalogueIdentification: true,
  socialIdentification: false,
  removal: true,
  ...overrides,
});

test('catalogue permission alone is a complete grant; social stays separate', () => {
  const check = validateBrandSubmission(good());
  assert.equal(check.ok, true, JSON.stringify(check.errors));
  assert.equal(check.value.permissions.catalogueIdentification, true);
  assert.equal(check.value.permissions.socialIdentification, false);
  assert.ok(!requiredBrandPermissions.includes('socialIdentification'));
  const packet = buildBrandPacket(good(), { submittedAt: '2026-12-29T00:00:00.000Z' });
  assert.equal(packet.status, 'pending-review');
  assert.match(brandPacketSummary(packet), /Catalogue identification only \(no social use\)/);
});

test('social identification is recorded only when its own box is ticked', () => {
  const packet = buildBrandPacket(good({ socialIdentification: true }));
  assert.equal(packet.permissions.socialIdentification, true);
  assert.match(brandPacketSummary(packet), /Catalogue and Sillage social identification/);
  // A truthy non-boolean is not a tick.
  const loose = validateBrandSubmission(good({ socialIdentification: 'yes' }));
  assert.equal(loose.value.permissions.socialIdentification, false);
});

test('every required permission must be explicitly ticked', () => {
  for (const name of requiredBrandPermissions) {
    const check = validateBrandSubmission(good({ [name]: false }));
    assert.equal(check.ok, false, name);
    assert.ok(check.errors.some(error => error.field === name), name);
    assert.throws(() => buildBrandPacket(good({ [name]: undefined })), /not valid/);
  }
});

test('the packet carries the exact wording that was ticked', () => {
  const packet = buildBrandPacket(good());
  assert.deepEqual(packet.permissionWording, { ...brandPermissions });
  assert.match(packet.permissionWording.catalogueIdentification, /identify this fragrance/);
  assert.match(packet.permissionWording.socialIdentification, /social channels/);
  assert.match(packet.permissionWording.removal, /remove the asset/);
  assert.match(packet.permissionWording.realAsset, /not AI-generated/);
});

test('an asset must arrive by https link or as an email attachment', () => {
  assert.equal(validateBrandSubmission(good({ assetUrl: '', assetAttached: true })).ok, true);
  const neither = validateBrandSubmission(good({ assetUrl: '', assetAttached: false }));
  assert.equal(neither.ok, false);
  assert.ok(neither.errors.some(error => error.field === 'assetUrl'));
  for (const assetUrl of ['http://example-house.test/a.jpg', 'https://user:pass@example-house.test/a.jpg', 'not a url']) {
    assert.equal(validateBrandSubmission(good({ assetUrl })).ok, false, assetUrl);
  }
});

test('credit and credit link are required and the link is plain https', () => {
  assert.equal(validateBrandSubmission(good({ credit: '' })).ok, false);
  assert.equal(validateBrandSubmission(good({ creditUrl: '' })).ok, false);
  assert.equal(validateBrandSubmission(good({ creditUrl: 'http://example-house.test/x' })).ok, false);
  const packet = buildBrandPacket(good());
  assert.equal(packet.credit, 'Example House');
  assert.equal(packet.creditUrl, 'https://example-house.test/fragrance/example-no-1');
});

test('removal contact defaults to the contact email and can differ', () => {
  assert.equal(buildBrandPacket(good()).removalContactEmail, 'press@example-house.test');
  const packet = buildBrandPacket(good({ removalEmail: 'legal@example-house.test' }));
  assert.equal(packet.removalContactEmail, 'legal@example-house.test');
  assert.match(brandPacketSummary(packet), /Removal contact: legal@example-house\.test/);
  assert.equal(validateBrandSubmission(good({ removalEmail: 'not-an-email' })).ok, false);
});

test('a new release needs no catalogue id, but a wrong one is refused', () => {
  const fresh = buildBrandPacket(good({ catalogueId: '' }));
  assert.equal(fresh.fragrance.catalogueId, null);
  assert.match(brandPacketSummary(fresh), /not in the catalogue yet/);
  assert.equal(validateBrandSubmission(good({ catalogueId: 'Not A Slug' })).ok, false);
  const unknown = validateBrandSubmission(good(), { catalogueIds: ['other-scent'] });
  assert.equal(unknown.ok, false);
  assert.ok(unknown.errors.some(error => error.code === 'unknown-scent'));
});

test('the for-brands page sends nothing and renders the exact grants', () => {
  const page = readFileSync(new URL('../dist/for-brands.html', import.meta.url), 'utf8');
  assert.match(page, /This page sends nothing/);
  assert.match(page, /Catalogue use and social use are separate permissions/);
  assert.match(page, /remove it on request/);
  assert.match(page, /never generates a bottle/);
  assert.match(page, /src="brand-form\.mjs"/);
  const form = readFileSync(new URL('../dist/brand-form.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(form, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/,
    'the brand form must not transmit anything');
  const fields = brandPermissionFieldsHtml();
  for (const wording of Object.values(brandPermissions)) {
    assert.ok(fields.includes(wording.replace(/&/g, '&amp;')), 'grant wording is not retyped');
  }
  assert.match(fields, /name="socialIdentification"[^]*\(optional\)/);
  const result = brandResultHtml(buildBrandPacket(good()));
  assert.match(result, /nothing has been sent/);
  assert.match(result, /data-brand-download/);
});

test('asset and credit links must be plain public addresses', () => {
  const good = {
    house: 'Example', contactName: 'A Person', contactEmail: 'a@example.com',
    fragranceName: 'Example One', concentration: 'Eau de Parfum',
    assetUrl: 'https://example.com/press/one.jpg', credit: 'Example',
    creditUrl: 'https://example.com/one',
    authority: true, exactVariant: true, realAsset: true,
    catalogueIdentification: true, removal: true,
  };
  assert.equal(validateBrandSubmission(good).ok, true);
  for (const bad of [
    'https://169.254.169.254/latest/meta-data/', 'https://localhost/admin',
    'https://10.0.0.5/asset.jpg', 'https://[::1]/asset.jpg',
    'https://press.internal/asset.jpg',
  ]) {
    assert.equal(validateBrandSubmission({ ...good, assetUrl: bad }).ok, false, bad);
    assert.equal(validateBrandSubmission({ ...good, creditUrl: bad }).ok, false, bad);
  }
  assert.equal(validateBrandSubmission(
    { ...good, contactEmail: `${'a'.repeat(300)}@example.com` }).ok, false);
  const bidi = validateBrandSubmission({ ...good, house: 'Exa\u202emple' });
  assert.equal(bidi.value.house, 'Example', 'bidi controls never reach the packet');
});

test('private hosts cannot hide behind mapped IPv6 or localhost spellings', () => {
  for (const assetUrl of [
    'https://[::ffff:127.0.0.1]/x.jpg',
    'https://[::ffff:7f00:1]/x.jpg',
    'https://[::ffff:a00:1]/x.jpg',
    'https://sub.localhost/x.jpg',
    'https://localhost./x.jpg',
    'https://[64:ff9b::a00:1]/x.jpg',
  ]) {
    const check = validateBrandSubmission(good({ assetUrl }));
    assert.equal(check.ok, false, assetUrl);
    assert.ok(check.errors.some(e => e.field === 'assetUrl'), assetUrl);
  }
  // A public mapped address is still a plain https address.
  assert.equal(validateBrandSubmission(good({ assetUrl: 'https://[::ffff:808:808]/x.jpg' })).ok, true);
});

test('the submit-brand page warns the issue is public and asks for no private contact details', () => {
  const page = readFileSync(new URL('../dist/submit-brand.html', import.meta.url), 'utf8');
  // The form pre-fills a GitHub issue. It used to ask for a name and
  // contact email and paste both into that public issue, with no
  // warning, no length limits and a status line that claimed a tab
  // had opened even when the browser blocked it.
  assert.match(page, /GitHub issues are public/);
  assert.doesNotMatch(page, /name="email"|name="name"|Contact email/);
  assert.match(page, /href="for-brands\.html"/);
  for (const field of page.matchAll(/<(?:input|textarea)\b[^>]*>/g)) {
    if (/type="(?:date|checkbox)"/.test(field[0])) continue;
    assert.match(field[0], /maxlength="\d+"/, `unbounded field: ${field[0]}`);
  }
  assert.match(page, /const opened = window\.open\(/);
  assert.match(page, /blocked the new tab/);
  assert.match(page, /photo-permission: no/);
  assert.match(page, /name="color-scheme" content="dark"/);
  assert.match(page, /property="og:image:alt"/);
});
