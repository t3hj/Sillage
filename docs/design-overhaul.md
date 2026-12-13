# Design overhaul notes

Why the interface looks the way it does after the design layer
(`explorer/dist/design.css`, loaded after `style.css` and `midnight.css`).

## What the neighbours get right and wrong

- Fragrantica has the deepest catalogue and the most community votes,
  and people still leave it: the recurring complaints are intrusive
  ads and pop-ups, a dated and cluttered interface, heavy pages that
  make laptops work hard, and a mobile experience that lags behind.
  The database is respected; the experience around it is not.
- Parfumo is the usual refuge: a cleaner, calmer, ad-free interface,
  granular note data and a dark mode people like for showing off a
  collection. Its weaknesses are a smaller community, slower additions
  for new and indie releases, and a mobile app that is widely called
  barebones next to its own website.

Sillage cannot out-catalogue either of them, and does not need to. The
gap is a wardrobe-first tool that feels considered on a phone: your
bottles, an explained daily pick, a journal — with nothing shouting
over the bottle. So the design work went on calm hierarchy, readable
type, thumb-sized targets and motion that feels deliberate, rather
than on more chrome.

## Rules taken from platform guidance

- Apple HIG: 44pt minimum touch targets, a clear type hierarchy,
  content before chrome, and motion that is brief, purposeful and
  replaced by stillness under Reduce Motion. Minimum legible text
  around 11pt; the old sheet ran 9–11px labels throughout.
- Material 3: tonal surfaces instead of flat blocks, a bottom
  navigation bar for top-level destinations on phones, and motion
  tokens — short durations for feedback, medium for view changes,
  emphasised-decelerate easing for things arriving on screen.
- Both: respect the person's settings. Reduced motion, reduced
  transparency, increased contrast and forced colours all have
  explicit handling in the design layer.

## What changed

- Type: fluid display sizes, 15px body copy, labels at 11px or above,
  tabular numbers for counts and stats.
- Shape and surface: a 4pt spacing rhythm, 10/14/20px radii, tonal
  card surfaces with hairline borders and layered shadows. The
  midnight / cobalt / lime identity is unchanged, including every
  contrast-tested colour pair.
- Navigation: a sticky glass header with pill destinations on desktop;
  a six-destination bottom tab bar on phones. The older sheets
  declared four, then five, columns for six items, which wrapped the
  last destination onto a clipped second row — fixed, with the
  home-indicator safe area respected. Floating layers (compare tray,
  toast) sit above the tab bar.
- Cards: the bottle stage, name and notes carry the card; family and
  bookmark sit in blurred pills; the compare action is anchored to
  the card foot so rows line up.
- Motion: view fade-and-rise, a short card stagger (capped so long
  lists never queue), hover lift only where hover is real, press
  feedback, a small spring for confirmations, dialog and tray entry,
  insight bars growing from the left, a slow drift on the banner
  artwork and a shimmer on the first-paint skeletons. Transform and
  opacity only; everything stills under `prefers-reduced-motion`.
- Forms: 48px fields, pill search with a visible focus ring, and 16px
  form text on phones so iOS Safari does not zoom on focus.

## Guardrails

- Presentation only: no catalogue, price, collection or behaviour
  changes, and no external fonts or assets. Removing the one
  `<link>` in `index.html` removes the whole layer.
- `explorer/tests/design.test.mjs` pins load order, offline
  precaching, 44px targets, the six-column tab bar, still motion and
  transform/opacity-only keyframes.
- Known leftover: `privacy.html` and `data-notice.html` still load
  only the light `style.css`, so they do not match the midnight app.
  Left alone here to keep this change to one surface; worth a
  follow-up.
