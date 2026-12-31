// Computed accord bars: one accord per note, pyramid-depth weights.
import { noteKey } from './engine.mjs';

const ACCORDS = [
  ['citrus', 'Citrus', ['bergamot', 'lemon', 'lime', 'grapefruit', 'orange', 'mandarin',
    'citrus', 'yuzu', 'petitgrain', 'clementine', 'tangerine', 'pomelo', 'citron', 'kumquat', 'cedrat', 'verbena', 'mandora', 'kalamansi']],
  ['green', 'Fresh & green', ['green', 'fig leaf', 'tea', 'mint', 'basil', 'galbanum', 'angelica',
    'herbal', 'grass', 'fern', 'fresh', 'violet leaf', 'tomato leaf', 'cucumber', 'bamboo',
    'aloe', 'ivy', 'sage', 'eucalyptus', 'hay', 'mate', 'shiso', 'olive',
    'blackcurrant leaf', 'santolina', 'cactus', 'gentian', 'celery', 'vegetal',
    'almdudler', 'cannabis']],
  ['floral', 'Floral', ['orange blossom', 'rose', 'jasmine', 'tuberose', 'lily', 'iris',
    'violet', 'peony', 'magnolia', 'orchid', 'freesia', 'gardenia', 'ylang', 'blossom',
    'floral', 'neroli', 'narcissus', 'hyacinth', 'mimosa', 'osmanthus', 'heliotrope',
    'carnation', 'geranium', 'lotus', 'frangipani', 'champaca', 'tiare', 'muguet',
    'orris', 'lilac', 'daffodil', 'cyclamen', 'flower', 'hedione', 'marigold', 'tagetes',
    'hibiscus', 'immortelle', 'poppy', 'tulip', 'wisteria', 'hawthorn', 'broom',
    'chamomile', 'petalia', 'mahonial', 'water lily', 'linden', 'amaryllis',
    'mignonette', 'boronia', 'campanula', 'bluebell', 'mahonia', 'rangoon creeper',
    'monoi', 'heliotropin', 'geraniol', 'rosyfolia', 'daisy', 'hydrangea',
    'stephanotis', 'crocus', 'tiger liana', 'indole']],
  ['fruity', 'Fruity', ['apple', 'pear', 'peach', 'plum', 'berry', 'currant', 'pineapple',
    'mango', 'fig', 'cherry', 'raspberry', 'fruity', 'apricot', 'melon', 'strawberry',
    'grape', 'lychee', 'passion fruit', 'fruit', 'blackcurrant', 'quince', 'rhubarb',
    'pomegranate', 'davana', 'berries', 'dates', 'guava', 'nectarine', 'carambola',
    'papaya', 'banana', 'persimmon', 'black elder', 'palm date']],
  ['woody', 'Woody', ['cedar', 'sandalwood', 'patchouli', 'oak', 'wood', 'birch',
    'guaiac', 'cashmere', 'vetiver', 'teak', 'ebony', 'pine', 'fir', 'cypress',
    'moss', 'earth', 'soil', 'cypriol', 'papyrus', 'rosewood', 'palo santo', 'amyris',
    'mahogany', 'lichen', 'beech', 'hinoki', 'calophyllum', 'mushroom',
    'truffle', 'carrot']],
  ['spicy', 'Spicy', ['pepper', 'cardamom', 'cinnamon', 'clove', 'nutmeg', 'ginger',
    'saffron', 'spice', 'spicy', 'anise', 'cumin', 'coriander', 'turmeric', 'chilli', 'chili',
    'paprika', 'caraway', 'fennel', 'liquorice', 'licorice', 'pimento', 'curry', 'schinus',
    'fenugreek', 'safraleine', 'timur']],
  ['sweet', 'Sweet & gourmand', ['vanilla', 'tonka', 'caramel', 'honey', 'chocolate',
    'coffee', 'cacao', 'praline', 'sugar', 'sweet', 'almond', 'hazelnut', 'pistachio',
    'marshmallow', 'biscuit', 'cake', 'milk', 'cream', 'coconut', 'rum', 'whisky',
    'whiskey', 'cognac', 'wine', 'champagne', 'cola', 'chestnut', 'toffee', 'fudge', 'coumarin',
    'cocoa', 'amaretto', 'chantilly', 'popcorn', 'gourmand', 'maple', 'panna cotta',
    'creme brulee', 'speculoos', 'meringue', 'bubble gum', 'beeswax', 'ultravanil',
    'kulfi', 'macadamia', 'vodka', 'brandy', 'liqueur', 'liquor', 'candy',
    'pastry', 'turkish delight', 'pumpkin', 'sesame', 'walnut', 'basmati rice',
    'coco de mer', 'griotte syrup']],
  ['amber', 'Amber & resinous', ['amber', 'benzoin', 'labdanum', 'resin', 'balsam',
    'myrrh', 'opoponax', 'elemi', 'copal', 'olibanum', 'peru', 'tolu', 'mastic',
    'copaiba', 'cistus']],
  ['musky', 'Musky & powdery', ['musk', 'powder', 'ambrette', 'cotton', 'ambroxan',
    'aldehyde', 'aldehydic', 'cashmeran', 'skin', 'ambergris', 'iso e', 'ambrofix',
    'cetalox', 'lactones', 'ambrettolide', 'muscone', 'sylkolide', 'linen',
    'ambrocenide', 'orcanox', 'lorenox', 'transluzone', 'muscenone',
    'thibetone', 'infinium', 'solar salicylate', 'solar notes', 'soap', 'white fur', 'costus']],
  ['smoky', 'Leather & smoky', ['birch tar', 'leather', 'oud', 'smoke', 'incense',
    'suede', 'styrax', 'smoky', 'tobacco', 'ash', 'cade', 'castoreum', 'animalic', 'civet',
    'frankincense', 'burnt', 'charcoal', 'coal', 'black ink', 'embers']],
  ['aquatic', 'Aquatic & marine', ['marine', 'sea', 'aquatic', 'salt', 'ozonic',
    'calone', 'water', 'mineral', 'algae', 'seaweed', 'driftwood', 'sand', 'caviar',
    'calypsone', 'metallic', 'flint']],
  ['aromatic', 'Aromatic & herbal', ['aromatic', 'lavender', 'lavandin', 'rosemary', 'thyme', 'artemisia',
    'wormwood', 'juniper', 'camphor', 'menthol', 'fougere', 'clary', 'tarragon',
    'marjoram', 'bay', 'absinthe', 'oregano', 'myrtle', 'juniper berries', 'laurel', 'buchu',
    'dill', 'lovage', 'hyssop', 'palmarosa', 'bouquet garni', 'black hemlock', 'flouve']],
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

// Exact notes whose name contains a misleading stem (honeysuckle is
// not honey, clover is not clove), pinned before the stem scan.
const NOTE_ACCORD_OVERRIDES = {
  honeysuckle: 'floral', 'sweet pea': 'floral', pittosporum: 'floral',
  'tobacco flower': 'floral', 'raspberry blossom': 'floral',
  'amber lily': 'floral', 'ginger lily': 'floral',
  'aquatic flowers': 'floral', 'water fruits and flowers': 'floral',
  clover: 'green', litsea: 'citrus',
  'cotton candy': 'sweet', gunpowder: 'smoky', 'fireplace accord': 'smoky',
  'green apple': 'fruity', 'green pear': 'fruity',
  'olive wood': 'woody', pepperwood: 'woody', 'rhubarb wood': 'woody',
  'lemon wood': 'woody', 'sea fennel': 'aquatic', 'woody musk': 'musky',
  gingerbread: 'sweet', rosehip: 'fruity', 'lemon sorbet': 'sweet',
};

const noteAccordCache = new Map();
export function accordForNote(note) {
  const name = noteKey(note);
  if (!name) return null;
  if (NOTE_ACCORD_OVERRIDES[name]) return NOTE_ACCORD_OVERRIDES[name];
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

// A subfamily is a noun phrase, so its head word carries the accord:
// "Marine woody" is woody, "Vanilla Amber" is amber, "Fresh Spicy" is
// spicy. Scanning the whole phrase for the longest stem instead filed
// each of those under whichever word happened to be longest. Single
// family names map as families do, so an Oriental subfamily (181
// profiles) weighs as amber exactly as an Amber subfamily already did,
// instead of weighing nothing.
const SUBFAMILY_ACCORD = Object.fromEntries(
  Object.entries(FAMILY_ACCORD).map(([name, accord]) => [noteKey(name), accord]));
export function accordForSubfamily(subfamily) {
  const tokens = noteKey(subfamily).split(' ').filter(Boolean);
  for (let start = tokens.length - 1; start >= 0; start--) {
    const phrase = tokens.slice(start).join(' ');
    const accord = SUBFAMILY_ACCORD[phrase] || accordForNote(phrase);
    if (accord) return accord;
  }
  return null;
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
  add(accordForSubfamily(profile.subfamily), 2);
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
  // The fingerprint reads the same guarded shapes computeBars does: a
  // profile carrying a bare string where a list belongs (a hand-edited
  // backup, a partial import) must not crash the bars it feeds.
  const list = value => (Array.isArray(value) ? value : []);
  const key = [profile.family, profile.subfamily, list(profile.vibes).join(','),
    ...TIERS.map(field => list(profile[field]).join(','))].join('\n');
  let hit = barsCache.get(profile);
  if (!hit || hit.key !== key) {
    hit = { key, rows: computeBars(profile) };
    barsCache.set(profile, hit);
  }
  const count = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 6;
  return hit.rows.slice(0, count).map(row => ({ ...row, notes: [...row.notes] }));
}

// A main accord must be backed by at least one listed note. Family and
// vibe weight alone once promoted 100 profiles to a "main accord" with
// no supporting note at all, which the accord filter then presented as
// a match. The bars still show that family signal, labelled computed.
export const mainAccords = profile => accordBars(profile, { limit: accordIds.length })
  .filter(row => row.share >= mainAccordShare && row.notes.length > 0);
export const accordSummary = (profile, { limit = 3 } = {}) => accordBars(profile, { limit })
  .map(row => `${row.label} ${Math.round(row.share * 100)}%`).join(' · ');

// Drawn motifs, one per accord family (citrus slice, leaf, flower,
// wood rings): a line symbol for the computed family, never a picture
// of the ingredient, and nothing licensed or copied. Shared by the app
// chips/bands and the static guide heroes so both speak one language.
export const accordMotifs = {citrus:'<circle cx="12" cy="12" r="8"/><path d="M12 4v16M5 8l14 8M19 8L5 16"/>',green:'<path d="M5 19C5 10 11 4 20 4c0 9-6 15-15 15Zm0 0c3-6 7-10 12-12"/>',floral:'<circle cx="12" cy="12" r="2.4"/><path d="M12 2.5c1.8 2 1.8 5 0 7-1.8-2-1.8-5 0-7Zm9 6.5c-2.6.7-5.4-.2-7-2.5 2.4-1.2 5.2-.3 7 2.5Zm-3.4 9.4c-2.4-1.2-3.8-3.8-3.6-6.4 2.6.4 4.2 2.8 3.6 6.4Zm-11.2 0c-.6-3.6 1-6 3.6-6.4.2 2.6-1.2 5.2-3.6 6.4ZM3 9c1.8-2.8 4.6-3.7 7-2.5C8.4 8.8 5.6 9.7 3 9Z"/>',fruity:'<circle cx="9" cy="15" r="5"/><circle cx="16" cy="16" r="4"/><path d="M11 11c1-4 4-6 8-7"/>',woody:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',spicy:'<path d="M12 3c1 4-4 6-4 11a5 5 0 0 0 9 0c0-2-1-4-2-5 0 2-1 3-2 3 1-3 0-6-1-9Z"/>',sweet:'<path d="M12 3c3 4 6 8 6 11a6 6 0 0 1-12 0c0-3 3-7 6-11Z"/><path d="M9.5 14.5a2.8 2.8 0 0 0 2 3"/>',amber:'<path d="M7 4h10l4 6-9 10L3 10Z"/><path d="M3 10h18M9 10l3 10 3-10M9 10l3-6 3 6"/>',musky:'<path d="M7 18a4 4 0 0 1-1-8 6 6 0 0 1 12-2 4 4 0 0 1-1 10Z"/>',smoky:'<path d="M7 21c-2-3 2-4 0-7-2-3 1-5 0-9M13 21c-2-3 2-4 0-7-2-3 1-5 0-9M19 21c-2-3 2-4 0-7"/>',aquatic:'<path d="M2 9c3-3 7-3 10 0s7 3 10 0M2 15c3-3 7-3 10 0s7 3 10 0"/>',aromatic:'<path d="M12 21v-8M12 13c0-4-3-6-7-6 0 4 3 6 7 6Zm0-3c0-4 3-6 7-6 0 4-3 6-7 6Z"/>',none:'<circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>'};
// One colour per accord family, shared by the app chips/bars (mirrored
// in notes.css, pinned by test) and the static guide heroes.
export const accordColours = {
  citrus: '#e8c95a', green: '#7fb069', floral: '#d98cb3', fruity: '#e08a5a',
  woody: '#a97c50', spicy: '#c65d3b', sweet: '#d9a05b', amber: '#c98a2d',
  musky: '#b8b2c9', smoky: '#8a7f72', aquatic: '#5aa7c7', aromatic: '#8fae94',
};
export const accordMotifSvg = (accord, cls = 'note-motif') =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${accordMotifs[accord] || accordMotifs.none}</svg>`;
