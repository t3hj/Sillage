# Catalogue pipeline

How the catalogue grows on its own: free sources only, no scraping
against a site's terms, nothing added by hand. The registry in
`scripts/catalogue-sources.mjs` is the record of what may feed the
catalogue and why; every import checks it (and the licence the source
itself declares) before writing anything.

## Sources

Checked live on 14 December 2026.

| Source | Licence | Status | Notes |
| --- | --- | --- | --- |
| [Scento Perfume Database](https://www.scento.com/perfume-database) dataset snapshot ([GitHub](https://github.com/Scento-com/perfume-dataset)) | CC BY 4.0 | **Imported** | 1,479 perfumes in the 29 Oct 2026 snapshot; 1,425 reach the explorer after dedupe. The free Scento Perfume API (no key) is deliberately *not* bulk-harvested: its terms ask users not to copy it wholesale to rebuild a competing database, so the snapshot is the intended bulk route even though the live database is larger. |
| [Fragrance Hunter notes dataset](https://fragrancehunter.ai/studies/fragrance-notes-dataset) | CC BY 4.0 | **Imported** | Dated snapshot (1 Dec 2026) of 1,064 fragrances with sourced note lists and accord families; 583 are new to Sillage (strong in Al Haramain, Lattafa, Mancera, Bond No. 9, Xerjoff, Armaf). Later versions carry their own date at the same URL. |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Data_access) | CC0 | **Enrichment only** | Free SPARQL/API, but only 414 perfume items (checked 14 Dec 2026), no note pyramids, and creator fields that name bottle designers and companies as often as perfumers, so it never adds entries or perfumers. `catalogue:enrich:wikidata` fills a missing launch year only when the item states brand + inception, brand + name match exactly one catalogue entry, and every matching item agrees on the year (duplicate items disagreeing on Shalimar and Allure are skipped); the item URL is kept as `yearSourceUrl`. Existing years are never overwritten. |
| [Scento Fragrance Index](https://www.scento.com/perfume-industry-statistics) | CC BY 4.0 | Candidate only | Demand shares/ranks from decant orders; no notes, so it cannot add entries, only enrich popularity. |
| [Wikimedia Commons](https://commons.wikimedia.org/) | Per-file CC0/PD/CC BY/CC BY-SA | Candidate only | Bottle photos via `npm run photos:commons`: licensed candidates from the perfume category trees plus one search per photo-less brand, applied only after human review of the image, licence and author; never auto-matched by title. See `docs/bottle-images.md`. |
| [Open Beauty Facts](https://world.openbeautyfacts.org/data) | ODbL 1.0 | Candidate only | Nightly exports are free, but ODbL is share-alike (a derivative database must be offered under ODbL) and records carry barcodes/ingredients, not notes. Its API must not be scraped (1 call = 1 real scan). |
| Parfumo | Proprietary | Rejected | Off-limits as a source. |
| Fragrantica | Proprietary | Rejected | No bulk reuse licence; datasets of unknown provenance that mirror it are rejected too. |
| FragDB | CC BY-NC 4.0 samples, paid API | Rejected | Non-commercial licence, paid access, provenance inseparable from proprietary databases and user reviews. |
| Kaggle Fragrantica mirror | CC BY-NC-SA 4.0 as labelled | Rejected | A mirror of Fragrantica's proprietary catalogue; the uploader cannot licence data they do not own. |
| ParfumDB | Paid API | Rejected | Metered paid access; Sillage only uses completely free sources. |
| Openverse | Per-item CC licences, aggregated second-hand | Rejected | Checked 13 Dec 2026 for bottle photos: generic titles, brand/name/concentration rarely stated, licence metadata copied from the origin site, and much stock duplicates Commons. Identity and licence cannot be verified from Openverse alone. |

Affiliate product feeds (Awin and similar) are price/retail data under
affiliate terms, not a catalogue source; they belong to the price
pipeline, not this one.

Upstream growth check, 14 December 2026: a full
`catalogue:refresh` produced no diff — the Scento snapshot is still
dated 29 October 2026 (1,479 rows) and the Fragrance Hunter snapshot
is still dated 1 December 2026 (1,064 canonical rows). Considering
Fragrance Hunter's 251 non-canonical rows as well adds no entry (they
duplicate canonical fragrances; the one content difference is a
richer Montblanc Legend note list from a second listing, and the
canonical row stays the import). The 13 single-note canonical rows
stay out under the two-note quality bar; most already reach the
catalogue through Scento.

Upstream growth check, 13 December 2026: neither imported source had
moved since the last import — the Scento snapshot is still dated
29 October 2026 with 1,479 perfume rows, and the Fragrance Hunter
snapshot is still dated 1 December 2026 with 1,064 canonical rows. The
catalogue still grew that day, from 2,096 to 2,098, by cleaning
listing-format titles (spray card, refill bottle, purse spray, stated
size) that previously rejected Fragrance Hunter rows outright; the
other recovered rows duplicate entries already carried. The weekly
refresh re-checks both sources and imports automatically when a new
snapshot lands. A fresh source search the same day found no new honest
route: FragDB is CC BY-NC with paid access and the large Kaggle set is
a Fragrantica mirror, both already registered as rejected.

## What runs without anyone

`npm run catalogue:refresh` is the whole pipeline:

1. `catalogue:import` — Scento snapshot → `catalogue/imported/scento.json`
   (+ note descriptions).
2. `catalogue:explorer` — explorer Scento file, deduped against the
   hand-written core and curated extra.
3. `catalogue:import:fragrance-hunter` — Fragrance Hunter snapshot →
   `catalogue/imported/fragrance-hunter.json` and the explorer file,
   deduped against core + extra + Scento (existing entries always win;
   brand spellings like Paco Rabanne/Rabanne and YSL are reconciled).
4. `catalogue:enrich:wikidata` — fills missing launch years in the two
   generated import files from Wikidata under the guards above. It is
   optional next to the imports: if Wikidata is unreachable it warns
   and leaves the catalogue unchanged rather than failing the refresh.
5. `catalogue:unified` — `explorer/dist/catalogue-all.json`, the single
   file the app loads.
6. `guides` — regenerates the guide pages and sitemap.
7. `catalogue:health` — regenerates `docs/catalogue-health.md` (entries
   by source, snapshot licences and dates, known field gaps, duplicates,
   photo provenance and shipped payload sizes against their gzip
   budgets). The report is a pure function of the shipped data, so an
   unchanged catalogue produces no diff. The weekly workflow also runs
   it with `--strict` after photo matching, failing the run on hard
   problems (duplicate ids/aliases, orphan or duplicated photos, missing
   core photo provenance, an unexpected snapshot licence) instead of
   opening a pull request with them.

Each import is defensive because it runs unattended:

- **Licence gate** — aborts if the source stops declaring the licence
  the registry approved.
- **Shape gate** — aborts if the payload stops looking like the dataset
  (e.g. far fewer canonical rows than expected).
- **Shrink gate** — aborts if the importable set drops below 80% of the
  previous snapshot, so a bad upstream change cannot quietly shrink the
  catalogue.
- **Validation** — every mapped entry must pass catalogue validation;
  thin rows (a single note, no accords, no source URL, listing titles
  that are not a fragrance name) are skipped, never guessed. Listing
  formats that hold the same fragrance (spray card, refill bottle,
  purse spray, a stated size) strip off the title instead of rejecting
  the row; sets and other products still reject, and a trailing
  Cologne is kept where it is part of the name (Aventus Cologne). Two-note
  headline listings import: the house's key notes plus accord families
  and a sourced page are a real profile, where one note is not.
  Duplicate detection ignores a leading house name or house initials,
  so "Lacoste Essential" and "Essential" are one perfume, not two.
- **Honest derivation** — fields a source does not carry (seasons,
  occasions, weather, vibes, strength, and for Fragrance Hunter the
  description) are estimated from what it does carry and listed in
  `estimated`. Unknown year/concentration/gender stay empty.
- **Diff reporting** — each import logs how many entries are new,
  removed and updated, naming the new ones (and genuine new releases
  when a launch year says so). Re-running on an unchanged snapshot
  produces no diff.

The catalogue contract gate (`explorer/tests/catalogue-contract.test.mjs`)
then pins coverage, schema, dedupe and attribution, so a refresh that
regresses any of them fails CI instead of shipping.

## Scheduling

`.github/workflows/refresh-catalogue.yml` runs weekly (Mondays 04:17
UTC) and on demand: it re-imports both sources, matches bottle photos
from any approved retailer feeds, reports Open Beauty Facts and
Wikimedia Commons candidates, regenerates photo coverage and catalogue
health, runs the full test suite, and opens one
pull request — with the refresh diff summary in the body — when the
data changes. Workflow files cannot be pushed through every route, so
the same change is also kept as `docs/refresh-catalogue-workflow.patch`:
if the workflow in the repository still shows the monthly Scento-only
schedule, apply the patch (`git apply
docs/refresh-catalogue-workflow.patch`) and commit the workflow, or
paste the patched file into github.com. One-time repo setting, if not
already done: Settings →
Actions → General → Workflow permissions → "Allow GitHub Actions to
create and approve pull requests".

Merging the weekly refresh PR is the only human step, and it is a review
of a diff the tests already passed — new fragrances are never typed in
by hand. If a refresh moves a contract baseline deliberately (for
example more entries without a concentration), update `BASELINE` in the
contract test in the same PR, as that test's header describes.
