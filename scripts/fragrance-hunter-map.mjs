// Maps rows from the Fragrance Hunter notes dataset (CC BY 4.0,
// https://fragrancehunter.ai/studies/fragrance-notes-dataset) onto
// Sillage's Fragrance shape. Pure functions only, so they are unit-tested.
//
// The dataset gives, per fragrance: brand, name, a sourced note list
// (tiered where the source page tiers it), accord families and the URL
// the notes were taken from. It does not give a launch year, seasons,
// times of day or strength, and its gender label is a retail-listing
// label its own documentation says not to read as fact — so gender and
// year are left empty, and everything Sillage derives from the accords
// is listed in `estimated`, exactly as with the Scento import.
//
// Names are retail listing titles ("Afnan 9 PM Rebel Cologne for Men by
// Afnan"), so they are cleaned deterministically before use; rows whose
// cleaned name still reads as a listing (refills, gift sets, sizes) are
// rejected rather than guessed at.

import { normalise, sameBrand, samePerfume } from "./explorer-scento.mjs";

const FAMILY_MAP = {
  woody: "Woody",
  floral: "Floral",
  citrus: "Citrus",
  sweet: "Gourmand",
  spicy: "Oriental",
  amber: "Amber",
  fruity: "Fruity",
  musky: "Musk",
  aromatic: "Aromatic",
  green: "Aromatic",
  smoky: "Oriental",
  powdery: "Floral",
  leather: "Leather",
  fresh: "Fresh",
};

const VIBE_MAP = {
  fresh: "Fresh",
  green: "Fresh",
  aromatic: "Fresh",
  citrus: "Citrus",
  woody: "Woody",
  spicy: "Spicy",
  sweet: "Sweet",
  floral: "Elegant",
  powdery: "Elegant",
  musky: "Sexy",
  amber: "Sexy",
  smoky: "Dark",
  leather: "Dark",
  fruity: "Playful",
};

const CONCENTRATION_MAP = {
  edp: "Eau de Parfum",
  edt: "Eau de Toilette",
  extrait: "Extrait de Parfum",
  // "line" means the note list is not tied to one concentration: leave
  // the field empty rather than inventing one.
};

const STRENGTHS = ["Light", "Moderate", "Strong", "Very Strong"];
const step = (strength, by) =>
  STRENGTHS[Math.min(STRENGTHS.length - 1, Math.max(0, STRENGTHS.indexOf(strength) + by))];
const unique = (xs) => [...new Set(xs)];

export const slugify = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const titleCaseSlug = (slug) =>
  slug
    .split("-")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");

// Listing titles that are not a fragrance name: sets and other
// products entirely (bubble bath, shower gel, deodorant). Formats that
// hold the same fragrance — a spray card, a refill bottle, a purse
// spray, a stated size — are stripped in cleanName instead of rejecting
// the row, because the note list is sourced from the fragrance's own
// page either way; anything left over after stripping still rejects.
const LISTING_RE =
  /\b(refill|gift set|travel spray|miniature|sample vial|bubble bath|purse|spray on card|shower gel|body lotion|deodorant|\d+(\.\d+)?\s*(ml|oz|fl\.?\s*oz))\b/i;

// Brand abbreviations that appear inside listing titles for a house.
const BRAND_ABBREVIATIONS = {
  "Yves Saint Laurent": ["YSL"],
  "Dolce & Gabbana": ["Dolce and Gabbana", "Dolce&Gabbana"],
};

/**
 * Clean a retail listing title down to the fragrance name, or return
 * null when what is left still is not a name. Suffixes stack in
 * listings ("… Cologne for Men by Creed Eau de Parfum Splash"), so the
 * strips repeat until the name stops changing.
 */
export function cleanName(brand, rawName) {
  let name = String(rawName ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) return null;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const abbreviations = BRAND_ABBREVIATIONS[brand] ?? [];
  for (let pass = 0; pass < 4; pass++) {
    const before = name;
    name = name
      .replace(
        /\s*[-–—]?\s*(spray on card|refill bottle|refill)\s*(for (men|women|unisex))?\s*$/i,
        "",
      )
      .replace(/\s*[-–—]\s*[^–—-]*\bpurse\s*$/i, "")
      .replace(/\s+purse\s*$/i, "")
      .replace(/\s*[-–—]?\s*\d+(\.\d+)?\s*(ml|oz|fl\.?\s*oz)\.?\s*$/i, "")
      .replace(/\s*\((new packaging|edition \d{4})\)\s*(for (men|women|unisex))?\s*$/i, "")
      .replace(/\s*[-–—]?\s*(concentrated perfume oil|pure perfume|perfume oil)\s*$/i, "")
      .replace(/\s+parfum\s*\(\s*\)\s*$/i, "")
      // A trailing "Perfume" is listing format ("Flower Eau de Lumiere
      // Perfume - 3.3 oz."); a trailing "Cologne" is not stripped, as it
      // is part of real names (Aventus Cologne, Pure White Cologne).
      .replace(/(?<!\bnot a)\s+perfume\s*$/i, "")
      .replace(
        /\s*[-–—]\s*(eau de parfum|eau de toilette|parfum|extrait de parfum)(\s+(intense|spray|splash))?\s*$/i,
        "",
      )
      .replace(/\s+(eau de parfum|eau de toilette)\s+(spray|splash)\s*$/i, "")
      // A concentration phrase shouted at the end of a listing title
      // ("Gold EAU DE PARFUM SPRAY ON CARD", format stripped above) is
      // listing noise, not part of the name; "… Eau de Parfum Intense"
      // keeps its words because Intense is part of that name.
      .replace(/\s+(EAU DE PARFUM|EAU DE TOILETTE|EAU DE COLOGNE|EXTRAIT DE PARFUM)\s*$/, "")
      .replace(/\s*[-–—]\s*(le|la|the)\s*$/i, "")
      .replace(/\s+(eau de parfum|eau de toilette)\s+spray\s*&.*$/i, "")
      .replace(/\s+(cologne|perfume|fragrance)\s+for\s+(men|women|unisex|him|her)\s*[-–—].*$/i, "")
      .replace(
        /\s+(cologne|perfume|fragrance)\s+for\s+(men|women|unisex|him|her)(\s+by\s+.+)?\s*$/i,
        "",
      )
      .replace(/\s+for\s+(men|women|unisex)(\s+by\s+.+)?\s*$/i, "")
      .replace(new RegExp(`\\s+by\\s+${esc(brand)}\\s*$`, "i"), "")
      .replace(new RegExp(`^${esc(brand)}\\s+`, "i"), "");
    for (const abbr of abbreviations) {
      name = name
        .replace(new RegExp(`\\s+${esc(abbr)}\\s*$`, "i"), "")
        .replace(new RegExp(`^${esc(abbr)}\\s+`, "i"), "")
        .replace(new RegExp(`\\s+${esc(abbr)}\\s+(?=[A-Z0-9])`, "i"), " ");
    }
    // "Millesime Imperial … - Millesime": a dash suffix repeating a word
    // already in the name is listing noise, not part of the name.
    const dash = name.match(/^(.*\S)\s*[-–—]\s*([A-Za-zÀ-ÿ]+)\s*$/);
    if (dash && normalise(dash[1]).includes(normalise(dash[2]))) name = dash[1];
    name = name.replace(/\s*[-–—]\s*$/, "").trim();
    if (name === before) break;
  }
  if (!name || LISTING_RE.test(name)) return null;
  if (normalise(name) === normalise(brand)) return null;
  // Listing titles shout the concentration; keep the words, fix the case.
  name = name
    .replace(/\bEAU DE PARFUM INTENSE\b/g, "Eau de Parfum Intense")
    .replace(/\bEAU DE PARFUM\b/g, "Eau de Parfum")
    .replace(/\bEAU DE TOILETTE\b/g, "Eau de Toilette");
  return name;
}

function estimateSeasons(accords) {
  const has = (...xs) => xs.some((x) => accords.includes(x));
  const seasons = new Set();
  if (has("citrus", "fresh", "green", "floral", "fruity", "aromatic")) {
    seasons.add("Spring");
    seasons.add("Summer");
  }
  if (has("floral", "fruity", "woody", "musky", "powdery", "aromatic")) seasons.add("Autumn");
  if (has("woody", "spicy", "amber", "sweet", "leather", "smoky", "musky")) {
    seasons.add("Autumn");
    seasons.add("Winter");
  }
  if (!seasons.size) return ["Spring", "Autumn"];
  return ["Spring", "Summer", "Autumn", "Winter"].filter((s) => seasons.has(s));
}

function estimateTimes(accords) {
  const has = (...xs) => xs.some((x) => accords.includes(x));
  const times = new Set();
  if (has("citrus", "fresh", "green", "floral", "fruity", "aromatic", "powdery")) {
    times.add("Morning");
    times.add("Day");
  }
  if (has("sweet", "amber", "spicy", "smoky", "leather", "musky", "woody")) {
    times.add("Evening");
  }
  if (has("amber", "smoky", "leather", "spicy") && !has("citrus", "fresh", "green")) {
    times.add("Night");
  }
  if (!times.size) times.add("Day");
  return ["Morning", "Day", "Evening", "Night"].filter((t) => times.has(t));
}

function estimateWeather(seasons, accords) {
  const out = [];
  if (seasons.includes("Summer")) out.push(accords.includes("fresh") ? "Hot" : "Warm");
  if (seasons.includes("Spring")) out.push("Mild");
  if (seasons.includes("Autumn")) out.push("Cool");
  if (seasons.includes("Winter")) out.push("Cold");
  return out.length ? unique(out) : ["Mild"];
}

function estimateOccasions(accords, times) {
  const has = (...xs) => xs.some((x) => accords.includes(x));
  const out = [];
  if (times.includes("Day")) out.push("Casual");
  if (has("fresh", "citrus", "green", "aromatic", "powdery")) out.push("Work", "University");
  if (has("fresh", "citrus", "green")) out.push("Outdoor");
  if (has("floral", "fruity", "sweet", "musky")) out.push("Date");
  if (times.includes("Evening")) out.push("Evening");
  if (has("sweet", "amber", "spicy", "musky") && times.includes("Evening")) out.push("Date Night");
  if (times.includes("Night")) out.push("Night Out");
  if (has("leather", "smoky", "powdery")) out.push("Formal");
  if (has("musky", "powdery", "sweet")) out.push("Home");
  return out.length ? unique(out) : ["Casual"];
}

function estimateStrength(concentration, accords) {
  const base = {
    "Eau de Toilette": ["Moderate", "Moderate", "Moderate"],
    "Eau de Parfum": ["Strong", "Moderate", "Strong"],
    "Extrait de Parfum": ["Very Strong", "Strong", "Very Strong"],
  }[concentration] ?? ["Moderate", "Moderate", "Moderate"];
  let [longevity, sillage, intensity] = base;
  if (accords.some((a) => ["amber", "smoky", "leather"].includes(a))) {
    sillage = step(sillage, 1);
    intensity = step(intensity, 1);
  }
  if (accords.includes("citrus") && accords.includes("fresh")) longevity = step(longevity, -1);
  return { longevity, sillage, intensity };
}

function describe(accords, top, heart, base) {
  const character = accords.slice(0, 2).join(", ");
  const opening = (top.length ? top : heart).slice(0, 3).join(", ").toLowerCase();
  const dryDown = base.slice(0, 2).join(" and ").toLowerCase();
  let text = `${/^[aeiou]/i.test(character) ? "An" : "A"} ${character} fragrance`;
  if (opening) text += ` built around ${opening}`;
  if (dryDown && dryDown !== opening) text += ` over ${dryDown}`;
  return `${text}.`;
}

/**
 * Map one canonical dataset row to a Sillage Fragrance, or return
 * { rejected: reason } when the row does not clear the quality bar.
 * `noteLabels` maps note slugs to display names (the dataset's own
 * notes index); unknown slugs are title-cased.
 */
export function mapFragranceHunterRow(row, noteLabels = new Map()) {
  const brand = String(row?.brand ?? "").trim();
  const name = cleanName(brand, row?.name);
  if (!brand || !name) return { rejected: "unusable-name" };
  const accords = (row.accords ?? []).filter((a) => FAMILY_MAP[a]);
  if (!accords.length) return { rejected: "no-accords" };
  const label = (note) => noteLabels.get(note.slug) ?? titleCaseSlug(note.slug);
  const tier = (notes) => unique((notes ?? []).map(label).filter(Boolean));
  const top = tier(row.notes?.top);
  const heart = tier(row.notes?.heart);
  const base = tier(row.notes?.base);
  const unplaced = tier(row.notes?.unplaced);
  const noteCount = new Set([...top, ...heart, ...base, ...unplaced]).size;
  // Two-note rows are headline-note listings (the house lists its key
  // notes, e.g. Chanel Chance: pink pepper and jasmine) with accord
  // families and a sourced page; they are real entries, not guesses.
  // A single note says too little to profile, so those stay out.
  if (noteCount < 2) return { rejected: "too-few-notes" };
  if (!/^https:\/\//.test(row.sourceUrl ?? "")) return { rejected: "no-source-url" };

  const concentration = CONCENTRATION_MAP[row.noteListConcentration];
  const family = FAMILY_MAP[accords[0]];
  const subfamily = accords.map((a) => FAMILY_MAP[a]).find((f) => f !== family);
  const seasons = estimateSeasons(accords);
  const times = estimateTimes(accords);
  // Flat note lists (source page gave no tiers) sit in the heart tier,
  // the same convention as the Scento import.
  const middle = heart.length || top.length || base.length ? heart : unplaced;

  return {
    entry: {
      id: slugify(`${brand} ${name}`),
      name,
      brand,
      description: describe(accords, top, middle, base),
      ...(concentration ? { concentration } : {}),
      family,
      ...(subfamily ? { subfamily } : {}),
      topNotes: top,
      middleNotes: middle,
      baseNotes: base,
      seasons,
      occasions: estimateOccasions(accords, times),
      weather: estimateWeather(seasons, accords),
      timeOfDay: times,
      vibes: unique(accords.map((a) => VIBE_MAP[a]).filter(Boolean)).slice(0, 4),
      ...estimateStrength(concentration, accords),
      source: "Fragrance Hunter",
      sourceUrl: row.sourceUrl,
      estimated: [
        "description",
        "seasons",
        "occasions",
        "weather",
        "timeOfDay",
        "vibes",
        "longevity",
        "sillage",
        "intensity",
      ],
    },
  };
}

// Brand spellings that differ between sources for the same house, used
// only to avoid importing a perfume the catalogue already carries.
const BRAND_ALIASES = new Map([
  ["pacorabanne", "rabanne"],
  ["yvessaintlaurent", "ysl"],
  ["kilian", "bykilian"],
  ["jomalone", "jomalonelondon"],
  ["fredericmalle", "editionsdeparfumsfredericmalle"],
  ["maisonfranciskurkdjian", "mfk"],
  ["hugoboss", "boss"],
  ["dolcegabbana", "dolceandgabbana"],
]);

const brandKey = (brand) => {
  const key = normalise(brand);
  return BRAND_ALIASES.get(key) ?? key;
};

const sameHouse = (a, b) => sameBrand(brandKey(a), brandKey(b));

/**
 * Name as compared for duplicates. Sources disagree on whether the
 * house is part of the name ("Lacoste Essential" in Scento, "Essential"
 * here; "D & G Light Blue" vs "Light Blue"), so a leading house name
 * or house initials are stripped before comparing. This only affects
 * duplicate detection, never the shipped name or id.
 */
export function comparableEntryName(entry) {
  let name = normalise(entry.name);
  const brand = String(entry.brand ?? "");
  const initials = brand
    .split(/[^A-Za-zÀ-ÿ]+/)
    .filter(Boolean)
    .map((word) => normalise(word).charAt(0))
    .join("");
  const prefixes = unique([
    normalise(brand),
    normalise(brand.replace(/&/g, " and ")),
    brandKey(brand),
    initials.length > 1 ? initials : "",
    ...(BRAND_ABBREVIATIONS[brand] ?? []).map(normalise),
  ])
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const prefix of prefixes) {
    if (name.startsWith(prefix) && name.length > prefix.length) {
      name = name.slice(prefix.length);
      break;
    }
  }
  return name;
}

/**
 * Build the importable set from dataset rows: canonical rows only,
 * quality-filtered, deduplicated against each other (house-official
 * source wins, then the fuller note list) and against the existing
 * catalogue (core, curated and Scento entries all win over this source).
 * Returns { entries, skipped } with a reason per skipped row.
 */
export function buildFragranceHunter({ rows, existing, noteLabels = new Map() }) {
  const skipped = [];
  const candidates = [];
  for (const row of rows) {
    if (!row.canonicalRow) continue;
    const { entry, rejected } = mapFragranceHunterRow(row, noteLabels);
    if (rejected) {
      skipped.push({ id: `${row.brand} ${row.name}`, reason: rejected });
      continue;
    }
    candidates.push({ entry, row });
  }
  // Deterministic winner per cleaned brand+name: house-official first,
  // then more notes, then lowest product id.
  const rank = ({ entry, row }) => [
    row.sourceType === "house-official" ? 0 : 1,
    -(entry.topNotes.length + entry.middleNotes.length + entry.baseNotes.length),
    row.productId ?? "",
  ];
  candidates.sort((a, b) => {
    const [ra, rb] = [rank(a), rank(b)];
    return ra[0] - rb[0] || ra[1] - rb[1] || String(ra[2]).localeCompare(String(rb[2]));
  });

  const existingIds = new Set(existing.map((f) => f.id));
  const kept = [];
  const keptKeys = new Map();
  for (const { entry } of candidates) {
    if (existingIds.has(entry.id)) {
      skipped.push({ id: entry.id, reason: "existing-id" });
      continue;
    }
    const match = existing.find(
      (f) =>
        comparableEntryName(f) === comparableEntryName(entry) &&
        sameHouse(f.brand, entry.brand) &&
        (!entry.concentration || !f.concentration || entry.concentration === f.concentration),
    );
    if (match) {
      skipped.push({ id: entry.id, reason: "existing-match", duplicateOf: match.id });
      continue;
    }
    const key = `${brandKey(entry.brand)}|${comparableEntryName(entry)}`;
    if (keptKeys.has(key)) {
      skipped.push({ id: entry.id, reason: "internal-duplicate", duplicateOf: keptKeys.get(key) });
      continue;
    }
    if (kept.some((f) => f.id === entry.id)) {
      skipped.push({ id: entry.id, reason: "internal-duplicate", duplicateOf: entry.id });
      continue;
    }
    keptKeys.set(key, entry.id);
    kept.push(entry);
  }
  kept.sort((a, b) => a.id.localeCompare(b.id));
  return { entries: kept, skipped };
}

export { samePerfume };
