// Verdicts: your own call on any catalogue scent, separate from star
// ratings and the wishlist. Stored as id -> {verdict, note, updatedAt}
// in localStorage, backups and account sync. Nothing is pre-filled.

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

export function verdictFor(verdicts, catalogueId, aliases = []) {
  if (!plain(verdicts)) return null;
  // First valid verdict among the scent's ids: a call filed under an
  // old id is still the wearer's call on this scent.
  for (const id of [catalogueId, ...(Array.isArray(aliases) ? aliases : [])]) {
    if (validVerdictEntry(verdicts[id])) return verdicts[id];
  }
  return null;
}

// Counts per verdict, in option order, for summaries and filter labels.
export function verdictCounts(verdicts) {
  const counts = Object.fromEntries(verdictOptions.map(([id]) => [id, 0]));
  for (const entry of Object.values(normaliseVerdicts(verdicts))) counts[entry.verdict] += 1;
  return counts;
}

export const verdictTotal = verdicts => Object.keys(normaliseVerdicts(verdicts)).length;
