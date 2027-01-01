// Loaded only when a search finds nothing, so it stays off the
// critical path (see the performance budget test).
import { normalise, notesOf } from './engine.mjs';
import { searchCatalogue } from './search.mjs';

// Zero-result recovery. The typo tolerance in matchesSearch covers one
// edit; a heard-it-once name ("sovage", "aventis") or a two-edit slip
// still dead-ends. Suggest corrected queries drawn only from words the
// catalogue itself contains (names, brands, notes), ranked by edit
// distance then how many scents carry the word. A suggestion is only
// returned if it actually finds scents, so the button never leads to
// another empty page.
function editDistance(a, b, cap = 2) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > cap) return cap + 1;
    prev = row;
  }
  return prev[b.length];
}

const vocabCache = new WeakMap();
function vocabFor(profiles) {
  // Identity plus length, as the notes index guards itself: a profile
  // pushed into the same array must not stay uncorrectable.
  const cached = vocabCache.get(profiles);
  if (cached && cached.length === profiles.length) return cached.vocab;
  const vocab = new Map();
  for (const profile of profiles) {
    if (!profile || typeof profile !== 'object') continue;
    // Name and brand words are counted apart from note words: a
    // heard-it-once name ("sovage") was corrected to the note lovage
    // and to sage before Sauvage, because note counts swamped names.
    const named = new Set(normalise(`${profile.brand} ${profile.name}`)
      .split(/\s+/).filter(w => w.length >= 3));
    const text = [profile.name, profile.brand, profile.family,
      ...notesOf(profile)].join(' ');
    for (const word of new Set(normalise(text).split(/\s+/).filter(w => w.length >= 3))) {
      const row = vocab.get(word) || { count: 0, named: 0 };
      row.count += 1;
      if (named.has(word)) row.named += 1;
      vocab.set(word, row);
    }
  }
  vocabCache.set(profiles, { length: profiles.length, vocab });
  return vocab;
}

export function searchSuggestions(catalogue = [], query = '', options = {}) {
  const { limit = 3 } = options && typeof options === 'object' ? options : {};
  const profiles = Array.isArray(catalogue) ? catalogue : [];
  const words = normalise(query).split(/\s+/).filter(Boolean);
  const count = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 3;
  if (!profiles.length || !words.length || !count) return [];
  const vocab = vocabFor(profiles);
  const suggestions = [];
  const seen = new Set();
  words.forEach((word, index) => {
    if (word.length < 4 || vocab.has(word)) return;
    // A prefix of a catalogue word is still being typed, not a
    // typo: "layt" opens on Layton and must not offer "lait".
    for (const candidate of vocab.keys()) {
      if (candidate.length > word.length && candidate.startsWith(word)) return;
    }
    const cap = word.length >= 6 ? 2 : 1;
    const candidates = [];
    for (const [candidate, row] of vocab) {
      if (Math.abs(candidate.length - word.length) > cap) continue;
      const distance = editDistance(word, candidate, cap);
      if (distance <= cap) candidates.push({ candidate, ...row, distance });
    }
    candidates.sort((a, b) => (b.named > 0) - (a.named > 0)
      || a.distance - b.distance || b.named - a.named
      || b.count - a.count || a.candidate.localeCompare(b.candidate));
    for (const { candidate } of candidates.slice(0, count)) {
      const corrected = words.map((w, i) => (i === index ? candidate : w)).join(' ');
      if (seen.has(corrected)) continue;
      seen.add(corrected);
      if (searchCatalogue(profiles, { query: corrected }).length) {
        suggestions.push({ query: corrected, from: word, to: candidate });
      }
    }
  });
  if (suggestions.length) return suggestions.slice(0, count);
  // Every word spelled right can still dead-end: a wrong house
  // ("armaf 9pm" — 9 PM is Afnan) blocks the scent it names.
  // Dropping one word at a time, the drop that finds the fewest
  // scents lands nearest what was asked for; dropping to the whole
  // wrong house (213 Armaf) must not outrank the scent itself.
  // Only when the query as typed finds nothing: beside real hits a
  // drop suggestion is noise, not recovery.
  if (words.length < 2 || searchCatalogue(profiles, { query }).length) return [];
  const drops = [];
  words.forEach((word, index) => {
    const rest = words.filter((_, i) => i !== index).join(' ');
    if (seen.has(rest)) return;
    seen.add(rest);
    const found = searchCatalogue(profiles, { query: rest }).length;
    if (found) drops.push({ query: rest, dropped: word, found });
  });
  return drops.sort((a, b) => a.found - b.found
    || a.query.localeCompare(b.query)).slice(0, count)
    .map(({ query: rest, dropped }) => ({ query: rest, dropped }));
}

export function suggestionsHtml(catalogue, query, esc) {
  return searchSuggestions(catalogue, query)
    .map(s => `<button class="button outline small" data-suggest="${esc(s.query)}">${s.dropped ? `Try just “${esc(s.query)}”?` : `Did you mean “${esc(s.query)}”?`}</button>`)
    .join('');
}
