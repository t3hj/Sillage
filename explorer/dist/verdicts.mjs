// Verdicts: your own call on any catalogue scent, stored as
// id -> {verdict, note, updatedAt}. Nothing is pre-filled.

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

// Clean stored/imported values to valid entries: one damaged entry
// must not wipe every verdict. Backup/sync validation is stricter.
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
// Set (or, with verdict '', clear) one scent's verdict. Entries filed
// under its old ids go too, or clearing resurrects the old call and
// changing leaves two verdicts counting for one scent.
export function setVerdict(verdicts, catalogueId, verdict, { note, now = new Date(), aliases = [] } = {}) {
  if (!safeId(catalogueId)) throw Error('This verdict could not be saved.');
  const next = { ...normaliseVerdicts(verdicts) };
  const old = (Array.isArray(aliases) ? aliases : []).filter(id => id !== catalogueId);
  const keptNote = note === undefined
    ? (next[catalogueId]?.note ?? old.map(id => next[id]?.note).find(Boolean) ?? '')
    : String(note).trim();
  for (const id of old) delete next[id];
  if (!verdict) {
    delete next[catalogueId];
    return next;
  }
  if (!Object.hasOwn(verdictLabels, verdict)) throw Error('Choose a verdict from the list.');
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

// One scent, one count: an old-id entry beside its current twin is
// the same verdict, and the current id's call wins.
function deduped(verdicts,catalogue){
  const canon=new Map(),profiles=(Array.isArray(catalogue)?catalogue:[]).filter(p=>p?.id);
  for(const p of profiles)for(const a of Array.isArray(p.aliases)?p.aliases:[])canon.set(a,p.id);
  for(const p of profiles)canon.set(p.id,p.id);
  const rows=new Map();
  for(const [id,entry] of Object.entries(normaliseVerdicts(verdicts))){
    const key=canon.get(id)||id;
    if(!rows.has(key)||id===key)rows.set(key,entry);
  }
  return [...rows.values()];
}
export function verdictCounts(verdicts,catalogue=[]){
  const counts=Object.fromEntries(verdictOptions.map(([id])=>[id,0]));
  for(const entry of deduped(verdicts,catalogue))counts[entry.verdict]+=1;
  return counts;
}
export const verdictTotal=(verdicts,catalogue=[])=>deduped(verdicts,catalogue).length;
