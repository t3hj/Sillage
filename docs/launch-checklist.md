# Sillage public-launch checklist

Status as of 13 December 2026, counts and account state
updated 31 December 2026. Sillage is **public** at
https://t3hj.github.io/Sillage/ — going public was approved on
13 December 2026 and every page is indexable (`index,follow`, canonical
URLs, `robots.txt` and `sitemap.xml`). A faceless brand account
(@sillage.wardrobe) now exists; there is still no monetisation and no
alert channel, and those remain separate decisions, each waiting on
its own explicit go-ahead. This list records what is
done, what is blocked on a decision, and what is still outstanding.

## Done

- [x] **Privacy hardening sign-off** — a
  `strict-origin-when-cross-origin` referrer policy on every page; no
  analytics, advertising or trackers; system fonts instead of a font
  service; the sync client library loads only for a stored session, a
  sign-in return or an explicit sign-in, so a signed-out visit contacts
  no backend. Pinned by `explorer/tests/privacy.test.mjs`, including an
  allowlist of every external host referenced in code (Open-Meteo
  weather/geocoding, BigDataCloud area naming, Supabase sync and its
  client library, credit links). Adding an endpoint fails the suite
  until it is reviewed and added deliberately.
- [x] **Privacy page accuracy** — `privacy.html` describes local-first
  storage, optional sign-in sync, backup export, deleting the synced
  copy, the weather/location requests and on-device share cards.
- [x] **Share cards** — a taste-profile card (collection stats, top
  notes/families/seasons, most worn) drawn on device to a PNG for the
  share sheet or download. No account details, dates, places or journal
  notes; demo wardrobe excluded; nothing uploaded.
- [x] **Local-first data with optional sync** — collection, journal,
  wishlist and ratings stay in the browser unless the wearer signs in;
  sync is per-account with row-level security, and the synced copy can
  be deleted from Data & backup.
- [x] **Backup export/import** with an integrity checksum, plus a
  recovery copy kept before an account copy replaces device data.
- [x] **Offline support** — service worker precaches the app and
  catalogue; account APIs and sign-in pages are never cached.
- [x] **Catalogue contract** — one unified catalogue file (2,097
  fragrances as of 31 December 2026), validated on load, with a weekly
  refresh workflow and
  contract tests that fail if it drifts from its sources.
- [x] **Attribution** — Scento data credited under CC BY 4.0 in the data
  notice; bottle photos credited per profile with checksum-verified
  restores in the Pages workflow.
- [x] **Empty public seed** — the deployed collection starts empty; no
  personal collection, backup or location history is committed.
- [x] **Test suite and Pages build** — `node --test
  explorer/tests/*.test.mjs` and `npm run build:pages` run in the Pages
  workflow on every push to main.

- [x] **Public launch switch** — `noindex,nofollow` removed on
  13 December 2026 after approval; every page carries
  `index,follow`, a canonical URL and a description, the home page has
  Open Graph/Twitter metadata, and `robots.txt` + `sitemap.xml` ship
  with the site. The privacy tests pin this indexable state.
  Note: GitHub Pages project sites serve `robots.txt` under `/Sillage/`,
  which crawlers do not read (only the domain root counts) — the
  per-page robots meta and canonicals are what actually govern
  indexing, and the sitemap can be submitted directly to search
  consoles.

## Blocked on a decision

- [x] **Brand account** — @sillage.wardrobe exists and posts faceless;
  the personal account stays personal.
- [ ] **Monetisation** — no affiliate links, ads or paid tier in the
  app. Awin is approved as a network, but nothing is wired into the
  product. Blocked on approval and on which surfaces, if any, may carry
  commercial links without breaking the private, ad-free promise.
- [ ] **Price-alert channel** — alert evaluation exists and stays
  dormant in the wishlist; there is no email/push channel and no
  retailer feed connected. Blocked on approval of a channel and a feed.

## Outstanding

- [ ] **Retailer feed approvals** — Escentual, Lookfantastic and Cult
  Beauty applications are pending. Parfumdreams and Space NK declined
  (site does not complement the advertiser brand) and are not being
  appealed. Notino via CJ is waiting on tax/bank setup steps. Until a
  feed connects, wishlist prices are the wearer's own observations and
  alerts cannot fire.
- [ ] **Photo coverage** — 134 of 2,097 catalogue entries (6.4%) have a
  verified bottle photo as of 31 December 2026; the rest show monogram
  tiles. The photo-feed matcher runs weekly, but coverage is the weakest
  part of a public
  first impression and needs a feed or licensed source to improve at
  scale. Nothing is added by hand.
- [ ] **Mobile visual check** — layouts are responsive and tested for
  contrast and first paint, but a final visual pass on real devices
  (small Android, iPhone Safari, installed PWA) is still to be done and
  signed off before inviting the public in.
- [ ] **Support route** — feedback currently goes through the GitHub
  repository. Decide whether that is the public support channel or
  whether a dedicated address/form is needed first.
- [ ] **Launch announcement copy** — nothing drafted; depends on the
  brand-account and monetisation decisions above.

## Launch sequence

1. ~~Mobile visual check signed off; photo coverage accepted or
   improved.~~ Photo coverage accepted as-is for launch; the mobile
   visual check is still outstanding above.
2. ~~Remove `noindex,nofollow`, update the privacy tests to pin the new
   state, add robots/sitemap and social-card metadata.~~ Done
   13 December 2026.
3. Create the brand account and announce — still blocked on its own
   decision.
4. Only then consider monetisation surfaces and an alert channel, each
   as its own reviewed change.
