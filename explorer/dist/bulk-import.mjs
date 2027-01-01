// Paste-a-list import: parsing and fuzzy matching against the on-device
// catalogue. Matches are reviewed and confirmed before anything is added;
// unmatched lines stay unmatched, never guessed into the collection.
import {createRecordId, duplicateRecord, validRecord} from './collection.mjs';
import {searchAliasText} from './engine.mjs';

export const MAX_PASTED_LINES = 300;

const CONCENTRATION_TOKENS = new Map([
  ['edt', 'eau de toilette'], ['edp', 'eau de parfum'],
  ['edc', 'eau de cologne'], ['extrait', 'extrait de parfum'],
]);
// Only concentration/format filler is dropped. Words like "eau", "de",
// "man" and "her" stay: they are what separates Eau Sauvage from
// Sauvage, and Club de Nuit Intense Man from the Woman edition.
const CONCENTRATION_WORDS = new Set([
  'toilette', 'parfum', 'cologne', 'extrait', 'perfume', 'fragrance',
  'spray', 'for', 'by', 'the', 'and',
]);

export function normaliseName(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const tokensOf = value => normaliseName(value).split(' ').filter(Boolean);

// Name tokens with concentration/gender filler removed, so "Sauvage EDT
// for men" and the catalogue's "Sauvage" compare on the words that matter.
function coreTokens(value) {
  // A spelled-out concentration is a phrase, not name words: keeping
  // its "eau de" once matched "Cedar Eau de Toilette" to Eau Cedar.
  // Strip the whole phrase; a bare "eau" still separates the names.
  const text = ' ' + normaliseName(value) + ' ';
  const stripped = text.replace(/ (?:extrait de parfum|eau de (?:toilette|parfum|cologne)) /g, ' ');
  const raw = stripped.split(' ').filter(Boolean);
  const kept = raw.filter((t, i) => !CONCENTRATION_TOKENS.has(t)
    && !CONCENTRATION_WORDS.has(t)
    // Bottle size and quantity are shelf noise, not identity:
    // "Aventus 100ml", "Aventus (100 ml)", "Aventus x2".
    && !/^\d+(?:ml|cl|oz)$/.test(t) && !/^x\d+$/.test(t) && t !== 'decant'
    && !(/^(?:ml|cl|oz)$/.test(t) && /^\d+$/.test(raw[i - 1] || ''))
    && !(/^\d+$/.test(t) && /^(?:ml|cl|oz)$/.test(raw[i + 1] || '')));
  // "No 5" is N°5; spelled-out initials join ("d g" is the house dg).
  const joined = [];
  for (let i = 0; i < kept.length;) {
    if (kept[i] === 'no' && /^\d+$/.test(kept[i + 1] || '')) { joined.push('n'); i++; continue; }
    if (/^[a-z]$/.test(kept[i]) && /^[a-z]$/.test(kept[i + 1] || '')) {
      let j = i;
      while (/^[a-z]$/.test(kept[j] || '')) j++;
      joined.push(kept.slice(i, j).join('')); i = j; continue;
    }
    joined.push(kept[i++]);
  }
  // House abbreviations people paste from shelf lists; search
  // already finds YSL and MFK through profile ids.
  return joined.flatMap(t => HOUSE_ABBREVIATIONS[t] || [t]);
}
const HOUSE_ABBREVIATIONS = {
  ysl: ['yves', 'saint', 'laurent'],
  mfk: ['maison', 'francis', 'kurkdjian'],
  pdm: ['parfums', 'de', 'marly'],
  jpg: ['jean', 'paul', 'gaultier'],
  tf: ['tom', 'ford'],
  cdg: ['comme', 'des', 'garcons'],
  dg: ['dolce', 'gabbana'],
};

function concentrationOf(value) {
  const text = ' ' + normaliseName(value) + ' ';
  for (const [abbr, full] of CONCENTRATION_TOKENS)
    if (text.includes(' ' + abbr + ' ')) return full;
  for (const full of ['extrait de parfum', 'eau de toilette', 'eau de parfum', 'eau de cologne'])
    if (text.includes(' ' + full + ' ')) return full;
  // A trailing bare "Parfum" is a concentration; "Parfum de Marly" is a
  // house name and must not read as one.
  if (text.trimEnd().endsWith(' parfum')) return 'parfum';
  if (text.trimEnd().endsWith(' cologne')) return 'eau de cologne';
  return '';
}

// One fragrance per line (semicolons also split, for lists pasted as a
// single row). Bullets, numbering and trailing years are shelf-copy noise.
function cleanedLines(text) {
  if (typeof text !== 'string') return { lines: [], tooLong: 0 };
  const lines = [];
  let tooLong = 0;
  for (const part of text.split(/[\r\n;]+/)) {
    const cleaned = part
      .replace(/^\s*(?:[-*•·▪◦]|\d+\s*[.)])\s*/, '')
      .replace(/\s*\(\s*(?:19|20)\d{2}\s*\)\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;
    if (cleaned.length > 160) tooLong += 1;
    else lines.push(cleaned);
  }
  return { lines, tooLong };
}

export function parsePastedList(text) {
  return cleanedLines(text).lines.slice(0, MAX_PASTED_LINES);
}

// What the paste lost to the caps, so the preview can say so instead
// of silently matching only the first 300 lines (or dropping a long
// line and claiming nothing was pasted).
export function pastedListReport(text) {
  const { lines, tooLong } = cleanedLines(text);
  return {
    kept: Math.min(lines.length, MAX_PASTED_LINES),
    overLimit: Math.max(0, lines.length - MAX_PASTED_LINES),
    tooLong,
  };
}

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

// A pasted token matches a catalogue token exactly, as a prefix of it
// ("sauv" style abbreviations aside, this covers plurals), or with one
// typo in a longer word.
function tokenMatches(pasted, catalogueToken) {
  if (pasted === catalogueToken) return true;
  if (pasted.length >= 4 && catalogueToken.startsWith(pasted)) return true;
  if (catalogueToken.length >= 4 && pasted.startsWith(catalogueToken)) return true;
  return pasted.length >= 5 && catalogueToken.length >= 5
    && pasted[0] === catalogueToken[0] && editDistance(pasted, catalogueToken) <= 1;
}

// Joined and split spellings of the same words: "9pm" for 9 PM,
// "santal33" for Santal 33, "L Homme" for L'Homme. Variants join the
// match pool on both sides; coverage and precision still count the
// original tokens, so a variant cannot inflate the score.
function expandTokens(tokens) {
  const expanded = new Set(tokens);
  for (const token of tokens) {
    for (const part of token.match(/[a-z]+|\d+/g) || []) expanded.add(part);
  }
  for (let i = 0; i + 1 < tokens.length; i++) {
    if (tokens[i].length === 1 || tokens[i + 1].length === 1
      || /\d/.test(tokens[i]) || /\d/.test(tokens[i + 1])) {
      expanded.add(tokens[i] + tokens[i + 1]);
    }
  }
  return [...expanded];
}

function scoreProfile(lineTokens, lineConcentration, profile) {
  const brandTokens = coreTokens(profile.brand);
  const nameTokens = coreTokens(profile.name);
  const profileTokens = [...brandTokens, ...nameTokens];
  if (!profileTokens.length || !lineTokens.length) return 0;
  const linePool = expandTokens(lineTokens);
  const profilePool = expandTokens(profileTokens);
  const matched = profileTokens.filter(t => linePool.some(p => tokenMatches(p, t)));
  const nameMatched = nameTokens.filter(t => linePool.some(p => tokenMatches(p, t)));
  const aliasHit = lineTokens.some(t => t.length >= 3
    && searchAliasText('', profile.name).split(' ').includes(t));
  if (!nameMatched.length && !aliasHit) return 0; // a brand alone never identifies
  const coverage = matched.length / profileTokens.length;
  const precision = lineTokens.filter(p => profilePool.some(t => tokenMatches(p, t))).length / lineTokens.length;
  let score = Math.round(100 * (0.65 * coverage + 0.35 * precision));
  const profileConcentration = concentrationOf(profile.concentration || '')
    || concentrationOf(profile.name || '');
  if (lineConcentration && profileConcentration)
    score += lineConcentration === profileConcentration ? 4 : -12;
  const exact = normaliseName(`${profile.brand} ${profile.name}`) === normaliseName(lineTokens.join(' '))
    || normaliseName(`${profile.name} ${profile.brand}`) === normaliseName(lineTokens.join(' '));
  const concentrationConflict = lineConcentration && profileConcentration && lineConcentration !== profileConcentration;
  if (exact && coverage === 1 && !concentrationConflict) score = Math.max(score, 98);
  // The exact name (or brand and name) in core tokens is certain,
  // even where a trailing "Parfum" reads as a concentration clash:
  // "Le Male Le Parfum" was weak, under Le Male Elixir.
  const multiset = tokens => [...tokens].sort().join(' ');
  // A concentration the paste actually named still separates
  // editions, unless the bare trailing "Parfum" is the name itself.
  const nameIsParfum = normaliseName(profile.name).endsWith(' parfum');
  if ((multiset(lineTokens) === multiset(nameTokens)
    || multiset(lineTokens) === multiset(profileTokens))
    && (!concentrationConflict || (lineConcentration === 'parfum' && nameIsParfum))) score = 100;
  // Name shorthand identifies too: BR540 and ADG Profumo matched
  // nothing, though Explore finds both. A shared alias boosts every
  // profile carrying it, so collisions stay a user question.
  const nameAliases = searchAliasText('', profile.name).split(' ').filter(Boolean);
  if (lineTokens.some(t => t.length >= 3 && nameAliases.includes(t))) {
    // Precision separates ADG Profumo from plain Acqua di Gio: both
    // carry the alias, only one carries the other pasted word.
    const pool = [...profilePool, ...nameAliases];
    const precise = lineTokens.filter(p => pool.some(t => tokenMatches(p, t))).length / lineTokens.length;
    score = Math.max(score, Math.round(80 + 10 * precise));
  }
  return Math.max(0, Math.min(100, score));
}

// Returns one preview row per pasted line. Nothing here mutates the
// collection: the caller shows the rows, the user confirms, and only
// then are records built with recordsFromSelection.
export function matchPastedList(text, catalogue = [], ownedRecords = []) {
  const lines = parsePastedList(text);
  const canonical = new Map();
  const known = (Array.isArray(catalogue) ? catalogue : []).filter(p => p?.id);
  for (const profile of known)
    for (const alias of Array.isArray(profile.aliases) ? profile.aliases : [])
      if (alias) canonical.set(alias, profile.id);
  // A current id wins over another profile's alias claiming it.
  for (const profile of known) canonical.set(profile.id, profile.id);
  const profiles = Array.isArray(catalogue) ? catalogue : [];
  const ownedIds = new Set((Array.isArray(ownedRecords) ? ownedRecords : [])
    .map(r => canonical.get(r?.catalogueId) || r?.catalogueId).filter(Boolean));
  const claimed = new Set();
  return lines.map((line, index) => {
    const lineTokens = coreTokens(line);
    const lineConcentration = concentrationOf(line);
    const alternatives = profiles
      .filter(profile => profile && typeof profile === 'object')
      .map(profile => ({profile, confidence: scoreProfile(lineTokens, lineConcentration, profile)}))
      .filter(a => a.confidence >= 45)
      .sort((a, b) => b.confidence - a.confidence
        || String(a.profile.brand || '').localeCompare(String(b.profile.brand || ''))
        || String(a.profile.name || '').localeCompare(String(b.profile.name || '')))
      .slice(0, 3);
    const best = alternatives[0] || null;
    let status = 'unmatched';
    // Two near-equal top matches (usually concentration variants) are a
    // question for the user, not a pre-ticked strong match.
    const ambiguous = alternatives.length > 1
      && alternatives[1].confidence >= best.confidence - 3;
    if (best && best.confidence >= 80) status = ambiguous ? 'check' : 'strong';
    else if (best && best.confidence >= 60) status = 'check';
    else if (best) status = 'weak';
    let duplicate = false;
    if (best && status !== 'unmatched' && status !== 'weak') {
      duplicate = ownedIds.has(best.profile.id) || claimed.has(best.profile.id);
      if (!duplicate) claimed.add(best.profile.id);
    }
    return {
      index,
      line,
      status: duplicate ? 'duplicate' : status,
      confidence: best ? best.confidence : 0,
      profileId: best && status !== 'weak' ? best.profile.id : null,
      alternatives: alternatives.map(a => ({
        profileId: a.profile.id,
        label: `${a.profile.brand} — ${a.profile.name}${a.profile.concentration ? ' · ' + a.profile.concentration : ''}`,
        confidence: a.confidence,
      })),
      // Only strong, non-duplicate matches start ticked. Everything else
      // needs the user's explicit say-so in the preview.
      selectedByDefault: status === 'strong' && !duplicate,
    };
  });
}

// "Brand - Name" / "Name by Brand" guesses for a personal entry the user
// explicitly chooses to keep without a catalogue match.
export function personalEntryParts(line) {
  const by = line.match(/^(.+?)\s+by\s+(.+)$/i);
  if (by) return {name: by[1].trim(), brand: by[2].trim()};
  const dash = line.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dash) return {brand: dash[1].trim(), name: dash[2].trim()};
  return {brand: 'Not recorded', name: line.trim()};
}

// selections: [{row, choice}] where choice is a catalogue profile id,
// 'personal', or 'skip'. Builds valid collection records for the chosen
// rows only, skipping anything that duplicates an owned record or an
// earlier selection.
export function recordsFromSelection(selections, catalogue = [], ownedRecords = []) {
  const byId = new Map((Array.isArray(catalogue) ? catalogue : [])
    .filter(p => p && typeof p.id === 'string').map(p => [p.id, p]));
  const records = [];
  const skipped = [];
  for (const selection of Array.isArray(selections) ? selections : []) {
    const { row, choice } = selection || {};
    if (!row || typeof row.line !== 'string') continue;
    if (!choice || choice === 'skip') { skipped.push(row.line); continue; }
    let record;
    if (choice === 'personal') {
      const parts = personalEntryParts(row.line);
      record = {
        id: createRecordId(), name: parts.name.slice(0, 120), brand: parts.brand.slice(0, 120),
        concentration: '', productType: 'fragrance', variantStatus: 'unconfirmed',
        catalogueId: null, note: '', sourceLabel: 'Added from a pasted list, without a catalogue match.',
      };
    } else {
      const profile = byId.get(choice);
      if (!profile) { skipped.push(row.line); continue; }
      record = {
        id: createRecordId(), name: profile.name, brand: profile.brand,
        concentration: typeof profile.concentration === 'string' ? profile.concentration : '',
        productType: 'fragrance', variantStatus: 'confirmed', catalogueId: profile.id,
        note: '', sourceLabel: 'Added from a pasted list.',
      };
    }
    // The catalogue goes to the duplicate check so a bottle filed
    // under the scent's old id still blocks its replacement.
    if (!validRecord(record) || duplicateRecord(record, [...(Array.isArray(ownedRecords) ? ownedRecords : []), ...records], '', catalogue)) {
      skipped.push(row.line);
      continue;
    }
    records.push(record);
  }
  return {records, skipped};
}
