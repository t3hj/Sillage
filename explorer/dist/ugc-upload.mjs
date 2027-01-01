// Offering your own bottle photo, from the scent profile. The rules
// live in ugc-photo.mjs and docs/ugc-bottle-photos.md: three explicit
// attestations, a CC BY 4.0 grant, and nothing published automatically
// — every submission lands as pending-moderation for a person to check
// against the exact variant. This module is the caller the pure module
// left room for: it probes whether the backend table exists yet (until
// explorer/server/ugc-photos.sql is applied, the section stays hidden
// rather than collecting photos it cannot store), re-encodes the photo
// on this device so EXIF location data never leaves it, uploads to the
// private bucket, and inserts the pending record. Loaded on first
// profile view, like votes, so it stays off the first paint.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './backend.mjs';
import { readSession } from './votes.mjs';
import {
  ugcAttestations,
  ugcImageTypes,
  validateUgcPhotoSubmission,
  buildSubmissionRecord,
  UGC_PENDING,
  UGC_REJECTED,
} from './ugc-photo.mjs';

export const ugcTable = 'ugc_bottle_photos';
export const ugcApprovedView = 'ugc_bottle_photos_approved';
export const ugcBucket = 'ugc-bottle-photos';
const extensionFor = { jpeg: 'jpg', png: 'png', webp: 'webp' };

// A missing table or bucket is the expected state until the schema is
// applied by hand, so it reads as "not available yet", never as an
// error the wearer caused. PostgREST reports it as 404/PGRST205 and
// storage as 404; a plain 400 naming the relation is the same thing.
const missingBackend = async response => {
  if (response.status === 404) return true;
  if (response.status !== 400) return false;
  const data = await response.clone?.().json().catch(() => null);
  return /PGRST205|42P01|does not exist|schema cache/i
    .test(`${data?.code || ''} ${data?.message || ''}`);
};

export function createUgcClient({
  fetchImpl = globalThis.fetch,
  storage = globalThis.localStorage,
  baseUrl = SUPABASE_URL,
  anonKey = SUPABASE_ANON_KEY,
  uuid = () => globalThis.crypto.randomUUID(),
} = {}) {
  const headers = session => ({
    apikey: anonKey,
    Authorization: `Bearer ${session?.token || anonKey}`,
  });
  const timeout = () => globalThis.AbortSignal?.timeout?.(15000);

  // Is there anywhere for a submission to go, and where does this
  // wearer stand with this scent? Signed out, the public approved view
  // answers the first question without an account; signed in, their
  // own rows answer both. Anything short of a clear yes hides the
  // section: an unmoderated or unstoreable queue helps nobody.
  async function probe(scentId) {
    const session = readSession(storage);
    try {
      if (!session) {
        const response = await fetchImpl(
          `${baseUrl}/rest/v1/${ugcApprovedView}?select=id&limit=1`,
          { headers: headers(null), signal: timeout() });
        if (!response.ok) return { state: 'unavailable', signedIn: false };
        return { state: 'signed-out', signedIn: false };
      }
      const query = `select=status,moderation_reason,created_at`
        + `&scent_id=eq.${encodeURIComponent(scentId)}`
        + '&order=created_at.desc&limit=5';
      const response = await fetchImpl(`${baseUrl}/rest/v1/${ugcTable}?${query}`,
        { headers: headers(session), signal: timeout() });
      if (await missingBackend(response)) return { state: 'unavailable', signedIn: true };
      if (response.status === 401 || response.status === 403) {
        return { state: 'signed-out', signedIn: false };
      }
      if (!response.ok) return { state: 'unavailable', signedIn: true };
      const rows = await response.json().catch(() => []);
      const mine = Array.isArray(rows) ? rows : [];
      if (mine.some(row => row.status === UGC_PENDING)) {
        return { state: 'pending', signedIn: true };
      }
      const rejected = mine.find(row => row.status === UGC_REJECTED);
      return {
        state: 'ready',
        signedIn: true,
        lastRejection: rejected?.moderation_reason || '',
      };
    } catch {
      return { state: 'unavailable', signedIn: Boolean(session) };
    }
  }

  // Upload the prepared (already EXIF-stripped) bytes to the private
  // bucket under the wearer's own folder, then insert the record the
  // pure module builds — status forced to pending-moderation there, by
  // the insert policy, and by a database trigger, so this code has no
  // way to publish anything even if it tried.
  async function submit(input, prepared, { catalogueIds } = {}) {
    const session = readSession(storage);
    if (!session?.owner) return { ok: false, reason: 'signed-out' };
    // The blob is the truth, not the numbers beside it: a prepared
    // object whose sizeBytes understated the blob once uploaded far
    // past the size limit while the record described 10 bytes.
    if (!prepared?.blob || !Number.isInteger(prepared.blob.size)
      || typeof prepared.blob.type !== 'string') {
      return { ok: false, reason: 'invalid', errors: [{ field: 'image', code: 'required', message: 'The photo could not be prepared.' }] };
    }
    const truthful = { ...prepared, sizeBytes: prepared.blob.size, mediaType: prepared.blob.type };
    const check = validateUgcPhotoSubmission(
      { ...input, image: truthful }, { catalogueIds });
    if (!check.ok) return { ok: false, reason: 'invalid', errors: check.errors };
    const fileId = uuid();
    if (!/^[A-Za-z0-9-]{1,64}$/.test(fileId)) return { ok: false, reason: 'unavailable' };
    // Owner and file id are path segments, never path syntax.
    const path = `${encodeURIComponent(session.owner)}/${fileId}.${extensionFor[truthful.format]}`;
    let upload;
    try {
      upload = await fetchImpl(
        `${baseUrl}/storage/v1/object/${ugcBucket}/${path}`,
        {
          method: 'POST',
          headers: {
            ...headers(session),
            'Content-Type': truthful.mediaType,
            'x-upsert': 'false',
          },
          body: truthful.blob,
          signal: timeout(),
        });
    } catch {
      return { ok: false, reason: 'offline' };
    }
    if (await missingBackend(upload)) return { ok: false, reason: 'unavailable' };
    if (upload.status === 401 || upload.status === 403) {
      return { ok: false, reason: 'signed-out' };
    }
    if (upload.status === 413) return { ok: false, reason: 'too-large' };
    if (!upload.ok) return { ok: false, reason: 'unavailable' };

    const record = buildSubmissionRecord(
      { ...input, image: truthful }, { catalogueIds, storagePath: path });
    // If the record insert fails, the bytes are already in private
    // storage. Remove them before reporting failure, so "nothing was
    // uploaded" is true; if removal also fails, say so plainly.
    const abandon = async reason => {
      try {
        const removed = await fetchImpl(
          `${baseUrl}/storage/v1/object/${ugcBucket}/${path}`,
          { method: 'DELETE', headers: headers(session), signal: timeout() });
        if (removed.ok || removed.status === 404) return { ok: false, reason };
      } catch { /* fall through to the honest report */ }
      return { ok: false, reason: 'uploaded-unrecorded', uploaded: true, storagePath: path };
    };
    let insert;
    try {
      insert = await fetchImpl(`${baseUrl}/rest/v1/${ugcTable}`, {
        method: 'POST',
        headers: {
          ...headers(session),
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify(record),
        signal: timeout(),
      });
    } catch {
      return abandon('offline');
    }
    if (insert.status === 409) return abandon('already-pending');
    if (await missingBackend(insert)) return abandon('unavailable');
    if (!insert.ok) return abandon('unavailable');
    const rows = await insert.json().catch(() => []);
    const status = rows?.[0]?.status || UGC_PENDING;
    if (status !== UGC_PENDING) {
      return { ok: false, reason: 'unavailable', uploaded: true, storagePath: path };
    }
    return { ok: true, status, storagePath: path };
  }

  return { probe, submit, signedIn: () => Boolean(readSession(storage)) };
}

// Re-encode the photo through a canvas on this device. Drawing the
// decoded pixels into a fresh file drops EXIF — GPS coordinates,
// timestamps, device model — before anything is uploaded, so a bottle
// photographed at home does not carry the address with it. The
// published copy is stripped again at ingest; this is the wearer's
// own copy never leaving unstripped. If the re-encode cannot happen,
// the original is not uploaded instead: privacy fails closed.
export async function prepareUgcPhoto(file, {
  decode = defaultDecode,
  makeCanvas = () => document.createElement('canvas'),
} = {}) {
  const format = Object.keys(ugcImageTypes)
    .find(name => ugcImageTypes[name] === file?.type);
  if (!format) {
    return { ok: false, errors: [{ field: 'image', code: 'unsupported-type', message: 'Submit a JPEG, PNG or WebP photo.' }] };
  }
  let bitmap;
  try {
    bitmap = await decode(file);
  } catch {
    return { ok: false, errors: [{ field: 'image', code: 'unreadable', message: 'That photo could not be read. Try another copy of it.' }] };
  }
  try {
    // Scale to a longest side of 2400px before drawing: a 48MP
    // phone photo at full size exceeds mobile canvas area limits
    // (toBlob returns null and preparation fails) and can re-encode
    // past the upload cap. 2400px is past the size published bottle
    // photos use; smaller photos keep their dimensions.
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = makeCanvas();
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(bitmap, 0, 0, width, height);
    // PNG stays PNG; WebP falls back to JPEG where the browser cannot
    // encode it, rather than silently handing back a PNG the record
    // would misdescribe.
    let mediaType = ugcImageTypes[format];
    let blob = await canvasBlob(canvas, mediaType);
    if ((!blob || blob.type !== mediaType) && format === 'webp') {
      mediaType = ugcImageTypes.jpeg;
      blob = await canvasBlob(canvas, mediaType);
    }
    if (!blob || blob.type !== mediaType) throw new Error('no encode');
    const preparedFormat = Object.keys(ugcImageTypes)
      .find(name => ugcImageTypes[name] === mediaType);
    return {
      ok: true,
      blob,
      format: preparedFormat,
      mediaType,
      sizeBytes: blob.size,
      width,
      height,
    };
  } catch {
    return { ok: false, errors: [{ field: 'image', code: 'unreadable', message: 'That photo could not be prepared on this device, so nothing was uploaded. Try a smaller copy.' }] };
  } finally {
    bitmap.close?.();
  }
}

async function defaultDecode(file) {
  // from-image applies the EXIF orientation to the pixels themselves,
  // so stripping the metadata does not leave the bottle sideways.
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return createImageBitmap(file);
  }
}

const canvasBlob = (canvas, mediaType) => new Promise(resolve => {
  try {
    canvas.toBlob(blob => resolve(blob), mediaType, 0.92);
  } catch {
    resolve(null);
  }
});

const failureText = {
  'signed-out': 'Sign in first, then offer the photo again.',
  unavailable: 'Photo submissions are not available yet, so nothing was uploaded.',
  offline: 'You appear to be offline. Nothing was uploaded; try again when you reconnect.',
  'too-large': 'That photo is too large to upload. Export a smaller copy and try again.',
  'already-pending': 'You already have a photo of this scent awaiting review.',
  'uploaded-unrecorded': 'Your photo reached private storage but its review record could not be saved, so it is not awaiting review and will not be published. Try again when you reconnect.',
};

export function ugcSectionHtml({ profile, state, errors = [], lastRejection = '' }, esc) {
  const heading = '<h3>Own this bottle?</h3>';
  if (state === 'pending' || state === 'submitted') {
    return `<section class="verdict-section ugc-section" aria-label="Bottle photo submission">${heading}`
      + '<p class="layering-note" role="status">Thank you — your photo is awaiting review. '
      + 'A person checks it shows this exact bottle before anything appears, '
      + 'so it is not live yet and may not be used.</p></section>';
  }
  if (state === 'signed-out') {
    return `<section class="verdict-section ugc-section" aria-label="Bottle photo submission">${heading}`
      + '<p class="layering-note">This scent has no verified bottle photo yet. '
      + 'If you own it, you can offer your own photograph once signed in — '
      + 'it is reviewed before anything appears, and credited to you. '
      + '<button type="button" class="text-button" data-open-backup>Sign in ↗</button></p></section>';
  }
  if (state !== 'ready' && state !== 'sending') return '';
  const sending = state === 'sending';
  const errorList = errors.length
    ? `<ul class="ugc-errors" role="alert">${errors.map(error => `<li>${esc(error.message)}</li>`).join('')}</ul>`
    : '';
  const rejection = lastRejection
    ? `<p class="layering-note" role="status">Your last photo for this scent was not used: ${esc(lastRejection)} You are welcome to offer another.</p>`
    : '';
  const attestation = (name, label) => `<label class="ugc-check">`
    + `<input type="checkbox" name="${name}" ${sending ? 'disabled' : ''}>`
    + `<span>${esc(label)}</span></label>`;
  return `<section class="verdict-section ugc-section" aria-label="Bottle photo submission">${heading}`
    + '<p class="layering-note">This scent has no verified bottle photo yet. '
    + 'Offer your own photograph of the bottle in front of you: it is '
    + 're-encoded on this device to strip location metadata, kept private, '
    + 'and reviewed by a person before anything appears — nothing is '
    + 'published automatically.</p>'
    + rejection + errorList
    + `<form class="ugc-form" data-ugc-form="${esc(profile.id)}">`
    + '<label class="form-field">Your photo of this bottle'
    + `<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" ${sending ? 'disabled' : ''}></label>`
    + '<label class="form-field">Credit name to publish (a handle is fine)'
    + `<input type="text" name="creditName" maxlength="80" autocomplete="nickname" ${sending ? 'disabled' : ''}></label>`
    + '<label class="form-field">Note for the reviewer (optional)'
    + `<input type="text" name="note" maxlength="280" ${sending ? 'disabled' : ''}></label>`
    + attestation('ownPhoto', ugcAttestations.ownPhoto)
    + attestation('notAiGenerated', ugcAttestations.notAiGenerated)
    + attestation('ccByGrant', ugcAttestations.ccByGrant)
    + `<button type="submit" class="button small" ${sending ? 'disabled' : ''}>`
    + `${sending ? 'Sending for review…' : 'Send for review'}</button></form></section>`;
}

// Wire the section into a profile slot. The slot stays empty until the
// probe proves the backend exists; a profile that already has a
// verified photo does not ask for another.
export function mountUgcPhoto(slot, profile, esc, {
  client = createUgcClient(),
  catalogueIds = [],
  hasPhoto = false,
  prepare = prepareUgcPhoto,
} = {}) {
  if (!slot || !profile?.id || hasPhoto) return;
  const mount = Symbol('ugc-photo');
  slot._ugcMount = mount;
  const current = () => slot._ugcMount === mount && slot.isConnected !== false;
  let lastRejection = '';
  const render = (state, errors = []) => {
    if (!current()) return;
    slot.innerHTML = ugcSectionHtml(
      { profile, state, errors, lastRejection }, esc);
  };
  slot.onsubmit = async event => {
    const form = event.target.closest?.('[data-ugc-form]');
    if (!form || !current()) return;
    event.preventDefault();
    const field = name => form.querySelector(`[name="${name}"]`);
    const file = field('photo')?.files?.[0] || null;
    const input = {
      catalogueId: profile.id,
      creditName: field('creditName')?.value || '',
      note: field('note')?.value || '',
      ownPhoto: field('ownPhoto')?.checked === true,
      notAiGenerated: field('notAiGenerated')?.checked === true,
      ccByGrant: field('ccByGrant')?.checked === true,
    };
    if (!file) {
      render('ready', [{ field: 'image', code: 'required', message: 'Choose your photo of this bottle first.' }]);
      return;
    }
    // Check the attestations and credit before spending time decoding
    // a large photo; the prepared bytes are checked again on submit.
    const early = validateUgcPhotoSubmission(
      { ...input, image: { format: 'jpeg', sizeBytes: 1 } }, { catalogueIds });
    const earlyErrors = early.errors.filter(error => !error.field.startsWith('image'));
    if (earlyErrors.length) {
      render('ready', earlyErrors);
      return;
    }
    render('sending');
    const prepared = await prepare(file);
    if (!current()) return;
    if (!prepared.ok) {
      render('ready', prepared.errors);
      return;
    }
    const check = validateUgcPhotoSubmission(
      { ...input, image: prepared }, { catalogueIds });
    if (!check.ok) {
      render('ready', check.errors);
      return;
    }
    const result = await client.submit(input, prepared, { catalogueIds });
    if (!current()) return;
    if (result.ok) {
      render('submitted');
    } else if (result.reason === 'invalid') {
      render('ready', result.errors);
    } else if (result.reason === 'already-pending') {
      render('pending');
    } else if (result.reason === 'signed-out') {
      render('signed-out');
    } else {
      render('ready', [{ field: 'submission', code: result.reason, message: failureText[result.reason] || failureText.unavailable }]);
    }
  };
  (async () => {
    const probed = await client.probe(profile.id);
    if (!current()) return;
    lastRejection = probed.lastRejection || '';
    render(probed.state);
  })();
}
