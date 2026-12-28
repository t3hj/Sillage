# Sillage Explorer

The standalone fragrance explorer lives alongside the original React app. It has
its own source, tests and optional account-state server contract. GitHub Pages
serves this explorer at https://t3hj.github.io/Sillage/ on every push to main.
The original React source remains available for separate development.

The Pages workflow runs the explorer tests, restores checksum-verified bottle
photos where available, and packages only `explorer/dist` into `dist/client`.
Run `npm run build:pages` from the repository root to create that static output.
The public collection starts empty; add bottles or import a backup on your device.
The collection and journal stay device-local unless you sign in — signing in
syncs them through the app's Supabase backend (see Account sync and privacy
below).

## Catalogue

The explorer loads the unified catalogue built from the three sources
(hand-written core, hand-curated extra, generated Scento import — see
`catalogue/README.md`) by `npm run catalogue:unified`, first source winning
on a duplicate id, with a content version and count the app validates
before use. Delivery is split for first paint: `catalogue-index.json`
carries only the fields browsing, search and ranking read and loads first
(preloaded from the page head, in parallel with the seed files), while
`catalogue-details.json` carries descriptions, source links and other
detail-only fields and merges in on first profile view or when the browser
is idle. `catalogue-all.json` remains the full unified file and loader
fallback, and the three source files remain as provenance. Rebuild after
any catalogue change (`npm run catalogue:explorer` then
`npm run catalogue:unified`); the monthly refresh workflow does both
automatically, and the contract tests fail if the generated files drift
from their sources. The service worker precaches both halves (plus the
privacy, data and 404 pages), so the full library works offline after one
online visit; catalogue data is then stale-while-revalidate while code and
navigation stay network-first. Byte budgets are pinned in
`tests/performance-seo-pwa.test.mjs`; see `docs/performance.md`.

## Run locally

Use Node 22.13+ for tests and Python 3.9+ for the static server/photo downloads.
No npm packages, API keys or build step are needed for the browser preview.

```sh
cd explorer
python3 scripts/fetch-photos.py
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open http://localhost:4173. Bottle images are downloaded from credited sources,
verified against pinned SHA-256 checksums, and excluded from git. A changed or
unavailable image receives the photo-unavailable state. Product image rights
remain with the original brands/retailers.

```sh
node --test tests/*.test.mjs
python3 scripts/fetch-photos.py --verify-only
```

## Everyday use

- Search names, brands and notes, filter by setting, and compare three scents.
- Side-by-side comparison (`dist/compare.mjs`, loaded on first use so it
  stays off the first paint): add scents from a search picker without
  leaving the view, or from any card. The summary counts shared and
  unique canonical notes (Ambrox/Ambroxan count once) and pairwise note
  overlap; per-dimension leaders (longevity, trail, intensity, wearing
  range, note depth) are named only on a strict lead, so ties and
  "Not rated" name nobody. Rows cover your own record (collection,
  wishlist, verdict, rating, wears), note journey, computed accord
  mini-bars, weather, occasions, seasons, time of day and vibes, with an
  "only differences" view. A comparison is shareable as
  `#compare=id,id,id`; unknown or extra ids in a stale link drop out.
- Shareable scent links: opening any profile puts `#scent=<id>` in the
  address bar, and **Copy scent link** on the profile shares it (system
  share sheet where available, clipboard otherwise). The link opens that
  profile over Explore; Back returns to the view behind it, closing the
  profile restores that view's address, an old alias resolves to the
  current profile, and a stale link lands on Explore with a plain
  message rather than a guess. Every scent named in the static guides
  links to its profile the same way.
- Advanced search (`dist/search.mjs`): one filter/sort engine behind Explore.
  Included notes match any or all; excluded notes hide a scent; brand,
  family/subfamily, concentration, season, occasion, weather, time of day
  and vibes are OR within a facet and AND across facets; minimum
  longevity/sillage/intensity use the qualitative scale ("Not rated" never
  passes a minimum); year range, shelf (owned / wishlist / saved / not
  owned) and verdict filters use your own records. Facet options are
  counted from the catalogue, so refreshes update them with no manual step.
  Sorts add popularity, year and strength to the curated edit. When few
  scents carry the selected notes together, closest note matches rank
  near-misses by coverage then pyramid depth, respect the other active
  filters, and name the matched and missing notes.
- Blind buy or sample first? (`dist/blind-buy.mjs`, loaded on first use
  like Compare): every scent you do not own is banded lower, medium or
  higher risk — or "not enough to judge yet" — from your own record only:
  bottles you own, star ratings, logged wears and verdicts. Signals are
  named in plain language (familiar notes with the count of your scents
  carrying them, new dry-down notes, notes from scents that missed for
  you, near-duplicates of bottles you have, family familiarity,
  versatility, trail strength, and the price/target you recorded), with
  the closest scents in your record linked. Your own verdict outranks the
  prediction, demo bottles never count, and no percentage or community
  score is invented. Wishlist cards show the band as a pill under a
  triage strip; the full reasoning sits on the scent profile.
- Verdicts (`dist/verdicts.mjs`): your own call on any catalogue scent —
  love it, like it, meh, not for me, want to try — with an optional note,
  separate from star ratings (owned bottles) and the wishlist. Set from the
  scent profile, tagged on Explore cards, counted in the Journal, and
  stored like ratings: localStorage, backups and account sync, as an
  optional field so older backups and payloads still restore.
- Computed accord bars (`dist/accords.mjs`): each profile's accord shape
  derived from its notes (dry-down weighs most, one accord per note),
  family, subfamily and accord-like vibes, shown with contributing notes
  on the profile and summarised in the comparison table. Nothing is
  hand-assigned per fragrance, and the bars are labelled as computed.
- Notes explorer on Explore: browse or search every note in the catalogue
  (456 canonical notes at the current size; true synonyms like Ambrox/Ambroxan and Litchi/Lychee count once), counted from the profiles themselves — no
  hand-maintained note list — then see the scents carrying a note, deepest
  in the pyramid first, with the notes that most often appear alongside it.
  Notes on any scent profile are tappable and lead back here. The popular
  note chips in the filters and daily picks are likewise the catalogue's
  ten most common notes, computed on load.
- Similar scents on any profile are computed from shared notes (weighted
  by pyramid depth), family/subfamily, shared seasons (rarer seasons count
  for more) and vibes, and each suggestion says why: the shared notes,
  kinship and seasons. There are no hand-written similar lists.
- Taste profile in the Journal: top notes, families and seasons plus
  family/season gaps, computed on device from your collection, ratings,
  logged wears and wishlist (owned bottles weigh most; wears are capped
  per bottle). Demo wardrobe records never count, nothing extra is stored,
  and the profile itself is never added to backups or sync payloads.
- See layering suggestions on any scent profile — your own bottles first, then the wider catalogue. Pairs share a base note that holds them together while the second scent adds something fresh up top; nothing is hand-paired, every suggestion is computed from the catalogue's own notes.
- Manage bottles independently of saved discoveries, with duplicate prevention.
- Try a demo wardrobe from the empty collection, daily picks or **Data &
  backup**: twelve bottles generated on device from the catalogue for family,
  season, weather and occasion spread (no hand-maintained list, so catalogue
  refreshes flow through automatically). It is labelled "Demo wardrobe — not
  your bottles", lives under its own storage key outside the collection, and
  never syncs or appears in backup exports. Daily picks and layering use it;
  the journal, ratings and first-run progress do not. Adding a real bottle
  removes its demo twin, replacing the shelf through paste-a-list works the
  same way, and clearing is permanent until re-offered in **Data & backup**
  or the empty-collection state.
- Paste a list of fragrance names to rebuild a wardrobe: matches are worked
  out on device against the catalogue, shown with confidence for review, and
  only confirmed rows are added. Unmatched lines are reported as unmatched
  (kept only if you choose a personal entry); nothing is fetched from other
  sites.
- Use current-location weather after permission, or choose a town/manual scenario.
- Daily picks also weigh the season (from today's date) and the time of day, each as a small +2 tiebreaker on top of weather and occasion fit.
- Log today's wear in one tap from a daily pick or collection card, edit its
  date/occasion/note, filter the Journal and rate bottles. An optional
  evening check-in records compliments, sprays and longevity for today's
  wear; it can be dismissed for the day and never chases older wears.
- Journal insights: most worn, neglected favourites, occasion/weather split,
  streaks and compliment/spray averages over 30/90 days or all time, computed
  on device from your journal — nothing uploaded.
- Scent calendar in the Journal: the month at a glance from logged wears
  only — days with a scent, longest run and most-worn bottle for the month,
  tap a day to see what you wore and jump to it in the journal list. Blank
  days mean nothing was recorded, not that nothing was worn; earlier months
  browse back to your first logged wear, never into the future. The calendar
  module loads lazily with the journal view, off the first-render payload.
- Rank suitable daily picks using scent character, weather, plans, ratings and rotation.
- Sign in with an email link or Google to sync your collection, wishlist,
  journal and ratings across devices; signing in is optional and the app
  works the same without it. Review conflicts and download a recovery copy
  before replacing device changes.
- Install supported home-screen shortcuts and use the collection/manual picks
  offline after an initial online visit. Viewed bottle images are cached as you browse.
  The install offer appears in a slim banner (dismissing it snoozes it
  for a month), installed copies are recognised so they are not offered
  install again, and a waiting update is offered in the same banner —
  checked when the app returns to the foreground or reconnects, applied
  only on request. The manifest declares any/maskable icons separately
  and has no screenshots until real captures exist.
- First visit: a static shell explains the app before JavaScript loads, and
  My Collection shows a dismissible three-step checklist (first bottle, first
  wear, first saved scent) whose progress is computed from your own data —
  nothing extra is stored beyond the dismissal, and it never appears once
  all three exist. Empty collection, wishlist, journal, search, daily-pick
  and layering states each offer the next action.
- The near-black green, gold and cream theme is held to WCAG AA contrast by tests
  (`tests/contrast.test.mjs`): text pairs at 4.5:1 or better, control
  boundaries and chart bars at 3:1 or better, including every monogram
  family ink on its tint.
- Wishlist price intelligence, feed permitting: each wishlist scent can
  carry a feed price history (retailer, size, price, date — machine-observed
  only, never typed in; hand-typed snapshot prices stay separate). Cards show
  the latest feed price, price per ml, the lowest seen and movement since the
  first sighting, and the price-alerts panel fires in-app when a feed price
  hits your target or drops 10%+. No retailer feed is connected yet
  (Escentual / LOOKFANTASTIC / Cult Beauty approvals pending), so histories
  are empty and alerts show as dormant rather than inventing prices. The
  ingest seam is `applyFeedObservations` in `price.mjs`.
- Export/restore versioned backups including wear history, ratings and verdicts.
- Community votes (`dist/votes.mjs`, loaded on first profile view):
  longevity, trail and best-season calls on any scent profile. A vote
  is kept on the device and counts only when signed in — one per
  account, scent and question, enforced by the primary key in
  `server/community-votes.sql` — so results cannot be stuffed.
  Aggregates come only from the server, are anonymous totals, and are
  suppressed below five voters on both server and client: until then
  the profile says "not enough votes yet" rather than showing a
  small or invented number. Offline, signed out, or before the
  migration is applied, the vote waits on the device and the section
  says results are not available yet. Retract by tapping your choice
  again; deleting synced data deletes your votes too.
- Community-lite (`dist/community.mjs`), honest by construction:
  nothing invents reviews, ratings or vote counts.
  Scent of the day on Explore is computed from the date over the
  season-appropriate catalogue pool — the same pick for everyone that
  day, labelled as computed, shareable as text. This-or-that in the
  Journal pairs scents from your own bottles, wishlist and loved/liked
  verdicts; the tally is your own running score, kept on this device
  only (not synced or backed up). Any verdict can be shared as a drawn
  card (your private note never goes on it), and Data & backup exports
  readable Markdown or CSV lists of your shelf, wishlist and verdicts
  with private notes, prices and record ids left out. Demo bottles
  never appear in any of it.

The distribution starts with an empty collection. No personal seed, private notes,
backups, production identifiers or credentials are included. Tests use synthetic
records and identities. Catalogue entries do not establish ownership. The private
hosted version keeps its supplied collection seed separately.

## Account sync and privacy

Static hosting alone remains device-local. Signing in is optional: it turns
on sync and lets community votes count. The live explorer syncs through Supabase — one row per account
in the `sync_state` table, guarded by row-level security so each account only
ever reads or writes its own row, with optimistic revision checks so stale
writes are rejected; conflicting copies require an explicit choice. Sign in
with an email link or Google; the privacy page (`explorer/dist/privacy.html`)
states what is kept and why. Device location, permissions and weather
preferences are excluded from sync. The reference server contract in
`server/state.mjs` (SQLite, same `./api/state` protocol) remains for
self-hosted use.

Weather/town search uses Open-Meteo. Device area names use BigDataCloud only with
a newly obtained device position after permission. There is no background location
tracking. The catalogue combines original repository profiles, credited Scento
data (CC BY 4.0) and sourced brand facts. See `dist/data-notice.html`.

## Installation and offline limits

Serve over HTTPS for installation, or localhost for local development. On iPhone
or iPad use Safari → Share → Add to Home Screen. Other browsers expose an Install
Sillage action when supported. An online visit prepares the offline shell; live
weather and account sync require connectivity. Account APIs, external services and
sign-in pages are never cached. Signing out clears the cached application copy.

The original React app remains separate. Scanning, external database lookup
and fuller Guide controls are outside this explorer. Physical GPS, Safari installation and a real two-device account session
still need testing on those devices.

## Photo-less tiles

Most catalogue entries have no verified bottle photo. Those tiles are
generated from the profile itself: the scent family sets the base colour,
the dominant note group pulls it part-way toward that group's hue, and the
brand initial is captioned with the headline note (`tileFor` in
`dist/engine.mjs`). Nothing is stored or assigned per fragrance, so new
catalogue entries get a tile automatically. Tile ink is held to WCAG AA
contrast on its background for every catalogue entry by
`tests/tile.test.mjs`; verified bottle photos render exactly as before.
