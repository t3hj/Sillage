# Notes, images and data-logic audit — 31 December 2026

Harsh pass over the shipped catalogue (2,098 fragrances), the explorer
logic and the static guides. Everything below was measured from the
shipped files, not estimated. Fixes landed as local commits on
`bottle-max-20261229`; nothing was pushed and nothing was bought.

> Correction, later on 31 December: merging a split house name removed
> one duplicate entry, so the shipped catalogue is 2,097 entries with
> 1,963 monogram tiles, 2,059 profiles carrying estimated guidance and
> 2,031 estimated longevity ratings. The table below is the audit as
> measured before that merge; photo counts (134, 55 licensed, 79
> legacy) are unchanged.

## The uncomfortable numbers

| Measure | Count |
| --- | ---: |
| Catalogue entries | 2,098 |
| Full top/heart/base pyramid listed | 1,863 (88.8%) |
| Opening (top) notes missing | 207 |
| Heart notes missing | 19 |
| Dry-down (base) notes missing | 200 |
| Flat key-note lists, position not given | 191 |
| Profiles with any estimated field | 2,060 (98.2%) |
| Weather/occasion tags estimated | 2,060 |
| Longevity rating estimated | 2,032 |
| Verified bottle photos | 134 (6.4%) |
| Photos with a recorded licence | 55 |
| Legacy photos, licence not recorded | 79 |
| Designed monogram tiles | 1,964 |
| Launch year known | 122 |
| Concentration listed | 1,298 |
| Perfumer recorded | 79 |
| Profiles listing a generic note ("Woody notes" etc.) | 167 |
| Profiles repeating a note across tiers | 143 |

Read that plainly: the note pyramids are mostly real, but almost
every wearing judgement around them (weather, occasion, season,
strength) is estimated, and 93.6% of the catalogue has no bottle
photo. The product must therefore look designed without pretending
to be photographed, and must label estimates where they are used —
not only in a source line at the bottom of a profile.

## What was wrong, and what changed

### Notes visuals (CSS/SVG/text only)

- Detail profiles showed three plain text columns; an empty stage
  read "Not supplied" with no explanation, and flat lists looked
  like a pyramid with two missing tiers. Profiles now show a note
  journey: one band per stage (opening / heart / dry-down), note
  chips dotted by computed accord family, dashed empty bands that
  say the source lists nothing there and nothing is inferred,
  "x of 3 stages listed" / "Incomplete pyramid" / "Position not
  given" badges, and generic source groupings ("Woody notes")
  marked dashed/italic as generic, not specific notes.
- Cards gained journey dots (filled = stage listed, hollow = not
  supplied, dashed = flat), so incompleteness is visible before
  opening a profile.
- The notes explorer gained a counted tier bar (opening/heart/
  dry-down) for the selected note.
- No ingredient photography, no generated bottles, no unlicensed
  imagery anywhere in this work. Colour and type only.

### Guides had zero images and split taxonomy

- All 579 guide pages now carry a hero visual (initial, SVG arcs,
  counted tier bar on note/position guides), monogram tiles in
  scent lists, and a method box that states the estimated-guidance
  share and verified-photo coverage for that page's set.
- Guides counted Cedar and Cedarwood as rival notes (159 vs 380)
  while the app merged them (528). Guides now use the app taxonomy
  for notes, pairings and positions; the old Cedar URL is a
  noindex redirect stub to Cedarwood, excluded from the sitemap.
- Guide count is now 560 guides + 19 hubs + 2 redirect stubs.
  Page-weight cap raised 10k → 11.5k gzipped for the hero,
  monograms and honesty counts (median page ~9k, still no JS,
  no `<img>` on any guide page).

### Data honesty labels

- Estimated-field flags only shipped in the lazy details file, so
  first paint presented estimated ratings as fact. The slim index
  now carries them as a bitmask (`est`, +373 bytes gzipped) and
  labels appear at point of use: weather/occasion headings,
  trail/longevity/intensity/season, estimated descriptions, and
  "guidance estimated" on daily-pick cards.
- Explore states live photo coverage ("134 of 2,098 … the rest
  show a designed monogram tile, never a stand-in bottle") and
  that weather/occasion tags are estimated for most profiles.
- Legacy photos now say "Licence not recorded for this legacy
  photo" in the credit line instead of implying the same standing
  as the 55 licensed photos.
- A "main accord" could be promoted by family/vibe weight alone
  with zero supporting notes (100 profiles). Main accords now
  require a listed note; the bars still show the family signal,
  labelled computed. Common unmapped notes (muguet, orris,
  lavandin, cypriol, pomegranate, ambrofix, coumarin…) now map to
  an accord; unmapped note occurrences fell 728 → 404 of 16,894.
- 35 generated descriptions read "A aromatic/amber…". Template
  and shipped text fixed to "An …"; descriptions remain labelled
  estimated where they are generated.

### Logic bugs

- **Notes explorer alias bug:** Cedar/Ambrox/Litchi/Tiare resolved
  to the canonical note but tier lookup compared raw spelling, so
  157 cedar scents rendered with no tier and the summary lookup
  found nothing for the alias spelling. Fixed to `noteKey`
  everywhere.
- **Search substring false positives:** "sage" found Sauvage,
  "oud" found cloud/loud, "tea" found steamy; "no5", "winter",
  "2015", "date night" and "edt" found nothing. Search is now
  word-prefix with one-edit typo tolerance (never for digit
  tokens, so years match exactly), compact letter+digit matching,
  and seasons/occasions/weather/time/year/concentration
  abbreviations in the search text.
- **Closest note matches** ignored the selected pyramid tier and
  appeared in "any note" mode, where results already are the
  partial matches. They now respect tier (flat profiles excluded
  from tier claims) and only rescue "all notes" searches.
- **Categories orphaned 372 scents:** Aromatic, Fruity and Musk
  belonged to no category tab. Every family now belongs to
  exactly one category (test asserts the partition), and Fruity/
  Musk got their own card tints instead of the Woody fallback.
- **Daily pick ranking:** an occasion-unsuited or heat-cautioned
  scent could outrank a suited one by stacking season/time/note
  points, contradicting "plans come first". Ranking is now
  lexicographic: occasion, then no caution, then weather, then
  score. The scent-of-the-day selection algorithm itself was left
  alone (deferred decision); its headline notes now cover flat
  and incomplete pyramids and never repeat a note.
- **Layering honesty:** 12% of sampled top suggestions claimed a
  dry-down anchor ("Anchored on…") for a heart-only link. Reasons
  now name the link that exists. The owned/catalogue split
  truncated to 6 before splitting, starving one shelf; it now
  fetches 12. Same-house flankers (Sauvage / Sauvage Elixir) are
  no longer layering partners or duplicate slots.
- Defensive guards: ranking/search no longer crash on profiles
  missing weather/occasions/note tiers.

### Budgets, changed openly

- Initial payload budget 268k → 274k gzipped (notes journey
  system + first-paint honesty flags). Catalogue index budget
  unchanged and still met.
- Guide page cap 10k → 11.5k gzipped (above).

## Still true, not fixed here

- **1,964 of 2,098 scents have no verified bottle photo.** Tiles
  are the product look for the catalogue; only licensed sources
  (retailer feeds Sillage is accepted into, Open Beauty Facts,
  Wikimedia Commons) or owner UGC can change that. See
  `docs/photo-coverage.md` for the gap by brand (Armaf 208).
- **79 legacy photos have no recorded licence.** They are credited
  but their licence standing is weaker than the 55 recorded ones;
  replacing or re-licensing them is a provenance task, not a UI one.
- **207/19/200 empty pyramid stages and 191 flat lists** stay
  empty/flat until a source supplies tiers. The UI now says so
  instead of filling gaps.
- **98.2% estimated wearing guidance** is labelled, not removed:
  weather/occasion/strength filters and the daily pick still run
  on estimates for most profiles. Treat rankings as guidance.
- Launch year (122 known), perfumer (79) and gender (38) are too
  sparse to filter or rank on; year search/filter only covers the
  listed minority and the UI says so.
- Search prefix matching still returns rosemary/rosewood for
  "rose" (prefix ambiguity); the exact note chips/filters are the
  precise path.
- Scent of the day can repeat on consecutive days (1 repeat in a
  2027 simulation, 336 unique picks) and its pool shifts when the
  catalogue refresh adds seasonal scents. Selection was left as-is
  per the deferred calendar decision.
- Bottle photo files are not in the repo (restored at deploy by
  `explorer/scripts/fetch-photos.py` with a coverage floor), so a
  local checkout shows tiles even for the 134 photographed scents
  until that script runs.

## Round 25 — beauty, notes and images, 31 December 2026 (late)

Measured from the shipped files at 2,097 catalogue entries. Photos are
unchanged and nothing was invented for them: 134 verified bottle photos,
55 with a recorded licence, 79 legacy photos with no licence recorded,
1,963 monogram tiles. Every photographed entry carries a credit and a
source; one licensed photo (public domain) has no licence URL. Five
licensed photos are recorded as name-only matches, sixteen as exact,
thirty-four as reviewed; the 79 legacy photos record no match
confidence at all.

### What was wrong

- **Subfamily accord was filed by longest word.** "Marine woody" weighed
  as aquatic, "Vanilla Amber" as sweet, "Fresh Spicy" as green, because
  the whole phrase was scanned for the longest stem. Worse, an Oriental
  subfamily (181 profiles) weighed nothing at all while an Amber
  subfamily weighed as amber, although Oriental displays as Amber
  everywhere else. Subfamilies now file under their head word, with
  family names mapping as families do. Woody main-accord profiles fell
  958 → 949 as Oriental subfamilies started diluting woody shares.
- **Gingerbread filed spicy, rosehip floral, lemon sorbet citrus** —
  each by a contained stem, not by what it is. Pinned as overrides.
- **A failed photo index lied.** If `photos-index.json` failed to load,
  every profile claimed "a verified photo is not available for this
  catalogue variant", Explore claimed 0 of 2,097 photographed, and
  owners were asked to offer photos that may already exist. The app now
  says photos could not be loaded, and only same-site paths with
  recorded positive dimensions render.
- **Tier bars renormalised flat listings away.** The notes explorer and
  the note guides divided opening/heart/dry-down by their own total, so
  a note listed mostly with no position still drew a full pyramid bar.
  Flat listings are now a hatched segment in both, and a row in the
  guide breakdown.
- **Guide hero colour was a name hash** (rose washed teal, citrus
  washed purple) and the motif was always gold. Note and accord heroes
  now wash in their accord hue with the accord colour on the motif;
  accord colours live in one exported map, mirrored in `notes.css` and
  pinned by test so app and guides cannot drift.
- **Accord bars were all green/gold** whatever family they showed, the
  selected note chip's motif sat gold-on-gold (citrus measured 1.2:1),
  and the note-chip border was 1.8:1 against the band. Bars carry the
  family colour (all twelve clear 3:1 on the track), selected motifs
  take the chip ink, and the chip border clears the boundary gate.
- **Share cards and cards split spelling variants.** Cedar beside
  Cedarwood counted as two notes on scent-of-the-day and wrapped cards
  and spent two of a card's three note slots. All de-duplicate by
  canonical note now.
- `accordBars` crashed on a bare string where a list belongs, although
  its own compute path already guarded those shapes.

### Still true, not fixed here

- **Accord percentages are false precision.** One accord per note,
  family weight 3, subfamily 2, vibes 1.5 each (vibes estimated for
  most profiles), flat notes silently weighed as heart notes, and a
  note repeated across tiers counted once at its deepest. The top bar
  has no supporting listed note on 24 profiles, 59 profiles have no
  main accord, and the six shown bars can sum to 71% of the profile.
  The section is labelled computed; the numbers still look measured.
- **Debatable filings remain:** oud as leather-and-smoky rather than
  woody, frankincense smoky while resin is amber, sage green while
  clary sage is aromatic, amberwood (39 profiles) amber, fir balsam
  (22) amber. Each is a judgement call, not a stem accident.
- **Two colour taxonomies disagree.** Monogram tile hue pulls neroli
  toward citrus, vetiver toward green, tobacco toward spice and
  lavender toward musk, while their chips file floral, woody, smoky
  and aromatic. Sweet, amber, citrus and the brand gold are four close
  yellows; green and aromatic are close greens. Colour is never the
  only encoding, but it is not one language either.
- **Bottle photos assume white backgrounds.** `mix-blend-mode: multiply`
  on the cream stage tints any scene background and darkens it; there
  is no per-photo background record to blend by. Source framing sets
  bottle scale (aspect ratios run 0.54 to 1.68), at least one reviewed
  photo shows the box beside the bottle while its alt text says
  "bottle", and full-size files (up to 3600×5400) serve 52px
  thumbnails with no `srcset`. Resizing is a derivative the 79 legacy
  photos have no recorded licence for, so it stays undone.
- **79 legacy photos still have no recorded licence** and no match
  confidence. Credits are printed as recorded and never completed by
  guesswork; replacing or re-licensing them is provenance work.

First-paint budget moved 264k → 265k gzipped for this round's logic
(measured 264,894), recorded in the performance test rather than
trimmed out of comments.

## Round 26 — logic, labels and payload, 31 December 2026 (late)

Photos unchanged and nothing invented: 134 of 2,097 verified bottle
photos (6.4%), 55 with a recorded licence, 79 legacy photos with no
licence recorded, 1,963 monogram tiles. Credits remain UNKNOWN, not
maxed; no live check this round.

### What was wrong

- **Similarity scoring rescanned every candidate.** Scoring all 1,515
  merged detail views took 3.3–4.5s alone and failed its 10s gate
  under full-suite load (11.8s). Shared weight now accumulates along
  the inverted note index and vibe/season bonuses are bitmasks;
  reasons rebuild only for shown results. Output is byte-identical
  (same hash over every view's top six, scores and reasons) at
  roughly a third of the time.
- **Flat layering links were tier-bound in the maths.** Round 21 fixed
  the wording, but a flat Vanilla still only linked to a heart
  Vanilla: 85,323 cross-tier pairs were rejected while 63,080 were
  found. A shared note with a flat profile now links wherever it sits
  in the other pyramid (158,245 pairs found; the rest fail the
  bring-something-new or flanker rules), scored as a link, never an
  anchor, and weaker when it runs through the opening alone. Aqva
  Pour Homme and Earl Grey & Cucumber get real flat links instead of
  the same-family top-note fallback.
- **Accord-word search opened on vibe-only matches.** "Spicy" returned
  631 scents with 8 of the top 20 main-spicy; "aquatic" had none of
  its 10 main-aquatic scents in the top 20. Main-accord label matches
  now outrank note-only and guidance matches (name/brand still first):
  spicy, musky, citrus, fruity and smoky top-20s are now all
  main-accord; amber stays name-led, which is correct.
- **Sort labels hid their inputs.** Longevity and trail are estimated
  for 2,031/2,046 of 2,097 profiles and a launch year is known for
  122, yet the sorts read as plain facts. Labels now say computed /
  mostly estimated / year known for few at the point of choice.
- **Accord percentages were false precision.** Exact-looking shares
  (37%) are weights over listed notes, family and mostly-estimated
  vibes. Detail bars, compare, summaries and match explanations now
  label to the nearest five with a tilde (~35%).
- **The sweet motif was a water droplet** — it read as aquatic at
  chip size, and aromatic/green were both leaves. Sweet is now a
  wrapped sweet and aromatic a herb sprig; guide heroes regenerated.
- **The daily pick hid estimated seasons.** 599 of 2,097 season tags
  are estimated and about a third of picks rest on one; the reason
  now says so for that pick. Headline notes dedupe by canonical note.
- **First paint carried dormant price tools.** Price history/alerts
  are wishlist-only and the feed is dormant, yet price.mjs was a
  static import. It loads with the wishlist view now; initial payload
  264,894 → 262,863 gz and the budget tightened back to 264k.

### Still true, not fixed here

- **134/2,097 photos, 79 unlicensed** — the weakest surface and only
  legal exposure, unchanged. Guides still carry no bottle imagery;
  there is no aquatic accord guide (10 main-aquatic scents, below
  threshold) while "aquatic" search returns 37.
- Accord maths still weighs flat notes as heart notes, family 3,
  subfamily 2, estimated vibes 1.5; the top bar has no supporting
  listed note on 24 profiles and 59 have no main accord. Labels are
  honest now; the weights remain a judgement call.
- Search counts still diverge from accord-filter counts by design
  (musky 893 by note/vibe vs 174 main-musky) — relevance is fixed,
  the count itself is not explained in the UI.
- Tile hue and chip accord colour remain two taxonomies (neroli,
  vetiver, tobacco, lavender pull different ways); sweet/amber/
  citrus/gold are four close yellows.
- Owned layering bonus (+10) can starve the catalogue shelf when the
  owned list is large (9 of 200 targets at 60 owned); at demo-shelf
  size it does not bite.

## Round 27 — family merge, keystroke cost and shared text, 31 Dec 2026 (night)

Photos unchanged: 134/2,097 (55 licensed, 79 licence not recorded,
135 photo keys with 1 unavailable). Credits UNKNOWN, not maxed.
620/620 tests, pages build passes, first paint 263,964 gz of 264,000.

- **Oriental and Amber were two families in similarity and layering**
  while the app, search, taste profile and blind-buy merge them:
  154 Oriental profiles got no family bonus against 80 Amber ones
  (subfamilies 181 vs 91), reasons said "both oriental", layering
  paid a contrast bonus between them, and the edition line printed
  an Oriental subfamily raw. One family everywhere now; a source
  placeholder subfamily ("Not supplied", 1 profile) renders as
  missing instead of as text.
- **Layering rescanned every candidate** and its timing gate failed
  under suite load (14.6s). Counts accumulate along the note index;
  output hash identical over all 1,515 merged and 2,097 catalogue
  views, roughly 2.2x faster.
- **Search rebuilt every profile per keystroke.** Normalising full
  text, note sets, main accords and selected facet values for 2,097
  profiles put search plus facets at ~110-175ms a keystroke on
  desktop. Per-profile data is cached under an input fingerprint;
  "musk" search is ~16ms and facets ~30ms, hashes identical.
- **Tile colour counted every substring stem.** Teak Wood pulled
  green (tea), Rosemary pulled floral (rose), Fig Leaf pulled fruit
  and green together. Longest stem wins, as in the accord taxonomy;
  131 catalogue tiles change hue and guides were regenerated.
- **Accord bars were scaled to the top bar** while labels are
  absolute shares, and a 1% bar read "~5%". Bars now scale to the
  share and tiny shares read "<5%" (4 profiles). Peppermint filed
  as spicy and Orange Flower as citrus; compound overrides added.
- **Shared text could be disguised.** Bidi controls in a typed name
  survived onto share/verdict cards and exports, truncation could
  split an emoji, a Markdown export turned a bracketed name into a
  link, and the verdict card repeated Cedar/Cedarwood and ignored
  unavailable notes. All closed; exports and verdicts read Amber.
- **Compare picker matched substrings** ("oud" offered Cloud, "rose"
  offered 79 tuberose-only scents), alias compare links dropped
  their scent, and empty notes counted as a shared note.
- **"Sovage" suggested lovage and sage before Sauvage** because note
  counts swamped name words. Name/brand words rank first now and
  the vocabulary is cached per catalogue.
- **Location asked for a precise fix** then rounded it. It asks
  coarse now, and coordinates are rounded at every external send.
- **Negative limits sliced from the end** in note, closest-match,
  similarity and layering lists (limit -1 returned 722-1,302 rows).

### Still true, not fixed here

- Photo coverage and the 79 unlicensed photos are unchanged, and
  guides still carry no bottle imagery. Guide family pages still
  split Oriental (154) from Amber (80) while the app merges them —
  canonicalisation is a decision, not a silent rename, because the
  Oriental guide URL is published.
- First-paint headroom is 36 gz bytes. The next initial-import
  feature must lazy-load or free real bytes; comment trims are spent.
- Accord weights, search-vs-filter counts, owned layering bonus and
  the two colour taxonomies stand as recorded in round 26.

## Round 28 — offline cache, search words and money labels, 31 Dec 2026 (night)

Photos unchanged: 134/2,097 (55 licensed, 79 licence not recorded,
135 photo keys with 1 unavailable). Credits UNKNOWN, not maxed.
625/625 tests, pages build passes, first paint 263,933 gz of 264,000.

- **Guide redirect stubs purged the offline cache.** Ten published
  stubs (cedar -> cedarwood and kin) are meta-refresh pages without
  the app marker, so the service worker read one as a sign-in gate
  and deleted every cache when an old guide link was followed. A
  refresh stub is now neither a gate nor cacheable.
- **Numbers and single letters were search prefixes.** "5" returned
  Baccarat Rouge 540, Epic 56 and Interlude 53 alongside N°5; "e"
  returned 2,093 of 2,097 scents and "l homme" 686 against 67 for
  "l'homme". They match whole words now ("5" is N°5 alone, "e" is
  the two scents with a standalone e); two-letter prefixes still
  match as you type, and "no5"/"santal33" still work joined.
- **A raw slim-index profile crashed search.** occasionsOf mapped
  over the guidance bitmask number before expandGuidance ran, and
  notesOf spread a string note into single letters. Both read as
  empty now instead of taking the view down.
- **The wishlist total hid its denominator.** One priced item of
  three read "£100.00 at observed prices" and an unpriced list read
  "£0.00 at observed prices". It now says "across 1 of 3 priced" or
  "No prices recorded yet".
- **Out-of-range export ratings crashed Markdown** (repeat(-4) at
  rating 9) and exported "9/5" in CSV. They render unrated now.
- Dead note-link/note-tags/flat-notes CSS (superseded by note chips,
  referenced nowhere) removed; that freed the bytes the fixes spent.

### Still true, not fixed here

- Photo coverage and the 79 unlicensed photos are unchanged, and
  guides still carry no bottle imagery. Guide family pages still
  split Oriental (154) from Amber (80) while the app merges them.
- Guidance saturation is the quiet honesty problem: Evening 96%,
  Casual 94%, Cool weather 98%, Autumn 97% of profiles, so those
  filters barely filter. Estimated labels are honest; the tags
  themselves discriminate weakly.
- Similarity top-sixes can be clone-dominated (Aventus: three Club
  de Nuit Intense Man variants of six). Scores are never displayed.
- First-paint headroom is 67 gz bytes. Small text (9-11px labels,
  ~26px chips) remains a design choice for visual QA to judge.

## Round 29 audit (31 Dec 2026, night)

- **The first-paint budget was measuring the wrong download.** The
  budget test counted only app.js's direct imports, but wishlist.mjs
  imported price.mjs statically for price-history cleaning, so the
  "lazy" price tools shipped on first paint: 263,933 gz counted,
  267,306 actually downloaded. History cleaning now lives in
  wishlist.mjs (price.mjs imports it back), four dead exports came
  out (filterFragrances, personalProfiles, matchesFilters,
  emptyVerdicts — none reachable from the app), and the budget test
  walks the transitive import closure. Honest total 264,596 gz
  against a 265k budget; the 264k figure rested on the false count.
- **Sync carried junk price history verbatim.** makeSyncPayload
  cloned the wishlist raw, so a stored item with 100,000 junk
  history entries validated and synced as-is. The payload now
  normalises the wishlist, and validation bounds each history to
  the 120-sighting cap. A sub-penny feed price also rounded to a
  stored £0.00 sighting, and retailer links could carry
  credentials; both are rejected now.
- **Unknown weather codes invented conditions.** WMO codes were
  matched as ranges, so code 100 read "Thunderstorms" and tagged
  the day Rainy; 52 read "Drizzle". Codes match the exact WMO set
  now, and anything outside it reads as unknown.
- Smaller honesty fixes: accord share labels can no longer print
  "~NaN%" or "~200%", a repeated scent cannot waste a comparison
  slot in a shared link, an invalid insights window falls back to
  thirty days instead of silently emptying the figures, and a
  newline in an exported name cannot forge a Markdown heading.

### Still true, not fixed here

- Photo coverage 134/2,097 with 79 licence-not-recorded, guides
  with no bottle imagery, and the Oriental/Amber guide split are
  unchanged. Credits remain unknown, not maxed.
- Guidance saturation (Evening 96%, Cool 98%) and clone-dominated
  similarity top-sixes are unchanged; both need a product decision
  (tag recompute, diversity cap), not a quiet code change.
- First-paint headroom is 404 gz bytes on the honest count. The
  next initial-import feature must lazy-load or free real bytes.

## Round 30 audit (31 Dec 2026, night)

- **Facet counts crashed on the shipped slim index.** Guidance ships
  as bitmask numbers; tallying a raw profile's seasons/weather/vibes
  threw instead of reading as empty (the app expands first, so this
  was a latent crash for any other caller). String note tiers crashed
  match explanations and were iterated character by character by
  closest-note matching; a non-numeric year put NaN in the sort
  comparator. All read as empty/unknown now.
- **Cache fingerprints collided.** Search and accord bars keyed their
  per-profile caches on comma/newline joins, so ["Vanilla,Musk"] and
  ["Vanilla", "Musk"] shared a fingerprint and an in-place edit kept
  serving stale notes/bars. Fingerprints are JSON now; search plus
  facets measure ~52ms a keystroke on the full catalogue.
- **Accord shares summed past 100%** on 410 profiles (3dp rounding),
  and rounding could promote a 19.96% accord over the main-accord
  threshold. Shares are exact; no profile's main accords changed, so
  guide pages are untouched.
- Smaller honesty fixes: a zero/negative pending-vote limit sent one
  vote instead of none (NaN sent all), vote timestamps stored junk
  verbatim, an invalid date read as Autumn and still produced a
  scent of the day, Markdown export priority/verdict fields could
  forge a heading, ranking/time-of-day crashed or invented a slot on
  junk input, and shelf/bulk-import helpers crashed on null records.
- **First paint paid for its own fixes.** The guards took the honest
  total to 265,304 gz, over the 265k budget. The first-run checklist
  (collection view only) moved behind a dynamic import, a dead price
  export and an unused import/variable came out, and the total is
  264,349 gz — 651 bytes of headroom, more than round 29 left.
- Verified clean: facet counts promise exactly what selecting the
  value delivers (4,208 checks across 16 filter combinations, zero
  mismatches); similarity/layering never return self or duplicates
  for any of the 2,097 profiles; all 506 distinct notes file to an
  accord (the 404 unmapped occurrences in the original audit are
  gone); sitemap, guide titles and hub URLs agree; photos unchanged
  at 134/2,097 (55 licensed, 79 licence not recorded), credits
  unknown, not maxed.

### Still true, not fixed here

- Photo coverage, the 79 unlicensed photos, guidance saturation,
  the Oriental/Amber guide split and clone-dominated similarity
  top-sixes are unchanged; each needs a product decision.
- The service worker precaches the whole offline app (including the
  750KB details file) after install, so "first paint" is not the
  whole first-visit download — deliberate for offline use, but the
  budget name should not be read as total transfer.
- Small text remains (8-11px labels in places); note chips are
  already 44px targets. Visual QA judgement, unchanged.

## Round 31 audit (31 Dec 2026, night)

- **The payload budget still was not counting everything.** The
  manifest and favicon linked from index.html, plus the service
  worker script and its policy import, were outside the measured
  set: the claimed 264,349 gz was really 268,417, over the 265k
  budget. Rather than raise it, account sync moved behind a dynamic
  import — signed-out visits no longer download the sync stack or
  the account endpoints inside it, and the footer stops ending at
  "Sign in to sync" for people who never asked to. Sync loads for a
  stored session, a sign-in return, or when Data & backup opens.
  Honest total now 263,065 gz, 1,935 bytes of headroom.
- **Brand-and-name search buried the scent it named.** Exact name
  ranked first, but "dior sauvage" tied with Sauvage Elixir (both
  merely contained the phrase) and lost the popularity tie-break.
  65 of 2,097 brand-and-name searches opened on a different scent;
  exact brand-and-name now ranks with exact name.
- **Shelf balance paid for every pair.** Close neighbours compared
  all ~45,000 pairs on a 300-bottle shelf (~85ms on the journal
  render). An inverted note index evaluates only pairs sharing at
  least two notes: ~14ms, output verified identical on three
  catalogue slices.
- Wishlist/price helpers crashed on junk records (sort, total,
  lookup, edition match, feed ingest) and the wishlist total let a
  negative or NaN price subtract from the sum.
- Verified clean: guides have no broken internal links (28,599
  anchor links checked; the 10 pages outside the sitemap are
  deliberate noindex aliases with canonicals); licensed photos do
  reach the scent-of-the-day share card through the slim index;
  scent of the day gives 340 distinct picks a year, never the same
  two days running; catalogue 2,097 and photos 134/2,097 (55
  licensed, 79 licence not recorded) unchanged, credits unknown.

## Round 32 audit (31 Dec 2026, night)

- **Ten houses carried two spellings.** Sources split them by accent,
  spacing and punctuation alone (Hermès 10 / Hermes 10, Dolce &
  Gabbana 15 / Dolce&Gabbana 13, Frédéric Malle 16 / Frederic Malle
  8, Lancôme, Chloé, Estée Lauder, JOOP!, Penhaligon's, Fragrance du
  Bois, Viktor&Rolf): 202 raw brand strings for 192 houses, so cards,
  brand sort and guide listings disagreed with the merged brand
  facet about a house's own name, and the README quoted 202 brands.
  The catalogue builder now rewrites each house to its commonest
  spelling (a tie keeps the accented form); catalogue, guides, photo
  credits and health figures regenerated. 192 brands everywhere.
- **Every profile view downloaded the sync stack.** Community votes
  and photo submissions imported two constants from supabase-sync.mjs,
  dragging the whole account-sync module (~3.2k gz, account
  endpoints included) into every scent profile, signed out included —
  the round-31 lazy boundary stopped at the front door. The
  constants live in backend.mjs (564 gz) now; profile views save
  ~2.6k gz and signed-out visits never fetch the sync module.
- **Rotation forgot wears after a delete and re-add.** Wear rows
  were attributed by bottle record only, so re-adding a deleted
  scent read "never worn yet" while insights and the profile counted
  its journal wears. Wears now attribute to the scent when the
  bottle record is gone; wears of scents no longer owned stay out.
- Blind-buy read ratings only from the bottle record, so a 1-star
  rating stored on the catalogue profile put that scent on the
  positive side as "on your shelf"; it now reads both, validated
  1–5 like every other surface.
- The privacy page promised a "complete backup"; the file never
  contained community votes or device coordinates (deliberately).
  It now lists what the backup holds and what it leaves out.
- Verified clean: every facet count (brand, family, concentration,
  season, occasion, weather, time, vibe, accord, and brand under a
  query) equals its filter result across the catalogue; guide title
  counts for all brand and note pages recompute exactly from the
  catalogue, with lists honestly labelled as a 72-scent sample;
  layering reasons name real shared dry-down anchors and genuinely
  new notes (sampled across the catalogue), every scent gets
  layering and similarity results; similarity has no self or
  duplicate hits. Catalogue 2,097, photos 134/2,097 (55 licensed,
  79 licence not recorded), credits unknown, unchanged.
- Payload, honestly: first paint 263,677 gz (level 9, transitive
  closure plus shell files; 1,323 bytes of headroom — the brand
  spellings and the backend module name cost ~600 of round 31's
  headroom). The service-worker precache is 503,630 gz over 55
  files: that, not first paint, is the first-visit total once the
  offline copy installs.

## Round 33 audit (31 Dec 2026, night)

- **The same scent kept splitting by record and by old id.** Round 32
  fixed rotation after delete/re-add, but the worn-this-month
  headline, the journal headline figures, the scent calendar's
  most-worn, the wrapped card, list exports and this-or-that still
  counted by bottle record or canonical id only: a re-added bottle
  read "not worn yet" in the headline while its scent row counted
  the wears, a verdict under a profile's old id vanished from the
  export, and wears under old and current ids were two scents on the
  wrapped card. All now attribute to the scent; the calendar counts
  distinct scents and says so.
- **Junk ratings hid real ones, and printed as stars.** A stored 9
  under the bottle id hid a real rating under the profile id in
  insights and exports, and the scent-of-the-day card clamped 9 to
  five stars (4.5 printed as a rating nobody gave). One first-valid
  1–5 lookup now serves insights, exports, share cards and the
  compare personal line.
- **Stray record fields travelled.** A record imported from a backup
  kept every field it arrived with — coordinates, stray objects —
  through backups and account sync, and an empty or `__proto__` id
  passed validation with unbounded list fields. Records are
  whitelisted on the way into a backup or the account copy, ids must
  be real, and list fields are capped.
- **A cheaper shop announced a price drop.** Movement and drop
  alerts compared across retailers: £80 at a second shop after £100
  at the first fired "down 20%". Movement now stays within one
  retailer and size; the lowest sighting still spans retailers.
- **Silent caps and a blocked correction.** Paste-a-list dropped
  lines past 300 and over-long lines without a word; the preview now
  says what was not matched. A typo returning a few wrong hits
  ("sovage" finds the one lovage note) never reached the
  did-you-mean, which only showed at zero results; it now shows
  beside near-empty results too. The privacy page and backup dialog
  claimed location simply stayed on the device; they now say a
  chosen town travels only in a downloaded backup, never synced,
  and device coordinates never travel.
- Verified clean: 587 guide pages (577 indexable, 10 redirect
  stubs), sitemap lists every indexable guide once, no broken
  internal links, no duplicate titles, the 558-guide claim is the
  subject guides (hubs and index excluded); every one of the 506
  distinct notes maps to an accord, no profile has an empty note
  pyramid; design.css overrides hold 44px tap targets; bottle
  photos are fetched in CI with a coverage floor, not committed.
  Catalogue 2,097, photos 134/2,097 (55 licensed, 79 licence not
  recorded), credits unknown, unchanged.
- Payload, honestly: first paint 264,871 gz — the fixes above cost
  ~1.2k of the 1,323 bytes of headroom and briefly bust the 265k
  budget before comment trims. 129 bytes remain: the next
  first-paint feature needs a lazy boundary or a budget decision,
  not another squeeze.

## Round 34 audit (31 Dec 2026, night)

Fresh angles: blind-buy evidence, compare honesty, price-feed
accounting, stray fields beyond records, journal salvage, alias
attribution in calendar/rotation/bulk import, share-card licence
gate, keystroke cost measured on the real catalogue.

- **Blind buy trusted junk and demo evidence.** A stored 9 under the
  bottle id hid a real 1-star rating under the profile id, so the
  hated scent counted as positive evidence and "closest in your
  record". Demo wears counted in the basis, a verdict or wear filed
  under an old id was invisible, junk verdicts counted in the basis,
  and three "Summer" tags read as three seasons of wearing range.
  All fixed; ratings go through the same first-valid lookup as
  insights and exports.
- **Stray fields still travelled — via journal and wishlist.**
  Round 33 whitelisted records; a `secretLocation` on a wear entry
  and a stray wishlist field still rode backup export, restore and
  sync verbatim. Both are whitelisted now, a £0 typed price reads
  as unrecorded, and collection changes are capped at the backup
  format's limits (5,001 added bottles once exported a file restore
  rejected, and an oversized removed list was dropped whole).
- **One damaged wear discarded the whole journal.** Loading ran
  the strict validator and emptied everything over a single invalid
  entry or junk rating. Normalising now salvages the valid wears
  and ratings; strict validation still guards backup and sync.
- **Attribution, remaining surfaces.** Insights counted demo
  bottles as neglected favourites and split most-worn across old
  and current ids; the calendar and rotation did the same split;
  bulk import pre-ticked a bottle already owned under an old id;
  this-or-that standings dropped wins filed under an old id;
  eligible owned profiles duplicated a scent when the current id
  came first. All merge by scent now.
- **Honesty smalls.** Compare shared seasons split on case and
  wearing range counted repeats; a tied closest pair was named as
  one winner. Verdict exports omitted the concentration, so twin
  editions were indistinguishable. A seasonless scent of the day
  claimed a season pool. A share-card photo needed only any string
  in the licence field ("banana" passed) and accepted credential
  URLs; wrapped notes were capped at the first 12 pyramid notes.
  Price-feed sightings applied at the 120 cap counted as ignored,
  retailer spellings duplicated, an infinite target triggered, and
  a broken clock let future sightings in. A pending vote could be
  dropped by the local cap ahead of synced records.
- Verified clean: catalogue facet values are canonical (no case
  variants or duplicate tags in the shipped data, so facet counts
  promise what filters deliver); README and data-notice counts
  hold (2,097 catalogue, 192 brands, 558 subject guides, 587 guide
  pages, 134 photos = 55 licensed + 79 licence not recorded,
  credits unknown).
- Payload and speed, measured: first paint 264,702 gz, 298 bytes
  of headroom (comment compression paid for the fixes and left
  more room than round 33's 129). On this machine search is
  ~39ms and facets ~57ms per call over 2,097 profiles; facets are
  debounced in the app, search is not. Similarity ~3ms, layering
  ~1.5ms. No cache change made: profile fingerprints are only
  ~4.5ms of the search cost and guard the details merge.

## Round 35 audit (31 Dec 2026, night)

Fresh angles: account-change integrity, consent packets, deletion
honesty, identity collisions, guidance wire format, facet spelling
merges, cleared-field resurrection, demo crowding of backup caps.

- **Pending votes changed account with the session.** Merging the
  server copy under a new owner re-owned unsent votes cast under the
  old one, ready to flush as the new account. They now settle as
  local records, and a flush stops if the session changes hands.
- **A brand packet outlived its form.** Editing after building kept
  the old packet downloadable, permission ticks included. Editing
  voids it. Asset/credit links must be plain public addresses
  (loopback/private/link-local rejected), emails are bounded, and
  bidi controls never reach the packet.
- **Deletion lied twice.** Account-data deletion deleted votes and
  photo submissions before the sync row, then reported "nothing has
  changed" when the row delete failed; the row now goes first and
  partial deletion is reported as partial. A UGC upload whose record
  insert failed left bytes in private storage while the UI said
  nothing was uploaded; the bytes are removed, or the failure says
  they remain. The blob's own size/type are trusted over the numbers
  beside it, and owner/file ids are path segments, not path syntax.
- **Publishable meant flags only.** A hand-built UGC record with a
  GIF format, no reviewer and negative dimensions was publishable,
  and its photos.json entry accepted credential URLs, traversal
  paths, impossible dates and a javascript: source. All gated now;
  approving an incomplete record is refused. The detail credit line
  had the same "banana" licence hole round 34 closed on share cards.
- **Identity collisions.** A current id lost to another profile's
  alias in findProfile and scent links; similarity listed a scent
  under its old id as similar to itself; this-or-that could pair a
  scent with itself. Canonical id wins everywhere now.
- **Guidance wire format.** A negative estimated/guidance bitmask
  decoded as every field; junk estimated names passed through;
  wearing guidance could overwrite a profile's id, name and notes;
  junk personal signals (rating 99, infinite compliments) inflated
  daily picks and printed as fact. All sanitised.
- **Attribution, remaining surfaces.** Rotation took the maximum
  rating across a scent's ids, hiding a 1-star call behind a stale
  5, and split occasion tallies on case. Taste missed alias ratings
  and top-priority case, and split seasons on case in labels and
  gaps. Facet counts split every spelling the filter merges
  (Summer/SUMMER were two rows of 1 delivering 2). A verdict filed
  under an old id was invisible on cards and the detail view.
  Duplicate checks missed a bottle owned under its old id. Exports
  missed alias ratings and blank-brand fallbacks; string note tiers
  read as one-letter notes.
- **Storage integrity.** Clearing a collection field resurrected the
  seed value on merge, and stray edit fields reached the shelf.
  Demo bottles crowded real ones out of the 5,000 backup caps.
  The sync payload this device built could fail its own validator
  (duplicates), and stray fields rode the account copy. Edits made
  while a sync conflict sat open were silently replaced by choosing
  the account copy; that choice now warns once first.
- **Place and weather shapes.** Bidi controls in place names, junk
  field types from geocoding, string precipitation inventing a
  Rainy tag, and a bogus day key all passed; cleaned now.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 587
  guide pages, 134 photos = 55 licensed + 79 licence not recorded,
  credits unknown).
- Payload: first paint 264,931 gz, 69 bytes of headroom. Comment
  compression paid for this round's first-paint fixes; the budget
  question (raise, or move a module lazy) is still Tehj's call.

## Round 36 audit — Fri 1 January 2027 (overnight)

Fresh angles: identity collisions on the remaining surfaces,
estimated-label honesty in guides and blind-buy signals, print and
forced-colours rendering, first-visit byte accounting, privacy copy
against the share cards that actually exist. Every fault reproduced
before fixing. 698/698 tests, build:pages passes.

- **Canonical id lost on four more surfaces.** Compare links, the
  scent calendar, wear insights and rotation each let another
  profile's alias claim a current id, merging two scents into one
  row. Current ids are filed last and win everywhere now. A scent
  also compared with itself (100% overlap, leaders against itself);
  comparisons dedupe by id. Alias-filed ratings were missed by
  insights' neglected favourites and the blind-buy taste sets.
- **Season guides buried their estimated share.** Every other
  guidance guide leads with it; seasons left it in the methodology
  box while the docs claimed otherwise. The lead and stat card now
  carry it (summer: 553 of 1,425), and occasion-season guides name
  both tags' estimated counts, not only the occasion tag's.
- **Blind-buy signals presented estimates as ratings.** "Rated for
  3 seasons and 5 kinds of day" counted Work/work/WORK as three
  kinds of day and never said the guidance was estimated; the
  very-strong-trail warning hid its estimated rating too. Spellings
  merge and estimates are labelled.
- **Print was cream on white.** Neither the app nor the 587 guide
  pages reset the near-black theme for print, so a printed page
  dropped its background and kept cream text. Both now print dark
  on white; guides also survive forced colours. The guide page
  weight cap (11.5k gz) held after tightening the new rules.
- **First-visit bytes were understated.** The performance doc
  quoted a stale index size, payload, file count and precache, and
  the precache (509,378 gz over 55 files, icons and details
  included) had no budget at all. Figures corrected, precache
  budgeted under 520k, and the doc now says plainly that the
  265k budget is the render path, not first-visit bytes.
- **Privacy copy named one card of three.** "Taste-profile share
  cards … no dates" while scent-of-the-day cards carry the wear
  date by design. The page now names all three cards and the date.
- **Exports and junk shapes.** The CSV list dropped a bottle's
  family once it was rated (Markdown kept both); calendar wear
  figures printed 10,000 compliments and 999 hours from junk
  records; search suggestions, the first-run checklist and profile
  detail helpers threw on junk rows/options/tiers. All stand now.
- Verified clean: facet counts deliver what they promise on every
  field; guide links, canonicals, titles and sitemap agree (10
  redirect stubs aside); counts hold (2,097 catalogue, 192 brands,
  587 guide pages, 134 photos = 55 licensed + 79 licence not
  recorded, 1,963 monogram tiles, credits unknown, not maxed).
- Payload: first paint 264,943 gz, 57 bytes of headroom. Print
  rules were paid for with comment compression, not a budget raise.

## Round 37 audit — Fri 1 January 2027 (overnight)

Fresh angles: spelled-out concentrations in search and paste
import, placeholder data in the shipped catalogue, focus-indicator
contrast by specificity, offered-photo preparation on phone
canvases, house abbreviations in paste import. Every fault was
reproduced before fixing; 705/705 tests, pages build passes.

- **A spelled-out concentration read as name words.** Search for
  "dior sauvage eau de toilette" opened on Eau Sauvage, whose name
  holds "eau"; paste import matched the same line to Eau Sauvage
  strongly and pre-ticked. The phrase now scores against the
  concentration in both: search weights the edition named (an
  unrecorded concentration, read from the name when the field is
  missing, is neither rewarded nor punished), paste import strips
  the whole phrase from core tokens. A concentration carried only
  in the name (Homme Cologne, Aventus Cologne — no field) counts
  too, or it tied at 100 with the edition a paste named.
- **A placeholder stood in for a subfamily.** Burberry Hero Parfum
  shipped with subfamily "Not supplied": printed as scent
  character on the card and edition line, offered as a family
  facet value, matched by search. The pipeline now drops source
  placeholders; missing stays missing (471 profiles carry no
  subfamily). Catalogue regenerated (version cf4862c2ca69) and
  guides regenerated for the new version stamp (577 pages, the
  stamp only).
- **The focus outline some elements got was 2.44:1.** The
  :where() rule in design.css is the only focus style summary and
  [tabindex] elements receive, and it named the forest green on
  the near-black background — under the 3:1 non-text gate. It is
  gold now (9.79:1), pinned by the contrast test.
- **Offered photos were drawn at full size.** A 48MP phone photo
  exceeds mobile canvas area limits, so preparation failed, and
  its re-encode could pass the 15MB upload cap. Preparation now
  scales the longest side to 2400px and reports the scaled
  dimensions; smaller photos are untouched, nothing upscales.
- **House abbreviations pasted from shelf lists matched nothing.**
  "YSL Libre" and "MFK Baccarat Rouge 540" are found by search
  through profile ids but paste import left them unmatched;
  "PDM Layton" matched nowhere. The three abbreviations expand
  in paste import.
- Verified clean: exact brand-and-name search opens on the scent
  named for all 2,097 profiles (top three); CSV export already
  neutralises formula-leading cells; weather codes are the WMO
  set, unknown codes read as unknown; insights exclude future and
  impossible wears; manifest icon and og-card dimensions match
  their declarations; fallback catalogue files agree with the
  index on ids and fields. Counts hold (2,097 catalogue, 192
  brands, 587 guide pages, 134 photos = 55 licensed + 79 licence
  not recorded, 1,963 monogram tiles, credits unknown, not
  maxed).
- Payload: first paint 264,867 gz, 133 bytes of headroom; the
  search fix was paid for with comment compression in search.mjs,
  not a budget raise. Precache 510,882 gz over 55 files.

## Round 38 audit — Fri 1 January 2027 (overnight)

Fresh angles: house initials in search and paste import,
did-you-mean suggestions beside prefix results, comparison tie
wording, per-keystroke search cost, guide list ordering copy.
Every fault was reproduced before fixing; 710/710 tests, pages
build passes.

- **House initials found nothing unless the id spelled them.**
  "PDM Layton", "TF Noir Extreme" and "CDG Wonderwood" returned
  zero results; YSL/MFK/TF only worked where a profile id carried
  the abbreviation. Brand initials are searchable text now, so
  pdm/tf/cdg/jpg/hb/ga all land on their house. Paste import
  expands JPG, TF and CDG the same way (CDG was unmatched, JPG
  and TF weak at 56).
- **A word still being typed got a correction.** "layt" opens on
  Layton by prefix, yet the suggestion slot beside the results
  offered "lait"; "pegasu" offered legasi and peau. A prefix of
  a catalogue word is not a typo and is no longer corrected;
  "sovage" still suggests Sauvage.
- **Search retested every token for digits.** The digit test and
  the one-edit check ran per token per profile per keystroke:
  search 30–54ms and facet counts 96–144ms on the test machine.
  Hoisted per word with a length prefilter, the same queries run
  6–16ms and 32–39ms, with identical results.
- **A level comparison never said level at what.** "Level:
  Sauvage and Bleu de Chanel" hid the shared rating; it now
  reads "Level at Strong longevity: …", without borrowing one
  scent's estimated flag for both.
- **Brand guides claimed the wrong order.** All 93 brand pages
  said their scents were "A–Z by brand" on a single-brand page;
  the list is A–Z by name and says so now. Regeneration touched
  only those 93 pages, one line each.
- Verified clean: every facet count delivers exactly what it
  states across all nine facets; all 28,040 guide scent links
  resolve to catalogue ids with no duplicates in any list;
  similarity over 400 profiles never returns the scent itself or
  a duplicate; accord shares never pass 100%; monogram tile ink
  clears 10.5:1 and accent 3.8:1 at worst; precache lists no
  missing file and no shipped module is left out of it; sorts
  are total orders. Counts hold (2,097 catalogue, 192 brands,
  587 guide pages, 134 photos = 55 licensed + 79 licence not
  recorded, 1,963 monogram tiles, credits unknown, not maxed).
- Payload: first paint 264,961 gz, 39 bytes of headroom; the
  initials fix was not paid for with a budget raise. Precache
  511,141 gz over 55 files.

## Round 39 audit — Fri 1 January 2027 (overnight)

- **Shelf shorthand only worked in one search box at a time.**
  Explore had house initials, but "dolce and gabbana" found 2 of
  the house's 28 scents, "d&g light blue" found the D & G
  flankers and not Light Blue, "one million" missed 1 Million,
  and BR540 / ADG / Chanel N5 found nothing. The collection
  search, comparison picker and journal search knew none of it,
  and the journal's "Bottle, brand or note" filter never read
  fragrance notes at all. One alias helper now feeds all four:
  house initials, "and" for an ampersand house, name initials
  with prefixes and number (BR540, ADG, CDNIM), the joined name
  (N5, Santal33) and number words both ways. ADG also matches
  Acqua di Gioia by initials; ranking keeps Acqua di Gio first.
- **Word order decided the top result.** "aventus creed" opened
  on Aventus for Her, "sauvage dior" on Eau Sauvage and
  "le male jpg" on Le Male Le Parfum. Exactness is a token set
  now, not a brand-then-name phrase.
- **Paste import punished ordinary shelf lists.** "D&G Light
  Blue" matched D & G Light Blue Forever, BR540 and ADG Profumo
  matched nothing, "Creed Aventus 100ml" dropped a certain match
  to "check", "Le Male Le Parfum" was weak under Le Male Elixir
  and "Chanel No 5" scored 67 against N5's 100. Sizes,
  quantities and decants are noise now; exact core names are
  certain unless a named concentration separates editions.
- **Note synonyms found nothing.** Muguet and litchi are counted
  as Lily of the Valley and Lychee everywhere except the notes
  explorer search, which now resolves them.
- Counts hold (2,097 catalogue, 192 brands, 587 guide pages,
  134 photos = 55 licensed + 79 licence not recorded, 1,963
  monogram tiles, credits unknown, not maxed). Sitemap lists
  581 URLs; the 10 guide pages absent are the noindex redirect
  stubs. No duplicate note within a tier anywhere; 143 profiles
  repeat a note across tiers, which is a real pyramid shape.
- Payload: first paint 264,958 gz, 42 bytes of headroom, paid
  for by shortening first-paint comments, not a budget raise.
  Precache 512,084 gz over 55 files.

## Round 40 audit — Fri 1 January 2027 (overnight)

- **A malformed account copy crashed its own validator.** A
  damaged server row with a string or object where records,
  wishlist or journal entries belong threw inside
  validSyncPayload instead of reading as invalid, so sync could
  not say the copy was rejected. It returns false now.
- **A level wearing range borrowed the first scent's split.**
  Two scents level on breadth with different make-ups read
  "Level at 3 occasions · 1 seasons · 1 weather settings" for
  both. A tie is level at the total now; a winner names its own
  split with singulars right.
- **Demo wishlist entries rode the export and the pool.** Demo
  bottles were stripped everywhere, but a demo wishlist item
  exported as the wearer's own and entered this-or-that.
- **The blind-buy basis undercounted the shelf.** Bottles with
  no catalogue link counted as no bottle in "N bottles you
  own", and wears split between the bottle record and its
  catalogue profile counted only the larger half. Both add up
  now; one wear still counts once.
- **Shelf gaps claimed more than the linked shelf proves.** A
  manual bottle with no wearing guidance could not answer an
  occasion, yet the line read "nothing for gym". It says
  "among linked scents" while unlinked bottles exist.
- Verified clean: every facet count delivers exactly its stated
  number across 12 filter scenarios on the real catalogue; all
  506 distinct notes file to an accord; similarity and layering
  over all 2,097 profiles never return the scent itself or a
  duplicate slot (three same-name twin pairs are distinct
  concentrations and may both appear); accord shares sum to
  100%. Counts hold (2,097 catalogue, 192 brands, 587 guide
  pages, 581 sitemap URLs, 134 photos = 55 licensed + 79
  licence not recorded, 1,963 monogram tiles, credits unknown,
  not maxed).
- Payload: first paint 264,929 gz, 71 bytes of headroom, paid
  for by shortening first-paint comments, not a budget raise.
  Precache 512,296 gz over 55 files.

## Round 41 audit — Fri 1 January 2027 (overnight)

- **Recency counted clock hours, not calendar days.** A wear
  logged late on 11 December read as 20 days since early on
  1 January, so a 21-day due-next bottle stayed hidden; a wear
  30 calendar days ago could sit inside the 30-day insights
  window while the neglected line disagreed. The journal is
  day-granular everywhere else (one wear per bottle per day,
  streaks, the scent calendar), so days-since, last-7, last-30
  and the insights window count calendar days now: a 30-day
  window is today and the 29 days before it, at any hour.
- **Yesterday's weather read as today's.** A snapshot fetched
  at 23:30 was still "fresh" at 01:30 under the three-hour age
  cap, carrying yesterday's daily low/high under a "Today"
  label and yesterday's day key into recommendations. Fresh
  now also means the snapshot's date is today at the place
  itself, judged in the place's timezone, not the device's.
- **The evening check-in prompted for demo wears,** and threw
  on a journal whose entries were not a list. Demo wears are
  stripped everywhere else; they are here too. A record with
  no stated product type also refused wear logging while every
  other surface reads an unstated type as fragrance.
- **An old feed low read as a price "now".** The wishlist card
  marked the lowest sighting "(now)" however long ago it was
  seen, and a triggered alert never said when its price was
  seen. The summary carries the sighting's age in days; the
  card says "(today)" only for a sighting seen today, and the
  alert line names the seen date. The feed is still dormant.
- Verified clean: the scent calendar's longest run crosses
  the year boundary as one run (30–31 Dec + 1 Jan reads 3 in
  both months); calendar-day maths holds over leap day.
  Counts hold (2,097 catalogue, 134 photos = 55 licensed + 79
  licence not recorded, 587 guide pages, credits unknown, not
  maxed). Daily pick untouched.
- Payload: first paint 264,920 gz, 80 bytes of headroom, paid
  for by shortening first-paint comments, not a budget raise.

## Round 42 audit — Fri 1 January 2027 (overnight)

- **The wrapped card threw on a junk journal.** Demo stripping
  passes non-objects through untouched, so a corrupt journal
  value crashed the card builder on `.entries` while every
  other builder stood on junk. It reads as an empty journal now.
- **A layering plan could name a scent "undefined",** and a
  four-minute wear read as "still noticeable after about
  0 hours" — the personal average rounded a positive figure
  to zero. Nameless profiles get no plan; a positive average
  never prints as 0.
- **Three indexes never noticed a grown catalogue.** The
  similarity, layering and suggestion-vocabulary caches keyed
  on array identity alone, so a profile pushed into the same
  array stayed invisible to all three (the notes index already
  guarded on length). All three check length now. In-place
  note edits on an existing profile are still invisible to
  every cache; nothing in the app does that today (the details
  merge carries no notes), so it is recorded, not fixed.
- **A season gap hid the wishlist it counted.** The taste
  profile's shelf is owned plus wishlist, and the family gap
  said so, but the season gap said "nothing on your shelf" —
  a wishlist-only shelf was told its own bottles did not count.
- **Paste matching threw on junk inputs** (non-array catalogue
  or owned list, brandless profiles) while the record builder
  beside it guarded the same inputs. It guards them now.
- Verified clean: junk-input sweep over the derived-claim
  modules (no other throws, NaN or "undefined" strings);
  in-code figures recount exactly (599 estimated season tags,
  593 popularity ranks, Humid 8 / Dry 5 / Rainy 530). Counts
  hold (2,097 catalogue, 192 brands, 134 photos = 55 licensed
  + 79 licence not recorded, 587 guide pages, credits unknown,
  not maxed). Daily pick untouched.
- Payload: first paint 264,905 gz, 95 bytes of headroom; a
  comment trim paid for the cache guards, not a budget raise.

## Round 43 audit — Fri 1 January 2027 (overnight)

- **A concentration abbreviation ranked name initials above the
  concentration.** "edt" opened on Esprit du Tigre (Eau de Parfum,
  initials EDT), "edp" on Eau De Pamplemousse Rose (no concentration
  listed) and "edc" on Eau de Campagne: the abbreviation scored as
  an alias while a real bottle of that concentration scored
  nothing for it. It scores against the concentration field now,
  "sauvage edt" opens on Sauvage EDT rather than Eau Sauvage, and
  the one Eau de Parfum Intense profile is findable by "edp".
- **Five note guides counted two spellings without saying so.**
  Cedarwood 528 includes the pyramids that say Cedar (371 list
  Cedarwood); Lily of the Valley/Muguet, Ambroxan/Ambrox,
  Lychee/Litchi and Balsam of Peru/Peru Balsam likewise. Brand
  guides already disclose merged house spellings; note guides do
  now, and only those five pages changed on regeneration.
- **An empty search blamed the query when filters hid the match.**
  "sauvage" under a season filter or a category tab read "may be
  unlisted" and offered a manual add — a duplicate of a listed
  bottle. The empty state names the filters when any are active.
- Verified clean: 954 facet counts across 16 scenarios each
  deliver exactly their stated number; guide internal links,
  sitemap (581 URLs), JSON-LD and one-h1-per-guide (10 redirect
  stubs excepted) all hold; every dialog carries its labelled
  title; future-dated wears are already excluded from insights,
  wardrobe and personal-wear evidence. Counts hold (2,097
  catalogue, 192 brands, 558 guides on 587 guide pages including
  hubs and stubs, 134 photos = 55 licensed + 79 licence not
  recorded, 1,963 monogram tiles, credits unknown, not maxed).
  Daily pick untouched.
- Payload: first paint 264,933 gz, 67 bytes of headroom;
  precache 512,782 gz over 55 files.

## Round 44 audit — Fri 1 January 2027 (overnight)

- **A wrong-brand search dead-ended with no suggestion.** "armaf
  9pm" (9 PM is Afnan), "dior aventus" and "chanel layton" found
  nothing and earned no correction: every word is spelled right,
  so the typo corrector stayed silent. When the query as typed
  finds nothing and no typo correction exists, dropping one word
  is offered ("Try just “9pm”?"), ranked by fewest results so the
  scent outranks the whole wrong house. A typo correction still
  wins, and a query with real hits gets no drop suggestion.
- **Vote shares rounded into unanimity.** 249 of 250 read as
  "100% of 250 votes" and the one dissenting bar was labelled
  0%. Shares now clamp to 99/1 unless the result is a clean
  sweep, which still says 100%.
- **The taste basis counted scents but said bottles.** Two
  bottles of one scent read as "1 owned bottle" (shelf balance
  already counted bottles, and said so). The basis counts
  bottles; the profile still weighs the scent once.
- Verified clean: similarity and layering over all 2,097
  profiles (no self, no duplicates, none empty; the internal
  similarity score can pass 100 on bonuses but is never shown);
  backup/sync whitelists re-read (chosen town travels, device
  coordinates never do); counts hold (2,097 catalogue, 192
  brands, 558 guides on 587 guide pages, 134 photos = 55
  licensed + 79 licence not recorded, 1,963 monogram tiles,
  credits unknown, not maxed). Daily pick untouched.
- Payload: first paint 264,947 gz, 53 bytes of headroom;
  precache 513,288 gz over 55 files. The search and votes fixes
  are lazy modules; the taste fix cost 14 gz bytes.

## Round 45 audit — Fri 1 January 2027 (overnight)

- **The blind-buy check ignored direct evidence of the scent
  itself.** Ten logged wears of the target (a finished bottle, a
  sample worked through) still read "not enough of your taste on
  record", and a star rating filed on the profile counted for
  nothing. Wears and a rating of the scent now count as direct
  evidence — a decisive verdict still outranks both, so neither
  argues beside one.
- **A price could never meet its target past £120.** £200 against
  a £210 target read as "a lot riding on one bottle" because the
  high-price branches ran before the target branch; £55 against a
  £50 target read as "low stakes" for being under £60. The target
  is judged first now, and low stakes needs no target set.
- **The blind-buy basis counted evidence that shaped nothing.**
  Seven wears of an unlinked manual scent and a "want to try" on
  another bottle were claimed in the basis line. Only wears of a
  scent on either side of the taste record (or the target) and
  decisive verdicts count now.
- Verified clean: every catalogue note (506 distinct, 17,066
  listings) maps to an accord, none unmapped; counts hold (2,097
  catalogue, 192 brands, 558 guides on 587 guide pages, 134 photos
  = 55 licensed + 79 licence not recorded, 1,963 monogram tiles,
  credits unknown, not maxed). Daily pick untouched.
- Payload: first paint 264,947 gz, 53 bytes of headroom, unchanged
  (the blind-buy module is lazy); precache 514,065 gz over 55
  files.

## Round 46 audit — Fri 1 January 2027 (overnight)

- **A three-way comparison credited the third scent with pair
  notes.** Two scents sharing Bergamot and two sharing Rose read
  "They share 2 of 2 distinct notes" although no note sat in all
  three. The summary now says a note appears in at least two of
  them, and only claims all three share when every shared note
  really is in all three.
- **A level comparison leader hid its estimate.** Longevity level
  at Strong with one side estimated printed as a measured tie,
  whichever side carried the estimate; the marker was stripped
  from the detail. Ties now say "(one estimated)" or
  "(estimated)", wearing range included.
- **A wishlist entry filed under a scent's old id was invisible
  on its profile.** Verdicts, wears and ratings all resolve old
  ids; the wishlist lookup did not, so the profile offered "Add
  to Wishlist" over an existing entry and the blind-buy check
  missed its target price. It resolves aliases now, current id
  first. A comment trim paid the first-paint bytes.
- **A re-added manual scent counted as two scents.** Calendar
  and insights keyed unlinked wears on the record id, which
  changes when a deleted bottle is re-added, splitting one
  scent's wears across two rows and hiding it from most-worn.
  Both key on brand and name now, as the linked path already
  merged deleted and re-added bottles.
- Verified clean: all 506 catalogue notes still map to an
  accord; photo tiles keep the monogram fallback on image
  error with credits and licence state stated, never invented;
  counts hold (2,097 catalogue, 192 brands, 558 guides on 587
  guide pages, 134 photos = 55 licensed + 79 licence not
  recorded, 1,963 monogram tiles, credits unknown, not maxed).
  Daily pick untouched.
- Payload: first paint 264,989 gz, 11 bytes of headroom;
  precache 514,542 gz over 55 files. The compare, calendar and
  insights fixes are lazy modules.

## Round 47 audit — Fri 1 January 2027 (overnight)

- **A full taste share card ran off its own bottom edge.** Five
  notes, three families, two seasons and three most-worn stacked
  the last section through the footer; even three notes overflowed.
  Families and seasons share a row now, spacing is tighter, and a
  long scent or brand name truncates with an ellipsis instead of
  printing over its detail. The share-card module is lazy, so
  first paint does not carry the fix.
- **Note motifs stacked above chip labels.** The global
  `svg{display:block}` put the accord motif on its own line in
  every notes-explorer and taste chip, doubling chip height.
  Motifs sit beside their labels now, in chips and accord bars;
  a comment trim paid the first-paint bytes.
- **Edition roman numerals printed title-cased.** The scent of
  the day read "Note Di Colonia Iii"; Alexandria Ii, Colonia Ii
  and Colonia Iv had the same defect. The catalogue pipeline
  uppercases a trailing roman numeral, and the catalogue and
  guides were regenerated (version stamp plus the four names).
- **Catalogue counts had no thousands separator** in the explore
  stamp and results heading ("2097 scents") while every guide
  prints 2,097. Both format en-GB now.
- **An empty collection wore its filter controls.** A first visit
  showed zeroed summary counts plus search, sort, category and
  wearing-group controls over no bottles. They render only when
  owned or demo records exist; the checklist, add buttons and
  demo offer lead instead.
- Promotion preparation is drafted locally in
  `docs/promotion-drafts.md`: media-kit facts recomputed from the
  shipped files, post drafts and a screenshot checklist, marked
  unpublished, with no bottle-photo count for external use.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, 134 photos = 55 licensed + 79 licence
  not recorded, 495 canonical notes in the explorer, credits
  unknown, not maxed). Daily pick untouched — its name is spelled
  correctly now, the pick itself unchanged.
- Payload: first paint 264,912 gz, 88 bytes of headroom;
  precache 514,827 gz over 55 files.

## Round 48 audit — Fri 1 January 2027 (overnight)

- **No scent profile opened at all.** The variant-naming pass read
  `conc` in the detail and recommendation-card templates without
  declaring it in either scope, so every card click threw a
  ReferenceError and nothing opened — silently, while 752 tests
  stayed green because none rendered those templates. Both scopes
  declare it now, and a regression test fails if any top-level
  function in app.js reads `conc` undeclared. Verified in a local
  browser: the detail opens, focus lands on its close button, and
  For your day renders its three picks with the demo wardrobe.
- **The monogram underlay solicited photos the catalogue already
  carries.** The tile beneath a real bottle photo printed "Own this
  bottle? Offer your photo", so any failed image load asked for a
  photo that exists, over a credit line claiming one. The
  invitation now shows only where no photo path exists.
- **The explore footer overstated the photo licence.** "134 of
  2097 scents have a verified bottle photo" printed an unformatted
  count and let "verified" imply cleared rights for the 79 legacy
  photos. It now reads "134 of 2,097 scents carry a credited
  bottle photo — licence recorded where known, credits in the data
  notice". The count itself stays: the README and data notice
  publish the same manifest-derived figure with the licence split,
  and hiding it in one place only would be its own dishonesty.
- **Empty wishlist and journal wore zeroed stats.** "0 on your
  list / 0 top priority / No prices", four zero journal counts, an
  insights period toggle over no wears, and journal search filters
  over an empty journal. All render only when there is something
  to count; the empty states lead. The Compare nav badge and the
  Saved tab count likewise hide at zero.
- **Mobile search and sort clipped their own text.** The sort
  select kept the base sheet's 130px cap at the mobile 16px input
  size ("The Sillage edi" beside its chevron), the search input
  reserved 38px for a clear button that does not exist, and the
  category row cut "Amber & gourmand" dead with no scroll cue.
  The select widens with an ellipsis, the dead padding goes, and
  the row fades at its right edge on a phone.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, 134 photos = 55 licensed + 79 licence
  not recorded, credits unknown, not maxed). Search answers typo,
  accent-free and brand-reversed queries; results announce through
  a live region; share-card builders cap their rows and the
  scent-of-the-day card only paints a photo with room for its
  credit. Daily pick untouched.
- Payload: first paint 264,913 gz, 87 bytes of headroom;
  precache 514,828 gz over 55 files. Comment trims funded the
  fixes; no budget raise.

## Round 49 — duplicate guards, feed line, guide wording (1 Jan 2027)

- **The paste-a-list final guard added the duplicate its preview
  had flagged.** A bottle owned under a scent's old id showed as
  "Already in your collection", but ticking the row added a second
  bottle: the selection builder never passed the catalogue to the
  duplicate check, so the alias never resolved. It does now.
- **The wishlist form had the same hole.** Its duplicate check
  compared catalogue ids exactly, so an entry filed under an old
  id, or typed by hand before linking, could be added again under
  the current id. One helper now resolves aliases and matches
  manual entries by brand, name and concentration; a different
  stated concentration stays a separate watch.
- **The feed price line printed "null% since first seen".** With
  one sighting each from two retailers there is no same-retailer
  movement, but the card gated the percentage on the same-size
  count. The line is built in the price module now, where it is
  tested, and the percentage only prints when it exists.
- **Guide hubs read "All 129 notes guides".** Titles, headings,
  descriptions and links used the plural kind where the singular
  attributive belongs; the singular map already existed for the
  stat cards. The method box on 500 guide pages also called every
  photo "verified" with no licence caveat; it now says credited,
  licence recorded where known, as the app footer does.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, 134 photos = 55 licensed + 79 licence
  not recorded, credits unknown, not maxed). All 263 facet values
  deliver exactly their promised count. Explore, scent detail and
  compare render in a local browser with no undefined or NaN text.
  Service-worker precache covers every shipped module. Daily pick
  untouched.
- Payload: first paint 264,981 gz, 19 bytes of headroom;
  precache 515,326 gz over 55 files. No budget raise.

## Round 50 — verdict ghosts, backup size, private hosts (1 Jan 2027)

- **Clearing a verdict filed under a scent's old id resurrected
  it.** The clear deleted only the current id, so the old entry
  read straight back as the wearer's call; changing left both
  entries counting. Setting or clearing now removes the old-id
  entries too, and counts, the backup summary and the blind-buy
  basis dedupe a legacy pair with the current call winning.
- **Restore rejected backups export itself wrote.** A few hundred
  bottles with long notes export past the old 2 MB restore cap;
  the cap is 10 MB in the parser, the file check and the paste box.
  The restore review also now says empty wishlist/verdict lists in
  a backup replace the current ones.
- **The taste card listed one scent twice** in most-worn when
  wears were filed under old and current ids; insights now gets
  the catalogue there. A scent-of-the-day photo lookup resolves
  the old id too, and the privacy page no longer claims that card
  carries the wear date (it never did).
- **Paste matching and the demo shelf** treated a current id as
  another profile's alias and a demo twin owned under an old id
  as unowned. Both resolve canonically now.
- **Brand asset links could hide private hosts** behind
  IPv4-mapped IPv6 (`::ffff:7f00:1` is 127.0.0.1), localhost
  subdomains, a trailing dot and NAT64 prefixes. All reject; a
  public mapped address still passes.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, 134 photos = 55 licensed + 79 licence
  not recorded, credits unknown, not maxed). Guide pages carry no
  bottle images and no broken internal links; the Bergamot guide
  count matches the catalogue. All 506 note spellings file to an
  accord. Daily pick untouched.
- Payload: first paint 264,933 gz, 67 bytes of headroom;
  precache 515,572 gz over 55 files. Comment trims funded the
  fixes; no budget raise.

## Round 85 — search labels, note partners, accord filing (1 Jan 2027)

- **Search could not find the labels the app shows.** Oriental
  profiles display as Amber everywhere, but the search text carried
  only the source word: "amber" missed 172 of the 335
  Oriental-labelled profiles, while "oriental" found scents the UI
  never calls that. Note synonyms split the same way — "cedarwood"
  found 371 of the 528 profiles carrying the note, "lychee" 53 of
  54, and muguet and lily of the valley each found only their own
  spelling. Search text now carries the displayed family label and
  every spelling of each note, both ways.
- **"Often alongside" only repeated base rates.** Oud's partners
  read Amber, Patchouli, Musk, Rose — the catalogue's commonest
  notes — with saffron, its signature pairing, seventh. Partners
  now rank by lift over the base rate, weighted by pairing count
  and shrunk for one-offs (Oud: Saffron, Amber, Leather, Incense;
  Fig: Violet Leaf first), under the honest heading "Distinctive
  partners". Counts shown stay the true pairing counts.
- **Balsam Fir sat outside Fir Balsam.** The one profile listing
  the reordered spelling was invisible to the Fir Balsam note and
  guide, as Peru Balsam once was to Balsam of Peru. It merges now;
  guides regenerated (34 pages, counts unchanged).
- **Sage filed green, clary sage aromatic; amberwood filed amber.**
  One herb wore two accord families and two motifs, and the woody
  synthetic amberwood was outranked by its own amber stem
  (39 profiles; woody-main count 949 → 966, guide and facet counts
  following). Wintergreen only contains "green", and a Green
  Watery Accord is aquatic. Guides regenerated (18 pages).
- Considered and left: Spice/Spices and Wood/Woods stay distinct
  (a deliberate earlier call — sources use them at different
  grains; merging Wood/Woods would also retire a guide). Sage's
  monogram tile still pulls green while clary sage pulls lavender:
  aligning it churned 212 guide pages for a colour pull where
  sage-green is defensible, so it stays. Descriptions still say
  "oriental" in a handful of profiles and the guides keep an
  Oriental family page while the app merges it into Amber — a
  wording decision for the owner, not a silent rewrite. Where a
  bottle photo fails to load, the monogram shows but the credit
  line still claims a product photo.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, sitemap 582, 134 photos = 55 licensed
  + 79 licence not recorded). Explore and scent detail render in a
  local browser; the note journey, accord bars and monogram tile
  are unchanged in layout. Daily pick untouched.
- Payload: first paint 264,949 gz, 51 bytes of headroom;
  precache 515,588 gz over 55 files. Comment trims funded the
  fixes; no budget raise.

## Round 86 — failed-photo credit, four note synonyms (1 Jan 2027)

- **A failed bottle photo left a product-photo claim over the
  monogram.** The image error handler swapped in the tile ("Bottle
  photo unavailable") but the credit line under it still read
  "Product photo: … Bottle size and packaging may vary." The credit
  itself stays — it is still owed, licence and source link included —
  but the line now says the photo could not be loaded and the tile
  above is a designed monogram, not a stand-in bottle. Reproduced in
  a local browser, where the gitignored bottle assets are absent, so
  every photographed profile showed the contradiction.
- **Cacao sat outside Cocoa, and three part-names outside their
  notes.** "cacao" found only its own 2 profiles, missing the 8
  listing Cocoa; Pine Needles (1) split from Pine Needle (3),
  Ambrette Seeds (1) from Ambrette (32) and Juniper Berry (1) from
  Juniper (71), so "ambrette seeds" and "juniper berry" searches
  missed nearly every carrier. All four merge as exact synonyms:
  Cocoa 10, Pine Needle 4, Ambrette 33, Juniper 72, canonical notes
  494 → 490. Guides regenerated (135 pages, counts unchanged).
- Considered and left: Dry Wood/Dry Woods and Resin/Resins stay
  distinct under the same grain call as Spice/Spices and Wood/Woods;
  Bay/Bay Laurel/Laurel Leaf stay split because "bay" alone is
  ambiguous (bay rum is a different plant); Allspice/Pimento, Sea
  Salt/Salt and Dates/Palm Date are near but not exact enough to
  merge silently. The monogram tile's "Bottle photo unavailable"
  line repeats on every card — apologetic, but it is the honesty
  marker that keeps the tile from reading as a stand-in bottle, so
  it stays. Baseline test run failed one layering timing assertion
  (306.7ms against a 250ms cap) under a load average over 9; the
  first call builds the shared index (~190ms loaded, ~9ms after),
  and the full suite passes clean at normal load.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, sitemap 582, 134 photos = 55 licensed
  + 79 licence not recorded). Explore, scent detail (desktop and a
  true 390px frame), collection, wishlist, recommendations, journal
  and compare render in a local browser with no layout breakage;
  the fixed credit line keeps its source link. Daily pick untouched.
- Payload: first paint 264,945 gz, 55 bytes of headroom;
  precache 515,584 gz over 55 files. Comment trims funded the
  fixes; no budget raise.

## Round 87 — two note synonyms, promotion figures, Five Notes print (1 Jan 2027)

- **Animalic sat outside Animalic Notes, Tobacco Flower outside
  Tobacco Blossom.** The lone "Animalic" profile was invisible to
  the Animalic Notes count (1 against 4) and the two tobacco-flower
  spellings counted one apiece. Both merge as exact synonyms:
  Animalic Notes 5, Tobacco Blossom 2, canonical notes 490 → 488.
  Guides regenerated (50 pages, counts unchanged).
- **The promotion drafts counted notes that no longer exist.**
  They claimed 495 canonical notes — stale since the round 85/86
  merges, and 488 after this round's — in both the media-kit facts
  and the short blurb. Corrected. The bergamot draft figure (683
  openings) was checked and stands: 684 profiles list bergamot in
  the top tier, but one is a flat profile with position not given,
  so 683 openings, 9 heart, 31 position-not-given, 723 in all.
- **Five Notes printed cream on white.** It had no print rules, so
  browsers dropping the dark background left the board and result
  at about 1.2:1 on paper. Print now uses dark text on white,
  hides the glow and controls, and keeps exact/present fills pale
  enough to read; cache bumped to five-notes-v100, tests 148.
- Considered and left: Aquatic Notes/Aquatic Accord and Silk Plant
  Blossom/Silk Tree Flower are near but not exact enough to merge
  silently. The American "Organizer" in the title and meta is
  deliberate search wording, locked by test, while the app itself
  says "organise" — a positioning call for the owner, not a typo
  fix. The layering timing assertion failed again (404–517ms
  against a 250ms cap, first-call index build and GC pauses; warm
  calls measure under 80ms) at baseline and after these changes;
  the cap was not weakened to hide it.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, sitemap 582, 134 photos = 55 licensed
  + 79 licence not recorded, 488 canonical notes). Daily pick
  untouched. Nothing pushed, posted or published; Five Notes
  publishing stays with the PC Codespaces route.
- Payload: first paint inside the 265,000 gz budget (performance
  test passes); a comment trim funded the two new aliases.

## Round 88 — the layering timing failure, measured (1 Jan 2027)

- **It was not a perf regression, and not really a flake either.**
  Reproduced alone: "slowest single view 304ms" for
  dior-sauvage-edt — the first entry in the list, every time. The
  previous test in the file scores a synthetic pool, which evicts
  the cached note index, so the timing loop's first call paid the
  whole index build and charged it to that scent. Warm views cost
  about 0.6–1.0ms of CPU each (median 0.5ms over the old subset,
  worst median 1.7ms); the 55–77ms wall spikes in between are
  garbage collections and scheduling on a shared machine (load
  average peaked at 9 during measurement, inflating a 55ms-CPU
  cold build to 342ms wall).
- **The test also timed the wrong catalogue.** It scored the
  1,515-entry subset, so 582 shipped scents were never checked
  for layering suggestions or timed. It now scores the shipped
  2,097 at the app's limit of 12, measures the cold index build
  separately, and keeps the same caps — 250ms for cold and for
  the slowest warm view, 10s total — as CPU time, because a
  single wall-clock sample here measures the neighbours. The cap
  was not raised; the coverage got stricter.
- **Real fix, exact output.** Both detail indexes retained three
  tier maps, a notes map and sets for every scent, purely so
  reasons could be built for the handful shown; every collection
  scanned all of them, and the pause landed in whichever view
  triggered it. Maps are now build-time only and rebuilt for
  shown results, per-candidate result objects became reused
  scratch arrays, and the app warms both indexes while idle so
  the first scent view no longer pays the build (about 32ms CPU
  at 2,097 scents). Layering and similar outputs — ids, scores,
  reasons, order — are byte-identical across all 2,097 profiles
  and the old subset, checked against a pre-change snapshot.
  Warm CPU per view improved only slightly (about 0.65ms against
  0.73ms on the subset); the win is retained heap and where the
  cold cost lands, and the audit says so rather than dressing it
  up as a speed-up.
- **Five Notes print, second pass.** Round 87 fixed the board,
  but the ghost Stats button still printed cream on white, an
  open dialog printed cream text on dropped background, and the
  storage warning printed at about 2.5:1. Buttons now hide on
  paper, dialogs print dark on white, warning darkened; cache
  five-notes-v101, tests 148.
- Considered and left: top-K selection instead of sorting about
  1,200 scored candidates to show 12. It is exact only with a
  full-sort fallback for flanker skips, and buys a fraction of
  a millisecond of CPU per view at real complexity and payload
  cost. Not worth it while a warm view is about 1ms.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 558
  guides on 587 guide pages, 134 photos = 55 licensed + 79
  licence not recorded). Layering/similar reasons across the
  whole catalogue carry no undefined, duplicate brings or broken
  spacing. Daily pick untouched. Nothing pushed, posted or
  published; Five Notes publishing stays with the PC route.
- Payload: first paint 264,857 gz (143 bytes headroom), precache
  515,496 gz over 55 files. Comment trims funded the index work;
  no budget raise. Sillage tests 774, Five Notes 148,
  build:pages passes, both trees clean.

## Round 89 — Oriental counted with Amber in guides, search warm, Five Notes print (1 Jan 2027)

- **The guides split a family the app merges.** The app reads
  Oriental as Amber everywhere — profile, facet, filter, layering,
  similarity — but the static guides kept rival Amber (80) and
  Oriental (154) family pages, Amber (91) and Oriental (181)
  subfamily pages, and Oriental seasonal/family-occasion/vibe and
  comparison pages, with family breakdown tables and scent rows
  naming Oriental on 447 pages. That is the Date/Date Night split
  the guides already merged, one taxonomy over. Guides now count
  the merged family (Amber 234) and subfamily (Amber 272) through
  the app's own familyLabel; the ten retired Oriental pages keep
  redirect stubs to their Amber equivalents (Amber for Winter
  falls back to the family guide: 189 of 234 winter-tagged is past
  the three-quarter seasonal band, so no such guide is published).
  Merging also lets five Amber family-vibe guides clear their line
  (Spicy, Woody, Elegant, Dark, Fresh and Sweet Amber, against
  Woody Oriental alone before), so the guide count rises despite
  the merge: 560 guides on 599 pages (19 hubs, 20 stubs), sitemap
  584. README, promotion drafts and the SEO guide doc follow; the
  SEO doc also still claimed 97 brand guides against the shipped
  94. The incense tied-family example went with the merge (Amber
  38 now leads outright); Galbanum still ties and carries it.
- **First Explore open paid the whole search build.** Cold
  searchCatalogue over the shipped index measured about 450ms of
  CPU (per-profile tokenisation, note keys and accord bars for
  2,097 scents), charged to whichever click or keystroke opened
  Explore first; detail indexes already warmed idle, search did
  not. The idle warm now builds the search index too, exact
  output, funded by a comment trim: first paint 264,867 gz (133
  bytes of headroom), precache 515,506 gz over 55 files.
- **The layering total was still wall clock.** Round 88 moved the
  cold and worst-view caps to CPU time but left the all-views
  total on performance.now, so it failed at 13–15s on this shared
  machine while the scoring used about 2.6s of CPU. The total now
  measures CPU at the same 10s cap; the cap was not raised.
- **Five Notes print, third pass.** Rounds 87–88 fixed the board,
  result and dialogs, but the how-to example tiles and legend
  swatches still printed cream/white on dropped backgrounds
  (about 1:1), as did the distribution counts and keyboard keys
  (about 1.2:1), the gold dialog headings (2.4:1) and the white
  key badges on exact/present palette notes. All print dark on
  white or on the same pale exact/present fills as the board;
  cache five-notes-v102, tests 148.
- Considered and left: Wood/Woods and Spice/Spices stay distinct
  under the round 86 grain call; similar/layering reasons verified
  truthful across all 2,097 profiles (shared notes, seasons, vibes,
  anchors and brings all check against the profiles); every note
  guide count and percentage, brand guide count and guide scent
  link (28,033) verified against the catalogue; accord filing
  covers all 488 canonical notes with no misleading stem found.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 560
  guides on 599 guide pages, sitemap 584, 134 photos = 55 licensed
  + 79 licence not recorded, 488 canonical notes). Daily pick
  untouched. Nothing pushed, posted or published; Five Notes
  publishing stays with the PC route. Sillage tests 774, Five
  Notes 148, build:pages passes, both trees clean.

## Round 90 — one Amber tile, exact search, bars in forced colours and print (1 Jan 2027)

- **Amber still had two tile hues.** Round 89 merged Oriental into
  Amber in counts and guides, but the tile kept hue 16 for the raw
  Oriental label against Amber 27, and the card tint split the same
  way, so 154 profiles displayed as Amber sat in a visibly different
  colour family from the other 80. One hue and one tint now; the
  guide monograms regenerated with it. The edition line also read
  "Amber · Amber" (family repeated as subfamily) on 37 profiles,
  in the card line and the compare row; the repeat is dropped.
- **Exact brand-and-name search still lost to a name repeating the
  brand.** All 2,097 brand-and-name queries find their scent and
  every facet count delivers its stated number, but 33 opened on a
  different profile: "byredo animalique" opened on Animalique
  Byredo, "joop homme" on Joop Homme, each scoring the brand word
  as a name word. Exact brand-and-name cover now scores as such,
  judged before the concentration strip (which also left "Eros Eau
  de Toilette" not wholly named by its own brand-and-name query).
  The remaining second places in the sample are same-name
  concentration twins the query does not distinguish. Duplicate
  source profiles behind some of those names were not merged:
  several are distinct concentrations and the rest need source
  checking before the catalogue count moves.
- **Accord bars vanished in forced colours, bars printed empty.**
  The accord fill override in notes.css outranked the Highlight
  rule, so accord bars disappeared in High Contrast while insights
  bars stayed; tier segments merged into one Highlight block in
  the app and the guides. Print was worse: no print-color-adjust
  anywhere, so accord, tier and guide bars printed as empty
  tracks, and hard-coded cream chips, tags and monogram tiles
  (app and guides) printed at about 1.2-1.6:1 on white. All fixed
  inside the existing budgets: first paint 264,966 gz (34 bytes of
  headroom, comment trims funded it, no budget raise) and the
  heaviest guide page 11,493 gz against the 11,500 cap.
- **Five Notes had no forced-colours block at all.** Exact and
  present tiles read the same once fills dropped, and the
  distribution bars vanished. Exact fills with Highlight, present
  outlines dashed in it, bars and the primary button follow;
  cache five-notes-v103, tests 149.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 560
  guides on 599 guide pages, sitemap 584 with no missing files and
  no canonical mismatches, 134 photos = 55 licensed + 79 licence
  not recorded); every guide internal link resolves (28,217 scent
  links, only the 404 page's absolute paths sit outside the tree);
  no duplicate ids, brand/name/concentration triples or same-tier
  notes. Daily pick untouched. Nothing pushed, posted or
  published; Five Notes publishing stays with the PC route and the
  phone playtest stays with Tehj. India cadence still pending his
  call, not banked. Sillage tests 775, Five Notes 149,
  build:pages and guides pass, both trees clean.

## Round 91 — forced-colours selections, twin labels, one-count copy, Five Notes board list (1 Jan 2027)

- **Selected states opted out of forced colours.** Nav, note chips
  and the recommendation scope kept gold and forest inside a High
  Contrast palette chosen to replace them (`forced-color-adjust:
  none`), while the weather toggle and the selected calendar day
  lost their selection entirely once their colours were forced
  away. All selected states now take the user's Highlight pair,
  calendar day included; comment trims funded it, no budget raise:
  first paint 264,980 gz (20 bytes of headroom).
- **Scent buttons could not tell twins apart.** Three
  brand-and-name pairs cover two concentrations each and 25 names
  repeat across brands, but the recommendation card, compare
  toggle, similar/layering cards, poll, verdict and compare-picker
  buttons labelled themselves with the name alone (the live
  compare/save relabels too). One `scentLabel` helper — brand,
  name, concentration — now names every scent button; the helper
  paid for itself in repeated template text.
- **One bottle read as a plural.** "1 fragrance entries",
  "1 variants need a closer look", "1 bottles · 1 wears" in the
  sync conflict panel and "1 verdicts" in backup summaries.
  Prose lines pluralise properly; summary lines read as labels
  ("Collection 1 · Fragrances 1 · Saved 1").
- **Five Notes board was a grid that was not a grid.**
  `role="grid"` promised keyboard-navigable cells the static
  tiles never were, and reviewing a game meant thirty gridcells,
  most announced as "Empty". The board is now a list: each played
  row reads back in one line ("Guess 1: Bergamot, right place;
  …"), the row in progress names its picks, and rows still to
  come stay out of the reading order. Cache five-notes-v104,
  tests 150.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 560
  guides on 599 guide pages, sitemap 584, 134 photos = 55 licensed
  + 79 licence not recorded); guide titles/descriptions unique,
  one h1 per page, redirect stubs canonical with refresh; reduced
  motion, clue truthfulness and note-state precedence rechecked.
  Daily pick untouched. Nothing pushed, posted or published; Five
  Notes publishing stays with the PC route and the phone playtest
  stays with Tehj. India scheduling untouched, not duplicated.
  Sillage tests 778, Five Notes 150, build:pages passes, both
  trees clean.

## Round 92 — public-issue warning, orphan page, Five Notes without JavaScript (1 Jan 2027)

- **The submit-brand form pasted private contact details into a
  public GitHub issue.** It asked for a name and contact email and
  put both in the pre-filled issue body, with no warning anywhere
  that issues are public — while the privacy page says contact
  emails are never published. The fields are gone (replies happen
  on the issue; private details belong on the for-brands packet
  route, now linked from the page), the public-issue warning is
  stated before the form, every field has a length limit (an
  unbounded paste made an issue URL too long to open), empty
  fields stay out of the body, photo permission records yes or
  no instead of "on" or silence, and the status line no longer
  claims a tab opened when the browser blocked it. The page also
  lacked the social tags, colour-scheme, manifest and touch icon
  every other standalone page carries.
- **The page was an orphan.** Nothing linked to submit-brand —
  only the sitemap named it — and it was the one standalone page
  missing from the offline precache, so the footer route to
  for-brands worked offline while its sibling fell back to the
  shell. For-brands now links it with the public-issue caveat,
  and the precache carries it (cache sillage-offline-v29,
  precache 517,821 gz over 56 files; a service-worker comment
  trim funded the first paint, 264,925 gz, no budget raise).
- **Five Notes without JavaScript said "Loading" for ever.** No
  noscript line, dead buttons, no explanation. It now says what
  is needed and that nothing is tracked either way. The dark-only
  shell also never declared its colour scheme, so scrollbars and
  the share fallback box rendered light, and the social image
  had no alt text or dimensions; all declared, alt checked
  against the actual icon. Cache five-notes-v105, tests 151.
- Verified clean: counts hold (2,097 catalogue, 192 brands, 560
  guides on 599 guide pages, sitemap 584; 134 bottle photos =
  55 licensed + 79 licence not recorded, plus one tombstone
  manifest entry with no photo); form labels, button types
  inside forms, toggle states, guide breadcrumbs/tables/skip
  links and touch targets rechecked. Daily pick untouched.
  Nothing pushed, posted or published; Five Notes publishing
  stays with the PC route and the phone playtest stays with
  Tehj. India scheduling untouched, not duplicated; credits
  still unknown, not spent. Sillage tests 779, Five Notes 151,
  build:pages passes, both trees clean.
