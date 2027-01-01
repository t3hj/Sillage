// Inbound press assets from a house, honestly: a brand may offer its
// own bottle packshot for a catalogue entry, but only under written
// permission recorded before anything is used (see
// docs/brand-press-kits.md and docs/new-releases.md). This module is
// the pure half of the for-brands form: the exact permission wording,
// validation, and the submission packet the house sends Sillage with
// its assets. Nothing here sends anything, uploads anything or
// publishes anything — the form builds a packet on the house's own
// device, a person reviews it against the exact variant, and an
// approved asset enters photos.json through the same reviewed ingest
// as every other source, with credit, permission wording and a pinned
// checksum. No permission tick, no photo: the entry keeps its
// monogram tile, and a generated bottle is never a substitute.

// The exact wording the form must show next to each checkbox. The
// permission is only meaningful if the house saw what it was agreeing
// to, so the copy lives with the validation rather than being retyped
// (and quietly widened) in the interface. Catalogue and social use
// are separate grants: a house may allow one without the other, and
// neither is implied by the other.
export const brandPermissions = Object.freeze({
  authority:
    'I am authorised by the house named above to grant this permission '
    + 'for the asset described below.',
  exactVariant:
    'The asset shows the exact fragrance and concentration named below '
    + '— not a sibling concentration, flanker, gift set, refill or tester.',
  realAsset:
    'The asset is the house’s own press photograph of the real bottle. '
    + 'It is not AI-generated, AI-edited to change the bottle, or a render.',
  catalogueIdentification:
    'Sillage may display this asset in its free fragrance catalogue to '
    + 'identify this fragrance, resized or cropped to fit, with the '
    + 'credit and link below. This does not imply endorsement by the house.',
  socialIdentification:
    'Sillage may also use this asset on its own social channels to '
    + 'identify this fragrance (for example in a post or reel about it), '
    + 'resized or cropped to fit, with the credit below. This does not '
    + 'imply endorsement by the house.',
  removal:
    'I understand Sillage will remove the asset from the catalogue (and '
    + 'stop new social use of it) on request from the removal contact '
    + 'below, and that removal cannot recall copies other people have '
    + 'already made.',
});

// Grants that must be ticked before a packet can be built at all.
// Social identification is deliberately not one of them: it is an
// extra the house may decline while still helping the catalogue.
export const requiredBrandPermissions = Object.freeze([
  'authority',
  'exactVariant',
  'realAsset',
  'catalogueIdentification',
  'removal',
]);

export const BRAND_PACKET_TYPE = 'brand-press-asset-submission';
export const BRAND_PACKET_VERSION = 1;
export const BRAND_PENDING = 'pending-review';

const MAX_TEXT = 160;
const MAX_CREDIT = 120;
const MAX_NOTE = 600;
const scentIdPattern = /^[a-z0-9][a-z0-9-]{0,119}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

const text = value => (typeof value === 'string'
  ? value.trim().replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
  : '');
const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Only https links are accepted, and never with credentials embedded:
// a credit or asset link is published or fetched later, so it must be
// a plain public address.
function httpsUrl(value) {
  const raw = text(value);
  if (!raw) return '';
  if (raw.length > 500) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    // A plain public address: loopback, private, link-local and
    // reserved hosts are not press-kit pages, and the asset link may
    // be fetched for review later.
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
      || host.endsWith('.internal') || host === '::1'
      || /^fe[89ab][0-9a-f]:/.test(host) || /^f[cd][0-9a-f]{2}:/.test(host)
      || host.startsWith('64:ff9b:')) return null;
    const privateV4 = (a, b) => a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (ipv4 && privateV4(+ipv4[1], +ipv4[2])) return null;
    // IPv4-mapped IPv6 (::ffff:7f00:1 is 127.0.0.1) is the same host.
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
    if (mapped && privateV4(parseInt(mapped[1], 16) >> 8, parseInt(mapped[1], 16) & 255)) return null;
    return url.href;
  } catch {
    return null;
  }
}

// Validate one submission. Returns { ok, errors, value } with every
// problem named at once, like the UGC validator, so the form can show
// them together. Options: catalogueIds (array or Set) additionally
// checks a supplied catalogue id exists, when the caller has the
// catalogue to hand; a new release may legitimately have no id yet,
// so the id itself stays optional.
export function validateBrandSubmission(input, options = {}) {
  const errors = [];
  const fail = (field, code, message) => errors.push({ field, code, message });
  if (!isRecord(input)) {
    fail('submission', 'not-an-object', 'A submission must be an object.');
    return { ok: false, errors, value: null };
  }

  const requiredText = (field, label, max = MAX_TEXT) => {
    const value = text(input[field]);
    if (!value) fail(field, 'required', `${label} is required.`);
    else if (value.length > max) fail(field, 'too-long', `Keep ${label.toLowerCase()} to ${max} characters or fewer.`);
    else if (/[<>]/.test(value)) fail(field, 'invalid', `${label} must be plain text, not markup.`);
    return value;
  };

  const house = requiredText('house', 'The house or brand name');
  const contactName = requiredText('contactName', 'Your name');
  const contactRole = text(input.contactRole);
  if (contactRole.length > MAX_TEXT) {
    fail('contactRole', 'too-long', `Keep your role to ${MAX_TEXT} characters or fewer.`);
  }
  const contactEmail = text(input.contactEmail);
  if (contactEmail.length > 254 || !emailPattern.test(contactEmail)) {
    fail('contactEmail', 'invalid', 'Give a work email Sillage can reply to about this asset.');
  }
  const fragranceName = requiredText('fragranceName', 'The fragrance name');
  const concentration = requiredText('concentration', 'The concentration (for example Eau de Parfum)');

  const catalogueId = text(input.catalogueId);
  if (catalogueId) {
    if (!scentIdPattern.test(catalogueId)) {
      fail('catalogueId', 'invalid', 'That catalogue id is not a scent id Sillage recognises; leave it blank for a new release.');
    } else if (options.catalogueIds) {
      const known = options.catalogueIds instanceof Set
        ? options.catalogueIds : new Set(options.catalogueIds);
      if (!known.has(catalogueId)) {
        fail('catalogueId', 'unknown-scent', 'That scent is not in the catalogue yet; leave the id blank and name the fragrance instead.');
      }
    }
  }

  // The asset itself travels with the packet, never through this
  // form: either an https press-kit or asset link Sillage may fetch
  // for review, or the files attached to the email carrying the
  // packet. One of the two must be stated so review never chases a
  // packet with no asset behind it.
  const assetUrl = httpsUrl(input.assetUrl);
  if (assetUrl === null) {
    fail('assetUrl', 'invalid', 'The press asset link must be a plain https address.');
  }
  const assetAttached = input.assetAttached === true;
  if (!assetUrl && !assetAttached) {
    fail('assetUrl', 'required',
      'Give an https link to the press asset, or tick that the asset files are attached to your email.');
  }
  const assetDescription = text(input.assetDescription);
  if (assetDescription.length > MAX_NOTE) {
    fail('assetDescription', 'too-long', `Keep the asset description to ${MAX_NOTE} characters or fewer.`);
  }

  const credit = requiredText('credit', 'The credit line to publish', MAX_CREDIT);
  const creditUrl = httpsUrl(input.creditUrl);
  if (creditUrl === null) {
    fail('creditUrl', 'invalid', 'The credit link must be a plain https address (the house product page is ideal).');
  } else if (!creditUrl) {
    fail('creditUrl', 'required', 'Give the https page the credit should link to.');
  }

  const removalEmail = text(input.removalEmail) || contactEmail;
  if (removalEmail.length > 254 || !emailPattern.test(removalEmail)) {
    fail('removalEmail', 'invalid', 'Give the email that may ask for removal; it defaults to your contact email.');
  }

  const note = text(input.note);
  if (note.length > MAX_NOTE) {
    fail('note', 'too-long', `Keep the note to ${MAX_NOTE} characters or fewer.`);
  }

  // Each required grant must be an explicit true from its own
  // checkbox — a missing, false or merely truthy value is a refusal,
  // not a default. Social use is recorded exactly as ticked.
  const permissions = {};
  for (const name of Object.keys(brandPermissions)) {
    permissions[name] = input[name] === true;
    if (requiredBrandPermissions.includes(name) && !permissions[name]) {
      fail(name, 'permission-required',
        'Every required permission must be ticked before a packet can be built; '
        + 'without it Sillage cannot use the asset and the monogram tile stays.');
    }
  }

  if (errors.length) return { ok: false, errors, value: null };
  return {
    ok: true,
    errors,
    value: {
      house,
      contactName,
      contactRole,
      contactEmail,
      fragranceName,
      concentration,
      catalogueId,
      assetUrl: assetUrl || '',
      assetAttached,
      assetDescription,
      credit,
      creditUrl,
      removalEmail,
      note,
      permissions,
    },
  };
}

// The packet the house sends with its assets. It carries the exact
// permission wording that was ticked, so the grant on file is the
// grant that was shown, and it is born pending-review: building a
// packet publishes nothing and promises nothing.
export function buildBrandPacket(input, { submittedAt = new Date().toISOString() } = {}) {
  const check = validateBrandSubmission(input);
  if (!check.ok) {
    const error = new Error('Brand submission is not valid; fix the form errors first.');
    error.errors = check.errors;
    throw error;
  }
  const value = check.value;
  return {
    type: BRAND_PACKET_TYPE,
    version: BRAND_PACKET_VERSION,
    status: BRAND_PENDING,
    submittedAt,
    house: value.house,
    contact: {
      name: value.contactName,
      role: value.contactRole,
      email: value.contactEmail,
    },
    fragrance: {
      name: value.fragranceName,
      concentration: value.concentration,
      catalogueId: value.catalogueId || null,
    },
    asset: {
      url: value.assetUrl || null,
      attachedToEmail: value.assetAttached,
      description: value.assetDescription,
    },
    credit: value.credit,
    creditUrl: value.creditUrl,
    removalContactEmail: value.removalEmail,
    note: value.note,
    permissions: { ...value.permissions },
    permissionWording: { ...brandPermissions },
  };
}

// A plain-text summary to paste into the email carrying the packet,
// so the permission is readable without opening the JSON.
export function brandPacketSummary(packet) {
  const social = packet.permissions.socialIdentification
    ? 'Catalogue and Sillage social identification'
    : 'Catalogue identification only (no social use)';
  return [
    `Sillage brand press asset — ${packet.house} ${packet.fragrance.name} (${packet.fragrance.concentration})`,
    `From: ${packet.contact.name}${packet.contact.role ? `, ${packet.contact.role}` : ''} <${packet.contact.email}>`,
    packet.fragrance.catalogueId ? `Catalogue id: ${packet.fragrance.catalogueId}` : 'Catalogue id: not in the catalogue yet (new release)',
    packet.asset.url ? `Press asset: ${packet.asset.url}` : 'Press asset: attached to this email',
    `Permission granted: ${social}, with credit “${packet.credit}” linking to ${packet.creditUrl}.`,
    `Removal contact: ${packet.removalContactEmail}. Sillage will remove the asset on request from that address.`,
    'The attached packet records the exact permission wording ticked on the form. Nothing is published until Sillage reviews the exact variant.',
  ].join('\n');
}
