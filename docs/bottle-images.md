# Bottle images: sources, rights and pipeline

Coverage is generated in [photo-coverage.md](photo-coverage.md). At
13 December 2026: **106 of 2,096 entries (5.1%)** have a verified bottle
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
| Open Beauty Facts contributor photos | CC BY-SA 3.0 for product photos (database is ODbL). Attribution + licence link rendered in the detail view; images used unmodified. | Candidate finder only. The weekly workflow lists exact matches in the refresh pull request; a human visually reviews (contributor "front" photos are often box-only — 8 of the first 17 exact matches) and applies reviewed ids with `node scripts/photo-feed/open-sources.mjs --apply --only <id,...>`. Reviewed rejections persist in `scripts/photo-feed/open-state.json` (`--reject <id>=<reason>`). Products with an empty contributor brand field are included when the product name starts with a catalogue house name (322 → 372 usable products), a concentration filed in the product's category tags counts as stated evidence, and every uploaded image is listed for review because a later upload sometimes shows the bottle the front image hides: `--only <id>@<imageId>` applies that upload. Reviewed batches: 79 → 88 → 90 → 96. |
| Wikimedia Commons | Per-file CC0, public domain, CC BY or CC BY-SA; the file's own licence and author are recorded and rendered as credit. Non-commercial and no-derivatives licences are refused by the ingest. | Candidate finder only (`npm run photos:commons`): scans the "Perfumes and colognes by brand" category tree, reports licensed files whose title names a photo-less catalogue entry with the brand agreeing in title or category, and applies visually reviewed files with `--apply --only <id>=<File:Title>`. Reviewed rejections persist in `scripts/photo-feed/commons-state.json`. First scan: 1,137 licensed files, 37 candidates, 10 bottles applied (96 → 106) and the rest rejected on review (wrong variant, box-only, multi-bottle and event shots). |
| Legacy photos (79) | Credited per entry (`credit` + `source` product page) with pinned checksums; they predate licence provenance fields, which the coverage report counts explicitly. | Restored and checksum-verified at deploy. If a source image changes, verification fails and the entry needs re-verification rather than a silent swap. |

## Sources reviewed and not automated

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
2. Reviewing the Open Beauty Facts and Wikimedia Commons candidates each
   week (a few minutes; expect single-digit additions per run — the whole
   Open Beauty Facts perfumes category is only a few hundred products,
   372 usable at 13 Dec 2026, and Commons coverage of current bottles is
   sparse).
3. The biggest gaps (Armaf, Afnan, Creed, Acqua di Parma, Parfums de
   Marly) will mostly stay on monogram tiles until a retailer carrying
   them accepts Sillage; that is preferable to unlicensed imagery.
