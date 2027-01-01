// Side-by-side comparison, worked out from the catalogue profiles and
// the wearer's own records only. Nothing here invents a score: leaders
// are named only where one scent is strictly ahead on a catalogue field
// (a tie, or a missing rating, names nobody), and note overlap counts
// canonical notes so Ambrox and Ambroxan read as the same note.
import { notesOf, noteKey, normalise, occasionsOf, isEstimated, searchAliasText, queryWords } from './engine.mjs';

export const compareLimit = 3;
const strength = ['Light', 'Moderate', 'Strong', 'Very Strong'];
const rank = value => strength.indexOf(value) + 1; // 0 = not rated

// A comparison is shareable as #compare=id,id,id. Parsing is forgiving
// (unknown, repeated or extra ids drop out) so a stale link still opens.
export const compareHash = ids => {
  const unique = [...new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && id) : [])]
    .slice(0, compareLimit);
  return `#compare${unique.length ? `=${unique.join(',')}` : ''}`;
};
export function parseCompareHash(hash, catalogue = []) {
  const match = /^#compare(?:=([a-z0-9][a-z0-9,-]*))?$/i.exec(String(hash || ''));
  if (!match) return null;
  // An old alias resolves to the current id, as scent links do. A
  // current id wins over another profile's alias claiming the same
  // string, so aliases are filed first and current ids overwrite them.
  const profiles = (Array.isArray(catalogue) ? catalogue : []).filter(f => f?.id);
  const canonical = new Map();
  for (const f of profiles)
    for (const alias of Array.isArray(f.aliases) ? f.aliases : [])
      canonical.set(String(alias).toLowerCase(), f.id);
  for (const f of profiles) canonical.set(String(f.id).toLowerCase(), f.id);
  const ids = [...new Set((match[1] || '').toLowerCase().split(',').filter(Boolean)
    .map(id => canonical.get(id) || (profiles.length ? null : id)).filter(Boolean))]
    .slice(0, compareLimit);
  return { view: 'compare', ids };
}

const noteSet = f => new Map(notesOf(f)
  .map(note => [noteKey(note), note]).filter(([key]) => key));

// One scent, one column: the same profile twice is not a comparison,
// and must not share every note with itself or lead against itself.
const distinctScents = scents => [...new Map((Array.isArray(scents) ? scents : [])
  .filter(f => f && typeof f === 'object' && f.id)
  .map(f => [f.id, f])).values()];

// Shared notes (in at least two scents, with the ones in all of them
// marked), each scent's notes nobody else has, and pairwise overlap as
// shared over combined distinct notes.
export function noteOverlap(input = []) {
  const scents = distinctScents(input);
  const sets = scents.map(noteSet);
  const counts = new Map();
  for (const set of sets) for (const key of set.keys()) counts.set(key, (counts.get(key) || 0) + 1);
  const label = key => sets.find(set => set.has(key)).get(key);
  const shared = [...counts].filter(([, n]) => n > 1)
    .map(([key, n]) => ({ note: label(key), count: n, inAll: n === scents.length }))
    .sort((a, b) => b.count - a.count || a.note.localeCompare(b.note));
  const unique = sets.map(set => [...set].filter(([key]) => counts.get(key) === 1).map(([, note]) => note));
  const pairs = [];
  for (let i = 0; i < scents.length; i++) for (let j = i + 1; j < scents.length; j++) {
    const both = [...sets[i].keys()].filter(key => sets[j].has(key)).length;
    const either = new Set([...sets[i].keys(), ...sets[j].keys()]).size;
    pairs.push({ a: scents[i].id, b: scents[j].id, shared: both, overlap: either ? Math.round(both / either * 100) : 0 });
  }
  return { shared, unique, pairs, distinct: counts.size };
}

// Values compare as the filters compare them: case and spacing aside,
// duplicates once. "Summer" and "summer" are one shared season, and a
// season listed three times is still one season of wearing range.
const distinctValues = values => [...new Map((Array.isArray(values) ? values : [])
  .filter(value => typeof value === 'string' && value.trim())
  .map(value => [normalise(value), value.trim()])).values()];
const sharedValues = (scents, pick) => {
  if (scents.length < 2) return [];
  const [first, ...rest] = scents.map(f => distinctValues(pick(f)));
  const restKeys = rest.map(values => new Set(values.map(normalise)));
  return first.filter(value => restKeys.every(set => set.has(normalise(value))));
};

// One honest line about how alike the selection is, from notes and the
// wearing fields every scent shares. Empty when there is nothing to say.
export function compareSummary(input = []) {
  const scents = distinctScents(input);
  if (scents.length < 2) return '';
  const { shared, distinct, pairs } = noteOverlap(scents);
  const parts = [];
  // "They share" means every scent: with three selected, a note in
  // two of them is not shared by the third, and the line must not
  // claim it is.
  const sharedLine = scents.length > 2 && shared.some(s => !s.inAll)
    ? `${shared.length} of ${distinct} distinct notes appear in at least two of them`
    : `${scents.length > 2 ? 'All three share' : 'They share'} ${shared.length} of ${distinct} distinct notes`;
  if (distinct) parts.push(shared.length
    ? `${sharedLine} (${shared.slice(0, 4).map(s => s.note).join(', ')}${shared.length > 4 ? '…' : ''}).`
    : `No notes in common across ${distinct} distinct notes — these pull in different directions.`);
  if (pairs.length > 1) {
    const top = Math.max(...pairs.map(pair => pair.overlap));
    const name = id => scents.find(f => f.id === id)?.name || id;
    const tied = pairs.filter(pair => pair.overlap === top);
    if (top) parts.push(tied.length === 1
      ? `Closest pair: ${name(tied[0].a)} and ${name(tied[0].b)} at ${top}% note overlap.`
      : `Closest pairs: ${tied.map(pair => `${name(pair.a)} and ${name(pair.b)}`).join(', ')} at ${top}% note overlap.`);
  }
  const occasions = sharedValues(scents, occasionsOf);
  const seasons = sharedValues(scents, f => f.seasons);
  const joinList = items => items.length < 3 ? items.join(' and ')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
  if (occasions.length) parts.push(`All suit ${joinList(occasions)}.`);
  if (seasons.length) parts.push(`Shared seasons: ${seasons.join(', ')}.`);
  return parts.join(' ');
}

// Per-dimension leaders. `score` returns 0 for "not rated / unknown",
// which can never lead; equal top scores lead nobody.
const leader = (scents, label, score, detail, estimated = () => false) => {
  const scored = scents.map(f => ({ f, value: score(f) })).filter(row => row.value > 0);
  if (scored.length < 2) return null;
  const top = Math.max(...scored.map(row => row.value));
  const winners = scored.filter(row => row.value === top);
  if (winners.length === 1)
    return { label, id: winners[0].f.id, name: winners[0].f.name, detail: detail(winners[0].f, top) };
  // A tie resting on an estimate says so, whichever side carries it:
  // stripping the marker presented the level claim as measured.
  const estCount = winners.filter(row => estimated(row.f)).length;
  const estNote = estCount === winners.length ? ' (estimated)'
    : estCount ? ' (one estimated)' : '';
  return { label, id: null, name: null, detail: `Level at ${detail(winners[0].f, top, true).replace(/ \(estimated\)$/, '')}${estNote}: ${winners.map(row => row.f.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}` };
};

export function compareLeaders(input = []) {
  const scents = distinctScents(input);
  if (scents.length < 2) return [];
  const breadth = f => distinctValues(occasionsOf(f)).length
    + distinctValues(f.seasons).length + distinctValues(f.weather).length;
  // Most ratings and wearing tags are estimated; a leader crowned on
  // them says so instead of presenting an estimate as a measurement.
  const est = (f, field) => (isEstimated(f, field) ? ' (estimated)' : '');
  return [
    leader(scents, 'Longest-lasting', f => rank(f.longevity), f => `${f.longevity} longevity${est(f, 'longevity')}`, f => isEstimated(f, 'longevity')),
    leader(scents, 'Biggest trail', f => rank(f.sillage), f => `${f.sillage} sillage${est(f, 'sillage')}`, f => isEstimated(f, 'sillage')),
    leader(scents, 'Most intense', f => rank(f.intensity), f => `${f.intensity} intensity${est(f, 'intensity')}`, f => isEstimated(f, 'intensity')),
    // A tie is level at the total: the split differs per scent, so
    // printing the first scent's split would describe only one.
    leader(scents, 'Widest wearing range', breadth, (f, top, tied) => {
      if (tied) return `${top} wearing tags`;
      const part = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
      return `${part(distinctValues(occasionsOf(f)).length, 'occasion')} · ${part(distinctValues(f.seasons).length, 'season')} · ${part(distinctValues(f.weather).length, 'weather setting')}${['occasions', 'seasons', 'weather'].some(field => isEstimated(f, field)) ? ' (estimated)' : ''}`;
    }, f => ['occasions', 'seasons', 'weather'].some(field => isEstimated(f, field))),
    leader(scents, 'Deepest note pyramid', f => noteSet(f).size, (f, top) => `${top} distinct notes`),
  ].filter(Boolean);
}

// Rows for the "only differences" view: a row differs when its plain
// values are not all the same (case and spacing aside).
export const rowDiffers = values =>
  new Set(values.map(value => normalise(value))).size > 1;

// Picker search for adding a scent without leaving the comparison:
// name and brand matches first, then note matches, selected excluded.
export function comparePickerResults(catalogue = [], query = '', selectedIds = [], limit = 6) {
  const needle = normalise(query);
  if (needle.length < 2) return [];
  // Word order must not matter ("sauvage dior" finds Dior Sauvage),
  // matching the main search; every word has to land somewhere.
  // Word-prefix, not substring: "oud" must not offer Cloud and "rose"
  // must not offer every tuberose, as the main search already knows.
  const words = queryWords(query);
  const tokensOf = value => normalise(value).split(' ').filter(Boolean);
  const selected = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  const scored = [];
  for (const f of Array.isArray(catalogue) ? catalogue : []) {
    if (!f || typeof f !== 'object' || !f.id || selected.has(f.id)) continue;
    const name = normalise(f.name), brand = normalise(f.brand);
    const namedTokens = [...tokensOf(f.brand), ...tokensOf(f.name),
      ...searchAliasText(f.brand, f.name).split(' ').filter(Boolean)];
    const noteTokens = notesOf(f).flatMap(tokensOf);
    const lands = (tokens, word) => tokens.some(token => token.startsWith(word));
    let score = 0;
    // The scent named, in any word order, outranks its flankers:
    // "sauvage dior" is Sauvage, not Eau Sauvage.
    const nameTokens = tokensOf(f.name);
    if (nameTokens.length && nameTokens.every(t => words.includes(t))
      && words.every(w => namedTokens.includes(w))) score = 5;
    else if (name.startsWith(needle) || brand.startsWith(needle)) score = 4;
    else if (words.every(word => lands(namedTokens, word))) score = 3;
    else if (words.every(word => lands(namedTokens, word) || lands(noteTokens, word))) score = 1;
    if (score) scored.push({ f, score });
  }
  const count = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 6;
  return scored.sort((a, b) => b.score - a.score
    || String(a.f.brand || '').localeCompare(String(b.f.brand || '')) || String(a.f.name || '').localeCompare(String(b.f.name || '')))
    .slice(0, count).map(row => row.f);
}
