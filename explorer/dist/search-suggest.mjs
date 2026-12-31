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

export function searchSuggestions(catalogue = [], query = '', { limit = 3 } = {}) {
  const profiles = Array.isArray(catalogue) ? catalogue : [];
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (!profiles.length || !words.length) return [];
  const vocab = new Map();
  for (const profile of profiles) {
    const text = [profile.name, profile.brand, profile.family,
      ...notesOf(profile)].join(' ');
    for (const word of new Set(normalise(text).split(/\s+/).filter(w => w.length >= 3))) {
      vocab.set(word, (vocab.get(word) || 0) + 1);
    }
  }
  const suggestions = [];
  const seen = new Set();
  words.forEach((word, index) => {
    if (word.length < 4 || vocab.has(word)) return;
    const cap = word.length >= 6 ? 2 : 1;
    const candidates = [];
    for (const [candidate, count] of vocab) {
      if (Math.abs(candidate.length - word.length) > cap) continue;
      const distance = editDistance(word, candidate, cap);
      if (distance <= cap) candidates.push({ candidate, count, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance
      || b.count - a.count || a.candidate.localeCompare(b.candidate));
    for (const { candidate } of candidates.slice(0, limit)) {
      const corrected = words.map((w, i) => (i === index ? candidate : w)).join(' ');
      if (seen.has(corrected)) continue;
      seen.add(corrected);
      if (searchCatalogue(profiles, { query: corrected }).length) {
        suggestions.push({ query: corrected, from: word, to: candidate });
      }
    }
  });
  return suggestions.slice(0, limit);
}

export function suggestionsHtml(catalogue, query, esc) {
  return searchSuggestions(catalogue, query)
    .map(s => `<button class="button outline small" data-suggest="${esc(s.query)}">Did you mean “${esc(s.query)}”?</button>`)
    .join('');
}
