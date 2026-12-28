// Wikimedia Commons bottle-photo candidates and reviewed ingest.
//
// Commons files are individually licensed (CC0, public domain, CC BY or
// CC BY-SA), so a bottle photo may be reused when the file's own licence
// and author are recorded in photos.json and rendered as credit. File
// titles rarely state brand + name + concentration unambiguously, so
// this source never auto-applies, exactly like Open Beauty Facts:
//
//   node scripts/photo-feed/commons.mjs [--root <repo>]
//     [--apply --only <id>=<File:Title> ...]
//     [--reject "<id>|<File:Title>|<reason>" ...] [--reject-only]
//     [--cache-ttl-days <days>] [--no-cache] [--refresh-cache]
//
// --reject-only records reviewed rejections without scanning, for
// recording a review batch without another full Commons pass.
//
// Scan responses are cached on disk (scripts/photo-feed/
// .commons-cache.json, gitignored) for seven days by default, so a
// scan that times out resumes from what it already fetched instead
// of starting again; --no-cache bypasses the cache entirely and
// --refresh-cache refetches everything and overwrites it. Applying a
// reviewed file always fetches it fresh, so the licence recorded is
// the licence in force at apply time.
//
// The dry-run scans the "Perfumes and colognes by brand" category tree
// plus the wider "Perfumes", "Colognes", "Fragrances", "Scent
// bottles" and "Eau de toilette" trees (one
// subcategory level each), and runs Commons searches per brand that
// still has photo-less entries ("<brand>" perfume, again with parfum —
// a single OR query ranks the two terms' files against each other and
// drops most of one side — and intitle:"<brand>", because many bottle
// files are titled with the house and fragrance alone and carry neither
// word), because
// many bottle files sit outside the brand tree entirely (Daisy by Marc
// Jacobs is filed only under "Perfumes"; the Guerlain classics are
// under "Guerlain scent bottles"). It keeps files whose title names a
// catalogue fragrance that has no photo yet and whose brand agrees in
// the title or the category, and reports only files under an allowed
// licence.
// A human visually reviews each candidate (wrong variant, box-only and
// multi-bottle shots all occur) and applies the reviewed ones by id and
// file title. The applied image is the 800px Commons derivative, pinned
// by SHA-256 like every other photo; the file page is the source and
// the Commons author is the credit. Reviewed rejections persist in
// commons-state.json so the same file is not re-proposed for an entry.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "./coverage.mjs";
import { downloadImage, normaliseText, validateImageBytes } from "./match-photos.mjs";

const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const CATEGORY_ROOTS = [
  "Category:Perfumes and colognes by brand",
  "Category:Perfumes",
  "Category:Colognes",
  "Category:Fragrances",
  "Category:Scent bottles",
  "Category:Eau de toilette",
];
const USER_AGENT = "Sillage-photo-ingest/1.0 (https://t3hj.github.io/Sillage/)";
const ALLOWED_LICENCE = /^(cc0|public domain|cc by(?!-nc|-nd)(-sa)? \d\.\d)$/i;

/** True for licences Sillage may reuse with the recorded attribution. */
export function commonsLicenceAllowed(licenceShortName) {
  return ALLOWED_LICENCE.test(String(licenceShortName ?? "").trim());
}

// On-disk cache of Commons API responses. A full scan is hundreds of
// requests (six category trees plus three searches per photo-less
// brand) and has timed out part-way, losing every response it had
// already fetched. Caching each response keyed by its request
// parameters means a rerun only fetches what is missing or stale, so
// an interrupted scan resumes instead of starting again. Only public
// Commons API JSON is stored — no credentials are involved in these
// requests — and only the fields the scan reads, so the file stays a
// few megabytes rather than tens. The cache file is gitignored; it is
// a local accelerator, never a source of truth, and a corrupt or
// unreadable one is ignored rather than failing the scan.
export const COMMONS_CACHE_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHED_EXTMETADATA_KEYS = ["LicenseShortName", "LicenseUrl", "Artist"];

/** Stable cache key for one Commons API request's parameters. */
export function commonsCacheKey(params) {
  return JSON.stringify(
    Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => [key, String(value)]),
  );
}

/**
 * The parts of a Commons API response the scan reads: continuation,
 * category members, and each page's title, categories and imageinfo
 * (with only the licence and artist metadata). Everything else the
 * API returns is dropped before caching.
 */
export function trimCommonsResponse(data) {
  if (!data || typeof data !== "object") return data;
  const trimmed = {};
  if (data.continue) trimmed.continue = data.continue;
  const query = {};
  if (data.query?.categorymembers) {
    query.categorymembers = data.query.categorymembers.map((member) => ({
      title: member.title,
    }));
  }
  if (data.query?.pages) {
    query.pages = Object.fromEntries(
      Object.entries(data.query.pages).map(([pageId, page]) => {
        const kept = { title: page.title };
        if (page.categories) {
          kept.categories = page.categories.map((category) => ({
            title: category.title,
          }));
        }
        if (page.imageinfo) {
          kept.imageinfo = page.imageinfo.map((info) => {
            const keptInfo = {};
            for (const key of ["width", "height", "url", "thumburl", "descriptionurl"]) {
              if (info[key] !== undefined) keptInfo[key] = info[key];
            }
            if (info.extmetadata) {
              keptInfo.extmetadata = Object.fromEntries(
                CACHED_EXTMETADATA_KEYS.filter((key) => info.extmetadata[key] !== undefined).map(
                  (key) => [key, { value: info.extmetadata[key].value }],
                ),
              );
            }
            return keptInfo;
          });
        }
        return [pageId, kept];
      }),
    );
  }
  trimmed.query = query;
  return trimmed;
}

/**
 * A TTL cache for Commons API responses, persisted atomically to
 * `path` (in memory only when no path is given). Entries older than
 * `ttlDays` count as misses. `enabled: false` (--no-cache) reads and
 * writes nothing; `refresh: true` (--refresh-cache) ignores what is
 * on disk and overwrites it with fresh responses. The file is
 * flushed periodically as responses arrive, not just at the end, so
 * a scan killed by a timeout still leaves a usable cache behind.
 * Flush failures warn and let the scan continue: losing the cache
 * must never lose the report.
 */
export function createCommonsCache(options = {}) {
  const {
    path = null,
    ttlDays = COMMONS_CACHE_TTL_DAYS,
    enabled = true,
    refresh = false,
    now = () => Date.now(),
    onWarn = null,
    flushEveryEntries = 25,
    flushIntervalMs = 5000,
  } = options;
  if (!Number.isFinite(ttlDays) || ttlDays < 0) {
    throw new Error(`Cache TTL must be a non-negative number of days, got ${ttlDays}`);
  }
  const stats = { hits: 0, misses: 0, stored: 0, flushes: 0 };
  let entries = {};
  if (enabled && path && !refresh && existsSync(path)) {
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      if (
        !parsed ||
        typeof parsed !== "object" ||
        !parsed.entries ||
        typeof parsed.entries !== "object" ||
        Array.isArray(parsed.entries)
      ) {
        throw new Error("unexpected cache shape");
      }
      entries = parsed.entries;
    } catch (error) {
      entries = {};
      onWarn?.(`Ignoring unreadable Commons cache ${path}: ${error.message}`);
    }
  }
  const isFresh = (entry) => {
    if (!entry || typeof entry !== "object" || !("data" in entry)) return false;
    const fetchedAt = Date.parse(entry.fetchedAt);
    return Number.isFinite(fetchedAt) && now() - fetchedAt <= ttlDays * DAY_MS;
  };
  let dirty = false;
  let dirtyCount = 0;
  let lastFlushAt = now();
  for (const [key, entry] of Object.entries(entries)) {
    if (!isFresh(entry)) {
      delete entries[key];
      dirty = true;
      dirtyCount++;
    }
  }
  function flush() {
    if (!enabled || !path || !dirty) return false;
    try {
      writeFileAtomic(path, JSON.stringify({ version: 1, entries }) + "\n");
    } catch (error) {
      onWarn?.(`Could not write Commons cache ${path}: ${error.message}`);
      return false;
    }
    dirty = false;
    dirtyCount = 0;
    lastFlushAt = now();
    stats.flushes++;
    return true;
  }
  return {
    stats,
    get size() {
      return Object.keys(entries).length;
    },
    get(params) {
      if (!enabled) {
        stats.misses++;
        return undefined;
      }
      const key = commonsCacheKey(params);
      const entry = entries[key];
      if (entry && isFresh(entry)) {
        stats.hits++;
        return entry.data;
      }
      if (entry) {
        delete entries[key];
        dirty = true;
        dirtyCount++;
      }
      stats.misses++;
      return undefined;
    },
    set(params, data) {
      if (!enabled) return;
      entries[commonsCacheKey(params)] = {
        fetchedAt: new Date(now()).toISOString(),
        data: trimCommonsResponse(data),
      };
      stats.stored++;
      dirty = true;
      dirtyCount++;
      if (dirtyCount >= flushEveryEntries || now() - lastFlushAt >= flushIntervalMs) {
        flush();
      }
    },
    flush,
  };
}

export function stripHtml(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function phraseIn(phrase, text) {
  return phrase && ` ${text} `.includes(` ${phrase} `);
}

const squash = (text) => text.replace(/ /g, "");

// House spellings file titles and categories use instead of the
// catalogue brand. Only unambiguous shortenings: a candidate still needs
// the fragrance name in the title and a human review before use.
const BRAND_ALIASES = new Map([
  ["yves saint laurent", ["ysl"]],
  ["giorgio armani", ["armani", "emporio armani"]],
  ["hugo boss", ["boss"]],
  ["maison francis kurkdjian", ["mfk"]],
  ["dolce and gabbana", ["dolce gabbana"]],
  ["paco rabanne", ["rabanne"]],
  ["rabanne", ["paco rabanne"]],
  ["kilian paris", ["kilian"]],
  ["kilian", ["kilian paris"]],
  ["jo malone london", ["jo malone"]],
  ["maison margiela fragrances", ["maison margiela"]],
  ["frederic malle", ["editions de parfums frederic malle"]],
]);

const FRAGRANCE_CONTEXT =
  /\b(perfume|parfum|cologne|fragrance|bottle|flacon|scent|toilette)\b|eau de/;

/**
 * Everything about an entry the candidate test needs, computed once.
 * The weekly scan tests ~2,000 photo-less entries against ~8,500
 * licensed files; normalising the entry, the title and the categories
 * again for every pair took ~22s for 200 entries against a synthetic
 * 8,463-file scan. Prepared entries/files plus the name index in
 * findCommonsCandidates() keep the same decisions without the
 * quadratic scan, which matters now the report runs every week.
 */
function prepareCommonsEntry(entry) {
  const name = normaliseText(entry.name);
  const brand = normaliseText(entry.brand);
  const nameWords = name.split(" ").filter(Boolean);
  const brandWordSet = new Set(brand.split(" "));
  return {
    entry,
    name,
    brand,
    valid: name.length >= 4 && Boolean(brand),
    brandPhrases: [brand, ...(BRAND_ALIASES.get(brand) ?? [])],
    nameWords,
    squashedName: squash(name),
    squashedBrandName: `${squash(brand)}${squash(name)}`,
    brandWords: brand.split(" ").filter((word) => word.length > 2),
    nameIsHouseWords: nameWords.every((word) => brandWordSet.has(word)),
    hasDistinctiveWord: nameWords.some((word) => word.length >= 3 && !brandWordSet.has(word)),
  };
}

function prepareCommonsFile(fileTitle, categories = []) {
  const title = normaliseText(
    String(fileTitle)
      .replace(/^File:/i, "")
      .replace(/\.[a-z0-9]+$/i, ""),
  );
  const titleWords = title.split(" ").filter(Boolean);
  const normalisedCategories = categories.map((category) =>
    normaliseText(String(category).replace(/^Category:/i, "")),
  );
  // Adjacent title words joined together ("Flower Bomb" -> "flowerbomb"),
  // plus each word with trailing digits stripped ("Calvinkleinobsession1").
  const joined = new Set();
  const singleWords = new Set();
  for (let i = 0; i < titleWords.length; i++) {
    let run = "";
    for (let j = i; j < titleWords.length; j++) {
      run += titleWords[j];
      joined.add(run);
    }
    singleWords.add(titleWords[i]);
    singleWords.add(titleWords[i].replace(/\d+$/, ""));
  }
  return {
    title,
    titleWords,
    titleWordSet: new Set(titleWords),
    normalisedCategories,
    joined,
    singleWords,
    hasContext:
      FRAGRANCE_CONTEXT.test(title) ||
      normalisedCategories.some((normalised) => FRAGRANCE_CONTEXT.test(normalised)),
  };
}

function commonsCandidatePrepared(preparedEntry, preparedFile) {
  if (!preparedEntry.valid) return false;
  const { name, brandPhrases, nameWords } = preparedEntry;
  const { title, titleWords, titleWordSet, normalisedCategories } = preparedFile;
  const brandInTitle = brandPhrases.some((phrase) => phraseIn(phrase, title));
  // Adjacent title words joining to the name, or one title word that is
  // the house and name run together ("Calvinkleinobsession1"). A plain
  // substring test would also match Muse inside Musée.
  const spacingMatch =
    preparedFile.joined.has(preparedEntry.squashedName) ||
    preparedFile.singleWords.has(preparedEntry.squashedBrandName);
  const nameInTitle =
    phraseIn(name, title) ||
    spacingMatch ||
    (brandInTitle && nameWords.length > 1 && nameWords.every((word) => titleWordSet.has(word)));
  if (!nameInTitle) return false;
  const brandAgrees =
    brandInTitle ||
    normalisedCategories.some(
      (normalised) =>
        brandPhrases.some((phrase) => phraseIn(phrase, normalised)) ||
        preparedEntry.brandWords.some((word) => phraseIn(word, normalised)),
    );
  if (!brandAgrees) return false;
  if (preparedFile.hasContext) return true;
  if (preparedEntry.nameIsHouseWords) return false;
  return preparedEntry.hasDistinctiveWord && titleWords.length <= 6;
}

/**
 * Candidate test for one Commons file against one catalogue entry: the
 * fragrance name appears in the file title — as a phrase, with word
 * spacing ignored where adjacent title words join to the name ("Flower
 * Bomb" for Flowerbomb, "L'Interdit" for the catalogue's LInterdit), or
 * with every name word present where the house name sits inside it
 * ("Daisy Marc Jacobs Eau So Fresh") — and the brand (or an
 * unambiguous house alias) agrees in the title or in one of the
 * categories the file was found under.
 *
 * The house-title search also returns fashion, people and places, so a
 * candidate additionally needs fragrance context in the title or its
 * categories, or a short product-style title ("Burberry London",
 * "Acqua di Parma Colonia"). A name made only of house words (Dolce,
 * Eilish, Nina) needs the context outright: every file titled with the
 * house would otherwise be a candidate. This only surfaces candidates
 * for visual review; it is not a match decision.
 */
export function commonsCandidateFor(entry, fileTitle, categories = []) {
  return commonsCandidatePrepared(
    prepareCommonsEntry(entry),
    prepareCommonsFile(fileTitle, categories),
  );
}

/**
 * Every (entry, file) candidate pair, found through a name index
 * instead of testing every pair. A candidate's name must reach the
 * title as a phrase or with every name word present (so its first name
 * word is a title word), as adjacent title words joined together (so
 * its squashed name is a joined run), or run together with the house
 * name in one title word; indexing entries under those three keys and
 * only testing the union per file cannot miss a candidate the pairwise
 * test would find, and the full test still decides each pair.
 * Returns { pairs: [{ entry, file }], pairsChecked }.
 */
export function findCommonsCandidates(entries, files) {
  const byFirstWord = new Map();
  const bySquashedName = new Map();
  const bySquashedBrandName = new Map();
  const add = (map, key, prepared) => {
    if (!key) return;
    const bucket = map.get(key);
    if (bucket) bucket.push(prepared);
    else map.set(key, [prepared]);
  };
  for (const entry of entries) {
    const prepared = prepareCommonsEntry(entry);
    if (!prepared.valid) continue;
    add(byFirstWord, prepared.nameWords[0], prepared);
    add(bySquashedName, prepared.squashedName, prepared);
    add(bySquashedBrandName, prepared.squashedBrandName, prepared);
  }
  const pairs = [];
  let pairsChecked = 0;
  for (const file of files) {
    const preparedFile = prepareCommonsFile(file.title, file.categories);
    const candidates = new Set();
    for (const word of preparedFile.titleWordSet) {
      for (const prepared of byFirstWord.get(word) ?? []) candidates.add(prepared);
    }
    for (const joined of preparedFile.joined) {
      for (const prepared of bySquashedName.get(joined) ?? []) candidates.add(prepared);
    }
    for (const word of preparedFile.singleWords) {
      for (const prepared of bySquashedBrandName.get(word) ?? []) candidates.add(prepared);
    }
    for (const prepared of candidates) {
      pairsChecked++;
      if (commonsCandidatePrepared(prepared, preparedFile)) {
        pairs.push({ entry: prepared.entry, file });
      }
    }
  }
  return { pairs, pairsChecked };
}

/** Parse one reviewed apply spec: "<catalogue-id>=<File:Title>". */
export function parseCommonsApplySpec(spec) {
  const eq = String(spec).indexOf("=");
  if (eq < 1) throw new Error(`--only needs <id>=<File:Title>, got "${spec}"`);
  const id = String(spec).slice(0, eq).trim();
  const file = String(spec)
    .slice(eq + 1)
    .trim();
  if (!id || !/^File:/i.test(file)) {
    throw new Error(`--only needs <id>=<File:Title>, got "${spec}"`);
  }
  return { id, file };
}

function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * A counting semaphore: at most `limit` requests in flight across the
 * whole scan, however the category and brand work is fanned out.
 * Commons is volunteer-run and has rate-limited this scan before, so
 * the bound is a hard cap, not a per-phase one.
 */
function createRequestLimiter(limit) {
  let active = 0;
  const waiting = [];
  return async function limited(task) {
    if (active < limit && waiting.length === 0) {
      active++;
    } else {
      // The finishing request hands its slot straight to this one, so
      // `active` already counts it when it resumes.
      await new Promise((resolve) => waiting.push(resolve));
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

function createCommonsClient(fetchImpl, { cache = null, concurrency = 4, onWarn = null } = {}) {
  return { fetchImpl, cache, onWarn, limited: createRequestLimiter(concurrency) };
}

async function commonsApi(client, params, tracker = null) {
  const cached = client.cache?.get(params);
  if (cached !== undefined) {
    if (tracker) tracker.cached++;
    return cached;
  }
  if (tracker) tracker.fetched++;
  // maxlag asks Commons to refuse the request rather than serve it
  // from a lagging replica; the refusal is retried below like a 429.
  const url = `${COMMONS_API}?${new URLSearchParams({ format: "json", maxlag: "5", ...params })}`;
  // Commons rate-limits this scan with HTTP 429; back off and retry a
  // few times instead of losing the whole weekly report to one refusal.
  for (let attempt = 0; ; attempt++) {
    const { response, data } = await client.limited(async () => {
      const fetched = await client.fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT },
      });
      return { response: fetched, data: fetched.ok ? await fetched.json() : null };
    });
    if (response.ok && !data?.error) {
      client.cache?.set(params, data);
      return data;
    }
    const retryable =
      response.status === 429 ||
      response.status === 503 ||
      data?.error?.code === "maxlag" ||
      data?.error?.code === "ratelimited" ||
      data?.error?.code === "cirrussearch-too-busy-error";
    // Search load-shedding gets one retry after a longer pause, not
    // three quick ones: hammering a busy search cluster helps nobody,
    // and the skipped request is retried on the next run anyway.
    const busySearch = data?.error?.code === "cirrussearch-too-busy-error";
    if (!retryable || attempt >= (busySearch ? 1 : 3)) {
      if (busySearch) {
        // Search stayed busy through every retry. Skip this one
        // request rather than losing the whole report to it, warn so
        // the gap is visible, and cache nothing so the next run
        // retries it instead of remembering an empty result.
        client.onWarn?.(
          `Commons search too busy, skipping for this run: ${params.gsrsearch ?? JSON.stringify(params)}`,
        );
        return { query: {} };
      }
      const detail = data?.error
        ? `${data.error.code}: ${data.error.info ?? "no detail"}`
        : `HTTP ${response.status}`;
      throw new Error(`Wikimedia Commons request failed: ${detail}`);
    }
    const retryAfter = Number(response.headers?.get?.("retry-after"));
    const waitMs =
      Number.isFinite(retryAfter) && retryAfter >= 0
        ? Math.min(retryAfter, 30) * 1000
        : busySearch
          ? 10000
          : 2000 * 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

async function categoryMembers(client, category, type, tracker = null) {
  const titles = [];
  let continuation = {};
  for (;;) {
    const data = await commonsApi(
      client,
      {
        action: "query",
        list: "categorymembers",
        cmtitle: category,
        cmtype: type,
        cmlimit: "500",
        ...continuation,
      },
      tracker,
    );
    titles.push(...(data.query?.categorymembers ?? []).map((member) => member.title));
    if (!data.continue) break;
    continuation = data.continue;
  }
  return titles;
}

function imageInfoToFile(page, categories) {
  const info = page.imageinfo?.[0];
  if (!info) return null;
  const metadata = info.extmetadata ?? {};
  const value = (key) => stripHtml(metadata[key]?.value ?? "");
  return {
    title: page.title,
    categories,
    width: info.width,
    height: info.height,
    // Pin the derivative without the API's tracking query string.
    url: String(info.thumburl ?? info.url ?? "").split("?")[0],
    source: info.descriptionurl,
    licence: value("LicenseShortName"),
    licenceUrl: value("LicenseUrl"),
    artist: value("Artist"),
  };
}

async function categoryFiles(client, category, tracker = null) {
  const files = [];
  let continuation = {};
  for (;;) {
    const data = await commonsApi(
      client,
      {
        action: "query",
        generator: "categorymembers",
        gcmtitle: category,
        gcmtype: "file",
        gcmlimit: "500",
        prop: "imageinfo",
        iiprop: "url|size|extmetadata",
        iiurlwidth: "800",
        ...continuation,
      },
      tracker,
    );
    for (const page of Object.values(data.query?.pages ?? {})) {
      const file = imageInfoToFile(page, [category]);
      if (file) files.push(file);
    }
    if (!data.continue) break;
    continuation = data.continue;
  }
  return files;
}

/** Commons searches that surface one house's bottle files. */
export function commonsBrandSearchQueries(brand) {
  const house = String(brand).replace(/"/g, "");
  return [
    ...["perfume", "parfum"].map((term) => `"${house}" ${term} filetype:bitmap`),
    // Many bottle files are titled with the house and fragrance alone
    // ("Acqua di Parma Colonia") and carry neither perfume nor parfum,
    // so the two text searches never return them. The candidate test
    // still requires the fragrance name in the title, which keeps the
    // fashion and people photos this also returns out of the report.
    `intitle:"${house}" filetype:bitmap`,
    // Structured-data depicts (P180) statements name the fragrance a
    // file shows even when its title does not: Bvlgari Aqva
    // (File:Bvlgari AQVA.jpg) was found this way on 28 Dec 2026 after
    // every title/category scan missed it. The candidate test still
    // requires the fragrance name in the title, so depicts only widens
    // which files are read, never what is accepted.
    `haswbstatement:P180 "${house}" perfume filetype:bitmap`,
  ];
}

/**
 * Map with a small number of requests in flight. The scan is hundreds
 * of Commons API calls; strictly serial it outgrows the weekly
 * workflow's time budget, and unbounded parallelism would be rude to a
 * volunteer-run API that has rate-limited this scan before.
 */
export async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

async function brandSearchFiles(client, brand, tracker = null) {
  const files = [];
  for (const query of commonsBrandSearchQueries(brand)) {
    // Follow search pagination for up to three pages: a house with
    // hundreds of files (fashion, people, places) otherwise buries its
    // bottle files past the first relevance page, which is all the
    // scan used to read. The cap keeps the weekly scan bounded and
    // every page is cached like any other response.
    let continuation = {};
    for (let pageIndex = 0; pageIndex < 3; pageIndex++) {
      const data = await commonsApi(
        client,
        {
          action: "query",
          generator: "search",
          gsrsearch: query,
          gsrnamespace: "6",
          gsrlimit: "100",
          prop: "imageinfo|categories",
          iiprop: "url|size|extmetadata",
          iiurlwidth: "800",
          cllimit: "50",
          ...continuation,
        },
        tracker,
      );
      const pages = Object.values(data.query?.pages ?? {});
      for (const page of pages) {
        const categories = (page.categories ?? []).map((category) => category.title);
        const file = imageInfoToFile(page, categories);
        if (file) files.push(file);
      }
      if (!pages.length || !data.continue?.gsroffset) break;
      continuation = { gsroffset: String(data.continue.gsroffset) };
    }
  }
  return files;
}

/**
 * Every licensed file in the perfume category trees, plus one search
 * per brand that still needs photos, deduped by title. The brand tree
 * keeps its second subcategory level; the wider roots are scanned one
 * level deep so the weekly run stays bounded.
 *
 * Requests go through `options.cache` when one is given (see
 * createCommonsCache), so a rerun skips brand searches and category
 * listings already fetched within the TTL and only pays for what is
 * missing. `options.onProgress` receives one line per category root
 * and per brand, with file counts and how much came from cache, so a
 * run that times out still shows how far it got — and the cache it
 * flushed along the way makes the next run shorter. At most
 * `options.concurrency` (default 4) requests are in flight at once
 * across the whole scan.
 */
export async function scanCommonsFiles(fetchImpl = fetch, brands = [], options = {}) {
  const concurrency = options.concurrency ?? 4;
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error(`Concurrency must be a positive integer, got ${concurrency}`);
  }
  const cache = options.cache ?? null;
  const onProgress = options.onProgress ?? null;
  const client = createCommonsClient(fetchImpl, {
    cache,
    concurrency,
    onWarn: options.onWarn ?? onProgress,
  });
  const requestCounts = (tracker) =>
    cache ? ` (${tracker.cached} cached, ${tracker.fetched} fetched)` : "";
  try {
    const categories = new Set();
    await mapWithConcurrency(CATEGORY_ROOTS, concurrency, async (root) => {
      const tracker = { cached: 0, fetched: 0 };
      const subcategories = await categoryMembers(client, root, "subcat", tracker);
      categories.add(root);
      for (const category of subcategories) categories.add(category);
      let nestedCount = 0;
      if (root === CATEGORY_ROOTS[0]) {
        const nestedLists = await mapWithConcurrency(subcategories, concurrency, (category) =>
          categoryMembers(client, category, "subcat", tracker),
        );
        for (const nested of nestedLists) {
          nestedCount += nested.length;
          for (const category of nested) categories.add(category);
        }
      }
      onProgress?.(
        `Commons root ${root}: ${subcategories.length} subcategories` +
          (root === CATEGORY_ROOTS[0] ? `, ${nestedCount} nested` : "") +
          requestCounts(tracker),
      );
    });
    cache?.flush();

    const byTitle = new Map();
    const add = (file) => {
      const existing = byTitle.get(file.title);
      if (existing) existing.categories.push(...file.categories);
      else byTitle.set(file.title, file);
    };
    const categoryList = [...categories].sort();
    onProgress?.(`Commons categories: scanning ${categoryList.length} categories for files`);
    let categoriesDone = 0;
    let categoryFileCount = 0;
    const categoryFileLists = await mapWithConcurrency(
      categoryList,
      concurrency,
      async (category) => {
        const tracker = { cached: 0, fetched: 0 };
        const files = await categoryFiles(client, category, tracker);
        categoriesDone++;
        categoryFileCount += files.length;
        if (categoriesDone % 50 === 0 || categoriesDone === categoryList.length) {
          onProgress?.(
            `Commons categories: ${categoriesDone}/${categoryList.length} done, ` +
              `${categoryFileCount} files so far`,
          );
        }
        return files;
      },
    );
    for (const files of categoryFileLists) {
      for (const file of files) add(file);
    }
    cache?.flush();

    let brandsDone = 0;
    const brandFileLists = await mapWithConcurrency(brands, concurrency, async (brand) => {
      const tracker = { cached: 0, fetched: 0 };
      const files = await brandSearchFiles(client, brand, tracker);
      brandsDone++;
      onProgress?.(
        `Commons brand ${brandsDone}/${brands.length} ${brand}: ` +
          `${files.length} files${requestCounts(tracker)}`,
      );
      return files;
    });
    for (const files of brandFileLists) {
      for (const file of files) add(file);
    }

    const licensed = [...byTitle.values()].filter((file) => commonsLicenceAllowed(file.licence));
    onProgress?.(
      `Commons scan: ${byTitle.size} files, ${licensed.length} under an allowed licence` +
        (cache
          ? `; cache ${cache.stats.hits} hits, ${cache.stats.misses} misses, ` +
            `${cache.size} entries`
          : ""),
    );
    return licensed;
  } finally {
    // Even when the scan fails part-way, keep what it fetched.
    cache?.flush();
  }
}

async function fetchCommonsFile(fetchImpl, title) {
  // No cache here: applying a reviewed file re-checks its licence
  // against Commons as it stands now, not as a cached scan saw it.
  const data = await commonsApi(createCommonsClient(fetchImpl), {
    action: "query",
    titles: title,
    prop: "imageinfo",
    iiprop: "url|size|extmetadata",
    iiurlwidth: "800",
  });
  const page = Object.values(data.query?.pages ?? {})[0];
  const file = page ? imageInfoToFile(page, []) : null;
  if (!file) throw new Error(`No such Commons file: ${title}`);
  if (!commonsLicenceAllowed(file.licence)) {
    throw new Error(`${title} is licensed "${file.licence}", which Sillage may not reuse`);
  }
  return file;
}

export async function runCommons(options = {}) {
  const root = options.root;
  const apply = options.apply ?? false;
  const only = (options.only ?? []).map(parseCommonsApplySpec);
  if (apply && !only.length) {
    throw new Error(
      "--apply needs --only <id>=<File:Title>: Commons candidates must be visually reviewed first",
    );
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const explorerDir = join(root, "explorer", "dist");
  const catalogue = loadCatalogue(root);
  const byId = new Map(catalogue.map((entry) => [entry.id, entry]));
  const photosPath = join(explorerDir, "photos.json");
  const photos = existsSync(photosPath) ? JSON.parse(readFileSync(photosPath, "utf8")) : {};
  const statePath = join(root, "scripts", "photo-feed", "commons-state.json");
  const state = existsSync(statePath)
    ? JSON.parse(readFileSync(statePath, "utf8"))
    : { version: 1, rejected: {} };
  const rejected = state.rejected ?? {};
  const today = options.today ?? new Date().toISOString().slice(0, 10);

  const report = {
    date: today,
    apply,
    source: "wikimedia-commons",
    catalogueTotal: catalogue.length,
    withPhotoBefore: catalogue.filter((entry) => photos[entry.id]?.path).length,
    candidates: [],
    matched: [],
    rejected: [],
  };

  for (const spec of options.reject ?? []) {
    const [id, file, ...reason] = String(spec)
      .split("|")
      .map((part) => part.trim());
    if (!id || !file || !reason.length) {
      throw new Error('--reject needs "<id>|<File:Title>|<reason>"');
    }
    rejected[`${id}|${file}`] = { id, file, reason: reason.join("|"), reviewed: today };
    report.rejected.push({ id, error: `Reviewed and rejected: ${reason.join("|")}` });
  }

  if (!apply && !options.rejectOnly) {
    const brands = [
      ...new Set(catalogue.filter((entry) => !photos[entry.id]?.path).map((entry) => entry.brand)),
    ].sort();
    const cache = options.files
      ? null
      : createCommonsCache({
          path: options.cachePath ?? join(root, "scripts", "photo-feed", ".commons-cache.json"),
          ttlDays: options.cacheTtlDays ?? COMMONS_CACHE_TTL_DAYS,
          enabled: !options.noCache,
          refresh: options.refreshCache ?? false,
          now: options.now,
          onWarn: options.onWarn ?? options.onProgress ?? null,
        });
    const files =
      options.files ??
      (await scanCommonsFiles(fetchImpl, brands, {
        cache,
        concurrency: options.concurrency,
        onProgress: options.onProgress,
        onWarn: options.onWarn,
      }));
    if (cache) {
      report.cache = {
        hits: cache.stats.hits,
        misses: cache.stats.misses,
        stored: cache.stats.stored,
        entries: cache.size,
      };
    }
    report.filesScanned = files.length;
    const photoLess = catalogue.filter((entry) => !photos[entry.id]?.path);
    const { pairs, pairsChecked } = findCommonsCandidates(photoLess, files);
    report.candidatePairsChecked = pairsChecked;
    for (const { entry, file } of pairs) {
      if (rejected[`${entry.id}|${file.title}`]) continue;
      report.candidates.push({
        id: entry.id,
        file: file.title,
        licence: file.licence,
        artist: file.artist,
        source: file.source,
        imageUrl: file.url,
      });
    }
    report.candidates.sort((a, b) => a.id.localeCompare(b.id) || a.file.localeCompare(b.file));
  } else {
    for (const { id, file: title } of only) {
      const entry = byId.get(id);
      if (!entry) throw new Error(`Unknown catalogue id: ${id}`);
      if (photos[id]?.path) throw new Error(`${id} already has a bottle photo`);
      const file = await fetchCommonsFile(fetchImpl, title);
      const buffer = await downloadImage(file.url);
      const validated = validateImageBytes(buffer);
      const sha256 = sha256Hex(buffer);
      const duplicateOf = Object.entries(photos).find(
        ([otherId, photo]) => otherId !== id && photo?.sha256 === sha256,
      );
      if (duplicateOf)
        throw new Error(`Image duplicates the photo already used for ${duplicateOf[0]}`);
      const relative = `assets/bottles/${id}${validated.extension}`;
      const destination = join(explorerDir, relative);
      mkdirSync(dirname(destination), { recursive: true });
      writeFileAtomic(destination, buffer);
      photos[id] = {
        url: file.url,
        source: file.source,
        credit: file.artist || "Wikimedia Commons contributor",
        path: relative,
        width: validated.width,
        height: validated.height,
        format: validated.format,
        sha256,
        retrieved: today,
        sourceType: "wikimedia-commons",
        licence: file.licence,
        licenceUrl: file.licenceUrl,
        matchConfidence: "reviewed",
      };
      report.matched.push({ id, file: title, licence: file.licence, artist: file.artist });
    }
    const sorted = Object.fromEntries(
      Object.entries(photos).sort(([a], [b]) => a.localeCompare(b)),
    );
    writeFileAtomic(photosPath, JSON.stringify(sorted, null, 1) + "\n");
  }

  if (apply || (options.reject ?? []).length) {
    writeFileAtomic(statePath, JSON.stringify({ version: 1, rejected }, null, 1) + "\n");
  }
  report.withPhotoAfter = catalogue.filter((entry) => photos[entry.id]?.path).length;
  return report;
}

/** Parse the commons.mjs command line. Unknown flags are an error. */
export function parseCommonsArgs(argv) {
  const args = {
    root: null,
    apply: false,
    only: [],
    reject: [],
    rejectOnly: false,
    cacheTtlDays: COMMONS_CACHE_TTL_DAYS,
    noCache: false,
    refreshCache: false,
  };
  const value = (flag, index) => {
    if (index + 1 >= argv.length) throw new Error(`${flag} needs a value`);
    return argv[index + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--apply") args.apply = true;
    else if (argv[i] === "--reject-only") args.rejectOnly = true;
    else if (argv[i] === "--no-cache") args.noCache = true;
    else if (argv[i] === "--refresh-cache") args.refreshCache = true;
    else if (argv[i] === "--root") args.root = value(argv[i], i++);
    else if (argv[i] === "--only") args.only.push(value(argv[i], i++));
    else if (argv[i] === "--reject") args.reject.push(value(argv[i], i++));
    else if (argv[i] === "--cache-ttl-days") {
      const days = Number(value(argv[i], i++));
      if (!Number.isFinite(days) || days < 0) {
        throw new Error("--cache-ttl-days needs a non-negative number of days");
      }
      args.cacheTtlDays = days;
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  if (args.noCache && args.refreshCache) {
    throw new Error("--no-cache and --refresh-cache cannot be combined");
  }
  return args;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  try {
    const args = parseCommonsArgs(process.argv.slice(2));
    const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const report = await runCommons({
      root,
      apply: args.apply,
      only: args.only,
      reject: args.reject,
      rejectOnly: args.rejectOnly,
      cacheTtlDays: args.cacheTtlDays,
      noCache: args.noCache,
      refreshCache: args.refreshCache,
      onProgress: (line) => console.log(line),
    });
    console.log(
      `Wikimedia Commons: catalogue ${report.catalogueTotal}, photos ${report.withPhotoBefore} -> ` +
        `${report.withPhotoAfter} (${args.apply ? "applied" : "dry-run"})`,
    );
    if (!args.apply && !args.rejectOnly) {
      console.log(
        `Licensed files scanned ${report.filesScanned}; candidates ${report.candidates.length}`,
      );
      for (const candidate of report.candidates) {
        console.log(
          `  ? ${candidate.id} <- ${candidate.file} (${candidate.licence}, ${candidate.artist})`,
        );
        console.log(`      ${candidate.imageUrl}`);
      }
    }
    for (const match of report.matched) {
      console.log(`  + ${match.id} <- ${match.file} (${match.licence}, ${match.artist})`);
    }
    for (const rejection of report.rejected) console.log(`  ! ${rejection.id}: ${rejection.error}`);
  } catch (error) {
    console.error(`Commons photo ingest failed: ${error?.message ?? error}`);
    process.exit(1);
  }
}
