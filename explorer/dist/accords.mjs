// Computed accord bars: one accord per note, pyramid-depth weights.
import { noteKey } from './engine.mjs';

const ACCORDS = [
  ['citrus', 'Citrus', ['bergamot', 'lemon', 'lime', 'grapefruit', 'orange', 'mandarin',
    'citrus', 'yuzu', 'petitgrain', 'clementine', 'tangerine', 'pomelo', 'citron', 'kumquat', 'cedrat', 'verbena']],
  ['green', 'Fresh & green', ['green', 'fig leaf', 'tea', 'mint', 'basil', 'galbanum', 'angelica',
    'herbal', 'grass', 'fern', 'fresh', 'violet leaf', 'tomato leaf', 'cucumber', 'bamboo',
    'aloe', 'ivy', 'sage', 'eucalyptus', 'hay', 'mate', 'shiso', 'olive']],
  ['floral', 'Floral', ['orange blossom', 'rose', 'jasmine', 'tuberose', 'lily', 'iris',
    'violet', 'peony', 'magnolia', 'orchid', 'freesia', 'gardenia', 'ylang', 'blossom',
    'floral', 'neroli', 'narcissus', 'hyacinth', 'mimosa', 'osmanthus', 'heliotrope',
    'carnation', 'geranium', 'lotus', 'frangipani', 'champaca', 'tiare', 'muguet',
    'orris', 'lilac', 'daffodil', 'cyclamen', 'flower', 'hedione', 'marigold', 'tagetes',
    'hibiscus', 'immortelle', 'poppy', 'tulip', 'wisteria', 'hawthorn', 'broom',
    'chamomile', 'petalia', 'mahonial']],
  ['fruity', 'Fruity', ['apple', 'pear', 'peach', 'plum', 'berry', 'currant', 'pineapple',
    'mango', 'fig', 'cherry', 'raspberry', 'fruity', 'apricot', 'melon', 'strawberry',
    'grape', 'lychee', 'passion fruit', 'fruit', 'blackcurrant', 'quince', 'rhubarb',
    'pomegranate', 'davana', 'berries', 'dates']],
  ['woody', 'Woody', ['cedar', 'sandalwood', 'patchouli', 'oak', 'wood', 'birch',
    'guaiac', 'cashmere', 'vetiver', 'teak', 'ebony', 'pine', 'fir', 'cypress',
    'moss', 'earth', 'soil', 'cypriol', 'papyrus', 'rosewood', 'palo santo', 'amyris',
    'mahogany', 'lichen']],
  ['spicy', 'Spicy', ['pepper', 'cardamom', 'cinnamon', 'clove', 'nutmeg', 'ginger',
    'saffron', 'spice', 'spicy', 'anise', 'cumin', 'coriander', 'turmeric', 'chilli', 'chili',
    'paprika', 'caraway', 'fennel', 'liquorice', 'licorice', 'pimento', 'curry']],
  ['sweet', 'Sweet & gourmand', ['vanilla', 'tonka', 'caramel', 'honey', 'chocolate',
    'coffee', 'cacao', 'praline', 'sugar', 'sweet', 'almond', 'hazelnut', 'pistachio',
    'marshmallow', 'biscuit', 'cake', 'milk', 'cream', 'coconut', 'rum', 'whisky',
    'whiskey', 'cognac', 'wine', 'champagne', 'cola', 'chestnut', 'toffee', 'fudge', 'coumarin',
    'cocoa', 'amaretto', 'chantilly', 'popcorn', 'gourmand']],
  ['amber', 'Amber & resinous', ['amber', 'benzoin', 'labdanum', 'resin', 'balsam',
    'myrrh', 'opoponax', 'elemi', 'copal', 'olibanum', 'peru', 'tolu', 'mastic']],
  ['musky', 'Musky & powdery', ['musk', 'powder', 'ambrette', 'cotton', 'ambroxan',
    'aldehyde', 'aldehydic', 'cashmeran', 'skin', 'ambergris', 'iso e', 'ambrofix',
    'cetalox', 'lactones']],
  ['smoky', 'Leather & smoky', ['birch tar', 'leather', 'oud', 'smoke', 'incense',
    'suede', 'styrax', 'smoky', 'tobacco', 'ash', 'cade', 'castoreum', 'animalic', 'civet',
    'frankincense', 'burnt', 'charcoal']],
  ['aquatic', 'Aquatic & marine', ['marine', 'sea', 'aquatic', 'salt', 'ozonic',
    'calone', 'water', 'mineral', 'algae', 'seaweed', 'driftwood']],
  ['aromatic', 'Aromatic & herbal', ['aromatic', 'lavender', 'lavandin', 'rosemary', 'thyme', 'artemisia',
    'wormwood', 'juniper', 'camphor', 'menthol', 'fougere', 'clary', 'tarragon',
    'marjoram', 'bay', 'absinthe', 'oregano', 'myrtle']],
];
export const accordLabels = Object.fromEntries(ACCORDS.map(([id, label]) => [id, label]));
export const accordIds = ACCORDS.map(([id]) => id);
// A main accord is a fifth or more of the profile, as in the guides.
export const mainAccordShare = 0.2;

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
const TIERS = ['topNotes', 'middleNotes', 'baseNotes'];

const noteAccordCache = new Map();
export function accordForNote(note) {
  const name = noteKey(note);
  if (!name) return null;
  if (noteAccordCache.has(name)) return noteAccordCache.get(name);
  let best = null;
  for (const [id, , stems] of ACCORDS) for (const stem of stems) {
    if (name.includes(stem) && (!best || stem.length > best.length)) best = { id, length: stem.length };
  }
  const accord = best?.id || null;
  if (noteAccordCache.size > 2000) noteAccordCache.clear();
  noteAccordCache.set(name, accord);
  return accord;
}

const round = value => Math.round(value * 1000) / 1000;

function computeBars(profile) {
  const scores = new Map();
  const add = (accord, weight, note) => {
    if (!accord || !(weight > 0)) return;
    const row = scores.get(accord) || { accord, label: accordLabels[accord], score: 0, notes: [] };
    row.score += weight;
    if (note && !row.notes.includes(note)) row.notes.push(note);
    scores.set(accord, row);
  };

  const deepest = new Map();
  TIERS.forEach((field, index) => {
    for (const note of Array.isArray(profile[field]) ? profile[field] : []) {
      const key = noteKey(note);
      if (key && index + 1 > (deepest.get(key)?.weight || 0)) {
        deepest.set(key, { weight: index + 1, label: String(note).trim() });
      }
    }
  });
  for (const { weight, label } of deepest.values()) add(accordForNote(label), weight, label);

  add(FAMILY_ACCORD[profile.family], 3);
  if (profile.subfamily?.trim()) add(accordForNote(profile.subfamily), 2);
  for (const vibe of Array.isArray(profile.vibes) ? profile.vibes : []) add(VIBE_ACCORD[vibe], 1.5);

  const total = [...scores.values()].reduce((sum, row) => sum + row.score, 0);
  if (!total) return [];
  return [...scores.values()]
    .map(row => ({ ...row, score: round(row.score), share: round(row.score / total) }))
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}

// Ranked bars, cached per profile under a fingerprint of their inputs.
const barsCache = new WeakMap();
export function accordBars(profile, { limit = 6 } = {}) {
  if (!profile || typeof profile !== 'object') return [];
  const key = [profile.family, profile.subfamily, (profile.vibes || []).join(','),
    ...TIERS.map(field => (profile[field] || []).join(','))].join('\n');
  let hit = barsCache.get(profile);
  if (!hit || hit.key !== key) {
    hit = { key, rows: computeBars(profile) };
    barsCache.set(profile, hit);
  }
  return hit.rows.slice(0, limit).map(row => ({ ...row, notes: [...row.notes] }));
}

// A main accord must be backed by at least one listed note. Family and
// vibe weight alone once promoted 100 profiles to a "main accord" with
// no supporting note at all, which the accord filter then presented as
// a match. The bars still show that family signal, labelled computed.
export const mainAccords = profile => accordBars(profile, { limit: accordIds.length })
  .filter(row => row.share >= mainAccordShare && row.notes.length > 0);
export const accordSummary = (profile, { limit = 3 } = {}) => accordBars(profile, { limit })
  .map(row => `${row.label} ${Math.round(row.share * 100)}%`).join(' · ');
