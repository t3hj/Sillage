// Europeana bottle-photo candidates.
//
// Europeana aggregates museum, library and archive holdings behind a
// free, key-authenticated search API. Holdings skew vintage, so expect
// single-digit candidates, but the route is licence-clean when gated
// hard. Exactly like Open Beauty Facts, Wikimedia Commons and
// Openverse, this is a candidate finder only:
//
//   node scripts/photo-feed/europeana.mjs [--root <repo>]
//     [--limit-brands <n>] [--cache-ttl-days <days>] [--no-cache]
//
// It searches per brand that still has photo-less entries, biggest
// gaps first, with reusability=open, then re-checks every item's own
// rights statement here: only CC0, the Public Domain Mark, CC BY and
// CC BY-SA pass, and non-commercial, no-derivatives, in-copyright and
// unrecognised rights are refused however the API labelled them.
// Nothing is applied from here (there is no --apply): a candidate is
// visually reviewed first and its licence checked at the source page
// before any apply route that verifies the licence at source is used.
//
// The API key comes from the EUROPEANA_API_KEY environment variable
// only (Actions secret / local env, never in the repo, never in a URL
// or log line) and is sent in the X-Api-Key header. Without a key the
// scan reports itself skipped and makes no request. Responses are
// cached on disk for seven days (scripts/photo-feed/.europeana-cache.json,
// gitignored), requests are spaced out, and a 429/401/403 stops the
// scan and is reported instead of being retried into a longer block.
import { existsSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "./coverage.mjs";
import { commonsCandidateFor } from "./commons.mjs";
import { concentrationFromText, isExcludedRow } from "./match-photos.mjs";

const EUROPEANA_API = "https://api.europeana.eu/record/v2/search.json";
const USER_AGENT = "Sillage-photo-ingest/1.0 (https://t3hj.github.io/Sillage/)";
export const EUROPEANA_CACHE_TTL_DAYS = 7;
export const EUROPEANA_DEFAULT_BRAND_LIMIT = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Licence for one Europeana rights URI, or null when Sillage may not
 * reuse it. CC0, Public Domain Mark, CC BY and CC BY-SA only; every
 * NC/ND variant, rightsstatements.org in-copyright statement and
 * unrecognised URI is refused.
 */
export function europeanaLicenceFromRightsUri(uri) {
  const value = String(uri ?? "")
    .trim()
    .toLowerCase()
    .replace(/^http:\/\//, "https://")
    .replace(/\/$/, "");
  const cc0 = value.match(/^https:\/\/creativecommons\.org\/publicdomain\/zero\/([\d.]+)(?:\/.*)?$/);
  if (cc0) return { licence: `CC0 ${cc0[1]}`, licenceUrl: `${value}/` };
  const pdm = value.match(/^https:\/\/creativecommons\.org\/publicdomain\/mark\/([\d.]+)(?:\/.*)?$/);
  if (pdm) return { licence: `Public Domain Mark ${pdm[1]}`, licenceUrl: `${value}/` };
  const by = value.match(/^https:\/\/creativecommons\.org\/licenses\/(by|by-sa)\/([\d.]+)(?:\/.*)?$/);
  if (by) {
    return { licence: `CC ${by[1].toUpperCase()} ${by[2]}`, licenceUrl: `${value}/` };
  }
  return null;
}

/**
 * Licence for an item's rights list. Every stated right must pass the
 * gate: one allowed statement next to an in-copyright one is still a
 * refusal, and no rights statement at all is a refusal.
 */
export function europeanaLicence(item) {
  const rights = [item?.rights ?? []].flat().filter(Boolean);
  if (!rights.length) return null;
  const parsed = rights.map(europeanaLicenceFromRightsUri);
  if (parsed.some((licence) => !licence)) return null;
  return parsed[0];
}

function firstText(value) {
  if (typeof value === "string") return value.trim() || null;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const text = firstText(entry);
      if (text) return text;
    }
    return null;
  }
  if (value && typeof value === "object") {
    // Language maps ({ en: ["..."], def: ["..."] }): English first.
    for (const key of ["en", "def", ...Object.keys(value)]) {
      const text = firstText(value[key]);
      if (text) return text;
    }
  }
  return null;
}

function allText(value) {
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap(allText);
  if (value && typeof value === "object") return Object.values(value).flatMap(allText);
  return [];
}

export function europeanaTitle(item) {
  return firstText(item?.dcTitle) ?? firstText(item?.title);
}

function europeanaImageUrl(item) {
  return allText(item?.edmPreview).find((url) => url.startsWith("https://")) ?? null;
}

function europeanaSourceUrl(item) {
  const shownAt = allText(item?.edmIsShownAt).find((url) => url.startsWith("https://"));
  if (shownAt) return shownAt;
  const guid = String(item?.guid ?? "").trim();
  return guid.startsWith("https://") ? guid : null;
}

/**
 * Candidate test for one Europeana item against one catalogue entry.
 * Reuses the Commons title test (name in title, brand in title or
 * subjects, fragrance context or a short product-style title), then
 * adds the licence, concentration and non-bottle guards. Returns
 * null, or { reviewReason, licence, licenceUrl } for a candidate that
 * still needs visual review and a licence check at the source page.
 */
export function europeanaCandidateFor(entry, item) {
  const licence = europeanaLicence(item);
  if (!licence) return null;
  const title = europeanaTitle(item);
  if (!title || isExcludedRow(title)) return null;
  if (!europeanaImageUrl(item)) return null;
  const subjects = [...allText(item?.dcSubject), ...allText(item?.dataProvider)];
  if (!commonsCandidateFor(entry, `File:${title}.jpg`, subjects)) return null;
  const entryConc = (entry.concentration ?? "").trim() || null;
  const titleConc = concentrationFromText(title);
  if (titleConc && entryConc && titleConc !== entryConc) return null;
  const reasons = [];
  if (entryConc && !titleConc) reasons.push("concentration unstated in title");
  reasons.push("licence to verify at source page");
  return { reviewReason: reasons.join("; "), ...licence };
}

/**
 * Every (entry, item) candidate pair. An item that candidates for
 * more than one entry is ambiguous -- the same bottle cannot be two
 * variants -- so every pair for it is flagged rather than guessed.
 */
export function findEuropeanaCandidates(entries, items) {
  const pairs = [];
  const byItem = new Map();
  for (const item of items) {
    for (const entry of entries) {
      const candidate = europeanaCandidateFor(entry, item);
      if (!candidate) continue;
      const pair = { entry, item, ...candidate };
      pairs.push(pair);
      const bucket = byItem.get(item.id) ?? [];
      bucket.push(pair);
      byItem.set(item.id, bucket);
    }
  }
  for (const pair of pairs) {
    pair.ambiguous = (byItem.get(pair.item.id) ?? []).length > 1;
  }
  return pairs;
}

/** Normalised candidate record for reports and the QA queue. */
export function europeanaCandidateRecord(pair) {
  const { entry, item } = pair;
  return {
    id: entry.id,
    brand: entry.brand,
    name: entry.name,
    concentration: entry.concentration ?? null,
    sourceType: "europeana",
    title: europeanaTitle(item),
    licence: pair.licence,
    licenceUrl: pair.licenceUrl,
    author: firstText(item?.dcCreator),
    sourceUrl: europeanaSourceUrl(item),
    imageUrl: europeanaImageUrl(item),
    provider: firstText(item?.dataProvider),
    europeanaId: item.id ?? null,
    reviewReason: pair.reviewReason,
    ambiguous: Boolean(pair.ambiguous),
  };
}

function createEuropeanaCache({ path, ttlDays, enabled, now }) {
  let entries = {};
  if (enabled && path && existsSync(path)) {
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      if (parsed?.entries && typeof parsed.entries === "object") entries = parsed.entries;
    } catch {
      entries = {};
    }
  }
  const stats = { hits: 0, misses: 0 };
  return {
    stats,
    get(query) {
      if (!enabled) return undefined;
      const entry = entries[query];
      if (entry && now() - Date.parse(entry.fetchedAt) <= ttlDays * DAY_MS) {
        stats.hits++;
        return entry.items;
      }
      stats.misses++;
      return undefined;
    },
    set(query, items) {
      if (!enabled || !path) return;
      entries[query] = { fetchedAt: new Date(now()).toISOString(), items };
      try {
        writeFileAtomic(path, JSON.stringify({ version: 1, entries }) + "\n");
      } catch {
        // Losing the cache must never lose the report.
      }
    },
  };
}

/**
 * Scan Europeana for photo-less entries. Brands are searched biggest
 * gap first, up to `limitBrands`. Without EUROPEANA_API_KEY in the
 * environment the report is `skipped: "no-api-key"` and no request is
 * made; a 429/401/403 stops the scan and is reported as `blocked`,
 * keeping whatever was already found (from cache or earlier queries).
 */
export async function runEuropeana(options = {}) {
  const root = options.root;
  const fetchImpl = options.fetchImpl ?? fetch;
  const limitBrands = options.limitBrands ?? EUROPEANA_DEFAULT_BRAND_LIMIT;
  const delayMs = options.delayMs ?? 2000;
  const now = options.now ?? (() => Date.now());
  const apiKey = String((options.env ?? process.env).EUROPEANA_API_KEY ?? "").trim() || null;
  const catalogue = options.catalogue ?? loadCatalogue(root);
  const photos =
    options.photos ??
    JSON.parse(readFileSync(join(root, "explorer", "dist", "photos.json"), "utf8"));
  const photoLess = catalogue.filter((entry) => !photos[entry.id]?.path);
  const report = {
    date: options.today ?? new Date(now()).toISOString().slice(0, 10),
    source: "europeana",
    catalogueTotal: catalogue.length,
    withPhoto: catalogue.length - photoLess.length,
    brandsSearched: [],
    itemsScanned: 0,
    candidates: [],
    blocked: null,
    skipped: apiKey ? null : "no-api-key",
    cache: { hits: 0, misses: 0 },
  };
  if (!apiKey) return report;
  const gapByBrand = new Map();
  for (const entry of photoLess) {
    gapByBrand.set(entry.brand, (gapByBrand.get(entry.brand) ?? 0) + 1);
  }
  const brands = [...gapByBrand.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limitBrands)
    .map(([brand]) => brand);
  const cache = createEuropeanaCache({
    path:
      options.cachePath ??
      (root ? join(root, "scripts", "photo-feed", ".europeana-cache.json") : null),
    ttlDays: options.cacheTtlDays ?? EUROPEANA_CACHE_TTL_DAYS,
    enabled: !options.noCache,
    now,
  });
  report.cache = cache.stats;
  const itemsById = new Map();
  for (const brand of brands) {
    const query = `"${brand}" AND perfume`;
    let items = cache.get(query);
    if (!items) {
      const url = `${EUROPEANA_API}?${new URLSearchParams({
        query,
        reusability: "open",
        media: "true",
        thumbnail: "true",
        qf: "TYPE:IMAGE",
        rows: "24",
      })}`;
      const response = await fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT, "X-Api-Key": apiKey },
      });
      if ([401, 403, 429].includes(response.status)) {
        const retryAfter = Number(response.headers?.get?.("retry-after"));
        report.blocked = {
          brand,
          query,
          status: response.status,
          reason: response.status === 429 ? "rate-limited" : "authentication-failed",
          retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : null,
        };
        break;
      }
      if (!response.ok) {
        throw new Error(`Europeana request failed: HTTP ${response.status}`);
      }
      const data = await response.json();
      items = data.items ?? [];
      cache.set(query, items);
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    report.brandsSearched.push(brand);
    for (const item of items) {
      if (item?.id && !itemsById.has(item.id)) itemsById.set(item.id, item);
    }
  }
  const items = [...itemsById.values()];
  report.itemsScanned = items.length;
  report.candidates = findEuropeanaCandidates(photoLess, items)
    .map(europeanaCandidateRecord)
    .sort((a, b) => a.id.localeCompare(b.id) || a.title.localeCompare(b.title));
  return report;
}

/** Parse the europeana.mjs command line. Unknown flags are an error. */
export function parseEuropeanaArgs(argv) {
  const args = {
    root: null,
    limitBrands: EUROPEANA_DEFAULT_BRAND_LIMIT,
    cacheTtlDays: EUROPEANA_CACHE_TTL_DAYS,
    noCache: false,
  };
  const value = (flag, index) => {
    if (index + 1 >= argv.length) throw new Error(`${flag} needs a value`);
    return argv[index + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--no-cache") args.noCache = true;
    else if (argv[i] === "--root") args.root = value(argv[i], i++);
    else if (argv[i] === "--limit-brands") {
      const limit = Number(value(argv[i], i++));
      if (!Number.isInteger(limit) || limit < 1) {
        throw new Error("--limit-brands needs a positive whole number");
      }
      args.limitBrands = limit;
    } else if (argv[i] === "--cache-ttl-days") {
      const days = Number(value(argv[i], i++));
      if (!Number.isFinite(days) || days < 0) {
        throw new Error("--cache-ttl-days needs a non-negative number of days");
      }
      args.cacheTtlDays = days;
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return args;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  try {
    const args = parseEuropeanaArgs(process.argv.slice(2));
    const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const report = await runEuropeana({
      root,
      limitBrands: args.limitBrands,
      cacheTtlDays: args.cacheTtlDays,
      noCache: args.noCache,
    });
    if (report.skipped === "no-api-key") {
      console.log(
        "Europeana: skipped, EUROPEANA_API_KEY is not set " +
          "(free key from a Europeana account; Actions secret / local env only)",
      );
    } else {
      console.log(
        `Europeana: catalogue ${report.catalogueTotal}, photos ${report.withPhoto}; ` +
          `brands searched ${report.brandsSearched.length}, items scanned ${report.itemsScanned}, ` +
          `candidates ${report.candidates.length} (candidate finder only, nothing applied)`,
      );
      for (const candidate of report.candidates) {
        console.log(
          `  ? ${candidate.id} <- "${candidate.title}" (${candidate.licence}, ${candidate.author ?? "unknown author"})` +
            `${candidate.ambiguous ? " [ambiguous: matches more than one entry]" : ""}`,
        );
        console.log(`      ${candidate.sourceUrl}`);
        console.log(`      ${candidate.imageUrl}`);
      }
      if (report.blocked) {
        console.log(
          `  ! Europeana ${report.blocked.reason === "authentication-failed" ? "authentication failed" : "rate-limited the scan"} ` +
            `at brand "${report.blocked.brand}" (HTTP ${report.blocked.status}` +
            `${report.blocked.retryAfterSeconds ? `, retry after ${report.blocked.retryAfterSeconds}s` : ""}); ` +
            "stopped rather than retrying into a longer block",
        );
      }
    }
  } catch (error) {
    console.error(`Europeana photo scan failed: ${error?.message ?? error}`);
    process.exit(1);
  }
}
