# Sillage

[Open Sillage](https://t3hj.github.io/Sillage/)

A fragrance wardrobe for organising bottles from a 2,098-fragrance catalogue
(206 brands, 579 guides and 118 verified bottle photos as of
18 December 2026), finding what to wear and keeping a wear journal.
The live app uses a near-black green, gold and cream theme.

## Interface preview

![Sillage demo](docs/demo.gif)

![Sillage public fragrance explorer](https://raw.githubusercontent.com/t3hj/portfolio-website/main/assets/projects/sillage-current.jpg)

Earlier public explorer capture from 29 October 2026, before the current
theme and catalogue; open the live app for the current interface.

## Use the app

- New here? Try the demo wardrobe: twelve bottles generated from the
  catalogue, clearly labelled as not yours, one tap to clear, and never
  synced or included in backups.
- Add bottles from the catalogue, enter an unlisted fragrance manually, or
  paste a list of names (for example copied from your own shelf elsewhere)
  and confirm the on-device matches before anything is added.
- A first-run checklist on My Collection walks through your first bottle,
  wear and saved scent; it is computed from your data and dismissible.
- Search notes, compare scents and choose daily picks for the weather and occasion.
- Advanced filters on Explore: brand, family, concentration, season, time of
  day, vibe, minimum longevity and trail, year range, shelf (owned, wishlist,
  saved, not owned), your verdict and excluded notes, with any/all note
  matching. Options are counted from the catalogue itself, and when few
  scents carry your selected notes together, closest note matches name the
  notes each near-miss has and misses.
- Leave a verdict on any scent — love it, like it, meh, not for me or want
  to try, with an optional note — so a sampled scent keeps your call even
  when you do not own it. Verdicts tag Explore cards, count in the Journal,
  and join backups and account sync like ratings do.
- Every profile shows computed accord bars (citrus, floral, woody, sweet…)
  derived from its listed notes, family and vibes, with the contributing
  notes named; the comparison table summarises the main accords. They are
  a summary of the profile, not an official breakdown.
- Follow a note: the notes explorer counts every note in the catalogue from
  the profiles themselves and shows the scents built around it, with related
  notes from co-occurrence. Similar scents explain themselves — shared notes,
  family and seasons — with no hand-written links.
- A taste profile in the Journal shows your top notes, families, seasons and
  gaps, computed on your device from your collection, wears, ratings and
  wishlist. Demo bottles never count and the profile is never synced.
- The taste profile can be saved or shared as an image card, drawn on your
  device from the same figures — no account details, dates or journal
  notes, and nothing is uploaded.
- Use your current location after permission, or select a town/manual weather.
- Record wears in one tap from a daily pick or your collection, rate bottles
  and review your journal, with on-device wear insights (most worn, neglected
  favourites, occasion and weather patterns over 30/90 days or all time). An
  optional evening check-in captures compliments, sprays and how long the
  scent lasted; dismiss it and it stays away for the day.
- Open **Data & backup** to download or restore a Sillage explorer JSON backup.
- On iPhone, open in Safari and choose **Share → Add to Home Screen**.

The public app starts with an empty collection. Your bottles, notes, ratings and
wear history save in the current browser/device. Keep backups before clearing site
data. Sign-in is optional via Supabase — without sign-in your data stays on the
device; with sign-in it syncs between devices.
An initial online visit prepares offline collection browsing and manual daily
picks; live weather needs a connection.

Beyond the app, [static fragrance guides](https://t3hj.github.io/Sillage/guides/)
open the catalogue up by note, brand, family, subfamily, accord, season,
occasion, vibe, concentration, performance rating, wearing condition, note
pairing, family-vibe and occasion-season overlaps and side-by-side
comparison. Every figure on a
guide page is counted from the catalogue itself — no invented reviews, ratings
or prices — and pages are only published where coverage is deep enough to say
something real. See [docs/seo-guides.md](docs/seo-guides.md).

## Repository layout

| Path | Purpose |
| --- | --- |
| `explorer/dist/` | Tracked browser source for the live Pages app |
| `explorer/tests/` | Explorer tests |
| `explorer/scripts/` | Restore credited, checksum-verified bottle photos |
| `explorer/server/` | Optional authenticated account-sync integration |
| `scripts/build-explorer-pages.mjs` | Package the explorer for Pages |
| `src/`, `public/`, `tests/` | Original React app, retained for separate development |
| `catalogue/` | Original app catalogue data, import scripts and attribution |

The `dist` folder under `explorer/` is source despite its historical name.
The root `dist/` folder is generated build output and is ignored.
`.gitignore` is a normal Git configuration file: it excludes dependencies,
generated output, credentials and personal backup exports.

## Develop the live explorer

Use Node 24 and Python 3.9+. No npm installation or API keys are needed.

```sh
node --test explorer/tests/*.test.mjs
python3 explorer/scripts/fetch-photos.py
python3 -m http.server 4173 --bind 127.0.0.1 --directory explorer/dist
```

Open http://localhost:4173. See [explorer documentation](explorer/README.md) for
features, data sources, privacy and offline behaviour. A missing or changed source
photo uses the unavailable-photo state rather than an unverified image.

## Build and deploy

```sh
npm run build:pages
```

This copies only the explorer browser files to `dist/client`, adds `.nojekyll`
and rejects a non-empty public collection seed. Server code and personal backups
are excluded. Every push to `main` runs the explorer tests, restores verified
photos and deploys through `.github/workflows/deploy-pages.yml`.

In repository **Settings → Pages**, keep **Source** set to **GitHub Actions**.

## Original React app

The original TanStack Start/React application is retained, but is not the Pages
entry point. Its screens, backup format and data store are separate from the
explorer. For that application:

```sh
npm ci
npm run dev
npm test
npm run build
```

The catalogue refresh workflow updates the original application's catalogue.
Review attribution in [catalogue/NOTICE.md](catalogue/NOTICE.md) before reusing data.

## Privacy and services

Personal collection data is never committed to this public repository. Device
location is requested only after permission; weather/place lookup uses Open-Meteo,
and device area names use BigDataCloud. See the app's data notice for details.
Recommendations run locally. Cross-device sync requires the authenticated server
and database described in [the server integration guide](explorer/server/README.md).

## Review the engineering

The live explorer is the best starting point for a recruiter or contributor:

- [Explorer source](explorer/dist/) contains the browser application and offline assets.
- [Tests](explorer/tests/) exercise recommendations, backups, sync conflicts,
  weather parsing and account-state isolation using synthetic inputs.
- [Pages packaging](scripts/build-explorer-pages.mjs) prevents publishing a
  personal collection seed and excludes the account server from static output.

### Two catalogues, two delivery paths

The scheduled **Refresh catalogue** workflow updates `catalogue/` for the original
React application. It does **not** refresh the catalogue used by the live
`explorer/dist/` application. A successful scheduled refresh is therefore not
proof that the public explorer has new bottles. Review the explorer data and
photo-attribution manifest separately before changing its catalogue.

To verify the live application without downloading dependencies or contacting
weather services:

```sh
node --test explorer/tests/*.test.mjs
npm run build:pages
```

Tests use fixtures; they do not verify today's upstream weather availability.
Use an empty browser profile for screenshots and demonstrate only public
catalogue entries, never a restored personal backup.
