# New releases: how a fragrance (and its bottle) reaches Sillage

Checked 29 December 2026. A new release can arrive by three honest
routes, and only those three. Nothing is copied from a retailer,
brand or review site without a licence or written permission, no
bottle is ever AI-generated, and an entry without a verified photo
shows the monogram tile until a real one is entitled. The catalogue
side is documented in [catalogue-pipeline.md](catalogue-pipeline.md),
the photo side in [bottle-images.md](bottle-images.md).

## Route 1 — licensed catalogue snapshots (automatic)

The weekly refresh (`.github/workflows/refresh-catalogue.yml`,
Mondays 04:17 UTC and on demand) re-imports the Scento and Fragrance
Hunter snapshots (both CC BY 4.0) through licence, shape and shrink
gates, enriches missing launch years from Wikidata (CC0) under its
guards, rebuilds the unified catalogue, guides and sitemap, matches
bottle photos from approved retailer feeds, reports the candidate
pools (Open Beauty Facts, Wikimedia Commons, Openverse, Europeana),
regenerates photo coverage, runs catalogue health in strict mode,
builds the freshness queue below, runs the full test suite, and
opens one pull request when anything changed. Merging that pull
request is the only human step, and it reviews a diff the tests
already passed. A fragrance enters the catalogue this way only when
a licensed source carries its notes; its bottle photo still needs
one of the entitled photo routes, or it launches on the monogram.

## Route 2 — brand-feed leads (discovery only)

`catalogue/brand-feeds.json` is the allowlist of house RSS, Atom and
sitemap feeds. A feed grants no licence to reuse its copy, images or
note lists, so `scripts/catalogue-freshness.mjs` queues only brand,
title, URL and date for leads that are new to the catalogue — after a
robots.txt check, at most once per host per run, with conditional
requests where validators are recorded. The weekly workflow runs it
(`npm run catalogue:freshness`) and puts the queue in the pull
request body, or the run summary when nothing else changed; an entry
sourced from an off-limits database is a hard provenance item and
fails the run. A lead is a prompt to look, never an entry: it becomes
one only when a licensed source (route 1) or a reviewed house
submission (route 3) supplies the facts. Near-duplicate names queue
for review and are never auto-merged — flankers and concentrations
look alike.

**Automation check, 29 December 2026:** the allowlist is still
empty, so the queue correctly reports zero leads and fetches
nothing. That is the honest state, not a fault: a feed is added only
after checking the house publishes it for syndication and its terms
and robots.txt allow fetching it, one feed per host. Until a house
passes that check, new-release discovery rests on the licensed
snapshots and inbound submissions. The same check found the weekly
workflow was not running the freshness queue its documentation
described; it does now, and the queue on the day read 0 leads,
0 near-duplicates, 90 provenance review items (0 hard) and
0 snapshot alarms.

## Route 3 — inbound from the house (press assets)

A house that wants its new (or existing) fragrance shown with its
own bottle uses the [for-brands page](../explorer/dist/for-brands.html).
The form sends nothing: `explorer/dist/brand-submission.mjs` holds
the exact permission wording and validation, and the page builds a
submission packet on the house's own device for it to email, with
the press asset attached or linked, to the brand inbox. The packet
records:

- the house, a named contact, and the exact fragrance and
  concentration (a catalogue id when listed; blank is expected for
  a new release);
- the asset route — an https press link or files attached to the
  email — and what the asset shows;
- **separate permission ticks** for catalogue identification and for
  Sillage social identification, so a house may grant one without
  the other, plus authority, exact-variant and real-photograph
  attestations (never an AI-generated or AI-edited bottle);
- the **credit line and the https page it links to**;
- the **removal contact**: Sillage removes the asset from the
  catalogue and stops new social use on request from that address.

Review is the same gate as every photo source: a person confirms
the exact variant against the asset, the bytes are validated
(format sniffed, dimensions, size, HTTPS, checksum pinned), and an
approved asset enters `photos.json` with its provenance —
`sourceType` brand-supplied, the permission wording as ticked,
credit, credit link, source page and retrieval date — so the detail
view renders the credit exactly as it does for licensed sources.
Social use follows the tick: no social tick, no social use, however
good the packshot is. No reply, a declined tick or a failed review
means the monogram tile stays. The outbound contact routes for
asking houses first are in [brand-press-kits.md](brand-press-kits.md);
no house is emailed by this pipeline.

## The wearer route, for completeness

Where the monogram tile invites it — explore and recommendation
cards and the scent profile — it asks "Own this bottle? Offer your
photo", and the profile button takes the wearer to the submission
form documented in [ugc-bottle-photos.md](ugc-bottle-photos.md):
their own real photograph, three attestations, a CC BY 4.0 grant,
private storage, human exact-variant review, nothing published
automatically. That section stays hidden until its backend schema
is applied by hand and a reviewer is watching the queue; the prompt
says so honestly rather than collecting photos it cannot store.

## What is not automated, deliberately

- Adding a brand feed to the allowlist (terms and robots check first).
- Applying any candidate photo, brand asset or wearer photo without
  a person confirming the exact variant.
- Applying the wearer-photo schema to the live backend.
- Emailing houses. The for-brands page is inbound; outbound asks are
  a human decision per house, recorded before anything is used.
