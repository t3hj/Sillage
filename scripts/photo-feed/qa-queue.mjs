// Bottle-photo QA queue: one review list across every free source.
//
//   node scripts/photo-feed/qa-queue.mjs [--root <repo>] [--write]
//     [--skip-commons] [--skip-open-beauty-facts] [--skip-openverse]
//     [--skip-europeana] [--limit-brands <n>]
//
// Each finder (Open Beauty Facts, Wikimedia Commons, Openverse,
// Europeana) only
// surfaces candidates; a human visually reviews the bottle, checks the
// licence and author recorded here against the source page, and then
// applies or rejects through that source's own script, which persists
// the verdict in its state file. This queue is the shared worklist:
// every candidate carries its licence, author and source URL, and a
// verdict recorded here (verified-applied or rejected, with the reason)
// is preserved across regenerations, keyed by source + catalogue id +
// image, so a reviewed candidate is never silently re-proposed as new.
//
// Without --write the queue is printed; with --write it is saved to
// scripts/photo-feed/qa-queue.json.
import { existsSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "./coverage.mjs";
import { runCommons } from "./commons.mjs";
import { OBF_LICENCE, OBF_LICENCE_URL, runOpenSources } from "./open-sources.mjs";
import { runOpenverse } from "./openverse.mjs";
import { runEuropeana } from "./europeana.mjs";

export const QA_QUEUE_STATUSES = ["pending-visual-review", "verified-applied", "rejected"];

/** Stable identity of one candidate across regenerations. */
export function qaCandidateKey(candidate) {
  return [
    candidate.sourceType,
    candidate.id,
    candidate.barcode ?? candidate.file ?? candidate.openverseId ?? candidate.europeanaId ?? candidate.imageUrl ?? "",
    candidate.imageId ?? "",
  ].join("|");
}

function normaliseCandidate(candidate, catalogueById) {
  const entry = catalogueById.get(candidate.id);
  const normalised = {
    id: candidate.id,
    brand: candidate.brand ?? entry?.brand ?? null,
    name: candidate.name ?? entry?.name ?? null,
    concentration: candidate.concentration ?? entry?.concentration ?? null,
    sourceType: candidate.sourceType,
    title: candidate.title ?? candidate.product ?? candidate.file ?? null,
    licence: candidate.licence ?? null,
    licenceUrl: candidate.licenceUrl ?? null,
    author: candidate.author ?? candidate.artist ?? candidate.credit ?? null,
    sourceUrl: candidate.sourceUrl ?? candidate.source ?? null,
    imageUrl: candidate.imageUrl ?? candidate.url ?? null,
    ...(candidate.barcode ? { barcode: candidate.barcode } : {}),
    ...(candidate.imageId ? { imageId: candidate.imageId } : {}),
    ...(candidate.file ? { file: candidate.file } : {}),
    ...(candidate.openverseId ? { openverseId: candidate.openverseId } : {}),
    ...(candidate.europeanaId ? { europeanaId: candidate.europeanaId } : {}),
    ...(candidate.provider ? { provider: candidate.provider } : {}),
    ...(candidate.reviewReason ? { reviewReason: candidate.reviewReason } : {}),
    ...(candidate.ambiguous ? { ambiguous: true } : {}),
    status: candidate.status ?? "pending-visual-review",
    ...(candidate.reason ? { reason: candidate.reason } : {}),
    ...(candidate.reviewed ? { reviewed: candidate.reviewed } : {}),
  };
  normalised.key = qaCandidateKey(normalised);
  return normalised;
}

/**
 * Merge fresh finder candidates into the previous queue. A candidate
 * already reviewed keeps its verdict and reason; a candidate no finder
 * surfaces any more keeps its record (it is the review history, and
 * the source state files are what stop it being re-proposed).
 */
export function buildQaQueue({ date, sources, previous = null, catalogue = [] }) {
  const catalogueById = new Map(catalogue.map((entry) => [entry.id, entry]));
  const byKey = new Map();
  for (const candidate of previous?.candidates ?? []) {
    const normalised = normaliseCandidate(candidate, catalogueById);
    byKey.set(normalised.key, normalised);
  }
  for (const source of sources) {
    for (const candidate of source.candidates ?? []) {
      const normalised = normaliseCandidate(candidate, catalogueById);
      const existing = byKey.get(normalised.key);
      if (existing && existing.status !== "pending-visual-review") continue;
      byKey.set(normalised.key, normalised);
    }
  }
  const candidates = [...byKey.values()].sort(
    (a, b) =>
      a.status.localeCompare(b.status) || a.id.localeCompare(b.id) || a.key.localeCompare(b.key),
  );
  const counts = Object.fromEntries(
    QA_QUEUE_STATUSES.map((status) => [
      status,
      candidates.filter((candidate) => candidate.status === status).length,
    ]),
  );
  return {
    version: 1,
    generated: date,
    counts,
    sources: sources.map((source) => ({
      source: source.source,
      status: source.status,
      ...(source.detail ? { detail: source.detail } : {}),
      candidates: (source.candidates ?? []).length,
    })),
    candidates,
  };
}

function obfCandidates(report) {
  return (report.matched ?? []).map((match) => ({
    id: match.id,
    sourceType: "open-beauty-facts",
    title: match.product,
    licence: OBF_LICENCE,
    licenceUrl: OBF_LICENCE_URL,
    author: "Open Beauty Facts contributors",
    sourceUrl: `https://world.openbeautyfacts.org/product/${match.barcode}`,
    imageUrl: match.imageUrl,
    barcode: match.barcode,
    reviewReason: match.reviewReason ?? null,
  }));
}

function commonsCandidates(report) {
  return (report.candidates ?? []).map((candidate) => ({
    id: candidate.id,
    sourceType: "wikimedia-commons",
    title: candidate.file,
    file: candidate.file,
    licence: candidate.licence,
    author: candidate.artist,
    sourceUrl: candidate.source,
    imageUrl: candidate.imageUrl,
  }));
}

export async function runQaQueue(options = {}) {
  const root = options.root;
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const catalogue = loadCatalogue(root);
  const sources = [];
  if (!options.skipOpenBeautyFacts) {
    const report = await runOpenSources({ root, today });
    sources.push({
      source: "open-beauty-facts",
      status: "scanned",
      detail: `${report.rows} usable perfume products, ${report.matched.length} candidates, ${report.ambiguous.length} ambiguous`,
      candidates: obfCandidates(report),
    });
  }
  if (!options.skipCommons) {
    const report = await runCommons({ root, today });
    sources.push({
      source: "wikimedia-commons",
      status: "scanned",
      detail: `${report.filesScanned} licensed files scanned`,
      candidates: commonsCandidates(report),
    });
  }
  if (!options.skipOpenverse) {
    const report = await runOpenverse({
      root,
      today,
      limitBrands: options.limitBrands,
      catalogue,
      env: options.env,
    });
    sources.push({
      source: "openverse",
      status: report.blocked ? report.blocked.reason ?? "blocked" : "scanned",
      detail: report.blocked
        ? `${report.blocked.status ? `HTTP ${report.blocked.status} ` : ""}at brand "${report.blocked.brand}"` +
          (report.blocked.retryAfterSeconds
            ? `, retry after ${report.blocked.retryAfterSeconds}s`
            : "")
        : `${report.itemsScanned} items scanned across ${report.brandsSearched.length} brands (${report.auth} auth)`,
      candidates: report.candidates,
    });
  }
  if (!options.skipEuropeana) {
    const report = await runEuropeana({
      root,
      today,
      limitBrands: options.limitBrands,
      catalogue,
      env: options.env,
    });
    sources.push({
      source: "europeana",
      status: report.skipped
        ? "skipped-no-api-key"
        : report.blocked
          ? report.blocked.reason ?? "blocked"
          : "scanned",
      detail: report.skipped
        ? "EUROPEANA_API_KEY is not set"
        : report.blocked
          ? `HTTP ${report.blocked.status} at brand "${report.blocked.brand}"` +
            (report.blocked.retryAfterSeconds
              ? `, retry after ${report.blocked.retryAfterSeconds}s`
              : "")
          : `${report.itemsScanned} items scanned across ${report.brandsSearched.length} brands`,
      candidates: report.candidates,
    });
  }
  const queuePath = join(root, "scripts", "photo-feed", "qa-queue.json");
  const previous =
    options.previous ??
    (existsSync(queuePath) ? JSON.parse(readFileSync(queuePath, "utf8")) : null);
  const queue = buildQaQueue({ date: today, sources, previous, catalogue });
  if (options.write) {
    writeFileAtomic(queuePath, JSON.stringify(queue, null, 1) + "\n");
  }
  return queue;
}

export function parseQaQueueArgs(argv) {
  const args = {
    root: null,
    write: false,
    skipCommons: false,
    skipOpenBeautyFacts: false,
    skipOpenverse: false,
    skipEuropeana: false,
    limitBrands: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--write") args.write = true;
    else if (argv[i] === "--skip-commons") args.skipCommons = true;
    else if (argv[i] === "--skip-open-beauty-facts") args.skipOpenBeautyFacts = true;
    else if (argv[i] === "--skip-openverse") args.skipOpenverse = true;
    else if (argv[i] === "--skip-europeana") args.skipEuropeana = true;
    else if (argv[i] === "--root") args.root = argv[++i];
    else if (argv[i] === "--limit-brands") args.limitBrands = Number(argv[++i]);
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return args;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  try {
    const args = parseQaQueueArgs(process.argv.slice(2));
    const root = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const queue = await runQaQueue({ ...args, root });
    console.log(
      `Bottle photo QA queue ${queue.generated}: ` +
        QA_QUEUE_STATUSES.map((status) => `${queue.counts[status]} ${status}`).join(", "),
    );
    for (const source of queue.sources) {
      console.log(`  ${source.source}: ${source.status} (${source.detail ?? ""})`);
    }
    for (const candidate of queue.candidates) {
      if (candidate.status !== "pending-visual-review") continue;
      console.log(
        `  ? ${candidate.id} <- ${candidate.title} (${candidate.licence}, ${candidate.author ?? "unknown author"})`,
      );
      console.log(`      ${candidate.sourceUrl}`);
    }
    if (args.write) console.log("Wrote scripts/photo-feed/qa-queue.json");
  } catch (error) {
    console.error(`Bottle photo QA queue failed: ${error?.message ?? error}`);
    process.exit(1);
  }
}
