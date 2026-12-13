# Bottle images: sources, rights and pipeline

Coverage is generated in [photo-coverage.md](photo-coverage.md). At
13 December 2026: **90 of 2,096 entries (4.3%)** have a verified bottle
photo; the rest show the designed monogram tile (brand initial on a
family/note-derived colour, WCAG AA ink, generated per entry so new
catalogue entries need no manual step).

## Rules

- Free sources only. No paid image APIs, no bought stock, no scraping.
- A photo is only added when Sillage is entitled to use it, and the
  entitlement is recorded on the manifest entry (`sourceType`, `licence`,
  `licenceUrl`, credit, source page, barcode/feed, match confidence,
  dimensions, format, pinned SHA-256, retrieval date). The detail view
  renders the credit and licence link.
- Exact variant or nothing: brand + name must agree, concentration must
  agree when stated, ambiguous matches are skipped, gift sets/refills/
  testers/body products are excluded, and the same image bytes are never
  used for two entries.
- Downloaded bytes are validated before they enter `photos.json`: format
  sniffed from the bytes (JPEG/PNG/WebP), readable dimensions, at least
  360px on the long side and 230px on the short side, bottle-like aspect
  ratio, HTTPS only, 15 MB cap. Image files are not committed; deploy
  restores them from the source URL and verifies the pinned SHA-256
  (`explorer/scripts/fetch-photos.py`), so a changed source image fails
  verification instead of silently shipping a different bottle.
- Nothing is hand-added in a way that will not live automatically: every
  route below is a script the weekly workflow runs or reports from.

## Sources in use

| Source | Rights basis | Automation |
| --- | --- | --- |
| Awin retailer datafeeds (Escentual, LOOKFANTASTIC, Cult Beauty — applications pending at 13 Dec 2026) | Awin: once an advertiser accepts a publisher, product images in the datafeed may be used. Images from the advertiser's website outside the feed are not covered. | Fully automatic in the weekly refresh once the advertiser accepts and its feed URL is stored as an Actions secret (`AWIN_FEED_*`). Retailer packshots, so no visual review needed. |
| Open Beauty Facts contributor photos | CC BY-SA 3.0 for product photos (database is ODbL). Attribution + licence link rendered in the detail view; images used unmodified. | Candidate finder only. The weekly workflow lists exact matches in the refresh pull request; a human visually reviews (contributor "front" photos are often box-only — 8 of the first 17 exact matches) and applies reviewed ids with `node scripts/photo-feed/open-sources.mjs --apply --only <id,...>`. Reviewed rejections persist in `scripts/photo-feed/open-state.json`. First reviewed batch added 9 photos (79 → 88); a second review over the
full catalogue added 2 more (88 → 90), rejecting box-only shots and a
flanker bottle that did not match its entry. |
| Legacy photos (79) | Credited per entry (`credit` + `source` product page) with pinned checksums; they predate licence provenance fields, which the coverage report counts explicitly. | Restored and checksum-verified at deploy. If a source image changes, verification fails and the entry needs re-verification rather than a silent swap. |

## Sources reviewed and not automated

- **Wikimedia Commons** — per-file CC0/public domain/CC BY/CC BY-SA with
  author attribution is legitimate, but perfume-bottle coverage is sparse
  and file titles rarely state brand + name + concentration
  unambiguously (probes for Dior Sauvage and Creed Aventus returned no
  usable bottle file; Chanel No 5 has files but already has a photo).
  A Commons photo may be added after human review using the same
  provenance fields (`sourceType: "wikimedia-commons"`, author credit,
  licence + licence URL, file page as source). Never auto-match by title.
- **Brand press/media kits** — no public, self-serve media kit with reuse
  terms was found for the houses that dominate the gaps (Armaf 188
  missing, Afnan 49, Creed 33). Brand-site images without a licence are
  not usable.
- **Retailer websites / search-engine images / barcode APIs** — scraping
  or hotlinking retailer imagery is outside retailer terms; barcode and
  image-search APIs are either paid or licence-grey. Not used.
- **Parfumo / Fragrantica** — proprietary databases; off-limits for data
  and images.
- **Space NK and Parfumdreams** — both rejected Sillage (11 Dec and
  1 Dec 2026). Their feeds must not be used unless a later application is
  accepted. Parfumdreams is left alone entirely (no appeal).

## Weekly schedule

`.github/workflows/refresh-catalogue.yml` runs on Mondays at 04:17 UTC
and on demand. It re-imports both catalogue sources, downloads any
approved Awin feeds from secrets, matches retailer photos, reports Open
Beauty Facts candidates, regenerates coverage, runs the full test suite,
and opens one pull request if anything changed. A missing feed secret
skips that retailer without failing the run.

## What unblocks the next jump

1. **Escentual / LOOKFANTASTIC / Cult Beauty acceptance on Awin**, then
   adding each Create-a-Feed URL as the matching `AWIN_FEED_*` Actions
   secret. This is the only route to hundreds of packshots, and it needs
   no code change — the matcher, validation, provenance and workflow are
   already in place.
2. Reviewing the Open Beauty Facts candidates each week (a few minutes;
   expect single-digit additions per run — the whole perfumes category
   is only a few hundred products, 322 usable at 13 Dec 2026).
3. The biggest gaps (Armaf, Afnan, Creed, Acqua di Parma, Parfums de
   Marly) will mostly stay on monogram tiles until a retailer carrying
   them accepts Sillage; that is preferable to unlicensed imagery.
