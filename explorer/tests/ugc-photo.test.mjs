import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  UGC_LICENCE, UGC_LICENCE_URL, UGC_PENDING, UGC_APPROVED, UGC_REJECTED,
  UGC_REMOVED, MAX_UGC_IMAGE_BYTES, ugcAttestations, ugcStatuses,
  validUgcScentId, validateUgcPhotoSubmission, buildSubmissionRecord,
  moderateUgcPhoto, isPublishableUgcPhoto, ugcPhotoCredit,
  buildPhotosJsonEntry,
} from '../dist/ugc-photo.mjs';

const good = (over = {}) => ({
  catalogueId: 'afnan-9pm-edp',
  creditName: 'Sam',
  ownPhoto: true,
  notAiGenerated: true,
  ccByGrant: true,
  image: { mediaType: 'image/jpeg', sizeBytes: 2_400_000, width: 1200, height: 1500 },
  ...over,
});
const codes = result => result.errors.map(error => `${error.field}:${error.code}`);

test('a complete submission validates and normalises', () => {
  const result = validateUgcPhotoSubmission(good({ creditName: '  Sam   W. ' }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.value.catalogueId, 'afnan-9pm-edp');
  assert.equal(result.value.creditName, 'Sam W.');
  assert.equal(result.value.licence, UGC_LICENCE);
  assert.equal(result.value.licenceUrl, UGC_LICENCE_URL);
  assert.deepEqual(result.value.image, {
    format: 'jpeg', mediaType: 'image/jpeg',
    sizeBytes: 2_400_000, width: 1200, height: 1500,
  });
});

test('the catalogue id must be a scent id, and a known one when checked', () => {
  for (const catalogueId of ['', '  ', 'Afnan 9PM', 'afnan_9pm', '-afnan', 'a'.repeat(121), 42]) {
    const result = validateUgcPhotoSubmission(good({ catalogueId }));
    assert.equal(result.ok, false, String(catalogueId));
    assert.ok(codes(result).some(code => code.startsWith('catalogueId:')));
  }
  assert.equal(validUgcScentId('afnan-9pm-edp'), true);
  assert.equal(validUgcScentId('AFNAN'), false);
  const unknown = validateUgcPhotoSubmission(good(), { catalogueIds: ['someone-else'] });
  assert.deepEqual(codes(unknown), ['catalogueId:unknown-scent']);
  assert.equal(
    validateUgcPhotoSubmission(good(), { catalogueIds: new Set(['afnan-9pm-edp']) }).ok,
    true);
  // scentId is accepted as the same field, matching the database column.
  const alias = validateUgcPhotoSubmission(good({ catalogueId: undefined, scentId: 'afnan-9pm-edp' }));
  assert.equal(alias.ok, true);
});

test('each attestation must be an explicit true from its own checkbox', () => {
  for (const field of ['ownPhoto', 'notAiGenerated', 'ccByGrant']) {
    for (const value of [false, undefined, 'true', 1, 'yes']) {
      const result = validateUgcPhotoSubmission(good({ [field]: value }));
      assert.equal(result.ok, false, `${field}=${String(value)}`);
      assert.ok(codes(result).some(code => code.startsWith(`${field}:`)), field);
    }
  }
  // The AI refusal says why, in words a submitter can act on.
  const ai = validateUgcPhotoSubmission(good({ notAiGenerated: false }));
  assert.match(ai.errors[0].message, /not AI-generated/);
  const copied = validateUgcPhotoSubmission(good({ ownPhoto: false }));
  assert.match(copied.errors[0].message, /your own photograph/);
  const grant = validateUgcPhotoSubmission(good({ ccByGrant: false }));
  assert.match(grant.errors[0].message, /CC BY 4\.0/);
});

test('the attestation wording names the grant and its limits', () => {
  assert.match(ugcAttestations.ownPhoto, /my own photograph/);
  assert.match(ugcAttestations.notAiGenerated, /not AI-generated/);
  assert.match(ugcAttestations.ccByGrant, /CC BY 4\.0/);
  assert.match(ugcAttestations.ccByGrant, /cannot be revoked/);
  assert.match(ugcAttestations.ccByGrant, /remove it from the catalogue on request/);
});

test('only the CC BY 4.0 grant is accepted', () => {
  assert.equal(validateUgcPhotoSubmission(good({ licence: 'CC BY 4.0' })).ok, true);
  for (const licence of ['CC BY-NC 4.0', 'CC0', 'all rights reserved', '']) {
    const result = validateUgcPhotoSubmission(good({ licence }));
    assert.deepEqual(codes(result), ['licence:unsupported-licence'], licence);
  }
});

test('the credit name is a publishable name or handle, nothing else', () => {
  assert.equal(validateUgcPhotoSubmission(good({ creditName: '@sillage.wardrobe' })).ok, true);
  for (const [creditName, code] of [
    ['', 'creditName:required'],
    ['   ', 'creditName:required'],
    ['x'.repeat(81), 'creditName:too-long'],
    ['<b>Sam</b>', 'creditName:invalid'],
    ['Sam https://example.com', 'creditName:invalid'],
    ['sam@example.com', 'creditName:invalid'],
  ]) {
    assert.deepEqual(codes(validateUgcPhotoSubmission(good({ creditName }))), [code], creditName);
  }
  assert.equal(validateUgcPhotoSubmission(good({ creditName: 'x'.repeat(80) })).ok, true);
});

test('the optional note is capped', () => {
  assert.equal(validateUgcPhotoSubmission(good({ note: '100ml, bought 2025' })).ok, true);
  assert.deepEqual(
    codes(validateUgcPhotoSubmission(good({ note: 'x'.repeat(281) }))),
    ['note:too-long']);
});

test('image type must be JPEG, PNG or WebP, however it is spelled', () => {
  for (const image of [
    { format: 'jpeg' }, { format: 'jpg' }, { format: '.PNG' },
    { mediaType: 'image/webp' }, { mimeType: 'image/png' },
    { format: 'webp', mediaType: 'image/webp' },
  ]) {
    const result = validateUgcPhotoSubmission(
      good({ image: { sizeBytes: 1000, ...image } }));
    assert.equal(result.ok, true, JSON.stringify(image));
  }
  for (const image of [
    { format: 'gif' }, { mediaType: 'image/gif' }, { mediaType: 'image/heic' },
    { format: 'svg' }, {},
  ]) {
    const result = validateUgcPhotoSubmission(
      good({ image: { sizeBytes: 1000, ...image } }));
    assert.deepEqual(codes(result), ['image:unsupported-type'], JSON.stringify(image));
  }
  const conflict = validateUgcPhotoSubmission(good({
    image: { format: 'png', mediaType: 'image/jpeg', sizeBytes: 1000 },
  }));
  assert.deepEqual(codes(conflict), ['image:type-mismatch']);
});

test('image size must be readable and inside the ingest cap', () => {
  const sized = sizeBytes => validateUgcPhotoSubmission(
    good({ image: { format: 'jpeg', sizeBytes } }));
  assert.equal(sized(MAX_UGC_IMAGE_BYTES).ok, true);
  assert.deepEqual(codes(sized(MAX_UGC_IMAGE_BYTES + 1)), ['image.sizeBytes:too-large']);
  for (const sizeBytes of [0, -1, 1.5, 'big', undefined]) {
    assert.deepEqual(codes(sized(sizeBytes)), ['image.sizeBytes:required'], String(sizeBytes));
  }
});

test('dimensions are sanity-checked when provided, optional when not', () => {
  const sized = (width, height) => validateUgcPhotoSubmission(
    good({ image: { format: 'jpeg', sizeBytes: 1000, width, height } }));
  assert.equal(validateUgcPhotoSubmission(
    good({ image: { format: 'jpeg', sizeBytes: 1000 } })).ok, true,
    'no dimensions yet is the reviewer and ingest backstop, not a refusal');
  assert.equal(sized(360, 230).ok, true, 'exactly the ingest minimum passes');
  assert.equal(sized(230, 360).ok, true, 'portrait bottles pass');
  assert.deepEqual(codes(sized(359, 300)), ['image.dimensions:too-small']);
  assert.deepEqual(codes(sized(800, 229)), ['image.dimensions:too-small']);
  assert.deepEqual(codes(sized(4000, 1000)), ['image.dimensions:aspect'],
    'a wide shelf shot is not a bottle shot');
  assert.deepEqual(codes(sized(500, 2000)), ['image.dimensions:aspect']);
  assert.deepEqual(codes(sized(12001, 12001)), ['image.dimensions:too-large']);
  assert.deepEqual(codes(sized(800.5, 1000)), ['image.dimensions:invalid']);
  assert.deepEqual(codes(sized(0, 1000)), ['image.dimensions:invalid']);
  assert.deepEqual(
    codes(validateUgcPhotoSubmission(
      good({ image: { format: 'jpeg', sizeBytes: 1000, width: 800 } }))),
    ['image.dimensions:incomplete']);
});

test('every problem is reported at once, and junk input is refused', () => {
  const result = validateUgcPhotoSubmission({ catalogueId: 'Nope!' });
  assert.equal(result.ok, false);
  assert.equal(result.value, null);
  const fields = new Set(result.errors.map(error => error.field));
  for (const field of ['catalogueId', 'ownPhoto', 'notAiGenerated', 'ccByGrant', 'creditName']) {
    assert.ok(fields.has(field), field);
  }
  for (const junk of [null, undefined, 'photo', 42, []]) {
    assert.equal(validateUgcPhotoSubmission(junk).ok, false);
  }
});

test('a submission record is always pending, whatever the input claimed', () => {
  const record = buildSubmissionRecord(good({
    status: 'approved', exactVariantConfirmed: true, reviewedBy: 'me',
  }));
  assert.equal(record.status, UGC_PENDING);
  assert.equal(record.exact_variant_confirmed, false);
  assert.equal(record.reviewed_by, null);
  assert.equal(record.reviewed_at, null);
  assert.equal(record.moderation_reason, null);
  assert.equal(record.scent_id, 'afnan-9pm-edp');
  assert.equal(record.credit_name, 'Sam');
  assert.equal(record.licence, UGC_LICENCE);
  assert.equal(record.licence_url, UGC_LICENCE_URL);
  assert.equal(record.own_photo_attested, true);
  assert.equal(record.not_ai_generated_attested, true);
  assert.equal(record.cc_by_grant, true);
  assert.equal(record.image_format, 'jpeg');
  assert.equal(record.byte_size, 2_400_000);
  assert.equal(record.width, 1200);
  assert.equal(record.height, 1500);
  assert.equal(record.submitter_note, null);
  assert.equal('id' in record, false, 'the database assigns the id');
  assert.equal('submitter_id' in record, false, 'the database assigns the submitter');
});

test('building a record for an invalid submission throws with the errors', () => {
  assert.throws(
    () => buildSubmissionRecord(good({ ccByGrant: false })),
    error => Array.isArray(error.errors)
      && error.errors[0].field === 'ccByGrant'
      && /CC BY 4\.0/.test(error.message));
});

test('approving needs a reviewer and exact-variant confirmation', () => {
  const record = buildSubmissionRecord(good());
  const noReviewer = moderateUgcPhoto(record, 'approve', { exactVariantConfirmed: true });
  assert.deepEqual(codes(noReviewer), ['reviewer:required']);
  const noConfirm = moderateUgcPhoto(record, 'approve', { reviewer: 'tehj' });
  assert.deepEqual(codes(noConfirm), ['exactVariantConfirmed:confirmation-required']);
  assert.match(noConfirm.errors[0].message, /exact catalogue variant/);
  const approved = moderateUgcPhoto(record, 'approve', {
    reviewer: 'tehj', exactVariantConfirmed: true, at: '2026-12-28T20:00:00Z',
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.record.status, UGC_APPROVED);
  assert.equal(approved.record.exact_variant_confirmed, true);
  assert.equal(approved.record.reviewed_by, 'tehj');
  assert.equal(approved.record.reviewed_at, '2026-12-28T20:00:00Z');
  assert.equal(record.status, UGC_PENDING, 'the original record is not mutated');
});

test('rejecting needs a reviewer and a reason', () => {
  const record = buildSubmissionRecord(good());
  assert.deepEqual(
    codes(moderateUgcPhoto(record, 'reject', { reviewer: 'tehj' })),
    ['reason:required']);
  const rejected = moderateUgcPhoto(record, 'reject', {
    reviewer: 'tehj', reason: 'Box only, no bottle visible',
  });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.record.status, UGC_REJECTED);
  assert.equal(rejected.record.moderation_reason, 'Box only, no bottle visible');
  assert.equal(rejected.record.exact_variant_confirmed, false);
});

test('approve and reject only happen from pending; removal only from approved', () => {
  const pending = buildSubmissionRecord(good());
  const approved = moderateUgcPhoto(pending, 'approve', {
    reviewer: 'tehj', exactVariantConfirmed: true,
  }).record;
  const rejected = moderateUgcPhoto(pending, 'reject', {
    reviewer: 'tehj', reason: 'Several bottles in frame',
  }).record;
  for (const record of [approved, rejected]) {
    for (const action of ['approve', 'reject']) {
      const result = moderateUgcPhoto(record, action, {
        reviewer: 'tehj', exactVariantConfirmed: true, reason: 'again',
      });
      assert.equal(result.ok, false, `${record.status} ${action}`);
      assert.ok(codes(result).includes('action:invalid-transition'));
    }
  }
  assert.equal(
    moderateUgcPhoto(pending, 'remove', { reviewer: 'tehj', reason: 'takedown' }).ok,
    false, 'a pending photo is rejected, not removed');
  assert.deepEqual(
    codes(moderateUgcPhoto(approved, 'remove', { reviewer: 'tehj' })),
    ['reason:required']);
  const removed = moderateUgcPhoto(approved, 'remove', {
    reviewer: 'tehj', reason: 'Submitter asked for takedown',
  });
  assert.equal(removed.ok, true);
  assert.equal(removed.record.status, UGC_REMOVED);
  assert.equal(
    moderateUgcPhoto(removed.record, 'approve', {
      reviewer: 'tehj', exactVariantConfirmed: true,
    }).ok,
    false, 'a removed photo cannot come back without a fresh submission');
  assert.equal(moderateUgcPhoto(pending, 'publish', { reviewer: 'tehj' }).ok, false);
  assert.equal(moderateUgcPhoto(null, 'approve', { reviewer: 'tehj' }).ok, false);
  assert.equal(
    moderateUgcPhoto({ status: 'live' }, 'approve', { reviewer: 'tehj' }).ok, false);
  assert.deepEqual([...ugcStatuses],
    ['pending-moderation', 'approved', 'rejected', 'removed']);
});

test('only an approved, confirmed, attested record is publishable', () => {
  const pending = buildSubmissionRecord(good());
  assert.equal(isPublishableUgcPhoto(pending), false);
  const approved = moderateUgcPhoto(pending, 'approve', {
    reviewer: 'tehj', exactVariantConfirmed: true,
  }).record;
  assert.equal(isPublishableUgcPhoto(approved), true);
  for (const broken of [
    { exact_variant_confirmed: false },
    { own_photo_attested: false },
    { not_ai_generated_attested: false },
    { cc_by_grant: false },
    { licence: 'CC BY-NC 4.0' },
    { credit_name: ' ' },
    { scent_id: 'Not A Slug' },
    { status: UGC_REMOVED },
  ]) {
    assert.equal(isPublishableUgcPhoto({ ...approved, ...broken }), false,
      JSON.stringify(broken));
  }
  assert.equal(ugcPhotoCredit(approved), 'Sam (CC BY 4.0)');
  assert.equal(ugcPhotoCredit(null), '');
});

test('an approved photo becomes a photos.json entry with full provenance', () => {
  const pending = buildSubmissionRecord(good(), { id: 'sub-123' });
  const approved = moderateUgcPhoto(pending, 'approve', {
    reviewer: 'tehj', exactVariantConfirmed: true,
  }).record;
  const entry = buildPhotosJsonEntry(approved, {
    url: 'https://example.supabase.co/storage/v1/object/public/bottles/afnan-9pm-edp.jpg',
    path: 'assets/bottles/afnan-9pm-edp.jpg',
    sha256: 'A'.repeat(64),
    retrieved: '2026-12-28',
  });
  assert.equal(entry.credit, 'Sam');
  assert.equal(entry.sourceType, 'user-submitted');
  assert.equal(entry.licence, UGC_LICENCE);
  assert.equal(entry.licenceUrl, UGC_LICENCE_URL);
  assert.equal(entry.matchConfidence, 'reviewed');
  assert.equal(entry.format, 'jpeg');
  assert.equal(entry.width, 1200);
  assert.equal(entry.height, 1500);
  assert.equal(entry.sha256, 'a'.repeat(64));
  assert.equal(entry.submissionId, 'sub-123');
  assert.equal(entry.source, entry.url);
});

test('pending and rejected photos have no route into photos.json', () => {
  const published = {
    url: 'https://example.com/bottle.jpg',
    path: 'assets/bottles/x.jpg',
    sha256: 'b'.repeat(64),
    retrieved: '2026-12-28',
  };
  const pending = buildSubmissionRecord(good());
  assert.throws(() => buildPhotosJsonEntry(pending, published), /approved/);
  const rejected = moderateUgcPhoto(pending, 'reject', {
    reviewer: 'tehj', reason: 'Wrong concentration on the label',
  }).record;
  assert.throws(() => buildPhotosJsonEntry(rejected, published), /approved/);
  const approved = moderateUgcPhoto(pending, 'approve', {
    reviewer: 'tehj', exactVariantConfirmed: true,
  }).record;
  assert.throws(
    () => buildPhotosJsonEntry(approved, { ...published, url: 'http://example.com/x.jpg' }),
    /HTTPS/);
  assert.throws(
    () => buildPhotosJsonEntry(approved, { ...published, sha256: 'not-a-checksum' }),
    /SHA-256/);
  assert.throws(
    () => buildPhotosJsonEntry(approved, { ...published, retrieved: '28 Dec 2026' }),
    /retrieval date/);
  assert.throws(
    () => buildPhotosJsonEntry(approved, { ...published, path: '' }),
    /assets path/);
});

test('the schema keeps pending rows private and moderation service-side', () => {
  const sql = readFileSync(
    new URL('../server/ugc-photos.sql', import.meta.url), 'utf8');
  assert.match(sql, /alter table public\.ugc_bottle_photos enable row level security/);
  assert.match(sql, /revoke all on table public\.ugc_bottle_photos from anon, authenticated/);
  assert.match(sql, /grant select, insert, delete on table public\.ugc_bottle_photos/);
  assert.doesNotMatch(sql, /grant[^;]*update[^;]*ugc_bottle_photos/,
    'no client role may update a submission');
  assert.doesNotMatch(sql, /create policy[^;]*for update/,
    'moderation has no client policy; it is service-role only');
  assert.match(sql, /status = 'pending-moderation'/);
  assert.match(sql, /submitter_id = auth\.uid\(\)/);
  // Approved public read goes through the safe-columns view only.
  assert.match(sql, /create or replace view public\.ugc_bottle_photos_approved/);
  assert.match(sql, /grant select on table public\.ugc_bottle_photos_approved\s+to anon, authenticated/);
  const view = sql.slice(sql.indexOf('create or replace view'));
  assert.doesNotMatch(view.slice(0, view.indexOf(';')), /submitter_id|storage_path|submitter_note/,
    'the public view never exposes the submitter or the original upload');
  // The legal basis and image bounds are constraints, not form hints.
  for (const constraint of [
    /check \(own_photo_attested\)/,
    /check \(not_ai_generated_attested\)/,
    /check \(cc_by_grant\)/,
    /licence = 'CC BY 4\.0'/,
    /image_format in \('jpeg', 'png', 'webp'\)/,
    /byte_size > 0 and byte_size <= 15000000/,
    /greatest\(width, height\) >= 360/,
    /least\(width, height\) >= 230/,
  ]) {
    assert.match(sql, constraint);
  }
  // Originals sit in a private bucket inside the owner's folder.
  assert.match(sql, /'ugc-bottle-photos',\s+'ugc-bottle-photos',\s+false,/);
  assert.match(sql, /storage\.foldername\(name\)/);
});

test('publishable means a complete reviewed record, not just the flags', () => {
  const pending = buildSubmissionRecord(good());
  const approved = moderateUgcPhoto(pending, 'approve', {
    reviewer: 'tehj', exactVariantConfirmed: true,
  }).record;
  for (const broken of [
    { image_format: 'gif' }, { licence_url: 'https://example.com/' },
    { byte_size: 0 }, { byte_size: 99_000_000 },
    { width: -5 }, { height: 0 }, { reviewed_by: '' },
    { reviewed_at: 'not-a-date' }, { credit_name: 'https://spam.example' },
  ]) {
    assert.equal(isPublishableUgcPhoto({ ...approved, ...broken }), false,
      JSON.stringify(broken));
  }
  // Approving an incomplete record is refused, not waved through.
  const incomplete = { ...pending, cc_by_grant: false };
  assert.equal(moderateUgcPhoto(incomplete, 'approve', {
    reviewer: 'tehj', exactVariantConfirmed: true,
  }).ok, false);
  const published = {
    url: 'https://example.com/bottle.jpg', path: 'assets/bottles/x.jpg',
    sha256: 'b'.repeat(64), retrieved: '2026-12-28',
  };
  for (const bad of [
    { url: 'https://user:pass@example.com/x.jpg' },
    { path: '../../etc/passwd' }, { path: 'https://evil.example/x.jpg' },
    { retrieved: '2026-99-99' }, { retrieved: '2026-02-31' },
    { source: 'javascript:alert(1)' },
  ]) {
    assert.throws(() => buildPhotosJsonEntry(approved, { ...published, ...bad }),
      undefined, JSON.stringify(bad));
  }
});
