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
// - the brand field must be present and agree with the catalogue brand;
// - brand + name must agree exactly after stripping concentration/size;
// - when the catalogue entry states a concentration, the product name must
//   state the same one ("exact" confidence) - a name-only match is skipped
//   rather than risking the wrong variant;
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
//     [--apply --only <id,id,...>] [--limit <n>]
//
// Dry-run is the default. --apply requires --only (the visually reviewed
// ids). Reviewed rejections are recorded in open-state.json under
// "rejected" (id -> barcode + reason) and are skipped while the same
// barcode is the match, so a box-only photo is not re-proposed monthly.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "./coverage.mjs";
import { downloadImage, matchEntryToRows, validateImageBytes } from "./match-photos.mjs";

export const OBF_LICENCE = "CC BY-SA 3.0 (Open Beauty Facts contributors)";
export const OBF_LICENCE_URL = "https://creativecommons.org/licenses/by-sa/3.0/";
const OBF_CATEGORY_URL =
  "https://world.openbeautyfacts.org/facets/categories/perfumes.json";
const OBF_FIELDS = "code,product_name,brands,image_front_url,quantity";
const USER_AGENT = "Sillage-photo-ingest/1.0 (https://t3hj.github.io/Sillage/)";

/** Map one Open Beauty Facts product to a matcher row, or null. */
export function obfProductToRow(product) {
  const name = String(product?.product_name ?? "").trim();
  const brand = String(product?.brands ?? "").split(",")[0].trim();
  const imageUrl = String(product?.image_front_url ?? "").trim();
  const code = String(product?.code ?? "").trim();
  if (!name || !brand || !code || !imageUrl.startsWith("https://")) return null;
  return {
    name,
    brand,
    ean: code,
    imageUrl,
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

function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}

async function fetchObfRows(fetchImpl) {
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const url = `${OBF_CATEGORY_URL}?page_size=100&page=${page}&fields=${OBF_FIELDS}`;
    const response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT } });
    if (!response.ok) throw new Error(`Open Beauty Facts request failed: HTTP ${response.status}`);
    const data = await response.json();
    const products = data.products ?? [];
    for (const product of products) {
      const row = obfProductToRow(product);
      if (row) rows.push(row);
    }
    if (products.length < 100) break;
    // Be polite to a volunteer-run API between pages.
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return rows;
}

export async function runOpenSources(options = {}) {
  const root = options.root;
  const apply = options.apply ?? false;
  const only = options.only ? new Set(options.only) : null;
  if (apply && !only) {
    throw new Error("--apply needs --only <id,...>: Open Beauty Facts candidates must be visually reviewed first");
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

  const rows = options.rows ?? (await fetchObfRows(fetchImpl));
  const snapshotSha256 = sha256Hex(JSON.stringify(rows.map((row) => [row.ean, row.imageUrl])));
  const unchanged = state.snapshotSha256 === snapshotSha256;
  const previouslyUnmatched = new Set(unchanged ? state.unmatched ?? [] : []);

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
    if (previouslyUnmatched.has(entry.id)) {
      report.skippedUnchanged++;
      unmatched.push(entry.id);
      continue;
    }
    if (report.matched.length >= limit) break;
    report.checked++;
    const result = matchOpenSourceEntry(entry, rows);
    if (!result) {
      unmatched.push(entry.id);
      continue;
    }
    if (result.ambiguous) {
      report.ambiguous.push(entry.id);
      continue;
    }
    const { row } = result;
    if (rejected[entry.id]?.barcode === row.ean) {
      report.rejected.push({ id: entry.id, error: `Reviewed and rejected: ${rejected[entry.id].reason}` });
      continue;
    }
    if (only && !only.has(entry.id)) {
      report.candidates ??= [];
      report.candidates.push({ id: entry.id, product: row.name, barcode: row.ean, imageUrl: row.imageUrl });
      continue;
    }
    if (!apply) {
      report.matched.push({ id: entry.id, product: row.name, barcode: row.ean, imageUrl: row.imageUrl });
      continue;
    }
    try {
      const buffer = await downloadImage(row.imageUrl);
      const validated = validateImageBytes(buffer);
      const sha256 = sha256Hex(buffer);
      const duplicateOf = Object.entries(photos).find(
        ([id, photo]) => id !== entry.id && photo?.sha256 === sha256,
      );
      if (duplicateOf) throw new Error(`Image duplicates the photo already used for ${duplicateOf[0]}`);
      const relative = `assets/bottles/${entry.id}${validated.extension}`;
      const destination = join(explorerDir, relative);
      mkdirSync(dirname(destination), { recursive: true });
      writeFileSync(destination, buffer);
      photos[entry.id] = {
        url: row.imageUrl,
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
        matchConfidence: result.confidence,
      };
      report.matched.push({ id: entry.id, product: row.name, barcode: row.ean, imageUrl: row.imageUrl });
    } catch (error) {
      report.rejected.push({ id: entry.id, error: String(error?.message ?? error) });
    }
  }

  report.withPhotoAfter = catalogue.filter((entry) => photos[entry.id]?.path).length;
  if (apply) {
    const sorted = Object.fromEntries(Object.entries(photos).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(photosPath, JSON.stringify(sorted, null, 1) + "\n");
    writeFileSync(
      statePath,
      JSON.stringify(
        { version: 1, snapshotSha256, checkedAt: today, rows: rows.length, unmatched: unmatched.sort(), rejected },
        null,
        1,
      ) + "\n",
    );
  }
  return report;
}

function parseArgs(argv) {
  const args = { root: null, apply: false, limit: null, only: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--apply") args.apply = true;
    else if (argv[i] === "--root") args.root = argv[++i];
    else if (argv[i] === "--limit") args.limit = Number(argv[++i]);
    else if (argv[i] === "--only") args.only = argv[++i].split(",").map((id) => id.trim()).filter(Boolean);
  }
  return args;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  try {
    const report = await runOpenSources({ root, apply: args.apply, limit: args.limit ?? Infinity, only: args.only });
    console.log(
      `Open Beauty Facts: ${report.rows} usable perfume products; catalogue ${report.catalogueTotal}, ` +
        `photos ${report.withPhotoBefore} -> ${report.withPhotoAfter} (${args.apply ? "applied" : "dry-run"})`,
    );
    console.log(
      `Checked ${report.checked}; matched ${report.matched.length}; ambiguous ${report.ambiguous.length}; ` +
        `rejected ${report.rejected.length}; skipped unchanged ${report.skippedUnchanged}`,
    );
    for (const match of report.matched) console.log(`  + ${match.id} <- ${match.product} (${match.barcode})`);
    for (const rejection of report.rejected) console.log(`  ! ${rejection.id}: ${rejection.error}`);
  } catch (error) {
    console.error(`Open-source photo ingest failed: ${error?.message ?? error}`);
    process.exit(1);
  }
}
