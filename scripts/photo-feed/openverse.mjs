// Openverse bottle-photo candidates.
//
// Openverse aggregates openly licensed images from other sites (Flickr,
// Wikimedia Commons and more) behind one free, licence-filterable API.
// That aggregation is also its limit: titles are generic, brand + name +
// concentration are rarely all stated, and the licence metadata is
// copied from the origin site rather than verified there. So, exactly
// like Open Beauty Facts and Wikimedia Commons, this is a candidate
// finder only:
//
//   node scripts/photo-feed/openverse.mjs [--root <repo>]
//     [--limit-brands <n>] [--cache-ttl-days <days>] [--no-cache]
//
// It searches per brand that still has photo-less entries, biggest gaps
// first, restricted to CC0, CC BY and CC BY-SA, and reports items whose
// title names a photo-less catalogue entry with the brand agreeing in
// title or tags, no stated concentration disagreeing, and no gift set /
// refill / deodorant / tester wording. Nothing is applied from here: a
// candidate is visually reviewed first, its licence is checked at the
// origin page (foreign_landing_url), and a Commons-origin file is then
// applied through commons.mjs, which re-reads the licence from Commons
// itself. Other origins stay in the QA queue until an apply route that
// verifies the licence at source exists.
//
// Anonymous Openverse search is tightly rate-limited (on a shared
// network the search allowance can be as low as 10 requests a day), so
// requests are spaced out, responses are cached on disk for seven days
// (scripts/photo-feed/.openverse-cache.json, gitignored), the default
// brand limit is small, and a 429 stops the scan and is reported with
// its retry-after instead of being retried into a longer block.
//
// A free registered application raises the allowance. Credentials come
// from the environment only -- OPENVERSE_CLIENT_ID +
// OPENVERSE_CLIENT_SECRET (exchanged for a bearer token at
// /v1/auth_tokens/token/), or a ready-made OPENVERSE_ACCESS_TOKEN --
// stored as Actions secrets / local env, never in the repo, never
// logged, and never written to the response cache. With neither set
// the scan stays anonymous; with only half of the client pair set it
// fails loudly instead of silently falling back to anonymous.
import { existsSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "./coverage.mjs";
import { commonsCandidateFor } from "./commons.mjs";
import { concentrationFromText, isExcludedRow, normaliseText } from "./match-photos.mjs";

const OPENVERSE_API = "https://api.openverse.org/v1/images/";
const OPENVERSE_TOKEN_API = "https://api.openverse.org/v1/auth_tokens/token/";
const USER_AGENT = "Sillage-photo-ingest/1.0 (https://t3hj.github.io/Sillage/)";
export const OPENVERSE_CACHE_TTL_DAYS = 7;
export const OPENVERSE_DEFAULT_BRAND_LIMIT = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

// CC0, CC BY and CC BY-SA only. Anything with a non-commercial or
// no-derivatives term is refused, however the API spelled it.
const ALLOWED_LICENCES = new Set(["cc0", "by", "by-sa"]);

/** True for Openverse licence codes Sillage may reuse with attribution. */
export function openverseLicenceAllowed(licence) {
  return ALLOWED_LICENCES.has(
    String(licence ?? "")
      .trim()
      .toLowerCase(),
  );
}

/** Display licence, e.g. "CC BY-SA 4.0", from an Openverse item. */
export function openverseLicenceLabel(item) {
  const licence = String(item?.license ?? "")
    .trim()
    .toLowerCase();
  if (!licence) return "";
  const version = String(item?.license_version ?? "").trim();
  const base = licence === "cc0" ? "CC0" : `CC ${licence.toUpperCase()}`;
  return version ? `${base} ${version}` : base;
}

/**
 * Resolve Openverse credentials from an environment map. Returns
 * { mode: "anonymous" }, { mode: "access-token", accessToken } or
 * { mode: "client-credentials", clientId, clientSecret }. A ready-made
 * access token wins over the client pair. Half a client pair is a
 * configuration error: it throws naming the missing variable (never
 * any value) rather than silently scanning anonymously.
 */
export function openverseCredentialsFromEnv(env = {}) {
  const clean = (value) => String(value ?? "").trim() || null;
  const accessToken = clean(env.OPENVERSE_ACCESS_TOKEN);
  if (accessToken) return { mode: "access-token", accessToken };
  const clientId = clean(env.OPENVERSE_CLIENT_ID);
  const clientSecret = clean(env.OPENVERSE_CLIENT_SECRET);
  if (!clientId && !clientSecret) return { mode: "anonymous" };
  if (!clientId) throw new Error("OPENVERSE_CLIENT_SECRET is set but OPENVERSE_CLIENT_ID is missing");
  if (!clientSecret) throw new Error("OPENVERSE_CLIENT_ID is set but OPENVERSE_CLIENT_SECRET is missing");
  return { mode: "client-credentials", clientId, clientSecret };
}

/**
 * Exchange client credentials for a bearer token. The token lives in
 * memory for this run only. Failures report the HTTP status alone:
 * the response body and the credentials are never echoed.
 */
async function fetchOpenverseToken(credentials, fetchImpl) {
  const response = await fetchImpl(OPENVERSE_TOKEN_API, {
    method: "POST",
    headers: {
      "User-Agent": USER_AGENT,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
    }).toString(),
  });
  if (!response.ok) {
    throw new Error(`Openverse token request failed: HTTP ${response.status}`);
  }
  const data = await response.json();
  const token = String(data?.access_token ?? "").trim();
  if (!token) throw new Error("Openverse token request returned no access_token");
  return token;
}

function itemTags(item) {
  return (item?.tags ?? [])
    .map((tag) => (typeof tag === "string" ? tag : tag?.name))
    .filter(Boolean);
}

/**
 * Candidate test for one Openverse item against one catalogue entry.
 * Reuses the Commons title test (name in title, brand in title or tags,
 * fragrance context or a short product-style title), then adds the
 * concentration and non-bottle guards. Returns null, or
 * { reviewReason } for a candidate that still needs visual review and
 * a licence check at the origin page.
 */
export function openverseCandidateFor(entry, item) {
  if (!openverseLicenceAllowed(item?.license)) return null;
  const title = String(item?.title ?? "").trim();
  if (!title || isExcludedRow(title)) return null;
  if (!String(item?.url ?? "").startsWith("https://")) return null;
  if (!commonsCandidateFor(entry, `File:${title}.jpg`, itemTags(item))) return null;
  const entryConc = (entry.concentration ?? "").trim() || null;
  const titleConc = concentrationFromText(title);
  if (titleConc && entryConc && titleConc !== entryConc) return null;
  const reasons = [];
  if (entryConc && !titleConc) reasons.push("concentration unstated in title");
  reasons.push("licence to verify at origin page");
  return { reviewReason: reasons.join("; ") };
}

/**
 * Every (entry, item) candidate pair. An item that candidates for more
 * than one entry is ambiguous -- the same bottle cannot be two
 * variants -- so every pair for it is flagged rather than guessed.
 */
export function findOpenverseCandidates(entries, items) {
  const pairs = [];
  const byItem = new Map();
  for (const item of items) {
    for (const entry of entries) {
      const candidate = openverseCandidateFor(entry, item);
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
export function openverseCandidateRecord(pair) {
  const { entry, item } = pair;
  return {
    id: entry.id,
    brand: entry.brand,
    name: entry.name,
    concentration: entry.concentration ?? null,
    sourceType: "openverse",
    title: String(item.title ?? "").trim(),
    licence: openverseLicenceLabel(item),
    licenceUrl: item.license_url ?? null,
    author: item.creator ?? null,
    authorUrl: item.creator_url ?? null,
    sourceUrl: item.foreign_landing_url ?? null,
    imageUrl: item.url ?? null,
    provider: item.provider ?? item.source ?? null,
    openverseId: item.id ?? null,
    reviewReason: pair.reviewReason,
    ambiguous: Boolean(pair.ambiguous),
  };
}

function createOpenverseCache({ path, ttlDays, enabled, now }) {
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
 * Scan Openverse for photo-less entries. Brands are searched biggest
 * gap first, up to `limitBrands`; a 429 stops the scan and is reported
 * as `blocked` with the retry-after seconds, keeping whatever was
 * already found (from cache or earlier queries).
 */
export async function runOpenverse(options = {}) {
  const root = options.root;
  const fetchImpl = options.fetchImpl ?? fetch;
  const limitBrands = options.limitBrands ?? OPENVERSE_DEFAULT_BRAND_LIMIT;
  const delayMs = options.delayMs ?? 4000;
  const now = options.now ?? (() => Date.now());
  const credentials = openverseCredentialsFromEnv(options.env ?? process.env);
  const catalogue = options.catalogue ?? loadCatalogue(root);
  const photos =
    options.photos ??
    JSON.parse(readFileSync(join(root, "explorer", "dist", "photos.json"), "utf8"));
  const photoLess = catalogue.filter((entry) => !photos[entry.id]?.path);
  const gapByBrand = new Map();
  for (const entry of photoLess) {
    gapByBrand.set(entry.brand, (gapByBrand.get(entry.brand) ?? 0) + 1);
  }
  const brands = [...gapByBrand.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limitBrands)
    .map(([brand]) => brand);
  const cache = createOpenverseCache({
    path:
      options.cachePath ??
      (root ? join(root, "scripts", "photo-feed", ".openverse-cache.json") : null),
    ttlDays: options.cacheTtlDays ?? OPENVERSE_CACHE_TTL_DAYS,
    enabled: !options.noCache,
    now,
  });
  const report = {
    date: options.today ?? new Date(now()).toISOString().slice(0, 10),
    source: "openverse",
    catalogueTotal: catalogue.length,
    withPhoto: catalogue.length - photoLess.length,
    brandsSearched: [],
    itemsScanned: 0,
    candidates: [],
    blocked: null,
    // Mode only, never a credential value.
    auth: credentials.mode,
    cache: cache.stats,
  };
  const itemsById = new Map();
  // Bearer token, fetched lazily on the first uncached query so a
  // fully cached scan makes no auth request at all.
  let bearerToken = credentials.mode === "access-token" ? credentials.accessToken : null;
  let tokenRequested = credentials.mode !== "client-credentials";
  for (const brand of brands) {
    const query = `"${brand}" perfume`;
    let items = cache.get(query);
    if (!items) {
      const url = `${OPENVERSE_API}?${new URLSearchParams({
        q: query,
        license: "cc0,by,by-sa",
        page_size: "20",
        fields:
          "id,title,creator,creator_url,license,license_version,license_url,url,foreign_landing_url,source,provider,width,height,tags",
      })}`;
      if (!tokenRequested) {
        tokenRequested = true;
        try {
          bearerToken = await fetchOpenverseToken(credentials, fetchImpl);
        } catch (error) {
          report.blocked = {
            brand,
            query,
            status: null,
            reason: "authentication-failed",
            detail: error.message,
            retryAfterSeconds: null,
          };
          break;
        }
      }
      const headers = { "User-Agent": USER_AGENT };
      if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
      const response = await fetchImpl(url, { headers });
      if (response.status === 429 || response.status === 401) {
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
        throw new Error(`Openverse request failed: HTTP ${response.status}`);
      }
      const data = await response.json();
      items = data.results ?? [];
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
  report.candidates = findOpenverseCandidates(photoLess, items)
    .map(openverseCandidateRecord)
    .sort((a, b) => a.id.localeCompare(b.id) || a.title.localeCompare(b.title));
  return report;
}

/** Parse the openverse.mjs command line. Unknown flags are an error. */
export function parseOpenverseArgs(argv) {
  const args = {
    root: null,
    limitBrands: OPENVERSE_DEFAULT_BRAND_LIMIT,
    cacheTtlDays: OPENVERSE_CACHE_TTL_DAYS,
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
    const args = parseOpenverseArgs(process.argv.slice(2));
    const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const report = await runOpenverse({
      root,
      limitBrands: args.limitBrands,
      cacheTtlDays: args.cacheTtlDays,
      noCache: args.noCache,
    });
    console.log(
      `Openverse: catalogue ${report.catalogueTotal}, photos ${report.withPhoto}; ` +
        `brands searched ${report.brandsSearched.length}, items scanned ${report.itemsScanned}, ` +
        `candidates ${report.candidates.length} (candidate finder only, nothing applied)`,
    );
    console.log(
      report.auth === "anonymous"
        ? "  anonymous search (set OPENVERSE_CLIENT_ID + OPENVERSE_CLIENT_SECRET for the higher registered allowance)"
        : `  authenticated via ${report.auth} credentials from the environment`,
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
        `  ! Openverse ${report.blocked.reason === "authentication-failed" ? "authentication failed" : "rate-limited the scan"} ` +
          `at brand "${report.blocked.brand}"` +
          `${report.blocked.status ? ` (HTTP ${report.blocked.status}` : " ("}` +
          `${report.blocked.retryAfterSeconds ? `, retry after ${report.blocked.retryAfterSeconds}s` : ""}); ` +
          "stopped rather than retrying into a longer block",
      );
    }
  } catch (error) {
    console.error(`Openverse photo scan failed: ${error?.message ?? error}`);
    process.exit(1);
  }
}
