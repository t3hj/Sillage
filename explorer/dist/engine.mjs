const noteList=v=>Array.isArray(v)?v:[];
export const notesOf=f=>[...noteList(f?.topNotes),...noteList(f?.middleNotes),...noteList(f?.baseNotes)];
// One canonical key per note; only exact synonyms merge.
const NOTE_ALIASES = { ambrox: 'ambroxan', litchi: 'lychee', cedar: 'cedarwood',
  muguet: 'lily of the valley', whiskey: 'whisky', licorice: 'liquorice',
  redcurrant: 'red currant', 'peru balsam': 'balsam of peru',
  'blonde woods': 'blond woods', 'celery seeds': 'celery seed',
  'balsam fir': 'fir balsam', cacao: 'cocoa', 'pine needles': 'pine needle',
  'ambrette seeds': 'ambrette', 'juniper berry': 'juniper',
  animalic: 'animalic notes', 'tobacco flower': 'tobacco blossom' };
export const noteKey = note => { const key = normalise(note); return NOTE_ALIASES[key] || key; };
// Every spelling of one note, canonical first, searchable both ways.
export const noteSpellings = note => { const key = noteKey(note);
  return [key, ...Object.keys(NOTE_ALIASES).filter(a => NOTE_ALIASES[a] === key)]; };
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
// Word-prefix, not substring ("sage" never Sauvage); one-edit
// tolerance at 4+ letters; letter+digit matches joined ("no5").
export function matchesSearchWords(tokens,compact,words) {
  // Per word, not per token: this runs over every profile per keystroke.
  return words.every(word=>{
    const digit=/\d/.test(word),len=word.length;
    return tokens.some(token=>token===word
      ||(len>=2&&!digit&&token.startsWith(word))
      ||(len>=4&&!digit&&token.length>=4&&Math.abs(token.length-len)<=1&&oneEditApart(word,token)))
      ||(len>=3&&digit&&/[a-z]/.test(word)&&compact.includes(word));
  });
}
// Shelf shorthand: house initials ("dg"), "and" for &, name
// initials + number ("br540"), joined name, number words.
const NUMBER_WORDS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
export function searchAliasText(brand, name) {
  const words = v => normalise(v).split(' ').filter(Boolean);
  const b = words(brand), n = words(name), a = new Set();
  if (b.length > 1) a.add(b.map(w => w[0]).join(''));
  if (`${brand} ${name}`.includes('&')) a.add('and');
  const letters = n.filter(w => /[a-z]/.test(w)).map(w => w[0]).join('');
  const digits = n.filter(w => /^\d+$/.test(w)).join('');
  // Initials prefixes too: ADG is Acqua di Gio Profumo as well as
  // Acqua di Gio, CDNIM starts as CDN.
  for (let k = 3; k <= letters.length; k++)
    a.add(letters.slice(0, k) + (k === letters.length ? digits : ''));
  if (letters.length + digits.length > 2) a.add(letters + digits);
  if (n.length > 1) a.add(n.join(''));
  for (const w of n) {
    const i = NUMBER_WORDS.indexOf(w);
    if (i > 0) a.add(String(i));
    else if (/^\d+$/.test(w) && NUMBER_WORDS[+w]) a.add(NUMBER_WORDS[+w]);
  }
  return [...a].join(' ');
}
// Spelled-out initials join ("d g" is dg, "n 5" is N°5); a lone
// letter before a word stays ("l homme").
export function queryWords(query) {
  const words = normalise(query).split(' ').filter(Boolean), out = [];
  for (let i = 0; i < words.length;) {
    if (/^[a-z]$/.test(words[i])) {
      let j = i;
      while (/^[a-z]$/.test(words[j] || '')) j++;
      if (j - i > 1) { out.push(words.slice(i, j).join('')); i = j; continue; }
      if (/^\d+$/.test(words[j] || '')) { out.push(words[i] + words[j]); i = j + 1; continue; }
    }
    out.push(words[i++]);
  }
  return out;
}
export function matchesSearch(text,query) {
  const tokens=normalise(text).split(/\s+/).filter(Boolean);
  return matchesSearchWords(tokens,tokens.join(''),
    queryWords(query));
}
// Estimated flags ride as a bitmask (`est`). Order is wire format.
export const ESTIMATED_FIELDS = ['description','occasions','weather','seasons',
  'timeOfDay','vibes','longevity','sillage','intensity'];
export function estimatedFields(f) {
  if (Array.isArray(f?.estimated)) {
    return ESTIMATED_FIELDS.filter(field => f.estimated.includes(field));
  }
  // A negative or oversized mask is corrupt data, not every field:
  // -1 once labelled all nine fields estimated.
  if (!Number.isInteger(f?.est) || f.est < 0 || f.est >= (1 << ESTIMATED_FIELDS.length)) return [];
  return ESTIMATED_FIELDS.filter((_, i) => f.est & (1 << i));
}
export const isEstimated = (f, field) => estimatedFields(f).includes(field);
// Guidance vocabularies ship as bitmasks. Order is wire format.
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
    if (Number.isInteger(entry[field]) && entry[field] >= 0
      && entry[field] < (1 << vocab.length)) {
      entry[field] = vocab.filter((_, i) => entry[field] & (1 << i));
    } else if (Number.isInteger(entry[field])) entry[field] = [];
  }
  return entry;
}
// Oriental displays as Amber, so counts/filters merge the labels.
export const familyLabel = value => (value === 'Oriental' ? 'Amber' : value);
// Occasions may still be a bitmask; .map on it crashed search.
export const occasionsOf = f => [...new Set((Array.isArray(f?.occasions) ? f.occasions : [])
  .map(o => o === 'Date' ? 'Date Night' : o))];
// A missing field renders as nothing, never "undefined".
const editionText = value => {
  const text = typeof value === 'string' ? value.trim() : '';
  // A source placeholder is missing data, not an edition.
  return /^(not supplied|unknown|n\/?a|none|-)$/i.test(text) ? '' : text;
};
export const concentrationText = f => editionText(f?.concentration);
export const subfamilyText = f => familyLabel(editionText(f?.subfamily)) || '';
// "Concentration · subfamily", minus a subfamily that only repeats
// the family shown beside it ("Amber · Amber" on 37 profiles).
export const editionLine = f => {
  const sub = subfamilyText(f);
  const family = typeof f?.family === 'string' ? familyLabel(f.family.trim()) : '';
  return [concentrationText(f), sub === family ? '' : sub].filter(Boolean).join(' · ');
};
// Bottle mark: brand initial, else name initial, else S.
export function monogramFor(f) {
  const pick = value => { const m = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[A-Za-z]/); return m ? m[0].toUpperCase() : ''; };
  return pick(f?.brand) || pick(f?.name) || 'S';
}
// Credit model from the manifest alone: nothing invented, only
// https links, no licence means legacy.
export function photoCreditModel(photo) {
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const https = value => {
    const raw = text(value);
    return /^https:\/\/\S+$/.test(raw) && !/^https:\/\/[^/]*@/.test(raw) ? raw : '';
  };
  // Same licence vocabulary the share-card gate uses: any string in
  // the field ("banana") is not a recorded licence.
  const licensed = licence => /^(cc0|cc by(-sa|-nd|-nc|-nc-sa|-nc-nd)?( \d(\.\d)?)?|public domain|used with permission)\b/i.test(licence);
  if (!photo?.path) {
    return { hasPhoto: false, note: text(photo?.note)
      || 'A verified photo is not available for this catalogue variant. The tile above is a designed monogram, not a stand-in bottle.' };
  }
  const licence = licensed(text(photo.licence)) ? text(photo.licence) : '';
  return {
    hasPhoto: true,
    credit: text(photo.credit),
    licence,
    licenceUrl: licence ? https(photo.licenceUrl) : '',
    source: https(photo.source),
    legacy: !licence,
  };
}
// Tile colours: family hue pulled toward the dominant note
// group; lightness bounded for WCAG AA.
const TILE_FAMILY_HUES = {
  Woody: 32, Chypre: 82, Aquatic: 196, Citrus: 50, Fresh: 138, Amber: 27,
  Gourmand: 24, Floral: 334, Fruity: 348, 'Fougère': 152,
  Leather: 21, Aromatic: 214, Musk: 268,
};
// Note-group stems and hues: generic, never per-fragrance.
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
  // One Amber hue: the raw Oriental label must not split the tile.
  const familyHue = TILE_FAMILY_HUES[familyLabel(f?.family)] ?? TILE_FAMILY_HUES.Woody;
  const tiers = [[f?.topNotes, 3], [f?.middleNotes, 2], [f?.baseNotes, 1]];
  const scores = TILE_NOTE_GROUPS.map(() => 0);
  let headlineNote = '';
  for (const [notes, weight] of tiers) {
    if (!Array.isArray(notes)) continue;
    for (const note of notes) {
      if (!headlineNote && typeof note === 'string' && note.trim()) headlineNote = note.trim();
      const name = noteKey(note);
      // Longest stem wins: Teak Wood is wood, not tea.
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
    // Move 35% of the shortest way toward the dominant group.
    const delta = ((groupHue - familyHue + 540) % 360) - 180;
    // Cap the pull so a distant group only nudges the hue.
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
  if(typeof id!=='string'||!id||!Array.isArray(catalogue)) return undefined;
  // A current id beats another profile's alias for the same string:
  // first-match once resolved a live scent to its namesake's old id.
  return catalogue.find(f=>f?.id===id)
    || catalogue.find(f=>Array.isArray(f?.aliases)&&f.aliases.includes(id));
}
// Computed similarity: notes weighted top 1, heart 2, base 3;
// 100 x weighted Dice plus family/vibe/season bonuses (not shown).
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
  if(similarityCache&&similarityCache.catalogue===catalogue&&similarityCache.prepared.length===catalogue.length) return similarityCache;
  // Note maps/sets are build-time only (see layering index);
  // vibe/season bonuses ride as bitmasks.
  const byNote=new Map(),vibeBits=new Map(),seasonBits=new Map(),seasonFreq=new Map(),idFirst=new Map();
  const bitFor=(map,key)=>{if(!map.has(key)&&map.size<30)map.set(key,map.size);return map.has(key)?1<<map.get(key):0;};
  const prepared=catalogue.map((f,i)=>{
    if(!idFirst.has(f.id))idFirst.set(f.id,i);
    const notes=noteWeights(f);
    let vibeMask=0,seasonMask=0;
    for(const v of new Set(f.vibes||[]))vibeMask|=bitFor(vibeBits,v);
    for(const k of new Set((f.seasons||[]).map(normalise).filter(Boolean))){
      seasonMask|=bitFor(seasonBits,k);
      seasonFreq.set(k,(seasonFreq.get(k)||0)+1);
    }
    for(const [k,v] of notes){let s=byNote.get(k);if(!s){s=[];byNote.set(k,s);}s.push(i,v.weight);}
    return {f,sumW:totalWeight(notes),familyKey:normalise(familyLabel(f.family)),subfamilyKey:normalise(familyLabel(f.subfamily)),vibeMask,seasonMask};
  });
  const n=prepared.length;
  similarityCache={catalogue,prepared,byNote,seasonFreq,vibeBits,seasonBits,idFirst,
    stamp:new Int32Array(n),seen:new Int32Array(n),shared:new Float64Array(n),
    scores:new Float64Array(n),flags:new Uint8Array(n),generation:0,touched:[],order:[]};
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
  const generation=index.generation;
  const touched=index.touched;touched.length=0;
  for(const [k,tv] of targetNotes){
    const hits=byNote.get(k)||[];
    for(let h=0;h<hits.length;h+=2){
      const i=hits[h];
      if(index.stamp[i]!==generation){index.stamp[i]=generation;index.shared[i]=0;touched.push(i);}
      index.shared[i]+=tv.weight+hits[h+1];
    }
  }
  const order=index.order;order.length=0;
  for(const i of touched){
    const c=prepared[i];
    const seenAt=index.idFirst.get(c.f.id)??i;
    if(c.f.id===f.id||(Array.isArray(f.aliases)&&f.aliases.includes(c.f.id))
      ||index.seen[seenAt]===generation
      ||(Array.isArray(c.f.aliases)&&c.f.aliases.includes(f.id))) continue;
    index.seen[seenAt]=generation;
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
    index.scores[i]=score;
    index.flags[i]=(familyMatch?1:0)|(subfamilyMatch?2:0);
    order.push(i);
  }
  order.sort((a,b)=>index.scores[b]-index.scores[a]
    ||(prepared[a].f.id<prepared[b].f.id?-1:prepared[a].f.id>prepared[b].f.id?1:0));
  return order.slice(0,Number.isFinite(limit)?Math.max(0,Math.trunc(limit)):6).map(i=>{
    const c=prepared[i],familyMatch=!!(index.flags[i]&1),subfamilyMatch=!!(index.flags[i]&2);
    const notes=noteWeights(c.f),vibes=new Set(c.f.vibes||[]);
    const seasonKeys=new Set((c.f.seasons||[]).map(normalise).filter(Boolean));
    const sharedNotes=[];
    for(const [k,tv] of targetNotes){const cv=notes.get(k);if(cv)sharedNotes.push({label:tv.label,weight:tv.weight+cv.weight});}
    sharedNotes.sort((a,b)=>b.weight-a.weight||(a.label<b.label?-1:a.label>b.label?1:0));
    const sharedVibes=targetVibes.filter(v=>vibes.has(v)).sort();
    const sharedSeasons=[...targetSeasons.keys()].filter(k=>seasonKeys.has(k)).map(k=>targetSeasons.get(k))
      .sort((a,b)=>(seasonFreq.get(normalise(a))||0)-(seasonFreq.get(normalise(b))||0)||(a<b?-1:a>b?1:0));
    const kinship=subfamilyMatch?`both ${String(familyLabel(f.subfamily)).toLowerCase()}`:familyMatch?`both ${String(familyLabel(f.family)).toLowerCase()}`:'';
    const seasonPhrase=sharedSeasons.length>=4?'both suit every season':sharedSeasons.length?`both suit ${joinList(sharedSeasons.slice(0,2).map(season=>season.toLowerCase()))}`:'';
    const reasons=[`Shares ${joinList(sharedNotes.slice(0,3).map(s=>s.label))}`,kinship,seasonPhrase,sharedVibes.length?`both ${joinList(sharedVibes.slice(0,2).map(v=>String(v).toLowerCase()))}`:''].filter(Boolean);
    return {profile:c.f,score:index.scores[i],reason:reasons.slice(0,3).join(' · '),reasons,sharedNotes:sharedNotes.map(s=>s.label),sharedSeasons,sharedVibes,familyMatch,subfamilyMatch};
  });
}
// Computed layering: anchor plus contrast. Shared base scores
// most; near-clones penalised past 0.55 Dice; owned +10.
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
  if(layeringCache&&layeringCache.catalogue===catalogue&&layeringCache.prepared.length===catalogue.length) return layeringCache;
  // Hits carry weight, tier mask (top 1, heart 2, base 4), flags.
  // Per-profile maps/sets are build-time only: retaining them for
  // every scent made each collection scan them all, and the pause
  // landed in whichever view triggered it. Reasons rebuild maps
  // for the handful of results shown.
  const byNote=new Map(),vibeBits=new Map(),idFirst=new Map();
  const prepared=catalogue.map((f,i)=>{
    if(!idFirst.has(f.id))idFirst.set(f.id,i);
    const tiers=tierMapsOf(f),notes=noteWeights(f);
    const bringSrc=tiers.top.size?tiers.top:tiers.middle;
    const vibeSet=new Set(f.vibes||[]);
    let vibeMask=0;
    for(const v of vibeSet){
      if(!vibeBits.has(v)&&vibeBits.size<30)vibeBits.set(v,vibeBits.size);
      if(vibeBits.has(v))vibeMask|=1<<vibeBits.get(v);
    }
    for(const [k,v] of notes){
      const mask=(tiers.top.has(k)?1:0)|(tiers.middle.has(k)?2:0)|(tiers.base.has(k)?4:0);
      let hits=byNote.get(k);if(!hits){hits=[];byNote.set(k,hits);}
      hits.push(i,v.weight,mask,bringSrc.has(k)?1:0,(tiers.base.has(k)||tiers.middle.has(k))?1:0);
    }
    return {f,sumW:totalWeight(notes),familyKey:normalise(familyLabel(f.family)),brandKey:normalise(f.brand),nameKey:normalise(f.name),vibeMask,vibeSet,flat:!!f.notesAreFlat,bringSize:bringSrc.size};
  });
  // Vibe sets only matter when the vocabulary overflows the mask.
  if(vibeBits.size<30)for(const p of prepared)p.vibeSet=null;
  const n=prepared.length;
  layeringCache={catalogue,prepared,byNote,vibeBits,idFirst,stamp:new Int32Array(n),seen:new Int32Array(n),generation:0,
    base:new Int32Array(n),middle:new Int32Array(n),top:new Int32Array(n),
    shared:new Int32Array(n),strong:new Int32Array(n),bringOverlap:new Int32Array(n),
    dice:new Float64Array(n),scores:new Float64Array(n),kinds:new Uint8Array(n),
    touched:[],order:[]};
  return layeringCache;
}
// A same-house flanker (Sauvage / Sauvage Elixir) is not a
// layering partner, and two variants must not take two slots.
// Anchor kinds: 0 base, 1 heart, 2 flat, 3 opening fallback.
const LAYER_KINDS=['base','heart','flat','top'],LAYER_TIERS=['base','middle','middle','top'];
export function layeringProfiles(f,catalogue=[],{limit=6,ownedIds}={}){
  if(!f||!Array.isArray(catalogue)||!catalogue.length) return [];
  const owned=ownedIds instanceof Set?ownedIds:new Set(ownedIds||[]);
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
  const dupPenalty=(c,i)=>{
    const total=tSum+c.sumW,dice=total?index.dice[i]/total:0;
    return dice>LAYER_DUPLICATE_AT?(dice-LAYER_DUPLICATE_AT)*100:0;
  };
  const isSelf=c=>c.f.id===f.id
    ||(Array.isArray(f.aliases)&&f.aliases.includes(c.f.id))
    ||(Array.isArray(c.f.aliases)&&c.f.aliases.includes(f.id));
  // One pass accumulates every count scoring needs; scratch arrays
  // are reused, as a result object per candidate kept triggering
  // collections mid-view.
  index.generation+=1;
  const generation=index.generation;
  const touched=index.touched;touched.length=0;
  for(const [k,tv] of tNotes){
    const tMask=(tTiers.top.has(k)?1:0)|(tTiers.middle.has(k)?2:0)|(tTiers.base.has(k)?4:0);
    const hits=byNote.get(k)||[];
    for(let h=0;h<hits.length;h+=5){
      const i=hits[h];
      if(index.stamp[i]!==generation){
        index.stamp[i]=generation;touched.push(i);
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
  const order=index.order;order.length=0;
  const seenAt=i=>index.idFirst.get(prepared[i].f.id)??i;
  for(const i of touched){
    const c=prepared[i];
    if(isSelf(c)||index.seen[seenAt(i)]===generation) continue;
    const sharedBase=index.base[i],sharedMiddle=index.middle[i];
    // A flat profile gives no position: a shared note with one is a
    // link, never a heart or dry-down anchor.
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
    index.seen[seenAt(i)]=generation;
    index.scores[i]=score;
    index.kinds[i]=flatLink?2:sharedBase?0:1;
    order.push(i);
  }
  if(!order.length){
    // Fallback, only when no dry-down anchor exists: a shared opening
    // note within the same family, named as an opening link.
    for(const i of touched){
      const c=prepared[i],sharedTop=index.top[i];
      if(isSelf(c)||index.seen[seenAt(i)]===generation||!sharedTop) continue;
      index.seen[seenAt(i)]=generation;
      if(!f.family||!c.f.family||targetFamilyKey!==c.familyKey) continue;
      const bring=c.bringSize-index.bringOverlap[i];
      if(!bring||flankerOfTarget(c)) continue;
      let score=6*Math.min(sharedTop,2)+LAYER_BRING*Math.min(bring,3);
      score+=vibeBonus(c)-dupPenalty(c,i)+(owned.has(c.f.id)?LAYER_OWNED:0);
      index.scores[i]=score;
      index.kinds[i]=(f.notesAreFlat||c.flat)?2:3;
      order.push(i);
    }
  }
  order.sort((a,b)=>index.scores[b]-index.scores[a]
    ||(prepared[a].f.id<prepared[b].f.id?-1:prepared[a].f.id>prepared[b].f.id?1:0));
  const picked=[];
  const cap=Number.isFinite(limit)?Math.max(0,Math.trunc(limit)):6;
  for(const i of order){
    if(picked.length>=cap) break;
    const c=prepared[i];
    if(picked.some(p=>prepared[p].brandKey===c.brandKey&&!!prepared[p].nameKey&&!!c.nameKey
      &&(prepared[p].nameKey===c.nameKey||prepared[p].nameKey.startsWith(c.nameKey+' ')
        ||c.nameKey.startsWith(prepared[p].nameKey+' ')))) continue;
    picked.push(i);
  }
  const sharedKeys=(targetTier,candidateTier)=>{
    const out=[];for(const k of targetTier.keys())if(candidateTier.has(k))out.push(k);return out;
  };
  return picked.map(i=>{
    const c=prepared[i],kind=index.kinds[i];
    const cTiers=tierMapsOf(c.f);
    const bringSrc=cTiers.top.size?cTiers.top:cTiers.middle;
    const bring=[...bringSrc.keys()].filter(k=>!tAll.has(k));
    const brings=joinList(bring.slice(0,3).map(k=>bringSrc.get(k)));
    // Name the link that exists: only a shared dry-down note is
    // an anchor; a heart-only link says so.
    const anchorKeys=kind===2
      ?sharedKeys(tAll,new Set([...cTiers.top.keys(),...cTiers.middle.keys(),...cTiers.base.keys()]))
      :sharedKeys(tTiers[LAYER_TIERS[kind]],cTiers[LAYER_TIERS[kind]]);
    const anchorLabels=anchorKeys.map(k=>(tTiers.base.get(k)||tTiers.middle.get(k)||tTiers.top.get(k)));
    const reason=kind===0
      ?`Anchored on ${joinList(anchorLabels.slice(0,2))} in the dry-down · brings ${brings}`
      :kind===1
        ?`Linked by ${joinList(anchorLabels.slice(0,2))} in the heart (no shared dry-down note) · brings ${brings}`
        :kind===2
          ?`Linked by ${joinList(anchorLabels.slice(0,2))} (position not given in one profile) · brings ${brings}`
          :`Shares ${joinList(anchorKeys.slice(0,2).map(k=>tTiers.top.get(k)))} up top · brings ${brings}`;
    return {profile:c.f,score:index.scores[i],reason,owned:owned.has(c.f.id),anchorKind:LAYER_KINDS[kind]};
  });
}
export function applyWearingGuidance(data, guidance={}) {
  // Guidance may only set wearing fields: a stray id/name/notes key
  // in the seed file once renamed the profile it described.
  const fields=['weather','occasions','seasons','timeOfDay','vibes','sillage','intensity','longevity','family','wearingRationale'];
  return data.map(f=>{
    const entry=guidance?.[f.id];
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return f;
    const clean={};
    for(const field of fields)if(entry[field]!==undefined)clean[field]=entry[field];
    return {...f,...clean,estimated:[...new Set([...(Array.isArray(f.estimated)?f.estimated:[]),'weather','occasions','sillage','intensity','seasons'])]};
  });
}
// Every family belongs to exactly one category (Aromatic, Fruity
// and Musk once belonged to none and were unreachable).
export const categories = {
  all: () => true,
  fresh: f => ['Fresh','Citrus','Aquatic','Aromatic','Fougère'].includes(f.family),
  woody: f => ['Woody','Chypre','Leather'].includes(f.family),
  amber: f => ['Amber','Oriental','Gourmand','Musk'].includes(f.family),
  floral: f => ['Floral','Fruity'].includes(f.family)
};
export function seasonFor(dayKey='') {
  const month=Number(String(dayKey).slice(5,7));
  if(!Number.isInteger(month)||month<1||month>12) return '';
  return month>=3&&month<=5?'Spring':month>=6&&month<=8?'Summer':month>=9&&month<=11?'Autumn':'Winter';
}
export function timeOfDayFor(date=new Date()) {
  const h=date?.getHours?.();
  if(!Number.isInteger(h))return '';
  return h>=5&&h<12?'Morning':h>=12&&h<17?'Day':h>=17&&h<22?'Evening':'Night';
}
export function rankFragrances(data, {weather='Cool', occasion='Work', note='', weatherTags=[], temperature=null, dayKey='', timeOfDay='', personal={}}={}) {
  if(!Array.isArray(data))return [];
  if(!Array.isArray(weatherTags))weatherTags=[];
  if(!personal||typeof personal!=='object')personal={};
  const quiet = ['Work','University','Gym'].includes(occasion);
  const hot = weather==='Hot' || (Number.isFinite(temperature)&&temperature>=25);
  const dailyOrder=id=>{let hash=0;for(const c of dayKey+id)hash=(hash*31+c.charCodeAt(0))>>>0;return hash;};
  const season=seasonFor(dayKey);
  return data.filter(f=>f&&typeof f==='object').map(f => {
    let score = 0;
    const reasons = [];
    const weatherList=Array.isArray(f.weather)?f.weather:[];
    const weatherMatch = weatherList.includes(weather);
    const occasionMatch = occasionsOf(f).includes(occasion);
    const noteMatch = note && hasNote(f,note);
    const conditionMatch=weatherTags.find(tag=>tag!==weather&&weatherList.includes(tag));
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
    const rawPreference=personal[f.id];
    const whole=(value,max)=>Number.isInteger(value)&&value>=0&&value<=max?value:0;
    const preference=rawPreference&&typeof rawPreference==='object'?{
      wornToday:rawPreference.wornToday===true,
      rating:Number.isInteger(rawPreference.rating)&&rawPreference.rating>=1&&rawPreference.rating<=5?rawPreference.rating:0,
      complimentPerWear:Number.isFinite(rawPreference.complimentPerWear)&&rawPreference.complimentPerWear>0?Math.min(rawPreference.complimentPerWear,999):0,
      wearsWithComplimentData:whole(rawPreference.wearsWithComplimentData,10000),
      occasionWears:whole(rawPreference.occasionWears,10000),
      occasionCompliments:whole(rawPreference.occasionCompliments,999000),
      daysSince:rawPreference.daysSince===null?null:whole(rawPreference.daysSince,100000),
      wearsLast7:Number.isInteger(rawPreference.wearsLast7)&&rawPreference.wearsLast7>0?Math.min(rawPreference.wearsLast7,7):0,
    }:null,personalReasons=[];
    if(preference){
      // Personal signals only order bottles that already suit the
      // day; suitability is decided first.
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
  // Plans, safety, label, weather, then score: points must never
  // lift an unsuited scent above a suited one.
  }).sort((a,b) => (b.occasionMatch-a.occasionMatch)
    || (!!a.caution-!!b.caution)
    || ({'Strong match':0,'Good match':1,Alternative:2,'Use with care':3}[a.label]
      -{'Strong match':0,'Good match':1,Alternative:2,'Use with care':3}[b.label])
    || (b.weatherMatch-a.weatherMatch)
    || b.score - a.score
    || (dayKey?dailyOrder(a.f.id)-dailyOrder(b.f.id):0)
    || String(a.f.name||'').localeCompare(String(b.f.name||'')));
}
