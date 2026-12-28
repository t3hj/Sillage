// Open Beauty Facts bottle-photo ingest.
//
// Open Beauty Facts product photos are contributed under CC BY-SA 3.0
// (the database itself is ODbL), so Sillage may reuse a front photo with
// attribution and a licence link, which the detail view renders from the
// manifest. This is the one free source that can run unattended: the whole
// "perfumes" category is a few hundred products, fetched in a handful of
// paginated requests and matched locally against the catalogue.
//
// Matching is deliberately stricter than the retailer-feed matcher because
// contributor product names are noisy:
// - the brand must agree with the catalogue brand. The contributor brand
//   field is often empty (108 of 465 perfume products at 13 Dec 2026);
//   then the brand is derived only when the product name starts with a
//   catalogue house name, longest first, and the strict name match below
//   still has to agree - a derived brand never relaxes the name check;
// - a concentration stated in the product's category tags
//   (en:eau-de-toilette and friends) counts as stated evidence when the
//   product name omits it, so "Y" filed under eau-de-toilette can match
//   the Eau de Toilette entry and never the Eau de Parfum one;
// - brand + name must agree exactly after stripping concentration/size.
//   Review candidates (never an apply decision on their own) also ignore
//   house aliases contributors file under (YSL, Paco Rabanne, Emporio
//   Armani, a misspelt Lataffa), a brand derived from a catalogue-house
//   name prefix when the brand field names no catalogue house at all
//   (a retailer's own name, for example), and filler that does not change
//   the variant (Pour Homme/Femme, For Men/Women, Unisex, a collection
//   prefix such as Blu Mediterraneo, retailer colour/size junk after a
//   dash). Every widened candidate still needs the visual review below,
//   which is where a lookalike house's own bottle is rejected;
// - when the catalogue entry states a concentration, the product name must
//   state the same one for an "exact" match. A brand + name match whose
//   product title omits the concentration is not discarded outright: it is
//   surfaced as a review candidate, because visual review is mandatory for
//   this source anyway and the bottle label in the photo usually states
//   the concentration the title omitted. A stated concentration that
//   disagrees with the entry is never a candidate. Name comparison for
//   review candidates also ignores word spacing alone ("Flower Bomb" for
//   Flowerbomb, "L'Interdit" for the catalogue's LInterdit), since the
//   letters still have to agree exactly;
// - gift sets, refills, testers, body sprays and other non-bottles are
//   excluded, ambiguous matches are skipped, and the downloaded bytes must
//   pass the same validation as feed images (format sniffed from bytes,
//   minimum dimensions, bottle-like aspect, no duplicate packshots).
//
// Wikimedia Commons is not auto-ingested: its perfume-bottle coverage is
// sparse and file titles rarely state brand + name + concentration
// unambiguously, so a Commons photo is only added after human review,
// using the same provenance fields (sourceType "wikimedia-commons").
//
// Contributor "front" photos are not always bottles: in the first live run
// 8 of 17 exact matches were box-only or hand-held packaging shots. So this
// source never auto-applies. The monthly workflow runs it as a dry-run and
// surfaces candidates for review; a reviewed candidate is applied by id:
//
//   node scripts/photo-feed/open-sources.mjs [--root <repo>]
//     [--apply --only <id[=barcode][@imageId],...>] [--limit <n>]
//
// Dry-run is the default and lists every uploaded image for a candidate,
// because the selected "front" image is often the box while a later
// upload shows the bottle. --apply requires --only (the visually
// reviewed ids); "id@<imageId>" applies that uploaded image instead of
// the front image. Reviewed rejections are recorded with
// --reject <id>=<reason> in open-state.json under "rejected"
// (id -> barcode + reason) and are skipped while the same barcode is the
// match, so a box-only photo is not re-proposed monthly; applying a
// reviewed alternate image for a rejected id clears its rejection.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "./coverage.mjs";
import {
  brandKey,
  comparableName,
  concentrationFromText,
  downloadImage,
  matchEntryToRows,
  normaliseText,
  pickBestCandidate,
  prepareRow,
  sizeMlFromText,
  validateImageBytes,
} from "./match-photos.mjs";

// Bump when matching widens, so a state file written by the older matcher
// does not keep previously unmatched entries skipped on an unchanged
// snapshot.
export const OBF_MATCHER_VERSION = 3;

export const OBF_LICENCE = "CC BY-SA 3.0 (Open Beauty Facts contributors)";
export const OBF_LICENCE_URL = "https://creativecommons.org/licenses/by-sa/3.0/";
// The perfumes facet is the main set; a few products are filed only
// under eau-de-parfum (2 at 13 Dec 2026, neither a new candidate), so
// that facet is scanned too and deduped by barcode. The eau-de-toilette
// facet is a subset of perfumes and aftershaves are balms and lotions,
// not catalogue bottles, so neither is scanned.
const OBF_CATEGORY_URLS = [
  "https://world.openbeautyfacts.org/facets/categories/perfumes.json",
  "https://world.openbeautyfacts.org/facets/categories/eau-de-parfum.json",
];
const OBF_FIELDS = "code,product_name,brands,image_front_url,quantity,categories_tags,images";
const USER_AGENT = "Sillage-photo-ingest/1.0 (https://t3hj.github.io/Sillage/)";

const CATEGORY_CONCENTRATIONS = new Map([
  ["en:eau-de-parfum", "Eau de Parfum"],
  ["en:eau-de-toilette", "Eau de Toilette"],
  ["en:eau-de-cologne", "Eau de Cologne"],
  ["en:extrait-de-parfum", "Extrait de Parfum"],
]);

// House spellings contributors file instead of the catalogue brand.
// Only unambiguous aliases: the name still has to agree and a human
// still reviews the bottle before anything is applied.
const OBF_BRAND_ALIASES = new Map([
  ["ysl", "Yves Saint Laurent"],
  ["paco rabanne", "Rabanne"],
  ["emporio armani", "Giorgio Armani"],
  ["armani", "Giorgio Armani"],
  ["boss", "Hugo Boss"],
  ["thierry mugler", "Mugler"],
  ["viktor and rolf", "Viktor&Rolf"],
  ["lataffa", "Lattafa"],
  ["mont blanc", "Montblanc"],
]);

function canonicalObfBrand(part, catalogueBrands) {
  const normalised = normaliseText(part);
  const direct = catalogueBrands.find((candidate) => normaliseText(candidate) === normalised);
  if (direct) return direct;
  const alias = OBF_BRAND_ALIASES.get(normalised);
  if (!alias) return null;
  return (
    catalogueBrands.find((candidate) => normaliseText(candidate) === normaliseText(alias)) ?? alias
  );
}

// Words in a contributor title that do not change which variant the
// bottle is. Stripped from both sides of the review comparison only;
// the strict match keeps using the unstripped comparable name. Gender
// words are filler here because the catalogue name itself sometimes
// carries them ("Happy for Men") and sometimes omits them ("Blue
// Jeans" filed as "Blue Jeans Man") -- the visual review, not this
// list, decides whether the bottle is the catalogue variant, and a
// stated concentration that disagrees is still never a candidate.
const OBF_FILLER_PHRASES = [
  // The house is filed two words in some contributor titles
  // ("Mont Blanc Legend EDT Erkek Parfüm") against catalogue Montblanc.
  "mont blanc",
  "blu mediterraneo",
  "paco rabanne",
  "emporio armani",
  "pour homme",
  "pour femme",
  "for men",
  "for women",
  "for her",
  "for him",
  "erkek parfumu",
  "kadin parfumu",
  "erkek",
  "kadin",
  // Dotless ı does not decompose, so normaliseText turns "kadın"
  // into "kad n".
  "kad n",
  "in clear",
  "one size",
  "unisex",
  "ysl",
];

/** Comparable name with contributor filler removed, for review only. */
export function obfReviewName(comparable) {
  let text = ` ${normaliseText(comparable)} `;
  for (const phrase of OBF_FILLER_PHRASES) {
    text = text.replaceAll(` ${phrase} `, " ");
  }
  // A trailing gender or generic word ("Polo Sport Men", "Happy for
  // Men Cologne" once the phrase above is gone) is listing filler; a
  // name that is only that word ("Man") keeps it, so it can never
  // clean down to nothing and match everything.
  text = text.trim().replace(/\s+/g, " ");
  const words = text.split(" ").filter(Boolean);
  while (
    words.length > 1 &&
    ["men", "women", "man", "woman", "cologne"].includes(words[words.length - 1])
  ) {
    words.pop();
  }
  // Catalogue names sometimes repeat the house ("BOSS The Scent" under
  // Hugo Boss) while the contributor title drops it after the brand.
  if (words.length > 1 && words[0] === "boss") words.shift();
  return words.join(" ");
}

/** Open Beauty Facts image directory for a barcode. */
export function obfImagePath(code) {
  const digits = String(code).replace(/\D/g, "");
  return digits.length > 8
    ? `${digits.slice(0, 3)}/${digits.slice(3, 6)}/${digits.slice(6, 9)}/${digits.slice(9)}`
    : digits;
}

/**
 * Every uploaded image for a product, as reviewable alternates. The
 * category API nests them under images.uploaded; the product API lists
 * them as numeric keys. URLs are the full-size original and its 400px
 * preview derivative.
 */
export function obfAlternateImages(product) {
  const code = String(product?.code ?? "").trim();
  if (!code) return [];
  const images = product?.images ?? {};
  const uploaded = images.uploaded ?? images;
  return Object.keys(uploaded)
    .filter((id) => /^\d+$/.test(id))
    .sort((a, b) => Number(a) - Number(b))
    .map((id) => ({
      id,
      url: `https://images.openbeautyfacts.org/images/products/${obfImagePath(code)}/${id}.jpg`,
      previewUrl: `https://images.openbeautyfacts.org/images/products/${obfImagePath(code)}/${id}.400.jpg`,
    }));
}

/**
 * Map one Open Beauty Facts product to a matcher row, or null.
 * `catalogueBrands` enables the derived-brand route for products whose
 * contributor brand field is empty.
 */
export function obfProductToRow(product, catalogueBrands = []) {
  const name = String(product?.product_name ?? "").trim();
  const imageUrl = String(product?.image_front_url ?? "").trim();
  const code = String(product?.code ?? "").trim();
  if (!name || !code || !imageUrl.startsWith("https://")) return null;
  // The brand field is a comma list that often leads with the parent
  // company ("L'Oréal, L'Oreal Luxe, Lancôme"); when one part is a
  // catalogue house, that part is the brand the matcher must agree on.
  const brandParts = String(product?.brands ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  let brand = "";
  for (const part of brandParts) {
    brand = canonicalObfBrand(part, catalogueBrands) ?? "";
    if (brand) break;
  }
  // Without a catalogue brand list there is nothing to canonicalise
  // against, so the contributor brand stands as filed.
  if (!brand && !catalogueBrands.length) brand = brandParts[0] ?? "";
  let derivedBrand = false;
  if (!brand) {
    // No catalogue house in the brand field: either it is empty, or it
    // names somebody else entirely (a retailer, a lookalike house).
    // The brand may still be derived when the product name starts with
    // a catalogue house or one of its aliases; the strict name match
    // and the visual review still have to agree, so a lookalike
    // house's own bottle surfaces only to be rejected on review.
    const normalisedName = normaliseText(name);
    const prefixes = [
      ...catalogueBrands.map((candidate) => [normaliseText(candidate), candidate]),
      ...[...OBF_BRAND_ALIASES.entries()]
        .map(([alias, canonical]) => [
          alias,
          catalogueBrands.find(
            (candidate) => normaliseText(candidate) === normaliseText(canonical),
          ) ?? canonical,
        ])
        .filter(([, canonical]) =>
          catalogueBrands.some(
            (candidate) => normaliseText(candidate) === normaliseText(canonical),
          ),
        ),
    ].sort((a, b) => b[0].length - a[0].length);
    brand =
      prefixes.find(([prefix]) => prefix && normalisedName.startsWith(`${prefix} `))?.[1] ?? "";
    derivedBrand = Boolean(brand);
    // Keep the row under its filed brand when nothing canonicalises:
    // it cannot match an entry today, but it stays in the snapshot so
    // a future alias addition re-checks it instead of losing it.
    if (!brand) brand = brandParts[0] ?? "";
  }
  if (!brand) return null;
  // Category tags are contributor-filed evidence of concentration; use
  // them only when they name exactly one concentration and the product
  // name does not already state one.
  // Retailer-imported titles append colour/size junk after a dash
  // ("9am Dive Eau De Parfum 100ml Unisex - Apple - One Size"); the
  // first segment names the product. Concentration evidence is read
  // from the whole title first, so cutting the tail cannot lose it.
  // Turkish retailer titles use "parfüm" as the generic word for
  // perfume ("Sauvage EDT Erkek Parfüm" is an Eau de Toilette, not a
  // Parfum), so it must not state a concentration.
  const genericParfumStripped = name.replace(/\b(erkek|kadın|kadin)\s+parf\S*/gi, "$1");
  const titleConcentration = concentrationFromText(genericParfumStripped);
  let matchName = genericParfumStripped.split(/\s+-\s+/)[0].trim() || name;
  if (titleConcentration && !concentrationFromText(matchName)) {
    matchName = `${matchName} - ${titleConcentration}`;
  }
  const titleSize = sizeMlFromText(name);
  if (titleSize && !sizeMlFromText(matchName)) {
    matchName = `${matchName} ${titleSize}ml`;
  }
  const categoryConcentrations = [
    ...new Set(
      (product?.categories_tags ?? [])
        .map((tag) =>
          CATEGORY_CONCENTRATIONS.get(String(tag).toLowerCase().trim().replace(/\s+/g, "-")),
        )
        .filter(Boolean),
    ),
  ];
  if (categoryConcentrations.length === 1 && !concentrationFromText(genericParfumStripped)) {
    matchName = `${matchName} - ${categoryConcentrations[0]}`;
  }
  return {
    name,
    matchName,
    brand,
    derivedBrand,
    ean: code,
    imageUrl,
    alternateImages: obfAlternateImages(product),
    deepLink: `https://world.openbeautyfacts.org/product/${code}`,
    price: "",
  };
}

/**
 * Strict match for contributor-named products: same matcher as retailer
 * feeds, plus exact-concentration confidence whenever the catalogue entry
 * states a concentration.
 */
export function matchOpenSourceEntry(entry, rows) {
  const result = matchEntryToRows(entry, rows);
  if (!result || result.ambiguous) return result;
  if ((entry.concentration ?? "").trim() && result.confidence !== "exact") return null;
  return result;
}

const squash = (text) => text.replace(/ /g, "");

/**
 * Index Open Beauty Facts rows by brand + squashed comparable name.
 * The weekly report tests ~2,000 photo-less entries against the whole
 * perfumes facet; scanning and re-normalising every row per entry took
 * ~19s for the shipped catalogue against a synthetic 374-row facet.
 * The bucket key is the squashed review name (filler stripped), which
 * is a superset of both the strict match (exact comparable name cleans
 * to the same review name on both sides) and the review candidate, so
 * one index serves both and the full tests still decide.
 */
export function buildOpenSourceIndex(rows) {
  const buckets = new Map();
  let prepared = 0;
  for (const row of rows) {
    const entry = prepareRow(row);
    if (!entry) continue;
    prepared++;
    const key = `${entry.brandKey}\n${squash(obfReviewName(entry.comparable))}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(entry);
    else buckets.set(key, [entry]);
  }
  return { buckets, rows: rows.length, prepared };
}

function openSourceBucket(entry, index) {
  const entryName = comparableName(entry);
  const key = brandKey(entry.brand);
  if (!entryName || !key) return { entryName, bucket: [] };
  return {
    entryName,
    bucket: index.buckets.get(`${key}\n${squash(obfReviewName(entryName))}`) ?? [],
  };
}

/** matchOpenSourceEntry() against a buildOpenSourceIndex() index. */
export function matchOpenSourceEntryIndexed(entry, index) {
  const { entryName, bucket } = openSourceBucket(entry, index);
  if (!entryName) return null;
  const result = pickBestCandidate(
    entry,
    bucket.filter((prepared) => prepared.comparable === entryName),
  );
  if (!result || result.ambiguous) return result;
  if ((entry.concentration ?? "").trim() && result.confidence !== "exact") return null;
  return result;
}

// A gender word can be filler ("Blue Jeans Man") or the variant itself
// ("Club de Nuit Intense Woman" against an Intense Man product). When
// both sides state one and they disagree, it is the variant: never a
// candidate. When only the product states one, visual review decides.
function genderOf(comparable) {
  const words = new Set(normaliseText(comparable).split(" "));
  if (["woman", "women", "femme", "kadin"].some((word) => words.has(word))) return "woman";
  if (["man", "men", "homme", "erkek"].some((word) => words.has(word))) return "man";
  return null;
}

function reviewFromPrepared(entry, entryName, preparedRows) {
  const entryConc = (entry.concentration ?? "").trim() || null;
  const entryGender = genderOf(entryName);
  const candidates = [];
  for (const prepared of preparedRows) {
    const { row, rowConc } = prepared;
    if (rowConc && entryConc && rowConc !== entryConc) continue;
    const rowGender = genderOf(prepared.comparable);
    if (rowGender && entryGender && rowGender !== entryGender) continue;
    const reviewName = obfReviewName(entryName);
    if (!reviewName) continue;
    if (squash(obfReviewName(prepared.comparable)) !== squash(reviewName)) continue;
    const reasons = [];
    if (squash(prepared.comparable) === squash(entryName)) {
      if (prepared.comparable !== entryName) reasons.push("name spacing differs");
    } else {
      reasons.push("contributor filler ignored");
    }
    if (entryConc && !rowConc) reasons.push("concentration unstated in product title");
    candidates.push({
      row,
      confidence: "reviewed",
      reviewReason: reasons.join("; ") || "name-only match",
      rowConc,
      size: prepared.size,
    });
  }
  if (!candidates.length) return null;
  const rank = (c) => [c.rowConc ? 0 : 1, c.size === 100 ? 0 : 1, c.size ? -c.size : 0];
  candidates.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return 0;
  });
  const best = candidates[0];
  const tied = candidates.filter((c) => rank(c).join(",") === rank(best).join(","));
  if (tied.length > 1 && new Set(tied.map((c) => c.row.imageUrl)).size > 1) {
    return { ambiguous: true, candidates: tied };
  }
  return best;
}

/**
 * Review candidate for one entry: brand agrees, the name agrees once
 * word spacing and contributor filler are ignored, and no stated
 * concentration disagrees.
 * This only surfaces a product for the mandatory visual review (where the
 * bottle label settles a concentration the product title omitted); it is
 * never an apply decision on its own. Returns { row, confidence:
 * "reviewed", reviewReason }, { ambiguous: true, candidates } on a tie
 * between different images, or null.
 */
export function reviewOpenSourceCandidate(entry, rows) {
  const entryName = comparableName(entry);
  if (!entryName || !brandKey(entry.brand)) return null;
  const prepared = rows
    .map((row) => prepareRow(row))
    .filter((candidate) => candidate && candidate.brandKey === brandKey(entry.brand));
  return reviewFromPrepared(entry, entryName, prepared);
}

/** reviewOpenSourceCandidate() against a buildOpenSourceIndex() index. */
export function reviewOpenSourceCandidateIndexed(entry, index) {
  const { entryName, bucket } = openSourceBucket(entry, index);
  if (!entryName) return null;
  return reviewFromPrepared(entry, entryName, bucket);
}

function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}

async function fetchObfRows(fetchImpl, catalogueBrands = []) {
  const rows = [];
  const seen = new Set();
  for (const categoryUrl of OBF_CATEGORY_URLS) {
    for (let page = 1; page <= 20; page++) {
      const url = `${categoryUrl}?page_size=100&page=${page}&fields=${OBF_FIELDS}`;
      const response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT } });
      if (!response.ok)
        throw new Error(`Open Beauty Facts request failed: HTTP ${response.status}`);
      const data = await response.json();
      const products = data.products ?? [];
      for (const product of products) {
        const row = obfProductToRow(product, catalogueBrands);
        if (row && !seen.has(row.ean)) {
          seen.add(row.ean);
          rows.push(row);
        }
      }
      if (products.length < 100) break;
      // Be polite to a volunteer-run API between pages.
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  return rows;
}

/**
 * One product by barcode, for a reviewed pin whose product is filed
 * outside the perfumes/eau-de-parfum facets the scan reads (Montblanc
 * Legend 3386460032681, 28 Dec 2026). Returns a matcher row or null;
 * the same brand/name/concentration tests still decide the match.
 */
export async function fetchObfProductRow(barcode, fetchImpl = fetch, catalogueBrands = []) {
  const code = String(barcode).replace(/\D/g, "");
  if (!code) return null;
  const url = `https://world.openbeautyfacts.org/api/v2/product/${code}.json?fields=${OBF_FIELDS}`;
  const response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) return null;
  const data = await response.json();
  return data?.product ? obfProductToRow(data.product, catalogueBrands) : null;
}

export async function runOpenSources(options = {}) {
  const root = options.root;
  const apply = options.apply ?? false;
  // Reviewed ids, optionally pinned to one product and/or one
  // uploaded image: "id", "id@6", "id=6290171072836",
  // "id=6290171072836@1". The barcode pin is how a reviewed candidate
  // is applied when two products tie as ambiguous, or when a strict
  // match to a different product (a flanker with a cleaner title)
  // would otherwise shadow the reviewed one.
  const only = options.only
    ? new Map(
        options.only.map((spec) => {
          const [idPart, imageId] = String(spec).split("@");
          const [id, barcode] = idPart.split("=");
          return [
            id.trim(),
            { barcode: barcode?.trim() || null, imageId: imageId?.trim() || null },
          ];
        }),
      )
    : null;
  const reject = options.reject ?? {};
  if (apply && !only) {
    throw new Error(
      "--apply needs --only <id,...>: Open Beauty Facts candidates must be visually reviewed first",
    );
  }
  const limit = options.limit ?? Infinity;
  const fetchImpl = options.fetchImpl ?? fetch;
  const explorerDir = join(root, "explorer", "dist");
  const catalogue = loadCatalogue(root);
  const photosPath = join(explorerDir, "photos.json");
  const photos = existsSync(photosPath) ? JSON.parse(readFileSync(photosPath, "utf8")) : {};
  const statePath = join(root, "scripts", "photo-feed", "open-state.json");
  const state = existsSync(statePath)
    ? JSON.parse(readFileSync(statePath, "utf8"))
    : { version: 1, snapshotSha256: null, checkedAt: null, unmatched: [], rejected: {} };
  const rejected = state.rejected ?? {};
  const today = options.today ?? new Date().toISOString().slice(0, 10);

  const catalogueBrands = [...new Set(catalogue.map((entry) => entry.brand))];
  const rows = options.rows ?? (await fetchObfRows(fetchImpl, catalogueBrands));
  const rowIndex = buildOpenSourceIndex(rows);
  const snapshotSha256 = sha256Hex(
    JSON.stringify(
      rows.map((row) => [
        row.ean,
        row.imageUrl,
        (row.alternateImages ?? []).map((image) => image.id),
      ]),
    ),
  );
  const unchanged =
    state.snapshotSha256 === snapshotSha256 && state.matcherVersion === OBF_MATCHER_VERSION;
  const previouslyUnmatched = new Set(unchanged ? (state.unmatched ?? []) : []);

  const report = {
    date: today,
    apply,
    source: "open-beauty-facts",
    rows: rows.length,
    snapshotUnchanged: unchanged,
    catalogueTotal: catalogue.length,
    withPhotoBefore: catalogue.filter((entry) => photos[entry.id]?.path).length,
    checked: 0,
    matched: [],
    ambiguous: [],
    rejected: [],
    skippedUnchanged: 0,
  };
  const unmatched = [];

  for (const entry of catalogue) {
    if (photos[entry.id]?.path) continue;
    if (previouslyUnmatched.has(entry.id) && !only?.has(entry.id) && !reject[entry.id]) {
      report.skippedUnchanged++;
      unmatched.push(entry.id);
      continue;
    }
    if (report.matched.length >= limit) break;
    report.checked++;
    const pinnedBarcode = only?.get(entry.id)?.barcode ?? null;
    let pinnedRows = pinnedBarcode ? rows.filter((row) => row.ean === pinnedBarcode) : null;
    if (pinnedBarcode && !pinnedRows.length && !options.rows) {
      const fetched = await fetchObfProductRow(pinnedBarcode, fetchImpl, catalogueBrands);
      if (fetched) pinnedRows = [fetched];
    }
    const result = pinnedRows
      ? (matchOpenSourceEntry(entry, pinnedRows) ?? reviewOpenSourceCandidate(entry, pinnedRows))
      : (matchOpenSourceEntryIndexed(entry, rowIndex) ??
        reviewOpenSourceCandidateIndexed(entry, rowIndex));
    if (!result) {
      unmatched.push(entry.id);
      continue;
    }
    if (result.ambiguous) {
      report.ambiguous.push(entry.id);
      continue;
    }
    const { row } = result;
    const candidate = {
      id: entry.id,
      product: row.name,
      barcode: row.ean,
      imageUrl: row.imageUrl,
      derivedBrand: Boolean(row.derivedBrand),
      alternateImages: row.alternateImages ?? [],
      confidence: result.confidence,
      ...(result.reviewReason ? { reviewReason: result.reviewReason } : {}),
    };
    if (reject[entry.id]) {
      rejected[entry.id] = { barcode: row.ean, reason: reject[entry.id], reviewed: today };
      report.rejected.push({ id: entry.id, error: `Reviewed and rejected: ${reject[entry.id]}` });
      continue;
    }
    const reviewedImageId = only?.get(entry.id)?.imageId ?? null;
    if (rejected[entry.id]?.barcode === row.ean && !reviewedImageId) {
      report.rejected.push({
        id: entry.id,
        error: `Reviewed and rejected: ${rejected[entry.id].reason}`,
      });
      continue;
    }
    if (only && !only.has(entry.id)) {
      report.candidates ??= [];
      report.candidates.push(candidate);
      continue;
    }
    if (!apply) {
      report.matched.push(candidate);
      continue;
    }
    try {
      let imageUrl = row.imageUrl;
      if (reviewedImageId) {
        const alternate = (row.alternateImages ?? []).find((image) => image.id === reviewedImageId);
        if (!alternate) {
          throw new Error(`No uploaded image ${reviewedImageId} for barcode ${row.ean}`);
        }
        imageUrl = alternate.url;
      }
      const buffer = await downloadImage(imageUrl);
      const validated = validateImageBytes(buffer);
      const sha256 = sha256Hex(buffer);
      const duplicateOf = Object.entries(photos).find(
        ([id, photo]) => id !== entry.id && photo?.sha256 === sha256,
      );
      if (duplicateOf)
        throw new Error(`Image duplicates the photo already used for ${duplicateOf[0]}`);
      const relative = `assets/bottles/${entry.id}${validated.extension}`;
      const destination = join(explorerDir, relative);
      mkdirSync(dirname(destination), { recursive: true });
      writeFileAtomic(destination, buffer);
      photos[entry.id] = {
        url: imageUrl,
        source: row.deepLink,
        credit: `${entry.brand} / Open Beauty Facts contributors`,
        path: relative,
        width: validated.width,
        height: validated.height,
        format: validated.format,
        sha256,
        retrieved: today,
        sourceType: "open-beauty-facts",
        licence: OBF_LICENCE,
        licenceUrl: OBF_LICENCE_URL,
        barcode: row.ean,
        ...(reviewedImageId ? { imageId: reviewedImageId } : {}),
        matchConfidence: result.confidence,
      };
      delete rejected[entry.id];
      report.matched.push({ ...candidate, imageUrl });
    } catch (error) {
      report.rejected.push({ id: entry.id, error: String(error?.message ?? error) });
    }
  }

  report.withPhotoAfter = catalogue.filter((entry) => photos[entry.id]?.path).length;
  if (apply || Object.keys(reject).length) {
    if (apply) {
      const sorted = Object.fromEntries(
        Object.entries(photos).sort(([a], [b]) => a.localeCompare(b)),
      );
      writeFileAtomic(photosPath, JSON.stringify(sorted, null, 1) + "\n");
    }
    writeFileAtomic(
      statePath,
      JSON.stringify(
        {
          version: 1,
          matcherVersion: OBF_MATCHER_VERSION,
          snapshotSha256,
          checkedAt: today,
          rows: rows.length,
          unmatched: unmatched.sort(),
          rejected,
        },
        null,
        1,
      ) + "\n",
    );
  }
  return report;
}

function parseArgs(argv) {
  const args = { root: null, apply: false, limit: null, only: null, reject: {} };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--apply") args.apply = true;
    else if (argv[i] === "--root") args.root = argv[++i];
    else if (argv[i] === "--limit") args.limit = Number(argv[++i]);
    else if (argv[i] === "--only")
      args.only = argv[++i]
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);
    else if (argv[i] === "--reject") {
      const spec = argv[++i] ?? "";
      const eq = spec.indexOf("=");
      if (eq < 1) throw new Error("--reject needs <id>=<reason>");
      args.reject[spec.slice(0, eq).trim()] = spec.slice(eq + 1).trim();
    }
  }
  return args;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  try {
    const report = await runOpenSources({
      root,
      apply: args.apply,
      limit: args.limit ?? Infinity,
      only: args.only,
      reject: args.reject,
    });
    console.log(
      `Open Beauty Facts: ${report.rows} usable perfume products; catalogue ${report.catalogueTotal}, ` +
        `photos ${report.withPhotoBefore} -> ${report.withPhotoAfter} (${args.apply ? "applied" : "dry-run"})`,
    );
    console.log(
      `Checked ${report.checked}; matched ${report.matched.length}; ambiguous ${report.ambiguous.length}; ` +
        `rejected ${report.rejected.length}; skipped unchanged ${report.skippedUnchanged}`,
    );
    for (const match of report.matched) {
      console.log(
        `  + ${match.id} <- ${match.product} (${match.barcode})` +
          `${match.derivedBrand ? " [brand derived from name]" : ""}` +
          `${match.reviewReason ? ` [review: ${match.reviewReason}]` : ""}`,
      );
      for (const image of match.alternateImages ?? []) {
        console.log(`      alternate @${image.id}: ${image.previewUrl}`);
      }
    }
    for (const rejection of report.rejected) console.log(`  ! ${rejection.id}: ${rejection.error}`);
  } catch (error) {
    console.error(`Open-source photo ingest failed: ${error?.message ?? error}`);
    process.exit(1);
  }
}
