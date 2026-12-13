# Static fragrance guides

The explorer is a single-page app, so without help a search engine only
ever sees one URL. The guides give the catalogue crawlable pages under
`guides/` — one per well-covered note, brand, family, subfamily, accord,
season, occasion, vibe, concentration, note pairing and side-by-side
comparison, plus hub pages that link to all of them. Guide pages also
link across kinds (a note guide reaches its top subfamily and vibe
guides) and to their neighbours within a kind, so the set is crawlable
without going back through a hub each time. The app footer links to the hub, and
`sitemap.xml` lists every guide alongside the app, privacy and data
pages.

## Counted, not written

Every figure on a guide page is counted from
`explorer/dist/catalogue-all.json` by `scripts/build-guides.mjs` when
the site is built. There is no per-scent editorial copy, and no reviews,
ratings, prices or superlatives. Each page carries a methodology box
saying so, because the counts need their caveats:

- Counts describe what the catalogue sources cover, not sales,
  popularity, quality or the size of a house's range. A brand with more
  listed scents is not a bigger brand.
- Season tags overlap by design (every tagged profile carries at least
  two) and are wearing guidance, estimated from notes and family where
  a source did not carry them. Season guides show the overlap and the
  estimated share instead of pretending to be a shortlist.
- Breakdowns show the catalogue-wide share next to the share within
  the guide, so a pairing that is merely common everywhere does not
  look characteristic.
- Longevity and sillage ratings are mostly estimated, so the guides do
  not present them at all. Occasion tags are also mostly estimated, so
  occasion guides carry the estimated share in the lead and only cover
  tags that discriminate: Evening, Casual, Date and Date Night each tag
  most of the catalogue and would duplicate it, so they get no page.
  Vibe tags follow the same rule — at least 40 tagged fragrances and at
  most two-thirds of the catalogue — and vibe guides carry their
  estimated share too. Weather and time-of-day tags are mostly
  estimated, so they get no guides either.
- Subfamily guides count only profiles where a source records a
  subfamily; the rest are excluded rather than inferred. The subfamily
  is the secondary character alongside the primary family and cross-cuts
  it (most Floral-subfamily scents sit in other families), so each page
  shows which families the subfamily actually sits in.
- Accord guides use the app's computed accord profile (notes, family
  and vibes; dry-down notes weigh most) and cover scents where the
  accord is at least a fifth of that profile. The pages say plainly
  that this is a computed summary, not an official breakdown.
- Concentration guides count only profiles where a source lists a
  concentration; the unlisted remainder is excluded, never inferred.
- Pairing guides cover two notes listed together by at least 200
  fragrances, read against each note's own frequency so two common
  notes meeting by chance does not look like a signature combination.
- Comparison pages (concentration against concentration, every season
  pairing, family against family, and Date against Date Night)
  compare how each set is composed and where they overlap. They never
  claim one scent smells like another or can stand in for it.

## Coverage thresholds

A guide is only published where the catalogue can support real
breakdowns: notes in at least 30 fragrances, brands with at least 12
listed scents, families with at least 5, subfamilies recorded for at
least 20, and the four seasons. At the 2,096-fragrance catalogue that
is 102 note guides, 56 brand guides (catalogue spelling variants —
Dolce & Gabbana/Dolce&Gabbana, Hermes/Hermès and the like — are counted
as one house), all 14 family guides (the family line is set so the
whole taxonomy is covered; Fresh, Chypre and Fougère are small but name
every listed scent), 11 subfamily guides (Aquatic, at 6 recorded, falls
short and the one-off subfamily descriptions stay in Explore), 11
accord guides (prominent in at least 40 fragrances; Aquatic & marine,
at 15, falls short), 4 season guides, 7 occasion guides, 10 vibe guides
(at least 40 tagged and at most two-thirds of the catalogue;
Professional and Relaxed fall short) and 6 concentration guides (at
least 5 listed), 24 note-pairing guides and 12 comparison pages — 257
guides plus 12 hubs, 269 pages in all. The sitemap lists those 269
pages alongside the app, privacy and data pages (272 URLs).
Thinner subjects stay in Explore rather than becoming stub pages.

Large sets list an evenly spaced A–Z sample of at most 72 scents,
labelled as a sample with a route into Explore for the full set. Pages
ship no JavaScript beyond JSON-LD structured data (WebPage,
BreadcrumbList, ItemList), inline their CSS, and stay under 10 KB
gzipped each; the budget is pinned in `explorer/tests/guides.test.mjs`.

## Regeneration

```sh
npm run guides
```

This rewrites `explorer/dist/guides/` and `explorer/dist/sitemap.xml`.
The pages are tracked, like the catalogue files, and the guide tests
fail if the committed pages drift from the generator — so a catalogue
refresh that changes a count must regenerate them. `npm run
catalogue:refresh` already does this (it ends with `npm run guides`),
and `docs/refresh-catalogue-workflow.patch` carries that into the
scheduled refresh workflow, with `explorer/dist/guides` and
`explorer/dist/sitemap.xml` in its diff/add lists so regenerated
guides are committed with the catalogue. The patch still needs one
apply-and-commit on github.com, because workflow files cannot be
pushed through every route. Never edit a guide page by hand.
