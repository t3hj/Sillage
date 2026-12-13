// Verdicts: your own call on any catalogue scent, owned or not — the
// one-tap answer to "have I tried this, and what did I think?" A verdict
// is deliberately separate from the 1–5 star rating (owned bottles, in
// the journal) and from saved discoveries / the wishlist (things you
// want to come back to): a scent you sampled once and disliked still
// deserves a record, so you do not sample it again.
//
// Stored as a map of catalogue id -> {verdict, note, updatedAt}. The
// note is a short free-text reminder ("too sweet on skin"), optional.
// Verdicts are personal data like ratings: they live in localStorage,
// join backups, and sync with the account when signed in. Nothing is
// pre-filled — a new user starts with no verdicts.

export const verdictOptions = [
  ['love', 'Love it'],
  ['like', 'Like it'],
  ['meh', 'Meh'],
  ['dislike', 'Not for me'],
  ['want-to-try', 'Want to try'],
];
export const verdictLabels = Object.fromEntries(verdictOptions);

const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.getPrototypeOf(value) === Object.prototype;
const safeId = value => typeof value === 'string' && value.length > 0 && value.length <= 120
  && !['__proto__', 'constructor', 'prototype'].includes(value);

export function validVerdictEntry(entry) {
  return plain(entry)
    && Object.hasOwn(verdictLabels, entry.verdict)
    && (entry.note === undefined || (typeof entry.note === 'string' && entry.note.length <= 500))
    && (entry.updatedAt === undefined
      || (typeof entry.updatedAt === 'string' && entry.updatedAt.length <= 40
        && Number.isFinite(Date.parse(entry.updatedAt))));
}

export function validVerdicts(value) {
  return plain(value)
    && Object.keys(value).length <= 5000
    && Object.entries(value).every(([id, entry]) => safeId(id) && validVerdictEntry(entry));
}

// Clean a stored/imported value down to valid entries. Invalid entries
// are dropped rather than rejecting the whole map, so one damaged entry
// cannot wipe every verdict; backup/sync validation is stricter and
// rejects outright (validVerdicts above).
export function normaliseVerdicts(value) {
  const result = {};
  if (!plain(value)) return result;
  for (const [id, entry] of Object.entries(value)) {
    if (!safeId(id) || !validVerdictEntry(entry)) continue;
    result[id] = {
      verdict: entry.verdict,
      note: typeof entry.note === 'string' ? entry.note : '',
      ...(entry.updatedAt ? { updatedAt: entry.updatedAt } : {}),
    };
    if (Object.keys(result).length >= 5000) break;
  }
  return result;
}

export const emptyVerdicts = () => ({});

// Set (or, with verdict '', clear) the verdict for one catalogue id.
// Returns a new map; the input is never mutated. An unknown verdict
// throws rather than storing something the UI cannot label.
export function setVerdict(verdicts, catalogueId, verdict, { note, now = new Date() } = {}) {
  if (!safeId(catalogueId)) throw Error('This verdict could not be saved.');
  const next = { ...normaliseVerdicts(verdicts) };
  if (!verdict) {
    delete next[catalogueId];
    return next;
  }
  if (!Object.hasOwn(verdictLabels, verdict)) throw Error('Choose a verdict from the list.');
  const keptNote = note === undefined ? (next[catalogueId]?.note || '') : String(note).trim();
  if (keptNote.length > 500) throw Error('Keep the verdict note under 500 characters.');
  next[catalogueId] = { verdict, note: keptNote, updatedAt: now.toISOString() };
  if (!validVerdicts(next)) throw Error('This verdict could not be saved.');
  return next;
}

export function verdictFor(verdicts, catalogueId) {
  const entry = plain(verdicts) ? verdicts[catalogueId] : undefined;
  return validVerdictEntry(entry) ? entry : null;
}

// Counts per verdict, in option order, for summaries and filter labels.
export function verdictCounts(verdicts) {
  const counts = Object.fromEntries(verdictOptions.map(([id]) => [id, 0]));
  for (const entry of Object.values(normaliseVerdicts(verdicts))) counts[entry.verdict] += 1;
  return counts;
}

export const verdictTotal = verdicts => Object.keys(normaliseVerdicts(verdicts)).length;
