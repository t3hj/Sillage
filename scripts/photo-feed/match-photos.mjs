// Match catalogue entries that have no real bottle photo against approved
// retailer product feeds (Awin Create-a-Feed CSVs) and add verified photo
// entries to explorer/dist/photos.json.
//
// What it does
// - Reads the shipped explorer catalogue (the unified catalogue-all.json,
//   every source included) and the existing photos.json manifest.
// - Reads one CSV feed per approved retailer from scripts/photo-feed/feeds/.
//   Feed URLs are never committed: they live in GitHub Actions secrets and
//   are downloaded into that directory by the monthly refresh workflow.
// - Matches on normalised brand + name + concentration. A feed row only
//   matches when the brand agrees, the name agrees after stripping brand,
//   concentration and size words, and the concentration agrees whenever the
//   feed row states one. Gift sets, refills, testers, deodorants, shower
//   gels and other non-bottle rows are excluded, and an ambiguous match
//   (two different images, same confidence) is skipped, never guessed.
// - For a genuine match it downloads the image (HTTPS only, 15 MB cap),
//   records its SHA-256 in the manifest — the same pinned-checksum model
//   explorer/scripts/fetch-photos.py verifies — and saves a copy under
//   explorer/dist/assets/bottles/<id>.<ext> for local preview. The image
//   file itself is not committed: the deploy workflow restores bottle
//   images from their source URLs and verifies them against the pinned
//   hash, so the manifest entry is the durable record. The app renders
//   photo.path, so a hotlinked URL alone would never display.
// - Entries with no match keep the monogram tile: nothing is written for
//   them, and the state file records them as unmatched so the next run
//   skips them unless the feed or the catalogue entry changed.
//
// What it never touches
// - Personal data. It reads only the public catalogue, photos.json and the
//   retailer feeds. It never reads collection.json, journal entries,
//   wishlist data, ratings or backups, and it sends nothing about the
//   user's collection to any retailer.
// - Licensing: images come only from feeds of advertisers that accepted
//   Sillage into their programme. Each photo links back to the retailer's
//   product page (the feed's deep link) and is credited "<Brand> /
//   <Retailer>", per Awin's permission for accepted publishers to use
//   product images from the datafeed.
//
// Usage
//   node scripts/photo-feed/match-photos.mjs [--root <repo root>]
//     [--feeds-dir <dir>] [--state <path>] [--dry-run]
//     [--limit <n>] [--checkpoint-every <n>]
//     [--preview --feed <csv> --out-dir <dir>]
//
// --limit <n> checks at most n entries this run (already-photographed
//   and unchanged entries do not count), so a first run against a large
//   accepted feed can be batched across runs: state records what was
//   checked, and the next run picks up where this one stopped.
// --checkpoint-every <n> writes photos.json and the state file
//   atomically after every n state changes (default 25), so a timeout
//   or crash mid-download keeps the photos matched so far instead of
//   losing the whole run and re-downloading them next time.
// --dry-run reports what would change without writing anything.
// --preview matches one feed file and writes the would-be manifest entries
//   and report into --out-dir only. It never touches the repo and never
//   downloads images; its output is labelled as a preview.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "./coverage.mjs";
import { parseFeedXml } from "./xml-feed.mjs";

export const MAX_IMAGE_BYTES = 15_000_000;
// A bottle shot must be legible on a card and in the detail view, and must
// not be a banner, swatch or tracking pixel. Retailer packshots already
// shipped are 386px+ on their short side, but a tall bottle in a 400px
// derivative is legitimately ~240px wide, so the floor is set by the long
// side (360px+, around the detail-view height) plus a short-side minimum that
// still rejects pixels and slivers.
export const MIN_IMAGE_SHORT_SIDE = 230;
export const MIN_IMAGE_LONG_SIDE = 360;
export const MIN_IMAGE_ASPECT = 0.4; // width / height
export const MAX_IMAGE_ASPECT = 2.5;

// Catalogue concentrations, longest phrases first so "Eau de Parfum" wins
// over the bare word "Parfum".
const CONCENTRATION_PHRASES = [
  ["extrait de parfum", "Extrait de Parfum"],
  ["eau de parfum", "Eau de Parfum"],
  ["eau de toilette", "Eau de Toilette"],
  ["eau de cologne", "Eau de Cologne"],
  ["eau fraiche", "Eau Fraiche"],
  ["parfum", "Parfum"],
  ["extrait", "Extrait de Parfum"],
  ["elixir", "Elixir"],
  ["edp", "Eau de Parfum"],
  ["edt", "Eau de Toilette"],
  ["edc", "Eau de Cologne"],
];

// Words that mark a feed row as something other than the plain bottle:
// gift sets, refills, testers, grooming products, discovery/mini sizes.
const EXCLUDED_PHRASES = [
  "gift set",
  "giftset",
  "coffret",
  "refill",
  "recharge",
  "tester",
  "deodorant",
  "shower gel",
  "body lotion",
  "body cream",
  "candle",
  "hair mist",
  "hair perfume",
  "miniature",
  "travel set",
  "travel spray",
  "travel",
  "discovery set",
  "discovery",
  "aftershave",
  "after shave",
  "body spray",
  "duo",
  "trio",
  "set of",
];

// Trailing words that do not change which brand a name refers to.
const BRAND_SUFFIXES = ["london", "paris", "parfums", "parfum", "beauty", "beaute"];

/** Lowercase, strip accents, collapse punctuation/space. */
export function normaliseText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function padWords(text) {
  return ` ${text} `;
}

/** Catalogue concentration named in the text, or null when none is named. */
export function concentrationFromText(value) {
  const text = padWords(normaliseText(value));
  for (const [phrase, concentration] of CONCENTRATION_PHRASES) {
    if (text.includes(padWords(phrase).trim() ? ` ${phrase} ` : phrase)) {
      return concentration;
    }
  }
  return null;
}

// Phrases that are safe to strip when comparing names. "Elixir" and
// "eau fraiche" are detected as concentrations above, but they are
// usually part of the fragrance name itself (1 Million Elixir, Versace
// Man Eau Fraiche are flankers, not the plain 1 Million / Versace Man),
// so stripping them would match a bottle photo to the wrong variant.
const STRIPPABLE_PHRASES = CONCENTRATION_PHRASES.filter(
  ([phrase]) => phrase !== "elixir" && phrase !== "eau fraiche",
);

/** Remove concentration words from normalised text. */
export function stripConcentration(value) {
  let text = padWords(normaliseText(value));
  for (const [phrase] of STRIPPABLE_PHRASES) {
    text = text.replaceAll(` ${phrase} `, " ");
  }
  return text.trim().replace(/\s+/g, " ");
}

/** Millilitres named in the text (ml, or fl oz converted), or null. */
export function sizeMlFromText(value) {
  // Read sizes from the raw text: normaliseText would turn "3.4" into "3 4".
  const text = String(value ?? "").toLowerCase();
  const ml = text.match(/(\d+(?:[.,]\d+)?)\s*ml\b/);
  if (ml) return Number(ml[1].replace(",", "."));
  const oz = text.match(/(\d+(?:[.,]\d+)?)\s*fl\.?\s*oz\b/);
  if (oz) return Math.round(Number(oz[1].replace(",", ".")) * 29.5735);
  return null;
}

/** True when the feed row names a non-bottle product. */
export function isExcludedRow(value) {
  const text = padWords(normaliseText(value));
  return EXCLUDED_PHRASES.some((phrase) => text.includes(` ${phrase} `));
}

function stripBrandSuffixes(brand) {
  const words = normaliseText(brand).split(" ").filter(Boolean);
  while (words.length > 1 && BRAND_SUFFIXES.includes(words[words.length - 1])) {
    words.pop();
  }
  return words.join(" ");
}

/** True when the two brand spellings refer to the same house. */
export function brandMatches(feedBrand, entryBrand) {
  const a = normaliseText(feedBrand);
  const b = normaliseText(entryBrand);
  if (!a || !b) return false;
  if (a === b) return true;
  return stripBrandSuffixes(a) === stripBrandSuffixes(b);
}

/** Comparable name: brand, concentration and size words removed. */
export function comparableName(entry) {
  return stripConcentration(entry.name ?? "");
}

/** Comparable name of a feed row: brand, concentration, size removed. */
export function comparableRowName(row) {
  // matchName carries evidence the listing title omits (for example a
  // concentration stated in Open Beauty Facts category tags); the shipped
  // product name stays in row.name for reporting.
  let text = normaliseText(row.matchName ?? row.name ?? "");
  if (row.brand) {
    // Feed names often use the short brand ("BDK …") while the feed's brand
    // column carries the full house name ("BDK Parfums"). Try the full
    // name, then the name without corporate suffixes, then the first word.
    const brand = normaliseText(row.brand);
    const variants = [brand, stripBrandSuffixes(brand), brand.split(" ")[0]].filter(Boolean);
    variants.sort((a, b) => b.length - a.length);
    for (const variant of variants) {
      if (text.startsWith(`${variant} `)) {
        text = text.slice(variant.length + 1);
        break;
      }
    }
  }
  text = stripConcentration(text);
  text = text.replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|fl oz)\b/g, " ").trim();
  return text.replace(/\s+/g, " ");
}

/**
 * Brand identity as an index key. brandMatches() agrees exactly when the
 * suffix-stripped normalised brands agree (equal brands strip equally),
 * so this key partitions rows the same way the pairwise test does.
 */
export function brandKey(brand) {
  const normalised = normaliseText(brand);
  return normalised ? stripBrandSuffixes(normalised) : "";
}

/**
 * Everything about a feed row that matching needs, computed once. A
 * retailer feed can carry tens of thousands of rows and the catalogue
 * ~2,000 photo-less entries; normalising every row again for every entry
 * made a full scan quadratic (measured 17s for 200 entries against a
 * 20,050-row synthetic feed). Preparing rows once and indexing them by
 * brand + comparable name keeps the same decisions at a fraction of the
 * cost, which is what lets a large accepted feed finish inside the
 * weekly workflow instead of timing out before any photo is written.
 * Returns null for rows that can never match (no name, non-bottle,
 * non-HTTPS image, no brand, nothing left of the name to compare).
 */
export function prepareRow(row) {
  const rowName = row?.matchName ?? row?.name;
  if (!rowName || isExcludedRow(rowName)) return null;
  if (!String(row.imageUrl ?? "").startsWith("https://")) return null;
  const key = brandKey(row.brand);
  const comparable = comparableRowName(row);
  if (!key || !comparable) return null;
  return {
    row,
    brandKey: key,
    comparable,
    rowConc: concentrationFromText(rowName),
    size: sizeMlFromText(rowName),
  };
}

/** Index prepared rows by brand key + comparable name for O(1) lookup. */
export function buildRowIndex(rows) {
  const index = new Map();
  let prepared = 0;
  for (const row of rows) {
    const entry = prepareRow(row);
    if (!entry) continue;
    prepared++;
    const key = `${entry.brandKey}\n${entry.comparable}`;
    const bucket = index.get(key);
    if (bucket) bucket.push(entry);
    else index.set(key, [entry]);
  }
  return { buckets: index, rows: rows.length, prepared };
}

export function pickBestCandidate(entry, preparedRows) {
  const entryConc = (entry.concentration ?? "").trim() || null;
  const candidates = [];
  for (const prepared of preparedRows) {
    if (prepared.rowConc && entryConc && prepared.rowConc !== entryConc) continue;
    candidates.push({
      row: prepared.row,
      confidence: prepared.rowConc && entryConc ? "exact" : "name-only",
      size: prepared.size,
    });
  }
  if (!candidates.length) return null;
  // Prefer concentration agreement, then the plain 100 ml bottle, then the
  // largest standard size. A tie on different images is ambiguous: skip.
  const rank = (c) => [
    c.confidence === "exact" ? 0 : 1,
    c.size === 100 ? 0 : 1,
    c.size ? -c.size : 0,
  ];
  candidates.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return 0;
  });
  const best = candidates[0];
  const bestRank = rank(best).join(",");
  const tied = candidates.filter((c) => rank(c).join(",") === bestRank);
  const images = new Set(tied.map((c) => normaliseImageUrl(c.row.imageUrl)));
  if (tied.length > 1 && images.size > 1) {
    return {
      ambiguous: true,
      candidates: tied.map(({ row, confidence }) => ({ row, confidence })),
    };
  }
  return { row: best.row, confidence: best.confidence };
}

/**
 * One feed row against one catalogue entry. Returns { row, confidence } on
 * a genuine match, or null. "exact" means the concentration agrees on both
 * sides; "name-only" means one side does not state a concentration.
 */
export function matchEntryToRows(entry, rows) {
  const entryName = comparableName(entry);
  const key = brandKey(entry.brand);
  if (!entryName || !key) return null;
  const prepared = [];
  for (const row of rows) {
    const candidate = prepareRow(row);
    if (candidate && candidate.brandKey === key && candidate.comparable === entryName) {
      prepared.push(candidate);
    }
  }
  return pickBestCandidate(entry, prepared);
}

/** Same decision as matchEntryToRows, against a buildRowIndex() index. */
export function matchEntryToIndex(entry, index) {
  const entryName = comparableName(entry);
  const key = brandKey(entry.brand);
  if (!entryName || !key) return null;
  return pickBestCandidate(entry, index.buckets.get(`${key}\n${entryName}`) ?? []);
}

/**
 * Catalogue entries grouped by brand + comparable name, for the
 * name-only sibling guard below. Built once per run: the catalogue is
 * ~2,000 entries and the guard is a bucket lookup, not a scan.
 */
export function buildSiblingIndex(catalogue) {
  const index = new Map();
  for (const entry of catalogue) {
    const key = `${brandKey(entry.brand)}\n${comparableName(entry)}`;
    const bucket = index.get(key);
    if (bucket) bucket.push(entry);
    else index.set(key, [entry]);
  }
  return index;
}

/**
 * True when another catalogue entry shares this entry's brand and
 * comparable name but states a different concentration. A name-only
 * feed match for such an entry is unsafe to auto-apply: the row does
 * not state its concentration (or the entry does not), so the bottle
 * in the photo could be the sibling variant. 39 photo-less entries in
 * the shipped catalogue have such a sibling (checked 18 Dec 2026).
 */
export function hasConcentrationSibling(entry, siblingIndex) {
  const key = `${brandKey(entry.brand)}\n${comparableName(entry)}`;
  const own = (entry.concentration ?? "").trim();
  return (siblingIndex.get(key) ?? []).some(
    (sibling) =>
      sibling.id !== entry.id &&
      (sibling.concentration ?? "").trim() !== "" &&
      (sibling.concentration ?? "").trim() !== own,
  );
}

export function normaliseImageUrl(url) {
  return String(url ?? "").trim();
}

/**
 * A feed EAN worth recording: 8-14 digits once spaces and hyphens are
 * removed, else null. The catalogue carries no EANs today, so this is
 * not a join key yet; it is cross-feed identity for de-duplication and
 * the future barcode join, recorded only when it looks like a GTIN.
 */
export function normaliseEan(value) {
  const digits = String(value ?? "").replace(/[\s-]/g, "");
  return /^\d{8,14}$/.test(digits) ? digits : null;
}

/** Minimal RFC 4180 CSV parser: quoted fields, embedded commas, CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      pushField();
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      pushRow();
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length) pushRow();
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const HEADER_CANDIDATES = {
  name: ["product_name", "product", "name", "title"],
  brand: ["brand", "brand_name", "merchant_brand", "manufacturer"],
  ean: ["ean", "gtin", "gtin13", "barcode", "upc"],
  imageUrl: ["aw_image_url", "image_url", "large_image", "imgurl", "image", "imageurl"],
  deepLink: ["aw_deep_link", "deep_link", "merchant_deep_link", "product_url", "url", "link"],
  price: ["price", "sale_price", "current_price"],
};

function pickColumn(headers, candidates) {
  const lower = headers.map((h) => normaliseText(h).replace(/\s+/g, "_"));
  for (const candidate of candidates) {
    const idx = lower.indexOf(candidate);
    if (idx !== -1) return idx;
  }
  return -1;
}

/** Map an Awin-style feed CSV to { name, brand, ean, imageUrl, deepLink, price } rows. */
export function parseFeedCsv(text) {
  const parsed = parseCsv(text);
  if (!parsed.length) return [];
  const headers = parsed[0];
  const idx = {};
  for (const [key, candidates] of Object.entries(HEADER_CANDIDATES)) {
    idx[key] = pickColumn(headers, candidates);
  }
  if (idx.name === -1 || idx.imageUrl === -1) return [];
  return parsed.slice(1).map((cells) => {
    const get = (i) => (i === -1 ? "" : (cells[i] ?? "").trim());
    return {
      name: get(idx.name),
      brand: get(idx.brand),
      ean: get(idx.ean),
      imageUrl: get(idx.imageUrl),
      deepLink: get(idx.deepLink),
      price: get(idx.price),
    };
  });
}

/** Width/height from PNG, JPEG or WebP bytes; null when unreadable. */
export function imageDimensions(buffer) {
  try {
    if (buffer.length > 24 && buffer.readUInt32BE(12) === 0x49484452) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    if (buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) break;
        const marker = buffer[offset + 1];
        const length = buffer.readUInt16BE(offset + 2);
        if (
          marker >= 0xc0 &&
          marker <= 0xcf &&
          marker !== 0xc4 &&
          marker !== 0xc8 &&
          marker !== 0xcc
        ) {
          return {
            height: buffer.readUInt16BE(offset + 5),
            width: buffer.readUInt16BE(offset + 7),
          };
        }
        offset += 2 + length;
      }
    }
    if (
      buffer.length > 30 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
      const chunk = buffer.toString("ascii", 12, 16);
      if (chunk === "VP8X") {
        return {
          width: 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16)),
          height: 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16)),
        };
      }
      if (chunk === "VP8L") {
        const v = buffer.readUInt32LE(21);
        return { width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff) };
      }
      if (chunk === "VP8 ") {
        return {
          width: buffer.readUInt16LE(26) & 0x3fff,
          height: buffer.readUInt16LE(28) & 0x3fff,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Format sniffed from the bytes themselves, never from the URL or header. */
export function sniffImageFormat(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return "jpeg";
  if (
    buffer.length > 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  )
    return "png";
  if (
    buffer.length > 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp";
  return null;
}

const FORMAT_EXTENSION = { jpeg: ".jpg", png: ".png", webp: ".webp" };

/**
 * Validate downloaded bytes before they can enter photos.json.
 * Returns { format, extension, width, height } or throws with the reason.
 * A URL ending .jpg that serves HTML, a 1x1 pixel, or a wide banner is
 * rejected here rather than shipped as a broken bottle tile.
 */
export function validateImageBytes(buffer) {
  if (!buffer?.length) throw new Error("Image download was empty");
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error("Image exceeds 15 MB");
  const format = sniffImageFormat(buffer);
  if (!format) throw new Error("Image bytes are not JPEG, PNG or WebP");
  const dimensions = imageDimensions(buffer);
  if (!dimensions?.width || !dimensions?.height) {
    throw new Error(`Could not read ${format} dimensions`);
  }
  const { width, height } = dimensions;
  if (
    Math.min(width, height) < MIN_IMAGE_SHORT_SIDE ||
    Math.max(width, height) < MIN_IMAGE_LONG_SIDE
  ) {
    throw new Error(`Image is too small (${width}x${height})`);
  }
  const aspect = width / height;
  if (aspect < MIN_IMAGE_ASPECT || aspect > MAX_IMAGE_ASPECT) {
    throw new Error(`Image aspect ratio ${aspect.toFixed(2)} is not a bottle shot`);
  }
  return { format, extension: FORMAT_EXTENSION[format], width, height };
}

function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}

function entryHash(entry) {
  return sha256Hex(JSON.stringify([entry.brand, entry.name, entry.concentration ?? null]));
}

function loadJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function imageExtension(url) {
  const ext = extname(new URL(url).pathname).toLowerCase();
  if (ext === ".jpeg") return ".jpg";
  if ([".jpg", ".png", ".webp"].includes(ext)) return ext;
  return ".jpg";
}

export async function downloadImage(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Only HTTPS image sources are accepted");
  const response = await fetch(url, {
    headers: { "User-Agent": "Sillage-photo-feed/1.0" },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`Image download failed: HTTP ${response.status}`);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType && !contentType.startsWith("image/")) {
    throw new Error(`Image URL did not return an image (Content-Type: ${contentType})`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error("Image exceeds 15 MB");
  return buffer;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function positiveIntFlag(argv, i, flag) {
  const value = Number(argv[i + 1]);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${flag} needs a positive integer`);
  }
  return value;
}

function parseArgs(argv) {
  const args = {
    root: null,
    feedsDir: null,
    state: null,
    dryRun: false,
    preview: false,
    feed: null,
    outDir: null,
    limit: null,
    checkpointEvery: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--preview") args.preview = true;
    else if (arg === "--root") args.root = argv[++i];
    else if (arg === "--feeds-dir") args.feedsDir = argv[++i];
    else if (arg === "--state") args.state = argv[++i];
    else if (arg === "--feed") args.feed = argv[++i];
    else if (arg === "--out-dir") args.outDir = argv[++i];
    else if (arg === "--limit") {
      args.limit = positiveIntFlag(argv, i, arg);
      i++;
    } else if (arg === "--checkpoint-every") {
      args.checkpointEvery = positiveIntFlag(argv, i, arg);
      i++;
    }
  }
  return args;
}

function loadState(path) {
  if (!existsSync(path)) return { version: 1, updatedAt: null, feeds: {}, entries: {} };
  const state = loadJson(path);
  state.feeds ??= {};
  state.entries ??= {};
  return state;
}

function sortKeys(obj) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Per-retailer feed config from scripts/photo-feed/feeds.example.json:
 * display name and any brands a programme's terms forbid promoting
 * (Boots forbids Jo Malone, Dior and Chanel without brand permission),
 * so a terms restriction is enforced in code, not remembered. A missing
 * or unreadable config means no exclusions, never a guessed list.
 */
export function loadRetailerConfig(root) {
  const path = join(root, "scripts", "photo-feed", "feeds.example.json");
  if (!existsSync(path)) return new Map();
  try {
    const config = loadJson(path);
    return new Map(
      (config.retailers ?? [])
        .filter((retailer) => retailer?.slug)
        .map((retailer) => [retailer.slug, retailer]),
    );
  } catch {
    return new Map();
  }
}

/**
 * Run the matcher. Returns a report object; writes photos.json, the state
 * file and downloaded images unless dryRun/preview is set.
 */
export async function runMatcher(options) {
  const root = options.root;
  const explorerDir = join(root, "explorer", "dist");
  const catalogue = [...loadCatalogue(root)].sort((a, b) => a.id.localeCompare(b.id));
  const photosPath = join(explorerDir, "photos.json");
  const photos = existsSync(photosPath) ? loadJson(photosPath) : {};
  const statePath = options.state ?? join(root, "scripts", "photo-feed", "state.json");
  const state = options.preview
    ? { version: 1, updatedAt: null, feeds: {}, entries: {} }
    : loadState(statePath);
  const today = options.today ?? todayIso();
  const limit = options.limit ?? Infinity;
  const checkpointEvery = options.checkpointEvery ?? 25;
  for (const [name, value] of [
    ["limit", limit],
    ["checkpointEvery", checkpointEvery],
  ]) {
    if (value !== Infinity && (!Number.isInteger(value) || value < 1)) {
      throw new Error(`${name} must be a positive integer`);
    }
  }
  const fetchImage = options.downloadImage ?? downloadImage;

  // Feed inputs: one CSV per retailer, or a single file in preview mode.
  const retailerConfig = options.retailers ?? loadRetailerConfig(root);
  const feeds = [];
  if (options.preview) {
    const text = readFileSync(options.feed, "utf8");
    const slug = basename(options.feed, extname(options.feed));
    const isXml = extname(options.feed).toLowerCase() === ".xml";
    feeds.push({
      slug,
      name: retailerConfig.get(slug)?.name ?? slug,
      excludeBrands: options.excludeBrands ?? retailerConfig.get(slug)?.excludeBrands ?? [],
      config: retailerConfig.get(slug) ?? null,
      rows: isXml ? parseFeedXml(text) : parseFeedCsv(text),
      sha256: sha256Hex(text),
    });
  } else {
    const feedsDir = options.feedsDir ?? join(root, "scripts", "photo-feed", "feeds");
    if (existsSync(feedsDir)) {
      for (const file of readdirSync(feedsDir)
        .filter((f) => /\.(csv|xml)$/i.test(f))
        .sort()) {
        const text = readFileSync(join(feedsDir, file), "utf8");
        const slug = basename(file, extname(file));
        const isXml = extname(file).toLowerCase() === ".xml";
        feeds.push({
          slug,
          name: retailerConfig.get(slug)?.name ?? slug,
          excludeBrands: retailerConfig.get(slug)?.excludeBrands ?? [],
          config: retailerConfig.get(slug) ?? null,
          rows: isXml ? parseFeedXml(text) : parseFeedCsv(text),
          sha256: sha256Hex(text),
        });
      }
    }
  }

  // A feed whose programme image terms have not been captured in the
  // retailer config is never ingested, however it arrived: acceptance
  // into a programme is not by itself a recorded licence to use its
  // images. Capture licence + licenceUrl in feeds.example.json first.
  const skippedFeeds = [];
  for (let i = feeds.length - 1; i >= 0; i--) {
    const config = feeds[i].config;
    if (config?.requiresLicenceTerms && !(config.licence && config.licenceUrl)) {
      skippedFeeds.push({
        retailer: feeds[i].slug,
        reason:
          "programme image terms not captured in feeds.example.json (licence + licenceUrl required)",
      });
      feeds.splice(i, 1);
    }
  }

  const report = {
    date: today,
    catalogueTotal: catalogue.length,
    withPhoto: 0,
    onMonogram: 0,
    feedsAvailable: feeds.map((f) => ({ retailer: f.slug, rows: f.rows.length })),
    skippedFeeds,
    checked: 0,
    matched: 0,
    ambiguous: 0,
    review: 0,
    reviewIds: [],
    unmatched: 0,
    notChecked: 0,
    skippedAlreadyPhoto: 0,
    skippedUnchanged: 0,
    deferred: 0,
    checkpoints: 0,
    downloads: 0,
    failures: [],
    matchedIds: [],
  };

  // Index every feed row once; per-entry matching is then a bucket lookup
  // instead of a fresh scan (and re-normalisation) of the whole feed.
  const siblingIndex = buildSiblingIndex(catalogue);
  let excludedBrandRows = 0;
  const matchableRows = feeds.flatMap((f) => {
    const excluded = new Set((f.excludeBrands ?? []).map((brand) => brandKey(brand)));
    return f.rows
      .filter((row) => {
        if (excluded.size && excluded.has(brandKey(row.brand))) {
          excludedBrandRows++;
          return false;
        }
        return true;
      })
      .map((row) => ({ ...row, _feed: f }));
  });
  const rowIndex = buildRowIndex(matchableRows);
  report.excludedBrandRows = excludedBrandRows;
  report.feedRows = rowIndex.rows;
  report.feedRowsMatchable = rowIndex.prepared;
  const feedHashes = feeds
    .map((f) => f.sha256)
    .sort()
    .join("|");
  // Recorded before the loop so a checkpointed state file is complete
  // even if the run never reaches the end.
  for (const feed of feeds) {
    state.feeds[feed.slug] = { feedSha256: feed.sha256, rows: feed.rows.length, checkedAt: today };
  }
  if (feeds.length) state.updatedAt = today;

  const newPhotos = {};
  const stateChanged = { value: false };
  // Pinned hashes already in use, so the duplicate-packshot check stays
  // O(1) per download as the manifest grows.
  const hashOwner = new Map(
    Object.entries(photos)
      .filter(([, photo]) => photo?.sha256)
      .map(([id, photo]) => [photo.sha256, id]),
  );
  let changesSinceCheckpoint = 0;
  const persist = () => {
    writeFileAtomic(photosPath, JSON.stringify(sortKeys(photos), null, 1) + "\n");
    writeFileAtomic(
      statePath,
      JSON.stringify({ ...state, entries: sortKeys(state.entries) }, null, 1) + "\n",
    );
  };
  const noteChange = () => {
    stateChanged.value = true;
    changesSinceCheckpoint++;
    if (!options.preview && !options.dryRun && changesSinceCheckpoint >= checkpointEvery) {
      persist();
      report.checkpoints++;
      changesSinceCheckpoint = 0;
    }
  };
  for (const entry of catalogue) {
    const existing = photos[entry.id];
    if (existing?.path) {
      report.withPhoto++;
      report.skippedAlreadyPhoto++;
      continue;
    }
    const hash = entryHash(entry);
    const prior = state.entries[entry.id];
    if (
      prior &&
      (prior.status === "unmatched" || prior.status === "ambiguous" || prior.status === "review") &&
      prior.entrySha256 === hash &&
      prior.feedSha256 === feedHashes &&
      feeds.length > 0
    ) {
      report.onMonogram++;
      report.skippedUnchanged++;
      continue;
    }
    if (!feeds.length) {
      report.onMonogram++;
      report.notChecked++;
      continue;
    }
    if (report.checked >= limit) {
      report.onMonogram++;
      report.deferred++;
      continue;
    }
    report.checked++;
    const result = matchEntryToIndex(entry, rowIndex);
    if (!result) {
      report.onMonogram++;
      report.unmatched++;
      state.entries[entry.id] = {
        status: "unmatched",
        entrySha256: hash,
        feedSha256: feedHashes,
        checkedAt: today,
      };
      noteChange();
      continue;
    }
    if (result.ambiguous) {
      report.onMonogram++;
      report.ambiguous++;
      state.entries[entry.id] = {
        status: "ambiguous",
        entrySha256: hash,
        feedSha256: feedHashes,
        checkedAt: today,
        reason: "Two different images matched with equal confidence; no guess made.",
      };
      noteChange();
      continue;
    }
    if (result.confidence === "name-only" && hasConcentrationSibling(entry, siblingIndex)) {
      // The row (or the entry) states no concentration and a sibling
      // variant exists, so this photo could show the sibling's bottle.
      // Record it for review; never auto-apply a guessed variant.
      report.onMonogram++;
      report.review++;
      report.reviewIds.push(entry.id);
      state.entries[entry.id] = {
        status: "review",
        entrySha256: hash,
        feedSha256: feedHashes,
        checkedAt: today,
        reason:
          "Name-only match with a different-concentration sibling in the catalogue; concentration must be confirmed before this photo is used.",
      };
      noteChange();
      continue;
    }
    const { row } = result;
    const feed = row._feed;
    const imageUrl = normaliseImageUrl(row.imageUrl);
    if (options.preview || options.dryRun) {
      report.matched++;
      report.matchedIds.push(entry.id);
      if (options.preview) {
        newPhotos[entry.id] = {
          url: imageUrl,
          source: row.deepLink || feed.slug,
          credit: `${entry.brand} / ${feed.name}`,
          path: `assets/bottles/${entry.id}${imageExtension(imageUrl)}`,
          width: null,
          height: null,
          sha256: null,
          retrieved: today,
          ...(normaliseEan(row.ean) ? { ean: normaliseEan(row.ean) } : {}),
          preview: true,
        };
      }
      continue;
    }
    try {
      const buffer = await fetchImage(imageUrl);
      const validated = validateImageBytes(buffer);
      const sha256 = sha256Hex(buffer);
      // The same bytes under two catalogue entries means one of them is
      // the wrong bottle; never ship a duplicated packshot.
      const duplicateOf = hashOwner.get(sha256);
      if (duplicateOf && duplicateOf !== entry.id) {
        throw new Error(`Image duplicates the photo already used for ${duplicateOf}`);
      }
      const relative = `assets/bottles/${entry.id}${validated.extension}`;
      const destination = join(explorerDir, relative);
      writeFileAtomic(destination, buffer);
      photos[entry.id] = {
        url: imageUrl,
        source: row.deepLink || feed.slug,
        credit: `${entry.brand} / ${feed.name}`,
        path: relative,
        width: validated.width,
        height: validated.height,
        format: validated.format,
        sha256,
        retrieved: today,
        // Provenance: why Sillage may use this image, recorded per photo
        // so coverage can be audited without re-deriving it from the URL.
        sourceType: feed.config?.sourceType ?? "awin-feed",
        retailer: feed.name,
        licence:
          feed.config?.licence ??
          "Awin advertiser programme: product image from the accepted publisher datafeed",
        licenceUrl:
          feed.config?.licenceUrl ??
          "https://success.awin.com/s/article/Can-I-use-any-images-from-the-advertiser-s-website",
        matchConfidence: result.confidence,
        ...(normaliseEan(row.ean) ? { ean: normaliseEan(row.ean) } : {}),
      };
      report.matched++;
      report.matchedIds.push(entry.id);
      report.downloads++;
      report.withPhoto++;
      hashOwner.set(sha256, entry.id);
      state.entries[entry.id] = {
        status: "matched",
        feed: feed.slug,
        entrySha256: hash,
        feedSha256: feedHashes,
        checkedAt: today,
      };
      noteChange();
    } catch (error) {
      report.onMonogram++;
      report.failures.push({
        id: entry.id,
        feed: feed.slug,
        error: String(error?.message ?? error),
      });
    }
  }

  if (options.preview) {
    mkdirSync(options.outDir, { recursive: true });
    writeFileAtomic(
      join(options.outDir, "preview-photos.json"),
      JSON.stringify(sortKeys(newPhotos), null, 1) + "\n",
    );
    writeFileAtomic(
      join(options.outDir, "preview-report.json"),
      JSON.stringify({ preview: true, ...report }, null, 1) + "\n",
    );
  } else if (!options.dryRun) {
    if (stateChanged.value || !existsSync(photosPath) || !existsSync(statePath)) {
      persist();
    }
  }

  report.withPhoto = catalogue.filter((f) => photos[f.id]?.path).length;
  report.onMonogram = report.catalogueTotal - report.withPhoto;
  return report;
}

function printReport(report) {
  console.log(`Catalogue: ${report.catalogueTotal} entries`);
  console.log(`With a real photo: ${report.withPhoto}`);
  console.log(`On a monogram tile: ${report.onMonogram}`);
  console.log(
    `Feeds available: ${
      report.feedsAvailable.length
        ? report.feedsAvailable.map((f) => `${f.retailer} (${f.rows} rows)`).join(", ")
        : "none"
    }`,
  );
  console.log(
    `Checked: ${report.checked} · matched: ${report.matched} · ambiguous: ${report.ambiguous} · review (name-only with a concentration sibling): ${report.review} · unmatched: ${report.unmatched} · not checked (no feeds): ${report.notChecked} · already photographed (skipped): ${report.skippedAlreadyPhoto} · unchanged (skipped): ${report.skippedUnchanged} · deferred (batch limit): ${report.deferred} · downloads: ${report.downloads} · checkpoints: ${report.checkpoints}`,
  );
  if (report.failures.length) {
    console.log(`Failures: ${report.failures.length}`);
    for (const failure of report.failures)
      console.log(`  - ${failure.id} (${failure.feed}): ${failure.error}`);
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const root = args.root ?? join(scriptDir, "..", "..");
  try {
    if (args.preview && (!args.feed || !args.outDir)) {
      throw new Error("--preview needs --feed <csv> and --out-dir <dir>");
    }
    const report = await runMatcher({
      root,
      feedsDir: args.feedsDir,
      state: args.state,
      dryRun: args.dryRun,
      preview: args.preview,
      feed: args.feed,
      outDir: args.outDir,
      limit: args.limit ?? undefined,
      checkpointEvery: args.checkpointEvery ?? undefined,
    });
    printReport(report);
  } catch (error) {
    console.error(`Photo feed matcher failed: ${error?.message ?? error}`);
    process.exit(1);
  }
}
