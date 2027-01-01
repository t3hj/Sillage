# Performance, SEO and PWA notes

Measured locally from the shipped files in `explorer/dist/` (gzip level 9,
the compression GitHub Pages serves). No trackers, analytics or paid
services are involved; budgets are pinned by
`explorer/tests/performance-seo-pwa.test.mjs`.

## Critical path (measured 1 January 2027, 2,097 fragrances)

| | Before the split (1,515 entries) | Now (2,097 entries) |
| --- | ---: | ---: |
| Catalogue on first render | 177.6 KB gz (`catalogue-all.json`) | 107,785 bytes gz (`catalogue-index.json`, 857,499 bytes raw) |
| Initial payload (HTML, CSS, JS modules, catalogue index, seeds, photo index, manifest, icon, service worker) | ~291 KB gz | 264,867 bytes gz over 29 files |
| Sequential fetch round trips before first render | 3 (catalogue, then seeds, then photos) | 1 (all in parallel; catalogue preloaded from `<head>`) |
| Service-worker precache | 31 files, fetched sequentially | 55 files, 510,882 bytes gz, fetched in parallel |

The initial-payload budget in the tests is 265,000 bytes gz, so
headroom is 133 bytes: the next first-paint feature must lazy-load or
trim rather than raise the cap. That budget is the render path only.
A first visit also downloads the service-worker precache above after
install (both app icons and the catalogue details file included) and
the details file at idle, so first-visit bytes are the precache
figure, not the initial payload; the precache now carries its own
budget in the tests so it cannot grow unnoticed either. The cap's history is recorded in the test: 268 KB,
raised to 274 KB on 31 December for the note-journey visuals and
first-paint estimated-field flags, then tightened the same
night when photo provenance left the critical path (below). Device
location also moved behind a dynamic import on 31 December (it is only
needed after an explicit tap, or for a remembered device location).
Wishlist-only price history and alerts moved behind a dynamic import
the same night (round 26); the feed is dormant, so first paint no
longer carries price tools nobody can use yet.

Descriptions are the largest detail-only field, and no list, search,
filter or ranking path reads them — so detail-only fields (description,
source link, unused catalogue fields) live in
`catalogue-details.json` (109,939 bytes gz), merged on first profile view or
at idle after first render (skipped at idle under Save-Data). Year and
perfumer stay in the index because the year filter, newest/oldest sorts
and perfumer search read them before details load; popularity stays in
details because choosing that sort explicitly loads them first. The
precache covers the whole offline app, including the privacy, data,
brands and 404 pages and both halves of the split catalogue.

## Cache strategy

- Navigation and code: network-first, cache as offline fallback, so a
  deploy is never mixed with stale code. Cache writes no longer block the
  response.
- Catalogue/seed JSON and bottle photos: stale-while-revalidate, so
  repeat visits render from cache and refresh behind the scenes. The
  catalogue files carry a content version and merge by id; a version
  mismatch keeps the details file "incomplete" so the next profile view
  retries with the revalidated copy.
- APIs, auth routes, other origins and writes are never intercepted.

## Known remaining costs

- View-only modules load behind dynamic imports so they stay off the
  first paint: compare, blind buy, scent calendar, community votes,
  share card, bulk import and device location. The initial-payload
  budget in the tests was not raised for the votes/PWA work; lazy
  loading funded it.
- `photos.json` (17,505 bytes gz) is the provenance manifest: source URL,
  pinned checksum, barcode and match confidence for every verified
  bottle photo. The browser never reads those fields, so first paint
  now loads the derived `photos-index.json` (6,729 bytes gz: path,
  dimensions, credit and licence line only), regenerated from the
  manifest by `scripts/build-photos-index.mjs` and again at Pages-build
  time. The manifest still ships and stays the attribution/checksum
  record; it is just off the critical path and out of the precache.
- Bottle photos are single-size (up to 3600px wide) with lazy loading and
  intrinsic dimensions; resized variants would need a build step in the
  photo restore, which is currently checksum-pinned to the originals.
- The manifest has no screenshots: they must be real captures of the app,
  so add them from a device/browser capture rather than generating them.
