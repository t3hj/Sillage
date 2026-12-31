# User-submitted bottle photos

Coverage is generated in [photo-coverage.md](photo-coverage.md) and the
existing sources are documented in [bottle-images.md](bottle-images.md):
134 of 2,098 entries have a verified bottle photo, and the licensed
pools (retailer feeds, Open Beauty Facts, Wikimedia Commons) grow that
slowly. The other legal route is the wearers themselves: someone who
owns the bottle photographs it and licences the photo to Sillage.
This document is that route. Nothing submitted is ever published
automatically.

## The legal basis, in one paragraph

A submission is accepted only with three explicit attestations, each
its own checkbox, worded in `ugcAttestations` in
`explorer/dist/ugc-photo.mjs` so the form cannot quietly weaken them:
the photo is the submitter's own photograph of a bottle they own or
have in front of them (not copied from a shop, brand, review site or
anyone else); it is a real photograph, not AI-generated or a render;
and the submitter licences it under **CC BY 4.0**
(<https://creativecommons.org/licenses/by/4.0/>), so Sillage may
publish, crop and resize it with their credit name and anyone else may
reuse it on the same terms. The wording also says the licence cannot
be revoked for copies already shared, while Sillage will remove the
photo from the catalogue on request. No other licence is accepted —
a non-commercial or no-derivatives grant would not survive the
catalogue's own reuse, and an unlicensed photo is exactly what the
existing pipeline refuses.

## Flow

1. **Submit.** A signed-in wearer opens the scent profile, chooses
   their photo, gives the credit name to publish (a handle is fine,
   never an email address or link), and ticks the three attestations.
   `validateUgcPhotoSubmission` in `explorer/dist/ugc-photo.mjs`
   checks the catalogue id, the attestations, the credit name, and the
   image: JPEG, PNG or WebP, at most 15 MB, and — when dimensions can
   be read — at least 360px on the long side and 230px on the short
   side with a bottle-like aspect ratio. Those are the same bounds the
   reviewed ingest enforces, so an approved photo is never refused
   later for size or shape alone.
2. **Store, unpublished.** The bytes go to the private
   `ugc-bottle-photos` storage bucket under the submitter's own
   folder, and the record built by `buildSubmissionRecord` is inserted
   into `ugc_bottle_photos` (`explorer/server/ugc-photos.sql`). Its
   status is always `pending-moderation` — the module forces it, the
   insert policy requires it, and a database trigger rewrites any
   client insert to pending with no reviewer fields, so there is no
   client path that publishes. Pending and rejected rows are readable
   only by their submitter; approved photos are public through the
   `ugc_bottle_photos_approved` view, which exposes only the credit
   and licence columns. One pending submission per wearer and scent,
   at most ten submissions per wearer per day.
3. **Moderate.** A reviewer works the pending queue with the checklist
   below and records the decision through `moderateUgcPhoto`:
   approve or reject, only from pending. Approving requires the
   reviewer's name and their explicit exact-variant confirmation;
   rejecting requires a reason the submitter can act on. Moderation
   writes use the service-role key from a trusted tool or the SQL
   editor — there is no update policy or grant for any client role,
   so nobody can approve their own submission from the browser.
4. **Publish through the reviewed ingest.** Approval alone does not
   put the photo in the catalogue. The approved original is copied,
   stripped of EXIF (below), re-checked as bytes (format sniffed,
   dimensions, size — the same validation `scripts/photo-feed/`
   applies to every source), and entered into `explorer/dist/photos.json`
   with `buildPhotosJsonEntry`, which refuses anything not approved
   and exact-variant-confirmed and writes the usual provenance:
   `sourceType: "user-submitted"`, licence and licence URL, credit,
   dimensions, pinned SHA-256, retrieval date and
   `matchConfidence: "reviewed"`. The detail view then renders the
   credit and licence link exactly as it does for Commons and Open
   Beauty Facts photos, and deploy restores and checksum-verifies the
   file like every other entry.

## Moderation checklist

Reject unless every line passes. A gap beats a wrong bottle.

- **Exact variant.** Brand, name **and concentration** on the bottle
  label agree with the catalogue entry. If the label does not state
  the concentration and a sibling entry shares the brand and name at
  another concentration, reject — the photo could show the sibling's
  bottle. Edition, flanker and "for men/women" wording count.
- **The bottle itself.** One bottle, clearly visible, label readable.
  Reject box-only, cap-only, sample vial, decant, tester, gift set,
  refill, body product, and any frame with several bottles where the
  catalogue bottle is not unmistakably the subject.
- **A real photograph.** Reject anything that looks generated,
  rendered or composited: invented label text, melted cap geometry,
  impossible reflections. The attestation is the submitter's word;
  the reviewer's eyes are the check.
- **Plausibly theirs.** A lifestyle shot on a shelf or table is the
  expected shape. A floating packshot on a pure white background is
  almost certainly copied from a retailer — reject and say why.
- **Nothing else in frame that should not publish.** Faces (especially
  children's), documents, addresses, number plates, other brands'
  logos as the subject. The credit name is a name or handle, not an
  advert, link or email address.
- **Usable quality.** In focus, lit well enough to read the label, not
  so cropped that the bottle's shape is guesswork. The size and aspect
  bounds are already enforced; this is about whether it deserves the
  catalogue slot, especially when the entry already has a photo — a
  replacement must be clearly better, and the old entry's provenance
  is kept in git history.

Record the reason for every rejection in plain words ("Box only, no
bottle visible", "Label reads Eau de Toilette; this entry is the Eau
de Parfum"). The submitter sees it and can resubmit once the pending
row is decided.

## Privacy: EXIF and the original upload

Phone photos carry EXIF metadata — GPS coordinates, timestamps, device
model — and a bottle photographed at home can carry the submitter's
address in its metadata even when the frame shows nothing personal.
So:

- The **original upload is never served**. It stays in the private
  bucket, readable only by the submitter and the service role.
- The **published copy is re-encoded with all EXIF stripped** (and
  cropped/resized as needed) before it enters `photos.json`; the
  pinned SHA-256 is of the stripped copy. Stripping happens in the
  ingest step, not by trusting the client to have done it — the
  client may also strip before upload, and should be encouraged to,
  but the published bytes are verified server-side either way.
- The public view and the catalogue entry carry the credit name the
  submitter chose and nothing else about them: no account id, no
  email, no storage path, no submission note.

## Takedown and corrections

- **Submitter asks for removal, or a wrong variant is spotted:** set
  the row to `removed` with the reason (`moderateUgcPhoto` action
  `remove`, from approved only), delete the entry from `photos.json`,
  and delete the published file at the next deploy. The entry falls
  back to its monogram tile. The CC BY grant cannot recall copies
  other people already made, which the submission wording states, but
  Sillage stops publishing it.
- **A third party claims the photo is theirs:** treat it as a takedown
  first and a question second — remove from the catalogue while it is
  checked, and only restore with evidence the submitter took it. The
  attestations and the submission record are the audit trail.
- **Credit correction:** update `credit_name` on the row and the
  `credit` in `photos.json` together, so the catalogue and the record
  never disagree.
- **Account deletion:** deleting the account cascades to the
  submission rows. A published photo whose row disappears must be
  removed from `photos.json` in the same change unless the submitter
  agreed otherwise — without the record, the grant's provenance is
  gone. The private originals are deleted with the account's storage
  folder.

## Wiring it into the explorer

The interface hook is built, following the community-votes pattern:

- Where the monogram tile invites it — explore and recommendation
  cards and the scent profile — it asks "Own this bottle? Offer your
  photo" in place of "Bottle photo unavailable", and the profile
  carries an "Own this? Offer your photo" button (only while no
  verified photo exists) that scrolls to the form below. If the
  backend is not open yet, the button says submissions are not open
  rather than collecting a photo it cannot store. Owned, wishlist,
  compare and similar tiles keep the plain wording.
- `explorer/dist/ugc-upload.mjs` is lazy-loaded on first profile view
  (`loadUgc` beside `loadVotes` in `app.js`), and the scent detail
  dialog carries `<div id="ugc-photo-slot"></div>` beside the votes
  slot. Profiles that already have a verified photo do not ask.
- The section stays hidden until the backend exists. Signed out, it
  probes the public `ugc_bottle_photos_approved` view; signed in, it
  reads the wearer's own rows for that scent. A missing table (the
  state until `ugc-photos.sql` is applied by hand), an offline device
  or any other failure leaves the slot empty rather than collecting
  photos it cannot store. Signed out with the table present, it
  invites sign-in and offers no upload. A wearer with a photo already
  awaiting review is told so, and a rejection reason is shown with the
  invitation to offer another.
- The form collects the file, credit name, optional reviewer note and
  the three checkboxes labelled from `ugcAttestations`. The photo is
  re-encoded through a canvas on the device first — EXIF, including
  GPS, never leaves it, and a photo that cannot be re-encoded is not
  uploaded as the original. Dimensions and size are read from the
  prepared bytes, `validateUgcPhotoSubmission` runs with the catalogue
  ids, and only then do the bytes go to
  `ugc-bottle-photos/<auth.uid()>/<uuid>.<ext>` followed by the
  `buildSubmissionRecord(...)` insert. Validation errors are shown by
  message; success says the photo is awaiting review and will only
  appear if approved — never that it is live.
- Deleting synced data also deletes the wearer's unpublished
  submissions (pending and rejected; row level security allows no
  more). An approved photo's record stays until a takedown, which the
  privacy page states.

Keep the schema unapplied until a reviewer is actually watching the
queue: applying `ugc-photos.sql` is what turns the section on. An
unmoderated queue that silently swallows photos is worse than no
feature.

## What is not built yet

- Any reviewer tooling beyond the SQL editor / service-role queries.
- Applying `ugc-photos.sql` to the live Supabase project (a deliberate
  manual step, like `community-votes.sql`), and the ingest script step
  that copies an approved original to its EXIF-stripped published file.
  `buildPhotosJsonEntry` already fixes the entry shape that step
  writes.
- Notifications to submitters. They can see their own rows' status;
  emailing them needs a sender the project does not have yet.
