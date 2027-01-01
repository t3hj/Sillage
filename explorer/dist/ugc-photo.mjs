// User-submitted bottle photos, honestly: a wearer may offer a photo
// they took of their own bottle under an explicit CC BY 4.0 grant, and
// nothing they submit is ever published automatically. Every submission
// lands as "pending-moderation" and only a reviewer who has confirmed
// the exact bottle and concentration can approve it; approval still
// does not put it in the catalogue — an approved photo enters
// photos.json through the same reviewed ingest as every other source
// (see docs/ugc-bottle-photos.md).
//
// This module is pure: it validates a submission, builds the database
// record for it, and applies moderation transitions. Uploading bytes,
// stripping EXIF and talking to Supabase belong to the caller; the
// matching table, row level security and storage rules are in
// explorer/server/ugc-photos.sql, and the constraints there mirror the
// checks here so a hand-crafted request cannot skip them.

export const UGC_LICENCE = 'CC BY 4.0';
export const UGC_LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';

// The exact wording the submission form must show next to each
// checkbox. The grant is only meaningful if the submitter saw what
// they were agreeing to, so the copy lives with the validation rather
// than being retyped (and quietly weakened) in the interface.
export const ugcAttestations = Object.freeze({
  ownPhoto:
    'This is my own photograph of a bottle I own or have in front of me. '
    + 'I did not copy it from a shop, brand, review site or anyone else.',
  notAiGenerated:
    'This is a real photograph. It is not AI-generated, AI-edited to '
    + 'change the bottle, or a render.',
  ccByGrant:
    `I licence this photograph under ${UGC_LICENCE} (${UGC_LICENCE_URL}). `
    + 'Sillage may publish, crop and resize it with the credit name '
    + 'below, and anyone else may reuse it on the same terms. I '
    + 'understand the licence cannot be revoked for copies already '
    + 'shared, though Sillage will remove it from the catalogue on '
    + 'request.',
});

// Same limits the reviewed photo ingest enforces on downloaded bytes
// (scripts/photo-feed/match-photos.mjs), so an approved submission is
// never rejected later for size or shape alone.
export const MAX_UGC_IMAGE_BYTES = 15_000_000;
export const MIN_UGC_LONG_SIDE = 360;
export const MIN_UGC_SHORT_SIDE = 230;
export const MAX_UGC_SIDE = 12_000;
export const MIN_UGC_ASPECT = 0.4; // width / height
export const MAX_UGC_ASPECT = 2.5;
export const MAX_UGC_CREDIT_LENGTH = 80;
export const MAX_UGC_NOTE_LENGTH = 280;

export const ugcImageTypes = Object.freeze({
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
});

export const UGC_PENDING = 'pending-moderation';
export const UGC_APPROVED = 'approved';
export const UGC_REJECTED = 'rejected';
export const UGC_REMOVED = 'removed';
export const ugcStatuses = Object.freeze([
  UGC_PENDING, UGC_APPROVED, UGC_REJECTED, UGC_REMOVED,
]);

// Catalogue ids are lowercase slugs, as everywhere else in the explorer
// (the same pattern the community votes table enforces).
const scentIdPattern = /^[a-z0-9][a-z0-9-]{0,119}$/;
export const validUgcScentId = id => typeof id === 'string' && scentIdPattern.test(id);

const text = value => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');
const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Format may be given as "jpeg" or as a media type ("image/jpeg");
// both are normalised to the pair the record and photos.json carry.
function normaliseImageType(image) {
  const byFormat = text(image.format).toLowerCase().replace(/^\./, '');
  const byMediaType = text(image.mediaType || image.mimeType || image.type).toLowerCase();
  const formatFromMedia = Object.keys(ugcImageTypes)
    .find(format => ugcImageTypes[format] === byMediaType);
  const format = byFormat === 'jpg' ? 'jpeg' : byFormat;
  if (format && formatFromMedia && format !== formatFromMedia) return { conflict: true };
  const resolved = format || formatFromMedia || '';
  return { format: resolved, mediaType: ugcImageTypes[resolved] || '' };
}

// Validate one submission. Returns { ok, errors, value }: errors is a
// list of { field, code, message } naming every problem at once (a
// form can show them together), and value is the normalised submission
// when ok. Options: catalogueIds (array or Set of known catalogue ids)
// additionally checks the scent exists, when the caller has the
// catalogue to hand.
export function validateUgcPhotoSubmission(input, options = {}) {
  const errors = [];
  const fail = (field, code, message) => errors.push({ field, code, message });
  if (!isRecord(input)) {
    fail('submission', 'not-an-object', 'A submission must be an object.');
    return { ok: false, errors, value: null };
  }

  const catalogueId = text(input.catalogueId || input.scentId);
  if (!catalogueId) {
    fail('catalogueId', 'required', 'Choose the catalogue scent this bottle is.');
  } else if (!validUgcScentId(catalogueId)) {
    fail('catalogueId', 'invalid', 'That catalogue id is not a scent id Sillage recognises.');
  } else if (options.catalogueIds) {
    const known = options.catalogueIds instanceof Set
      ? options.catalogueIds : new Set(options.catalogueIds);
    if (!known.has(catalogueId)) {
      fail('catalogueId', 'unknown-scent', 'That scent is not in the catalogue.');
    }
  }

  // The three attestations are the legal basis for using the photo, so
  // each must be an explicit true from its own checkbox — a missing,
  // false or merely truthy value is a refusal, not a default.
  if (input.ownPhoto !== true) {
    fail('ownPhoto', 'attestation-required',
      'Confirm this is your own photograph of your own bottle. '
      + 'Photos copied from shops, brands or other people cannot be accepted.');
  }
  if (input.notAiGenerated !== true) {
    fail('notAiGenerated', 'attestation-required',
      'Confirm this is a real photograph, not AI-generated or a render. '
      + 'Generated bottle images are never published as product photos.');
  }
  if (input.ccByGrant !== true) {
    fail('ccByGrant', 'licence-grant-required',
      `Tick the ${UGC_LICENCE} licence grant so Sillage is entitled to publish the photo with your credit.`);
  }
  if (input.licence !== undefined && text(input.licence) !== UGC_LICENCE) {
    fail('licence', 'unsupported-licence',
      `Submissions are accepted under ${UGC_LICENCE} only.`);
  }

  const creditName = text(input.creditName);
  if (!creditName) {
    fail('creditName', 'required',
      'Give the credit name to publish with the photo (a handle is fine).');
  } else if (creditName.length > MAX_UGC_CREDIT_LENGTH) {
    fail('creditName', 'too-long',
      `Keep the credit name to ${MAX_UGC_CREDIT_LENGTH} characters or fewer.`);
  } else if (/[<>]/.test(creditName) || /https?:\/\//i.test(creditName)
    || /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(creditName)) {
    // A credit line is a name, not markup, a link or an email address:
    // publishing someone's email next to their photo helps nobody.
    fail('creditName', 'invalid',
      'Use a name or handle for the credit, not a link or email address.');
  }

  const note = text(input.note);
  if (note.length > MAX_UGC_NOTE_LENGTH) {
    fail('note', 'too-long', `Keep the note to ${MAX_UGC_NOTE_LENGTH} characters or fewer.`);
  }

  const image = isRecord(input.image) ? input.image : {};
  const { format, mediaType, conflict } = normaliseImageType(image);
  if (conflict) {
    fail('image', 'type-mismatch', 'The image format and media type disagree.');
  } else if (!format || !ugcImageTypes[format]) {
    fail('image', 'unsupported-type', 'Submit a JPEG, PNG or WebP photo.');
  }

  const sizeBytes = image.sizeBytes ?? image.byteSize ?? image.size;
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) {
    fail('image.sizeBytes', 'required', 'The photo size could not be read.');
  } else if (sizeBytes > MAX_UGC_IMAGE_BYTES) {
    fail('image.sizeBytes', 'too-large',
      `Photos are limited to ${Math.round(MAX_UGC_IMAGE_BYTES / 1_000_000)} MB. `
      + 'Export a smaller copy and try again.');
  }

  // Dimensions are sanity-checked when the caller could read them (the
  // browser can, from the decoded image). When they are absent the
  // submission is still accepted, and the reviewer — and the ingest
  // byte checks after approval — are the backstop.
  let width = null;
  let height = null;
  const hasWidth = image.width !== undefined && image.width !== null;
  const hasHeight = image.height !== undefined && image.height !== null;
  if (hasWidth !== hasHeight) {
    fail('image.dimensions', 'incomplete', 'Photo dimensions must give both width and height.');
  } else if (hasWidth) {
    width = image.width;
    height = image.height;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      fail('image.dimensions', 'invalid', 'Photo dimensions must be whole pixels.');
      width = null;
      height = null;
    } else if (width > MAX_UGC_SIDE || height > MAX_UGC_SIDE) {
      fail('image.dimensions', 'too-large',
        `Photos are limited to ${MAX_UGC_SIDE} pixels on a side.`);
    } else if (Math.max(width, height) < MIN_UGC_LONG_SIDE
      || Math.min(width, height) < MIN_UGC_SHORT_SIDE) {
      fail('image.dimensions', 'too-small',
        `The photo is too small to publish: at least ${MIN_UGC_LONG_SIDE}px on the long side `
        + `and ${MIN_UGC_SHORT_SIDE}px on the short side.`);
    } else {
      const aspect = width / height;
      if (aspect < MIN_UGC_ASPECT || aspect > MAX_UGC_ASPECT) {
        fail('image.dimensions', 'aspect',
          'That shape is not a bottle shot. Crop to the single bottle and try again.');
      }
    }
  }

  if (errors.length) return { ok: false, errors, value: null };
  return {
    ok: true,
    errors,
    value: {
      catalogueId,
      creditName,
      note,
      ownPhoto: true,
      notAiGenerated: true,
      ccByGrant: true,
      licence: UGC_LICENCE,
      licenceUrl: UGC_LICENCE_URL,
      image: { format, mediaType, sizeBytes, width, height },
    },
  };
}

// Build the database record for a valid submission, in the column
// shape of explorer/server/ugc-photos.sql. The status is always
// pending-moderation: a status smuggled into the input is ignored, so
// there is no client path that publishes. Throws (with an `errors`
// list attached) rather than returning a record for an invalid
// submission, so an unchecked call cannot insert anything.
export function buildSubmissionRecord(input, options = {}) {
  const { ok, errors, value } = validateUgcPhotoSubmission(input, options);
  if (!ok) {
    const error = new Error(
      `Invalid bottle photo submission: ${errors.map(entry => entry.message).join(' ')}`);
    error.errors = errors;
    throw error;
  }
  const record = {
    scent_id: value.catalogueId,
    credit_name: value.creditName,
    licence: value.licence,
    licence_url: value.licenceUrl,
    own_photo_attested: true,
    not_ai_generated_attested: true,
    cc_by_grant: true,
    image_format: value.image.format,
    byte_size: value.image.sizeBytes,
    width: value.image.width,
    height: value.image.height,
    submitter_note: value.note || null,
    status: UGC_PENDING,
    exact_variant_confirmed: false,
    reviewed_by: null,
    reviewed_at: null,
    moderation_reason: null,
  };
  // Identity and timestamps normally come from the database
  // (auth.uid() and now()); they are only carried when the caller
  // already has them, e.g. a reviewer tool working offline. They are
  // still shape-checked: a storage path is a path, not a traversal,
  // and a timestamp is a real date, not any string.
  const bounded = (value, max) => text(value) && text(value).length <= max ? text(value) : '';
  if (bounded(options.id, 120)) record.id = bounded(options.id, 120);
  if (bounded(options.submitterId, 120)) record.submitter_id = bounded(options.submitterId, 120);
  const storagePath = bounded(options.storagePath, 300);
  if (storagePath && !storagePath.startsWith('/') && !storagePath.split('/').includes('..')) {
    record.storage_path = storagePath;
  }
  const submittedAt = bounded(options.submittedAt, 40);
  if (submittedAt && Number.isFinite(Date.parse(submittedAt))) record.created_at = submittedAt;
  return record;
}

// One moderation step. Approve and reject are only possible from
// pending-moderation; remove takes an approved photo back down
// (takedown, wrong variant spotted later). Approving requires a named
// reviewer and their explicit confirmation that the photo shows the
// exact catalogue variant — brand, name and concentration — because a
// sibling concentration's bottle is the classic wrong-photo failure.
// Rejecting and removing require a reason, so the submitter and the
// next reviewer can see why. Returns { ok, errors, record } and never
// mutates the record it was given.
export function moderateUgcPhoto(record, action, options = {}) {
  const errors = [];
  const fail = (field, code, message) => errors.push({ field, code, message });
  if (!isRecord(record) || !ugcStatuses.includes(record.status)) {
    fail('record', 'invalid', 'That submission record has no recognised status.');
    return { ok: false, errors, record: null };
  }
  const reviewer = text(options.reviewer);
  const reason = text(options.reason);
  const at = text(options.at) || new Date().toISOString();
  if (!reviewer) fail('reviewer', 'required', 'A moderation decision needs a named reviewer.');

  const transitions = {
    approve: { from: [UGC_PENDING], to: UGC_APPROVED },
    reject: { from: [UGC_PENDING], to: UGC_REJECTED },
    remove: { from: [UGC_APPROVED], to: UGC_REMOVED },
  };
  const transition = transitions[action];
  if (!transition) {
    fail('action', 'unknown', 'Moderation action must be approve, reject or remove.');
  } else if (!transition.from.includes(record.status)) {
    fail('action', 'invalid-transition',
      `A ${record.status} submission cannot be ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'removed'}.`);
  }
  if (action === 'approve' && !(
    record.own_photo_attested === true && record.not_ai_generated_attested === true
    && record.cc_by_grant === true && record.licence === UGC_LICENCE
    && text(record.credit_name) && validUgcScentId(record.scent_id)
    && ugcImageTypes[record.image_format])) {
    fail('record', 'incomplete',
      'This record is missing its attestations, licence, credit or image format, so it cannot be approved.');
  }
  if (action === 'approve' && options.exactVariantConfirmed !== true) {
    fail('exactVariantConfirmed', 'confirmation-required',
      'Confirm the photo shows the exact catalogue variant — brand, name and concentration — before approving.');
  }
  if ((action === 'reject' || action === 'remove') && !reason) {
    fail('reason', 'required',
      action === 'reject'
        ? 'Give the rejection reason (wrong variant, box only, several bottles, not their photo…).'
        : 'Give the removal reason (takedown request, wrong variant…).');
  }
  if (errors.length) return { ok: false, errors, record: null };

  return {
    ok: true,
    errors,
    record: {
      ...record,
      status: transition.to,
      exact_variant_confirmed: action === 'approve'
        ? true : record.exact_variant_confirmed === true,
      reviewed_by: reviewer,
      reviewed_at: at,
      moderation_reason: action === 'approve' ? (reason || null) : reason,
    },
  };
}

// Publishable means approved after exact-variant confirmation with all
// three attestations on record — the state the reviewed ingest checks
// before a photo may enter photos.json.
export function isPublishableUgcPhoto(record) {
  if (!isRecord(record)) return false;
  const credit = text(record.credit_name);
  const dimensionsOk = (record.width == null && record.height == null)
    || (Number.isInteger(record.width) && Number.isInteger(record.height)
      && record.width > 0 && record.height > 0
      && record.width <= MAX_UGC_SIDE && record.height <= MAX_UGC_SIDE);
  return record.status === UGC_APPROVED
    && record.exact_variant_confirmed === true
    && record.own_photo_attested === true
    && record.not_ai_generated_attested === true
    && record.cc_by_grant === true
    && record.licence === UGC_LICENCE
    && record.licence_url === UGC_LICENCE_URL
    && credit.length > 0 && credit.length <= MAX_UGC_CREDIT_LENGTH
    && !/[<>]/.test(credit) && !/https?:\/\//i.test(credit)
    && validUgcScentId(record.scent_id)
    && Boolean(ugcImageTypes[record.image_format])
    && Number.isInteger(record.byte_size)
    && record.byte_size > 0 && record.byte_size <= MAX_UGC_IMAGE_BYTES
    && dimensionsOk
    && Boolean(text(record.reviewed_by))
    && Number.isFinite(Date.parse(record.reviewed_at));
}

export function ugcPhotoCredit(record) {
  if (!isRecord(record) || !text(record.credit_name)) return '';
  return `${text(record.credit_name)} (${UGC_LICENCE})`;
}

// The photos.json entry for an approved submission, in the provenance
// shape the other reviewed sources write (sourceType, licence,
// licenceUrl, credit, pinned checksum, matchConfidence "reviewed"), so
// the detail view renders the credit and licence link exactly as it
// does for Commons and Open Beauty Facts photos. The caller supplies
// where the EXIF-stripped published copy lives (url/path), its SHA-256
// and retrieval date after the ingest byte checks pass. Throws for
// anything not publishable: pending and rejected photos have no route
// into the catalogue.
export function buildPhotosJsonEntry(record, published = {}) {
  if (!isPublishableUgcPhoto(record)) {
    throw new Error(
      'Only an approved submission with exact-variant confirmation can enter photos.json.');
  }
  const https = value => {
    try {
      const parsed = new URL(text(value));
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password
        ? parsed.href : '';
    } catch { return ''; }
  };
  const url = https(published.url);
  const path = text(published.path);
  const sha256 = text(published.sha256).toLowerCase();
  const retrieved = text(published.retrieved);
  if (!url) throw new Error('The published photo URL must be a plain HTTPS address.');
  if (!/^(?!\/\/)[a-z0-9._~/-]+$/i.test(path) || path.split('/').includes('..')) {
    throw new Error('The published photo needs its same-site assets path.');
  }
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('The published photo needs its pinned SHA-256 checksum.');
  }
  const retrievedDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(retrieved);
  if (!retrievedDate || +retrievedDate[2] < 1 || +retrievedDate[2] > 12
    || +retrievedDate[3] < 1
    || +retrievedDate[3] > new Date(Date.UTC(+retrievedDate[1], +retrievedDate[2], 0)).getUTCDate()) {
    throw new Error('The published photo needs its retrieval date (YYYY-MM-DD).');
  }
  const source = published.source === undefined ? url : https(published.source);
  if (!source) throw new Error('The published photo source must be a plain HTTPS address.');
  const entry = {
    url,
    // The submission itself is the source page of record; there is no
    // external product page to link, unlike retailer and Commons rows.
    source,
    credit: text(record.credit_name),
    path,
    format: record.image_format,
    sha256,
    retrieved,
    sourceType: 'user-submitted',
    licence: UGC_LICENCE,
    licenceUrl: UGC_LICENCE_URL,
    matchConfidence: 'reviewed',
  };
  if (Number.isInteger(record.width) && Number.isInteger(record.height)) {
    entry.width = record.width;
    entry.height = record.height;
  }
  if (text(record.id)) entry.submissionId = text(record.id);
  return entry;
}
