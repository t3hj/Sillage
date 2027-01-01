import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rankFragrances,notesOf,occasionsOf,similarProfiles,findProfile,seasonFor,timeOfDayFor,concentrationText,subfamilyText,editionLine,monogramFor,expandGuidance,GUIDANCE_VOCAB} from '../dist/engine.mjs';
const data=JSON.parse(readFileSync(new URL('../dist/catalogue.json',import.meta.url)));
import {searchCatalogue} from '../dist/search.mjs';
// The shipped Explore search, exercised here on the curated catalogue.
const filterFragrances=(pool,{query='',notes=[],weather='',occasion='',category='all',saved=[]}={})=>
  searchCatalogue(pool,{query,notes,weather:weather?[weather]:[],occasions:occasion?[occasion]:[],category},{saved});
test('catalogue contains distinct real profiles without ownership claims',()=>{
  assert.equal(data.length,38);assert.equal(new Set(data.map(f=>f.id)).size,38);
  assert(data.every(f=>!('owned' in f)&&f.topNotes.length&&f.weather.length));
});
test('search handles brand, multiple words and accents',()=>{
  assert(filterFragrances(data,{query:'terre hermes'}).some(f=>f.id==='hermes-terre-dhermes'));
  assert.equal(filterFragrances(data,{query:'not-a-real-scent'}).length,0);
});
test('notes are OR, weather and occasion intersect, Date is normalised',()=>{
  const result=filterFragrances(data,{notes:['Vanilla','Iris'],weather:'Cold',occasion:'Date Night'});
  assert(result.length>0);assert(result.every(f=>notesOf(f).some(n=>['Vanilla','Iris'].includes(n))&&f.weather.includes('Cold')));
  assert(filterFragrances(data,{occasion:'Date Night'}).some(f=>f.id==='bleu-de-chanel-edp'));
});
test('saved filter returns only explicitly saved discoveries',()=>{
  assert.equal(filterFragrances(data,{category:'saved',saved:[]}).length,0);
  assert.deepEqual(filterFragrances(data,{category:'saved',saved:['tf-oud-wood']}).map(f=>f.id),['tf-oud-wood']);
});
test('saved filter resolves renamed ids through aliases',()=>{
  assert.deepEqual(filterFragrances(data,{category:'saved',saved:['mfk-bacarat-rouge-540']}).map(f=>f.id),['mfk-baccarat-rouge-540']);
  assert.deepEqual(filterFragrances(data,{category:'saved',saved:['mfk-baccarat-rouge-540']}).map(f=>f.id),['mfk-baccarat-rouge-540']);
});
test('recommendations change with the setting and explain actual matches',()=>{
  const cool=rankFragrances(data,{weather:'Cool',occasion:'Work'});
  const hot=rankFragrances(data,{weather:'Hot',occasion:'Gym'});
  assert.notEqual(cool[0].f.id,hot[0].f.id);
  assert(cool.slice(0,3).every(r=>r.weatherMatch&&r.occasionMatch));
  assert(hot.slice(0,3).every(r=>r.f.weather.includes('Hot')&&r.f.occasions.includes('Gym')));
  assert(hot[0].reasons.some(reason=>reason.includes('softer trail')));
});
test('a preferred note changes ranking and an imperfect match is labelled',()=>{
  const vanilla=rankFragrances(data,{weather:'Cold',occasion:'Date Night',note:'Vanilla'});
  assert(notesOf(vanilla[0].f).includes('Vanilla'));
  const rare=rankFragrances(data,{weather:'Hot',occasion:'Gym',note:'Iris'});
  assert(rare.every(r=>r.label!=='Strong match'));
});
test('computed similarity returns ranked results with reasons, never the scent itself',()=>{
  const bleu=data.find(f=>f.id==='bleu-de-chanel-edp');
  const similar=similarProfiles(bleu,data);
  assert(similar.length>0&&similar.length<=6);
  assert(similar.every(r=>r.profile&&r.profile.id!==bleu.id&&typeof r.score==='number'&&r.reason.startsWith('Shares ')));
  assert(similar.every((r,i)=>i===0||similar[i-1].score>=r.score));
  assert.equal(new Set(similar.map(r=>r.profile.id)).size,similar.length);
  assert.deepEqual(similarProfiles(bleu,data),similar);
  assert.deepEqual(similarProfiles({id:'x'},data),[]);
  assert.deepEqual(similarProfiles(null,data),[]);
});
test('season and time-of-day scoring are +2 tiebreakers and tolerate missing fields',()=>{
  const base={weather:['Cool'],occasions:['Work'],sillage:'Moderate',intensity:'Moderate',topNotes:[],middleNotes:[],baseNotes:[]};
  const autumn={...base,id:'autumn-test',name:'Autumn Test',seasons:['Autumn'],timeOfDay:['Evening']};
  const eveningOnly={...base,id:'evening-test',name:'Evening Test',seasons:['Summer'],timeOfDay:['Evening']};
  const summer={...base,id:'summer-test',name:'Summer Test',seasons:['Summer'],timeOfDay:['Morning']};
  const plain={...base,id:'plain-test',name:'Plain Test'};
  const pool=[autumn,eveningOnly,summer,plain];
  const scored=rankFragrances(pool,{weather:'Cool',occasion:'Work',dayKey:'2026-10-28',timeOfDay:'Evening'});
  const byId=id=>scored.find(r=>r.f.id===id);
  assert.equal(byId('autumn-test').score,16);
  assert.equal(byId('evening-test').score,14);
  assert.equal(byId('summer-test').score,12);
  assert.equal(byId('plain-test').score,12);
  assert(byId('autumn-test').reasons.some(r=>r.includes('autumn')));
  assert(byId('evening-test').reasons.some(r=>r.includes('evening')));
  const without=rankFragrances(pool,{weather:'Cool',occasion:'Work'});
  assert(without.every(r=>r.score===12));
  assert.equal(seasonFor('2026-10-28'),'Autumn');
  assert.equal(seasonFor('2026-01-15'),'Winter');
  assert.equal(seasonFor('2026-04-01'),'Spring');
  assert.equal(seasonFor('2026-07-01'),'Summer');
  assert.equal(seasonFor('not-a-date'),'');
  assert.equal(seasonFor(''),'');
  assert.equal(timeOfDayFor(new Date(2026,0,1,8)),'Morning');
  assert.equal(timeOfDayFor(new Date(2026,0,1,13)),'Day');
  assert.equal(timeOfDayFor(new Date(2026,0,1,19)),'Evening');
  assert.equal(timeOfDayFor(new Date(2026,0,1,23)),'Night');
});
test('Armani Profumo and Parfum cross-link without merging',()=>{
  const extra=JSON.parse(readFileSync(new URL('../dist/catalogue-extra.json',import.meta.url)));
  const merged=[...data,...extra];
  const profumo=merged.find(f=>f.id==='acqua-di-gio-profumo');
  const parfum=merged.find(f=>f.id==='armani-acqua-di-gio-parfum');
  assert(profumo&&parfum);
  assert.equal(profumo.concentration,'Eau de Parfum');
  assert.equal(parfum.concentration,'Parfum');
  assert(similarProfiles(profumo,merged).some(r=>r.profile.id===parfum.id));
  assert(similarProfiles(parfum,merged).some(r=>r.profile.id===profumo.id));
});
test('similar juices stay separate: Gentleman pair and CDNIM concentrations',()=>{
  const extra=JSON.parse(readFileSync(new URL('../dist/catalogue-extra.json',import.meta.url)));
  const merged=[...data,...extra];
  const edt=merged.find(f=>f.id==='givenchy-gentleman-eau-de-toilette');
  const original=merged.find(f=>f.id==='givenchy-gentleman-original-edt');
  assert(edt&&original&&edt.id!==original.id);
  assert.notEqual(edt.name,original.name);
  assert(!findProfile(merged,edt.id).aliases?.includes(original.id));
  const cdnimEdt=merged.find(f=>f.id==='armaf-club-de-nuit-intense');
  const cdnimEdp=merged.find(f=>f.id==='armaf-club-de-nuit-intense-man');
  assert(cdnimEdt&&cdnimEdp&&cdnimEdt.id!==cdnimEdp.id);
  assert.equal(cdnimEdt.concentration,'Eau de Toilette');
  assert.equal(cdnimEdp.concentration,'Eau de Parfum');
});
test('renamed ids still resolve through aliases for saved references',()=>{
  assert.equal(findProfile(data,'mfk-baccarat-rouge-540').id,'mfk-baccarat-rouge-540');
  assert.equal(findProfile(data,'mfk-bacarat-rouge-540').id,'mfk-baccarat-rouge-540');
  assert.equal(findProfile(data,'no-such-id'),undefined);
  assert.equal(findProfile(data),undefined);
  assert.equal(findProfile(data,'mfk-bacarat-rouge-540').aliases[0],'mfk-bacarat-rouge-540');
  const grandSoir=data.find(f=>f.id==='mfk-grand-soir');
  const grandSimilar=similarProfiles(grandSoir,data);
  assert(grandSimilar.length>0);
  assert(grandSimilar.every(r=>r.profile.id!==grandSoir.id&&r.reason.startsWith('Shares ')));
});

test('missing concentration and subfamily render as nothing, never "undefined"',()=>{
  assert.equal(concentrationText({concentration:'Eau de Parfum'}),'Eau de Parfum');
  assert.equal(concentrationText({}),'');
  assert.equal(concentrationText({concentration:undefined}),'');
  assert.equal(concentrationText({concentration:'  '}),'');
  assert.equal(concentrationText(null),'');
  assert.equal(subfamilyText({subfamily:'Gourmand'}),'Gourmand');
  assert.equal(subfamilyText({}),'');
  assert.equal(editionLine({concentration:'Eau de Parfum',subfamily:'Gourmand'}),'Eau de Parfum · Gourmand');
  assert.equal(editionLine({subfamily:'Gourmand'}),'Gourmand');
  assert.equal(editionLine({concentration:'Eau de Parfum'}),'Eau de Parfum');
  assert.equal(editionLine({}),'');
});
test('Scento entries without a concentration or subfamily stay empty through the text helpers',()=>{
  const scento=JSON.parse(readFileSync(new URL('../dist/catalogue-scento.json',import.meta.url)));
  const noConc=scento.filter(f=>!f.concentration), noSub=scento.filter(f=>!f.subfamily);
  assert(noConc.length>0&&noSub.length>0);
  assert(noConc.every(f=>concentrationText(f)===''&&(editionLine(f)===subfamilyText(f)||editionLine(f)==='')));
  assert(noSub.every(f=>subfamilyText(f)===''));
});

test('monogram is the brand initial, accent-stripped, with name and Sillage fallbacks',()=>{
  assert.equal(monogramFor({brand:'Afnan',name:'9 PM Night Out'}),'A');
  assert.equal(monogramFor({brand:"État Libre d'Orange",name:'Hermann'}),'E');
  assert.equal(monogramFor({brand:'',name:'Wulong Cha'}),'W');
  assert.equal(monogramFor({}),'S');
  assert.equal(monogramFor(null),'S');
  assert.equal(monogramFor({brand:'123',name:'456'}),'S');
});

test('every catalogue family belongs to exactly one category', async () => {
  const { categories } = await import('../dist/engine.mjs');
  const all = JSON.parse(readFileSync(new URL('../dist/catalogue-all.json', import.meta.url))).fragrances;
  const keys = ['fresh', 'woody', 'amber', 'floral'];
  for (const f of all) {
    assert.equal(keys.filter(k => categories[k](f)).length, 1, `${f.id} family ${f.family}`);
  }
  assert.equal(keys.reduce((sum, k) => sum + all.filter(categories[k]).length, 0), all.length);
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /Fruity:\[/);
  assert.match(app, /Musk:\[/);
});

test('daily ranking never puts an unsuited or cautioned scent first', () => {
  const mk = (id, over = {}) => ({ id, name: id, brand: 'B', family: 'Woody',
    topNotes: ['Bergamot'], middleNotes: ['Rose'], baseNotes: ['Musk'],
    weather: [], occasions: [], seasons: [], timeOfDay: [], vibes: [],
    sillage: 'Moderate', longevity: 'Moderate', intensity: 'Moderate', ...over });
  const pool = [
    mk('suited-plain', { occasions: ['Work'] }),
    mk('unsuited-perfect-else', { weather: ['Hot'], seasons: ['Summer'], timeOfDay: ['Day'], topNotes: ['Vanilla'] }),
    mk('cautioned-strong', { weather: ['Hot'], occasions: ['Work'], seasons: ['Summer'], timeOfDay: ['Day'], sillage: 'Strong', topNotes: ['Vanilla'] }),
  ];
  const ranked = rankFragrances(pool, { weather: 'Hot', occasion: 'Work', note: 'Vanilla', temperature: 30, dayKey: '2026-07-01', timeOfDay: 'Day' });
  assert.deepEqual(ranked.map(r => r.f.id), ['suited-plain', 'cautioned-strong', 'unsuited-perfect-else']);
  // Missing wearing fields rank as unknown, never crash the pick.
  assert.equal(rankFragrances([{ id: 'x', name: 'X', brand: 'B' }], { weather: 'Cool', occasion: 'Work' }).length, 1);
});

test('guidance bitmasks expand to vocabulary-ordered arrays, arrays pass through',()=>{
  const entry=expandGuidance({seasons:0b1101,occasions:0,weather:['Cold'],vibes:1<<11});
  assert.deepEqual(entry.seasons,['Spring','Autumn','Winter']);
  assert.deepEqual(entry.occasions,[]);
  assert.deepEqual(entry.weather,['Cold']);
  assert.deepEqual(entry.vibes,['Relaxed']);
  assert.equal(expandGuidance(null),null);
  // Every vocabulary fits a 31-bit mask with room to append.
  for(const vocab of Object.values(GUIDANCE_VOCAB)) assert.ok(vocab.length<31);
});
test('a good match missing the chosen note never outranks a strong match',()=>{
  const shelf=[
    {id:'with-note',name:'With Note',brand:'A',weather:['Cool'],occasions:['Work'],seasons:[],timeOfDay:[],sillage:'Moderate',topNotes:['Bergamot'],middleNotes:[],baseNotes:[]},
    {id:'no-note',name:'No Note',brand:'B',weather:['Cool'],occasions:['Work'],seasons:['Winter'],timeOfDay:['Day'],sillage:'Light',topNotes:['Lemon'],middleNotes:[],baseNotes:[]},
  ];
  const ranked=rankFragrances(shelf,{weather:'Cool',occasion:'Work',note:'Bergamot',dayKey:'2026-12-31',timeOfDay:'Day'});
  assert.equal(ranked[0].f.id,'with-note');
  assert.equal(ranked[0].label,'Strong match');
  assert.equal(ranked[1].label,'Good match');
});

test('placeholder edition values render as missing, not as text', () => {
  assert.equal(editionLine({ concentration: 'Parfum', subfamily: 'Not supplied' }), 'Parfum');
  assert.equal(editionLine({ concentration: 'Unknown', subfamily: 'Woody' }), 'Woody');
  assert.equal(editionLine({ concentration: 'Eau de Parfum', subfamily: 'Amber' }),
    'Eau de Parfum · Amber');
});

test('an Oriental subfamily reads as Amber in the edition line', () => {
  assert.equal(editionLine({ concentration: 'Eau de Parfum', subfamily: 'Oriental' }),
    'Eau de Parfum · Amber');
  // A subfamily repeating the displayed family adds nothing: the
  // card and compare row read "Amber · Amber" on 37 profiles.
  assert.equal(editionLine({ family: 'Oriental', subfamily: 'Amber',
    concentration: 'Eau de Parfum' }), 'Eau de Parfum');
  assert.equal(editionLine({ family: 'Woody', subfamily: 'Woody' }), '');
  assert.equal(editionLine({ family: 'Woody', subfamily: 'Aromatic' }), 'Aromatic');
});

test('numbers and single letters match whole words, not prefixes',()=>{
  // "5" used to return Baccarat Rouge 540 and Epic 56; "e" returned
  // 2,093 of 2,097 scents because any word starting with e matched.
  const pool=[
    {id:'n5',name:'N°5',brand:'Chanel',topNotes:[],middleNotes:[],baseNotes:[]},
    {id:'br540',name:'Baccarat Rouge 540',brand:'Maison Francis Kurkdjian',topNotes:[],middleNotes:[],baseNotes:[]},
    {id:'y',name:'Y',brand:'Yves Saint Laurent',topNotes:[],middleNotes:[],baseNotes:[]},
    {id:'eau',name:'Eau Capitale',brand:'Diptyque',topNotes:[],middleNotes:[],baseNotes:[]},
  ];
  const ids=q=>filterFragrances(pool,{query:q}).map(f=>f.id);
  assert.deepEqual(ids('5'),['n5']);
  assert.deepEqual(ids('540'),['br540']);
  assert.deepEqual(ids('y'),['y']);
  assert.deepEqual(ids('e'),[]);
  assert.deepEqual(ids('ea'),['eau'],'two-letter prefixes still match as you type');
});

test('unexpanded bitmask guidance and string notes read as empty, never crash',()=>{
  const raw={id:'x',name:'X',brand:'Y',occasions:151,topNotes:'Oud',middleNotes:null};
  assert.deepEqual(notesOf(raw),[]);assert.deepEqual(occasionsOf(raw),[]);
});
test('ranking and time of day survive junk input without inventing a slot',()=>{
  assert.deepEqual(rankFragrances(null),[]);
  assert.equal(rankFragrances([null,{},data[0]],{personal:null,weatherTags:'Rainy'}).length,2);
  assert.equal(timeOfDayFor(new Date('not a date')),'');
});

test('a current id beats another profile\'s alias, and similarity excludes the alias-self', async () => {
  const { findProfile, similarProfiles, photoCreditModel, estimatedFields,
    expandGuidance, applyWearingGuidance, rankFragrances } = await import('../dist/engine.mjs');
  const base = { brand: 'B', family: 'Woody', topNotes: ['Bergamot'],
    middleNotes: ['Rose'], baseNotes: ['Musk'], seasons: ['Summer'],
    occasions: ['Work'], weather: ['Warm'], vibes: ['Fresh'] };
  const a = { ...base, id: 'a', name: 'A', aliases: ['x'] };
  const x = { ...base, id: 'x', name: 'X' };
  assert.equal(findProfile([a, x], 'x').id, 'x');
  assert.equal(findProfile([a, x], 'a').id, 'a');
  const kin = { ...base, id: 'kin', name: 'Kin' };
  assert.deepEqual(similarProfiles(a, [a, x, kin]).map(row => row.profile.id), ['kin'],
    'the scent under its old id is not its own similar scent');
  // A licence is a licence, not any string; credential URLs never link.
  const banana = photoCreditModel({ path: 'assets/x.jpg', licence: 'banana',
    licenceUrl: 'https://user:pass@example.com/l', source: 'https://user:pass@example.com/s' });
  assert.deepEqual([banana.licence, banana.licenceUrl, banana.source, banana.legacy],
    ['', '', '', true]);
  assert.deepEqual(estimatedFields({ est: -1 }), []);
  assert.deepEqual(estimatedFields({ estimated: ['banana', 'seasons', 'seasons'] }), ['seasons']);
  assert.deepEqual(expandGuidance({ seasons: -1 }).seasons, []);
  const guided = applyWearingGuidance([{ id: 'a', name: 'A', weather: ['Cold'] }],
    { a: { id: 'hijack', name: 'Hijack', topNotes: ['Oud'], weather: ['Hot'] } })[0];
  assert.deepEqual([guided.id, guided.name, guided.weather], ['a', 'A', ['Hot']]);
  const ranked = rankFragrances([{ ...base, id: 'a', name: 'A', sillage: 'Moderate' }],
    { weather: 'Warm', occasion: 'Work',
      personal: { a: { rating: 99, complimentPerWear: Infinity,
        wearsWithComplimentData: 5, occasionWears: 2.5, wearsLast7: 99 } } })[0];
  assert.ok(ranked.score < 30, `junk personal signals cannot inflate the score: ${ranked.score}`);
  assert.doesNotMatch(ranked.personalReasons.join(' '), /99|Infinity|2\.5/);
});

test('similarity notices a profile added to the same catalogue array', () => {
  const mk = id => ({ id, name: id, brand: 'B', family: 'Woody',
    topNotes: ['Bergamot'], middleNotes: [], baseNotes: ['Cedar'],
    vibes: [], seasons: ['Winter'] });
  const catalogue = [mk('cache-a'), mk('cache-b')];
  assert.deepEqual(similarProfiles(catalogue[0], catalogue).map(r => r.profile.id), ['cache-b']);
  catalogue.push(mk('cache-c'));
  assert.deepEqual(similarProfiles(catalogue[0], catalogue).map(r => r.profile.id).sort(),
    ['cache-b', 'cache-c']);
});
