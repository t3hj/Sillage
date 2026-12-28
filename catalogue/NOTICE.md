# Data notice

## Scento Perfume Database

Most entries in `imported/` and all note descriptions in `notes/` are derived from the
**Scento Perfume Database**, © Scento, licensed under
[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

- Source: https://www.scento.com/perfume-database
- Dataset: https://github.com/Scento-com/perfume-dataset
- Snapshot used: see `imported/_scento-snapshot.json`

Changes made by Sillage: fields were renamed and mapped onto Sillage's data model
(families, vibes and times of day were translated to Sillage's categories); duplicates of
hand-written entries were removed; occasions, weather and strength ratings were
**estimated** from the source data and are marked as `estimated` on each entry. Scento
does not endorse Sillage.

## Fragrance Hunter notes dataset

Entries in `imported/fragrance-hunter.json` are derived from the
**Fragrance Hunter notes dataset**, © Fragrance Hunter, licensed under
[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

- Source: https://fragrancehunter.ai/studies/fragrance-notes-dataset
- Dataset: https://fragrancehunter.ai/studies/data/fragrance-notes-dataset.json
- Snapshot used: see `imported/_fragrance-hunter-snapshot.json`
- Attribution: Source: Fragrance Hunter (fragrancehunter.ai), A Free Dataset of
  Sourced Note Lists for 1,064 Fragrances (Dec 2026)

Changes made by Sillage: retail listing titles were cleaned down to the
fragrance name; accord families were mapped onto Sillage's families;
duplicates of entries Sillage already carried were removed; descriptions,
seasons, times of day, occasions, weather, vibes and strength ratings were
**estimated** from the accord families and note lists and are marked as
`estimated` on each entry. Each entry keeps the URL of the house or retailer
page its note list was sourced from. Fragrance Hunter does not endorse
Sillage.

## Wikidata

Some launch years in the generated import files are filled or
corroborated from **Wikidata**, whose structured data is released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Each
filled year keeps the Wikidata item URL as `yearSourceUrl`; see
`imported/_wikidata-years-snapshot.json`. Wikidata never supplies
entries, notes or perfumers. Brand RSS, Atom and sitemap feeds listed
in `brand-feeds.json` are new-release leads only (brand, title, URL and
date); no feed copy, images or note lists are reused.
