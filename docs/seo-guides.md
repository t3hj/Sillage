# Static fragrance guides

The explorer is a single-page app, so without help a search engine only
ever sees one URL. The guides give the catalogue crawlable pages under
`guides/` — one per well-covered note, brand, family, subfamily, accord,
season, occasion, vibe, concentration, performance rating, wearing
condition, note pairing, seasonal family, note position (a note in one
tier of the pyramid), family-for-occasion, family-vibe and
occasion-season overlaps and side-by-side comparison,
plus hub pages
that link to all of them. Guide pages also link across kinds (a note
guide reaches its top subfamily, vibe, performance and condition
guides, and subject guides link to the comparisons they take part in)
and to their neighbours within a kind, so the set is crawlable
without going back through a hub each time. Note guides link to the
pairing and note-position guides they take part in, family and season
guides link to their seasonal guides, family and occasion guides link
to their family-for-occasion guides, family and vibe guides link to
their family-vibe guides, occasion and season guides link to their
occasion-season guides, and comparison pages cross-link
to comparisons that share a side and link their overlap scents to
their profiles. The sitemap carries structural priorities (app,
guides hub, kind hubs, guides) and no lastmod, because the catalogue
has a version hash rather than a change date. The app footer and the
privacy and data pages link to the hub, and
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
- Longevity, sillage and intensity ratings are mostly estimated, so performance
  guides group scents by their recorded rating, carry the estimated
  share in the lead, and never present the rating as measured wear.
  "Not rated" gets no guide. Occasion tags are also mostly estimated,
  so occasion guides carry the estimated share in the lead and only
  cover tags that discriminate: Evening, Casual, Date and Date Night
  each tag most of the catalogue and would duplicate it, so they get
  no page. Vibe tags follow the same rule — at least 40 tagged
  fragrances and at most two-thirds of the catalogue — and vibe guides
  carry their estimated share too. Weather and time-of-day tags follow
  it as condition guides: Warm, Cold, Hot and Rainy weather and Night
  discriminate, while Cool and Mild weather and Morning, Day and
  Evening tag almost everything and get no page. There is no price
  data in the catalogue, so no guide makes a price or budget claim,
  and perfumer and release-year coverage is too thin (at most 3 and
  122 profiles) to support pages.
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
- Pairing guides cover two notes listed together by at least 100
  fragrances, read against each note's own frequency so two common
  notes meeting by chance does not look like a signature combination.
- Seasonal family guides (woody for winter, citrus for winter) are
  only published where at least 50 fragrances sit in the overlap and
  the season tag covers between a fifth and three-quarters of the
  family, so the page narrows the family guide instead of duplicating
  it. Almost every citrus scent is tagged for summer, so there is no
  citrus-for-summer page.
- Note-position guides (patchouli in the base, vanilla in the heart)
  are only published where at least 40 fragrances list the note in that
  tier and the tier holds at most four-fifths of the note's scents, so
  the page narrows the note guide instead of duplicating it — there is
  no bergamot-top-note page, because nearly every bergamot scent lists
  it on top. A scent can list a note in more than one tier, and each
  page shows that overlap.
- Family-for-occasion guides (woody for work, aromatic for the gym)
  follow the seasonal rule: at least 50 fragrances in the overlap and
  the occasion tag covering between a fifth and three-quarters of the
  family, using only the occasion tags that already discriminate
  enough for their own guide. The estimated-tag share is in the lead.
- Family-vibe guides (sweet floral, fresh citrus) and occasion-season
  guides (work in winter, formal in summer) follow the same overlap
  rule, read against the family and the occasion respectively, using
  only vibe and occasion tags that already discriminate enough for
  their own guide. Almost every work scent is tagged for summer, so
  there is no work-in-summer page. The estimated-tag share is in the
  lead.
- Comparison pages (concentration against concentration, every season
  pairing, family against family, occasion against occasion, vibe
  against vibe, accord against accord, condition against condition,
  performance rating against rating, note against note and subfamily
  against subfamily) compare how each set is composed and where they
  overlap. They never claim one scent smells like another or can
  stand in for it.

## Coverage thresholds

A guide is only published where the catalogue can support real
breakdowns: notes in at least 18 fragrances, brands with at least 5
listed scents (every listed scent named, the same line the family
taxonomy uses), families with at least 5, subfamilies recorded for at
least 20, and the four seasons. At the 2,097-fragrance catalogue that
is 129 note guides, 94 brand guides (catalogue spelling variants —
Dolce & Gabbana/Dolce&Gabbana, Hermes/Hermès and the like — are counted
as one house, so houses such as Chanel are covered), all 13 family
guides (Oriental counted with Amber, as the app reads it; the family
line is set so the whole taxonomy is covered, and Fresh, Chypre and
Fougère are small but name every listed scent), 10
subfamily guides (Aquatic, at 6 recorded, falls short and the one-off
subfamily descriptions stay in Explore), 11 accord guides (prominent
in at least 40 fragrances; Aquatic & marine, at 15, falls short), 4
season guides, 7 occasion guides, 10 vibe guides (at least 40 tagged
and at most two-thirds of the catalogue; Professional and Relaxed fall
short), 6 concentration guides (at least 5 listed), 12 performance
guides (a longevity, sillage or intensity rating listed for at least
15 fragrances and at most two-thirds of the catalogue, so Light
sillage at 17 and Light intensity at 22 are covered), 5 condition
guides, 63 note-pairing guides, 58 comparison pages, 8 seasonal
family guides, 58 note-position guides (at least 40 fragrances in the
tier and at most four-fifths of the note's scents), 30
family-for-occasion guides, 33 family-vibe guides and 9
occasion-season guides (each at least 50 in the overlap, the tag
covering a fifth to three-quarters of the set it narrows) — 560 guides
plus 19 hubs, 579 pages in all, plus twenty redirect stubs (two note
aliases, five retired note-position guides, three merged-brand
guides and ten retired Oriental guides). The
sitemap lists those 579 pages alongside the app, privacy, data
notice, for-brands and submit-brand pages (584 URLs), each page canonicalising to its sitemap URL with
matching Open Graph tags.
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
