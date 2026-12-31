export const notesOf = f => [...(f?.topNotes || []), ...(f?.middleNotes || []), ...(f?.baseNotes || [])];
// Note taxonomy: one canonical key per note, so spelling variants and true
// synonyms count as the same note everywhere (notes explorer, similarity,
// layering, taste profile, filters). Only exact synonyms merge — near
// neighbours with a real difference (Orris vs Iris, White Musk vs Musk,
// Virginia Cedar vs Cedarwood) stay distinct. Display labels still come
// from the catalogue's own most common spelling.
// Muguet is lily of the valley under its French name (39 scents sat in a
// rival guide); whisky/liquorice/redcurrant/blond woods are spelling
// variants and Peru balsam is Balsam of Peru reordered — all exact
// synonyms, so they merge. Near neighbours (Spice/Spices, Wood/Woods,
// Sea/Marine notes) stay distinct: sources use them at different grains.
const NOTE_ALIASES = { ambrox: 'ambroxan', litchi: 'lychee', cedar: 'cedarwood',
  muguet: 'lily of the valley', whiskey: 'whisky', licorice: 'liquorice',
  redcurrant: 'red currant', 'peru balsam': 'balsam of peru',
  'blonde woods': 'blond woods', 'celery seeds': 'celery seed' };
export const noteKey = note => { const key = normalise(note); return NOTE_ALIASES[key] || key; };
export const hasNote = (f, note) => { const key = noteKey(note); return !!key && notesOf(f).some(n => noteKey(n) === key); };
export const normalise = s => String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’'`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function oneEditApart(a,b) {
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,edits=0;
  while(i<a.length&&j<b.length){
    if(a[i]===b[j]){i++;j++;continue;}
    if(++edits>1)return false;
    if(a.length>=b.length)i++;
    if(b.length>=a.length)j++;
  }
  return edits+(i<a.length||j<b.length?1:0)<=1;
}
// Word-prefix matching, not substring: typing "bergam" still finds
// bergamot, but "sage" no longer finds Sauvage, "oud" no longer finds
// cloud/loud and "tea" no longer finds steamy. One-edit typo tolerance
// stays for words of four letters or more. A letter+digit token also
// matches the joined text, so "no5" and "santal33" find "N°5"/"Santal 33"
// however the source spaced them.
export function matchesSearchWords(tokens,compact,words) {
  return words.every(word=>
    tokens.some(token=>token.startsWith(word)
      ||(word.length>=4&&token.length>=4&&!/\d/.test(word)&&oneEditApart(word,token)))
    ||(word.length>=3&&/\d/.test(word)&&/[a-z]/.test(word)&&compact.includes(word)));
}
export function matchesSearch(text,query) {
  const tokens=normalise(text).split(/\s+/).filter(Boolean);
  return matchesSearchWords(tokens,tokens.join(''),
    normalise(query).split(/\s+/).filter(Boolean));
}
// Estimated-field flags. 2,059 of 2,097 profiles carry estimated wearing
// guidance, but the flag list itself ships in the lazy details file, so
// first paint presented estimated ratings as fact. The slim index now
// carries the same flags as a bitmask (`est`); the full list stays in
// details. Order is the wire format — append, never reorder.
export const ESTIMATED_FIELDS = ['description','occasions','weather','seasons',
  'timeOfDay','vibes','longevity','sillage','intensity'];
export function estimatedFields(f) {
  if (Array.isArray(f?.estimated)) return f.estimated;
  if (!Number.isInteger(f?.est)) return [];
  return ESTIMATED_FIELDS.filter((_, i) => f.est & (1 << i));
}
export const isEstimated = (f, field) => estimatedFields(f).includes(field);
// Guidance vocabularies. The slim index ships seasons, occasions,
// weather, time of day and vibes as bitmasks over these lists (the
// arrays cost ~9.4k gz of first paint repeating the same 39 words);
// expandGuidance restores the arrays, in vocabulary order, at load.
// Order is the wire format — append, never reorder. Arrays pass
// through untouched, so a cached older index still loads.
export const GUIDANCE_VOCAB = {
  seasons: ['Spring', 'Summer', 'Autumn', 'Winter'],
  occasions: ['Casual', 'Work', 'University', 'Formal', 'Date', 'Date Night',
    'Evening', 'Night Out', 'Gym', 'Outdoor', 'Home'],
  weather: ['Cold', 'Cool', 'Mild', 'Warm', 'Hot', 'Dry', 'Humid', 'Rainy'],
  timeOfDay: ['Morning', 'Day', 'Evening', 'Night'],
  vibes: ['Fresh', 'Clean', 'Citrus', 'Woody', 'Spicy', 'Sweet', 'Elegant',
    'Professional', 'Sexy', 'Dark', 'Playful', 'Relaxed'],
};
export function expandGuidance(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  for (const [field, vocab] of Object.entries(GUIDANCE_VOCAB)) {
    if (Number.isInteger(entry[field])) {
      entry[field] = vocab.filter((_, i) => entry[field] & (1 << i));
    }
  }
  return entry;
}
// Oriental profiles display as Amber everywhere in the app, so counts
// and filters merge the two labels instead of showing two Amber rows.
export const familyLabel = value => (value === 'Oriental' ? 'Amber' : value);
export const occasionsOf = f => [...new Set((f?.occasions || []).map(o => o === 'Date' ? 'Date Night' : o))];
// A profile field the data does not carry renders as nothing — never the
// literal string "undefined" (esc() stringifies missing values). 800
// entries carry no concentration and 470 carry no subfamily.
const editionText = value => {
  const text = typeof value === 'string' ? value.trim() : '';
  // A placeholder in the source is missing data, not an edition:
  // one profile carries subfamily "Not supplied" and rendered it.
  return /^(not supplied|unknown|n\/?a|none|-)$/i.test(text) ? '' : text;
};
export const concentrationText = f => editionText(f?.concentration);
export const subfamilyText = f => familyLabel(editionText(f?.subfamily)) || '';
// "Concentration · subfamily" with whichever half the profile carries.
export const editionLine = f => [concentrationText(f), subfamilyText(f)].filter(Boolean).join(' · ');
// The generated bottle mark: the first letter of the brand (accents stripped),
// falling back to the fragrance name, then to S for Sillage. Computed at
// render time from fields every entry carries, so new catalogue entries get
// a mark automatically — no photo data is added by hand.
export function monogramFor(f) {
  const pick = value => { const m = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[A-Za-z]/); return m ? m[0].toUpperCase() : ''; };
  return pick(f?.brand) || pick(f?.name) || 'S';
}
// Credit line model from the manifest entry alone: nothing invented,
// only https addresses become links, no licence means legacy.
export function photoCreditModel(photo) {
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const https = value => (/^https:\/\/\S+$/.test(text(value)) ? text(value) : '');
  if (!photo?.path) {
    return { hasPhoto: false, note: text(photo?.note)
      || 'A verified photo is not available for this catalogue variant. The tile above is a designed monogram, not a stand-in bottle.' };
  }
  return {
    hasPhoto: true,
    credit: text(photo.credit),
    licence: text(photo.licence),
    licenceUrl: https(photo.licenceUrl),
    source: https(photo.source),
    legacy: !text(photo.licence),
  };
}
// Photo-less tile colours, derived from the profile itself: the family sets
// the base hue, the dominant note group pulls it part-way toward that
// group's hue, and a hash of the id adds a small fixed variation so a wall
// of tiles in one family does not read as identical blocks. Nothing is
// stored or assigned per fragrance, so entries the monthly refresh adds get
// a deliberate tile with no manual step. Tiles sit deep like the rest of
// the theme — a dark tint of the family hue with cream ink — so a wall of
// photo-less entries reads as one shelf, not pastel placeholders. Lightness
// is bounded so the ink keeps WCAG AA contrast (>= 4.5:1) on the tile
// background for every family/note combination; tile.test.mjs checks the
// whole catalogue.
const TILE_FAMILY_HUES = {
  Woody: 32, Chypre: 82, Aquatic: 196, Citrus: 50, Fresh: 138, Amber: 27,
  Oriental: 16, Gourmand: 24, Floral: 334, Fruity: 348, 'Fougère': 152,
  Leather: 21, Aromatic: 214, Musk: 268,
};
// Note groups as keyword stems matched against normalised note names, with
// the hue each group pulls toward. Generic scent vocabulary only — never a
// per-fragrance assignment.
const TILE_NOTE_GROUPS = [
  { hue: 50, stems: ['litsea', 'bergamot', 'lemon', 'lime', 'grapefruit', 'orange', 'mandarin', 'citrus', 'yuzu', 'neroli', 'petitgrain'] },
  { hue: 128, stems: ['peppermint', 'spearmint', 'blackcurrant leaf', 'violet leaf', 'clover', 'vetiver', 'green', 'fig leaf', 'tea', 'mint', 'basil', 'sage', 'galbanum', 'herbal', 'grass', 'fern', 'eucalyptus'] },
  { hue: 196, stems: ['sea fennel', 'driftwood', 'marine', 'sea salt', 'aquatic', 'salt', 'ozonic', 'calone'] },
  { hue: 334, stems: ['orange blossom', 'honeysuckle', 'sweet pea', 'tobacco flower', 'rose', 'jasmine', 'tuberose', 'lily', 'iris', 'violet', 'peony', 'magnolia', 'orchid', 'freesia', 'gardenia', 'ylang', 'blossom', 'floral'] },
  { hue: 258, stems: ['rosemary', 'clary sage', 'lavender', 'powder', 'musk', 'ambrette', 'cotton'] },
  { hue: 348, stems: ['rosehip', 'apple', 'pear', 'peach', 'plum', 'berry', 'currant', 'pineapple', 'mango', 'fig', 'cherry', 'raspberry', 'fruity'] },
  { hue: 32, stems: ['teak', 'rosewood', 'pepperwood', 'cedar', 'sandalwood', 'patchouli', 'oak', 'wood', 'birch', 'guaiac', 'cashmere'] },
  { hue: 16, stems: ['pepper', 'cardamom', 'cinnamon', 'clove', 'nutmeg', 'ginger', 'saffron', 'spice', 'anise', 'cumin', 'tobacco'] },
  { hue: 36, stems: ['cotton candy', 'gingerbread', 'lemon sorbet', 'vanilla', 'tonka', 'caramel', 'honey', 'chocolate', 'coffee', 'cacao', 'praline', 'amber', 'benzoin', 'labdanum', 'sweet'] },
  { hue: 21, stems: ['gunpowder', 'fireplace', 'leather', 'oud', 'smoke', 'incense', 'suede', 'birch tar', 'styrax'] },
];
const tileHash = (value) => {
  let hash = 0;
  for (const ch of String(value ?? '')) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return hash;
};
export function tileFor(f) {
  const familyHue = TILE_FAMILY_HUES[f?.family] ?? TILE_FAMILY_HUES.Woody;
  // Opening notes colour the first impression most, base notes least.
  const tiers = [[f?.topNotes, 3], [f?.middleNotes, 2], [f?.baseNotes, 1]];
  const scores = TILE_NOTE_GROUPS.map(() => 0);
  let headlineNote = '';
  for (const [notes, weight] of tiers) {
    if (!Array.isArray(notes)) continue;
    for (const note of notes) {
      if (!headlineNote && typeof note === 'string' && note.trim()) headlineNote = note.trim();
      const name = noteKey(note);
      // Longest stem wins, as in the accord taxonomy: Teak Wood is
      // wood, not tea; Rosemary is a herb, not a rose; Peppermint is
      // mint, not pepper. Counting every substring let one note pull
      // two hues at once (Fig Leaf toward fruit and green together).
      let bestIndex = -1, bestLength = 0;
      TILE_NOTE_GROUPS.forEach((group, index) => {
        for (const stem of group.stems) {
          if (name.includes(stem) && stem.length > bestLength) {
            bestIndex = index; bestLength = stem.length;
          }
        }
      });
      if (bestIndex >= 0) scores[bestIndex] += weight;
    }
  }
  const best = Math.max(...scores);
  let hue = familyHue;
  if (best > 0) {
    const groupHue = TILE_NOTE_GROUPS[scores.indexOf(best)].hue;
    // Move 35% of the shortest way around the colour wheel toward the
    // dominant note group, so family identity survives the pull.
    const delta = ((groupHue - familyHue + 540) % 360) - 180;
    // Cap the pull: a distant group (spice in an aromatic, say) nudges the
    // family hue rather than dragging it halfway round the wheel.
    hue = familyHue + Math.max(-80, Math.min(80, delta)) * 0.35;
  }
  const hash = tileHash(f?.id || `${f?.brand ?? ''} ${f?.name ?? ''}`);
  hue = Math.round((hue + (hash % 11) - 5 + 360) % 360);
  const muted = f?.family === 'Leather' || f?.family === 'Musk';
  const backgroundLightness = 13 + (hash % 4); // 13–16%
  const inkLightness = 86 + (hash % 4); // 86–89%
  return {
    background: `hsl(${hue} ${muted ? 20 : 30}% ${backgroundLightness}%)`,
    ink: `hsl(${hue} ${muted ? 24 : 34}% ${inkLightness}%)`,
    accent: `hsl(${hue} ${muted ? 36 : 48}% 62%)`,
    hue,
    family: typeof f?.family === 'string' && f.family.trim() ? familyLabel(f.family.trim()) : 'Woody',
    note: headlineNote,
  };
}
export function findProfile(catalogue=[], id) {
  if(typeof id!=='string'||!id) return undefined;
  return catalogue.find(f=>f.id===id||(Array.isArray(f.aliases)&&f.aliases.includes(id)));
}
// Computed similarity: the only "Similar to this" mechanism. There are no
// hand-written `similar` lists anywhere in the data — every entry, core or
// Scento, is scored the same way from the fields it actually carries.
//
// Scoring (deterministic; same input, same output):
//   - Note overlap first. Notes match case- and accent-insensitively and are
//     weighted by pyramid position: top 1, heart 2, base 3 — a shared base
//     note counts more than a shared top note. Flat profiles (order not
//     supplied) keep their notes in the heart tier, weight 2.
//   - The note score is 100 x the weighted Dice overlap of the two pyramids:
//     shared weight over the mean of both pyramids' total weight. 100 means
//     identical note pyramids before the secondary bonuses below, which
//     can push the ordering score past 100; it is never displayed.
//   - Secondary signals: same family +6, same subfamily +8 (case-insensitive),
//     +2 per shared vibe (max +6), and shared seasons weighted by how rare
//     that season is in the catalogue (max +3 — sharing winter says more
//     than sharing spring, which most of the catalogue suits). They order
//     note-equal matches; they never outweigh a real note overlap.
//   - Candidates come from an inverted index (note -> entries) built once per
//     catalogue, so a detail view scores only entries sharing at least one
//     note instead of scanning all 2,097.
// Results are the top `limit` entries by score (ties by id), each with the
// profile, its score, a short reason naming the shared notes, family and
// seasons, and the structured shared notes/seasons/vibes behind it.
const NOTE_WEIGHT={top:1,middle:2,base:3};
function noteWeights(f){
  const out=new Map();
  for(const [tier,key] of [['top','topNotes'],['middle','middleNotes'],['base','baseNotes']]){
    for(const note of f?.[key]||[]){
      const k=noteKey(note);
      if(!k) continue;
      const prev=out.get(k);
      if(!prev||NOTE_WEIGHT[tier]>prev.weight) out.set(k,{weight:NOTE_WEIGHT[tier],label:String(note)});
    }
  }
  return out;
}
function totalWeight(notes){let sum=0;for(const {weight} of notes.values())sum+=weight;return sum;}
let similarityCache=null;
function similarityIndex(catalogue){
  if(similarityCache&&similarityCache.catalogue===catalogue) return similarityCache;
  const prepared=catalogue.map(f=>({f,notes:noteWeights(f),familyKey:normalise(familyLabel(f.family)),subfamilyKey:normalise(familyLabel(f.subfamily)),vibes:new Set(f.vibes||[]),seasonKeys:new Set((f.seasons||[]).map(normalise).filter(Boolean))}));
  // Vibe/season bonuses as bitmasks, shared weight accumulated along
  // the index: per-candidate arrays over 800+ musk matches were the cost.
  const vibeBits=new Map(),seasonBits=new Map();
  const bitFor=(map,key)=>{if(!map.has(key)&&map.size<30)map.set(key,map.size);return map.has(key)?1<<map.get(key):0;};
  for(const p of prepared){
    p.sumW=totalWeight(p.notes);p.vibeMask=0;p.seasonMask=0;
    for(const v of p.vibes)p.vibeMask|=bitFor(vibeBits,v);
    for(const k of p.seasonKeys)p.seasonMask|=bitFor(seasonBits,k);
  }
  const byNote=new Map();
  prepared.forEach((p,i)=>{for(const [k,v] of p.notes){let s=byNote.get(k);if(!s){s=[];byNote.set(k,s);}s.push(i,v.weight);}});
  const seasonFreq=new Map();
  for(const f of catalogue) for(const season of new Set((f.seasons||[]).map(normalise).filter(Boolean))) seasonFreq.set(season,(seasonFreq.get(season)||0)+1);
  similarityCache={catalogue,prepared,byNote,seasonFreq,vibeBits,seasonBits,
    stamp:new Int32Array(prepared.length),shared:new Float64Array(prepared.length),generation:0};
  return similarityCache;
}
function joinList(items){
  if(items.length<=1) return items.join('');
  if(items.length===2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0,-1).join(', ')} and ${items[items.length-1]}`;
}
export function similarProfiles(f,catalogue=[],limit=6){
  if(!f||!Array.isArray(catalogue)||!catalogue.length) return [];
  const index=similarityIndex(catalogue);
  const {prepared,byNote,seasonFreq,vibeBits,seasonBits}=index;
  const targetNotes=noteWeights(f);
  const targetSum=totalWeight(targetNotes);
  if(!targetSum) return [];
  const targetFamily=normalise(familyLabel(f.family)),targetSubfamily=normalise(familyLabel(f.subfamily));
  const targetVibes=[...new Set(f.vibes||[])];
  const targetSeasons=new Map((f.seasons||[]).map(season=>[normalise(season),String(season)]).filter(([k])=>k));
  let targetVibeMask=0,targetSeasonMask=0;const seasonValues=[];
  for(const v of targetVibes) if(vibeBits.has(v)) targetVibeMask|=1<<vibeBits.get(v);
  for(const k of targetSeasons.keys()) if(seasonBits.has(k)){
    const at=seasonBits.get(k);targetSeasonMask|=1<<at;
    seasonValues[at]=2*(1-(seasonFreq.get(k)||0)/catalogue.length);
  }
  index.generation+=1;
  const touched=[];
  for(const [k,tv] of targetNotes){
    const hits=byNote.get(k)||[];
    for(let h=0;h<hits.length;h+=2){
      const i=hits[h];
      if(index.stamp[i]!==index.generation){index.stamp[i]=index.generation;index.shared[i]=0;touched.push(i);}
      index.shared[i]+=tv.weight+hits[h+1];
    }
  }
  const results=[];
  for(const i of touched){
    const c=prepared[i];
    if(c.f.id===f.id) continue;
    const shared=index.shared[i];
    if(!shared) continue;
    let score=100*shared/(targetSum+c.sumW);
    const familyMatch=!!targetFamily&&targetFamily===c.familyKey;
    const subfamilyMatch=familyMatch&&!!targetSubfamily&&targetSubfamily===c.subfamilyKey;
    if(familyMatch) score+=6;
    if(subfamilyMatch) score+=8;
    let vibeHits=targetVibeMask&c.vibeMask,vibeCount=0;
    while(vibeHits){vibeHits&=vibeHits-1;vibeCount+=1;}
    score+=Math.min(6,2*vibeCount);
    let seasonHits=targetSeasonMask&c.seasonMask,seasonBonus=0;
    while(seasonHits){const bit=seasonHits&-seasonHits;seasonBonus+=seasonValues[31-Math.clz32(bit)];seasonHits^=bit;}
    score+=Math.min(3,seasonBonus);
    results.push({profile:c.f,notes:c.notes,vibes:c.vibes,seasonKeys:c.seasonKeys,score,familyMatch,subfamilyMatch});
  }
  results.sort((a,b)=>b.score-a.score||(a.profile.id<b.profile.id?-1:a.profile.id>b.profile.id?1:0));
  // Reasons are built only for the results actually shown.
  return results.slice(0,Number.isFinite(limit)?Math.max(0,Math.trunc(limit)):6).map(r=>{
    const sharedNotes=[];
    for(const [k,tv] of targetNotes){const cv=r.notes.get(k);if(cv)sharedNotes.push({label:tv.label,weight:tv.weight+cv.weight});}
    sharedNotes.sort((a,b)=>b.weight-a.weight||(a.label<b.label?-1:a.label>b.label?1:0));
    const sharedVibes=targetVibes.filter(v=>r.vibes.has(v)).sort();
    const sharedSeasons=[...targetSeasons.keys()].filter(k=>r.seasonKeys.has(k)).map(k=>targetSeasons.get(k))
      .sort((a,b)=>(seasonFreq.get(normalise(a))||0)-(seasonFreq.get(normalise(b))||0)||(a<b?-1:a>b?1:0));
    const kinship=r.subfamilyMatch?`both ${String(familyLabel(f.subfamily)).toLowerCase()}`:r.familyMatch?`both ${String(familyLabel(f.family)).toLowerCase()}`:'';
    const seasonPhrase=sharedSeasons.length>=4?'both suit every season':sharedSeasons.length?`both suit ${joinList(sharedSeasons.slice(0,2).map(season=>season.toLowerCase()))}`:'';
    const reasons=[`Shares ${joinList(sharedNotes.slice(0,3).map(s=>s.label))}`,kinship,seasonPhrase,sharedVibes.length?`both ${joinList(sharedVibes.slice(0,2).map(v=>String(v).toLowerCase()))}`:''].filter(Boolean);
    return {profile:r.profile,score:r.score,reason:reasons.slice(0,3).join(' · '),reasons,sharedNotes:sharedNotes.map(s=>s.label),sharedSeasons,sharedVibes,familyMatch:r.familyMatch,subfamilyMatch:r.subfamilyMatch};
  });
}
// Computed layering: which scents to wear *with* this one, not instead of
// it. Layering is deliberately not similarity — a good pair shares an anchor
// and contrasts elsewhere, so the two blend instead of doubling each other:
//
//   - Anchor first. A shared base note scores most: the dry-down is
//     what lingers and holds the two together. A shared heart note is
//     a weaker link and the reason names it as one, never as a dry-down
//     anchor. No shared base or heart note, no suggestion (outside the
//     fallback below) — a pair with nothing in common falls apart.
//   - Contrast up top. The second scent must bring top notes the first
//     does not have at all (flat profiles, whose notes all sit in the
//     heart tier, bring heart notes instead), so the layer adds
//     something new. A candidate with nothing new to bring is excluded,
//     however strong its anchor.
//   - Fallback for rare pyramids. A few entries carry base and heart
//     notes no other entry shares, so no dry-down anchor exists for
//     them. Only when the anchor search finds nothing at all, a shared
//     opening note within the same family is the next-best link —
//     scored lower, and the reason says so plainly ("Shares Mandarin
//     up top") instead of claiming an anchor that is not there.
//   - Near-clones are demoted. The weighted note overlap (the same Dice
//     measure similarity uses) is a penalty past 0.55: layering an
//     almost identical scent adds nothing. An identical pyramid is
//     excluded by the bring rule alone.
//   - Small signals: a different family (+4) favours contrast of
//     character; shared vibes order near-equal pairs (+2 each, max +4).
//   - Owned bottles (+10) float up, ahead of unowned bottles up to ten
//     points stronger on paper. Layering is about what can actually be
//     worn, so a wearable pairing beats a theoretical one.
//
// Like similarity, there are no hand-written pairings anywhere — every
// entry is scored the same way from the fields it actually carries, so
// catalogue refreshes get layering suggestions automatically. Scores are
// deterministic; same input, same output. Candidates come from an
// inverted index on anchor notes, so a detail view scores only entries
// sharing an anchor instead of scanning all 2,097. Results carry the
// profile, its score, a reason naming the shared anchor and the new top
// notes, and whether the match is an owned bottle.
const LAYER_ANCHOR_BASE=12,LAYER_ANCHOR_MIDDLE=4,LAYER_BRING=6,LAYER_FAMILY=4,LAYER_VIBE=2,LAYER_OWNED=10,LAYER_DUPLICATE_AT=0.55;
function tierMapsOf(f){
  const tiers={};
  for(const [tier,key] of [['top','topNotes'],['middle','middleNotes'],['base','baseNotes']]){
    const m=new Map();
    for(const note of f?.[key]||[]){const k=noteKey(note);if(k&&!m.has(k))m.set(k,String(note));}
    tiers[tier]=m;
  }
  return tiers;
}
let layeringCache=null;
function layeringIndex(catalogue){
  if(layeringCache&&layeringCache.catalogue===catalogue) return layeringCache;
  const prepared=catalogue.map(f=>{
    const tiers=tierMapsOf(f);
    const notes=noteWeights(f);
    const bringSrc=tiers.top.size?tiers.top:tiers.middle;
    return {f,tiers,notes,anchorKeys:new Set([...tiers.base.keys(),...tiers.middle.keys()]),sumW:totalWeight(notes),familyKey:normalise(familyLabel(f.family)),brandKey:normalise(f.brand),nameKey:normalise(f.name),vibeSet:new Set(f.vibes||[]),vibeMask:0,flat:!!f.notesAreFlat,bringSrc,bringSize:bringSrc.size};
  });
  // Shared counts accumulate along the note index, as similarity does:
  // rescanning every candidate's tiers, bring notes and Dice overlap
  // made a full-catalogue pass take seconds and the timing gate flaky
  // under suite load. Each hit carries the candidate's deepest weight,
  // tier mask (top 1, heart 2, dry-down 4), bring and anchor flags.
  const byNote=new Map(),vibeBits=new Map();
  prepared.forEach((p,i)=>{
    for(const v of p.vibeSet){
      if(!vibeBits.has(v)&&vibeBits.size<30)vibeBits.set(v,vibeBits.size);
      if(vibeBits.has(v))p.vibeMask|=1<<vibeBits.get(v);
    }
    for(const [k,v] of p.notes){
      const mask=(p.tiers.top.has(k)?1:0)|(p.tiers.middle.has(k)?2:0)|(p.tiers.base.has(k)?4:0);
      let hits=byNote.get(k);if(!hits){hits=[];byNote.set(k,hits);}
      hits.push(i,v.weight,mask,p.bringSrc.has(k)?1:0,p.anchorKeys.has(k)?1:0);
    }
  });
  const n=prepared.length;
  layeringCache={catalogue,prepared,byNote,vibeBits,stamp:new Int32Array(n),generation:0,
    base:new Int32Array(n),middle:new Int32Array(n),top:new Int32Array(n),
    shared:new Int32Array(n),strong:new Int32Array(n),bringOverlap:new Int32Array(n),
    dice:new Float64Array(n)};
  return layeringCache;
}
// A flanker of the same scent (same house, one name a prefix of the
// other: Sauvage / Sauvage Elixir, Musk / Musk Al Haramain) is not a
// layering partner, and two such variants should not take two slots.
export function layeringProfiles(f,catalogue=[],{limit=6,ownedIds}={}){
  if(!f||!Array.isArray(catalogue)||!catalogue.length) return [];
  const owned=new Set(ownedIds||[]);
  const tTiers=tierMapsOf(f);
  const tNotes=noteWeights(f);
  const tSum=totalWeight(tNotes);
  if(!tSum) return [];
  const tAll=new Set([...tTiers.top.keys(),...tTiers.middle.keys(),...tTiers.base.keys()]);
  const index=layeringIndex(catalogue);
  const {prepared,byNote,vibeBits}=index;
  const targetFamilyKey=normalise(familyLabel(f.family));
  const targetBrandKey=normalise(f.brand),targetNameKey=normalise(f.name);
  const targetVibes=f.vibes||[];
  let targetVibeMask=0,vibeMasked=true;
  for(const v of new Set(targetVibes)){
    if(vibeBits.has(v))targetVibeMask|=1<<vibeBits.get(v);
    else if(vibeBits.size>=30)vibeMasked=false;
  }
  const flankerOfTarget=c=>targetBrandKey===c.brandKey&&!!targetNameKey&&!!c.nameKey
    &&(targetNameKey===c.nameKey||targetNameKey.startsWith(c.nameKey+' ')
      ||c.nameKey.startsWith(targetNameKey+' '));
  const vibeBonus=c=>{
    if(vibeMasked){
      let hits=targetVibeMask&c.vibeMask,n=0;
      while(hits){hits&=hits-1;n+=1;}
      return Math.min(4,LAYER_VIBE*n);
    }
    let n=0;for(const v of targetVibes)if(c.vibeSet.has(v))n+=1;
    return Math.min(4,LAYER_VIBE*n);
  };
  const sharedKeys=(targetTier,candidateTier)=>{
    const out=[];for(const k of targetTier.keys())if(candidateTier.has(k))out.push(k);return out;
  };
  // One pass over the target's notes accumulates every count scoring
  // needs per candidate; shared keys are rebuilt for picked results.
  index.generation+=1;
  const touched=[];
  for(const [k,tv] of tNotes){
    const tMask=(tTiers.top.has(k)?1:0)|(tTiers.middle.has(k)?2:0)|(tTiers.base.has(k)?4:0);
    const hits=byNote.get(k)||[];
    for(let h=0;h<hits.length;h+=5){
      const i=hits[h];
      if(index.stamp[i]!==index.generation){
        index.stamp[i]=index.generation;touched.push(i);
        index.base[i]=index.middle[i]=index.top[i]=index.shared[i]
          =index.strong[i]=index.bringOverlap[i]=0;index.dice[i]=0;
      }
      const mask=hits[h+2];
      if(tMask&4&&mask&4)index.base[i]+=1;
      if(tMask&2&&mask&2)index.middle[i]+=1;
      if(tMask&1&&mask&1)index.top[i]+=1;
      index.shared[i]+=1;
      if(f.notesAreFlat?hits[h+4]:(tMask&6))index.strong[i]+=1;
      if(hits[h+3])index.bringOverlap[i]+=1;
      index.dice[i]+=tv.weight+hits[h+1];
    }
  }
  const dupPenalty=(c,i)=>{
    const total=tSum+c.sumW,dice=total?index.dice[i]/total:0;
    return dice>LAYER_DUPLICATE_AT?(dice-LAYER_DUPLICATE_AT)*100:0;
  };
  const results=[];
  for(const i of touched){
    const c=prepared[i];
    if(c.f.id===f.id) continue;
    const sharedBase=index.base[i],sharedMiddle=index.middle[i];
    // A flat profile gives no position, so a shared note with one is
    // a link, never a heart or dry-down anchor, wherever it is stored
    // in either pyramid: a flat Vanilla links to a dry-down Vanilla
    // exactly as to a heart Vanilla. Tier-bound matching missed most
    // of those pairs while the reason wording claimed otherwise.
    const flatLink=!!f.notesAreFlat||c.flat;
    const sharedFlat=flatLink?index.shared[i]:0;
    const flatStrong=flatLink&&index.strong[i];
    if(!sharedBase&&!sharedMiddle&&!sharedFlat) continue;
    const bring=c.bringSize-index.bringOverlap[i];
    if(!bring||flankerOfTarget(c)) continue;
    let score=(flatLink?LAYER_ANCHOR_MIDDLE*Math.min(sharedFlat,2)-(flatStrong?0:2)
      :LAYER_ANCHOR_BASE*Math.min(sharedBase,3)+LAYER_ANCHOR_MIDDLE*Math.min(sharedMiddle,2))
      +LAYER_BRING*Math.min(bring,3);
    if(f.family&&c.f.family&&targetFamilyKey!==c.familyKey) score+=LAYER_FAMILY;
    score+=vibeBonus(c)-dupPenalty(c,i)+(owned.has(c.f.id)?LAYER_OWNED:0);
    results.push({c,score,owned:owned.has(c.f.id),
      anchorKind:flatLink?'flat':sharedBase?'base':'heart',
      anchorTier:sharedBase?'base':'middle'});
  }
  if(!results.length){
    // Fallback, only when no dry-down anchor exists: a shared opening
    // note within the same family, named as an opening link.
    for(const i of touched){
      const c=prepared[i],sharedTop=index.top[i];
      if(c.f.id===f.id||!sharedTop) continue;
      if(!f.family||!c.f.family||targetFamilyKey!==c.familyKey) continue;
      const bring=c.bringSize-index.bringOverlap[i];
      if(!bring||flankerOfTarget(c)) continue;
      let score=6*Math.min(sharedTop,2)+LAYER_BRING*Math.min(bring,3);
      score+=vibeBonus(c)-dupPenalty(c,i)+(owned.has(c.f.id)?LAYER_OWNED:0);
      results.push({c,score,owned:owned.has(c.f.id),anchorTier:'top',
        anchorKind:(f.notesAreFlat||c.flat)?'flat':undefined});
    }
  }
  results.sort((a,b)=>b.score-a.score||(a.c.f.id<b.c.f.id?-1:a.c.f.id>b.c.f.id?1:0));
  const picked=[];
  for(const r of results){
    if(picked.length>=(Number.isFinite(limit)?Math.max(0,Math.trunc(limit)):6)) break;
    if(picked.some(p=>p.c.brandKey===r.c.brandKey&&!!p.c.nameKey&&!!r.c.nameKey
      &&(p.c.nameKey===r.c.nameKey||p.c.nameKey.startsWith(r.c.nameKey+' ')
        ||r.c.nameKey.startsWith(p.c.nameKey+' ')))) continue;
    picked.push(r);
  }
  return picked.map(r=>{
    const bring=[...r.c.bringSrc.keys()].filter(k=>!tAll.has(k));
    const brings=joinList(bring.slice(0,3).map(k=>r.c.bringSrc.get(k)));
    // Name the link that actually exists: only a shared dry-down note
    // is an anchor; a heart-only link says so instead of borrowing
    // the anchor wording.
    const anchorKeys=r.anchorKind==='flat'?sharedKeys(tAll,r.c.notes)
      :sharedKeys(tTiers[r.anchorTier],r.c.tiers[r.anchorTier]);
    const anchorLabels=anchorKeys.map(k=>(tTiers.base.get(k)||tTiers.middle.get(k)||tTiers.top.get(k)));
    const reason=r.anchorKind==='base'
      ?`Anchored on ${joinList(anchorLabels.slice(0,2))} in the dry-down · brings ${brings}`
      :r.anchorKind==='heart'
        ?`Linked by ${joinList(anchorLabels.slice(0,2))} in the heart (no shared dry-down note) · brings ${brings}`
        :r.anchorKind==='flat'
          ?`Linked by ${joinList(anchorLabels.slice(0,2))} (position not given in one profile) · brings ${brings}`
          :`Shares ${joinList(anchorKeys.slice(0,2).map(k=>tTiers.top.get(k)))} up top · brings ${brings}`;
    return {profile:r.c.f,score:r.score,reason,owned:r.owned,anchorKind:r.anchorKind||'top'};
  });
}
export function applyWearingGuidance(data, guidance={}) {
  return data.map(f=>guidance[f.id]?{...f,...guidance[f.id],estimated:[...new Set([...(f.estimated||[]),'weather','occasions','sillage','intensity','seasons'])]}:f);
}
// Every catalogue family belongs to exactly one category. Aromatic,
// Fruity and Musk once belonged to none, so 372 of 2,097 scents were
// unreachable from the category row and only appeared under "All".
export const categories = {
  all: () => true,
  fresh: f => ['Fresh','Citrus','Aquatic','Aromatic','Fougère'].includes(f.family),
  woody: f => ['Woody','Chypre','Leather'].includes(f.family),
  amber: f => ['Amber','Oriental','Gourmand','Musk'].includes(f.family),
  floral: f => ['Floral','Fruity'].includes(f.family)
};
export function filterFragrances(data, {query='', notes=[], weather='', occasion='', category='all', saved=[]}={}) {
  return data.filter(f => {
    const text = [f.name, f.brand, f.concentration, f.family, f.subfamily, f.year,
      ...(f.seasons || []), ...occasionsOf(f), ...(f.weather || []), ...(f.timeOfDay || []),
      ...notesOf(f)].join(' ');
    return matchesSearch(text,query)
      && (!notes.length || notes.some(n => hasNote(f,n)))
      && (!weather || (f.weather || []).includes(weather))
      && (!occasion || occasionsOf(f).includes(occasion))
      && (category==='saved' ? saved.some(sid=>sid===f.id||(Array.isArray(f.aliases)&&f.aliases.includes(sid))) : (categories[category] || categories.all)(f));
  });
}
export function seasonFor(dayKey='') {
  const month=Number(String(dayKey).slice(5,7));
  if(!Number.isInteger(month)||month<1||month>12) return '';
  return month>=3&&month<=5?'Spring':month>=6&&month<=8?'Summer':month>=9&&month<=11?'Autumn':'Winter';
}
export function timeOfDayFor(date=new Date()) {
  const h=date.getHours();
  return h>=5&&h<12?'Morning':h>=12&&h<17?'Day':h>=17&&h<22?'Evening':'Night';
}
export function rankFragrances(data, {weather='Cool', occasion='Work', note='', weatherTags=[], temperature=null, dayKey='', timeOfDay='', personal={}}={}) {
  const quiet = ['Work','University','Gym'].includes(occasion);
  const hot = weather==='Hot' || (Number.isFinite(temperature)&&temperature>=25);
  const dailyOrder=id=>{let hash=0;for(const c of dayKey+id)hash=(hash*31+c.charCodeAt(0))>>>0;return hash;};
  const season=seasonFor(dayKey);
  return data.map(f => {
    let score = 0;
    const reasons = [];
    const weatherMatch = (f.weather || []).includes(weather);
    const occasionMatch = occasionsOf(f).includes(occasion);
    const noteMatch = note && hasNote(f,note);
    const conditionMatch=weatherTags.find(tag=>tag!==weather&&(f.weather || []).includes(tag));
    if(weatherMatch) { score += 4; reasons.push(`Suited to ${weather.toLowerCase()} weather`); }
    if(occasionMatch) { score += 6; reasons.push(`Suited to ${occasion.toLowerCase()}`); }
    else score-=3;
    if(noteMatch) { score += 3; reasons.push(`${note} in the note profile`); }
    if(conditionMatch) {score+=1;reasons.push(`Also suits ${conditionMatch.toLowerCase()} conditions`);}
    if(season&&Array.isArray(f.seasons)&&f.seasons.includes(season)) { score += 2; reasons.push(`Suits ${season.toLowerCase()}`); }
    if(timeOfDay&&Array.isArray(f.timeOfDay)&&f.timeOfDay.includes(timeOfDay)) { score += 2; reasons.push(`Suits the ${timeOfDay.toLowerCase()}`); }
    const strong=['Strong','Very Strong'].includes(f.sillage);
    let caution='';
    if(quiet) {
      if(['Light','Moderate'].includes(f.sillage)) {score += 2; reasons.push('A softer trail for shared spaces');}
      else if(strong) {score -= f.sillage==='Very Strong' ? 8 : 4;caution='Apply lightly in shared spaces.';}
      if(occasion==='Gym' && f.intensity==='Light') {score += 2;}
      if(occasion==='Gym'&&strong){score-=6;caution='Too strong for a typical gym setting; a lighter option is preferable.';}
    }
    if(hot&&strong){score-=f.sillage==='Very Strong'?10:6;caution='A rich, strong trail may feel heavy in this heat.';}
    const preference=personal[f.id],personalReasons=[];
    if(preference){
      // Personal signals only order bottles that already suit the day:
      // weather, occasion and strength decide suitability first, so a
      // compliment magnet can never rescue a scent that does not fit.
      const suitable=!caution&&weatherMatch&&occasionMatch;
      if(preference.wornToday){score-=3;personalReasons.push('Already worn today · giving another bottle a turn');}
      else if(suitable){
        if(preference.wearsWithComplimentData>=2&&preference.complimentPerWear>0){
          score+=Math.min(1.5,preference.complimentPerWear*.75);
          const rate=Number(preference.complimentPerWear.toFixed(1));
          personalReasons.push(`Draws compliments · ${rate} per wear you recorded`);
        }
        if(preference.occasionWears>=2){
          score+=.75;
          personalReasons.push(preference.occasionCompliments>0
            ?`Complimented when you wore it for ${occasion.toLowerCase()}`
            :`You have reached for it for ${occasion.toLowerCase()} ${preference.occasionWears} times`);
        }
        if(preference.daysSince===null){score+=.75;personalReasons.push('Not worn yet');}
        else if(preference.daysSince>=45){score+=1.75;personalReasons.push(`Not worn for ${preference.daysSince} days · due a turn`);}
        else if(preference.daysSince>=14){score+=1.25;personalReasons.push(`Not worn for ${preference.daysSince} days`);}
        else if(preference.daysSince>=7){score+=.5;}
      }
      if(suitable&&preference.rating){score+=(preference.rating-3)*.75;personalReasons.push(`Your rating: ${preference.rating} / 5`);}
      // Rotation rest applies even to a cautioned bottle: it only ever
      // demotes, so it cannot promote anything unsuitable.
      if(!preference.wornToday&&preference.wearsLast7>=3){
        score-=1.5;
        personalReasons.push(`Worn ${preference.wearsLast7} times this week · resting it keeps the rotation fresh`);
      }
    }
    if(!reasons.length) reasons.push('An alternative to explore beyond this setting');
    const label = caution ? 'Use with care' : weatherMatch && occasionMatch && (!note || noteMatch) ? 'Strong match' : (weatherMatch && occasionMatch ? 'Good match' : 'Alternative');
    return {f, score, reasons:reasons.slice(0,3), personalReasons:personalReasons.slice(0,3), caution, label, weatherMatch, occasionMatch, noteMatch:!!noteMatch};
  // Plans first, then safety, then the match label, then weather, then
  // score: stacking season/time/note points must never lift an unsuited
  // or cautioned scent — or a "Good match" missing the chosen note —
  // above a suited "Strong match". Score orders within a tier.
  }).sort((a,b) => (b.occasionMatch-a.occasionMatch)
    || (!!a.caution-!!b.caution)
    || ({'Strong match':0,'Good match':1,Alternative:2,'Use with care':3}[a.label]
      -{'Strong match':0,'Good match':1,Alternative:2,'Use with care':3}[b.label])
    || (b.weatherMatch-a.weatherMatch)
    || b.score - a.score
    || (dayKey?dailyOrder(a.f.id)-dailyOrder(b.f.id):0)
    || a.f.name.localeCompare(b.f.name));
}
