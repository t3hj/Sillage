# Static fragrance guides

The explorer is a single-page app, so without help a search engine only
ever sees one URL. The guides give the catalogue crawlable pages under
`guides/` — one per well-covered note, brand, family and season, plus
hub pages that link to all of them. The app footer links to the hub, and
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
- Longevity, sillage and occasion tags are mostly estimated, so the
  guides do not present them as facts.

## Coverage thresholds

A guide is only published where the catalogue can support real
breakdowns: notes in at least 40 fragrances, brands with at least 15
listed scents, families with at least 9, and the four seasons. At the
2,096-fragrance catalogue that is 87 note guides, 43 brand guides, 11
family guides (Fresh, Chypre and Fougère fall short) and 4 season
guides — 145 guides plus 5 hubs. Thinner subjects stay in Explore
rather than becoming stub pages.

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
