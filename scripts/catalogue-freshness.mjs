// Catalogue freshness queue: the review work a refresh creates, kept
// separate from the catalogue itself.
//
//   node scripts/catalogue-freshness.mjs              # dry run, writes nothing
//   node scripts/catalogue-freshness.mjs --out catalogue/queues/freshness.json
//   node scripts/catalogue-freshness.mjs --fetch      # allowlisted brand feeds
//   node scripts/catalogue-freshness.mjs --feed-file "House=./feed.xml"
//
// Three kinds of item land here, and none of them is applied by this
// script:
// - leads: brand RSS/Atom/sitemap entries (title, URL and date only —
//   a feed carries no licence to reuse its copy, images or note lists,
//   so nothing else is read out of it) that do not match an entry the
//   catalogue already carries. A lead becomes an entry only when a
//   licensed source, or a human-verified house page, supplies notes.
// - near-duplicates: candidate entries whose name is very close to an
//   existing entry from the same house. Flankers and concentrations
//   look alike, so near-duplicates are queued for review and are never
//   auto-merged or auto-dropped.
// - provenance: shipped entries whose source is off-limits, or whose
//   year/perfumer has no provenance beyond an unlicensed listing.
// Snapshot diff alarms (a source shrinking or growing implausibly
// between snapshots) are reported alongside, from snapshotAlarms().
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "./atomic-write.mjs";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogueSource } from "./catalogue-sources.mjs";

export const normaliseWords = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const BRAND_ALIASES = new Map([
  ["pacorabanne", "rabanne"],
  ["yvessaintlaurent", "ysl"],
  ["maisonfranciskurkdjian", "mfk"],
  ["hugoboss", "boss"],
  ["dolcegabbana", "dolceandgabbana"],
  ["lattafaperfumes", "lattafa"],
  ["maisonmargielafragrances", "maisonmargiela"],
]);

export const brandKey = (brand) => {
  const key = normaliseWords(brand).replace(/ /g, "");
  return BRAND_ALIASES.get(key) ?? key;
};

/** Name with the house prefix and listing noise removed, for matching. */
export function comparableName(brand, name) {
  let text = normaliseWords(name);
  const house = normaliseWords(brand);
  if (house && text.startsWith(`${house} `)) text = text.slice(house.length + 1);
  text = text
    .replace(/\b\d+(\.\d+)?\s*(ml|oz|fl oz)\b/g, " ")
    .replace(
      /\b(eau de parfum|eau de toilette|eau de cologne|extrait de parfum|edp|edt|edc)\b/g,
      " ",
    )
    .replace(/\b(for men|for women|for him|for her|pour homme|pour femme)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text;
}

// ------------------------------------------------------------------ feeds

const decodeXml = (text) =>
  String(text ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function tagText(block, names) {
  for (const name of names) {
    const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(block);
    if (match && decodeXml(match[1])) return decodeXml(match[1]);
  }
  return "";
}

/**
 * Parse a brand RSS, Atom or sitemap document into leads. Only the
 * brand, title, URL and date survive: descriptions, content and images
 * in the feed are deliberately not read, because a feed grants no
 * licence to reuse them.
 */
export function parseBrandFeed(xml, brand) {
  const text = String(xml ?? "");
  const leads = [];
  const seen = new Set();
  const push = (title, url, publishedAt) => {
    const cleanUrl = decodeXml(url);
    if (!/^https:\/\//.test(cleanUrl) || seen.has(cleanUrl)) return;
    seen.add(cleanUrl);
    leads.push({
      brand,
      title: decodeXml(title) || cleanUrl,
      url: cleanUrl,
      ...(publishedAt ? { publishedAt: decodeXml(publishedAt).slice(0, 40) } : {}),
      source: "brand-feed",
    });
  };

  for (const [, block] of text.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    push(
      tagText(block, ["title"]),
      tagText(block, ["link"]),
      tagText(block, ["pubDate", "dc:date"]),
    );
  }
  for (const [, block] of text.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)) {
    const link = /<link[^>]*\bhref="([^"]+)"/i.exec(block)?.[1] ?? tagText(block, ["link"]);
    push(tagText(block, ["title"]), link, tagText(block, ["published", "updated"]));
  }
  if (!leads.length) {
    for (const [, block] of text.matchAll(/<url(?:\s[^>]*)?>([\s\S]*?)<\/url>/gi)) {
      const loc = tagText(block, ["loc"]);
      // A whole-store sitemap lists candles and gift cards too; only
      // fragrance-shaped URLs are leads worth a reviewer's time.
      if (!/perfume|fragrance|parfum|cologne/i.test(loc)) continue;
      const slug = loc.replace(/\/+$/, "").split("/").pop() ?? "";
      push(slug.replace(/[-_]+/g, " "), loc, tagText(block, ["lastmod"]));
    }
  }
  return leads;
}

/**
 * Whether robots.txt allows fetching `path` for our agent. The group
 * naming Sillage wins over the wildcard group; within a group the
 * longest matching Allow/Disallow rule wins, per RFC 9309.
 */
export function robotsAllows(robotsTxt, path, agent = "sillage") {
  const groups = [];
  let current = null;
  for (const rawLine of String(robotsTxt ?? "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = /^([^:]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const field = match[1].trim().toLowerCase();
    const value = match[2].trim();
    if (field === "user-agent") {
      if (!current || current.rules.length) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current && (field === "allow" || field === "disallow")) {
      current.rules.push({ allow: field === "allow", prefix: value });
    }
  }
  const group =
    groups.find((g) => g.agents.includes(agent.toLowerCase())) ??
    groups.find((g) => g.agents.includes("*"));
  if (!group) return true;
  let best = null;
  for (const rule of group.rules) {
    if (!rule.prefix || !path.startsWith(rule.prefix)) continue;
    if (!best || rule.prefix.length > best.prefix.length) best = rule;
  }
  return best ? best.allow : true;
}

/** Leads that are not already in the catalogue, with the next step. */
export function leadQueue(leads, entries) {
  const known = new Set(
    entries.map((e) => `${brandKey(e.brand)}|${comparableName(e.brand, e.name)}`),
  );
  const queued = [];
  const seen = new Set();
  for (const lead of leads) {
    if (seen.has(lead.url)) continue;
    seen.add(lead.url);
    const key = `${brandKey(lead.brand)}|${comparableName(lead.brand, lead.title)}`;
    if (known.has(key)) continue;
    queued.push({
      ...lead,
      reason: "new-to-catalogue lead from a brand feed; no notes may be taken from the feed",
      nextStep: "verify on the house page, then wait for a licensed notes source before entry",
    });
  }
  return queued.sort((a, b) => a.brand.localeCompare(b.brand) || a.title.localeCompare(b.title));
}

// ---------------------------------------------------------- near-duplicates

/** Levenshtein similarity in [0, 1]; 1 means identical. */
export function nameSimilarity(a, b) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!long.length) return 1;
  let previous = Array.from({ length: short.length + 1 }, (_, i) => i);
  for (let i = 1; i <= long.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= short.length; j += 1) {
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + (long[i - 1] === short[j - 1] ? 0 : 1),
      );
    }
    previous = row;
  }
  return 1 - previous[short.length] / long.length;
}

/**
 * Candidate entries that look like an existing entry from the same
 * house but are not the same name. These are queued, never merged:
 * "Sauvage" and "Sauvage Elixir" are different fragrances, and only a
 * reviewer (or a licensed source stating the identity) can say whether
 * a near match is a flanker or a duplicate under a variant name.
 */
export function nearDuplicatePairs(candidates, existing, { threshold = 0.92 } = {}) {
  const byBrand = new Map();
  for (const entry of existing) {
    const key = brandKey(entry.brand);
    byBrand.set(key, [...(byBrand.get(key) ?? []), entry]);
  }
  const pairs = [];
  const seen = new Set();
  for (const candidate of candidates) {
    const candidateName = comparableName(candidate.brand, candidate.name);
    if (!candidateName) continue;
    for (const entry of byBrand.get(brandKey(candidate.brand)) ?? []) {
      if (entry.id && candidate.id && entry.id === candidate.id) continue;
      const entryName = comparableName(entry.brand, entry.name);
      if (!entryName || entryName === candidateName) continue;
      const similarity = nameSimilarity(candidateName, entryName);
      if (similarity < threshold) continue;
      const pairKey = [candidate.id ?? candidateName, entry.id ?? entryName].sort().join("|");
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      pairs.push({
        candidate: { id: candidate.id ?? null, brand: candidate.brand, name: candidate.name },
        existing: { id: entry.id ?? null, brand: entry.brand, name: entry.name },
        similarity: Math.round(similarity * 1000) / 1000,
        reason:
          "near-duplicate name from the same house; flanker or duplicate needs review, never auto-merge",
      });
    }
  }
  return pairs.sort((a, b) => b.similarity - a.similarity);
}

// -------------------------------------------------------------- provenance

// Sources whose rows carry their own licence and per-entry source URL,
// so a year or perfumer taken from the row is already provenanced.
const LICENSED_DATASET_SOURCES = new Set(["Scento", "Fragrance Hunter", "Wikidata"]);
const PROHIBITED = /fragrantica|parfumo/i;

/**
 * Provenance problems in shipped entries. A prohibited source is a
 * hard problem; a year or perfumer with no field-level source URL and
 * no licensed dataset behind it is a review item — the fact may be
 * right, but nothing a reviewer can check is recorded for it.
 */
export function provenanceQueue(entries) {
  const queue = [];
  for (const entry of entries) {
    if (PROHIBITED.test(entry.source ?? "") || PROHIBITED.test(entry.sourceUrl ?? "")) {
      queue.push({
        id: entry.id,
        severity: "hard",
        reason: `sourced from ${entry.source ?? entry.sourceUrl}, which is off-limits as a catalogue source`,
      });
      continue;
    }
    if (!entry.sourceUrl) {
      queue.push({ id: entry.id, severity: "review", reason: "no source URL recorded" });
    }
    const datasetProvenance =
      LICENSED_DATASET_SOURCES.has(entry.source) && Boolean(entry.sourceUrl);
    if (entry.year && !entry.yearSourceUrl && !datasetProvenance) {
      queue.push({
        id: entry.id,
        severity: "review",
        reason: `year ${entry.year} has no yearSourceUrl and no licensed dataset behind it`,
      });
    }
    if (entry.perfumer && !entry.perfumerSourceUrl && !datasetProvenance) {
      queue.push({
        id: entry.id,
        severity: "review",
        reason: `perfumer ${entry.perfumer} has no perfumerSourceUrl and no licensed dataset behind it`,
      });
    }
  }
  return queue.sort((a, b) => a.severity.localeCompare(b.severity) || a.id.localeCompare(b.id));
}

// ----------------------------------------------------------- snapshot diff

/**
 * Alarms for a snapshot diff: shrinkage beyond a couple of percent or
 * growth beyond a quarter usually means a truncated download or an
 * upstream schema change, not a house launching hundreds of scents.
 * Alarms queue the diff for review; the import shrink gate remains the
 * hard stop.
 */
export function snapshotAlarms(label, previousCount, diff) {
  if (!previousCount) return [];
  const alarms = [];
  const shrink = (100 * diff.removed.length) / previousCount;
  const growth = (100 * diff.added.length) / previousCount;
  if (shrink > 2) {
    alarms.push({
      source: label,
      reason: `snapshot shrank ${shrink.toFixed(1)}% (${diff.removed.length} of ${previousCount} removed); investigate upstream before merging`,
    });
  }
  if (growth > 25) {
    alarms.push({
      source: label,
      reason: `snapshot grew ${growth.toFixed(1)}% (${diff.added.length} added to ${previousCount}); probable schema or dedupe break, review before merging`,
    });
  }
  return alarms;
}

export function buildFreshnessQueue({
  entries = [],
  leads = [],
  candidates = [],
  diffs = [],
  includeInternalNearDuplicates = false,
} = {}) {
  const leadItems = leadQueue(leads, entries);
  const nearDuplicates = nearDuplicatePairs(
    includeInternalNearDuplicates ? entries : candidates,
    entries,
  );
  const provenance = provenanceQueue(entries);
  const alarms = diffs.flatMap(({ label, previousCount, diff }) =>
    snapshotAlarms(label, previousCount, diff),
  );
  return {
    counts: {
      leads: leadItems.length,
      nearDuplicates: nearDuplicates.length,
      provenance: provenance.length,
      provenanceHard: provenance.filter((item) => item.severity === "hard").length,
      snapshotAlarms: alarms.length,
    },
    leads: leadItems,
    nearDuplicates,
    provenance,
    snapshotAlarms: alarms,
  };
}

// --------------------------------------------------------------------- CLI

/** Validate the brand-feed allowlist: https feeds, one per host. */
export function validateFeedConfig(config) {
  const feeds = config?.feeds;
  if (!Array.isArray(feeds)) throw new Error("brand-feeds.json must carry a feeds array");
  const hosts = new Set();
  for (const feed of feeds) {
    if (!feed?.brand?.trim()) throw new Error("every brand feed needs a brand");
    const url = new URL(feed.url);
    if (url.protocol !== "https:") throw new Error(`brand feed for ${feed.brand} must be https`);
    if (hosts.has(url.host)) {
      throw new Error(`two brand feeds on ${url.host}; at most one request per host per run`);
    }
    hosts.add(url.host);
  }
  return feeds;
}

async function fetchFeed(feed) {
  const url = new URL(feed.url);
  const headers = { "user-agent": "Sillage catalogue refresh (github.com/t3hj/Sillage)" };
  const robots = await fetch(`${url.origin}/robots.txt`, {
    headers,
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (robots?.ok && !robotsAllows(await robots.text(), url.pathname)) {
    console.warn(`Brand feed ${feed.brand}: robots.txt disallows ${url.pathname}; skipping.`);
    return [];
  }
  const conditional = { ...headers };
  if (feed.etag) conditional["if-none-match"] = feed.etag;
  if (feed.lastModified) conditional["if-modified-since"] = feed.lastModified;
  const res = await fetch(feed.url, { headers: conditional, signal: AbortSignal.timeout(30_000) });
  if (res.status === 304) return [];
  if (!res.ok) throw new Error(`Brand feed ${feed.brand}: HTTP ${res.status}`);
  return parseBrandFeed(await res.text(), feed.brand);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  const flagValue = (flag) => {
    const index = args.indexOf(flag);
    return index > -1 ? args[index + 1] : null;
  };
  const source = catalogueSource("brand-feed");
  if (source.status !== "candidate") {
    throw new Error(`Brand feeds are registered as "${source.status}", not "candidate"`);
  }
  const catalogue = JSON.parse(
    readFileSync(join(root, "explorer/dist/catalogue-all.json"), "utf8"),
  ).fragrances;

  const leads = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] !== "--feed-file") continue;
    const [brand, path] = String(args[i + 1] ?? "")
      .split(/=(.*)/s)
      .filter(Boolean);
    if (!brand || !path) throw new Error('--feed-file expects "Brand=path"');
    leads.push(...parseBrandFeed(readFileSync(path, "utf8"), brand));
  }
  if (args.includes("--fetch")) {
    const configPath = join(root, "catalogue/brand-feeds.json");
    const feeds = existsSync(configPath)
      ? validateFeedConfig(JSON.parse(readFileSync(configPath, "utf8")))
      : [];
    for (const feed of feeds) {
      try {
        leads.push(...(await fetchFeed(feed)));
      } catch (error) {
        // A feed being down must not fail the catalogue refresh; the
        // lead simply waits for next week.
        console.warn(`Brand feed ${feed.brand}: ${error.message}; skipping.`);
      }
    }
    if (!feeds.length) console.log("Brand feeds: allowlist is empty, no leads fetched.");
  }

  const queue = buildFreshnessQueue({
    entries: catalogue,
    leads,
    includeInternalNearDuplicates: args.includes("--near-duplicates"),
  });
  const out = flagValue("--out");
  if (out) {
    const outPath = isAbsolute(out) ? out : join(root, out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileAtomic(outPath, JSON.stringify(queue, null, 2) + "\n");
  }
  console.log(
    `Catalogue freshness queue (dry run${out ? `, written to ${out}` : ", nothing written"}): ` +
      `${queue.counts.leads} leads, ${queue.counts.nearDuplicates} near-duplicates, ` +
      `${queue.counts.provenance} provenance items (${queue.counts.provenanceHard} hard), ` +
      `${queue.counts.snapshotAlarms} snapshot alarms.`,
  );
  if (queue.counts.provenanceHard) process.exitCode = 1;
}
