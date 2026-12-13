# Sillage catalogue

Two sources feed the app:

- `data/*.json` — hand-written entries (edit these).
- `imported/*.json` — generated from open datasets by `npm run catalogue:import`
  (currently Scento, CC BY 4.0). Do not hand-edit; re-run the import instead. Hand-written
  entries always win over an imported duplicate. `notes/*.json` holds note descriptions.

`data/*.json` is the source of truth for hand-written data. Each file is an array of fragrances in the
shape of `Fragrance` in `src/data/types.ts`. Files are merged in filename order.

- `npm run catalogue` validates every entry (ids, enums) and
  writes `public/catalogue/catalogue.json` + `meta.json`. `npm run build` and
  `npm run build:pages` run it automatically, and `npm test` validates the same
  data, so a malformed entry fails CI.

The live explorer (GitHub Pages) does not read `public/catalogue/`. It loads
three files from `explorer/dist/`, merged in the browser with hand-written
entries winning over generated ones:

- `catalogue.json` — the hand-written core entries, kept in sync with
  `data/core.json` by hand (edit both together).
- `catalogue-extra.json` — hand-curated additions. Edit this file directly;
  it is not generated.
- `catalogue-scento.json` — generated from `imported/scento.json` by
  `npm run catalogue:explorer`. It drops rows that duplicate a core or curated
  entry and validates the rest. Never hand-edit it; re-run the build instead.

Run the explorer build after every `catalogue:import` — the monthly refresh
workflow does this, so a new Scento snapshot reaches the live explorer instead
of stopping at `catalogue/imported/`.
- The app bundles these files (works offline, first launch) and, when online,
  checks the published `meta.json`; if its `version` changed it downloads
  `catalogue.json`, caches it in IndexedDB and merges it over the bundled data.
  Publishing a new catalogue therefore reaches installed copies without an app
  update.
- Bottles in a user's collection refresh from the catalogue automatically unless
  the user edited them or created them by hand.

## Rules for entries

Write your own short descriptions and limit facts to widely published ones
(brand, launch year, headline notes, perfumer). Do not bulk-copy descriptions,
note pyramids or ratings from Fragrantica, Parfumo or any other proprietary
database. Wearability fields (seasons, weather, occasions, vibes, strength) are
editorial judgements.

## Coverage and contract gate

`explorer/tests/catalogue-contract.test.mjs` runs with the explorer suite
(`node --test explorer/tests/*.test.mjs`, also in CI) and fails if a change
regresses the shipped catalogue: entry counts or verified bottle-photo
coverage below the recorded baseline (1,515 entries, 79 photos at
13 December 2026), a known data gap widening (for example more entries
missing a concentration), a schema or enum violation, a duplicate id, alias
or perfume, the explorer core drifting from `data/core.json`, Scento or
photo attribution going missing, or the public collection/wishlist seeds
stopping being empty. Everything is computed from the shipped files; there
are no per-fragrance lists to maintain. If a deliberate catalogue change
moves a baseline number, update `BASELINE` in that test in the same pull
request so the change is reviewed rather than silent.
