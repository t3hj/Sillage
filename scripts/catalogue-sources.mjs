// Registry of catalogue data sources: what may feed the catalogue, under
// what licence, and what is deliberately kept out.
//
// The catalogue must stay self-sufficient: free sources only, no scraping
// against a site's terms, nothing added by hand. Every automated import
// checks its source against this registry (and the licence the source
// itself declares) before writing anything, so a source that changes its
// terms fails the refresh instead of silently landing in the catalogue.
//
// status:
//   "import"    — bulk data may be imported into the catalogue.
//   "candidate" — may be watched for new-release leads only; its data is
//                 not merged (licence or quality reasons, see note).
//   "enrich"    — may fill a missing field on entries other sources
//                 supplied, under the guards in its note; never adds
//                 entries of its own.
//   "rejected"  — must not be used as a source at all.

export const CATALOGUE_SOURCES = [
  {
    id: "scento",
    name: "Scento Perfume Database",
    status: "import",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
    url: "https://www.scento.com/perfume-database",
    dataUrl: "https://raw.githubusercontent.com/Scento-com/perfume-dataset/main/perfumes.jsonl",
    attribution: "Scento — https://www.scento.com/perfume-database",
    note:
      "Bulk import uses the CC BY 4.0 dataset snapshot on GitHub. The free " +
      "Scento Perfume API is not bulk-harvested: its terms ask users not to " +
      "copy it wholesale to rebuild a competing database, so the snapshot " +
      "is the intended bulk route.",
  },
  {
    id: "fragrance-hunter",
    name: "Fragrance Hunter notes dataset",
    status: "import",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
    url: "https://fragrancehunter.ai/studies/fragrance-notes-dataset",
    dataUrl: "https://fragrancehunter.ai/studies/data/fragrance-notes-dataset.json",
    attribution:
      "Fragrance Hunter (fragrancehunter.ai), A Free Dataset of Sourced " +
      "Note Lists for 1,064 Fragrances (Dec 2026)",
    note:
      "Dated CC BY 4.0 snapshot of sourced note lists (house or retailer " +
      "page cited per row). Later versions carry their own date at the " +
      "same URL; the import aborts if the declared licence changes.",
  },
  {
    id: "wikidata",
    name: "Wikidata",
    status: "enrich",
    licence: "CC0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    url: "https://www.wikidata.org/wiki/Wikidata:Data_access",
    dataUrl: "https://query.wikidata.org/sparql",
    attribution: "Wikidata (CC0) — https://www.wikidata.org/",
    note:
      "Structured data is CC0 and the SPARQL endpoint is free, but perfume " +
      "coverage is sparse (414 perfume items at 14 December 2026, no note " +
      "pyramids, and creator fields that name bottle designers and " +
      "companies as often as perfumers), so it never supplies catalogue " +
      "entries or perfumers. Its one automated use is enrichment: " +
      "scripts/wikidata-years.mjs fills a missing launch year when brand " +
      "+ name match exactly one entry and every matching item agrees on " +
      "the year; the item URL is kept as yearSourceUrl.",
  },
  {
    id: "open-beauty-facts",
    name: "Open Beauty Facts",
    status: "candidate",
    licence: "ODbL 1.0",
    licenceUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    url: "https://world.openbeautyfacts.org/data",
    note:
      "Nightly exports are free, but the database is ODbL share-alike: a " +
      "derivative database would have to be offered under ODbL, and the " +
      "records carry ingredients/barcodes rather than note pyramids. " +
      "Lead detection only; the live API must not be scraped (1 call = " +
      "1 real scan; bulk use goes through the exports).",
  },
  {
    id: "brand-feed",
    name: "Brand RSS, Atom and sitemap feeds",
    status: "candidate",
    licence: "No reuse licence (leads only)",
    url: "https://www.sitemaps.org/protocol.html",
    note:
      "A house publishing a feed or sitemap does not licence its copy, " +
      "images or note lists for reuse, so feeds are new-release leads " +
      "only: brand, title, URL and date are queued for fact-checking and " +
      "nothing else is kept. Only allowlisted feeds in " +
      "catalogue/brand-feeds.json are fetched, at most one request per " +
      "host per run, after a robots.txt check. An entry is created only " +
      "when a licensed source (or a human-verified house page) supplies " +
      "the notes.",
  },
  {
    id: "scento-fragrance-index",
    name: "Scento Fragrance Index",
    status: "candidate",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
    url: "https://www.scento.com/perfume-industry-statistics",
    note:
      "CC BY 4.0 demand shares and ranks from Scento decant orders. It " +
      "carries no note pyramids, so it cannot add catalogue entries; it " +
      "could only enrich popularity for perfumes already carried.",
  },
  {
    id: "wikimedia-commons",
    name: "Wikimedia Commons",
    status: "candidate",
    licence: "Per-file (CC0, public domain, CC BY or CC BY-SA)",
    url: "https://commons.wikimedia.org/",
    note:
      "Bottle photos only, never catalogue data, and only after human " +
      "review of the individual file: each file carries its own licence " +
      "and author, which must be recorded in photos.json. File titles " +
      "rarely state brand, name and concentration unambiguously, so " +
      "Commons is never auto-matched by title.",
  },
  {
    id: "kaggle-fragrantica-mirror",
    name: "Kaggle Fragrantica perfumes dataset",
    status: "rejected",
    licence: "CC BY-NC-SA 4.0 (as labelled by the uploader)",
    url: "https://www.kaggle.com/datasets/ledecanteur/fragrantica-perfumes",
    note:
      "A mirror of Fragrantica's proprietary catalogue. The uploader " +
      "cannot licence data they do not own, and the label is " +
      "non-commercial share-alike in any case. Rejected on provenance " +
      "and licence, like every Fragrantica mirror.",
  },
  {
    id: "parfumdb",
    name: "ParfumDB",
    status: "rejected",
    licence: "Paid API",
    url: "https://prfmdb.net/api",
    note:
      "Metered paid access with a minimum top-up, and provenance that " +
      "cannot be separated from proprietary databases. Sillage only " +
      "uses completely free sources.",
  },
  {
    id: "openverse",
    name: "Openverse",
    status: "rejected",
    licence: "Per-item CC licences, aggregated second-hand",
    url: "https://api.openverse.org/v1/",
    note:
      "Checked 13 December 2026 as a bottle-photo source and wired as " +
      "a candidate finder only on 28 December 2026 " +
      "(scripts/photo-feed/openverse.mjs). The API is free and " +
      "licence-filterable, but it is an aggregator: titles are generic, " +
      "brand + name + concentration are rarely all stated, and the " +
      "licence metadata is copied from the origin site rather than " +
      "verified there. Identity and licence cannot be verified from " +
      "Openverse alone, so nothing is applied from it directly and it " +
      "is never a catalogue import source; candidates are visually " +
      "reviewed, licence-checked at the origin page, and applied " +
      "through the Commons route where the file lives there.",
  },
  {
    id: "parfumo",
    name: "Parfumo",
    status: "rejected",
    licence: "Proprietary",
    url: "https://www.parfumo.com/",
    note: "Off-limits as a source. No scraping, no bulk reuse.",
  },
  {
    id: "fragrantica",
    name: "Fragrantica",
    status: "rejected",
    licence: "Proprietary",
    url: "https://www.fragrantica.com/",
    note:
      "Proprietary database; no bulk reuse licence. Datasets of unknown " +
      "provenance that mirror it are rejected for the same reason.",
  },
  {
    id: "fragdb",
    name: "FragDB",
    status: "rejected",
    licence: "CC BY-NC 4.0 (samples); paid API",
    url: "https://github.com/FragDB/fragrance-database",
    note:
      "Non-commercial licence, paid API for real access, and provenance " +
      "that cannot be separated from proprietary databases and user " +
      "reviews. Not a free source for Sillage.",
  },
];

const byId = new Map(CATALOGUE_SOURCES.map((s) => [s.id, s]));

/** Look a source up; throws for anything not in the registry. */
export function catalogueSource(id) {
  const source = byId.get(id);
  if (!source) throw new Error(`Unknown catalogue source: ${id}`);
  return source;
}

/**
 * Gate an automated import: the source must be registered for import and
 * the licence it declares at fetch time must still match the registry.
 * `declaredLicence` is whatever the payload itself states (a licence URL
 * or name); pass undefined only when the source publishes no machine-
 * readable licence and the registry entry is the record.
 */
export function assertImportable(id, declaredLicence) {
  const source = catalogueSource(id);
  if (source.status !== "import") {
    throw new Error(
      `${source.name} is registered as "${source.status}", not "import": ${source.note}`,
    );
  }
  if (declaredLicence !== undefined) {
    const declared = String(declaredLicence).trim().toLowerCase();
    const matches =
      declared === source.licence.toLowerCase() ||
      declared === source.licenceUrl.toLowerCase() ||
      declared.includes(source.licence.toLowerCase());
    if (!matches) {
      throw new Error(
        `${source.name} now declares licence "${declaredLicence}", ` +
          `registry expects ${source.licence}. Refusing to import.`,
      );
    }
  }
  return source;
}
