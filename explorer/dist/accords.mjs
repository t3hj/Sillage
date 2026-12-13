// Computed accord bars: the shape of a scent at a glance — citrus up
// top, woods underneath, a sweet dry-down — derived from the profile
// itself, never hand-assigned per fragrance.
//
// How it works, deliberately simple enough to explain in the UI:
//   - a fixed, generic accord vocabulary (citrus, floral, woody, …)
//     matched against note names by keyword stem, the same approach
//     the photo-less tile colours use. A note counts toward exactly
//     one accord: the longest matching stem wins, so "orange blossom"
//     is floral rather than citrus and "birch tar" is smoky rather
//     than woody;
//   - notes weigh by pyramid depth (opening 1, heart 2, dry-down 3),
//     counted once at their deepest tier, like similarity scoring;
//   - the family adds the weight of one base note to its accord, a
//     subfamily that names an accord adds a heart note's weight, and
//     accord-like vibes (fresh, sweet, woody, citrus, spicy, clean,
//     dark) add a small nudge. Character vibes (elegant, sexy,
//     playful) are not accords and add nothing;
//   - shares are each accord's score over the total, so the bars read
//     as proportions of the whole scent. They are a computed summary
//     of the listed notes, not an official accord breakdown.
import { noteKey } from './engine.mjs';

const ACCORDS = [
  ['citrus', 'Citrus', ['bergamot', 'lemon', 'lime', 'grapefruit', 'orange', 'mandarin',
    'citrus', 'yuzu', 'petitgrain', 'clementine', 'tangerine', 'pomelo', 'citron', 'kumquat']],
  ['green', 'Fresh & green', ['green', 'fig leaf', 'tea', 'mint', 'basil', 'galbanum',
    'herbal', 'grass', 'fern', 'fresh', 'violet leaf', 'tomato leaf', 'cucumber', 'bamboo',
    'aloe', 'ivy', 'sage', 'eucalyptus']],
  ['floral', 'Floral', ['orange blossom', 'rose', 'jasmine', 'tuberose', 'lily', 'iris',
    'violet', 'peony', 'magnolia', 'orchid', 'freesia', 'gardenia', 'ylang', 'blossom',
    'floral', 'neroli', 'narcissus', 'hyacinth', 'mimosa', 'osmanthus', 'heliotrope',
    'carnation', 'geranium', 'lotus', 'frangipani', 'champaca', 'tiare']],
  ['fruity', 'Fruity', ['apple', 'pear', 'peach', 'plum', 'berry', 'currant', 'pineapple',
    'mango', 'fig', 'cherry', 'raspberry', 'fruity', 'apricot', 'melon', 'strawberry',
    'grape', 'lychee', 'passion fruit', 'fruit', 'blackcurrant', 'quince', 'rhubarb']],
  ['woody', 'Woody', ['cedar', 'sandalwood', 'patchouli', 'oak', 'wood', 'birch',
    'guaiac', 'cashmere', 'vetiver', 'teak', 'ebony', 'pine', 'fir', 'cypress',
    'moss', 'earth', 'soil']],
  ['spicy', 'Spicy', ['pepper', 'cardamom', 'cinnamon', 'clove', 'nutmeg', 'ginger',
    'saffron', 'spice', 'spicy', 'anise', 'cumin', 'coriander', 'turmeric', 'chilli', 'chili',
    'paprika', 'caraway', 'fennel', 'liquorice', 'licorice', 'pimento', 'curry']],
  ['sweet', 'Sweet & gourmand', ['vanilla', 'tonka', 'caramel', 'honey', 'chocolate',
    'coffee', 'cacao', 'praline', 'sugar', 'sweet', 'almond', 'hazelnut', 'pistachio',
    'marshmallow', 'biscuit', 'cake', 'milk', 'cream', 'coconut', 'rum', 'whisky',
    'whiskey', 'cognac', 'wine', 'champagne', 'cola', 'chestnut', 'toffee', 'fudge']],
  ['amber', 'Amber & resinous', ['amber', 'benzoin', 'labdanum', 'resin', 'balsam',
    'myrrh', 'opoponax', 'elemi', 'copal', 'olibanum', 'peru', 'tolu']],
  ['musky', 'Musky & powdery', ['musk', 'powder', 'ambrette', 'cotton', 'ambroxan',
    'aldehyde', 'aldehydic', 'cashmeran', 'skin', 'ambergris', 'iso e']],
  ['smoky', 'Leather & smoky', ['birch tar', 'leather', 'oud', 'smoke', 'incense',
    'suede', 'styrax', 'smoky', 'tobacco', 'ash', 'cade', 'castoreum', 'animalic', 'civet',
    'frankincense', 'burnt', 'charcoal']],
  ['aquatic', 'Aquatic & marine', ['marine', 'sea', 'aquatic', 'salt', 'ozonic',
    'calone', 'water', 'mineral', 'algae', 'seaweed', 'driftwood']],
  ['aromatic', 'Aromatic & herbal', ['aromatic', 'lavender', 'rosemary', 'thyme', 'artemisia',
    'wormwood', 'juniper', 'camphor', 'menthol', 'fougere', 'clary', 'tarragon',
    'marjoram', 'bay']],
];
export const accordLabels = Object.fromEntries(ACCORDS.map(([id, label]) => [id, label]));

const FAMILY_ACCORD = {
  Citrus: 'citrus', Fresh: 'green', Floral: 'floral', Fruity: 'fruity',
  Woody: 'woody', Chypre: 'woody', Leather: 'smoky', Gourmand: 'sweet',
  Amber: 'amber', Oriental: 'amber', Musk: 'musky', Aquatic: 'aquatic',
  Aromatic: 'aromatic', 'Fougère': 'aromatic',
};
const VIBE_ACCORD = {
  Fresh: 'green', Sweet: 'sweet', Woody: 'woody', Citrus: 'citrus',
  Spicy: 'spicy', Clean: 'musky', Dark: 'smoky',
};
const TIERS = [['topNotes', 1], ['middleNotes', 2], ['baseNotes', 3]];

// The accord one note belongs to: longest matching stem wins, ties keep
// the earlier accord in the list. Null when no stem matches — plenty of
// notes (a named flower, a synthetic) simply carry no accord signal.
export function accordForNote(note) {
  const name = noteKey(note);
  if (!name) return null;
  let best = null;
  for (const [id, , stems] of ACCORDS) {
    for (const stem of stems) {
      if (name.includes(stem) && (!best || stem.length > best.length)) {
        best = { id, length: stem.length };
      }
    }
  }
  return best?.id || null;
}

const round = value => Math.round(value * 1000) / 1000;

// Ranked accord bars for one profile: [{accord, label, score, share,
// notes}] with share summing to 1 across the returned rows' total
// (shares are of all accord signal, including rows past the limit).
export function accordBars(profile, { limit = 6 } = {}) {
  if (!profile || typeof profile !== 'object') return [];
  const scores = new Map();
  const add = (accord, weight, note) => {
    if (!accord || !(weight > 0)) return;
    const row = scores.get(accord) || { accord, label: accordLabels[accord], score: 0, notes: [] };
    row.score += weight;
    if (note && !row.notes.includes(note)) row.notes.push(note);
    scores.set(accord, row);
  };

  const deepest = new Map();
  for (const [field, weight] of TIERS) {
    for (const note of Array.isArray(profile[field]) ? profile[field] : []) {
      const key = noteKey(note);
      if (!key) continue;
      const current = deepest.get(key);
      if (!current || weight > current.weight) {
        deepest.set(key, { weight, label: String(note).trim() });
      }
    }
  }
  for (const { weight, label } of deepest.values()) add(accordForNote(label), weight, label);

  add(FAMILY_ACCORD[profile.family], 3);
  if (typeof profile.subfamily === 'string' && profile.subfamily.trim()) {
    add(accordForNote(profile.subfamily), 2);
  }
  for (const vibe of Array.isArray(profile.vibes) ? profile.vibes : []) {
    add(VIBE_ACCORD[vibe], 1.5);
  }

  const total = [...scores.values()].reduce((sum, row) => sum + row.score, 0);
  if (!total) return [];
  return [...scores.values()]
    .map(row => ({ ...row, score: round(row.score), share: round(row.score / total) }))
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
    .slice(0, limit);
}

// One-line summary for compact spots like the comparison table.
export function accordSummary(profile, { limit = 3 } = {}) {
  return accordBars(profile, { limit })
    .map(row => `${row.label} ${Math.round(row.share * 100)}%`)
    .join(' · ');
}
