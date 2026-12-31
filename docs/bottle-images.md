# Bottle images: sources, rights and pipeline

Coverage is generated in [photo-coverage.md](photo-coverage.md). At
31 December 2026: **134 of 2,098 entries (6.4%)** have a verified bottle
photo; the rest show the designed monogram tile (brand initial on a
family/note-derived colour, WCAG AA ink, generated per entry so new
catalogue entries need no manual step). Of the 134, 55 carry a recorded
licence (Open Beauty Facts and Wikimedia Commons) and 79 are legacy
photos that predate licence provenance — credited and checksum-pinned,
but with no licence recorded. "Verified" describes the bottle identity
check, not the rights position; the legacy pool is pinned by
`explorer/tests/photo-provenance.test.mjs` so it can only shrink.

## Rules

- Free sources only. No paid image APIs, no bought stock, no scraping.
- A photo is only added now when Sillage is entitled to use it, and the
  entitlement is recorded on the manifest entry (`sourceType`, `licence`,
  `licenceUrl`, credit, source page, barcode/feed, match confidence,
  dimensions, format, pinned SHA-256, retrieval date). The detail view
  renders the credit and licence link. The 79 legacy photos are the
  documented exception: no new photo may join that pool, and each legacy
  entry is replaced as a licensed photo is found.
- Exact variant or nothing: brand + name must agree, concentration must
  agree when stated, ambiguous matches are skipped, gift sets/refills/
  testers/body products are excluded, and the same image bytes are never
  used for two entries. A name-only match (one side states no
  concentration) auto-applies only when no sibling entry shares the
  brand + name at a different stated concentration; with a sibling
  (39 photo-less entries, checked 18 Dec 2026) it is recorded for
  review instead, because the photo could show the sibling's bottle.
  Feed EANs are recorded when GTIN-shaped, and a programme whose terms
  forbid promoting named brands (Boots: Jo Malone, Dior, Chanel)
  carries them as `excludeBrands` in `feeds.example.json`, enforced by
  the matcher before matching.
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
| Awin retailer datafeeds (Escentual, LOOKFANTASTIC, Cult Beauty — applications pending; allbeauty, Fragrance Click, BEAUTY BAY, The Perfume Shop, Niche-Beauty, The Fragrance Counter and Boots wired in config and workflow but not yet applied to, checked 18 Dec 2026) | Awin: once an advertiser accepts a publisher, product images in the datafeed may be used. Images from the advertiser's website outside the feed are not covered. | Fully automatic in the weekly refresh once the advertiser accepts and its feed URL is stored as an Actions secret (`AWIN_FEED_*`). Retailer packshots, so no visual review needed beyond the name-only sibling guard above. Each acceptance is only a Create-a-Feed URL stored as its `AWIN_FEED_*` secret; measure a new feed with `--preview` and eyeball a sample before the first real run. |
| Notino via VIVnetworks (XML feed; not yet applied to) | Not yet captured — deliberately. The programme lists an XML feed (checked 16-18 Dec 2026), but its image terms are not Awin's and must not be assumed. | Adapter built (`scripts/photo-feed/xml-feed.mjs`, Heureka-style and Google Merchant shapes) and wired into the weekly workflow, but the matcher refuses the feed until `licence` + `licenceUrl` are captured in `feeds.example.json` from the programme terms after acceptance. Niche depth (Nishane, BDK, Amouage) is why this route matters. |
| Open Beauty Facts contributor photos | CC BY-SA 3.0 for product photos (database is ODbL). Attribution + licence link rendered in the detail view; images used unmodified. | Candidate finder only. The weekly workflow lists exact matches in the refresh pull request; a human visually reviews (contributor "front" photos are often box-only — 8 of the first 17 exact matches) and applies reviewed ids with `node scripts/photo-feed/open-sources.mjs --apply --only <id[=barcode][@imageId],...>`. Reviewed rejections persist in `scripts/photo-feed/open-state.json` (`--reject <id>=<reason>`). Products with an empty contributor brand field are included when the product name starts with a catalogue house name (322 → 372 usable products), a concentration filed in the product's category tags counts as stated evidence, and every uploaded image is listed for review because a later upload sometimes shows the bottle the front image hides: `--only <id>@<imageId>` applies that upload. Reviewed batches: 79 → 88 → 90 → 96 → 109 → 115 → 118. The brand field is a comma list that often leads with the parent company ("L'Oréal, L'Oreal Luxe, Giorgio Armani"), so the catalogue house in the list is picked over the parent — that alone surfaced nine candidates on 13 Dec 2026, three of them clear bottles — and the eau-de-parfum facet is scanned alongside perfumes (374 usable products) for the few products filed only there. A brand + name match whose product title omits the concentration is surfaced as a labelled review candidate rather than discarded — review is mandatory anyway and the bottle label usually states what the title omitted — as are names differing only in word spacing ("Flower Bomb", "L'Interdit"); a stated concentration that disagrees is never a candidate. That widening surfaced 13 candidates on 13 Dec 2026: three clear bottles applied (Amber Oud Gold Edition, Odyssey Spectra, L'Interdit Absolu Intense) and ten box-only or wrong-concentration rejections recorded. The state file records the matcher version, so widened matching re-checks entries an older matcher left unmatched. The full Open Beauty Facts export (82,886 products) was also checked for perfume products filed outside the perfumes facet: none matched a catalogue house with a fragrance title, so the facet scan is not missing a hidden pool. Re-checked 14 Dec 2026: the snapshot is unchanged (374 usable products) and no new candidate matched. Widened 28 Dec 2026 (matcher v3): house aliases contributors file under (YSL, Paco Rabanne, Emporio Armani, a misspelt Lataffa), a brand derived from a catalogue-house name prefix when the brand field names no catalogue house, contributor filler (Pour Homme/Femme, For Men/Women, Unisex, collection prefixes, retailer colour/size junk after a dash) and Turkish generic "parfüm" no longer stating a Parfum concentration. That surfaced 23 review candidates from 579 usable products; nine exact bottles were visually verified and applied (118 → 127) and fifteen rejected, including five lookalike-house bottles (a "Horizon Perfumes" own bottle filed under Burberry, Prada and BOSS names), box-only and tin-only uploads, and wrong-variant bottles. A barcode pin in `--only` applies a reviewed candidate when two products tie or a flanker strict-matches first. |
| Wikimedia Commons | Per-file CC0, public domain, CC BY or CC BY-SA; the file's own licence and author are recorded and rendered as credit. Non-commercial and no-derivatives licences are refused by the ingest. | Candidate finder only (`npm run photos:commons`): scans the "Perfumes and colognes by brand", "Perfumes", "Colognes", "Fragrances", "Scent bottles" and "Eau de toilette" category trees and runs Commons searches per photo-less brand for each of perfume and parfum, plus a house-title search, because many bottle files sit outside the brand tree (Daisy by Marc Jacobs is filed only under "Perfumes") or are titled with the house and fragrance alone and carry neither word. It reports licensed files whose title names a photo-less catalogue entry with the brand agreeing in title or category, and applies visually reviewed files with `--apply --only <id>=<File:Title>`; `--reject-only` records a review batch without another full scan. Reviewed rejections persist in `scripts/photo-feed/commons-state.json`. First scan: 1,137 licensed files, 37 candidates, 10 bottles applied (96 → 106). Wider scan 13 Dec 2026: 3,031 licensed files before the last two trees were added, 6 more bottles applied (109 → 115) and the rest rejected on review — wrong concentration is the commonest reason (the L'Air du Temps bottle reads Eau de Toilette against an Eau de Parfum entry; the Guerlain classics' museum and vintage bottles state no concentration, so they are not used for Eau de Parfum entries). Commons rate-limited the scan with HTTP 429 on 13 Dec 2026, so requests back off and retry, fetching runs three in flight, and the weekly step is report-only and `continue-on-error`. The first widened scan that day covered 8,431 licensed files and returned 260 candidates, nearly all fashion, people and places from generic names (Muse inside Musée, Paris in dress titles, every Dolce & Gabbana file for Dolce); the candidate test now needs fragrance context in the title or categories, or a short product-style title, and spacing matches must join adjacent title words to the name. The two plausible bottles in that scan were the wrong concentration (men's Burberry London, Obsession for Men) and are recorded as rejections. Re-scan 14 Dec 2026: 8,463 licensed files, one candidate — a Montblanc Starwalker ballpoint pen, reviewed and recorded as a rejection; no new bottle. Brand searches now follow pagination for up to three pages (28 Dec 2026); that day's scan read 8,005 licensed files with the search cluster shedding load (59 searches skipped as too busy, retried next run) and surfaced one candidate, a Paris street matched to YSL Paris, reviewed and rejected. |
| Legacy photos (79) | Credited per entry (`credit` + `source` product page) with pinned checksums; they predate licence provenance fields, which the coverage report counts explicitly. | Restored and checksum-verified at deploy. If a source image changes, verification fails and the entry needs re-verification rather than a silent swap. |

## Sources reviewed and not automated

- **Brand press/media kits** — inbound, a house may offer its own
  packshot through the for-brands page, which records separate
  catalogue and social identification permissions, credit and link,
  and a removal contact before review (see
  [new-releases.md](new-releases.md)). Outbound, no public, self-serve
  media kit with reuse terms was found for the houses that dominate
  the gaps. Public press
  and contact routes for those houses and the independent houses in
  the catalogue are listed in [brand-press-kits.md](brand-press-kits.md)
  (checked 28 Dec 2026, no emails sent); every route is a written
  permission ask, recorded before use. Brand-site images without a
  licence are not usable.
- **Retailer websites / search-engine images / barcode APIs** — scraping
  or hotlinking retailer imagery is outside retailer terms; barcode and
  image-search APIs are either paid or licence-grey. Not used.
- **Parfumo / Fragrantica** — proprietary databases; off-limits for data
  and images.
- **Openverse** — candidate finder only since 28 Dec 2026
  (`npm run photos:openverse`). The API is free and licence-filterable
  (CC0, CC BY and CC BY-SA only here; NC and ND refused), but it
  aggregates other sites: titles are generic, brand + name +
  concentration are rarely all stated, and licence metadata is copied
  from the origin rather than verified there. So an Openverse item is
  never applied from Openverse alone: it is visually reviewed, its
  licence checked at the origin page, and a Commons-origin file is
  applied through the Commons route, which re-reads the licence from
  Commons itself. Anonymous search is tightly rate-limited — on
  28 Dec 2026 the shared-network search allowance was already
  exhausted (HTTP 429 on the first query), so no Openverse candidate
  could be verified that day; requests are spaced, cached for seven
  days, and a 429 stops the scan with its retry-after reported. It
  stays registered as rejected for catalogue import in
  `scripts/catalogue-sources.mjs`. Free-key route (researched
  28 Dec 2026): register an OAuth2 application with
  `POST https://api.openverse.org/v1/auth_tokens/register/` (name,
  description, email — use the Sillage brand email), verify the email,
  then exchange client_id/client_secret at `/v1/auth_tokens/token/`
  (grant_type=client_credentials) for a bearer token. Registration is
  free and raises the anonymous search allowance (as low as 10/day on
  a shared network) to slightly higher published-as-unstated limits,
  checkable at `/v1/rate_limit/`; larger increases are by request to
  openverse@wordpress.org. Store the credentials as Actions secrets
  only, never in the repo. The finder reads them from the environment
  (wired 29 Dec 2026): `OPENVERSE_CLIENT_ID` +
  `OPENVERSE_CLIENT_SECRET` are exchanged once per run for a bearer
  token, or a ready-made `OPENVERSE_ACCESS_TOKEN` is used directly;
  with neither set it stays anonymous, and half a client pair fails
  loudly instead of silently falling back. Credentials and tokens are
  never logged, reported or cached, and the weekly workflow passes
  the three secrets to its report-only Openverse step.
- **Europeana** — candidate finder only since 29 Dec 2026
  (`npm run photos:europeana`). Free API key (researched
  28 Dec 2026): create a free Europeana account, a personal key is
  issued instantly under Manage API keys; project keys for services
  need approval (1–5 working days) and carry higher limits. The key
  is read from `EUROPEANA_API_KEY` (Actions secret / local env only,
  never in the repo, a URL or a log line), sent in the `X-Api-Key`
  header (the `wskey` parameter is deprecated), and without it the
  scan reports itself skipped and makes no request. Search uses
  `reusability=open`, then every item's own rights statement is
  re-checked in the finder: only CC0, Public Domain Mark, CC BY and
  CC BY-SA pass, and NC, ND, in-copyright, mixed or missing rights
  are refused. Metadata is CC0 but media rights are per-item, so a
  candidate is visually reviewed and its licence checked at the
  source page; there is no apply route. Museum holdings skew
  vintage, so expect single-digit candidates.
- **Space NK and Parfumdreams** — both rejected Sillage (11 Dec and
  1 Dec 2026). Their feeds must not be used unless a later application is
  accepted. Parfumdreams is left alone entirely (no appeal).

## Weekly schedule

`.github/workflows/refresh-catalogue.yml` runs on Mondays at 04:17 UTC
and on demand. It re-imports both catalogue sources, downloads any
approved Awin feeds from secrets, matches retailer photos, reports Open
Beauty Facts candidates, regenerates coverage, runs the full test suite,
and opens one pull request if anything changed. A missing feed secret
skips that retailer without failing the run. The same workflow also
reports Wikimedia Commons candidates (`npm run photos:commons`,
including a per-brand structured-data depicts (P180) search added
28 Dec 2026 after it surfaced Bvlgari Aqva, which title and category
scans had missed,
report-only and `continue-on-error` because Commons rate-limits the
scan), plus report-only Openverse and Europeana steps fed by their
Actions secrets (Openverse anonymous until its client pair is stored,
Europeana skipped until `EUROPEANA_API_KEY` exists); candidates land
in the refresh pull request, or in the run's step summary when
nothing else changed, for the same visual review.

## QA queue

`npm run photos:qa-queue -- --write` merges the four finders into
`scripts/photo-feed/qa-queue.json`: every candidate with its licence,
author and source URL, and reviewed verdicts (verified-applied or
rejected, with the reason) preserved across regenerations. The
28 Dec 2026 queue records 9 verified-applied, 17 rejected and 0
pending, with Openverse rate-limited that day.

## What unblocks the next jump

1. **Advertiser acceptance**, then adding each feed URL as its Actions
   secret. Escentual / LOOKFANTASTIC / Cult Beauty are pending on Awin;
   allbeauty, Fragrance Click and BEAUTY BAY (daily product feeds on
   their Awin profiles, checked 18 Dec 2026), The Perfume Shop,
   Niche-Beauty, The Fragrance Counter and Boots still need applying
   to, as does Notino on VIVnetworks (capture its image terms first).
   This is the only route to hundreds of packshots, and it needs no
   further code change — matcher, validation, provenance, brand
   exclusions, the XML adapter and the workflow are already in place.
   Preview each new feed (`--preview`) and sample-check it before the
   first real run.
2. Reviewing the Open Beauty Facts, Wikimedia Commons, Openverse and
   Europeana candidates each week through the QA queue (a few minutes; expect
   single-digit additions per run — the whole Open Beauty Facts
   perfumes category is only a few hundred products, 579 usable at
   28 Dec 2026, Commons coverage of current bottles is sparse, and
   anonymous Openverse search allows only a handful of queries a day
   on a shared network, which the registered Openverse credentials
   and a Europeana key — both free, stored as Actions secrets — lift).
3. The biggest gaps (Armaf, Afnan, Creed, Acqua di Parma, Parfums de
   Marly) will mostly stay on monogram tiles until a retailer carrying
   them accepts Sillage; that is preferable to unlicensed imagery.
