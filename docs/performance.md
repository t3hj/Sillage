# Performance, SEO and PWA notes

Measured locally from the shipped files in `explorer/dist/` (gzip level 9,
the compression GitHub Pages serves). No trackers, analytics or paid
services are involved; budgets are pinned by
`explorer/tests/performance-seo-pwa.test.mjs`.

## Critical path

| | Before | After |
| --- | ---: | ---: |
| Catalogue on first render | 177.6 KB gz (`catalogue-all.json`, 1.36 MB raw) | 86.7 KB gz (`catalogue-index.json`, 859 KB raw) |
| Initial payload (HTML, CSS, JS modules, catalogue, seeds, photos) | ~291 KB gz | ~201 KB gz |
| Sequential fetch round trips before first render | 3 (catalogue, then seeds, then photos) | 1 (all in parallel; catalogue preloaded from `<head>`) |
| Service-worker precache | 31 files, ~318 KB gz, fetched sequentially | 35 files, ~325 KB gz, fetched in parallel |

Descriptions alone were ~42% of the unified catalogue's gzip size, and no
list, search, filter or ranking path reads them — so detail-only fields
(description, source link, year, estimate flags, unused catalogue fields)
moved to `catalogue-details.json` (91.5 KB gz), merged on first profile
view or at idle after first render (skipped at idle under Save-Data). The
precache grew slightly because it now also covers the privacy, data and
404 pages, which previously fell back to the app shell offline.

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
  share card and bulk import. Discovery is the next candidate if
  first-render JS needs to shrink further. The initial-payload budget
  in the tests was not raised for the votes/PWA work; lazy loading
  funded it.
- `photos.json` (11.6 KB gz) ships restore metadata (source URL, pinned
  checksum) the browser does not read; it stays because photo restore and
  the contract tests need it in the same manifest.
- Bottle photos are single-size (up to 3600px wide) with lazy loading and
  intrinsic dimensions; resized variants would need a build step in the
  photo restore, which is currently checksum-pinned to the originals.
- The manifest has no screenshots: they must be real captures of the app,
  so add them from a device/browser capture rather than generating them.
